'use strict';
/**
 * Small, safe Markdown subset for CMS text: ## / ### headings, paragraphs, "- " lists, **bold**, *italic*, [links](url).
 * Everything is HTML-escaped first; only these constructs produce tags. Links are limited to https, http, mailto, tel, / and #.
 */
const { h } = require('./html');

const SAFE_URL = /^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+|tel:\+?[0-9 ()-]+|\/(?![/\\])[^\s<>"']*|#[A-Za-z0-9_-]+)$/i;

function inline(s) {
  return s
    .replace(/\[([^\]]{1,200})\]\(([^)\s]{1,500})\)/g, (m, text, url) => {
      const u = url.replace(/&amp;/g, '&');
      if (!SAFE_URL.test(u)) return text;
      const ext = /^https?:/i.test(u);
      return `<a href="${h(u)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

/** tokens: { name: value } replaces {{name}} with escaped values (values may contain Markdown, e.g. lists). */
function md(text, tokens = {}, { headingOffset = 0 } = {}) {
  let src = String(text || '').replace(/\r\n/g, '\n');
  src = src.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (m, k) => (tokens[k] !== undefined ? String(tokens[k]) : m));
  const lines = src.split('\n');
  const out = [];
  let para = [], list = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(h(para.join(' ')))}</p>`); para = []; } };
  const flushList = () => { if (list.length) { out.push(`<ul>${list.map(li => `<li>${inline(h(li))}</li>`).join('')}</ul>`); list = []; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{2,4})\s+(.+)$/))) {
      flushPara(); flushList();
      const lvl = Math.min(6, m[1].length + headingOffset);
      out.push(`<h${lvl}>${inline(h(m[2].trim()))}</h${lvl}>`);
      continue;
    }
    if ((m = line.match(/^\s*[-*]\s+(.+)$/))) { flushPara(); list.push(m[1]); continue; }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList();
  return out.join('\n');
}

/** Plain text (for meta descriptions) from Markdown. */
const mdText = (text, max = 160) => {
  const s = String(text || '').replace(/\{\{[^}]+\}\}/g, '').replace(/^#{1,6}\s+/gm, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : s;
};

module.exports = { md, mdText, SAFE_URL };
