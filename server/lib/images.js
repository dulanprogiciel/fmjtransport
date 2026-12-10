'use strict';
/**
 * Image processing with sharp: strips metadata (EXIF, GPS), applies the camera orientation, limits the size of the stored
 * original and generates responsive WebP variants and a thumbnail. SVG and GIF files are stored as uploaded.
 */
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

sharp.cache(false);
const MAX_SIDE = 2560;
const WIDTHS = [480, 960, 1600];
const PROCESSABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

const opts = { limitInputPixels: 60e6, failOn: 'error' };

/** Returns { buffer, width, height, ext, mime } with metadata removed. */
async function sanitiseOriginal(buffer, mime) {
  if (!PROCESSABLE.has(mime)) return null;
  let img = sharp(buffer, opts).rotate(); // apply EXIF orientation, then metadata is dropped on output
  const meta = await sharp(buffer, opts).metadata();
  const w = meta.autoOrient?.width || meta.width, h = meta.autoOrient?.height || meta.height;
  if (Math.max(w, h) > MAX_SIDE) img = img.resize({ width: w >= h ? MAX_SIDE : null, height: h > w ? MAX_SIDE : null, withoutEnlargement: true });
  let out;
  if (mime === 'image/jpeg') out = img.jpeg({ quality: 86, mozjpeg: true });
  else if (mime === 'image/png') out = img.png({ compressionLevel: 9, palette: false });
  else if (mime === 'image/webp') out = img.webp({ quality: 84 });
  else out = img.avif({ quality: 60 });
  const { data, info } = await out.toBuffer({ resolveWithObject: true });
  return { buffer: data, width: info.width, height: info.height };
}

/** Writes WebP variants next to the original. Returns { widths: [{ w, path }], thumb } with paths relative to the media root. */
async function makeVariants(absOriginal, relOriginal, mediaRoot) {
  const meta = await sharp(absOriginal, opts).metadata();
  if (!meta.width) return null;
  const dir = path.posix.dirname(relOriginal);
  const base = path.posix.basename(relOriginal).replace(/\.[^.]+$/, '');
  const out = { widths: [], thumb: null };
  fs.mkdirSync(path.join(mediaRoot, dir, '_v'), { recursive: true });
  for (const w of WIDTHS) {
    if (w > meta.width && out.widths.length) break;
    const width = Math.min(w, meta.width);
    const rel = path.posix.join(dir, '_v', `${base}-${width}.webp`);
    await sharp(absOriginal, opts).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toFile(path.join(mediaRoot, rel));
    out.widths.push({ w: width, path: rel });
    if (width === meta.width) break;
  }
  const thumb = path.posix.join(dir, '_v', `${base}-thumb.webp`);
  await sharp(absOriginal, opts).rotate().resize({ width: 360, height: 270, fit: 'cover', position: 'attention' }).webp({ quality: 72 }).toFile(path.join(mediaRoot, thumb));
  out.thumb = thumb;
  return out;
}

module.exports = { sanitiseOriginal, makeVariants, PROCESSABLE, WIDTHS };
