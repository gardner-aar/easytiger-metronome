// Color math shared by scripts/generatePalette.ts (which derives the role
// tokens that have to meet a contrast bar) and scripts/auditPalette.ts (which
// reports whether they do). WCAG 2 relative luminance / contrast ratio, on
// opaque #rrggbb colors.

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`not a #rrggbb color: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as RGB;
}

export function rgbToHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

export function luminance([r, g, b]: RGB): number {
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRgb(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function luminanceHex(hex: string): number {
  return luminance(hexToRgb(hex));
}

export function contrastHex(a: string, b: string): number {
  return contrastRgb(hexToRgb(a), hexToRgb(b));
}

// `t` of the way from `a` toward `b` (0 = a, 1 = b), in sRGB.
export function mixHex(a: string, b: string, t: number): string {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  return rgbToHex(ra.map((v, i) => v + (rb[i] - v) * t) as RGB);
}

// ---------------------------------------------------------------------------
// OKLCH (Ottosson's OKLab): lightness/chroma/hue that track how colors LOOK.
// Making a pastel darker by mixing sRGB toward black turns it brown/grey;
// lowering OKLCH lightness at the same chroma and hue keeps it the same color,
// just deeper (a pastel orange becomes a burnt orange, not brown).
// ---------------------------------------------------------------------------

export type OKLCH = [number, number, number]; // L 0..1, C ~0..0.4, H degrees

const toLinear = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToOklch(hex: string): OKLCH {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360];
}

// null when the color falls outside the sRGB gamut.
function oklchToRgb([L, C, H]: OKLCH): RGB | null {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (lin.some((v) => v < -0.0005 || v > 1.0005)) return null;
  return lin.map((v) => Math.min(255, Math.max(0, fromLinear(Math.min(1, Math.max(0, v)))))) as RGB;
}

// OKLCH -> #rrggbb, pulling chroma down (same lightness and hue) until the
// color fits in sRGB.
export function oklchToHex([L, C, H]: OKLCH): string {
  for (let c = C; c > 0; c -= 0.002) {
    const rgb = oklchToRgb([L, c, H]);
    if (rgb) return rgbToHex(rgb);
  }
  return rgbToHex(oklchToRgb([L, 0, H]) ?? [0, 0, 0]);
}
