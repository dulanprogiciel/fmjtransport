'use strict';
/** File-type sniffing and image dimension parsing without native dependencies. */

// Allowlist for new uploads. Legacy records of other types (e.g. DOC, MOV from V2) remain readable but cannot be uploaded again.
const TYPES = {
  image: {
    'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/webp': ['webp'], 'image/avif': ['avif'], 'image/gif': ['gif'], 'image/svg+xml': ['svg'],
  },
  video: { 'video/mp4': ['mp4', 'm4v'], 'video/webm': ['webm'] },
  document: {
    'application/pdf': ['pdf'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
    'text/plain': ['txt'],
  },
};
const ALLOWED_LABEL = 'JPG, PNG, WebP, AVIF, GIF, SVG, MP4, WebM, PDF, DOCX, TXT';
// Never accepted, whatever the content looks like.
const BLOCKED_EXT = /\.(html?|xhtml|shtml|svgz|js|mjs|cjs|php\d?|phtml|asp|aspx|jsp|cgi|pl|py|rb|sh|bash|bat|cmd|com|exe|dll|msi|scr|ps1|vbs|vbe|wsf|jar|apk|app|hta|lnk|reg|docm|dotm|xlsm|pptm|doc|xls|ppt|rtf|swf)$/i;

/** Detect a type from magic bytes. Returns { kind, mime, ext } or null. */
function sniff(buf, filename = '') {
  const b = buf;
  const ext = String(filename).split('.').pop().toLowerCase();
  const at = (off, bytes) => bytes.every((x, i) => b[off + i] === x);
  if (b.length < 4) return null;
  if (at(0, [0xff, 0xd8, 0xff])) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, [0x89, 0x50, 0x4e, 0x47])) return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (at(0, [0x47, 0x49, 0x46, 0x38])) return { kind: 'image', mime: 'image/gif', ext: 'gif' };
  if (b.length >= 12 && at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  if (b.length >= 12 && at(4, [0x66, 0x74, 0x79, 0x70])) {
    const brand = b.slice(8, 12).toString('latin1');
    if (brand === 'avif' || brand === 'avis') return { kind: 'image', mime: 'image/avif', ext: 'avif' };
    if (brand === 'qt  ') return null; // QuickTime: not reliably playable in browsers; export as MP4
    return { kind: 'video', mime: 'video/mp4', ext: 'mp4' };
  }
  if (at(0, [0x1a, 0x45, 0xdf, 0xa3])) return { kind: 'video', mime: 'video/webm', ext: 'webm' };
  if (ext === 'svg' || /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.slice(0, 2048).toString('utf8'))) {
    if (/<svg[\s>]/i.test(b.slice(0, 4096).toString('utf8'))) return { kind: 'image', mime: 'image/svg+xml', ext: 'svg' };
  }
  if (at(0, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { kind: 'document', mime: 'application/pdf', ext: 'pdf' };
  if (at(0, [0x50, 0x4b, 0x03, 0x04]) && ext === 'docx') return { kind: 'document', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' };
  if (ext === 'txt' && isPlainText(b)) return { kind: 'document', mime: 'text/plain', ext: 'txt' };
  return null;
}

function isPlainText(b) {
  if (b.includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return true; } catch { return false; }
}

/** Entry names of a ZIP file, read from its central directory. */
function zipEntries(b) {
  const names = [];
  for (let i = 0; i < b.length - 46 && names.length < 5000; i++) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x01 && b[i + 3] === 0x02) {
      const len = b.readUInt16LE(i + 28);
      names.push(b.slice(i + 46, i + 46 + len).toString('utf8'));
      i += 45 + len;
    }
  }
  return names;
}

/** Extra safety checks for uploaded documents. Returns an error message, or null when acceptable. */
function documentProblem(buf, t) {
  if (t.ext === 'pdf') {
    const s = buf.toString('latin1');
    if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(s)) return 'This PDF contains scripts, embedded files or launch actions and was refused. Export it again as a plain PDF (for example with "Print to PDF").';
    if (!/%%EOF\s*$/.test(s.slice(-2048))) return 'This PDF file looks incomplete or damaged.';
    return null;
  }
  if (t.ext === 'docx') {
    const names = zipEntries(buf);
    if (!names.includes('word/document.xml') || !names.includes('[Content_Types].xml')) return 'This file is not a valid Word (.docx) document.';
    if (names.some(n => /vbaProject\.bin$|oleObject|activeX|\.(exe|dll|js|vbs|bat|cmd|ps1|jar|scr|msi|com)$/i.test(n))) return 'This Word document contains macros, embedded objects or programs and was refused.';
    return null;
  }
  if (t.ext === 'txt') return isPlainText(buf) ? null : 'Text files must be plain UTF-8 text.';
  return null;
}

/** The file name must not use a dangerous extension and must match the detected content kind. */
function extensionProblem(filename, t) {
  const name = String(filename || '');
  if (BLOCKED_EXT.test(name) || /\.(html?|php|js|exe)\./i.test(name)) return 'This type of file is not allowed.';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const okExts = Object.values(TYPES[t.kind] || {}).flat();
  if (ext && !okExts.includes(ext)) return `The file extension .${ext} does not match its content (${t.ext.toUpperCase()}).`;
  return null;
}

/** Refuse SVGs that could run code or load external content. */
function svgIsSafe(buf) {
  const s = buf.toString('utf8');
  return !/<script|<foreignObject|<iframe|<embed|<object|<handler|<listener|\son[a-z]+\s*=|javascript:|vbscript:|data:text\/html|data:image\/svg|<!ENTITY|@import|url\(\s*['"]?\s*(https?:|\/\/)|(xlink:)?href\s*=\s*["']\s*(https?:|\/\/|data:)/i.test(s);
}

/** Width/height for JPEG, PNG, GIF, WebP and SVG. Returns null if unknown. */
function imageSize(b) {
  try {
    const head = b.slice(0, 4096).toString('utf8');
    if (/<svg[\s>]/i.test(head)) {
      const tag = head.match(/<svg[^>]*>/i)?.[0] || '';
      const w = parseFloat(tag.match(/\swidth=["']([\d.]+)/i)?.[1]);
      const h = parseFloat(tag.match(/\sheight=["']([\d.]+)/i)?.[1]);
      const vb = tag.match(/viewBox=["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (w && h) return { width: Math.round(w), height: Math.round(h) };
      if (vb) return { width: Math.round(+vb[1]), height: Math.round(+vb[2]) };
      return null;
    }
    if (b[0] === 0x89 && b[1] === 0x50) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b.slice(0, 3).toString('latin1') === 'GIF') return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        const len = b.readUInt16BE(i + 2);
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(m)) {
          return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
    }
    if (b.slice(8, 12).toString('latin1') === 'WEBP') {
      const chunk = b.slice(12, 16).toString('latin1');
      if (chunk === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const bits = b.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
  } catch { /* fall through */ }
  return null;
}

function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'item';
}

module.exports = { TYPES, ALLOWED_LABEL, sniff, imageSize, slugify, svgIsSafe, documentProblem, extensionProblem, zipEntries, isPlainText };
