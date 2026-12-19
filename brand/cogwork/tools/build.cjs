#!/usr/bin/env node
/**
 * Build the Cogwork raster assets and platform icon containers.
 *
 * Usage:
 *   npm i --no-save sharp
 *   node brand/cogwork/tools/build.cjs
 *
 * Geometry comes from the 福康智擎 Cogengine mark in
 * `docs/logo-kit/svg/` (gear ring + rotor + core). This script never redraws
 * the mark: it only picks the approved variant per size and packs the icon
 * containers.
 *
 * Outputs (relative to the repo root):
 *   brand/cogwork/png/*      delivery PNGs (marks, app tiles, lockups)
 *   public/logo.png          in-app rounded brand tile (1024)
 *   build/icons/png/*.png    electron-builder icon set (rounded navy tile)
 *   build/icons/win/icon.ico Windows icon container
 *   build/icons/mac/icon.icns macOS icon container
 *   resources/tray/*         tray icons (simplified mark)
 */
const fs = require('fs');
const path = require('path');

const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '../../..');
const SVG_DIR = path.join(ROOT, 'brand/cogwork/svg');
const PNG_DIR = path.join(ROOT, 'brand/cogwork/png');

/** Mark sizes: 16/24 use the approved simplified form, 32+ the full mark. */
const MARK_SIZES = [
  { size: 16, source: 'cogwork-mark-simplified.svg' },
  { size: 24, source: 'cogwork-mark-simplified.svg' },
  { size: 32, source: 'cogwork-mark.svg' },
  { size: 48, source: 'cogwork-mark.svg' },
  { size: 64, source: 'cogwork-mark.svg' },
  { size: 128, source: 'cogwork-mark.svg' },
  { size: 256, source: 'cogwork-mark.svg' },
  { size: 512, source: 'cogwork-mark.svg' },
  { size: 1024, source: 'cogwork-mark.svg' },
];

/** OS app icons: navy plate keeps contrast on every launcher. */
const TILE_SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
const tileSource = (size) => (
  size <= 24 ? 'cogwork-app-tile-rounded-small.svg' : 'cogwork-app-tile-rounded.svg'
);

function svg(name) {
  return fs.readFileSync(path.join(SVG_DIR, name));
}

async function renderSquare(svgName, size, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp(svg(svgName), { density: Math.max(96, Math.ceil((size / 48) * 96)) })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  return outPath;
}

async function renderByWidth(svgName, width, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp(svg(svgName), { density: 192 })
    .resize({ width, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
  return outPath;
}

/** ICNS container with PNG payloads (ic07..ic14). */
function buildIcns(pngsBySize, outPath) {
  const entries = [
    ['ic07', 128],
    ['ic08', 256],
    ['ic09', 512],
    ['ic10', 1024],
    ['ic11', 32],
    ['ic12', 64],
    ['ic13', 256],
    ['ic14', 512],
  ];
  const chunks = entries.map(([type, size]) => {
    const png = pngsBySize.get(size);
    if (!png) throw new Error(`missing ${size}px icon for icns entry ${type}`);
    const header = Buffer.alloc(8);
    header.write(type, 0, 'ascii');
    header.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([header, png]);
  });
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(8);
  header.write('icns', 0, 'ascii');
  header.writeUInt32BE(body.length + 8, 4);
  fs.writeFileSync(outPath, Buffer.concat([header, body]));
}

/** ICO container with PNG payloads (Vista+ layout). */
function buildIco(pngsBySize, outPath, sizes) {
  const images = sizes.map((size) => {
    const png = pngsBySize.get(size);
    if (!png) throw new Error(`missing ${size}px icon for ico entry`);
    return { size, png };
  });
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const directory = Buffer.alloc(16 * images.length);
  let offset = 6 + directory.length;
  images.forEach((image, index) => {
    const entryOffset = index * 16;
    const dimension = image.size >= 256 ? 0 : image.size;
    directory.writeUInt8(dimension, entryOffset);
    directory.writeUInt8(dimension, entryOffset + 1);
    directory.writeUInt8(0, entryOffset + 2);
    directory.writeUInt8(0, entryOffset + 3);
    directory.writeUInt16LE(1, entryOffset + 4);
    directory.writeUInt16LE(32, entryOffset + 6);
    directory.writeUInt32LE(image.png.length, entryOffset + 8);
    directory.writeUInt32LE(offset, entryOffset + 12);
    offset += image.png.length;
  });

  fs.writeFileSync(
    outPath,
    Buffer.concat([header, directory, ...images.map((image) => image.png)]),
  );
}

async function main() {
  // Delivery marks.
  for (const { size, source } of MARK_SIZES) {
    await renderSquare(source, size, path.join(PNG_DIR, `mark-${size}.png`));
  }
  await renderSquare('cogwork-mark-mono.svg', 256, path.join(PNG_DIR, 'mark-mono-256.png'));
  await renderSquare('cogwork-mark-white.svg', 256, path.join(PNG_DIR, 'mark-white-256.png'));
  await renderSquare('cogwork-app-tile-rounded.svg', 1024, path.join(PNG_DIR, 'app-icon-1024.png'));
  await renderSquare('cogwork-app-tile-rounded.svg', 512, path.join(PNG_DIR, 'app-icon-512.png'));
  await renderSquare('cogwork-app-tile-rounded.svg', 256, path.join(PNG_DIR, 'app-icon-256.png'));
  await renderByWidth('cogwork-lockup-light.svg', 940, path.join(PNG_DIR, 'lockup-light-940.png'));
  await renderByWidth('cogwork-lockup-dark.svg', 940, path.join(PNG_DIR, 'lockup-dark-940.png'));
  await renderByWidth('cogwork-lockup-zh-light.svg', 940, path.join(PNG_DIR, 'lockup-zh-light-940.png'));
  await renderByWidth('cogwork-lockup-zh-dark.svg', 940, path.join(PNG_DIR, 'lockup-zh-dark-940.png'));

  // In-app and website shells all share the rounded brand tile. Both theme
  // slots exist for compatibility with older styles that swap by filename.
  await renderSquare('cogwork-app-tile-rounded.svg', 1024, path.join(ROOT, 'public/logo.png'));
  await renderSquare('cogwork-app-tile-rounded.svg', 1024, path.join(ROOT, 'public/logo-dark.png'));

  // electron-builder icon set (navy plate).
  const iconSet = new Map();
  for (const size of TILE_SIZES) {
    const out = path.join(ROOT, 'build/icons/png', `${size}x${size}.png`);
    await renderSquare(tileSource(size), size, out);
    iconSet.set(size, fs.readFileSync(out));
  }
  buildIco(iconSet, path.join(ROOT, 'build/icons/win/icon.ico'), [16, 24, 32, 48, 64, 128, 256]);
  buildIcns(iconSet, path.join(ROOT, 'build/icons/mac/icon.icns'));

  // Tray icons keep the sizes they replace: 22/44 macOS menu bar, 48 elsewhere.
  // macOS uses a black+alpha template image so the system tints it for light
  // and dark menu bars; other platforms keep the colour mark.
  await renderSquare('cogwork-tray-template.svg', 22, path.join(ROOT, 'resources/tray/tray-icon-mac.png'));
  await renderSquare('cogwork-tray-template.svg', 44, path.join(ROOT, 'resources/tray/tray-icon-mac@2x.png'));
  await renderSquare('cogwork-mark-simplified.svg', 48, path.join(ROOT, 'resources/tray/tray-icon.png'));
  const trayIco = new Map();
  for (const size of [16, 24, 32, 48]) {
    const out = path.join(PNG_DIR, `tray-${size}.png`);
    await renderSquare('cogwork-mark-simplified.svg', size, out);
    trayIco.set(size, fs.readFileSync(out));
  }
  buildIco(trayIco, path.join(ROOT, 'resources/tray/tray-icon.ico'), [16, 24, 32, 48]);

  console.log('Cogwork brand assets written.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
