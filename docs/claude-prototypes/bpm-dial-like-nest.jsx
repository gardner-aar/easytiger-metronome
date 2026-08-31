import React, { useRef, useState, useCallback, useMemo } from "react";

// ---- Domain constants -------------------------------------------------
const MIN_BPM = 40;
const MAX_BPM = 240;
const NUM_LABELS = 10;

// Dial geometry: a near-full circle with a gap at the bottom for controls.
// Angle convention: 0deg = right (3 o'clock), 90deg = bottom (6 o'clock),
// increasing clockwise (matches screen coords where +y is down).
const START_ANGLE = 125; // BPM 40 sits just left of the bottom gap
const SWEEP = 290; // degrees of travel from MIN to MAX
const END_ANGLE = START_ANGLE + SWEEP; // 415 -> visually 55deg, right of gap

// Classic Maelzel metronome markings, extended past 208 to 240 per spec.
const MM_TICKS = [
  40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 63, 66, 69, 72, 76, 80, 84, 88,
  92, 96, 100, 104, 108, 112, 116, 120, 126, 132, 138, 144, 152, 160, 168,
  176, 184, 192, 200, 208, 216, 224, 232, 240,
];

const TEMPO_NAMES = [
  { max: 45, name: "Grave" },
  { max: 60, name: "Largo" },
  { max: 66, name: "Larghetto" },
  { max: 76, name: "Adagio" },
  { max: 108, name: "Andante" },
  { max: 120, name: "Moderato" },
  { max: 168, name: "Allegro" },
  { max: 200, name: "Presto" },
  { max: Infinity, name: "Prestissimo" },
];

function tempoName(bpm) {
  return TEMPO_NAMES.find((t) => bpm <= t.max).name;
}

// Monochromatic ramp on the brand orange hue: pale at 40 BPM, deep/saturated
// at 240 BPM. Only lightness varies -- hue and saturation stay fixed.
const GRADIENT_HUE = 28;
const GRADIENT_SAT = 80;
function colorForBpm(bpm) {
  const frac = clamp((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM), 0, 1);
  const lightness = 90 - frac * 50; // 90% (pale) -> 40% (deep)
  return `hsl(${GRADIENT_HUE}, ${GRADIENT_SAT}%, ${lightness}%)`;
}

const GRADIENT_SEGMENTS = 140;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function polar(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx, cy, r, a0, a1) {
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y}`;
}

// Build the tick->angle anchor table for a given spacing mix.
// mix = 0: ticks placed by their raw BPM value (original behavior).
// mix = 1: ticks placed at equal angular intervals by index (equal-MM spacing).
function buildAnchors(mix) {
  const n = MM_TICKS.length;
  return MM_TICKS.map((bpm, i) => {
    const angleByBpm = START_ANGLE + ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * SWEEP;
    const angleByIndex = START_ANGLE + (i / (n - 1)) * SWEEP;
    return { bpm, angle: angleByBpm * (1 - mix) + angleByIndex * mix };
  });
}

// Choose which ticks get a text label, blending between "evenly spaced by
// BPM value" (labelMix=0) and "evenly spaced by tick index" (labelMix=1).
// Independent from the tick/thumb position mix above, and re-run whenever
// either slider moves so labels never end up bunched at one end.
function chooseLabelTicks(labelMix) {
  const n = MM_TICKS.length;
  const chosen = new Set();
  for (let i = 0; i < NUM_LABELS; i++) {
    const frac = i / (NUM_LABELS - 1);
    const targetByBpm = MIN_BPM + frac * (MAX_BPM - MIN_BPM);
    const targetByIndex = MM_TICKS[Math.round(frac * (n - 1))];
    const blended = targetByBpm * (1 - labelMix) + targetByIndex * labelMix;
    let best = MM_TICKS[0];
    let bestDist = Infinity;
    for (const t of MM_TICKS) {
      const d = Math.abs(t - blended);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    chosen.add(best);
  }
  return chosen;
}

// Piecewise-linear interpolation, anchors sorted ascending by bpm (and angle).
function bpmToAngle(bpm, anchors) {
  const v = clamp(bpm, MIN_BPM, MAX_BPM);
  if (v <= anchors[0].bpm) return anchors[0].angle;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (v >= a.bpm && v <= b.bpm) {
      const t = (v - a.bpm) / (b.bpm - a.bpm);
      return a.angle + t * (b.angle - a.angle);
    }
  }
  return anchors[anchors.length - 1].angle;
}

function angleToBpm(angleDeg, anchors) {
  let a = angleDeg;
  while (a < START_ANGLE - 1e-6) a += 360;
  if (a > END_ANGLE) {
    const distToEnd = a - END_ANGLE;
    const distToStartWrapped = START_ANGLE + 360 - a;
    a = distToEnd < distToStartWrapped ? END_ANGLE : START_ANGLE;
  }
  if (a <= anchors[0].angle) return anchors[0].bpm;
  for (let i = 0; i < anchors.length - 1; i++) {
    const p = anchors[i];
    const q = anchors[i + 1];
    if (a >= p.angle && a <= q.angle) {
      const t = (a - p.angle) / (q.angle - p.angle);
      return p.bpm + t * (q.bpm - p.bpm);
    }
  }
  return anchors[anchors.length - 1].bpm;
}

// Nearest tick BY ANGLE (touch proximity), not by raw bpm difference.
function nearestTickByAngle(angleDeg, anchors) {
  let a = angleDeg;
  while (a < START_ANGLE - 1e-6) a += 360;
  let best = anchors[0];
  let bestDist = Infinity;
  for (const anc of anchors) {
    const d = Math.abs(a - anc.angle);
    if (d < bestDist) {
      bestDist = d;
      best = anc;
    }
  }
  return best.bpm;
}

export default function BPMDial() {
  const [bpm, setBpm] = useState(120);
  const [snap, setSnap] = useState(true);
  const [snapOnRelease, setSnapOnRelease] = useState(false);
  const [showFill, setShowFill] = useState(true);
  const [gradientMode, setGradientMode] = useState(false);
  const [spacingMix, setSpacingMix] = useState(0.5);
  const [labelMix, setLabelMix] = useState(0);
  const [dragging, setDragging] = useState(false);
  const svgRef = useRef(null);

  const anchors = useMemo(() => buildAnchors(spacingMix), [spacingMix]);
  const labelTicks = useMemo(() => chooseLabelTicks(labelMix), [labelMix]);

  // Gradient segments: color at each segment is driven by the BPM value the
  // *current tick spacing mix* maps to that angle -- so where the spacing
  // slider compresses BPM range into less angle, color changes faster there,
  // and where it spreads BPM range out, color changes slowly.
  const gradientSegments = useMemo(() => {
    const segs = [];
    const step = SWEEP / GRADIENT_SEGMENTS;
    for (let i = 0; i < GRADIENT_SEGMENTS; i++) {
      const a0 = START_ANGLE + i * step;
      const a1 = START_ANGLE + (i + 1) * step;
      const mid = (a0 + a1) / 2;
      const bpmAtMid = angleToBpm(mid, anchors);
      segs.push({ a0, a1, color: colorForBpm(bpmAtMid) });
    }
    return segs;
  }, [anchors]);

  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const trackR = 128;
  const tickOuterR = 122;
  const pipR = trackR;

  const pointerAngle = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const scale = size / rect.width;
    const x = (e.clientX - rect.left) * scale - cx;
    const y = (e.clientY - rect.top) * scale - cy;
    let deg = (Math.atan2(y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }, []);

  // Live value while dragging: snaps per-move only if "snap on release" is off.
  const liveValueFromEvent = useCallback(
    (e) => {
      const angle = pointerAngle(e);
      if (snap && !snapOnRelease) return nearestTickByAngle(angle, anchors);
      const raw = angleToBpm(angle, anchors);
      return Math.round(raw);
    },
    [pointerAngle, anchors, snap, snapOnRelease]
  );

  // Value on release: always snaps (if snap is on), regardless of the
  // "snap on release" mode -- that toggle only changes behavior *during* drag.
  const finalValueFromEvent = useCallback(
    (e) => {
      const angle = pointerAngle(e);
      return snap ? nearestTickByAngle(angle, anchors) : Math.round(angleToBpm(angle, anchors));
    },
    [pointerAngle, anchors, snap]
  );

  const onPointerDown = useCallback(
    (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      setBpm(liveValueFromEvent(e));
    },
    [liveValueFromEvent]
  );

  const onPointerMove = useCallback(
    (e) => {
      if (!dragging) return;
      setBpm(liveValueFromEvent(e));
    },
    [dragging, liveValueFromEvent]
  );

  const onPointerUp = useCallback(
    (e) => {
      if (dragging) setBpm(finalValueFromEvent(e));
      setDragging(false);
    },
    [dragging, finalValueFromEvent]
  );

  const step = (dir) => {
    setBpm((prev) => {
      if (snap) {
        const currentAngle = bpmToAngle(prev, anchors);
        const currentTick = nearestTickByAngle(currentAngle, anchors);
        const idx = anchors.findIndex((a) => a.bpm === currentTick);
        const nextIdx = clamp(idx + dir, 0, anchors.length - 1);
        return anchors[nextIdx].bpm;
      }
      return clamp(prev + dir, MIN_BPM, MAX_BPM);
    });
  };

  const currentAngle = bpmToAngle(bpm, anchors);
  const pip = polar(cx, cy, pipR, currentAngle);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#ffffff",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "ui-serif, Georgia, 'Times New Roman', serif",
        padding: 24,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 380,
          background: "#ffffff",
          borderRadius: 28,
          padding: "28px 20px 22px",
          boxShadow: "0 8px 28px rgba(244,163,97,0.18)",
          border: "1px solid #f6ddc4",
        }}
      >
        <div
          style={{
            textAlign: "center",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            fontSize: 11,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            color: "#d98a4a",
            marginBottom: 8,
          }}
        >
          Gardner Coda &middot; Tempo
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${size} ${size}`}
          width="100%"
          height="auto"
          style={{ display: "block", touchAction: "none", userSelect: "none" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {gradientMode ? (
            // Full-range monochromatic gradient track (always 40-240),
            // thumb rides on top to show the current position.
            gradientSegments.map((seg, i) => (
              <path
                key={i}
                d={arcPath(cx, cy, trackR, seg.a0, seg.a1)}
                fill="none"
                stroke={seg.color}
                strokeWidth={10}
                strokeLinecap="butt"
              />
            ))
          ) : (
            <>
              {/* Base track */}
              <path
                d={arcPath(cx, cy, trackR, START_ANGLE, END_ANGLE)}
                fill="none"
                stroke="#fbe4cd"
                strokeWidth={10}
                strokeLinecap="round"
              />
              {/* Filled progress from MIN to current value -- optional */}
              {showFill && (
                <path
                  d={arcPath(cx, cy, trackR, START_ANGLE, currentAngle)}
                  fill="none"
                  stroke={dragging ? "#e88b3f" : "#F4A361"}
                  strokeWidth={10}
                  strokeLinecap="round"
                />
              )}
            </>
          )}

          {/* Tick marks: only at MM values, positioned per current spacing mix */}
          {anchors.map(({ bpm: t, angle: a }) => {
            const isLabeled = labelTicks.has(t);
            const r1 = tickOuterR - (isLabeled ? 16 : 9);
            const p0 = polar(cx, cy, tickOuterR, a);
            const p1 = polar(cx, cy, r1, a);
            return (
              <line
                key={t}
                x1={p0.x}
                y1={p0.y}
                x2={p1.x}
                y2={p1.y}
                stroke="#3a2f26"
                strokeWidth={isLabeled ? 2.5 : 1.2}
                opacity={isLabeled ? 0.75 : 0.35}
              />
            );
          })}

          {/* Labels: recomputed from labelMix, positioned via the tick/thumb
              spacing mix so they always sit on their actual tick */}
          {anchors
            .filter(({ bpm: t }) => labelTicks.has(t))
            .map(({ bpm: t, angle: a }) => {
              const p = polar(cx, cy, tickOuterR - 32, a);
              return (
                <text
                  key={t}
                  x={p.x}
                  y={p.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={13}
                  fill="#8a5a2e"
                  fontFamily="ui-serif, Georgia, serif"
                >
                  {t}
                </text>
              );
            })}

          {/* Drag thumb */}
          <circle
            cx={pip.x}
            cy={pip.y}
            r={dragging ? 12 : 10}
            fill="#ffffff"
            stroke="#F4A361"
            strokeWidth={3}
          />

          {/* Center readout */}
          <text
            x={cx}
            y={cy - 6}
            textAnchor="middle"
            fontSize={54}
            fill="#2b2420"
            fontFamily="ui-serif, Georgia, serif"
          >
            {Math.round(bpm)}
          </text>
          <text
            x={cx}
            y={cy + 20}
            textAnchor="middle"
            fontSize={12}
            letterSpacing="0.14em"
            fill="#d98a4a"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            BPM
          </text>
          <text
            x={cx}
            y={cy + 42}
            textAnchor="middle"
            fontSize={13}
            fontStyle="italic"
            fill="#6b5a4a"
            fontFamily="ui-serif, Georgia, serif"
          >
            {tempoName(bpm)}
          </text>
        </svg>

        {/* Controls row: sits in the bottom gap of the dial */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            marginTop: 6,
          }}
        >
          <button onClick={() => step(-1)} style={btnStyle} aria-label="Decrease tempo">
            &minus;
          </button>
          <label style={labelStyle}>
            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
            Snap to MM
          </label>
          <button onClick={() => step(1)} style={btnStyle} aria-label="Increase tempo">
            +
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            marginTop: 10,
            flexWrap: "wrap",
          }}
        >
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={snapOnRelease}
              onChange={(e) => setSnapOnRelease(e.target.checked)}
            />
            Snap on release only
          </label>
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={showFill}
              onChange={(e) => setShowFill(e.target.checked)}
              disabled={gradientMode}
            />
            Show dial fill (min&rarr;thumb)
          </label>
          <label style={labelStyle}>
            <input
              type="checkbox"
              checked={gradientMode}
              onChange={(e) => setGradientMode(e.target.checked)}
            />
            Color gradient (40&rarr;240)
          </label>
        </div>

        {/* Spacing experiment sliders */}
        <SpacingSlider
          label="Tick / Thumb Spacing"
          value={spacingMix}
          onChange={setSpacingMix}
        />
        <SpacingSlider
          label="MM Label Spacing"
          value={labelMix}
          onChange={setLabelMix}
        />

        <div
          style={{
            textAlign: "center",
            marginTop: 14,
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            fontSize: 11,
            color: "#a99485",
          }}
        >
          Press and drag anywhere in the dial &mdash; the thumb follows your
          finger's angle directly &middot; use &minus;/+ for single steps
        </div>
      </div>
    </div>
  );
}

function SpacingSlider({ label, value, onChange }) {
  return (
    <div style={{ marginTop: 16, padding: "0 4px" }}>
      <div
        style={{
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          fontSize: 10,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "#8a7460",
          marginBottom: 2,
        }}
      >
        {label}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          fontSize: 10,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: "#a99485",
          marginBottom: 4,
        }}
      >
        <span>Even BPM</span>
        <span>Even MM</span>
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", accentColor: "#F4A361" }}
      />
      <div
        style={{
          textAlign: "center",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          fontSize: 11,
          color: "#a99485",
          marginTop: 2,
        }}
      >
        mix: {value.toFixed(2)}
      </div>
    </div>
  );
}

const labelStyle = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
  fontSize: 12,
  color: "#6b5a4a",
};

const btnStyle = {
  width: 40,
  height: 40,
  borderRadius: "50%",
  border: "1px solid #F4A361",
  background: "#ffffff",
  color: "#d97a2e",
  fontSize: 20,
  lineHeight: "40px",
  cursor: "pointer",
  boxShadow: "0 1px 3px rgba(244,163,97,0.25)",
};
