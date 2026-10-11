// Renders the app's icons from the EasyTiger logo (src/brand/tigerPath.ts) into
// public/: the browser-tab favicon.svg, and the PNGs that need a raster --
// apple-touch-icon.png (iOS won't take an SVG there) and the manifest's icons
// (vite.config.ts). Like `npm run palette`, the output is committed, so the
// build never runs this.
//
//   npm run icons
//
// The look is the header's in Light mode: the tiger in the default Color's
// (Violet Rich) --accent-text on its --accent-muted, the same Color as the
// manifest's theme_color. The icons can't follow the picked Color.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { TIGER_PATH } from '../src/brand/tigerPath.ts';

const BG = '#dfe0ff';
const FG = '#6158b2';

const publicPath = (name: string) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

// A size-unit square with the tiger centered at `scale` of its width. `radius`
// rounds the corners (transparent outside) -- 0 for full bleed, where the
// platform masks the shape itself.
function iconSvg(size: number, scale: number, radius: number): string {
  const tiger = size * scale;
  const offset = (size - tiger) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${radius}" fill="${BG}"/>` +
    `<path transform="translate(${offset} ${offset}) scale(${tiger / 100})" d="${TIGER_PATH}" fill="${FG}"/>` +
    `</svg>\n`
  );
}

function writePng(name: string, size: number, svg: string) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(publicPath(name), png);
  console.log(`wrote public/${name} (${size}x${size}, ${png.length} bytes)`);
}

// Browser tab: rounded, and the tiger as big as fits -- it's drawn at 16-32px.
writeFileSync(publicPath('favicon.svg'), iconSvg(100, 0.86, 18));
console.log('wrote public/favicon.svg');

// iOS rounds the corners itself and shows transparency as black: full bleed.
writePng('apple-touch-icon.png', 180, iconSvg(100, 0.74, 0));

// Manifest 'any': shown as is (desktop installs, Android without masking).
writePng('icon-192.png', 192, iconSvg(100, 0.78, 22));
writePng('icon-512.png', 512, iconSvg(100, 0.78, 22));

// Manifest 'maskable': Android crops to its own shape, keeping only the
// center circle of 80% diameter. The ears reach the tiger's top corners, so
// it has to fit well inside that circle.
writePng('icon-maskable-512.png', 512, iconSvg(100, 0.58, 0));
