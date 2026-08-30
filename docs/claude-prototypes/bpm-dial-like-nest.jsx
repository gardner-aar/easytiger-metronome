import React, { useRef, useState, useCallback } from "react";

// ---- Domain constants -------------------------------------------------
const MIN_BPM = 40;
const MAX_BPM = 240;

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
const MAJOR_TICKS = new Set([40, 60, 80, 100, 120, 144, 160, 184, 208, 240]);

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

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function nearestMM(bpm) {
  return MM_TICKS.reduce((best, t) =>
    Math.abs(t - bpm) < Math.abs(best - bpm) ? t : best
  );
}

function bpmToAngle(bpm) {
  return START_ANGLE + ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * SWEEP;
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

// Normalize a raw 0-360 pointer angle into the dial's [START, END] space,
// clamping anything that falls inside the bottom gap to the nearer end.
function angleToBpmClamped(rawAngleDeg) {
  let a = rawAngleDeg;
  while (a < START_ANGLE - 1e-6) a += 360;
  if (a > END_ANGLE) {
    // In the gap: snap to whichever end is angularly closer.
    const distToEnd = a - END_ANGLE;
    const distToStartWrapped = START_ANGLE + 360 - a;
    a = distToEnd < distToStartWrapped ? END_ANGLE : START_ANGLE;
  }
  const t = (a - START_ANGLE) / SWEEP;
  return MIN_BPM + t * (MAX_BPM - MIN_BPM);
}

const PIXELS_PER_BPM = 4; // sensitivity for linear (non-angular) drag mode

export default function BPMDial() {
  const [bpm, setBpm] = useState(120);
  const [snap, setSnap] = useState(true);
  const [linearDrag, setLinearDrag] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [lastGesture, setLastGesture] = useState("");
  const svgRef = useRef(null);
  const drag = useRef(null); // { lastRawAngle, lastX, lastY, moved, startBpm }

  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const trackR = 128;
  const tickOuterR = 122;
  const pipR = trackR;

  const commit = useCallback(
    (raw) => {
      const v = clamp(raw, MIN_BPM, MAX_BPM);
      setBpm(snap ? nearestMM(v) : Math.round(v));
    },
    [snap]
  );

  const pointerLocal = useCallback((e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const scale = size / rect.width;
    const x = (e.clientX - rect.left) * scale - cx;
    const y = (e.clientY - rect.top) * scale - cy;
    let deg = (Math.atan2(y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return { x, y, deg };
  }, []);

  const onPointerDown = useCallback(
    (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y, deg } = pointerLocal(e);
      drag.current = {
        lastRawAngle: deg,
        lastX: x,
        lastY: y,
        moved: false,
        startBpm: bpm,
      };
      setDragging(true);
    },
    [pointerLocal, bpm]
  );

  const onPointerMove = useCallback(
    (e) => {
      if (!drag.current) return;
      const { x, y, deg } = pointerLocal(e);

      if (linearDrag) {
        // Non-angular mode: up or right increases BPM, down or left
        // decreases it, regardless of where on screen the drag happens.
        const dx = x - drag.current.lastX;
        const dy = y - drag.current.lastY;
        const metric = dx - dy; // right (+x) and up (-y) both add positively
        if (Math.abs(metric) > 1) drag.current.moved = true;
        drag.current.lastX = x;
        drag.current.lastY = y;
        if (drag.current.moved) {
          const bpmDelta = metric / PIXELS_PER_BPM;
          setBpm((prev) => {
            const next = clamp(prev + bpmDelta, MIN_BPM, MAX_BPM);
            return snap ? next : Math.round(next);
          });
          setLastGesture("drag (linear)");
        }
      } else {
        // Angular mode: angle traveled around the dial center maps to BPM
        // traveled, using the dial's own degrees-per-BPM ratio.
        let diff = deg - drag.current.lastRawAngle;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        if (Math.abs(diff) > 0.5) drag.current.moved = true;
        drag.current.lastRawAngle = deg;
        if (drag.current.moved) {
          const bpmDelta = (diff / SWEEP) * (MAX_BPM - MIN_BPM);
          setBpm((prev) => {
            const next = clamp(prev + bpmDelta, MIN_BPM, MAX_BPM);
            return snap ? next : Math.round(next);
          });
          setLastGesture("drag (angular)");
        }
      }
    },
    [pointerLocal, linearDrag, snap]
  );

  const onPointerUp = useCallback(
    (e) => {
      if (!drag.current) return;
      if (!drag.current.moved) {
        // Tap: jump straight to the value at this angle (same in both modes).
        const { deg } = pointerLocal(e);
        commit(angleToBpmClamped(deg));
        setLastGesture("tap");
      } else if (snap) {
        setBpm((prev) => nearestMM(prev));
      }
      drag.current = null;
      setDragging(false);
    },
    [pointerLocal, commit, snap]
  );

  const step = (dir) => {
    setBpm((prev) => {
      if (snap) {
        const idx = MM_TICKS.indexOf(nearestMM(prev));
        const nextIdx = clamp(idx + dir, 0, MM_TICKS.length - 1);
        return MM_TICKS[nextIdx];
      }
      return clamp(prev + dir, MIN_BPM, MAX_BPM);
    });
    setLastGesture("button");
  };

  const currentAngle = bpmToAngle(bpm);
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
        fontFamily:
          "ui-serif, Georgia, 'Times New Roman', serif",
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
          {/* Base track */}
          <path
            d={arcPath(cx, cy, trackR, START_ANGLE, END_ANGLE)}
            fill="none"
            stroke="#fbe4cd"
            strokeWidth={10}
            strokeLinecap="round"
          />
          {/* Filled progress from MIN to current value */}
          <path
            d={arcPath(cx, cy, trackR, START_ANGLE, currentAngle)}
            fill="none"
            stroke={dragging ? "#e88b3f" : "#F4A361"}
            strokeWidth={10}
            strokeLinecap="round"
          />

          {/* Tick marks: only at MM values */}
          {MM_TICKS.map((t) => {
            const a = bpmToAngle(t);
            const isMajor = MAJOR_TICKS.has(t);
            const r1 = tickOuterR - (isMajor ? 16 : 9);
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
                strokeWidth={isMajor ? 2.5 : 1.2}
                opacity={isMajor ? 0.75 : 0.35}
              />
            );
          })}

          {/* Labels at major ticks */}
          {[...MAJOR_TICKS].map((t) => {
            const a = bpmToAngle(t);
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

          {/* Drag pip */}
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
          <button
            onClick={() => step(-1)}
            style={btnStyle}
            aria-label="Decrease tempo"
          >
            &minus;
          </button>
          <button
            onClick={() => step(1)}
            style={btnStyle}
            aria-label="Increase tempo"
          >
            +
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 18,
            marginTop: 12,
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            fontSize: 12,
            color: "#6b5a4a",
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="checkbox"
              checked={snap}
              onChange={(e) => setSnap(e.target.checked)}
            />
            Snap to MM
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input
              type="checkbox"
              checked={linearDrag}
              onChange={(e) => setLinearDrag(e.target.checked)}
            />
            Linear drag (&uarr;/&rarr; = up)
          </label>
        </div>

        <div
          style={{
            textAlign: "center",
            marginTop: 14,
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            fontSize: 11,
            color: "#a99485",
          }}
        >
          {linearDrag
            ? "Drag up/right to increase, down/left to decrease"
            : "Drag anywhere on the dial to scrub"}{" "}
          &middot; tap the ring to jump &middot; use &minus;/+ for single
          steps
          {lastGesture && (
            <span style={{ display: "block", marginTop: 4, opacity: 0.7 }}>
              last input: {lastGesture}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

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
