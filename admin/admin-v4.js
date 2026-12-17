/* FMJ Transport administration, V4 screens: content manager, SEO, privacy & cookies, requests, users & security,
   backups, activity log, readiness, account. Uses the helpers exposed by admin.js (window.FMJA).
   Everything is rendered with escaped text: no HTML or script typed in the admin is ever executed. */
(() => {
  'use strict';
  const A = window.FMJA;
  if (!A) return;
  const { S, api, $, $$, esc, can, toast, showError, modal, confirmBox, shell, uploadMany, pickFromLibrary, fmtDate, fmtBytes } = A;
  const route = () => A.route();
  let SCHEMAS = null;
  const schemas = async () => (SCHEMAS = SCHEMAS || await api('GET', '/content/schemas'));
  const qs = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const pill = st => `<span class="pill pill--${esc(st)}">${esc(st)}</span>`;
  const pct = c => (c ? `<span class="comp${c.percent < 100 ? ' comp--warn' : ''}" title="${esc((c.missing || []).join(', '))}">${c.percent}%</span>` : '');
  const L = (v, lang = 'en') => (v && typeof v === 'object' ? v[lang] || '' : v || '');
  const COLL_PERM = { legal: 'legal:write' };
  const SINGLE_PERM = { seo: 'seo:write', theme: 'settings:write', company: 'settings:write', forms: 'settings:write' };
  const canColl = c => can(COLL_PERM[c] || 'content:write');

  // =====================================================================
  // Schema-driven field editor
  // =====================================================================
  const getAt = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
  const setAt = (obj, path, v) => { let o = obj; path.slice(0, -1).forEach((k, i) => { if (o[k] == null) o[k] = typeof path[i + 1] === 'number' ? [] : {}; o = o[k]; }); o[path[path.length - 1]] = v; };
  const P = path => esc(JSON.stringify(path));
  const mediaCache = new Map();
  async function warmMedia(fields, data) {
    const ids = new Set();
    const walk = (fs, d) => {
      for (const f of fs) {
        const v = d?.[f.key];
        if (['image', 'video'].includes(f.type) && typeof v === 'number') ids.add(v);
        if (['images', 'documents'].includes(f.type) && Array.isArray(v)) v.forEach(x => typeof x === 'number' && ids.add(x));
        if (f.type === 'repeater' && Array.isArray(v)) v.forEach(item => walk(f.fields, item));
        if (f.type === 'blocks' && Array.isArray(v)) v.forEach(b => walk(SCHEMAS.blocks[b.type]?.fields || [], b));
      }
    };
    walk(fields, data);
    await Promise.all([...ids].filter(id => !mediaCache.has(id)).map(id => api('GET', `/media/${id}`).then(m => mediaCache.set(id, m)).catch(() => mediaCache.set(id, null))));
  }
  const thumb = v => {
    if (typeof v === 'string' && v) return { src: v, name: v.split('/').pop() };
    const m = mediaCache.get(v);
    return m ? { src: m.thumb || m.url, name: m.title || m.original_filename, kind: m.resource_type, missingAlt: m.resource_type === 'image' && (!m.alt_en || !m.alt_fr) } : v ? { src: '', name: `#${v} (missing)` } : null;
  };
  const OPTIONS = {};
  async function loadOptions(fields) {
    for (const f of fields) {
      if (f.optionsFrom && !OPTIONS[f.optionsFrom]) {
        const r = await api('GET', `/content/${f.optionsFrom}`);
        OPTIONS[f.optionsFrom] = r.items.map(i => ({ value: String(i.id), label: L(i.data.name) || L(i.data.title) || `#${i.id}` }));
      }
      if (f.type === 'repeater') await loadOptions(f.fields);
    }
  }

  function fieldHtml(f, data, path, ro) {
    const v = getAt(data, path);
    const dis = ro ? ' disabled' : '';
    const id = `f_${path.join('_')}`;
    const help = f.help ? `<span class="hint">${esc(f.help)}</span>` : '';
    const req = f.required ? ' <span class="req" aria-hidden="true">*</span>' : '';
    const max = f.max ? ` maxlength="${f.max}"` : '';
    const counter = (val, mx) => (mx && ['text', 'textarea'].includes(f.type) ? `<span class="count">${String(val || '').length}/${mx}</span>` : '');
    const input = (lang, val) => {
      const p = lang ? [...path, lang] : path;
      const iid = lang ? `${id}_${lang}` : id;
      const attrs = `id="${iid}" data-path="${P(p)}"${max}${dis}`;
      switch (f.type) {
        case 'textarea': case 'markdown': return `<textarea ${attrs} rows="${f.type === 'markdown' ? 8 : 3}">${esc(val)}</textarea>`;
        case 'list': return `<textarea ${attrs.replace(max, '')} rows="4" data-list>${esc((val || []).join('\n'))}</textarea>`;
        case 'number': return `<input type="number" ${attrs} value="${esc(val ?? '')}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''} data-num>`;
        case 'color': return `<span class="row"><input type="color" ${attrs} value="${esc(val || '#000000')}"><code>${esc(val || '')}</code></span>`;
        case 'date': return `<input type="date" ${attrs} value="${esc(val || '')}">`;
        case 'email': return `<input type="email" ${attrs} value="${esc(val || '')}">`;
        case 'tel': return `<input type="tel" ${attrs} value="${esc(val || '')}">`;
        case 'link': return `<input type="text" ${attrs} value="${esc(val || '')}" placeholder="/fr/page, #quote or https://…" spellcheck="false">`;
        default: return `<input type="text" ${attrs} value="${esc(val || '')}">`;
      }
    };
    switch (f.type) {
      case 'bool': return `<label class="toggle">${esc(f.label)}<input type="checkbox" data-path="${P(path)}"${v ? ' checked' : ''}${dis}></label>${help}`;
      case 'select': {
        const opts = f.optionsFrom ? [{ value: '', label: '—' }, ...(OPTIONS[f.optionsFrom] || [])] : f.options.map(o => ({ value: o, label: o }));
        return `<label class="f" for="${id}">${esc(f.label)}${req}<select id="${id}" data-path="${P(path)}"${dis}>${opts.map(o => `<option value="${esc(o.value)}"${String(v ?? '') === String(o.value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>${help}</label>`;
      }
      case 'image': case 'video': {
        const t = thumb(v);
        return `<div class="f"><span class="f__label">${esc(f.label)}${req}</span>
          <div class="mpick">${t ? `${f.type === 'image' && t.src ? `<img src="${esc(t.src)}" alt="">` : `<span class="mpick__doc">${esc(f.type.toUpperCase())}</span>`}<span class="small">${esc(t.name)}${t.missingAlt ? ' · <span class="warn">alt text missing</span>' : ''}</span>` : '<span class="muted small">None</span>'}
          ${ro ? '' : `<span class="row"><button type="button" class="btn btn--sm" data-act="pick" data-kind="${f.type}" data-path="${P(path)}">${v ? 'Replace from library…' : 'Choose from library…'}</button><label class="btn btn--sm">${v ? 'Upload a replacement' : 'Upload'}<input type="file" hidden data-act="upload" data-kind="${f.type}" data-path="${P(path)}" accept="${f.type === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm'}"></label>${v ? `<button type="button" class="btn btn--sm" data-act="clear" data-path="${P(path)}">Remove</button>` : ''}</span>`}</div>${help}</div>`;
      }
      case 'images': case 'documents': {
        const list = Array.isArray(v) ? v : [];
        const kind = f.type === 'images' ? 'image' : 'document';
        return `<div class="f"><span class="f__label">${esc(f.label)}${req}</span>
          <ul class="mlist">${list.map((x, i) => { const t = thumb(x) || {}; return `<li>${kind === 'image' && t.src ? `<img src="${esc(t.src)}" alt="">` : '<span class="mpick__doc">DOC</span>'}<span class="small">${esc(t.name || '')}${t.missingAlt ? ' · <span class="warn">alt missing</span>' : ''}</span>${ro ? '' : `<span class="row"><button type="button" class="btn btn--xs" data-act="up" data-path="${P([...path, i])}" aria-label="Move up">↑</button><button type="button" class="btn btn--xs" data-act="down" data-path="${P([...path, i])}" aria-label="Move down">↓</button><button type="button" class="btn btn--xs" data-act="remove" data-path="${P([...path, i])}" aria-label="Remove">✕</button></span>`}</li>`; }).join('')}</ul>
          ${ro ? '' : `<span class="row"><button type="button" class="btn btn--sm" data-act="pickmany" data-kind="${kind}" data-path="${P(path)}">Add from library…</button><label class="btn btn--sm">Upload<input type="file" multiple hidden data-act="uploadmany" data-kind="${kind}" data-path="${P(path)}" accept="${kind === 'image' ? 'image/jpeg,image/png,image/webp' : '.pdf,.docx,.txt'}"></label></span>`}${help}</div>`;
      }
      case 'repeater': {
        const list = Array.isArray(v) ? v : [];
        return `<fieldset class="rep"><legend>${esc(f.label)}</legend>${list.map((item, i) => `<div class="rep__item"><div class="rep__head"><strong>#${i + 1}</strong>${ro ? '' : `<span class="row"><button type="button" class="btn btn--xs" data-act="up" data-path="${P([...path, i])}" aria-label="Move up">↑</button><button type="button" class="btn btn--xs" data-act="down" data-path="${P([...path, i])}" aria-label="Move down">↓</button><button type="button" class="btn btn--xs" data-act="remove" data-path="${P([...path, i])}" aria-label="Remove">✕</button></span>`}</div>
          ${f.fields.map(sf => fieldHtml(sf, data, [...path, i, sf.key], ro)).join('')}</div>`).join('')}
          ${ro ? '' : `<button type="button" class="btn btn--sm" data-act="add" data-path="${P(path)}">+ Add</button>`}${help}</fieldset>`;
      }
      case 'blocks': {
        const list = Array.isArray(v) ? v : [];
        return `<fieldset class="rep"><legend>${esc(f.label)}</legend>${list.map((b, i) => {
          const def = SCHEMAS.blocks[b.type];
          return `<div class="rep__item"><div class="rep__head"><strong>${esc(def?.label || b.type)}</strong>${ro ? '' : `<span class="row"><button type="button" class="btn btn--xs" data-act="up" data-path="${P([...path, i])}" aria-label="Move up">↑</button><button type="button" class="btn btn--xs" data-act="down" data-path="${P([...path, i])}" aria-label="Move down">↓</button><button type="button" class="btn btn--xs" data-act="remove" data-path="${P([...path, i])}" aria-label="Remove block">✕</button></span>`}</div>
          ${(def?.fields || []).map(sf => fieldHtml(sf, data, [...path, i, sf.key], ro)).join('')}</div>`;
        }).join('')}
          ${ro ? '' : `<span class="row"><label class="visually-hidden" for="${id}_add">Block type</label><select id="${id}_add">${Object.entries(SCHEMAS.blocks).map(([k, d]) => `<option value="${k}">${esc(d.label)}</option>`).join('')}</select><button type="button" class="btn btn--sm" data-act="addblock" data-path="${P(path)}" data-sel="${id}_add">+ Add block</button></span>`}</fieldset>`;
      }
      default: {
        if (f.i18n) {
          const val = v || {};
          const miss = l => (!String(l === 'list' ? '' : '').length && false);
          void miss;
          return `<div class="f f--i18n"><span class="f__label">${esc(f.label)}${req}</span>
            <div class="i18n">${['fr', 'en'].map(lang => `<label for="${id}_${lang}"><span class="lang">${lang.toUpperCase()}${(f.type === 'list' ? !(val[lang] || []).length : !String(val[lang] || '').trim()) ? ' <span class="warn">missing</span>' : ''}</span>${input(lang, val[lang])}${counter(val[lang], f.max)}</label>`).join('')}</div>${help}</div>`;
        }
        return `<label class="f" for="${id}">${esc(f.label)}${req}${input(null, v)}${counter(v, f.max)}${help}</label>`;
      }
    }
  }

  /** Renders a form for `fields` bound to `state.data`. onDirty is called after each change. */
  function bindEditor(root, fields, state, { ro = false, onDirty = () => {}, groups = true } = {}) {
    const draw = () => {
      const byGroup = {};
      for (const f of fields) (byGroup[groups && f.group ? f.group : ''] = byGroup[groups && f.group ? f.group : ''] || []).push(f);
      root.innerHTML = Object.entries(byGroup).map(([g, fs]) => `${g ? `<h3 class="grp">${esc(g)}</h3>` : ''}${fs.map(f => fieldHtml(f, state.data, [f.key], ro)).join('')}`).join('');
    };
    draw();
    const pathOf = el => JSON.parse(el.dataset.path);
    root.addEventListener('input', e => {
      const el = e.target.closest('[data-path]');
      if (!el || el.dataset.act) return;
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (el.hasAttribute('data-list')) val = el.value.split('\n').map(s => s.trim()).filter(Boolean);
      if (el.hasAttribute('data-num')) val = el.value === '' ? null : Number(el.value);
      setAt(state.data, pathOf(el), val);
      const c = el.parentElement.querySelector('.count');
      if (c && el.maxLength > 0) c.textContent = `${el.value.length}/${el.maxLength}`;
      if (el.type === 'color') { const code = el.parentElement.querySelector('code'); if (code) code.textContent = el.value; }
      onDirty();
    });
    root.addEventListener('change', async e => {
      const el = e.target;
      if (el.matches('select[data-path], input[type=checkbox][data-path]')) { setAt(state.data, pathOf(el), el.type === 'checkbox' ? el.checked : el.value); onDirty(); return; }
      if (el.dataset.act === 'upload' || el.dataset.act === 'uploadmany') {
        const path = pathOf(el);
        const got = await uploadMany([...el.files], { folder: 'content', accept: el.dataset.kind });
        got.forEach(m => mediaCache.set(m.id, m));
        if (!got.length) return;
        if (el.dataset.act === 'upload') setAt(state.data, path, got[0].id);
        else setAt(state.data, path, [...(getAt(state.data, path) || []), ...got.map(m => m.id)]);
        onDirty(); draw();
      }
    });
    root.addEventListener('click', async e => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const path = pathOf(b);
      const act = b.dataset.act;
      const parentPath = path.slice(0, -1);
      const idx = path[path.length - 1];
      if (act === 'pick') { const m = await pickFromLibrary(b.dataset.kind, [], true); if (!m) return; mediaCache.set(m.id, m); setAt(state.data, path, m.id); }
      else if (act === 'pickmany') { const ms = await pickFromLibrary(b.dataset.kind, getAt(state.data, path) || []); if (!ms.length) return; ms.forEach(m => mediaCache.set(m.id, m)); setAt(state.data, path, [...(getAt(state.data, path) || []), ...ms.map(m => m.id)]); }
      else if (act === 'clear') setAt(state.data, path, null);
      else if (act === 'remove') { const arr = getAt(state.data, parentPath); arr.splice(idx, 1); }
      else if (act === 'up' || act === 'down') { const arr = getAt(state.data, parentPath); const j = act === 'up' ? idx - 1 : idx + 1; if (j < 0 || j >= arr.length) return; [arr[idx], arr[j]] = [arr[j], arr[idx]]; }
      else if (act === 'add') setAt(state.data, path, [...(getAt(state.data, path) || []), {}]);
      else if (act === 'addblock') setAt(state.data, path, [...(getAt(state.data, path) || []), { type: $(`#${b.dataset.sel}`, root).value }]);
      else return;
      onDirty(); draw();
    });
    return { draw };
  }

  function guard(isDirty) { A.setGuard(quiet => (isDirty() ? (quiet ? true : window.confirm('You have unsaved changes. Leave this page?')) : true)); }

  function revisionsHtml(revs) {
    return `<div class="card"><div class="card__head"><h2>History</h2></div>${revs?.length ? `<ul class="revs">${revs.map(r => `<li><span>${fmtDate(r.created_at)} · ${esc(r.user_email || 'system')}${r.note ? ` · ${esc(r.note)}` : ''}${r.status ? ` · ${esc(r.status)}` : ''}</span><span class="row"><button type="button" class="btn btn--xs" data-rev-view="${r.id}">View</button><button type="button" class="btn btn--xs" data-rev-restore="${r.id}">Restore</button></span></li>`).join('')}</ul>` : '<p class="muted small">No earlier versions yet.</p>'}</div>`;
  }
  function bindRevisions(root, { restoreUrl = id => `/revisions/${id}/restore` } = {}) {
    root.addEventListener('click', async e => {
      const v = e.target.closest('[data-rev-view]');
      const r = e.target.closest('[data-rev-restore]');
      if (v) { const rev = await api('GET', `/revisions/${v.dataset.revView}`); modal(`<h2>Version from ${fmtDate(rev.created_at)}</h2><pre class="json">${esc(JSON.stringify(rev.data, null, 2))}</pre><div class="modal__foot"><button class="btn" data-close>Close</button></div>`, { wide: true }); }
      if (r) {
        const ok = await confirmBox({ title: 'Restore this version?', text: '<p>The current content is kept in the history, so you can undo this.</p>', confirmLabel: 'Restore' });
        if (!ok) return;
        try { await api('POST', restoreUrl(r.dataset.revRestore)); toast('Version restored'); A.setGuard(null); route(); } catch (err) { showError(err); }
      }
    });
  }

  // =====================================================================
  // Content: collections
  // =====================================================================
  async function viewCollection(coll) {
    const sc = await schemas();
    const def = sc.collections[coll];
    const trash = qs().get('trash') === '1';
    const r = await api('GET', `/content/${coll}${trash ? '?trash=1' : ''}`);
    const ro = !canColl(coll);
    const items = r.items;
    const byParent = id => items.filter(i => (i.parent_id || null) === id);
    const ordered = def.nested ? byParent(null).flatMap(p => [p, ...byParent(p.id).map(c => ({ ...c, child: true }))]).concat(items.filter(i => i.parent_id && !items.some(p => p.id === i.parent_id))) : items;
    const main = shell(`<div class="topline"><div><div class="crumbs">Website Content</div><h1>${esc(def.label)}${trash ? ' · Trash' : ''}</h1></div>
      <div class="actions">${trash ? `<a class="btn" href="#/content/${coll}">Back</a>` : `<a class="btn" href="#/content/${coll}?trash=1">Trash</a>${ro || def.system ? '' : `<a class="btn btn--red" href="#/content/${coll}/new">+ New ${esc(def.singular)}</a>`}`}</div></div>
      ${coll === 'legal' ? '<div class="notice">These pages are drafts prepared from the website\'s real settings. They are not legal advice: FMJ Transport (and legal counsel where needed) should review each one and tick “approved” before launch. Placeholders such as {{privacy_officer}} are filled from Privacy & Cookies.</div>' : ''}
      ${coll === 'nav' ? '<p class="muted">Drag or use the arrows to reorder. Set “parent” on an item to make a dropdown. The “Events” item is linked to Company Events (Events link & section).</p>' : ''}
      <div class="card"><table class="table"><thead><tr><th scope="col"><span class="visually-hidden">Order</span></th><th scope="col">${esc(def.fields.find(f => f.key === def.titleField)?.label || 'Title')}</th><th scope="col">Status</th><th scope="col">FR/EN complete</th><th scope="col">Updated</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody id="rows">${ordered.map(it => `<tr data-id="${it.id}"${!trash && !ro ? ' draggable="true"' : ''}>
        <td class="drag">${!trash && !ro ? '<span aria-hidden="true">⠿</span>' : ''}</td>
        <td>${it.child ? '<span class="muted">↳ </span>' : ''}<a href="#/content/${coll}/${it.id}"><strong>${esc(L(it.data[def.titleField], 'fr') || L(it.data[def.titleField], 'en') || `#${it.id}`)}</strong></a><div class="muted small">${esc(L(it.data[def.titleField], 'en'))}${it.system_key ? ` · <code>${esc(it.system_key)}</code>` : ''}</div></td>
        <td>${pill(it.status)}</td><td>${pct(it.completeness)}</td><td class="small">${fmtDate(it.updated_at)}</td>
        <td class="row">${trash ? `<button class="btn btn--sm" data-restore="${it.id}">Restore</button><button class="btn btn--sm btn--danger" data-destroy="${it.id}">Delete permanently</button>` : `${ro ? '' : `<button class="btn btn--xs" data-move="-1" aria-label="Move up">↑</button><button class="btn btn--xs" data-move="1" aria-label="Move down">↓</button>`}<a class="btn btn--sm" href="#/content/${coll}/${it.id}">Edit</a>`}</td></tr>`).join('') || `<tr><td colspan="6" class="muted">${trash ? 'Trash is empty.' : 'Nothing yet.'}</td></tr>`}</tbody></table></div>`);
    const tbody = $('#rows', main);
    const saveOrder = async () => {
      const ids = $$('tr[data-id]', tbody).map(tr => Number(tr.dataset.id));
      try { await api('PUT', `/content/${coll}/order`, { items: ids }); toast('Order saved'); } catch (e) { showError(e); route(); }
    };
    let dragEl = null;
    tbody.addEventListener('dragstart', e => { dragEl = e.target.closest('tr'); e.dataTransfer.effectAllowed = 'move'; });
    tbody.addEventListener('dragover', e => { e.preventDefault(); const tr = e.target.closest('tr'); if (tr && dragEl && tr !== dragEl) tr.after(dragEl); });
    tbody.addEventListener('drop', e => { e.preventDefault(); saveOrder(); });
    tbody.addEventListener('click', async e => {
      const mv = e.target.closest('[data-move]');
      if (mv) { const tr = mv.closest('tr'); if (mv.dataset.move === '-1' && tr.previousElementSibling) tr.previousElementSibling.before(tr); else if (mv.dataset.move === '1' && tr.nextElementSibling) tr.nextElementSibling.after(tr); saveOrder(); return; }
      const rs = e.target.closest('[data-restore]');
      if (rs) { try { await api('POST', `/content/item/${rs.dataset.restore}/restore`); toast('Restored as a draft or hidden item'); route(); } catch (err) { showError(err); } return; }
      const ds = e.target.closest('[data-destroy]');
      if (ds) {
        const ok = await confirmBox({ title: 'Delete permanently?', text: '<p>This removes the item and its history. It stays only in backups made earlier.</p>', confirmLabel: 'Delete permanently', danger: true, requireText: 'DELETE' });
        if (!ok) return;
        try { await api('DELETE', `/content/item/${ds.dataset.destroy}/permanent`, { confirm: 'DELETE' }); toast('Deleted'); route(); } catch (err) { showError(err); }
      }
    });
  }

  async function viewItem(coll, id) {
    const sc = await schemas();
    const def = sc.collections[coll];
    const isNew = id === 'new';
    const item = isNew ? { data: {}, status: def.statuses[0], revisions: [] } : await api('GET', `/content/item/${id}`);
    const ro = !canColl(coll);
    await loadOptions(def.fields);
    await warmMedia(def.fields, item.data);
    let parents = [];
    if (def.nested) parents = (await api('GET', `/content/${coll}`)).items.filter(i => i.id !== item.id && !i.parent_id);
    const state = { data: structuredClone(item.data || {}) };
    for (const f of def.fields) if (state.data[f.key] === undefined && f.default !== undefined) state.data[f.key] = f.default;
    let dirty = false;
    guard(() => dirty);
    const title = L(item.data?.[def.titleField], 'fr') || L(item.data?.[def.titleField], 'en') || (isNew ? `New ${def.singular}` : `#${item.id}`);
    const main = shell(`<div class="topline"><div><div class="crumbs"><a href="#/content/${coll}">${esc(def.label)}</a></div><h1>${esc(title)}</h1></div>
      <div class="actions">${item.previewUrl ? `<a class="btn" target="_blank" rel="noopener" href="${esc(item.previewUrl.fr)}">Preview FR ↗</a><a class="btn" target="_blank" rel="noopener" href="${esc(item.previewUrl.en)}">Preview EN ↗</a>` : ''}
      ${!isNew && !ro && !def.system ? '<button class="btn" id="dup">Duplicate</button>' : ''}</div></div>
      <div class="editor">
        <div class="card"><div id="fields"></div></div>
        <aside>
          <div class="card"><h2>Publishing</h2>
            <label class="f">Status<select id="st"${ro ? ' disabled' : ''}>${def.statuses.map(s => `<option${s === item.status ? ' selected' : ''}>${s}</option>`).join('')}</select><span class="hint">draft: not visible · published: live · hidden: kept but not shown · archived: kept for records</span></label>
            ${def.slugs ? `<label class="f">Address (FR)<input id="slug_fr" value="${esc(item.slug_fr || '')}" placeholder="generated from the title"${ro ? ' disabled' : ''} spellcheck="false"></label>
              <label class="f">Address (EN)<input id="slug_en" value="${esc(item.slug_en || '')}" placeholder="generated from the title"${ro ? ' disabled' : ''} spellcheck="false"></label>
              <p class="hint">Changing the address of a published page adds a permanent redirect from the old one automatically.</p>` : ''}
            ${def.nested ? `<label class="f">Parent (makes a dropdown)<select id="parent"${ro ? ' disabled' : ''}><option value="">None (top level)</option>${parents.map(p => `<option value="${p.id}"${p.id === item.parent_id ? ' selected' : ''}>${esc(L(p.data.label, 'fr'))}</option>`).join('')}</select></label>` : ''}
            ${!isNew ? `<p class="small muted">Translation: ${pct(item.completeness)} ${item.completeness?.missing?.length ? `(missing ${esc(item.completeness.missing.slice(0, 4).join(', '))})` : ''}</p>` : ''}
            ${ro ? '<p class="muted">Read only.</p>' : `<div class="actions"><button class="btn btn--red" id="save">Save</button>${!isNew && !item.system_key ? '<button class="btn btn--danger" id="del">Move to trash</button>' : ''}</div>`}
          </div>
          ${!isNew ? revisionsHtml(item.revisions) : ''}
        </aside>
      </div>`);
    bindEditor($('#fields', main), def.fields, state, { ro, onDirty: () => { dirty = true; } });
    ['st', 'slug_fr', 'slug_en', 'parent'].forEach(k => $(`#${k}`, main)?.addEventListener('input', () => { dirty = true; }));
    bindRevisions(main);
    $('#save', main)?.addEventListener('click', async () => {
      const body = { data: state.data, status: $('#st', main).value };
      if (def.slugs) { body.slug_fr = $('#slug_fr', main).value.trim(); body.slug_en = $('#slug_en', main).value.trim(); }
      if (def.nested) body.parent_id = $('#parent', main).value ? Number($('#parent', main).value) : null;
      try {
        const saved = isNew ? await api('POST', `/content/${coll}`, body) : await api('PUT', `/content/item/${item.id}`, body);
        if (!isNew && body.status !== item.status) await api('POST', `/content/item/${item.id}/status`, { status: body.status });
        dirty = false; A.setGuard(null);
        toast('Saved');
        if (isNew) location.hash = `#/content/${coll}/${saved.id}`; else route();
      } catch (e) { showError(e); }
    });
    $('#dup', main)?.addEventListener('click', async () => { try { const d = await api('POST', `/content/item/${item.id}/duplicate`); toast('Duplicated as a draft'); A.setGuard(null); location.hash = `#/content/${coll}/${d.id}`; } catch (e) { showError(e); } });
    $('#del', main)?.addEventListener('click', async () => {
      const ok = await confirmBox({ title: 'Move to trash?', text: '<p>The item is removed from the website. You can restore it from the trash.</p>', confirmLabel: 'Move to trash', danger: true });
      if (!ok) return;
      try { await api('DELETE', `/content/item/${item.id}`); A.setGuard(null); toast('Moved to trash'); location.hash = `#/content/${coll}`; } catch (e) { showError(e); }
    });
  }

  // =====================================================================
  // Content: singletons (homepage, company, footer, forms, theme, SEO)
  // =====================================================================
  async function viewSingleton(name) {
    const sc = await schemas();
    const def = sc.singletons[name];
    const r = await api('GET', `/content/settings/${name}`);
    const ro = !can(SINGLE_PERM[name] || 'content:write');
    await loadOptions(def.fields);
    await warmMedia(def.fields, r.data);
    const state = { data: structuredClone(r.data) };
    let dirty = false;
    guard(() => dirty);
    const sections = name === 'home' ? await api('GET', '/content/home-sections') : null;
    const main = shell(`<div class="topline"><div><div class="crumbs">${name === 'home' ? 'Website Content' : 'Website Settings'}</div><h1>${esc(def.label)}</h1></div>
      <div class="actions">${name === 'home' ? '<a class="btn" href="/fr/" target="_blank" rel="noopener">View homepage ↗</a>' : ''}${ro ? '' : '<button class="btn btn--red" id="save">Save</button>'}</div></div>
      ${name === 'company' ? '<div class="notice">This information appears on the website and in the structured data search engines read. Only enter facts FMJ Transport confirms (for example, do not tick 24/7 unless it is true).</div>' : ''}
      <div class="editor">
        <div class="card"><div id="fields"></div></div>
        <aside>
          ${sections ? `<div class="card"><h2>Homepage sections</h2><p class="hint">Order and visibility of the homepage sections.</p><ul class="secs" id="secs">${sections.items.map(s => `<li data-key="${s.key}" draggable="${!ro}"><span class="drag" aria-hidden="true">⠿</span><label class="check"><input type="checkbox"${s.visible ? ' checked' : ''}${ro ? ' disabled' : ''}> <span>${esc(sections.labels[s.key] || s.key)}</span></label>${ro ? '' : '<span class="row"><button type="button" class="btn btn--xs" data-m="-1" aria-label="Move up">↑</button><button type="button" class="btn btn--xs" data-m="1" aria-label="Move down">↓</button></span>'}</li>`).join('')}</ul>${ro ? '' : '<button class="btn btn--sm" id="saveSecs">Save section order</button>'}</div>` : ''}
          <div class="card"><h2>Translation</h2><p>${pct(r.completeness)} ${r.completeness?.missing?.length ? `<span class="small muted">Missing: ${esc(r.completeness.missing.join(', '))}</span>` : ''}</p></div>
          ${revisionsHtml(r.revisions)}
        </aside>
      </div>`);
    bindEditor($('#fields', main), def.fields, state, { ro, onDirty: () => { dirty = true; } });
    bindRevisions(main);
    $('#save', main)?.addEventListener('click', async () => {
      try { await api('PUT', `/content/settings/${name}`, { data: state.data }); dirty = false; A.setGuard(null); toast('Saved'); route(); } catch (e) { showError(e); }
    });
    const ul = $('#secs', main);
    if (ul) {
      let drag = null;
      ul.addEventListener('dragstart', e => { drag = e.target.closest('li'); });
      ul.addEventListener('dragover', e => { e.preventDefault(); const li = e.target.closest('li'); if (li && drag && li !== drag) li.after(drag); });
      ul.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const li = b.closest('li'); if (b.dataset.m === '-1' && li.previousElementSibling) li.previousElementSibling.before(li); else if (b.dataset.m === '1' && li.nextElementSibling) li.nextElementSibling.after(li); });
      $('#saveSecs', main)?.addEventListener('click', async () => {
        try { await api('PUT', '/content/home-sections', { items: $$('li', ul).map(li => ({ key: li.dataset.key, visible: $('input', li).checked })) }); toast('Section order saved'); } catch (e) { showError(e); }
      });
    }
  }

  // =====================================================================
  // Website text & labels (buttons, form labels, short messages)
  // =====================================================================
  async function viewUiText() {
    const r = await api('GET', '/ui-text');
    const ro = !can('content:write');
    const items = r.items;
    const groups = [...new Set(items.map(i => i.group))];
    // Current text per field: the saved value, or the default when nothing is saved.
    const current = Object.fromEntries(items.map(i => [i.key, { en: i.value.en || i.default.en, fr: i.value.fr || i.default.fr }]));
    let dirty = false;
    guard(() => dirty);
    const long = i => Math.max(i.default.en.length, i.default.fr.length) > 70;
    const field = (i, lang) => {
      const id = `ui_${i.key.replace(/\W/g, '_')}_${lang}`;
      const attrs = `id="${id}" data-key="${esc(i.key)}" data-lang="${lang}" maxlength="400" placeholder="${esc(i.default[lang])}"${ro ? ' disabled' : ''}`;
      return `<label for="${id}"><span class="lang">${lang.toUpperCase()}${i.value[lang] ? ' <span class="pill">edited</span>' : ''}</span>${long(i) ? `<textarea ${attrs} rows="2">${esc(current[i.key][lang])}</textarea>` : `<input type="text" ${attrs} value="${esc(current[i.key][lang])}">`}</label>`;
    };
    const main = shell(`<div class="topline"><div><div class="crumbs">Website Content</div><h1>Website text & labels</h1></div>
      <div class="actions">${ro ? '' : '<button class="btn btn--red" id="save">Save changes</button>'}</div></div>
      <p class="muted">Every button, form label and short message on the website, in French and English (${items.length} entries). Clear a field and save to restore its default text. Text in {curly brackets}, such as {phone}, is filled in automatically.</p>
      <div class="card"><div class="toolbar"><input type="search" id="uiq" placeholder="Search the texts" aria-label="Search the texts"><label class="check"><input type="checkbox" id="uiEdited"> <span>Only edited texts</span></label></div></div>
      ${groups.map(g => `<div class="card" data-group><div class="card__head"><h2>${esc(g)}</h2></div>
        ${items.filter(i => i.group === g).map(i => `<div class="f f--i18n" data-row="${esc(i.key)}" data-text="${esc(`${i.label} ${i.default.en} ${i.default.fr} ${i.value.en} ${i.value.fr}`.toLowerCase())}"${i.value.en || i.value.fr ? ' data-edited' : ''}>
          <span class="f__label">${esc(i.label)}${!ro && (i.value.en || i.value.fr) ? ` <button type="button" class="btn btn--xs" data-reset="${esc(i.key)}">Restore default</button>` : ''}</span>
          <div class="i18n">${field(i, 'fr')}${field(i, 'en')}</div></div>`).join('')}</div>`).join('')}`);

    main.addEventListener('input', e => {
      if (e.target.dataset.key) { dirty = true; return; }
      if (e.target.id === 'uiq') filter();
    });
    $('#uiEdited', main).addEventListener('change', filter);
    function filter() {
      const q = $('#uiq', main).value.trim().toLowerCase();
      const onlyEdited = $('#uiEdited', main).checked;
      $$('[data-row]', main).forEach(row => { row.hidden = (q && !row.dataset.text.includes(q)) || (onlyEdited && !row.hasAttribute('data-edited')); });
      $$('[data-group]', main).forEach(card => { card.hidden = !$$('[data-row]', card).some(row => !row.hidden); });
    }
    main.addEventListener('click', e => {
      const b = e.target.closest('[data-reset]');
      if (!b) return;
      const it = items.find(i => i.key === b.dataset.reset);
      $$(`[data-key="${CSS.escape(it.key)}"]`, main).forEach(el => { el.value = it.default[el.dataset.lang]; });
      dirty = true;
      toast('Default text restored. Save to apply it.');
    });
    $('#save', main)?.addEventListener('click', async () => {
      const values = {};
      $$('[data-key]', main).forEach(el => {
        const { key, lang } = el.dataset;
        const val = el.value.trim();
        if (val === current[key][lang]) return;
        (values[key] = values[key] || {})[lang] = val; // empty restores the default
      });
      if (!Object.keys(values).length) { toast('Nothing to save'); return; }
      try { const out = await api('PUT', '/ui-text', { values }); dirty = false; A.setGuard(null); toast(`Saved (${out.changed.length} text${out.changed.length === 1 ? '' : 's'} changed)`); route(); } catch (err) { showError(err); }
    });
  }

  // =====================================================================
  // Trash (all collections)
  // =====================================================================
  async function viewTrash() {
    const sc = await schemas();
    const lists = await Promise.all(Object.keys(sc.collections).map(c => api('GET', `/content/${c}?trash=1`).then(r => ({ c, items: r.items }))));
    shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Trash</h1></div></div>
      <p class="muted">Deleted content can be restored from here. Company events, clients and media have their own archive options.</p>
      ${lists.filter(l => l.items.length).map(l => `<div class="card"><div class="card__head"><h2>${esc(sc.collections[l.c].label)}</h2><a class="btn btn--sm" href="#/content/${l.c}?trash=1">Open</a></div><p>${l.items.length} item(s): ${l.items.slice(0, 5).map(i => esc(L(i.data[sc.collections[l.c].titleField], 'fr') || `#${i.id}`)).join(', ')}</p></div>`).join('') || '<div class="card"><p class="muted">Trash is empty.</p></div>'}`);
  }

  // =====================================================================
  // SEO & Search Visibility
  // =====================================================================
  async function viewSeo() {
    const tab = qs().get('tab') || 'checks';
    const tabs = [['checks', 'Checks'], ['settings', 'Global settings'], ['redirects', 'Redirects'], ['indexing', 'Indexing & launch'], ['verification', 'Search Console & analytics']];
    const head = `<div class="topline"><div><div class="crumbs">Website Settings</div><h1>SEO & Search Visibility</h1></div></div>
      <div class="tabs tabs--page">${tabs.map(([k, l]) => `<a href="#/seo?tab=${k}" class="${k === tab ? 'is-on' : ''}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
    if (tab === 'settings') {
      const sc = await schemas();
      const r = await api('GET', '/content/settings/seo');
      const ro = !can('seo:write');
      await warmMedia(sc.singletons.seo.fields, r.data);
      const state = { data: structuredClone(r.data) };
      let dirty = false; guard(() => dirty);
      const main = shell(`${head}<div class="editor"><div class="card"><div id="fields"></div>${ro ? '' : '<button class="btn btn--red" id="save">Save</button>'}</div>
        <aside><div class="card"><h2>Google result preview</h2><div id="gprev"></div></div><div class="card"><h2>Social sharing preview</h2><div id="sprev"></div></div>${revisionsHtml(r.revisions)}</aside></div>`);
      const prev = () => {
        const d = state.data;
        const t = `${L(d.home_title, 'fr') || 'FMJ Transport'}`;
        $('#gprev', main).innerHTML = googlePreview('https://fmj-transport.ca/fr/', t, L(d.home_description, 'fr'));
        const img = thumb(d.default_og_image);
        $('#sprev', main).innerHTML = `<div class="sprev">${img?.src ? `<img src="${esc(img.src)}" alt="">` : '<div class="sprev__noimg">No default sharing image</div>'}<div><small>FMJ-TRANSPORT.CA</small><strong>${esc(t)}</strong><p>${esc(L(d.home_og_description, 'fr') || L(d.home_description, 'fr'))}</p></div></div>`;
      };
      bindEditor($('#fields', main), sc.singletons.seo.fields, state, { ro, onDirty: () => { dirty = true; prev(); } });
      prev();
      bindRevisions(main);
      $('#save', main)?.addEventListener('click', async () => { try { await api('PUT', '/content/settings/seo', { data: state.data }); dirty = false; A.setGuard(null); toast('Saved'); route(); } catch (e) { showError(e); } });
      return;
    }
    if (tab === 'redirects') {
      const r = await api('GET', '/redirects');
      const ro = !can('seo:write');
      const main = shell(`${head}<div class="card"><p class="muted">Permanent (301) redirects send visitors and search engines from an old address to the new one. Redirects marked “auto” were added when a page address changed.</p>
        ${ro ? '' : `<form id="rf" class="row row--wrap"><label class="f">Old address<input name="from_path" placeholder="/old-page" required></label><label class="f">New address<input name="to_path" placeholder="/fr/services" required></label><label class="f">Type<select name="code"><option>301</option><option>302</option><option>308</option></select></label><button class="btn btn--red">Add</button></form>`}
        <table class="table"><thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Code</th><th scope="col">Hits</th><th scope="col"></th></tr></thead><tbody>
        ${r.items.map(x => `<tr><td><code>${esc(x.from_path)}</code>${x.auto ? ' <span class="pill">auto</span>' : ''}</td><td><code>${esc(x.to_path)}</code></td><td>${x.code}</td><td>${x.hits ?? ''}</td><td>${ro ? '' : `<button class="btn btn--xs btn--danger" data-del="${x.id}">Delete</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No redirects.</td></tr>'}</tbody></table></div>`);
      $('#rf', main)?.addEventListener('submit', async e => { e.preventDefault(); try { await api('POST', '/redirects', Object.fromEntries(new FormData(e.target))); toast('Redirect saved'); route(); } catch (err) { showError(err); } });
      main.addEventListener('click', async e => { const b = e.target.closest('[data-del]'); if (!b) return; try { await api('DELETE', `/redirects/${b.dataset.del}`); route(); } catch (err) { showError(err); } });
      return;
    }
    if (tab === 'indexing') {
      const r = await api('GET', '/seo/indexing');
      const main = shell(`${head}<div class="card"><h2>Search engine indexing</h2>
        <p>Search engines may index the website only when <strong>all</strong> of these are true. Otherwise robots.txt blocks crawling and every page carries <code>noindex</code>, so development, staging and localhost copies never appear in Google.</p>
        <ul class="checks-list">${r.conditions.map(c => `<li class="${c.ok ? 'ok' : 'no'}"><span aria-hidden="true">${c.ok ? '✓' : '✕'}</span> ${esc(c.label)}</li>`).join('')}</ul>
        <p>Effective now: <strong>${r.effective ? 'indexing allowed' : 'indexing blocked'}</strong>${r.changedAt ? ` · switch last changed ${fmtDate(r.changedAt)} by ${esc(r.changedBy)}` : ''}</p>
        ${can('seo:write') && can('settings:write') ? `<label class="toggle toggle--master">Launch approved: allow search engines on the production domain<input type="checkbox" id="idx"${r.allowSetting ? ' checked' : ''}></label><p class="hint">Turn this on only when FMJ Transport approves the public launch. You will be asked for your password.</p>` : ''}
        <p class="small"><a href="/robots.txt" target="_blank" rel="noopener">robots.txt ↗</a> · <a href="/sitemap.xml" target="_blank" rel="noopener">sitemap.xml ↗</a></p></div>`);
      $('#idx', main)?.addEventListener('change', async e => { try { await api('PUT', '/seo/indexing', { allow: e.target.checked }); toast('Saved'); route(); } catch (err) { showError(err); route(); } });
      return;
    }
    if (tab === 'verification') {
      const canPriv = can('privacy:manage');
      const p = canPriv ? await api('GET', '/privacy') : null;
      const main = shell(`${head}<div class="card"><h2>Verification codes</h2>
        ${canPriv ? `<p class="muted">Paste only the <code>content</code> value of the meta tag. Google and Bing verification adds a meta tag only; no script and no cookie.</p>
        <form id="vf"><label class="f">Google Search Console<input name="google" value="${esc(p.consent.verification.google)}" spellcheck="false"></label>
        <label class="f">Bing Webmaster Tools<input name="bing" value="${esc(p.consent.verification.bing)}" spellcheck="false"></label><button class="btn btn--red">Save</button></form>` : '<p class="muted">Needs the privacy permission.</p>'}</div>
        <div class="card"><h2>Analytics and advertising</h2><p>Google Analytics 4, Google Tag Manager and the Meta Pixel are configured in <a href="#/privacy">Privacy & Cookies</a>, because they may load only after a visitor accepts the matching cookie category. They are all off by default.</p>
        <h3>After launch</h3><ol class="small"><li>Verify the domain in Google Search Console (DNS TXT record or the meta code above) and submit <code>https://fmj-transport.ca/sitemap.xml</code>.</li><li>Do the same in Bing Webmaster Tools (it can import from Search Console).</li><li>Update the Google Business Profile website link to https://fmj-transport.ca and check the name, address and phone match the Company information page exactly.</li><li>If analytics is wanted, create a GA4 property and enter its G-… ID in Privacy & Cookies, then bump the consent version.</li></ol></div>`);
      $('#vf', main)?.addEventListener('submit', async e => { e.preventDefault(); try { await api('PUT', '/privacy/consent', { verification: Object.fromEntries(new FormData(e.target)) }); toast('Saved'); } catch (err) { showError(err); } });
      return;
    }
    // Checks
    const r = await api('GET', '/seo/checks');
    const main = shell(`${head}
      <div class="stats"><div class="stat"><strong>${r.summary.errors}</strong><span>Errors</span></div><div class="stat"><strong>${r.summary.warnings}</strong><span>Warnings</span></div><div class="stat"><strong>${r.pages.length}</strong><span>Pages checked</span></div></div>
      <p class="muted">${esc(r.note)}</p>
      <div class="card"><h2>Issues</h2>${r.issues.length ? `<ul class="issues">${r.issues.map(i => `<li class="sev-${i.severity}"><span class="pill pill--${i.severity === 'error' ? 'draft' : 'off'}">${i.severity}</span> ${esc(i.message)} ${i.collection && i.id ? `<a href="#/content/${i.collection}/${i.id}">Fix</a>` : i.url?.startsWith('#') ? `<a href="${esc(i.url)}">Fix</a>` : ''}</li>`).join('')}</ul>` : '<p>No issues found.</p>'}</div>
      <div class="card"><h2>Pages</h2><table class="table"><thead><tr><th scope="col">Page</th><th scope="col">Google preview</th></tr></thead><tbody>
      ${r.pages.map(p => `<tr><td><strong>${esc(p.label)}</strong><div class="muted small">${p.lang.toUpperCase()} · <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></div><div class="small">${p.title.length} / ${p.description.length} chars</div></td><td>${googlePreview(`https://fmj-transport.ca${p.url}`, p.title, p.description)}</td></tr>`).join('')}</tbody></table></div>`);
    void main;
  }
  function googlePreview(url, title, desc) {
    const t = title.length > 60 ? `${title.slice(0, 58)}…` : title;
    const d = desc.length > 158 ? `${desc.slice(0, 155)}…` : desc;
    return `<div class="gprev"><small>${esc(url)}</small><strong>${esc(t || '(no title)')}</strong><p>${esc(d || '(no description: Google will pick text from the page)')}</p></div>`;
  }

  // =====================================================================
  // Privacy & Cookies
  // =====================================================================
  async function viewPrivacy() {
    const tab = qs().get('tab') || 'banner';
    const tabs = [['banner', 'Cookie banner'], ['integrations', 'Integrations'], ['policy', 'Privacy settings'], ['records', 'Consent records'], ['data', 'Personal information requests'], ['checklist', 'Compliance checklist']];
    const p = await api('GET', '/privacy');
    const head = `<div class="topline"><div><div class="crumbs">Website Settings</div><h1>Privacy & Cookies</h1></div><div class="actions"><a class="btn" href="#/content/legal">Legal pages</a></div></div>
      <div class="tabs tabs--page">${tabs.map(([k, l]) => `<a href="#/privacy?tab=${k}" class="${k === tab ? 'is-on' : ''}"${k === tab ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
    const c = p.consent;
    if (tab === 'banner') {
      const cats = ['essential', 'functional', 'analytics', 'marketing', 'thirdparty'];
      const names = { essential: 'Essential', functional: 'Functional', analytics: 'Analytics', marketing: 'Marketing', thirdparty: 'Third-party content' };
      const main = shell(`${head}<div class="editor"><form class="card" id="bf">
        <h2>Banner text</h2>
        <div class="i18n"><label>Title (FR)<input name="bt_fr" maxlength="80" value="${esc(c.banner_title.fr)}"></label><label>Title (EN)<input name="bt_en" maxlength="80" value="${esc(c.banner_title.en)}"></label></div>
        <div class="i18n"><label>Text (FR)<textarea name="bx_fr" rows="4" maxlength="800">${esc(c.banner_text.fr)}</textarea></label><label>Text (EN)<textarea name="bx_en" rows="4" maxlength="800">${esc(c.banner_text.en)}</textarea></label></div>
        <p class="hint">The buttons always read “Tout accepter / Tout refuser / Personnaliser mes préférences” (EN: Accept All / Reject All / Customize Preferences) and are equally prominent.</p>
        <h2>Category descriptions</h2>
        ${cats.map(k => `<h3 class="grp">${names[k]}${p.activeCategories.includes(k) || k === 'essential' ? '' : ' <span class="muted small">(not used now: shown as “not used”)</span>'}</h3><div class="i18n"><label>FR<textarea name="c_${k}_fr" rows="2" maxlength="600">${esc(c.categories[k].fr)}</textarea></label><label>EN<textarea name="c_${k}_en" rows="2" maxlength="600">${esc(c.categories[k].en)}</textarea></label></div>`).join('')}
        <h2>Duration and records</h2>
        <label class="f">Remember the visitor's choice for (months)<input type="number" name="expiry" min="1" max="13" value="${c.expiry_months}" style="max-width:120px"></label>
        <label class="toggle">Show the banner even when no optional cookies are in use (recommended: lets visitors set the language preference cookie)<input type="checkbox" name="showAlways"${c.show_banner_without_optional ? ' checked' : ''}></label>
        <label class="toggle">Keep an anonymous record of consent choices (random ID, version, categories, time; no IP address)<input type="checkbox" name="record"${c.record_consents ? ' checked' : ''}></label>
        <button class="btn btn--red">Save</button>
        </form>
        <aside><div class="card"><h2>Consent version</h2><p>Current version: <strong>${esc(c.version)}</strong>${c.version_date ? ` (since ${esc(c.version_date)})` : ''}</p><p class="hint">After a material change (a new tracking tool, a new purpose), publish a new version: every visitor is asked again.</p>
          <form id="vf" class="row"><label class="visually-hidden" for="nv">New version</label><input id="nv" name="version" placeholder="e.g. 1.1" style="max-width:110px"><button class="btn">Publish new version</button></form></div>
          <div class="card"><h2>Preview</h2><p class="hint">Shows the banner exactly as visitors see it. Choices made in the preview are not saved.</p><div class="row"><button class="btn btn--sm" data-pv="fr">French</button><button class="btn btn--sm" data-pv="en">English</button></div>
          <div class="pvframe"><iframe id="pv" title="Cookie banner preview" src="/fr/?consent_preview=1"></iframe></div></div></aside></div>`);
      $$('[data-pv]', main).forEach(b => b.addEventListener('click', () => { $('#pv', main).src = `/${b.dataset.pv}/?consent_preview=1`; }));
      $('#bf', main).addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target;
        const body = { banner_title: { fr: f.bt_fr.value, en: f.bt_en.value }, banner_text: { fr: f.bx_fr.value, en: f.bx_en.value }, categories: {}, expiry_months: Number(f.expiry.value), show_banner_without_optional: f.showAlways.checked, record_consents: f.record.checked };
        cats.forEach(k => { body.categories[k] = { fr: f[`c_${k}_fr`].value, en: f[`c_${k}_en`].value }; });
        try { await api('PUT', '/privacy/consent', body); toast('Saved'); $('#pv', main).src = $('#pv', main).src; } catch (err) { showError(err); }
      });
      $('#vf', main).addEventListener('submit', async e => { e.preventDefault(); try { const r = await api('POST', '/privacy/consent/version', { version: $('#nv', main).value }); toast(`Consent version is now ${r.version}`); route(); } catch (err) { showError(err); } });
      return;
    }
    if (tab === 'integrations') {
      const I = c.integrations;
      const main = shell(`${head}<form class="card" id="inf">
        <p>Only identifiers can be entered here. Custom scripts or code cannot be added from the admin panel. Each service loads only after the visitor accepts its category, and the Content-Security-Policy allows its domain only while it is switched on.</p>
        <h3 class="grp">Google Analytics 4 (category: analytics)</h3><label class="toggle">Enabled<input type="checkbox" name="ga4_on"${I.ga4.enabled ? ' checked' : ''}></label><label class="f">Measurement ID<input name="ga4_id" value="${esc(I.ga4.id)}" placeholder="G-XXXXXXXXXX" spellcheck="false"></label>
        <h3 class="grp">Google Tag Manager</h3><label class="toggle">Enabled<input type="checkbox" name="gtm_on"${I.gtm.enabled ? ' checked' : ''}></label><label class="f">Container ID<input name="gtm_id" value="${esc(I.gtm.id)}" placeholder="GTM-XXXXXXX" spellcheck="false"></label><label class="f">Loads with category<select name="gtm_cat"><option${I.gtm.category === 'analytics' ? ' selected' : ''}>analytics</option><option${I.gtm.category === 'marketing' ? ' selected' : ''}>marketing</option></select><span class="hint">Tags inside GTM must respect the same consent. Prefer GA4 directly unless GTM is needed.</span></label>
        <h3 class="grp">Meta Pixel (category: marketing)</h3><label class="toggle">Enabled<input type="checkbox" name="meta_on"${I.meta.enabled ? ' checked' : ''}></label><label class="f">Pixel ID<input name="meta_id" value="${esc(I.meta.id)}" placeholder="digits only" spellcheck="false"></label>
        <h3 class="grp">Google Maps embed (category: third-party content)</h3><label class="toggle">Show the map on the website (placeholder until the visitor accepts or clicks “Show the map”)<input type="checkbox" name="maps_on"${I.maps.enabled ? ' checked' : ''}></label>
        <p class="hint">After enabling a new service, publish a new consent version (Cookie banner tab) and update the Cookie Policy.</p>
        <button class="btn btn--red">Save</button></form>`);
      $('#inf', main).addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target;
        try { await api('PUT', '/privacy/consent', { integrations: { ga4: { enabled: f.ga4_on.checked, id: f.ga4_id.value }, gtm: { enabled: f.gtm_on.checked, id: f.gtm_id.value, category: f.gtm_cat.value }, meta: { enabled: f.meta_on.checked, id: f.meta_id.value }, maps: { enabled: f.maps_on.checked } } }); toast('Saved'); route(); } catch (err) { showError(err); }
      });
      return;
    }
    if (tab === 'policy') {
      const v = p.privacy;
      const main = shell(`${head}<form class="card" id="pf">
        <p>These values fill the placeholders in the Privacy Policy and Cookie Policy. Leave a field empty rather than guessing: the policy then uses neutral wording.</p>
        <h3 class="grp">Person in charge of the protection of personal information (Québec Law 25)</h3>
        <p class="hint">By default this is the person with the highest authority in the company. Their title and contact information must be published on the website.</p>
        <div class="grid2"><label class="f">Name<input name="officer_name" value="${esc(v.officer_name)}" maxlength="100"></label><label class="f">Title<input name="officer_title" value="${esc(v.officer_title)}" maxlength="100"></label>
        <label class="f">Email<input type="email" name="officer_email" value="${esc(v.officer_email)}" maxlength="120"></label><label class="f">Phone<input name="officer_phone" value="${esc(v.officer_phone)}" maxlength="30"></label></div>
        <h3 class="grp">Hosting</h3><div class="grid2"><label class="f">Hosting provider<input name="hosting_provider" value="${esc(v.hosting_provider)}" maxlength="120"></label><label class="f">Where the data is stored (country / region)<input name="hosting_location" value="${esc(v.hosting_location)}" maxlength="160"></label></div>
        <h3 class="grp">Service providers that receive personal information</h3><p class="hint">For example an email provider or hosting company. One per line: name | purpose | location.</p>
        <textarea name="providers" rows="4">${esc(v.providers.map(x => [x.name, x.purpose, x.location].join(' | ')).join('\n'))}</textarea>
        <h3 class="grp">Retention (empty = no automatic deletion)</h3>
        <div class="grid2"><label class="f">Quote and contact requests (months)<input type="number" name="retention_quote_months" min="1" max="120" value="${v.retention_quote_months ?? ''}"></label>
        <label class="f">Career applications and résumés (months)<input type="number" name="retention_career_months" min="1" max="120" value="${v.retention_career_months ?? ''}"></label>
        <label class="f">Consent records (months)<input type="number" name="retention_consent_months" min="1" max="120" value="${v.retention_consent_months ?? ''}"></label>
        <label class="f">Administrator sign-in history (days)<input type="number" name="retention_login_days" min="30" max="3650" value="${v.retention_login_days ?? ''}"></label></div>
        <p class="hint">Only enter periods FMJ Transport has decided on. When set, older records are deleted automatically once a day (and logged in the deletion history).</p>
        <button class="btn btn--red">Save</button></form>`);
      $('#pf', main).addEventListener('submit', async e => {
        e.preventDefault(); const f = e.target;
        const num = k => (f[k].value === '' ? null : Number(f[k].value));
        const body = { officer_name: f.officer_name.value, officer_title: f.officer_title.value, officer_email: f.officer_email.value, officer_phone: f.officer_phone.value, hosting_provider: f.hosting_provider.value, hosting_location: f.hosting_location.value,
          providers: f.providers.value.split('\n').map(l => l.split('|').map(s => s.trim())).filter(a => a[0]).map(([name, purpose = '', location = '']) => ({ name, purpose, location })),
          retention_quote_months: num('retention_quote_months'), retention_career_months: num('retention_career_months'), retention_consent_months: num('retention_consent_months'), retention_login_days: num('retention_login_days') };
        try { await api('PUT', '/privacy/settings', body); toast('Saved'); } catch (err) { showError(err); }
      });
      return;
    }
    if (tab === 'records') {
      const st = p.stats;
      shell(`${head}<div class="card"><h2>Consent records</h2><p class="muted">Anonymous: a random identifier stored in the visitor's own cookie, the consent version, the choice and the time. No IP address or name.</p>
        <p>Total records: <strong>${st.total}</strong></p>
        <table class="table"><thead><tr><th scope="col">Version</th><th scope="col">Choice</th><th scope="col">Count</th></tr></thead><tbody>${st.byAction.map(r => `<tr><td>${esc(r.policy_version)}</td><td>${esc(r.action)}</td><td>${r.n}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">None yet.</td></tr>'}</tbody></table>
        <h3>Latest</h3><table class="table"><thead><tr><th scope="col">When</th><th scope="col">ID</th><th scope="col">Version</th><th scope="col">Choice</th><th scope="col">Categories accepted</th></tr></thead><tbody>${st.recent.map(r => `<tr><td class="small">${fmtDate(r.created_at)}</td><td><code>${esc(r.consent_id)}</code></td><td>${esc(r.policy_version)}</td><td>${esc(r.action)}</td><td class="small">${esc(Object.entries(r.categories).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none')}</td></tr>`).join('')}</tbody></table></div>`);
      return;
    }
    if (tab === 'data') {
      const del = await api('GET', '/privacy/deletions');
      const main = shell(`${head}<div class="grid2">
        <div class="card"><h2>Access request (export)</h2><p class="hint">Exports every website request linked to an email address as a JSON file, to answer an access request.</p>
          <form id="xf" class="row"><label class="visually-hidden" for="xe">Email</label><input id="xe" type="email" required placeholder="person@example.com"><button class="btn">Export</button></form></div>
        <div class="card"><h2>Correction or deletion</h2><p>Open the request in <a href="#/requests">Quotes & applications</a> to correct the information or delete it (the deletion is recorded below without the personal details).</p>
          <h3>Retention clean-up</h3><p class="hint">Runs automatically every day when retention periods are set. You can also run it now.</p><button class="btn" id="purge">Run the clean-up now</button></div></div>
        <div class="card"><h2>Deletion history</h2><table class="table"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Reason</th><th scope="col">By</th></tr></thead><tbody>
        ${del.items.map(d => `<tr><td class="small">${fmtDate(d.deleted_at || d.created_at)}</td><td>${esc(d.entity || d.type || '')} ${esc(d.entity_id || d.ref || '')}</td><td>${esc(d.reason || d.method || '')}</td><td class="small">${esc(d.user_email || d.by || 'automatic')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing deleted yet.</td></tr>'}</tbody></table></div>`);
      $('#xf', main).addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const data = await api('POST', '/privacy/export', { email: $('#xe', main).value });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
          a.download = `fmj-personal-information-${new Date().toISOString().slice(0, 10)}.json`; a.click();
          toast(`${data.submissions.length} record(s) exported`);
        } catch (err) { showError(err); }
      });
      $('#purge', main).addEventListener('click', async () => { try { const r = await api('POST', '/privacy/purge'); toast(`Deleted: ${Object.entries(r).map(([k, v]) => `${k} ${v}`).join(', ')}`); route(); } catch (err) { showError(err); } });
      return;
    }
    // Checklist
    const legal = await api('GET', '/content/legal');
    const v = p.privacy;
    const items = [
      [Boolean(v.officer_name && v.officer_email), 'Person in charge of personal information named, with title and contact details published', '#/privacy?tab=policy'],
      [Boolean(v.retention_quote_months && v.retention_career_months), 'Retention periods decided for quote requests and career applications', '#/privacy?tab=policy'],
      [Boolean(v.hosting_location), 'Hosting location documented (relevant if data is stored outside Québec)', '#/privacy?tab=policy'],
      [legal.items.every(l => l.data.approved), 'Privacy Policy, Cookie Policy, Terms and Accessibility Statement reviewed and approved', '#/content/legal'],
      [true, 'Cookie banner with Accept All / Reject All / Customize, optional cookies off until consent (built in)', '#/privacy'],
      [true, 'Consent can be withdrawn at any time from the footer “Cookie Settings” link (built in)', '#/privacy'],
      [true, 'Forms collect only what is needed and link to the Privacy Policy (built in)', '#/content/forms'],
      [true, 'Résumés stored in a private folder, downloads require sign-in and are logged (built in)', '#/requests'],
      [true, 'Access, correction and deletion of website requests available to administrators (built in)', '#/privacy?tab=data'],
      [null, 'Privacy incident register kept (Law 25 requires one; outside this website)', null],
      [null, 'Privacy impact assessment before sending personal information outside Québec (outside this website)', null],
      [null, 'Staff who handle requests know the procedure for access and correction requests (outside this website)', null],
    ];
    shell(`${head}<div class="card"><h2>Internal privacy compliance checklist</h2><p class="muted">A practical checklist for FMJ Transport. It is not legal advice and does not guarantee compliance.</p>
      <ul class="checks-list">${items.map(([ok, label, href]) => `<li class="${ok === true ? 'ok' : ok === false ? 'no' : 'na'}"><span aria-hidden="true">${ok === true ? '✓' : ok === false ? '✕' : '•'}</span> ${esc(label)}${ok === null ? ' <span class="muted small">(to do outside the website)</span>' : ''}${href && ok === false ? ` <a href="${href}">Open</a>` : ''}</li>`).join('')}</ul></div>`);
  }

  // =====================================================================
  // Requests (quotes and career applications)
  // =====================================================================
  async function viewRequests() {
    const q = qs();
    const type = q.get('type') || '', status = q.get('status') || '', search = q.get('q') || '';
    const p = new URLSearchParams({ ...(type && { type }), ...(status && { status }), ...(search && { q: search }), limit: '100' });
    const r = await api('GET', `/requests?${p}`);
    const main = shell(`<div class="topline"><div><div class="crumbs">Requests</div><h1>Quotes & applications</h1></div></div>
      <p class="muted">Personal information: open only what you need. Every view and download is recorded in the activity log.</p>
      <div class="card"><form id="rf" class="toolbar"><div class="tabs">${[['', 'All'], ['quote', `Quotes${r.newCounts.quote ? ` (${r.newCounts.quote} new)` : ''}`], ['career', `Applications${r.newCounts.career ? ` (${r.newCounts.career} new)` : ''}`]].map(([k, l]) => `<button type="button" data-t="${k}" class="${k === type ? 'is-on' : ''}">${l}</button>`).join('')}</div>
        <label class="f f--inline">Status<select name="status"><option value="">Open (not archived)</option>${['new', 'in-progress', 'done', 'archived'].map(s => `<option${s === status ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
        <input type="search" name="q" value="${esc(search)}" placeholder="Name, email, phone…" aria-label="Search requests"><button class="btn btn--sm">Filter</button></form>
      <table class="table"><thead><tr><th scope="col">#</th><th scope="col">Type</th><th scope="col">Name</th><th scope="col">Received</th><th scope="col">Status</th></tr></thead><tbody>
      ${r.items.map(s => `<tr><td>${s.id}</td><td>${s.type === 'career' ? 'Application' : 'Quote'}</td><td><a href="#/requests/${s.id}"><strong>${esc(s.name)}</strong></a><div class="muted small">${esc(s.data.service || s.data.position || '')}</div></td><td class="small">${fmtDate(s.created_at)}</td><td>${pill(s.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No requests.</td></tr>'}</tbody></table><p class="muted small">${r.total} request(s)</p></div>`);
    const go = patch => { const n = new URLSearchParams({ ...(type && { type }), ...(status && { status }), ...(search && { q: search }), ...patch }); for (const [k, v] of [...n]) if (!v) n.delete(k); location.hash = `#/requests${n.toString() ? `?${n}` : ''}`; };
    $$('[data-t]', main).forEach(b => b.addEventListener('click', () => go({ type: b.dataset.t })));
    $('#rf', main).addEventListener('submit', e => { e.preventDefault(); go({ status: e.target.status.value, q: e.target.q.value.trim() }); });
  }
  async function viewRequest(id) {
    const s = await api('GET', `/requests/${id}`);
    const manage = can('submissions:manage');
    const dis = manage ? '' : ' disabled';
    const labels = { company: 'Company', service: 'Service', date: 'Start date', location: 'Location', details: 'Details', position: 'Position', license: 'Licence class', message: 'Message' };
    const main = shell(`<div class="topline"><div><div class="crumbs"><a href="#/requests">Quotes & applications</a></div><h1>${s.type === 'career' ? 'Application' : 'Quote request'} #${s.id}</h1></div></div>
      <div class="editor"><form class="card" id="sf">
        <div class="grid2"><label class="f">Name<input name="name" value="${esc(s.name)}"${dis}></label><label class="f">Email<input name="email" type="email" value="${esc(s.email)}"${dis}></label><label class="f">Phone<input name="phone" value="${esc(s.phone)}"${dis}></label><label class="f">Language<input value="${esc(s.lang)}" disabled></label></div>
        ${Object.keys(s.data).map(k => `<label class="f">${esc(labels[k] || k)}${String(s.data[k]).length > 80 ? `<textarea name="d_${esc(k)}" rows="4"${dis}>${esc(s.data[k])}</textarea>` : `<input name="d_${esc(k)}" value="${esc(s.data[k])}"${dis}>`}</label>`).join('')}
        ${s.files.length ? `<h3>Files</h3><ul>${s.files.map(f => `<li><a href="/api/admin/requests/files/${f.id}">${esc(f.original_name)}</a> <span class="muted small">${fmtBytes(f.bytes)} · scan: ${esc(f.scan_status || 'not scanned')}</span></li>`).join('')}</ul>` : ''}
        <label class="f">Internal notes<textarea name="notes" rows="3"${dis}>${esc(s.notes || '')}</textarea></label>
        <label class="f">Status<select name="status"${dis}>${['new', 'in-progress', 'done', 'archived'].map(x => `<option${x === s.status ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
        ${manage ? '<p class="hint">Editing the name, email, phone or details corrects inaccurate information (correction right). Changes are logged.</p><button class="btn btn--red">Save</button>' : ''}
      </form>
      <aside><div class="card"><h2>Record</h2><dl class="kv"><dt>Received</dt><dd>${fmtDate(s.created_at)}</dd><dt>Updated</dt><dd>${fmtDate(s.updated_at)}</dd><dt>Privacy policy version</dt><dd>${esc(s.privacy_version || '—')}</dd></dl></div>
        ${manage ? '<div class="card"><h2>Delete</h2><p class="hint">Deletes the request and its files. A record without personal details is kept in the deletion history.</p><button class="btn btn--danger" id="del">Delete…</button></div>' : ''}</aside></div>`);
    $('#sf', main).addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      const data = {}; Object.keys(s.data).forEach(k => { data[k] = f[`d_${k}`].value; });
      try { await api('PUT', `/requests/${s.id}`, { name: f.name.value, email: f.email.value, phone: f.phone.value, data, notes: f.notes.value, status: f.status.value }); toast('Saved'); route(); } catch (err) { showError(err); }
    });
    $('#del', main)?.addEventListener('click', async () => {
      const ok = await confirmBox({ title: 'Delete this request permanently?', text: '<p>Choose why it is deleted. This cannot be undone (except from an older backup).</p>', confirmLabel: 'Delete', danger: true, requireText: 'DELETE', checks: [{ label: 'The person asked for their information to be deleted' }] });
      if (!ok) return;
      try { await api('DELETE', `/requests/${s.id}`, { confirm: 'DELETE', method: ok.checks[0] ? 'request' : 'manual', reason: ok.checks[0] ? 'Deletion requested by the person' : 'Deleted by an administrator' }); toast('Deleted'); location.hash = '#/requests'; } catch (err) { showError(err); }
    });
  }

  // =====================================================================
  // My account
  // =====================================================================
  async function viewAccount() {
    const a = await api('GET', '/account');
    const logins = await api('GET', '/account/logins');
    const u = a.user;
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>My account</h1></div></div>
      <div class="grid2">
        <div class="card"><h2>Profile</h2><dl class="kv"><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Role</dt><dd>${esc(u.role)}</dd><dt>Password changed</dt><dd>${fmtDate(u.password_changed_at)}</dd>
          <dt>Previous sign-in</dt><dd>${a.previousLogin ? `${fmtDate(a.previousLogin.at)} · ${esc(a.previousLogin.ip || '')}` : '—'}</dd><dt>Failed attempts since</dt><dd>${a.failedSinceLastLogin}</dd></dl></div>
        <form class="card" id="pw"><h2>Change password</h2>
          <label class="f">Current password<input type="password" name="current" required autocomplete="current-password"></label>
          <label class="f">New password<input type="password" name="next" required minlength="12" autocomplete="new-password"><span class="hint">At least 12 characters. Other sessions are signed out.</span></label>
          <label class="f">Confirm<input type="password" name="confirm" required minlength="12" autocomplete="new-password"></label><button class="btn btn--red">Change password</button></form>
      </div>
      <div class="card"><h2>Two-step verification</h2>
        ${u.totp_enabled ? `<p><span class="pill pill--on">On</span> Recovery codes left: <strong>${a.recoveryCodesLeft}</strong></p><div class="actions"><button class="btn" id="rc">New recovery codes</button><button class="btn btn--danger" id="off">Turn off</button></div>`
          : '<p><span class="pill pill--off">Off</span> Protect your account with an authenticator app. Strongly recommended for administrators.</p><button class="btn btn--red" id="on">Set up</button><div id="setup"></div>'}
      </div>
      <div class="card"><div class="card__head"><h2>Active sessions</h2><button class="btn btn--sm" id="endOthers">Sign out other sessions</button></div>
        <table class="table"><thead><tr><th scope="col">Device</th><th scope="col">IP</th><th scope="col">Started</th><th scope="col">Last active</th><th scope="col"></th></tr></thead><tbody>
        ${a.sessions.map(s => `<tr><td>${esc(s.user_agent || '—')}${s.current ? ' <span class="pill pill--on">this session</span>' : ''}</td><td>${esc(s.ip || '')}</td><td class="small">${fmtDate(s.created_at)}</td><td class="small">${fmtDate(s.last_seen_at)}</td><td>${s.current ? '' : `<button class="btn btn--xs" data-end="${esc(s.id)}">End</button>`}</td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Recent sign-ins</h2><table class="table"><thead><tr><th scope="col">When</th><th scope="col">Result</th><th scope="col">IP</th><th scope="col">Device</th></tr></thead><tbody>
        ${logins.items.map(l => `<tr><td class="small">${fmtDate(l.at)}</td><td>${l.success ? 'Success' : `<span class="warn">Failed</span> ${esc(l.reason || '')}`}</td><td>${esc(l.ip || '')}</td><td class="small">${esc(l.user_agent || '')}</td></tr>`).join('')}</tbody></table></div>`);
    $('#pw', main).addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      if (f.next.value !== f.confirm.value) return toast('The two new passwords do not match', true);
      try { const r = await api('PUT', '/account/password', { current: f.current.value, next: f.next.value }); S.csrf = r.csrfToken; toast('Password changed. Other sessions were signed out.'); route(); } catch (err) { showError(err); }
    });
    $('#on', main)?.addEventListener('click', async () => {
      const s = await api('POST', '/account/2fa/setup');
      $('#setup', main).innerHTML = `<div class="grid2"><div class="qr">${s.qrSvg}</div><form id="en"><p class="small">Scan with your authenticator app, or enter the key: <code class="secret">${esc(s.secret)}</code></p><label class="f">6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required></label><button class="btn btn--red">Turn on</button></form></div>`;
      $('#en', main).addEventListener('submit', async e => {
        e.preventDefault();
        try { const r = await api('POST', '/account/2fa/enable', { code: e.target.code.value }); S.user.totp = true; showCodes(r.recoveryCodes); route(); } catch (err) { showError(err); }
      });
    });
    $('#off', main)?.addEventListener('click', async () => {
      const ok = await confirmBox({ title: 'Turn off two-step verification?', text: '<p>Your account will be protected by your password only.</p>', confirmLabel: 'Turn off', danger: true });
      if (!ok) return;
      try { await api('POST', '/account/2fa/disable'); S.user.totp = false; toast('Two-step verification is off'); route(); } catch (err) { showError(err); }
    });
    $('#rc', main)?.addEventListener('click', async () => { try { const r = await api('POST', '/account/2fa/recovery-codes'); showCodes(r.recoveryCodes); } catch (err) { showError(err); } });
    $('#endOthers', main).addEventListener('click', async () => { try { const r = await api('POST', '/account/sessions/end-others'); toast(`${r.ended} session(s) ended`); route(); } catch (err) { showError(err); } });
    main.addEventListener('click', async e => { const b = e.target.closest('[data-end]'); if (!b) return; try { await api('DELETE', `/account/sessions/${b.dataset.end}`); route(); } catch (err) { showError(err); } });
  }
  function showCodes(codes) {
    const text = codes.join('\n');
    modal(`<h2>Your recovery codes</h2><p>Each code works once. Store them safely; they are not shown again.</p><pre class="codes">${esc(text)}</pre>
      <div class="modal__foot"><a class="btn" download="fmj-admin-recovery-codes.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(text)}">Download</a><button class="btn btn--red" data-close>I saved them</button></div>`);
  }

  // =====================================================================
  // Users & roles
  // =====================================================================
  async function viewUsers() {
    const r = await api('GET', '/users');
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Users & roles</h1></div><div class="actions"><button class="btn btn--red" id="new">+ Add user</button></div></div>
      <div class="card"><table class="table"><thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">2FA</th><th scope="col">Last sign-in</th><th scope="col"></th></tr></thead><tbody>
      ${r.items.map(u => `<tr><td><strong>${esc(u.name || u.email)}</strong><div class="muted small">${esc(u.email)}</div></td><td>${esc(u.role)}</td>
        <td>${u.active ? (u.locked ? '<span class="pill pill--draft">locked</span>' : u.setup_pending ? '<span class="pill pill--off">invited</span>' : '<span class="pill pill--on">active</span>') : '<span class="pill pill--off">inactive</span>'}${u.must_change_password ? ' <span class="pill">must change password</span>' : ''}</td>
        <td>${u.totp_enabled ? '✓' : '—'}</td><td class="small">${fmtDate(u.last_login_at)}</td><td><button class="btn btn--sm" data-edit="${u.id}">Manage</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card"><h2>Roles</h2><ul><li><strong>Administrator</strong>: everything, including users, security, backups and privacy.</li><li><strong>Editor</strong>: website content, events, clients and media (adjustable in Security).</li><li><strong>Viewer</strong>: read-only access to the admin panel.</li></ul></div>`);
    const roleSel = (v = 'editor') => `<select name="role">${r.roles.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
    $('#new', main).addEventListener('click', () => {
      const m = modal(`<h2>Add a user</h2><form data-f><label class="f">Email<input type="email" name="email" required></label><label class="f">Name<input name="name" maxlength="100"></label><label class="f">Role${roleSel()}</label>
        <p class="hint">No password is set here: the new user receives a one-time link (valid 72 hours) to choose their own.</p><div class="modal__foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn--red">Create</button></div></form>`);
      $('[data-f]', m.el).addEventListener('submit', async e => {
        e.preventDefault();
        try { const out = await api('POST', '/users', Object.fromEntries(new FormData(e.target))); m.close(); linkModal('Account created', 'Send this one-time link to the person through a secure channel. It works once and expires in 72 hours.', out.setupLink.url); route(); } catch (err) { showError(err); }
      });
    });
    main.addEventListener('click', async e => {
      const b = e.target.closest('[data-edit]'); if (!b) return;
      const d = await api('GET', `/users/${b.dataset.edit}`);
      const u = d.user;
      const self = u.id === S.user.id;
      const m = modal(`<h2>${esc(u.email)}</h2><form data-f><label class="f">Name<input name="name" value="${esc(u.name)}"></label><label class="f">Role${roleSel(u.role)}</label>
        <label class="toggle">Active<input type="checkbox" name="active"${u.active ? ' checked' : ''}${self ? ' disabled' : ''}></label>
        <div class="actions"><button class="btn btn--red">Save</button></div></form>
        <h3>Security</h3><div class="actions"><button class="btn btn--sm" data-a="reset">Create a password reset link</button>${u.locked ? '<button class="btn btn--sm" data-a="unlock">Unlock</button>' : ''}<button class="btn btn--sm" data-a="end">Sign out everywhere</button>${u.totp_enabled ? '<button class="btn btn--sm" data-a="2fa">Reset 2FA</button>' : ''}${self ? '' : '<button class="btn btn--sm btn--danger" data-a="del">Delete…</button>'}</div>
        <h3>Recent sign-ins</h3><ul class="small">${d.logins.slice(0, 8).map(l => `<li>${fmtDate(l.at)} · ${l.success ? 'success' : `failed (${esc(l.reason || '')})`} · ${esc(l.ip || '')}</li>`).join('') || '<li class="muted">None</li>'}</ul>
        <div class="modal__foot"><button class="btn" data-close>Close</button></div>`, { wide: true });
      $('[data-f]', m.el).addEventListener('submit', async ev => {
        ev.preventDefault(); const f = ev.target;
        try { await api('PUT', `/users/${u.id}`, { name: f.name.value, role: f.role.value, active: self ? true : f.active.checked }); toast('Saved'); m.close(); route(); } catch (err) { showError(err); }
      });
      m.el.addEventListener('click', async ev => {
        const x = ev.target.closest('[data-a]'); if (!x) return;
        try {
          if (x.dataset.a === 'reset') { const r2 = await api('POST', `/users/${u.id}/reset`); linkModal('Password reset link', 'Valid for 60 minutes, single use. Share it securely.', r2.resetLink.url); }
          if (x.dataset.a === 'unlock') { await api('POST', `/users/${u.id}/unlock`); toast('Unlocked'); m.close(); route(); }
          if (x.dataset.a === 'end') { const r2 = await api('POST', `/users/${u.id}/end-sessions`); toast(`${r2.ended} session(s) ended`); }
          if (x.dataset.a === '2fa') { if (await confirmBox({ title: 'Reset two-step verification?', text: '<p>The user will sign in with the password only until they set it up again.</p>', confirmLabel: 'Reset', danger: true })) { await api('POST', `/users/${u.id}/reset-2fa`); toast('2FA reset'); m.close(); route(); } }
          if (x.dataset.a === 'del') { if (await confirmBox({ title: 'Delete this user?', text: '<p>Consider deactivating instead: it keeps the history readable.</p>', confirmLabel: 'Delete', danger: true, requireText: 'DELETE' })) { await api('DELETE', `/users/${u.id}`, { confirm: 'DELETE' }); toast('Deleted'); m.close(); route(); } }
        } catch (err) { showError(err); }
      });
    });
  }
  function linkModal(title, text, url) {
    const m = modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><input readonly value="${esc(url)}" data-l style="width:100%"><div class="modal__foot"><button class="btn" data-copy>Copy</button><button class="btn btn--red" data-close>Done</button></div>`);
    $('[data-copy]', m.el).addEventListener('click', () => { navigator.clipboard?.writeText(url).then(() => toast('Copied')); $('[data-l]', m.el).select(); });
  }

  // =====================================================================
  // Security settings
  // =====================================================================
  async function viewSecurity() {
    const r = await api('GET', '/security');
    const fails = await api('GET', '/security/logins?failed=1&limit=50').catch(() => ({ items: [] }));
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Security</h1></div></div>
      <div class="card"><h2>Sign-in protection</h2><ul class="small"><li>Passwords: at least 12 characters, checked against ${r.placeholderPasswordsChecked} common and placeholder passwords; stored with scrypt.</li><li>Lockout: 5 failed attempts lock the account for 15 minutes; 30 attempts per IP address per 15 minutes.</li><li>Sessions end after inactivity and after a maximum duration; changing a password signs out other sessions.</li><li>Sensitive actions (users, backups, restore, security) ask for the password again.</li></ul>
        <label class="toggle toggle--master">Require two-step verification for all administrators<input type="checkbox" id="req2fa"${r.settings.require2faForAdmins ? ' checked' : ''}></label><p class="hint">Administrators without it must set it up at their next sign-in.</p></div>
      <div class="card"><h2>Role permissions</h2><p class="hint">Administrators always have every permission. Adjust what editors and viewers can do. Permissions are enforced on the server.</p>
        <table class="table"><thead><tr><th scope="col">Permission</th><th scope="col">Editor</th><th scope="col">Viewer</th></tr></thead><tbody>
        ${[...new Set([...r.configurable.editor, ...r.configurable.viewer])].map(p => `<tr><td><code>${esc(p)}</code></td>${['editor', 'viewer'].map(role => `<td>${r.configurable[role].includes(p) ? `<input type="checkbox" aria-label="${role}: ${esc(p)}" data-role="${role}" data-perm="${esc(p)}"${r.rolePermissions[role].includes(p) ? ' checked' : ''}>` : '<span class="muted" title="Not available for this role">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table>
        <p class="hint">Viewers always keep read-only access (admin:read). Users, security, backups, privacy settings and the activity log stay administrator-only.</p>
        <button class="btn btn--red" id="saveRoles">Save permissions</button></div>
      <div class="card"><h2>Recent failed sign-ins</h2><table class="table"><thead><tr><th scope="col">When</th><th scope="col">Email</th><th scope="col">Reason</th><th scope="col">IP</th></tr></thead><tbody>
        ${fails.items.map(l => `<tr><td class="small">${fmtDate(l.at)}</td><td>${esc(l.email)}</td><td>${esc(l.reason || '')}</td><td>${esc(l.ip || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">None.</td></tr>'}</tbody></table></div>`);
    $('#req2fa', main).addEventListener('change', async e => { try { await api('PUT', '/security', { require2faForAdmins: e.target.checked }); toast('Saved'); } catch (err) { showError(err); route(); } });
    $('#saveRoles', main).addEventListener('click', async () => {
      const out = { editor: {}, viewer: {} };
      $$('[data-role]', main).forEach(c => { out[c.dataset.role][c.dataset.perm] = c.checked; });
      try { await api('PUT', '/security/roles', out); toast('Permissions saved'); } catch (err) { showError(err); }
    });
  }

  // =====================================================================
  // Backups
  // =====================================================================
  async function viewBackups() {
    const r = await api('GET', '/backups');
    const st = r.status;
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Backups</h1></div><div class="actions"><button class="btn btn--red" id="create">Create a backup now</button></div></div>
      ${st.pendingRestore ? `<div class="notice">A restore of <strong>${esc(st.pendingRestore.backup)}</strong> is staged and will be applied the next time the website restarts. The current data will be kept in data/pre-restore-….</div>` : ''}
      <div class="grid2"><div class="card"><h2>Status</h2><dl class="kv"><dt>Last successful backup</dt><dd>${fmtDate(st.lastOk)}</dd><dt>Backups kept</dt><dd>${st.count}</dd><dt>Folder</dt><dd><code>${esc(st.dir)}</code></dd></dl>
        <p class="hint">Each backup contains a consistent copy of the database, the uploaded media, private documents and the encryption key. Keep copies off this server too (download them regularly).</p></div>
        <form class="card" id="bs"><h2>Automatic backups</h2><label class="f">Schedule<select name="schedule">${['off', 'daily', 'weekly'].map(x => `<option${x === st.settings.schedule ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="f">Hour (Toronto time)<input type="number" name="hour" min="0" max="23" value="${st.settings.hour}"></label><label class="f">Automatic backups to keep<input type="number" name="keep" min="1" max="60" value="${st.settings.keep}"></label><button class="btn">Save</button></form></div>
      <div class="card"><table class="table"><thead><tr><th scope="col">Backup</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Verified</th><th scope="col"></th></tr></thead><tbody>
      ${r.items.map(b => `<tr><td><strong>${fmtDate(b.created_at)}</strong><div class="muted small">${esc(b.file)}${b.present ? '' : ' · <span class="warn">file missing</span>'}</div></td><td>${esc(b.kind)}</td><td>${fmtBytes(b.bytes)}</td><td class="small">${b.verified_at ? `${fmtDate(b.verified_at)} ${b.status === 'ok' ? '✓' : esc(b.status)}` : '—'}</td>
        <td class="row">${b.present ? `<button class="btn btn--xs" data-v="${b.id}">Verify</button><a class="btn btn--xs" data-dl="${b.id}" href="#">Download</a><button class="btn btn--xs" data-r="${b.id}">Restore…</button>` : ''}<button class="btn btn--xs btn--danger" data-d="${b.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No backups yet.</td></tr>'}</tbody></table></div>`);
    $('#create', main).addEventListener('click', async e => { e.target.disabled = true; try { await api('POST', '/backups', {}); toast('Backup created'); route(); } catch (err) { showError(err); e.target.disabled = false; } });
    $('#bs', main).addEventListener('submit', async e => { e.preventDefault(); const f = e.target; try { await api('PUT', '/backups/settings', { schedule: f.schedule.value, hour: Number(f.hour.value), keep: Number(f.keep.value) }); toast('Saved'); } catch (err) { showError(err); } });
    main.addEventListener('click', async e => {
      const t = e.target.closest('[data-v],[data-dl],[data-r],[data-d]'); if (!t) return;
      e.preventDefault();
      try {
        if (t.dataset.v) { t.disabled = true; const v = await api('POST', `/backups/${t.dataset.v}/verify`); toast(v.ok ? 'Backup verified: checksums and database integrity are OK (tested on an isolated copy)' : `Verification failed: ${v.error || (v.problems || []).join('; ')}`, !v.ok); route(); }
        if (t.dataset.dl) { await api('POST', `/backups/${t.dataset.dl}/download-check`); location.href = `/api/admin/backups/${t.dataset.dl}/download`; }
        if (t.dataset.r) {
          const ok = await confirmBox({ title: 'Restore this backup?', text: '<p>The backup is checked, then staged. It replaces the database and uploaded files <strong>the next time the website restarts</strong>. The current data is moved aside (not deleted). Create a fresh backup first if unsure.</p>', confirmLabel: 'Stage the restore', danger: true, requireText: 'RESTORE' });
          if (!ok) return;
          const out = await api('POST', `/backups/${t.dataset.r}/restore`, { confirm: 'RESTORE' }); toast(out.message || 'Restore staged. Restart the website to apply it.'); route();
        }
        if (t.dataset.d) { if (await confirmBox({ title: 'Delete this backup?', text: '<p>The backup file is removed from the server.</p>', confirmLabel: 'Delete', danger: true, requireText: 'DELETE' })) { await api('DELETE', `/backups/${t.dataset.d}`, { confirm: 'DELETE' }); toast('Deleted'); route(); } }
      } catch (err) { showError(err); }
    });
  }

  // =====================================================================
  // Activity log
  // =====================================================================
  async function viewAudit() {
    const q = qs();
    const page = Number(q.get('page') || 0);
    const f = { action: q.get('action') || '', userId: q.get('userId') || '', q: q.get('q') || '', from: q.get('from') || '', to: q.get('to') || '' };
    const p = new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), limit: '50', offset: String(page * 50) });
    const r = await api('GET', `/audit?${p}`);
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Activity log</h1></div><div class="actions"><a class="btn" href="/api/admin/audit/export.csv?${p}">Export CSV</a></div></div>
      <p class="muted">Who changed what and when. Entries cannot be edited or deleted. Passwords, tokens and document contents are never recorded.</p>
      <div class="card"><form id="af" class="toolbar"><label class="f f--inline">Action<select name="action"><option value="">All</option>${r.actions.map(a => `<option${a === f.action ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
        <label class="f f--inline">User<select name="userId"><option value="">All</option>${r.users.map(u => `<option value="${u.id}"${String(u.id) === f.userId ? ' selected' : ''}>${esc(u.email)}</option>`).join('')}</select></label>
        <label class="f f--inline">From<input type="date" name="from" value="${esc(f.from)}"></label><label class="f f--inline">To<input type="date" name="to" value="${esc(f.to)}"></label>
        <input type="search" name="q" value="${esc(f.q)}" placeholder="Search" aria-label="Search the log"><button class="btn btn--sm">Filter</button></form>
      <table class="table"><thead><tr><th scope="col">When</th><th scope="col">User</th><th scope="col">Action</th><th scope="col">Item</th><th scope="col">Details</th></tr></thead><tbody>
      ${r.items.map(i => `<tr><td class="small">${fmtDate(i.at)}</td><td class="small">${esc(i.user_email || 'system')}</td><td><code>${esc(i.action)}</code></td><td class="small">${esc(i.entity)}${i.entity_id ? ` #${esc(i.entity_id)}` : ''}</td><td class="small"><code class="clip">${esc(JSON.stringify(i.details))}</code></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nothing found.</td></tr>'}</tbody></table>
      <div class="row"><span class="muted small">${r.total} entries</span>${page > 0 ? `<a class="btn btn--sm" href="#/audit?${new URLSearchParams({ ...f, page: page - 1 })}">Newer</a>` : ''}${(page + 1) * 50 < r.total ? `<a class="btn btn--sm" href="#/audit?${new URLSearchParams({ ...f, page: page + 1 })}">Older</a>` : ''}</div></div>`);
    $('#af', main).addEventListener('submit', e => { e.preventDefault(); const n = new URLSearchParams([...new FormData(e.target)].filter(([, v]) => v)); location.hash = `#/audit?${n}`; });
  }

  // =====================================================================
  // Production readiness
  // =====================================================================
  async function viewReadiness() {
    const r = await api('GET', '/system/readiness');
    const groups = [...new Set(r.checks.map(c => c.group))];
    const icon = { ok: '✓', warn: '!', fail: '✕', info: 'i' };
    const main = shell(`<div class="topline"><div><div class="crumbs">Administration</div><h1>Production readiness</h1></div><div class="actions"><button class="btn" id="mail">Test email settings</button><button class="btn" id="re">Run again</button></div></div>
      <div class="stats"><div class="stat"><strong>${r.summary.ok}</strong><span>OK</span></div><div class="stat"><strong>${r.summary.warn}</strong><span>Warnings</span></div><div class="stat"><strong>${r.summary.fail}</strong><span>Failures</span></div></div>
      <p class="muted">Live checks of this server (${fmtDate(r.generatedAt)}). A green result is not a guarantee of security or legal compliance.</p>
      ${groups.map(g => `<div class="card"><h2>${esc(g)}</h2><ul class="ready">${r.checks.filter(c => c.group === g).map(c => `<li class="st-${c.status}"><span class="ready__ic" aria-label="${c.status}">${icon[c.status]}</span><div><strong>${esc(c.label)}</strong><div class="small">${esc(c.detail || '')}</div>${c.fix && c.status !== 'ok' ? `<div class="small muted">How to fix: ${esc(c.fix)}</div>` : ''}</div></li>`).join('')}</ul></div>`).join('')}`);
    $('#re', main).addEventListener('click', route);
    $('#mail', main).addEventListener('click', async () => {
      try { const v = await api('POST', '/system/email-test', { send: true }); toast(v.ok ? `Email settings work. A test message was sent to ${S.user.email}.` : `Email is not working: ${v.error || 'not configured'}`, !v.ok); } catch (err) { showError(err); }
    });
  }

  // =====================================================================
  // Global search
  // =====================================================================
  async function viewSearch() {
    const q = qs().get('q') || '';
    const r = q.length >= 2 ? await api('GET', `/search?q=${encodeURIComponent(q)}`) : { results: [] };
    shell(`<div class="topline"><div><div class="crumbs">Search</div><h1>Results for “${esc(q)}”</h1></div></div>
      <div class="card">${r.results.length ? `<ul class="results">${r.results.map(x => `<li><span class="muted small">${esc(x.kind)}</span> <a href="${esc(x.href)}"><strong>${esc(x.title)}</strong></a> ${x.status ? pill(x.status) : ''}</li>`).join('')}</ul>` : `<p class="muted">${q.length < 2 ? 'Type at least 2 characters.' : 'Nothing found.'}</p>`}</div>`);
  }

  // =====================================================================
  // Routes
  // =====================================================================
  const SINGLETON_NAMES = ['home', 'company', 'footer', 'forms', 'theme', 'seo'];
  A.addRoute(p => p[0] === 'content' && p[1] === 'seo', () => { location.hash = '#/seo?tab=settings'; });
  A.addRoute(p => p[0] === 'content' && SINGLETON_NAMES.includes(p[1]), p => viewSingleton(p[1]));
  A.addRoute(p => p[0] === 'content' && p[1] && p[2], p => viewItem(p[1], p[2]));
  A.addRoute(p => p[0] === 'content' && p[1], p => viewCollection(p[1]));
  A.addRoute(p => p[0] === 'ui-text', viewUiText);
  A.addRoute(p => p[0] === 'trash', viewTrash);
  A.addRoute(p => p[0] === 'seo', viewSeo);
  A.addRoute(p => p[0] === 'privacy', viewPrivacy);
  A.addRoute(p => p[0] === 'requests' && p[1], p => viewRequest(p[1]));
  A.addRoute(p => p[0] === 'requests', viewRequests);
  A.addRoute(p => p[0] === 'account', viewAccount);
  A.addRoute(p => p[0] === 'users', viewUsers);
  A.addRoute(p => p[0] === 'security', viewSecurity);
  A.addRoute(p => p[0] === 'backups', viewBackups);
  A.addRoute(p => p[0] === 'audit', viewAudit);
  A.addRoute(p => p[0] === 'readiness', viewReadiness);
  A.addRoute(p => p[0] === 'search', viewSearch);
})();
