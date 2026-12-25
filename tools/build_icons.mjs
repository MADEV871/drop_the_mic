// Génère les icônes de l'application et les écrans de démarrage iOS à partir de assets/favicon.svg.
// Usage : cd tools && npm install && npm run icons
// Réécrit aussi le bloc <!-- splash:start --> ... <!-- splash:end --> de index.html.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(root, 'assets', 'icons');
const splashDir = path.join(root, 'assets', 'splash');
const BG = '#050d1f';
const GLOW = '#2f80ff';

const source = fs.readFileSync(path.join(root, 'assets', 'favicon.svg'), 'utf8');
const inner = source.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const [, defs, art] = inner.match(/(<defs>[\s\S]*?<\/defs>)([\s\S]*)/) ?? [];
const rectRe = /<rect width="64" height="64" rx="18" fill="url\(#bg\)"\/>/;
if (!defs || !rectRe.test(art)) throw new Error('favicon.svg : structure inattendue (défs ou fond arrondi introuvables)');
const group = art.replace(rectRe, '');

// Logo arrondi (transparent aux coins) ou pleine surface (les systèmes appliquent leur propre masque)
function logoSvg(size, { bleed = false, scale = 1 } = {}) {
  const art = bleed
    ? `<rect width="64" height="64" fill="url(#bg)"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${group}</g>`
    : inner.slice(inner.indexOf('</defs>') + 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${defs}${art}</svg>`;
}

const png = (svg, file) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);

fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(splashDir, { recursive: true });

// Icônes d'application (Android / Chrome) et icône iOS
await png(logoSvg(192), path.join(iconsDir, 'icon-192.png'));
await png(logoSvg(512), path.join(iconsDir, 'icon-512.png'));
await png(logoSvg(512, { bleed: true, scale: 0.78 }), path.join(iconsDir, 'icon-maskable-512.png'));
await png(logoSvg(180, { bleed: true, scale: 0.9 }), path.join(iconsDir, 'apple-touch-icon.png'));

// Écrans de démarrage iOS : fond de l'app + logo au centre, comme l'écran de chargement du jeu
const iphones = [
  [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3],
  [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3]
];
const ipads = [
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2],
  [834, 1194, 2], [834, 1210, 2], [1024, 1366, 2], [1032, 1376, 2]
];
const devices = [
  ...iphones.map(([w, h, r]) => ({ w, h, r, orientation: 'portrait' })),
  ...ipads.flatMap(([w, h, r]) => [
    { w, h, r, orientation: 'portrait' },
    { w: h, h: w, r, orientation: 'landscape' }
  ])
];
const LOGO = 112; // taille du logo (px CSS) sur l'écran de chargement du jeu

function splashSvg(width, height, ratio) {
  const size = LOGO * ratio;
  const x = (width - size) / 2;
  const y = (height - size) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs><filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${15 * ratio}"/></filter></defs>
    <rect width="${width}" height="${height}" fill="${BG}"/>
    <rect x="${x}" y="${y + 10 * ratio}" width="${size}" height="${size}" rx="${size * 0.28}" fill="${GLOW}" opacity=".5" filter="url(#glow)"/>
    <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 64 64">${inner}</svg>
  </svg>`;
}

fs.readdirSync(splashDir).filter(f => f.endsWith('.png')).forEach(f => fs.unlinkSync(path.join(splashDir, f)));
const links = [];
for (const { w, h, r, orientation } of devices) {
  const pw = w * r;
  const ph = h * r;
  const name = `splash-${pw}x${ph}.png`;
  await png(splashSvg(pw, ph, r), path.join(splashDir, name));
  links.push(`  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: ${orientation})" href="assets/splash/${name}">`);
}

const htmlPath = path.join(root, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const block = /<!-- splash:start -->[\s\S]*?<!-- splash:end -->/;
if (!block.test(html)) throw new Error('index.html : marqueurs <!-- splash:start --> / <!-- splash:end --> introuvables');
fs.writeFileSync(htmlPath, html.replace(block, `<!-- splash:start -->\n${links.join('\n')}\n  <!-- splash:end -->`));

console.log(`Icônes : 4 fichiers dans assets/icons. Écrans de démarrage : ${devices.length} fichiers dans assets/splash.`);
