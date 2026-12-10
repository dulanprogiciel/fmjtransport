'use strict';
// Production build: minifies public and admin JS/CSS into dist/, copies other assets, writes a hash manifest for cache busting.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, f.name), d = path.join(dest, f.name);
    if (f.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}

const manifest = {};
let total = 0;
for (const area of ['public', 'admin']) {
  const src = path.join(root, area);
  const out = path.join(dist, area);
  copyDir(src, out);
  const minify = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'assets') walk(p); } else if (/\.(js|css)$/.test(f.name)) minify.push(p);
    }
  })(out);
  for (const file of minify) {
    const code = fs.readFileSync(file, 'utf8');
    const r = esbuild.transformSync(code, { loader: file.endsWith('.css') ? 'css' : 'js', minify: true, target: file.endsWith('.css') ? ['chrome100', 'safari15', 'firefox100'] : 'es2020', legalComments: 'none' });
    fs.writeFileSync(file, r.code);
    const rel = `/${path.relative(out, file).split(path.sep).join('/')}`;
    if (area === 'public') manifest[rel] = crypto.createHash('sha256').update(r.code).digest('hex').slice(0, 10);
    total += 1;
    console.log(`  ${area}${rel}  ${(code.length / 1024).toFixed(1)} KB -> ${(r.code.length / 1024).toFixed(1)} KB`);
  }
}
fs.writeFileSync(path.join(dist, 'public', 'asset-manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Build complete: ${total} files minified into dist/. Start with NODE_ENV=production npm start.`);
