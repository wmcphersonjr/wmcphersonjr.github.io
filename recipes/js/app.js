/* waynesdays — recipe book app */
(() => {
  'use strict';
  const RB = window.RB;
  const RK = window.RK;

  // ======================================================================
  // Utilities
  // ======================================================================
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls) => `<svg class="i ${cls || ''}" aria-hidden="true"><use href="#${name}"/></svg>`;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const nowIso = () => new Date().toISOString();
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const uid = () => Math.random().toString(36).slice(2, 10);

  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Could not save on this device (storage full or blocked). Export a backup from Settings.'); return false; }
    },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const K = { book: 'wrb.book.v1', groceries: 'wrb.groceries', settings: 'wrb.settings', timers: 'wrb.timers', ui: 'wrb.ui', draft: 'wrb.draft', scale: 'wrb.scale', tips: 'wrb.tips', pantry: 'wrb.pantry', leftovers: 'wrb.leftovers', planGroc: 'wrb.planGroceries' };

  function inlineMd(s) {
    let h = esc(s);
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    return h;
  }
  function blockMd(s) {
    const lines = String(s || '').split('\n');
    let out = '', list = null;
    const close = () => { if (list) { out += `</${list}>`; list = null; } };
    lines.forEach((ln) => {
      const t = ln.trim();
      if (!t) { close(); return; }
      let m;
      if ((m = t.match(/^[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${inlineMd(m[1])}</li>`; return; }
      if ((m = t.match(/^\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${inlineMd(m[1])}</li>`; return; }
      close();
      if ((m = t.match(/^#{1,6}\s+(.*)/))) { out += `<h4>${inlineMd(m[1])}</h4>`; return; }
      if ((m = t.match(/^\*\*([^*]+?):?\*\*$/))) { out += `<h4>${inlineMd(m[1])}</h4>`; return; }
      out += `<p>${inlineMd(t)}</p>`;
    });
    close();
    return out;
  }

  function parseMinutes(time) {
    const t = String(time || '').toLowerCase();
    if (!t) return null;
    if (/\b(day|days|week|weeks|overnight)\b/.test(t)) return 60 * 24;
    let total = 0, found = false, m;
    const rx = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|hr|h|minutes?|mins?|min|m)\b/g;
    // only count the headline (before "plus"/"(")
    const head = t.split(/\(|\bplus\b/)[0];
    while ((m = rx.exec(head))) { found = true; total += /^h/.test(m[2]) ? +m[1] * 60 : +m[1]; }
    return found ? total : null;
  }

  function fmtDate(iso, opts) {
    try { return new Date(iso).toLocaleDateString(undefined, opts || { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return iso; }
  }
  function relDays(iso) {
    const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
    if (d <= 0) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 30) return d + ' days ago';
    return fmtDate(iso);
  }

  const CAT_ORDER = RB.CATEGORIES;
  function catKey(cat) {
    const c = norm(cat);
    if (/drink/.test(c)) return 'drinks';
    if (/breakfast|brunch/.test(c)) return 'breakfast';
    if (/bak|sweet|dessert/.test(c)) return 'baking';
    if (/soup/.test(c)) return 'soups';
    if (/side|salad/.test(c)) return 'sides';
    if (/sauce|spice|ferment|condiment/.test(c)) return 'sauces';
    if (/basic|technique/.test(c)) return 'basics';
    if (/main|dinner|entree/.test(c)) return 'mains';
    return 'other';
  }

  // ======================================================================
  // Toast
  // ======================================================================
  let toastTimer;
  function toast(msg, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button" class="toast-act">${esc(action.label)}</button>` : '');
    el.hidden = false;
    el.classList.add('show');
    if (action) $('.toast-act', el).onclick = () => { action.run(); hideToast(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 7000 : 3200);
  }
  function hideToast() { const el = $('#toast'); el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 250); }

  async function copyText(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg || 'Copied'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(msg || 'Copied'); } catch (e2) { toast('Copy failed'); }
      ta.remove();
    }
  }
  function download(filename, text, type) { saveFile(new Blob([text], { type: type || 'text/plain' }), filename); }

  // Inside the Claude app, files go out through the downloads capability; on the web, a share sheet or a plain download.
  let downloadsP = null;
  const downloadsCap = () => downloadsP || (downloadsP = (window.claude && typeof window.claude.use === 'function') ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null));
  async function saveFile(blob, filename, opts) {
    opts = opts || {};
    if (opts.share && navigator.canShare && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      const file = new File([blob], filename, { type: blob.type });
      if (navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: opts.title || filename }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
      }
    }
    const dl = await downloadsCap();
    if (dl) {
      try { await dl.save({ filename, data: blob }); return true; } catch (e) {
        if (e && (e.code === 'declined' || e.code === 'rate_limited')) return false;
        if (e && e.code === 'rejected_extension') { toast('That file type can’t be saved here'); return false; }
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  }
  const blobToBase64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
  async function resizeImage(blob, max, quality) {
    let src;
    try { src = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) {
      src = await new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(blob); });
    }
    const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob((b) => res(b || blob), 'image/jpeg', quality || 0.85));
  }

  // ======================================================================
  // Sheet (modal) + in-app confirm. Native confirm() is blocked in embedded viewers.
  // ======================================================================
  const sheet = {
    el: null, onClose: null,
    open(o) {
      this.close(true);
      const root = $('#sheet-root');
      root.innerHTML = `<div class="sheet-backdrop" data-act="sheet-close"></div>
        <div class="sheet ${o.wide ? 'wide' : ''} ${o.cls || ''}" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
          <div class="sheet-top"><h2>${esc(o.title)}</h2><button class="icon-btn" data-act="sheet-close" aria-label="Close">${icon('i-x')}</button></div>
          <div class="sheet-content">${o.body}</div></div>`;
      root.hidden = false;
      document.body.classList.add('sheet-open');
      requestAnimationFrame(() => root.classList.add('open'));
      this.el = $('.sheet', root); this.onClose = o.onClose || null;
      if (o.onMount) o.onMount(this.el);
      const f = $('[autofocus]', this.el); if (f && !/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) setTimeout(() => f.focus(), 60);
      return this.el;
    },
    close(silent) {
      const root = $('#sheet-root');
      if (!root || root.hidden) return;
      root.classList.remove('open'); root.hidden = true; root.innerHTML = '';
      document.body.classList.remove('sheet-open');
      const cb = this.onClose; this.el = null; this.onClose = null;
      if (cb && !silent) cb();
    },
  };
  function ask(msg, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; sheet.close(true); resolve(v); };
      sheet.open({ title: opts.title || 'Are you sure?', cls: 'ask',
        body: `<p class="ask-msg">${esc(msg)}</p><div class="row end"><button class="btn ghost" data-ask="0">${esc(opts.cancel || 'Cancel')}</button><button class="btn ${opts.danger ? 'danger-fill' : 'primary'}" data-ask="1">${esc(opts.ok || 'OK')}</button></div>`,
        onMount: (el) => $$('[data-ask]', el).forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); finish(b.dataset.ask === '1'); })),
        onClose: () => finish(false) });
    });
  }

  // ======================================================================
  // Your photos: kept in IndexedDB on this device (too big for sync)
  // ======================================================================
  const photos = {
    db: null, urls: new Map(),
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        let req;
        try { req = indexedDB.open('wrb-photos', 1); } catch (e) { rej(e); return; }
        req.onupgradeneeded = () => req.result.createObjectStore('photos');
        req.onsuccess = () => { this.db = req.result; res(this.db); };
        req.onerror = () => rej(req.error);
      });
    },
    async run(mode, fn) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const tx = db.transaction('photos', mode);
        const req = fn(tx.objectStore('photos'));
        tx.oncomplete = () => res(req && req.result);
        tx.onerror = () => rej(tx.error);
      });
    },
    async put(blob) {
      const id = 'p' + Date.now().toString(36) + uid();
      const [full, thumb] = await Promise.all([resizeImage(blob, 1600, 0.86), resizeImage(blob, 560, 0.8)]);
      await this.run('readwrite', (st) => st.put({ full, thumb, at: nowIso() }, id));
      return id;
    },
    async putRaw(blob) {
      const id = 'a' + Date.now().toString(36) + uid();
      await this.run('readwrite', (st) => st.put({ raw: blob, at: nowIso() }, id));
      return id;
    },
    async blob(id, size) { try { const rec = await this.run('readonly', (st) => st.get(id)); return rec ? rec[size || 'thumb'] : null; } catch (e) { return null; } },
    async url(id, size) {
      const k = id + ':' + (size || 'thumb');
      if (this.urls.has(k)) return this.urls.get(k);
      const b = await this.blob(id, size);
      if (!b) return null;
      const u = URL.createObjectURL(b); this.urls.set(k, u); return u;
    },
    async del(id) {
      ['thumb', 'full'].forEach((sz) => { const u = this.urls.get(id + ':' + sz); if (u) { URL.revokeObjectURL(u); this.urls.delete(id + ':' + sz); } });
      try { await this.run('readwrite', (st) => st.delete(id)); } catch (e) { /* */ }
    },
  };
  /** Fill <img data-photo="id"> tags from IndexedDB after a render. */
  function markLoaded(root) { $$('.card-art img, .r-img img, .col-cell img, .td-art img, .pi-art img, .can-art img, .shelf-art img, .pal-art img', root || document).forEach((i) => { if (i.complete && i.naturalWidth) i.classList.add('ld'); }); }
  document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('ld'); }, true);
  function hydratePhotos(root) {
    requestAnimationFrame(() => markLoaded(root));
    $$('img[data-photo]', root || document).forEach(async (img) => {
      const u = await photos.url(img.dataset.photo, img.dataset.size || 'thumb');
      if (u) img.src = u;
      else if (!img.getAttribute('src')) img.remove();
    });
  }

  // ======================================================================
  // Store
  // ======================================================================
  const settings = Object.assign({ theme: 'light', lang: navigator.language || 'en-US', cookSize: 1, speak: false, units: 'original', staples: null, claudeKey: '', gView: 'aisle', plates: '', textSize: 1,
    gh: { token: '', repo: 'wmcphersonjr/wmcphersonjr.github.io', branch: 'master', path: 'recipes/data/recipes.json', auto: true, lastSync: '' } }, LS.get(K.settings, {}));
  // light is the default look; an old saved 'auto' (the previous default) moves to light once
  if (settings.themeV !== 2) { if (settings.theme === 'auto') settings.theme = 'light'; settings.themeV = 2; LS.set(K.settings, settings); }
  settings.gh = Object.assign({ token: '', repo: 'wmcphersonjr/wmcphersonjr.github.io', branch: 'master', path: 'recipes/data/recipes.json', auto: true, lastSync: '' }, settings.gh || {});
  const saveSettings = () => LS.set(K.settings, settings);

  const ui = Object.assign({ q: '', cat: '', tags: [], fav: false, quick: false, story: false, sort: 'book', showTags: false }, LS.get(K.ui, {}));
  ui.q = ''; // don't restore search text
  const saveUi = () => LS.set(K.ui, { cat: ui.cat, tags: ui.tags, fav: ui.fav, quick: ui.quick, story: ui.story, sort: ui.sort, showTags: ui.showTags });

  // Earlier versions of each recipe, kept on this device every time an edit is saved
  const versions = {
    all: LS.get('wrb.versions', {}),
    list(id) { return this.all[id] || []; },
    push(prev) {
      const l = (this.all[prev.id] = this.all[prev.id] || []);
      const snap = JSON.parse(JSON.stringify(prev));
      if (l.length && JSON.stringify(l[l.length - 1].r) === JSON.stringify(snap)) return;
      l.push({ at: prev.updatedAt || nowIso(), r: snap });
      if (l.length > 25) l.splice(0, l.length - 25);
      for (let tries = 0; tries < 5; tries++) {
        try { localStorage.setItem('wrb.versions', JSON.stringify(this.all)); return; } catch (e) {
          const longest = Object.values(this.all).sort((a, b) => b.length - a.length)[0];
          if (!longest || longest.length < 2) return; longest.splice(0, Math.ceil(longest.length / 2));
        }
      }
    },
  };

  const store = {
    book: LS.get(K.book, null), // {title, recipes:[], deleted:{}, meta:{}, seedAt}
    get recipes() { return this.book ? this.book.recipes : []; },
    byId(id) { return this.recipes.find((r) => r.id === id); },
    meta(id) { return Object.assign({ fav: false, cooked: [], cooks: [], notes: '', rating: 0, photos: [], cover: '', updatedAt: '' }, this.book.meta[id] || {}); },
    setMeta(id, patch) { this.book.meta[id] = Object.assign({}, this.meta(id), patch, { updatedAt: nowIso() }); this.save(); },
    save() { this.book.updatedAt = nowIso(); LS.set(K.book, this.book); index.dirty = true; sync.schedule(); syncPlanGroceries(); },
    uniqueId(title, except) {
      const base = RB.slugify(String(title).replace(/\(.*?\)/g, ''));
      let id = base, n = 2;
      while (this.recipes.some((r) => r.id === id && r.id !== except)) id = base + '-' + n++;
      return id;
    },
    upsert(r) {
      r.updatedAt = nowIso();
      if (!r.createdAt) r.createdAt = r.updatedAt;
      const i = this.recipes.findIndex((x) => x.id === r.id);
      if (i >= 0) { versions.push(this.recipes[i]); this.recipes[i] = r; } else this.recipes.push(r);
      delete this.book.deleted[r.id];
      this.save();
      return r;
    },
    remove(id) {
      const i = this.recipes.findIndex((x) => x.id === id);
      if (i < 0) return null;
      const [r] = this.recipes.splice(i, 1);
      this.book.deleted[id] = nowIso();
      this.save();
      return r;
    },
    exportData() {
      const b = this.book;
      return { format: 'waynesdays-recipes', version: 1, title: b.title, updatedAt: b.updatedAt || nowIso(),
        recipes: this.recipes, deleted: b.deleted, meta: b.meta, plan: b.plan, collections: b.collections, collectionsDeleted: b.collectionsDeleted,
        customTips: b.customTips, tipsDeleted: b.tipsDeleted };
    },
    ensure() {
      const b = this.book;
      b.deleted = b.deleted || {}; b.meta = b.meta || {}; b.plan = b.plan || {};
      b.collections = b.collections || []; b.collectionsDeleted = b.collectionsDeleted || {};
      b.customTips = b.customTips || []; b.tipsDeleted = b.tipsDeleted || {};
    },
    // meal plan
    planDay(day) { return (this.book.plan[day] && this.book.plan[day].items) || []; },
    setPlanDay(day, items) { this.book.plan[day] = { items, updatedAt: nowIso() }; this.save(); },
    // collections & custom techniques share the same keep-newest + tombstone rules
    byCollection(id) { return this.book.collections.find((c) => c.id === id); },
    saveCollection(c) { this.putItem(this.book.collections, this.book.collectionsDeleted, c); },
    removeCollection(id) { this.dropItem(this.book.collections, this.book.collectionsDeleted, id); },
    saveTip(t) { this.putItem(this.book.customTips, this.book.tipsDeleted, t); },
    removeTip(id) { this.dropItem(this.book.customTips, this.book.tipsDeleted, id); },
    putItem(list, tombs, item) {
      item.updatedAt = nowIso();
      const i = list.findIndex((x) => x.id === item.id);
      if (i >= 0) list[i] = item; else list.push(item);
      delete tombs[item.id]; this.save();
    },
    dropItem(list, tombs, id) {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
      tombs[id] = nowIso(); this.save();
    },
    /** Merge another copy of the book (seed file, backup or GitHub). Newest edit wins per recipe. */
    merge(remote, opts) {
      opts = opts || {};
      let changed = 0;
      const del = this.book.deleted;
      (remote.recipes || []).forEach((rr) => {
        if (!rr || !rr.id || !rr.title) return;
        const local = this.byId(rr.id);
        const tomb = del[rr.id];
        if (!local && tomb && !opts.restore && Date.parse(tomb) >= Date.parse(rr.updatedAt || 0)) return;
        if (!local) { this.recipes.push(normalizeRecipe(rr)); delete del[rr.id]; changed++; return; }
        if (Date.parse(rr.updatedAt || 0) > Date.parse(local.updatedAt || 0)) {
          Object.assign(local, normalizeRecipe(rr)); changed++;
        }
      });
      Object.entries(remote.deleted || {}).forEach(([id, ts]) => {
        const local = this.byId(id);
        if (local && Date.parse(local.updatedAt || 0) <= Date.parse(ts)) { this.recipes.splice(this.recipes.indexOf(local), 1); changed++; }
        if (!del[id] || Date.parse(del[id]) < Date.parse(ts)) del[id] = ts;
      });
      Object.entries(remote.meta || {}).forEach(([id, m]) => {
        const lm = this.book.meta[id];
        if (!lm || Date.parse(m.updatedAt || 0) > Date.parse(lm.updatedAt || 0)) { this.book.meta[id] = m; changed++; }
      });
      Object.entries(remote.plan || {}).forEach(([day, d]) => {
        const ld = this.book.plan[day];
        if (d && (!ld || Date.parse(d.updatedAt || 0) > Date.parse(ld.updatedAt || 0))) { this.book.plan[day] = d; changed++; }
      });
      changed += mergeItems(this.book.collections, this.book.collectionsDeleted, remote.collections, remote.collectionsDeleted);
      changed += mergeItems(this.book.customTips, this.book.tipsDeleted, remote.customTips, remote.tipsDeleted);
      if (changed) { LS.set(K.book, this.book); index.dirty = true; }
      return changed;
    },
  };

  function mergeItems(list, tombs, remoteList, remoteTombs) {
    let changed = 0;
    (remoteList || []).forEach((ri) => {
      if (!ri || !ri.id) return;
      const i = list.findIndex((x) => x.id === ri.id);
      if (i < 0) {
        if (tombs[ri.id] && Date.parse(tombs[ri.id]) >= Date.parse(ri.updatedAt || 0)) return;
        list.push(ri); delete tombs[ri.id]; changed++;
      } else if (Date.parse(ri.updatedAt || 0) > Date.parse(list[i].updatedAt || 0)) { list[i] = ri; changed++; }
    });
    Object.entries(remoteTombs || {}).forEach(([id, ts]) => {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0 && Date.parse(list[i].updatedAt || 0) <= Date.parse(ts)) { list.splice(i, 1); changed++; }
      if (!tombs[id] || Date.parse(tombs[id]) < Date.parse(ts)) tombs[id] = ts;
    });
    return changed;
  }

  function normalizeRecipe(r) {
    const base = RB.emptyRecipe();
    const out = Object.assign(base, r);
    out.tags = RB.normTags(out.tags || []);
    out.ingredients = (out.ingredients || []).map((g) => ({ name: g.name || '', note: g.note || '', items: (g.items || []).filter(Boolean) })).filter((g) => g.items.length);
    out.steps = (out.steps || []).map((g) => ({ name: g.name || '', items: (g.items || []).filter(Boolean) })).filter((g) => g.items.length);
    out.notes = (out.notes || []).filter(Boolean);
    out.extras = (out.extras || []).filter((e) => e && (e.title || e.body));
    out.sources = (out.sources || []).filter((s) => s && s.url);
    return out;
  }

  async function loadSeed() {
    const res = await fetch('data/recipes.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('seed ' + res.status);
    return res.json();
  }

  async function initStore() {
    if (store.book && Array.isArray(store.book.recipes)) {
      store.ensure();
      // pick up new recipes added to book.md / data file since last visit (in background)
      loadSeed().then((seed) => {
        if (seed.updatedAt !== store.book.seedAt) {
          const n = store.merge(seed);
          store.book.seedAt = seed.updatedAt; LS.set(K.book, store.book);
          if (n) { toast('Recipe book updated'); render(); }
        }
      }).catch(() => {});
      return;
    }
    try {
      const seed = await loadSeed();
      store.book = { title: seed.title || 'waynesdays', recipes: seed.recipes.map(normalizeRecipe), deleted: seed.deleted || {}, meta: seed.meta || {},
        plan: seed.plan || {}, collections: seed.collections || [], collectionsDeleted: seed.collectionsDeleted || {}, customTips: seed.customTips || [], tipsDeleted: seed.tipsDeleted || {}, seedAt: seed.updatedAt };
    } catch (e) {
      store.book = { title: 'waynesdays', recipes: [], deleted: {}, meta: {}, seedAt: '' };
    }
    store.ensure();
    LS.set(K.book, store.book);
  }

  // ======================================================================
  // Search index
  // ======================================================================
  const index = {
    dirty: true, docs: [], vocab: [],
    build() {
      const vocab = new Set();
      this.docs = store.recipes.map((r) => {
        const ing = r.ingredients.flatMap((g) => g.items.concat(g.name));
        const d = {
          r,
          title: norm(r.title), tags: r.tags.map(norm), cat: norm(r.category),
          ing: norm(ing.join(' \n ')), ingList: ing,
          rest: norm([r.description, r.time, r.yield].concat(r.steps.flatMap((g) => g.items), r.notes, r.extras.map((e) => e.title + ' ' + e.body), (store.meta(r.id).notes || '')).join(' ')),
        };
        (d.title + ' ' + d.tags.join(' ') + ' ' + d.ing).split(/[^a-z0-9]+/).forEach((w) => { if (w.length > 3) vocab.add(w); });
        return d;
      });
      this.vocab = Array.from(vocab);
      this.dirty = false;
    },
  };
  const QSTOP = new Set(['recipe', 'recipes', 'show', 'me', 'find', 'a', 'an', 'the', 'for', 'some', 'my', 'i', 'want', 'make', 'to', 'how', 'with', 'and', 'of', 'something', 'dish', 'dishes', 'please']);

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0]; dp[0] = i; let rowMin = dp[0];
      for (let j = 1; j <= b.length; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp; rowMin = Math.min(rowMin, dp[j]);
      }
      if (rowMin > max) return max + 1;
    }
    return dp[b.length];
  }

  function search(q) {
    if (index.dirty) index.build();
    const raw = norm(q).replace(/["“”]/g, ' ').split(/\s+/).filter(Boolean);
    const excl = raw.filter((t) => t.startsWith('-') && t.length > 1).map((t) => t.slice(1));
    const toks = raw.filter((t) => !t.startsWith('-') && !QSTOP.has(t));
    const results = [];
    index.docs.forEach((d) => {
      if (excl.some((t) => d.title.includes(t) || d.ing.includes(t) || d.tags.some((x) => x.includes(t)))) return;
      let score = 0; const why = [];
      for (const t of toks) {
        let s = 0;
        const wordStart = new RegExp('(^|[^a-z0-9])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        if (d.title.includes(t)) s += wordStart.test(d.title) ? 14 : 8;
        if (d.tags.some((x) => x.startsWith(t) || x === t)) s += 9;
        else if (d.tags.some((x) => x.includes(t))) s += 4;
        if (d.cat.includes(t)) s += 5;
        if (d.ing.includes(t)) {
          s += wordStart.test(d.ing) ? 5 : 2;
          if (!d.title.includes(t)) { const hit = d.ingList.find((x) => norm(x).includes(t)); if (hit && why.length < 2) why.push(hit); }
        }
        if (d.rest.includes(t)) s += 1;
        if (!s && t.length >= 4) {
          const max = t.length >= 7 ? 2 : 1;
          const close = index.vocab.filter((w) => lev(t, w, max) <= max);
          if (close.some((w) => d.title.includes(w) || d.tags.some((x) => x.includes(w)) || d.ing.includes(w))) s += 2;
        }
        if (!s) { score = -1; break; }
        score += s;
      }
      if (score >= 0) results.push({ r: d.r, score, why });
    });
    return results.sort((a, b) => b.score - a.score);
  }

  // ======================================================================
  // Voice (speech recognition + synthesis)
  // ======================================================================
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const voice = {
    supported: !!SR,
    active: null,
    /** start({continuous, interim, onFinal, onInterim, onState, keepAlive}) -> controller */
    start(opts) {
      if (!SR) { toast('Voice input isn’t supported in this browser. Try Chrome, Edge or Safari, or use your keyboard’s mic.'); return null; }
      this.stop();
      const rec = new SR();
      rec.lang = settings.lang || 'en-US';
      rec.continuous = opts.continuous !== false;
      rec.interimResults = opts.interim !== false;
      rec.maxAlternatives = 1;
      const ctl = { rec, opts, on: true, stop: () => { ctl.on = false; try { rec.stop(); } catch (e) { /* */ } opts.onState && opts.onState(false); } };
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) opts.onFinal && opts.onFinal(res[0].transcript.trim());
          else interim += res[0].transcript;
        }
        opts.onInterim && opts.onInterim(interim);
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('Microphone permission is blocked for this site.'); ctl.on = false; }
        else if (e.error === 'network') { toast('Voice recognition needs a network connection.'); ctl.on = false; }
      };
      rec.onend = () => {
        if (ctl.on && opts.keepAlive) { setTimeout(() => { if (ctl.on) try { rec.start(); } catch (e) { /* */ } }, 200); return; }
        ctl.on = false; if (this.active === ctl) this.active = null;
        opts.onState && opts.onState(false);
      };
      try { rec.start(); } catch (e) { toast('Could not start the microphone.'); return null; }
      opts.onState && opts.onState(true);
      this.active = ctl;
      return ctl;
    },
    stop() { if (this.active) { this.active.stop(); this.active = null; } },
  };

  const speech = {
    speaking: false,
    say(text) {
      if (!('speechSynthesis' in window)) return;
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(RB.stripMd(text).replace(/°F/g, ' degrees').replace(/°C/g, ' degrees Celsius').replace(/\btbsp\b/gi, 'tablespoons').replace(/\btsp\b/gi, 'teaspoons').replace(/\boz\b/g, 'ounces').replace(/\blb\b/g, 'pounds'));
      u.lang = settings.lang || 'en-US';
      u.rate = 1;
      u.onstart = () => { this.speaking = true; };
      u.onend = u.onerror = () => { setTimeout(() => { this.speaking = false; }, 400); };
      speechSynthesis.speak(u);
    },
    stop() { if ('speechSynthesis' in window) speechSynthesis.cancel(); this.speaking = false; },
  };

  /** Dictate into an input/textarea. mode 'lines' puts each phrase (or "next") on its own line. */
  function toggleDictation(btn, field, mode) {
    if (btn.classList.contains('listening')) { voice.stop(); return; }
    $$('.listening').forEach((b) => b.classList.remove('listening'));
    voice.start({
      keepAlive: true,
      onState: (on) => btn.classList.toggle('listening', on),
      onInterim: (t) => { field.dataset.interim = t; field.placeholder = t || field.dataset.ph || ''; },
      onFinal: (t) => {
        if (!t) return;
        if (/^(stop listening|stop dictation)$/i.test(t)) { voice.stop(); return; }
        let add = t;
        if (mode === 'lines') {
          add = t.split(/\s*\b(?:next(?: step| ingredient| item)?|new line)\b\s*/i).map((x) => x.trim()).filter(Boolean)
            .map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join('\n');
          if (!add) return;
          field.value = field.value.replace(/\s+$/, '') + (field.value.trim() ? '\n' : '') + add;
        } else {
          field.value = field.value.replace(/\s+$/, '') + (field.value.trim() ? ' ' : '') + add;
        }
        field.dispatchEvent(new Event('input', { bubbles: true }));
      },
    });
  }

  // ======================================================================
  // Timers
  // ======================================================================
  const timers = {
    list: LS.get(K.timers, []).filter((t) => t.endAt || t.pausedLeft != null),
    ctx: null, ringTimer: null,
    save() { LS.set(K.timers, this.list); },
    add(seconds, label, recipeId) {
      this.unlockAudio();
      const t = { id: uid(), label, recipeId, total: seconds, endAt: Date.now() + seconds * 1000, pausedLeft: null, done: false };
      this.list.push(t); this.save(); this.renderTray(); this.loop();
      toast('Timer started: ' + RB.fmtDurationWords(seconds));
      if ('Notification' in window && Notification.permission === 'default') { try { Notification.requestPermission(); } catch (e) { /* */ } }
      return t;
    },
    left(t) { return t.pausedLeft != null ? t.pausedLeft : Math.max(0, (t.endAt - Date.now()) / 1000); },
    toggle(id) {
      const t = this.list.find((x) => x.id === id); if (!t) return;
      if (t.pausedLeft != null) { t.endAt = Date.now() + t.pausedLeft * 1000; t.pausedLeft = null; } else { t.pausedLeft = this.left(t); }
      this.save(); this.renderTray();
    },
    plus(id, s) {
      const t = this.list.find((x) => x.id === id); if (!t) return;
      if (t.done) { t.done = false; t.endAt = Date.now() + s * 1000; }
      else if (t.pausedLeft != null) t.pausedLeft += s; else t.endAt += s * 1000;
      t.total += s; this.save(); this.renderTray(); this.checkRing(); this.loop();
    },
    remove(id) { this.list = this.list.filter((x) => x.id !== id); this.save(); this.renderTray(); this.checkRing(); },
    dismissDone() { const had = this.list.some((t) => t.done); this.list = this.list.filter((t) => !t.done); this.save(); this.renderTray(); this.checkRing(); return had; },
    loopId: null,
    loop() {
      if (this.loopId) return;
      const tick = () => {
        let changed = false;
        this.list.forEach((t) => {
          if (!t.done && t.pausedLeft == null && Date.now() >= t.endAt) { t.done = true; changed = true; this.fire(t); }
        });
        if (changed) { this.save(); this.checkRing(); }
        this.updateTray();
        if (this.list.length) this.loopId = setTimeout(tick, 250); else this.loopId = null;
      };
      tick();
    },
    fire(t) {
      if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Timer done', { body: t.label, icon: 'icon-192.png', tag: t.id }); } catch (e) { /* */ }
      }
      if (cook.state && settings.speak) speech.say('Timer done. ' + t.label);
    },
    unlockAudio() {
      try { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { /* */ }
    },
    beep() {
      if (!this.ctx) return;
      const c = this.ctx, t0 = c.currentTime;
      [0, 0.22, 0.44].forEach((d, i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
        o.connect(g).connect(c.destination); o.start(t0 + d); o.stop(t0 + d + 0.2);
      });
    },
    checkRing() {
      const ringing = this.list.some((t) => t.done);
      if (ringing && !this.ringTimer) { this.beep(); this.ringTimer = setInterval(() => this.beep(), 1600); }
      if (!ringing && this.ringTimer) { clearInterval(this.ringTimer); this.ringTimer = null; }
      document.body.classList.toggle('ringing', ringing);
    },
    renderTray() {
      const el = $('#timers');
      el.innerHTML = this.list.map((t) => `
        <div class="timer ${t.done ? 'done' : ''} ${t.pausedLeft != null ? 'paused' : ''}" data-tid="${t.id}">
          <div class="timer-ring" style="--p:0">${icon('i-timer')}</div>
          <div class="timer-main"><b class="timer-left">${RB.fmtDuration(this.left(t))}</b><span>${esc(t.label)}</span></div>
          <div class="timer-btns">
            ${t.done ? `<button class="btn small primary" data-act="timer-dismiss" data-tid="${t.id}">Done</button><button class="icon-btn" data-act="timer-plus" data-tid="${t.id}" aria-label="Add one minute">+1m</button>`
            : `<button class="icon-btn" data-act="timer-toggle" data-tid="${t.id}" aria-label="${t.pausedLeft != null ? 'Resume' : 'Pause'}">${t.pausedLeft != null ? '▶' : '❚❚'}</button>
               <button class="icon-btn" data-act="timer-plus" data-tid="${t.id}" aria-label="Add one minute">+1m</button>
               <button class="icon-btn" data-act="timer-remove" data-tid="${t.id}" aria-label="Cancel timer">${icon('i-x')}</button>`}
          </div>
        </div>`).join('');
      this.updateTray();
    },
    updateTray() {
      this.list.forEach((t) => {
        const el = document.querySelector(`.timer[data-tid="${t.id}"]`);
        if (!el) return;
        const left = this.left(t);
        $('.timer-left', el).textContent = t.done ? 'Done!' : RB.fmtDuration(left);
        $('.timer-ring', el).style.setProperty('--p', t.total ? (1 - left / t.total).toFixed(3) : 1);
      });
      const title = this.list.filter((t) => !t.done && t.pausedLeft == null).sort((a, b) => a.endAt - b.endAt)[0];
      document.title = this.list.some((t) => t.done) ? '⏰ Timer done!' : title ? '⏱ ' + RB.fmtDuration(this.left(title)) + ' · Recipes' : baseTitle;
    },
  };
  const baseTitle = document.title;

  // ======================================================================
  // Groceries
  // ======================================================================
  const groceries = {
    list: LS.get(K.groceries, []),
    save() { LS.set(K.groceries, this.list); updateBadges(); },
    addRecipe(r, factor) {
      this.list = this.list.filter((x) => x.recipeId !== r.id || x.planId);
      r.ingredients.forEach((g) => g.items.forEach((it) => {
        this.list.push({ id: uid(), text: RB.stripMd(RB.scaleIngredient(it, factor)), recipeId: r.id, recipeTitle: r.title, checked: false });
      }));
      this.save();
    },
    /** One planned meal's ingredients, tagged with its plan entry so they leave the list with it. */
    addPlanned(r, factor, planId) {
      r.ingredients.forEach((g) => g.items.forEach((it) => {
        this.list.push({ id: uid(), text: RB.stripMd(RB.scaleIngredient(it, factor)), recipeId: r.id, recipeTitle: r.title, checked: false, planId });
      }));
    },
    has(id) { return this.list.some((x) => x.recipeId === id); },
  };
  /** Keep the grocery list in step with the meal plan: each meal planned for today or later adds its
      ingredients once; taking a meal off the plan takes its unbought items off the list. Items you delete
      by hand stay deleted. Runs after every save, so planning, sync and undo all pass through here. */
  function syncPlanGroceries() {
    try {
      if (settings.planGroceries === false || !store.book) return 0;
      const today = RK.dateKey(new Date());
      const seen = LS.get(K.planGroc, null);
      const first = !seen; // first run: meals already on the list from "Add week to groceries" aren't added twice
      const done = new Set(seen || []), live = new Set();
      let added = 0;
      Object.keys(store.book.plan || {}).forEach((day) => store.planDay(day).forEach((it) => {
        live.add(it.id);
        if (day < today || done.has(it.id)) return;
        const r = store.byId(it.recipeId); if (!r) return;
        done.add(it.id);
        if (first && groceries.has(r.id)) return;
        groceries.addPlanned(r, getScale(r.id), it.id); added++;
      }));
      const before = groceries.list.length;
      groceries.list = groceries.list.filter((x) => !x.planId || live.has(x.planId) || x.checked);
      LS.set(K.planGroc, [...done].filter((id) => live.has(id)));
      if (added || groceries.list.length !== before) { groceries.save(); if (route.name === 'groceries') viewGroceries($('#main')); }
      return added;
    } catch (e) { return 0; }
  }
  function updateBadges() {
    const n = groceries.list.filter((x) => !x.checked).length;
    $$('[data-grocery-count]').forEach((b) => { b.textContent = n; b.hidden = !n; });
    let j = 0; try { j = journal.wanted().due.length + journal.toApprove().length; } catch (e) { /* before the journal is ready */ }
    $$('[data-journal-count]').forEach((b) => { b.textContent = j; b.hidden = !j; });
  }

  // ======================================================================
  // Router
  // ======================================================================
  let route = { name: 'book', params: {} };
  function parseRoute() {
    const h = decodeURI(location.hash.replace(/^#/, '')) || '/';
    const [path, query] = h.split('?');
    const q = new URLSearchParams(query || '');
    const p = path.split('/').filter(Boolean);
    if (!p.length) return { name: 'book', params: { tag: q.get('tag'), cat: q.get('cat'), q: q.get('q') } };
    if (p[0] === 'r' && p[1]) return { name: p[2] === 'cook' ? 'cook' : p[2] === 'counter' ? 'counter' : 'recipe', params: { id: p[1], step: q.get('step'), tab: q.get('tab') } };
    if (p[0] === 'edit' && p[1]) return { name: 'edit', params: { id: p[1] } };
    if (p[0] === 'new') return { name: 'edit', params: { id: null } };
    if (p[0] === 'add') return { name: 'add', params: { mode: p[1] || '' } };
    if (p[0] === 'import') return { name: 'import', params: { d: q.get('d') } };
    if (p[0] === 'groceries') return { name: 'groceries', params: {} };
    if (p[0] === 'settings') return { name: 'settings', params: {} };
    if (p[0] === 'tips') return { name: 'tips', params: { t: q.get('t'), cat: q.get('cat') } };
    if (p[0] === 'plan') return { name: 'plan', params: { w: q.get('w') } };
    if (p[0] === 'collections') return { name: 'collections', params: {} };
    if (p[0] === 'c' && p[1]) return { name: 'collection', params: { cid: p[1] } };
    if (p[0] === 'pantry') return { name: 'pantry', params: {} };
    if (p[0] === 'journal') return { name: 'journal', params: {} };
    if (p[0] === 'cook' && p[1]) return { name: 'cookmulti', params: { ids: p[1].split(',').filter(Boolean) } };
    return { name: 'book', params: {} };
  }
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  let lastRouteKey = '';
  function render() {
    const prev = route;
    route = parseRoute();
    const main = $('#main');
    const key = route.name + ':' + (route.params.id || route.params.mode || '');
    if (route.name !== 'cook' && route.name !== 'cookmulti') cook.close(true);
    if (route.name !== 'counter') counterWake(false);
    sheet.close(true);
    voice.stop();
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === navFor(route.name)));
    updateNewDots();
    document.body.dataset.view = route.name;
    switch (route.name) {
      case 'book': viewBook(main); break;
      case 'recipe': viewRecipe(main, route.params.id); break;
      case 'cook': if (!store.byId(route.params.id)) { go('#/'); return; } if (prev.name !== 'cook' || !cook.state) { if (!main.innerHTML || prev.name !== 'recipe') viewRecipe(main, route.params.id); cook.open(route.params.id, route.params.step); } break;
      case 'edit': viewEdit(main, route.params.id); break;
      case 'add': viewAdd(main, route.params.mode); break;
      case 'import': viewImportPayload(main, route.params.d); break;
      case 'groceries': viewGroceries(main); break;
      case 'settings': viewSettings(main); break;
      case 'tips': viewTips(main); break;
      case 'plan': viewPlan(main); break;
      case 'counter': viewCounter(main, route.params.id); break;
      case 'collections': viewCollections(main); break;
      case 'collection': viewCollection(main, route.params.cid); break;
      case 'pantry': viewPantry(main); break;
      case 'journal': viewJournal(main); break;
      case 'cookmulti': {
        const ids = route.params.ids.filter((id) => store.byId(id));
        if (!ids.length) { go('#/'); return; }
        if (prev.name !== 'cookmulti' || !cook.state) { if (!main.innerHTML) viewBook(main); cook.openMulti(ids, lastHash); }
        break;
      }
      default: viewBook(main);
    }
    if (key !== lastRouteKey && route.name !== 'cook' && route.name !== 'cookmulti') { window.scrollTo(0, route.name === 'book' ? (bookScroll || 0) : 0); }
    lastRouteKey = key;
    if (route.name !== 'cook' && route.name !== 'cookmulti') lastHash = location.hash || '#/';
  }
  let lastHash = '';
  /** Route changes cross-fade; a recipe photo carries from its card into the recipe page and back. */
  let heroId = '';
  function navigate() {
    const next = parseRoute();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduce || cook.state || next.name === 'cook' || next.name === 'cookmulti' || next.name === route.name && next.params.id === route.params.id) { render(); return; }
    // name the outgoing hero
    const fromRecipe = route.name === 'recipe' ? route.params.id : '';
    if (next.name === 'recipe') {
      const art = $(`.card-link[href="#/r/${CSS.escape(encodeURIComponent(next.params.id))}"]`);
      const box = art && art.parentNode.querySelector('.card-art, .shelf-art');
      if (box) box.style.viewTransitionName = 'recipe-hero';
      const sh = !box && $(`.shelf-card[href="#/r/${CSS.escape(encodeURIComponent(next.params.id))}"] .shelf-art`); if (sh) sh.style.viewTransitionName = 'recipe-hero';
      heroId = next.params.id;
    } else if (fromRecipe) { const r = $('.r-img'); if (r) r.style.viewTransitionName = 'recipe-hero'; heroId = fromRecipe; }
    else heroId = '';
    const vt = document.startViewTransition(() => {
      $$('[style*="view-transition-name"]').forEach((x) => { x.style.viewTransitionName = ''; });
      render();
      if (heroId) {
        const target = next.name === 'recipe' ? $('.r-img') : $(`.card-link[href="#/r/${CSS.escape(encodeURIComponent(heroId))}"]`);
        const box = target && (target.classList.contains('r-img') ? target : target.parentNode.querySelector('.card-art'));
        if (box && box.getBoundingClientRect().bottom > 0 && box.getBoundingClientRect().top < innerHeight) box.style.viewTransitionName = 'recipe-hero';
      }
    });
    vt.finished.finally(() => $$('[style*="view-transition-name"]').forEach((x) => { x.style.viewTransitionName = ''; }));
  }
  const navFor = (n) => ({ book: 'book', recipe: 'book', counter: 'book', cook: 'book', cookmulti: 'plan', edit: 'add', add: 'add', import: 'add', groceries: 'groceries', settings: 'settings', tips: 'tips',
    plan: 'plan', collections: 'collections', collection: 'collections', pantry: 'book' }[n]);
  let bookScroll = 0;
  window.addEventListener('scroll', () => { if (route.name === 'book') bookScroll = window.scrollY; }, { passive: true });

  // ======================================================================
  // View: Library
  // ======================================================================
  function categoriesInUse() {
    const counts = {};
    store.recipes.forEach((r) => { const c = r.category || 'Uncategorized'; counts[c] = (counts[c] || 0) + 1; });
    const order = CAT_ORDER.filter((c) => counts[c]).concat(Object.keys(counts).filter((c) => !CAT_ORDER.includes(c)).sort());
    return order.map((c) => ({ name: c, count: counts[c] }));
  }
  function tagsInUse() {
    const counts = {};
    store.recipes.forEach((r) => r.tags.forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
    return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function viewBook(main) {
    const p = route.params;
    if (p.tag) { ui.tags = [p.tag]; ui.cat = ''; saveUi(); history.replaceState(null, '', '#/'); }
    if (p.cat) { ui.cat = p.cat; saveUi(); history.replaceState(null, '', '#/'); }
    if (p.q) { ui.q = p.q; history.replaceState(null, '', '#/'); }
    const cats = categoriesInUse();
    const total = store.recipes.length;
    const showTip = !LS.get(K.tips, false);
    main.innerHTML = `
      <section class="lib wrap">
        <div class="lib-hero">
          <div>
            <p class="eyebrow">Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}</p>
            <h1>What are we cooking${new Date().getHours() < 11 ? ' this morning' : new Date().getHours() < 16 ? ' today' : ' tonight'}?</h1>
          </div>
          <p class="sub">${total} recipe${total === 1 ? '' : 's'} · ${cats.length} categor${cats.length === 1 ? 'y' : 'ies'}</p>
        </div>
        ${todayPanelHtml()}
        <form class="searchbar" role="search" onsubmit="return false">
          ${icon('i-search', 'lead')}
          <input id="q" type="search" autocomplete="off" enterkeyhint="search" placeholder="Search recipes, ingredients, tags…" value="${esc(ui.q)}" aria-label="Search recipes">
          <button type="button" class="icon-btn mic" data-act="voice-search" aria-label="Search by voice" ${voice.supported ? '' : 'hidden'}>${icon('i-mic')}</button>
        </form>
        <div class="chips cats" role="tablist" aria-label="Categories">
          <button class="chip ${!ui.cat ? 'on' : ''}" data-act="cat" data-cat="">All <small>${total}</small></button>
          ${cats.map((c) => `<button class="chip cat-chip ${ui.cat === c.name ? 'on' : ''}" data-act="cat" data-cat="${esc(c.name)}" style="--cat:var(--c-${catKey(c.name)})">${icon('c-' + catKey(c.name))}${esc(c.name)} <small>${c.count}</small></button>`).join('')}
        </div>
        ${filterbarHtml()}
        ${showTip && total ? `<div class="tip tour-tip">
          ${icon('i-sparkle')}
          <p><b>New here, or back after a while?</b> Take the one-minute tour of planning, the pantry, practice runs and the plating studio.<span class="kbd-hint"> Press <kbd>/</kbd> or <kbd>⌘K</kbd> to search everything.</span></p>
          <button class="btn small" data-act="tour">Take the tour</button>
          <button class="icon-btn" data-act="hide-tip" aria-label="Dismiss">${icon('i-x')}</button>
        </div>` : ''}
        <div id="results" aria-live="polite"></div>
        ${brandSign()}
      </section>`;
    renderResults();
    const q = $('#q');
    q.addEventListener('input', debounce(() => { ui.q = q.value; renderResults(); }, 90));
  }
  const SORTS = [['book', 'Book order'], ['az', 'A–Z'], ['recent', 'Newest'], ['rated', 'Top rated'], ['cooked', 'Most cooked'], ['time', 'Quickest']];
  const activeFilterCount = () => [ui.fav, ui.quick, ui.story].filter(Boolean).length + ui.tags.length;
  function filterbarHtml() {
    const n = activeFilterCount();
    const chip = (act, on, label) => (on ? `<button class="chip ghost on removable" data-act="${act}" aria-label="Remove filter: ${esc(label)}">${label} ${icon('i-x')}</button>` : '');
    return `<div class="filterbar">
      <button class="chip ghost filter-btn ${n ? 'on' : ''}" data-act="filters" aria-haspopup="dialog">${icon('i-sliders')} Filter${n ? ` <small>${n}</small>` : ''}</button>
      ${chip('toggle-fav-filter', ui.fav, 'Favorites')}${chip('toggle-quick', ui.quick, '30 min or less')}${chip('toggle-story', ui.story, 'Family stories')}
      ${ui.tags.map((t) => `<button class="chip ghost on removable" data-act="tag-filter" data-tag="${esc(t)}" aria-label="Remove tag ${esc(t)}">#${esc(t)} ${icon('i-x')}</button>`).join('')}
      ${n > 1 ? '<button class="linkish" data-act="clear-filters">Clear</button>' : ''}
      <span class="sort-label">${esc((SORTS.find((x) => x[0] === ui.sort) || SORTS[0])[1])}</span>
    </div>`;
  }
  function refreshFilters() {
    const fb = $('.filterbar'); if (fb) fb.outerHTML = filterbarHtml();
    renderResults();
    if (sheet.el && sheet.el.classList.contains('filter-sheet')) {
      $$('[data-act="toggle-fav-filter"], [data-act="toggle-quick"], [data-act="toggle-story"]', sheet.el).forEach((b) => { const on = { 'toggle-fav-filter': ui.fav, 'toggle-quick': ui.quick, 'toggle-story': ui.story }[b.dataset.act]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      $$('[data-act="tag-filter"]', sheet.el).forEach((b) => b.classList.toggle('on', ui.tags.includes(b.dataset.tag)));
      const done = $('[data-done]', sheet.el); if (done) done.textContent = `Show ${filteredRecipes().length} recipe${filteredRecipes().length === 1 ? '' : 's'}`;
    }
  }
  function openFilters() {
    sheet.open({ title: 'Filter & sort', cls: 'filter-sheet', body: `
      <p class="eyebrow">Show</p>
      <div class="filter-toggles">
        <button class="ftog ${ui.fav ? 'on' : ''}" aria-pressed="${ui.fav}" data-act="toggle-fav-filter">${icon('i-heart')}<span>Favorites</span></button>
        <button class="ftog ${ui.quick ? 'on' : ''}" aria-pressed="${ui.quick}" data-act="toggle-quick">${icon('i-clock')}<span>30 min or less</span></button>
        <button class="ftog ${ui.story ? 'on' : ''}" aria-pressed="${ui.story}" data-act="toggle-story">${icon('i-quote')}<span>Family stories</span></button>
      </div>
      <p class="eyebrow">Sort by</p>
      <div class="seg sort-seg" role="radiogroup">${SORTS.map(([v, l]) => `<button role="radio" aria-checked="${ui.sort === v}" class="${ui.sort === v ? 'on' : ''}" data-sort="${v}">${l}</button>`).join('')}</div>
      <p class="eyebrow">Tags</p>
      <div class="tagcloud">${tagsInUse().map(([t, n]) => `<button class="tag ${ui.tags.includes(t) ? 'on' : ''}" data-act="tag-filter" data-tag="${esc(t)}">#${esc(t)} <small>${n}</small></button>`).join('')}</div>
      <div class="sheet-foot"><button class="btn ghost" data-act="clear-filters">Clear all</button><span></span><button class="btn primary" data-done data-act="sheet-close">Show ${filteredRecipes().length} recipes</button></div>`,
    onMount: (el) => el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sort]'); if (!b) return;
      ui.sort = b.dataset.sort; saveUi();
      $$('[data-sort]', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
      refreshFilters();
    }) });
  }

  function filteredRecipes() {
    let list;
    const hasQ = ui.q.trim().length > 0;
    if (hasQ) list = search(ui.q);
    else list = store.recipes.map((r) => ({ r, score: 0, why: [] }));
    list = list.filter(({ r }) => (!ui.cat || (r.category || 'Uncategorized') === ui.cat)
      && ui.tags.every((t) => r.tags.includes(t))
      && (!ui.fav || store.meta(r.id).fav)
      && (!ui.quick || ((parseMinutes(r.time) || 999) <= 30))
      && (!ui.story || hasStory(store.meta(r.id))));
    if (!hasQ) {
      const catIdx = (c) => { const i = CAT_ORDER.indexOf(c); return i < 0 ? 99 : i; };
      const pos = new Map(store.recipes.map((r, i) => [r.id, i]));
      const sorters = {
        book: (a, b) => catIdx(a.r.category) - catIdx(b.r.category) || (a.r.category || '').localeCompare(b.r.category || '') || pos.get(a.r.id) - pos.get(b.r.id),
        az: (a, b) => a.r.title.localeCompare(b.r.title),
        recent: (a, b) => (b.r.createdAt || '').localeCompare(a.r.createdAt || ''),
        cooked: (a, b) => (store.meta(b.r.id).cooked || []).length - (store.meta(a.r.id).cooked || []).length || a.r.title.localeCompare(b.r.title),
        time: (a, b) => (parseMinutes(a.r.time) || 9999) - (parseMinutes(b.r.time) || 9999),
        rated: (a, b) => (store.meta(b.r.id).rating || 0) - (store.meta(a.r.id).rating || 0) || (store.meta(b.r.id).cooked || []).length - (store.meta(a.r.id).cooked || []).length || a.r.title.localeCompare(b.r.title),
      };
      list.sort(sorters[ui.sort] || sorters.book);
    }
    return list;
  }

  function renderResults() {
    const el = $('#results');
    if (!el) return;
    const list = filteredRecipes();
    const hasQ = ui.q.trim().length > 0;
    const activeFilters = [ui.cat, ui.fav, ui.quick, ui.story].filter(Boolean).length + ui.tags.length;
    let html = '';
    if (!list.length) {
      html += `<div class="empty">
        <p class="empty-title">${store.recipes.length ? 'No recipes match that.' : 'Your recipe book is empty.'}</p>
        <p>${hasQ ? `Nothing for “${esc(ui.q)}”${activeFilters ? ' with the current filters' : ''}.` : ''}</p>
        <div class="row center">
          ${activeFilters || hasQ ? '<button class="btn" data-act="clear-filters">Clear search &amp; filters</button>' : ''}
          <a class="btn primary" href="#/add">${icon('i-plus')} Add a recipe</a>
        </div></div>`;
      el.innerHTML = html; return;
    }
    if (hasQ) {
      html += `<p class="result-count">${list.length} result${list.length === 1 ? '' : 's'} for “${esc(ui.q)}”</p><div class="grid">${list.map(cardHtml).join('')}</div>`;
    } else if (ui.sort === 'book' && !ui.cat) {
      if (!activeFilters) html += shelvesHtml() + '<h2 class="all-head">All recipes</h2>';
      const groups = [];
      list.forEach((x) => { const c = x.r.category || 'Uncategorized'; let g = groups.find((y) => y.c === c); if (!g) groups.push(g = { c, items: [] }); g.items.push(x); });
      html += groups.map((g) => `<section class="cat-section" style="--cat:var(--c-${catKey(g.c)})">
        <h2 class="cat-title">${icon('c-' + catKey(g.c))}<span>${esc(g.c)}</span><small>${g.items.length}</small></h2>
        <div class="grid">${g.items.map(cardHtml).join('')}</div></section>`).join('');
    } else {
      html += `<div class="grid">${list.map(cardHtml).join('')}</div>`;
    }
    if (!hasQ && !activeFilters) html = collectionsStripHtml() + html;
    el.innerHTML = html;
    hydratePhotos(el);
  }

  /** Curated rows above the full library. */
  function shelvesHtml() {
    const all = store.recipes;
    const last = (r) => (store.meta(r.id).cooked || []).slice(-1)[0];
    const days = (iso) => (Date.now() - Date.parse(iso)) / 86400000;
    const shelves = [
      ['Your favorites', all.filter((r) => store.meta(r.id).fav)],
      ['Weeknight, 45 minutes or less', all.filter((r) => { const m = parseMinutes(r.time); return m && m <= 45 && /Mains|Soups|Sides/.test(r.category); })],
      ['Island & Latin flavors', all.filter((r) => r.tags.some((t) => /jamaica|trinidad|caribbean|haiti|puerto|dominican|mexic|peru|latin|cuban/.test(t)))],
      ['Ready for a revisit', all.filter((r) => last(r) && days(last(r)) > 30).sort((a, b) => last(a).localeCompare(last(b)))],
      ['Recently added', all.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 12)],
      ['Not cooked yet', all.filter((r) => !last(r) && r.steps.length).sort((a, b) => (store.meta(b.id).rating || 0) - (store.meta(a.id).rating || 0) || (b.image ? 1 : 0) - (a.image ? 1 : 0)).slice(0, 14)],
    ].filter(([, list]) => list.length >= 3).slice(0, 4);
    return shelves.map(([title, list]) => `<section class="shelf" aria-label="${esc(title)}"><div class="strip-head"><h2>${esc(title)}</h2><small class="muted">${list.length}</small></div>
      <div class="shelf-scroll">${list.slice(0, 14).map((r) => `<a class="shelf-card" href="#/r/${encodeURIComponent(r.id)}" style="--cat:var(--c-${catKey(r.category)})"><span class="shelf-art">${artHtml(r, store.meta(r.id))}</span><b>${esc(r.title.replace(/\s*\(.*\)$/, ''))}</b><small>${esc([r.time && r.time.replace(/\s*\(.*\)$/, ''), r.category].filter(Boolean).join(' · '))}</small></a>`).join('')}</div></section>`).join('');
  }

  const starsHtml = (n) => `<span class="stars" aria-label="${n} of 5 stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  /** A designed title cover for recipes without a photo; photos sit on top of it when there is one. */
  function tcover(r, size) {
    const ck = catKey(r.category);
    return `<span class="tcover ${size || ''}" style="--cat:var(--c-${ck})" aria-hidden="true"><span class="tc-frame">
      ${icon('c-' + ck, 'tc-glyph')}<span class="tc-eyebrow">${esc(r.category || 'Recipe')}</span><span class="tc-title">${esc(r.title.replace(/\s*\(.*\)$/, ''))}</span></span></span>`;
  }
  const artHtml = (r, m, size) => tcover(r, size) + coverImg(r, m);
  function todayPanelHtml() {
    const now = new Date(), key = RK.dateKey(now);
    const cards = [];
    const plan = store.planDay(key).map((it) => store.byId(it.recipeId)).filter(Boolean);
    const mini = (r, extra) => `<a class="td-dish" href="#/r/${encodeURIComponent(r.id)}"><span class="td-art">${artHtml(r, store.meta(r.id), 'mini')}</span><span class="td-name">${esc(r.title.replace(/\s*\(.*\)$/, ''))}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</a>`;
    if (plan.length) {
      const cookable = plan.filter((r) => r.steps.length);
      cards.push(`<div class="td-card td-menu"><p class="eyebrow">${icon('i-calendar')} Today’s menu</p>${plan.slice(0, 3).map((r) => mini(r)).join('')}
        <div class="td-foot">${cookable.length > 1 ? `<a class="btn small primary" href="#/cook/${cookable.map((r) => encodeURIComponent(r.id)).join(',')}">${icon('i-play')} Cook together</a><button class="btn small ghost" data-act="plan-schedule" data-day="${key}">${icon('i-clock')} Timing</button>` : cookable.length ? `<a class="btn small primary" href="#/r/${encodeURIComponent(cookable[0].id)}/cook">${icon('i-play')} Start cooking</a>` : ''}</div></div>`);
    } else {
      cards.push(`<div class="td-card td-menu empty-card"><p class="eyebrow">${icon('i-calendar')} Today’s menu</p><p class="td-big">Nothing planned yet.</p><div class="td-foot"><button class="btn small" data-act="plan-pick" data-day="${key}">${icon('i-plus')} Plan today</button><a class="linkish" href="#/plan">This week</a></div></div>`);
    }
    const jw = journal.wanted(), un = journal.unlogged();
    const short = (r) => r.title.replace(/\s*\(.*\)$/, '');
    if (jw.due.length) {
      cards.push(`<div class="td-card td-photos"><p class="eyebrow">${icon('i-camera')} Photos to add</p>${jw.due.slice(0, 3).map((x) => mini(x.r, 'cooked ' + relDays(x.c.at))).join('')}
        <div class="td-foot"><a class="btn small primary" href="#/journal">${icon('i-camera')} Add photos</a></div></div>`);
    } else if (un.length) {
      cards.push(`<div class="td-card td-photos"><p class="eyebrow">${icon('i-flame')} Did you cook it?</p>${un.slice(0, 3).map((x) => mini(x.r, x.day === key ? 'planned today' : 'planned ' + dayLabel(x.day, { weekday: 'long' }))).join('')}
        <div class="td-foot"><button class="btn small primary" data-act="log-cook" data-id="${esc(un[0].r.id)}" data-day="${un[0].day}">${icon('i-flame')} Log ${esc(short(un[0].r))}</button><a class="linkish" href="#/journal">Journal</a></div></div>`);
    } else if (jw.recent.length) {
      cards.push(`<div class="td-card td-photos"><p class="eyebrow">${icon('i-camera')} Your photo wanted</p>${jw.recent.slice(0, 3).map((x) => mini(x.r, 'cooked ' + relDays(x.at))).join('')}
        <div class="td-foot"><a class="linkish" href="#/journal">Open the journal</a></div></div>`);
    }
    const lc = LS.get('wrb.lastCook', null);
    if (lc && !lc.done && Date.now() - Date.parse(lc.at) < 18 * 3600000) {
      cards.push(`<div class="td-card td-resume"><p class="eyebrow">${icon('i-play')} Pick up where you left off</p><p class="td-big">${esc(lc.title)}</p><p class="muted small">${esc(lc.label)} · ${esc(relDays(lc.at))}</p>
        <div class="td-foot"><a class="btn small primary" href="${esc(lc.hash)}">${icon('i-play')} Continue cooking</a><button class="linkish" data-act="resume-dismiss">Dismiss</button></div></div>`);
    }
    const soon = leftovers.list().filter((x) => leftovers.daysLeft(x) <= 2).sort((a, b) => leftovers.daysLeft(a) - leftovers.daysLeft(b));
    if (soon.length) {
      cards.push(`<div class="td-card td-soon"><p class="eyebrow">${icon('i-clock')} Use soon</p><ul>${soon.slice(0, 3).map((x) => `<li class="${leftovers.daysLeft(x) <= 0 ? 'urgent-txt' : ''}">${esc(x.text)} <small>${leftovers.label(x)}</small></li>`).join('')}</ul>
        <div class="td-foot"><a class="btn small" href="#/pantry">${icon('i-sparkle')} Recipe ideas</a></div></div>`);
    }
    const recent = store.recipes.map((r) => ({ r, at: (store.meta(r.id).cooked || []).slice(-1)[0] })).filter((x) => x.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
    if (recent.length) cards.push(`<div class="td-card td-recent"><p class="eyebrow">${icon('i-flame')} Recently cooked</p>${recent.map((x) => mini(x.r, relDays(x.at))).join('')}</div>`);
    if (cards.length < 3) cards.push(`<a class="td-card td-link" href="#/pantry"><p class="eyebrow">${icon('i-basket')} What can I make?</p><p class="td-big">Cook from what’s in your kitchen.</p><span class="linkish">Start</span></a>`);
    if (cards.length < 3) cards.push(`<a class="td-card td-link" href="#/collections"><p class="eyebrow">${icon('i-grid')} Collections</p><p class="td-big">Menus for every occasion, with timelines.</p><span class="linkish">Browse</span></a>`);
    return `<section class="today" aria-label="Today"><div class="today-head"><h2>Today</h2><span>${esc(now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))}</span></div><div class="today-grid">${cards.join('')}</div></section>`;
  }
  function coverImg(r, m, size) {
    if (!m.cover && m.hideImage) return '';
    if (m.cover) return `<img data-photo="${esc(m.cover)}" data-size="${size || 'thumb'}" alt="" ${r.image ? `src="${esc(r.image)}" referrerpolicy="no-referrer"` : ''}>`;
    if (r.image) return `<img src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`;
    return '';
  }

  function cardHtml({ r, why }) {
    const m = store.meta(r.id);
    const ck = catKey(r.category);
    const nIng = r.ingredients.reduce((a, g) => a + g.items.length, 0);
    const nSteps = r.steps.reduce((a, g) => a + g.items.length, 0);
    const cooked = (m.cooked || []).length;
    return `<article class="card" style="--cat:var(--c-${ck})">
      <a class="card-link" href="#/r/${encodeURIComponent(r.id)}" aria-label="${esc(r.title)}"></a>
      <div class="card-art has-img">
        ${artHtml(r, m)}
        <span class="card-glyph">${icon('c-' + ck)}</span>
        ${journal.flagged().has(r.id) ? `<span class="card-flag" title="Your photo wanted">${icon('i-camera')}</span>` : ''}
      </div>
      <div class="card-body">
        <p class="eyebrow">${esc(r.category || 'Uncategorized')}</p>
        <h3>${esc(r.title)}</h3>
        ${why && why.length ? `<p class="why">${icon('i-search')} ${esc(RB.stripMd(why[0]))}</p>` : r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
        <p class="meta">
          ${r.time ? `<span>${icon('i-clock')}${esc(r.time.replace(/\s*\(.*\)$/, ''))}</span>` : ''}
          ${nIng ? `<span>${nIng} ingredients</span>` : ''}
          ${!nIng && nSteps ? `<span>${nSteps} steps</span>` : ''}
          ${cooked ? `<span class="cooked">${icon('i-flame')}${cooked}×</span>` : ''}
          ${m.rating ? `<span class="rated">${starsHtml(m.rating)}</span>` : ''}
          ${hasStory(m) ? `<span class="heirloom">${icon('i-quote')}Story</span>` : ''}
        </p>
        ${r.tags.length ? `<p class="card-tags">${r.tags.slice(0, 4).map((t) => `<span>#${esc(t)}</span>`).join('')}</p>` : ''}
      </div>
      <button class="fav ${m.fav ? 'on' : ''}" data-act="fav" data-id="${esc(r.id)}" aria-pressed="${!!m.fav}" aria-label="${m.fav ? 'Remove from' : 'Add to'} favorites">${icon('i-heart')}</button>
    </article>`;
  }

  // ======================================================================
  // View: Recipe
  // ======================================================================
  const scales = LS.get(K.scale, {});
  const checks = {}; // recipeId -> Set of "g:i"
  const doneSteps = {}; // recipeId -> Set of "g:i"
  const getScale = (id) => scales[id] || 1;
  const setScale = (id, f) => { f = Math.max(0.25, Math.min(20, Math.round(f * 100) / 100)); if (f === 1) delete scales[id]; else scales[id] = f; LS.set(K.scale, scales); };
  const checkSet = (id) => checks[id] || (checks[id] = new Set());
  const doneSet = (id) => doneSteps[id] || (doneSteps[id] = new Set());

  /** Ingredient line in the chosen unit system (original / US / metric), scaled. */
  const ingText = (it, f) => RK.displayIngredient(it, settings.units, f || 1);
  const stepText = (t) => RK.convertTemps(t, settings.units);
  const unitsSeg = () => `<div class="seg units" role="radiogroup" aria-label="Units">${[['original', 'As written'], ['us', 'US'], ['metric', 'Metric']].map(([v, l]) => `<button role="radio" aria-checked="${settings.units === v}" class="${settings.units === v ? 'on' : ''}" data-act="units" data-u="${v}">${l}</button>`).join('')}</div>`;

  function nutritionHtml(r) {
    const n = RK.nutrition(r);
    if (n.considered < 2 || n.coverage < 0.5 || n.total.kcal < 20) return '';
    const v = (x) => Math.round(x);
    const tot = n.per.protein * 4 + n.per.carbs * 4 + n.per.fat * 9 || 1;
    const bar = (x, k) => `<i style="width:${Math.round((x * k / tot) * 100)}%"></i>`;
    return `<details class="panel nutrition no-print">
      <summary><span class="nut-title">Nutrition <small>estimate</small></span><span class="nut-kcal"><b>${v(n.per.kcal)}</b> kcal / serving</span></summary>
      <div class="nut-bar" aria-hidden="true">${bar(n.per.protein, 4)}${bar(n.per.carbs, 4)}${bar(n.per.fat, 9)}</div>
      <div class="nut-grid"><div><b>${v(n.per.protein)} g</b><span>Protein</span></div><div><b>${v(n.per.carbs)} g</b><span>Carbs</span></div><div><b>${v(n.per.fat)} g</b><span>Fat</span></div><div><b>${v(n.total.kcal)}</b><span>kcal total</span></div></div>
      <p class="muted small">Rough estimate for ${n.servings} serving${n.servings === 1 ? '' : 's'}${r.yield ? '' : ' (assumed)'}, from ${n.counted} of ${n.considered} ingredients using typical values. Garnishes, “to taste” and frying oil aren’t counted.${n.missed.length ? ` Not counted: ${n.missed.slice(0, 5).map((x) => esc(x)).join('; ')}${n.missed.length > 5 ? '…' : ''}.` : ''}</p>
    </details>`;
  }

  function photosHtml(r, m) {
    const list = m.photos || [];
    return `<div class="my-photos">
      ${list.map((id) => `<figure class="${m.cover === id ? 'is-cover' : ''}"><button class="ph" data-act="photo-view" data-pid="${esc(id)}" aria-label="View photo"><img data-photo="${esc(id)}" alt=""></button>
        <figcaption><button class="linkish" data-act="photo-cover" data-pid="${esc(id)}">${m.cover === id ? 'Cover ✓' : 'Make cover'}</button><button class="icon-btn" data-act="photo-del" data-pid="${esc(id)}" aria-label="Delete photo">${icon('i-trash')}</button></figcaption></figure>`).join('')}
      <label class="ph-add">${icon('i-camera')}<span>Add photo</span><input type="file" accept="image/*" multiple data-act="add-photo" data-id="${esc(r.id)}" hidden></label>
    </div>
    ${list.length ? '<p class="muted small">Your photos are stored on this device.</p>' : ''}`;
  }

  function qtyHtml(text) {
    const h = inlineMd(text);
    return h.replace(/^((?:about |juice of |zest of )?[\d½⅓⅔¼¾⅛⅜⅝⅞][\d\s./½⅓⅔¼¾⅛⅜⅝⅞]*(?:\s*(?:to|-|–)\s*[\d./½⅓⅔¼¾⅛⅜⅝⅞]+)?\s*(?:\(\d+[^)]*\)\s*)?(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g|kg|ml|l|inch(?:es)?|cans?|cloves?|sticks?|pieces?|heads?|bunch|slices?)?\b)/i, '<b class="qty">$1</b>');
  }

  function stepHtml(text, label) {
    let h = inlineMd(text);
    h = h.replace(RB.timerRx(), (m) => {
      const t = RB.findTimers(m)[0];
      if (!t) return m;
      return `<button type="button" class="tchip" data-act="timer" data-secs="${t.seconds}" data-label="${esc(label)}" title="Start a ${esc(RB.fmtDurationWords(t.seconds))} timer">${icon('i-timer')}${m}</button>`;
    });
    return h;
  }
  const stepLabel = (r, text, n) => {
    const b = String(text).match(/^\*\*([^*]+?):?\*\*/);
    return (b ? b[1] : 'Step ' + n) + ' · ' + r.title.replace(/\s*\(.*\)$/, '');
  };

  let rTab = { id: '', tab: 'recipe' };
  /** Library list beside the recipe on wide screens (tablets in landscape, desktops). */
  function sideListHtml(id) {
    const list = filteredRecipes().map((x) => x.r);
    const label = ui.q.trim() ? `“${ui.q.trim()}”` : ui.cat || (activeFilterCount() ? 'Filtered recipes' : 'All recipes');
    return `<aside class="side-list no-print" aria-label="Library"><div class="sl-head"><a href="#/" class="back">${icon('i-back')} Library</a><small>${esc(label)} · ${list.length}</small></div>
      <nav>${list.map((r) => `<a class="sl-item ${r.id === id ? 'on' : ''}" href="#/r/${encodeURIComponent(r.id)}" ${r.id === id ? 'aria-current="page"' : ''}><span class="sl-art">${artHtml(r, store.meta(r.id), 'mini')}</span><span>${esc(r.title.replace(/\s*\(.*\)$/, ''))}</span></a>`).join('')}</nav></aside>`;
  }
  /** Light up the steps that use an ingredient, or the ingredients a step uses. */
  function linkHighlight(root, ingKeys, stepEls) {
    $$('.ing-list li.linked, .steps li.linked', root).forEach((x) => x.classList.remove('linked'));
    if (!ingKeys) return;
    ingKeys.forEach((k) => { const li = $(`.ing-col .ing-list li[data-k="${k}"]`, root); if (li) li.classList.add('linked'); });
    (stepEls || []).forEach((x) => x.classList.add('linked'));
  }
  document.addEventListener('mouseover', (e) => {
    if (route.name !== 'recipe' || matchMedia('(hover: none)').matches) return;
    const ing = e.target.closest('.ing-col .ing-list li[data-k]');
    const st = e.target.closest('.steps li[data-ing]');
    if (ing) { const k = ing.dataset.k; linkHighlight(document, [k], $$('.steps li[data-ing]').filter((x) => x.dataset.ing.split(' ').includes(k))); }
    else if (st) linkHighlight(document, st.dataset.ing.split(' ').filter(Boolean), [st]);
    else if (!e.target.closest('.ing-col, .steps')) linkHighlight(document, null);
  });

  // ======================================================================
  // Countertop view: big type, ingredients beside steps, screen stays on
  // ======================================================================
  const counter = { id: '', i: 0, wake: null };
  async function counterWake(on) {
    try {
      if (on && !counter.wake && 'wakeLock' in navigator) counter.wake = await navigator.wakeLock.request('screen');
      if (!on && counter.wake) { counter.wake.release(); counter.wake = null; }
    } catch (e) { /* not allowed */ }
  }
  function viewCounter(main, id) {
    const r = store.byId(id);
    if (!r) { go('#/'); return; }
    if (counter.id !== id) { counter.id = id; counter.i = 0; }
    const f = getScale(r.id), cs = checkSet(r.id);
    const steps = [];
    r.steps.forEach((g) => g.items.forEach((t) => steps.push({ t, group: g.name })));
    counter.i = Math.max(0, Math.min(steps.length - 1, counter.i));
    const cur = steps[counter.i];
    const hl = new Set(cur ? RB.ingredientsForStep(cur.t, r.ingredients).map((u) => u.g + ':' + u.i) : []);
    let lastGroup = null;
    main.innerHTML = `<div class="counter" style="--cat:var(--c-${catKey(r.category)}); --ct-size:${settings.counterSize || 1}">
      <header class="ct-top">
        <a class="icon-btn" href="#/r/${encodeURIComponent(r.id)}" aria-label="Leave countertop view">${icon('i-x')}</a>
        <div class="ct-title"><b>${esc(r.title)}</b><small>Countertop view · screen stays on</small></div>
        <div class="ct-tools">${unitsSeg()}<button class="icon-btn txt" data-act="ct-size" data-d="-1" aria-label="Smaller text">A−</button><button class="icon-btn txt" data-act="ct-size" data-d="1" aria-label="Bigger text">A+</button>
          <a class="btn small" href="#/r/${encodeURIComponent(r.id)}/cook">${icon('i-play')} Cooking mode</a></div>
      </header>
      <div class="ct-body">
        <aside class="ct-ing"><h2>Ingredients</h2>
          ${r.ingredients.map((g, gi) => `${g.name ? `<h3 class="group">${esc(g.name)}</h3>` : ''}<ul class="ing-list">${g.items.map((it, ii) => `<li class="${hl.has(gi + ':' + ii) ? 'hl' : ''}"><label class="check ${cs.has(gi + ':' + ii) ? 'on' : ''}"><input type="checkbox" data-act="ing-check" data-k="${gi}:${ii}" ${cs.has(gi + ':' + ii) ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span>${qtyHtml(ingText(it, f))}</span></label></li>`).join('')}</ul>`).join('')}
        </aside>
        <ol class="ct-steps">${steps.map((st, k) => { const head = st.group && st.group !== lastGroup ? `<li class="ct-group" aria-hidden="true">${esc(st.group)}</li>` : ''; lastGroup = st.group; return `${head}<li class="ct-step ${k < counter.i ? 'done' : ''} ${k === counter.i ? 'now' : ''}" data-act="ct-step" data-k="${k}" ${k === counter.i ? 'aria-current="step"' : ''}><span class="num">${k + 1}</span><div>${stepHtml(stepText(st.t), stepLabel(r, st.t, k + 1))}</div></li>`; }).join('')}</ol>
      </div>
      <footer class="ct-nav"><button class="btn big ghost" data-act="ct-move" data-d="-1" ${counter.i === 0 ? 'disabled' : ''}>${icon('i-left')} Back</button><span>Step ${counter.i + 1} of ${steps.length}</span><button class="btn big primary" data-act="ct-move" data-d="1">${counter.i === steps.length - 1 ? 'Done' : 'Next'} ${icon('i-right')}</button></footer>
    </div>`;
    counterWake(true);
    const now = $('.ct-step.now', main);
    if (now) now.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function counterMove(d) {
    const r = store.byId(counter.id); if (!r) return;
    const n = r.steps.reduce((a, g) => a + g.items.length, 0);
    if (d > 0 && counter.i === n - 1) { toast('That’s the last step. Enjoy!', { label: 'Log this cook', run: () => openLogCook(r) }); return; }
    counter.i = Math.max(0, Math.min(n - 1, counter.i + d));
    viewCounter($('#main'), r.id);
  }
  const actBtn = (act, ic, label, on, attrs) => `<button class="act ${on ? 'on' : ''}" data-act="${act}" ${attrs || ''}><span class="act-ic">${icon(ic)}</span><span class="act-lb">${esc(label)}</span></button>`;
  function tasteHistoryHtml(m) {
    const list = (m.taste || []).slice().reverse();
    if (!list.length) return '';
    return `<section class="panel taste-history"><h2>Taste notes</h2><ul>${list.slice(0, 8).map((t) => { const parts = tasteSummary(t); return `<li><small>${esc(fmtDate(t.at, { month: 'short', day: 'numeric', year: 'numeric' }))}</small><span>${parts.length ? parts.map(esc).join(' · ') : ''}${t.note ? `${parts.length ? ' — ' : ''}<em>“${esc(t.note)}”</em>` : ''}</span></li>`; }).join('')}</ul></section>`;
  }
  function viewRecipe(main, id) {
    const r = store.byId(id);
    if (!r) {
      main.innerHTML = `<section class="wrap narrow empty"><p class="empty-title">Recipe not found</p><p>It may have been deleted or renamed.</p><a class="btn primary" href="#/">Back to recipes</a></section>`;
      return;
    }
    const m = store.meta(r.id);
    const f = getScale(r.id);
    const ck = catKey(r.category);
    const cs = checkSet(r.id);
    const ds = doneSet(r.id);
    const nSteps = r.steps.reduce((a, g) => a + g.items.length, 0);
    let stepNo = 0;
    const cooked = m.cooked || [];
    const want = route.name === 'recipe' && route.params.id === r.id ? route.params.tab : '';
    if (want) { route.params.tab = ''; history.replaceState(null, '', '#/r/' + encodeURIComponent(r.id)); }
    const tab = want || (rTab.id === r.id ? rTab.tab : 'recipe');
    LS.set('wrb.recent', [r.id].concat(LS.get('wrb.recent', []).filter((x) => x !== r.id)).slice(0, 8));
    rTab = { id: r.id, tab };
    const yoursCount = (m.notes ? 1 : 0) + (m.photos || []).length + (hasStory(m) ? 1 : 0) + (m.runs || []).length + (m.taste || []).length + (m.cooks || []).length;
    const lastTweak = (m.cooks || []).filter((c) => c.tweaks).sort((a, b) => b.at.localeCompare(a.at))[0];
    const photoFlag = journal.flagged().has(r.id);
    main.innerHTML = `<div class="r-split">${sideListHtml(r.id)}
      <article class="recipe wrap" style="--cat:var(--c-${ck})">
        <nav class="crumbs no-print"><a href="#/" class="back">${icon('i-back')} All recipes</a>
          <a href="#/?cat=${encodeURIComponent(r.category || '')}" class="crumb-cat">${icon('c-' + ck)}${esc(r.category || 'Uncategorized')}</a></nav>
        <header class="r-head with-img">
          <div class="r-img">${tcover(r, 'hero')}${coverImg(r, m, 'full')}</div>
          <div class="r-titles">
            <h1>${esc(r.title)}</h1>
            ${r.description ? `<p class="lede">${inlineMd(r.description)}</p>` : ''}
            <dl class="facts">
              ${r.time ? `<div><dt>${icon('i-clock')}Time</dt><dd>${esc(r.time)}</dd></div>` : ''}
              ${r.yield ? `<div><dt>${icon('i-utensils')}Yield</dt><dd>${esc(r.yield)}</dd></div>` : ''}
              ${nSteps ? `<div><dt>${icon('i-list')}Steps</dt><dd>${nSteps}</dd></div>` : ''}
              <div><dt>${icon('i-flame')}Cooked</dt><dd>${cooked.length ? `${cooked.length}× · last ${relDays(cooked[cooked.length - 1])}` : 'Not yet'}</dd></div>
              <div><dt>${icon('i-star')}Your rating</dt><dd class="rate" role="radiogroup" aria-label="Your rating">${[1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-checked="${m.rating === n}" class="${m.rating >= n ? 'on' : ''}" data-act="rate" data-v="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</dd></div>
            </dl>
            ${r.tags.length ? `<p class="tags">${r.tags.map((t) => `<a class="tag" href="#/?tag=${encodeURIComponent(t)}">#${esc(t)}</a>`).join('')}</p>` : ''}
            ${journal.toApprove().some((x) => x.id === r.id) ? `<button class="photo-flag no-print" data-act="r-tab" data-tab="yours">${icon('i-image')} Photo needs your OK</button>` : photoFlag ? `<button class="photo-flag no-print" data-act="r-tab" data-tab="yours">${icon('i-camera')} Your photo wanted</button>` : ''}
          </div>
          <div class="r-actions no-print">
            ${nSteps ? `<button class="btn primary big cook-cta" data-act="cook">${icon('i-play')} Start cooking</button>` : ''}
            <div class="act-row">
              ${actBtn('fav', 'i-heart', m.fav ? 'Saved' : 'Favorite', m.fav, `data-id="${esc(r.id)}" aria-pressed="${!!m.fav}"`)}
              ${actBtn('grocery-add', 'i-bag', groceries.has(r.id) ? 'On list' : 'Groceries', groceries.has(r.id))}
              ${actBtn('plan-recipe', 'i-calendar', 'Plan')}
              ${nSteps ? `<a class="act" href="#/r/${encodeURIComponent(r.id)}/counter" title="Countertop view: big type, screen stays on"><span class="act-ic">${icon('i-tablet')}</span><span class="act-lb">Counter</span></a>` : ''}
              ${actBtn('ask-claude', 'i-sparkle', 'Ask Claude')}
              ${actBtn('share', 'i-share', 'Share')}
              <a class="act" href="#/edit/${encodeURIComponent(r.id)}"><span class="act-ic">${icon('i-pencil')}</span><span class="act-lb">Edit</span></a>
            <details class="menu">
              <summary class="act" aria-label="More actions"><span class="act-ic">${icon('i-more')}</span><span class="act-lb">More</span></summary>
              <div class="menu-pop">
                <button data-act="col-add">${icon('i-grid')} Add to collection…</button>
                <button data-act="cook-with">${icon('i-play')} Cook with another dish…</button>
                <button data-act="versions">${icon('i-history')} Version history${versions.list(r.id).length ? ` <small class="muted">${versions.list(r.id).length}</small>` : ''}</button>
                <button data-act="mark-cooked">${icon('i-flame')} Mark as cooked today</button>
                <button data-act="copy-md">${icon('i-copy')} Copy as text</button>
                <button data-act="duplicate">${icon('i-copyadd')} Duplicate</button>
                <button data-act="print">${icon('i-print')} Print</button>
                <button data-act="delete" class="danger">${icon('i-trash')} Delete</button>
              </div>
            </details>
            </div>
          </div>
        </header>

        <nav class="r-tabs no-print" role="tablist" aria-label="Recipe sections">
          ${[['recipe', 'Recipe', ''], ['better', 'Make it better', ''], ['yours', 'Yours', yoursCount ? String(yoursCount) : '']].map(([k, l, n]) => `<button role="tab" id="tab-${k}" aria-controls="pane-${k}" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="r-tab" data-tab="${k}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}
        </nav>
        <div class="r-pane" id="pane-recipe" role="tabpanel" aria-labelledby="tab-recipe" ${tab === 'recipe' ? '' : 'hidden'}>
        ${lastTweak ? `<aside class="tweak-note no-print">${icon('i-history')}<div><b>From your last cook</b> <small>${esc(fmtDate(lastTweak.at, { month: 'short', day: 'numeric' }))}</small><p>${esc(lastTweak.tweaks)}</p></div><button class="linkish" data-act="r-tab" data-tab="yours">Journal</button></aside>` : ''}

        <div class="r-body ${r.ingredients.length ? '' : 'no-ing'}">
          ${r.ingredients.length ? `<aside class="ing-col">
            <div class="panel">
              <div class="panel-head">
                <h2>Ingredients</h2>
                <div class="scaler no-print" role="group" aria-label="Scale recipe">
                  <button class="icon-btn" data-act="scale" data-d="-" aria-label="Smaller batch">${icon('i-minus')}</button>
                  <button class="scale-val" data-act="scale-reset" title="Reset to 1×">${esc(RB.formatQty(f, 'frac'))}×</button>
                  <button class="icon-btn" data-act="scale" data-d="+" aria-label="Bigger batch">${icon('i-plus')}</button>
                </div>
              </div>
              <div class="ing-tools no-print">${unitsSeg()}</div>
              ${f !== 1 ? `<p class="scaled-note">Scaled ${esc(RB.formatQty(f, 'frac'))}× — quantities at the start of each line are adjusted.</p>` : ''}
              ${r.ingredients.map((g, gi) => `
                ${g.name || g.note ? `<h3 class="group">${esc(g.name || '')}${g.note ? ` <small>${esc(g.note)}</small>` : ''}</h3>` : ''}
                <ul class="ing-list">
                  ${g.items.map((it, ii) => `<li data-k="${gi}:${ii}"><label class="check ${cs.has(gi + ':' + ii) ? 'on' : ''}"><input type="checkbox" data-act="ing-check" data-k="${gi}:${ii}" ${cs.has(gi + ':' + ii) ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span>${qtyHtml(ingText(it, f))}</span></label></li>`).join('')}
                </ul>`).join('')}
              ${cs.size ? `<button class="linkish no-print" data-act="ing-reset">Uncheck all</button>` : ''}
            </div>
            ${nutritionHtml(r)}
          </aside>` : ''}
          <div class="method-col">
            ${lastTimeHtml(r, m)}
            ${r.steps.length ? `<section class="panel">
              <div class="panel-head"><h2>Method</h2>${nSteps ? `<button class="btn small ghost no-print" data-act="cook">${icon('i-play')} Cooking mode</button>` : ''}</div>
              ${r.steps.map((g, gi) => `
                ${g.name ? `<h3 class="group">${esc(g.name)}</h3>` : ''}
                <ol class="steps">
                  ${g.items.map((s, si) => { stepNo++; const k = gi + ':' + si; const uses = RB.ingredientsForStep(s, r.ingredients); return `<li class="${ds.has(k) ? 'done' : ''}" data-act="step-done" data-k="${k}" data-ing="${uses.map((u) => u.g + ':' + u.i).join(' ')}"><span class="num">${stepNo}</span><div>${stepHtml(stepText(s), stepLabel(r, s, stepNo))}${uses.length ? `<p class="step-uses">${uses.slice(0, 6).map((u) => esc(RB.stripMd(ingText(u.item, f)).split(/,|\(/)[0].trim())).join('<i>·</i>')}${uses.length > 6 ? '<i>·</i>…' : ''}</p>` : ''}</div></li>`; }).join('')}
                </ol>`).join('')}
            </section>` : ''}
            ${r.notes.length ? `<section class="panel notes"><h2>Notes</h2><ul>${r.notes.map((n) => `<li>${inlineMd(n)}</li>`).join('')}</ul></section>` : ''}
            ${r.extras.map((e) => `<section class="panel extra"><h2>${esc(e.title)}</h2>${blockMd(e.body)}</section>`).join('')}
            ${r.sources.length ? `<section class="sources"><h2>Sources</h2><ul>${r.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${icon('i-link')}${esc(s.label || (/claude\.ai\/chat/.test(s.url) ? 'Original chat' : RB.hostLabel(s.url)))}</a></li>`).join('')}</ul></section>` : ''}
            <p class="muted small stamp">Added ${esc(fmtDate(r.createdAt))}${r.updatedAt && fmtDate(r.updatedAt) !== fmtDate(r.createdAt) ? ' · edited ' + esc(fmtDate(r.updatedAt)) : ''}</p>
            <button class="pane-next no-print" data-act="r-tab" data-tab="better">Make it better: chef’s notes, plating and drinks ${icon('i-right')}</button>
          </div>
        </div>
        </div>
        <div class="r-pane pane-narrow" id="pane-better" role="tabpanel" aria-labelledby="tab-better" ${tab === 'better' ? '' : 'hidden'}>
          ${chefNotesHtml(r) || `<section class="panel chef-notes"><div class="panel-head"><h2>Chef’s notes</h2><a class="linkish" href="#/tips">All techniques</a></div><p class="muted small">No techniques matched this recipe yet. Browse the Chef’s Notebook, or add your own.</p></section>`}
          ${platingHtml(r, m)}
          ${pairingHtml(r)}
        </div>
        <div class="r-pane pane-narrow" id="pane-yours" role="tabpanel" aria-labelledby="tab-yours" ${tab === 'yours' ? '' : 'hidden'}>
            ${journalPanelHtml(r)}
            <section class="panel mine no-print">
              <div class="panel-head"><h2>Gallery &amp; notes</h2><button class="btn small ghost" data-act="ask-claude">${icon('i-sparkle')} Ask Claude</button></div>
              <textarea id="my-notes" rows="3" placeholder="Standing notes for this recipe: substitutions, where to buy things, what to try next…">${esc(m.notes || '')}</textarea>
              <div class="row between">
                <span class="muted small" id="notes-status">${m.notes ? 'Saved' : 'Saves automatically'}</span>
              </div>
              ${photosHtml(r, m)}
            </section>
            ${tasteHistoryHtml(m)}
            ${practiceLogHtml(r, m)}
            ${storyHtml(r, m)}
        </div>
        ${nSteps ? `<div class="cook-bar no-print"><button class="btn primary big" data-act="cook">${icon('i-play')} Start cooking</button>
          <button class="icon-btn ${groceries.has(r.id) ? 'on' : ''}" data-act="grocery-add" aria-label="Add to groceries">${icon('i-bag')}</button>
          <button class="icon-btn" data-act="ask-claude" aria-label="Ask Claude">${icon('i-sparkle')}</button></div>` : ''}
      </article></div>`;
    const notes = $('#my-notes');
    const saveNotes = debounce(() => { store.setMeta(r.id, { notes: notes.value }); $('#notes-status').textContent = 'Saved'; }, 500);
    notes.addEventListener('input', () => { $('#notes-status').textContent = 'Saving…'; saveNotes(); });
    hydratePhotos(main);
    hydrateAudio(main);
    initPlateDrag(main);
  }

  // ======================================================================
  // Cooking mode
  // ======================================================================
  const cook = {
    state: null, wake: null, listen: null, multi: null, returnTo: '',
    session(r) {
      const flat = [{ kind: 'prep' }];
      let n = 0;
      r.steps.forEach((g, gi) => g.items.forEach((text, si) => { n++; flat.push({ kind: 'step', text, group: g.name, gi, si, n }); }));
      if (!r.ingredients.length) flat.shift();
      flat.push({ kind: 'done' });
      return { r, flat, i: 0, total: n, sheet: false, practice: null, taste: {} };
    },
    open(id, step) {
      const r = store.byId(id);
      if (!r) return;
      this.multi = null; this.returnTo = '';
      this.state = this.session(r);
      if (step != null && !isNaN(+step)) this.state.i = Math.max(0, Math.min(this.state.flat.length - 1, +step));
      this.start();
    },
    /** Cook several recipes at once. The longest one goes first so it can get going. */
    openMulti(ids, returnTo) {
      const rs = ids.map((id) => store.byId(id)).filter(Boolean)
        .sort((a, b) => (parseMinutes(b.time) || 0) - (parseMinutes(a.time) || 0));
      if (!rs.length) return;
      this.multi = { sessions: rs.map((r) => this.session(r)), k: 0 };
      this.returnTo = returnTo && !/#\/cook\//.test(returnTo) ? returnTo : '#/plan';
      this.state = this.multi.sessions[0];
      this.start();
    },
    switchDish(k) {
      if (!this.multi || !this.multi.sessions[k]) return;
      this.state.sheet = false;
      this.multi.k = k; this.state = this.multi.sessions[k];
      this.render();
      if (settings.speak) this.readCurrent();
    },
    dishLabel(x) {
      const st = x.flat[x.i];
      return st.kind === 'prep' ? 'Not started' : st.kind === 'done' ? 'Done ✓' : `Step ${st.n} of ${x.total}`;
    },
    start() {
      document.body.classList.add('cooking');
      this.render();
      this.requestWake();
      document.addEventListener('keydown', this.onKey);
      document.addEventListener('visibilitychange', this.onVis);
    },
    close(silent) {
      if (!this.state) return;
      const back = this.multi ? (this.returnTo || '#/plan') : '#/r/' + encodeURIComponent(this.state.r.id);
      this.state = null; this.multi = null;
      clearInterval(this.clock); this.clock = null;
      document.body.classList.remove('cooking');
      $('#cook-root').innerHTML = '';
      speech.stop();
      if (this.listen) { this.listen.stop(); this.listen = null; }
      this.releaseWake();
      document.removeEventListener('keydown', this.onKey);
      document.removeEventListener('visibilitychange', this.onVis);
      if (!silent) go(back);
    },
    onKey: (e) => {
      if (!cook.state || e.target.matches('input, textarea, select') || !$('#sheet-root').hidden) return;
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); cook.move(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); cook.move(-1); }
      else if (e.key === 'Escape') { if (cook.state.sheet) cook.toggleSheet(false); else cook.close(); }
      else if (e.key === 'i') cook.toggleSheet();
    },
    onVis: () => { if (document.visibilityState === 'visible' && cook.state) cook.requestWake(); },
    async requestWake() {
      try { if ('wakeLock' in navigator) { this.wake = await navigator.wakeLock.request('screen'); const b = $('.wake-note'); if (b) b.hidden = false; } } catch (e) { /* not allowed */ }
    },
    releaseWake() { try { if (this.wake) this.wake.release(); } catch (e) { /* */ } this.wake = null; },
    move(d) {
      const s = this.state; if (!s) return;
      const ni = Math.max(0, Math.min(s.flat.length - 1, s.i + d));
      if (ni === s.i) return;
      s.i = ni; this.renderStage(d);
      if (!this.multi) history.replaceState(null, '', '#/r/' + encodeURIComponent(s.r.id) + '/cook?step=' + s.i);
      if (settings.speak) this.readCurrent();
    },
    goto(i) { this.state.i = i; this.renderStage(0); if (settings.speak) this.readCurrent(); },
    readCurrent() {
      const s = this.state; const st = s.flat[s.i];
      if (st.kind === 'step') speech.say('Step ' + st.n + '. ' + st.text);
      else if (st.kind === 'prep') speech.say((this.multi ? s.r.title + '. ' : '') + 'Gather your ingredients. ' + s.r.ingredients.flatMap((g) => g.items).slice(0, 25).map((x) => ingText(x, getScale(s.r.id))).join('. '));
      else speech.say('All done. Enjoy!');
    },
    toggleSheet(force) {
      const s = this.state; if (!s) return;
      s.sheet = force != null ? force : !s.sheet;
      const sh = $('.cook-sheet'); if (sh) { sh.classList.toggle('open', s.sheet); sh.setAttribute('aria-hidden', !s.sheet); }
    },
    toggleVoice() {
      if (this.listen) { this.listen.stop(); this.listen = null; this.syncButtons(); return; }
      this.listen = voice.start({
        keepAlive: true, interim: false,
        onState: (on) => { if (!on && this.listen && !this.listen.on) this.listen = null; this.syncButtons(); },
        onFinal: (txt) => this.command(txt),
      });
      if (this.listen) toast('Listening. Say “next”, “back”, “repeat”, “ingredients”, “start timer”…');
      this.syncButtons();
    },
    command(txt) {
      if (speech.speaking) return;
      if (this.asking) return;
      const t = norm(txt);
      const ask = t.match(/^(?:hey |ok |okay )?(?:chef|question)\b[,:]?\s*(.*)$/);
      if (ask) {
        const el = $('.voice-heard'); if (el) { el.textContent = '“' + txt + '”'; el.classList.add('show'); }
        this.openAsk(); if (ask[1]) this.askChef(txt.replace(/^\W*(?:hey |ok |okay )?(?:chef|question)\b[,:]?\s*/i, ''), true); else speech.say('Yes chef? Ask away.');
        return;
      }
      const flash = (w) => { const el = $('.voice-heard'); if (el) { el.textContent = '“' + txt + '”'; el.classList.add('show'); clearTimeout(this._h); this._h = setTimeout(() => el.classList.remove('show'), 1800); } return w; };
      let m;
      if ((m = t.match(/\b(?:go to |jump to )?step (\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\b/))) {
        const w = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15 };
        const n = isNaN(+m[1]) ? w[m[1]] : +m[1];
        const idx = this.state.flat.findIndex((x) => x.n === n);
        if (idx >= 0) { flash(); this.goto(idx); }
        return;
      }
      if (/\b(stop|silence|quiet|dismiss|shut up|okay|ok)\b/.test(t) && timers.list.some((x) => x.done)) { flash(); timers.dismissDone(); return; }
      if (/\b(next|forward|continue|done|go on|skip)\b/.test(t)) { flash(); this.move(1); return; }
      if (/\b(back|previous|go back|last step)\b/.test(t)) { flash(); this.move(-1); return; }
      if (/\b(repeat|read|again|say that|what)\b/.test(t)) { flash(); this.readCurrent(); return; }
      if (/\b(ingredient|ingredients|what do i need)\b/.test(t)) {
        flash(); const st = this.state.flat[this.state.i];
        const list = st.kind === 'step' ? RB.ingredientsForStep(st.text, this.state.r.ingredients).map((x) => ingText(x.item, getScale(this.state.r.id))) : [];
        if (list.length) speech.say('For this step: ' + list.join('. ')); else this.toggleSheet(true);
        return;
      }
      if (/\b(timer|time it|start)\b/.test(t)) { flash(); const b = $('.cook-stage [data-act="timer"]'); if (b) b.click(); else speech.say('No timer in this step.'); return; }
      if (/\b(exit|close|finish cooking|stop cooking)\b/.test(t)) { flash(); this.close(); }
    },
    syncButtons() {
      const v = $('[data-act="cook-voice"]'); if (v) { v.classList.toggle('on', !!this.listen); v.setAttribute('aria-pressed', !!this.listen); }
      const s = $('[data-act="cook-speak"]'); if (s) { s.classList.toggle('on', !!settings.speak); s.setAttribute('aria-pressed', !!settings.speak); }
      const hint = $('.voice-hint'); if (hint) hint.hidden = !this.listen;
    },
    render() {
      const s = this.state; const r = s.r;
      $('#cook-root').innerHTML = `
        <div class="cook" role="dialog" aria-modal="true" aria-label="Cooking mode: ${esc(r.title)}" style="--cat:var(--c-${catKey(r.category)}); --cook-size:${settings.cookSize}">
          <header class="cook-top">
            <button class="icon-btn" data-act="cook-close" aria-label="Exit cooking mode">${icon('i-x')}</button>
            <div class="cook-title"><b>${esc(r.title)}</b><small class="cook-count"></small><small class="practice-clock" ${s.practice ? '' : 'hidden'}></small></div>
            <div class="cook-tools">
              <button class="icon-btn txt" data-act="cook-size" data-d="-1" aria-label="Smaller text">A−</button>
              <button class="icon-btn txt" data-act="cook-size" data-d="1" aria-label="Bigger text">A+</button>
              ${'speechSynthesis' in window ? `<button class="icon-btn" data-act="cook-speak" aria-label="Read steps aloud" aria-pressed="${!!settings.speak}">${icon('i-volume')}</button>` : ''}
              ${voice.supported ? `<button class="icon-btn" data-act="cook-voice" aria-label="Hands-free voice control" aria-pressed="false">${icon('i-mic')}</button>` : ''}
              <button class="icon-btn ${s.practice ? 'on' : ''}" data-act="cook-practice" aria-pressed="${!!s.practice}" aria-label="Practice run: time every step" title="Practice run: time every step">${icon('i-stopwatch')}</button>
              <button class="icon-btn" data-act="cook-ask" aria-label="Ask the chef" title="Ask the chef">${icon('i-sparkle')}</button>
              ${r.ingredients.length ? `<button class="btn small" data-act="cook-sheet">${icon('i-list')}<span class="hide-sm"> Ingredients</span></button>` : ''}
            </div>
          </header>
          <div class="cook-progress"><i></i></div>
          ${this.multi ? `<nav class="dish-tabs" aria-label="Dishes">${this.multi.sessions.map((x, k) => `<button class="dish-tab ${k === this.multi.k ? 'on' : ''}" data-act="cook-dish" data-k="${k}" style="--cat:var(--c-${catKey(x.r.category)})"><b>${esc(x.r.title.replace(/\s*\(.*\)$/, ''))}</b><small>${esc(this.dishLabel(x))}</small></button>`).join('')}</nav>` : ''}
          <p class="voice-hint" hidden>${icon('i-mic')} Listening — say <b>next</b>, <b>back</b>, <b>repeat</b>, <b>ingredients</b>, <b>start timer</b>, <b>step 3</b>, <b>stop</b>, or <b>“chef, …”</b> to ask a question <span class="voice-heard"></span></p>
          <main class="cook-stage" aria-live="polite"></main>
          <footer class="cook-nav">
            <button class="btn big ghost" data-act="cook-prev">${icon('i-left')} Back</button>
            <div class="dots" aria-hidden="true"></div>
            <button class="btn big primary" data-act="cook-next">Next ${icon('i-right')}</button>
          </footer>
          <div class="cook-ask" hidden>
            <div class="ca-head"><b>${icon('i-sparkle')} Ask the chef</b><button class="icon-btn" data-act="cook-ask-close" aria-label="Close">${icon('i-x')}</button></div>
            <form class="ca-form" data-form="cook-ask"><input placeholder="My sauce broke… can I use thighs?" aria-label="Your question" autocomplete="off">
              ${voice.supported ? `<button type="button" class="icon-btn" data-act="cook-ask-mic" aria-label="Ask out loud">${icon('i-mic')}</button>` : ''}
              <button class="btn small primary" type="submit">Ask</button></form>
            <div class="ca-answer" aria-live="polite"></div>
          </div>
          <aside class="cook-sheet" aria-hidden="true" aria-label="Ingredients">
            <div class="sheet-head"><h2>Ingredients</h2><button class="icon-btn" data-act="cook-sheet" aria-label="Close ingredients">${icon('i-x')}</button></div>
            <div class="sheet-units">${unitsSeg()}</div>
            <div class="sheet-body"></div>
          </aside>
        </div>`;
      this.syncButtons();
      this.renderSheet();
      this.renderStage(0);
      clearInterval(this.clock);
      this.clock = setInterval(() => this.tickPractice(), 1000);
      // swipe
      const stage = $('.cook-stage');
      let x0 = null, y0 = null;
      stage.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      stage.addEventListener('touchend', (e) => {
        if (x0 == null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) this.move(dx < 0 ? 1 : -1);
        x0 = null;
      }, { passive: true });
    },
    ingListHtml(highlight) {
      const r = this.state.r, f = getScale(r.id), cs = checkSet(r.id);
      return r.ingredients.map((g, gi) => `
        ${g.name ? `<h3 class="group">${esc(g.name)}</h3>` : ''}
        <ul class="ing-list big">${g.items.map((it, ii) => `<li class="${highlight && highlight.has(gi + ':' + ii) ? 'hl' : ''}"><label class="check ${cs.has(gi + ':' + ii) ? 'on' : ''}"><input type="checkbox" data-act="ing-check" data-k="${gi}:${ii}" ${cs.has(gi + ':' + ii) ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span>${qtyHtml(ingText(it, f))}</span></label></li>`).join('')}</ul>`).join('');
    },
    renderSheet() { const b = $('.cook-sheet .sheet-body'); if (b) b.innerHTML = this.ingListHtml(); },
    togglePractice() {
      const s = this.state; if (!s) return;
      if (s.practice && s.practice.start && !s.practice.end) { toast('Practice run stopped'); s.practice = null; }
      else if (s.practice) s.practice = null;
      else {
        s.practice = { start: null, enter: {}, end: null, saved: false };
        if (s.flat[s.i].kind !== 'prep') { s.practice.start = Date.now(); s.practice.enter[s.i] = Date.now(); }
        toast(s.flat[s.i].kind === 'prep' ? 'Practice run: the clock starts on the first step' : 'Practice run started');
      }
      const b = $('[data-act="cook-practice"]'); if (b) { b.classList.toggle('on', !!s.practice); b.setAttribute('aria-pressed', !!s.practice); }
      this.tickPractice();
      if (s.flat[s.i].kind === 'prep') this.renderStage(0);
    },
    tickPractice() {
      const s = this.state; const el = $('.practice-clock'); if (!s || !el) return;
      const p = s.practice;
      el.hidden = !p;
      if (!p) return;
      el.textContent = p.start ? '⏱ ' + RB.fmtDuration(((p.end || Date.now()) - p.start) / 1000) : '⏱ ready';
    },
    practiceSteps(s) {
      const p = s.practice, end = p.end || Date.now();
      const idx = Object.keys(p.enter).map(Number).sort((a, b) => a - b);
      return s.flat.map((x, i) => ({ x, i })).filter((o) => o.x.kind === 'step' && p.enter[o.i] != null).map((o) => {
        const next = idx.find((k) => k > o.i);
        return { n: o.x.n, text: RB.stripMd(o.x.text), secs: Math.round(((next != null ? p.enter[next] : end) - p.enter[o.i]) / 1000) };
      });
    },
    practiceHtml(s) {
      const p = s.practice;
      if (!p || !p.start) return '';
      const total = Math.round(((p.end || Date.now()) - p.start) / 1000);
      const steps = this.practiceSteps(s);
      const runs = store.meta(s.r.id).runs || [];
      const last = runs[runs.length - 1];
      const best = runs.reduce((a, x) => (a == null || x.total < a ? x.total : a), null);
      const planned = RK.parseTime(s.r.time).minutes;
      const delta = (a, b) => { const d = a - b; return `<b class="${d <= 0 ? 'faster' : 'slower'}">${d <= 0 ? '−' : '+'}${RB.fmtDuration(Math.abs(d))}</b>`; };
      const slow = steps.slice().sort((a, b) => b.secs - a.secs).slice(0, 3);
      return `<div class="practice-card">
        <p class="eyebrow">${icon('i-stopwatch')} Practice run</p>
        <p class="pr-total">${RB.fmtDuration(total)}</p>
        <p class="pr-compare">${last ? `${delta(total, last.total)} vs last run` : 'First timed run'}${best != null ? ` · ${delta(total, best)} vs best` : ''}${planned ? ` · recipe says ${planned} min` : ''}</p>
        ${slow.length ? `<div class="pr-slow"><span class="eyebrow">Where the time went</span>${slow.map((x) => `<p><b>${RB.fmtDuration(x.secs)}</b> Step ${x.n}: ${esc(x.text.slice(0, 70))}${x.text.length > 70 ? '…' : ''}</p>`).join('')}</div>` : ''}
        ${p.saved ? `<p class="pill">${icon('i-check')} Run saved to the practice log</p>` : `
        <div class="pr-scores">${[['taste', 'Taste'], ['plating', 'Plating'], ['timing', 'Timing']].map(([k, l]) => `<label><span>${l}</span><input type="range" min="1" max="10" value="7" data-score="${k}" oninput="this.nextElementSibling.textContent=this.value"><output>7</output></label>`).join('')}</div>
        <input class="pr-note" placeholder="What would you change on the next run?">
        <button class="btn primary" data-act="practice-save">Save run</button>`}
      </div>`;
    },
    tasteHtml(s) {
      const t = s.taste || {};
      if (t.saved) return `<div class="taste-card saved"><p class="pill">${icon('i-check')} Taste notes saved. They’ll show at the top of this recipe next time.</p></div>`;
      const row = (k, label, opts) => `<div class="tc-row"><span>${label}</span><div class="seg">${opts.map(([v, l]) => `<button class="${t[k] === v ? 'on' : ''}" data-act="taste-pick" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
      return `<div class="taste-card">
        <p class="eyebrow">Taste check · 10 seconds</p>
        ${row('salt', 'Salt', [[-1, 'Less'], [0, 'Perfect'], [1, 'More']])}
        ${row('acid', 'Acid', [[-1, 'Less'], [0, 'Perfect'], [1, 'More']])}
        ${row('heat', 'Heat', [[-1, 'Milder'], [0, 'Perfect'], [1, 'Hotter']])}
        ${row('done', 'Cook time', [[-1, 'Shorter'], [0, 'Perfect'], [1, 'Longer']])}
        <input class="tc-note" placeholder="Next time… (e.g. 10 min less, more lime at the end)" value="${esc(t.note || '')}">
        <button class="btn" data-act="taste-save">${icon('i-check')} Save taste notes</button>
      </div>`;
    },
    openAsk() {
      const panel = $('.cook-ask'); if (!panel) return;
      panel.hidden = false;
      if (!/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) setTimeout(() => { const i = $('.ca-form input', panel); if (i) i.focus(); }, 40);
    },
    async askChef(q, spoken) {
      const s = this.state; if (!s || !q.trim()) return;
      const out = $('.ca-answer'); const inp = $('.ca-form input'); if (inp) inp.value = q;
      out.innerHTML = '<p class="muted thinking">Thinking…</p>';
      await ai.init();
      if (!ai.available()) { out.innerHTML = aiSetupHtml(); return; }
      const st = s.flat[s.i];
      const where = st.kind === 'step' ? `Step ${st.n} of ${s.total}: ${RB.stripMd(st.text)}` : st.kind === 'prep' ? 'Gathering ingredients (mise en place)' : 'Finished cooking';
      const prompt = `You are a calm, expert sous-chef standing next to a home cook who is in the middle of cooking. Answer their question in 2 to 4 short sentences that sound natural read aloud: no lists, no markdown, the practical fix first. Use ${settings.units === 'metric' ? 'metric units and °C' : 'the units the recipe uses'}.

RECIPE
${RB.toMarkdown(s.r)}

WHERE THEY ARE
${where}

QUESTION
${q}`;
      this.asking = true;
      try {
        const text = await ai.ask(prompt, { onText: (t) => { out.innerHTML = blockMd(t); } });
        out.innerHTML = blockMd(text);
        if ((spoken || settings.speak) && text) speech.say(text);
      } catch (e) {
        out.innerHTML = e.message === 'NO_KEY' ? aiSetupHtml() : `<p class="error-text">${esc(e.message || 'Something went wrong')}</p>`;
      } finally { setTimeout(() => { this.asking = false; }, 600); }
    },
    renderStage(dir) {
      const s = this.state; const r = s.r; const st = s.flat[s.i];
      if (s.practice) {
        if (st.kind !== 'prep' && s.practice.start == null) s.practice.start = Date.now();
        if (s.practice.start != null && s.practice.enter[s.i] == null) s.practice.enter[s.i] = Date.now();
        if (st.kind === 'done' && !s.practice.end) s.practice.end = Date.now();
      }
      const f = getScale(r.id);
      const stage = $('.cook-stage');
      let html = '';
      if (st.kind === 'prep') {
        const nIng = r.ingredients.reduce((a, g) => a + g.items.length, 0);
        html = `<div class="stage-inner">
          ${this.multi && this.multi.k === 0 && this.multi.sessions.every((x) => x.i === 0) ? `<p class="multi-note">${icon('i-sparkle')}<span>Cooking ${this.multi.sessions.length} dishes. Start with <b>${esc(r.title)}</b>${r.time ? ` (${esc(r.time.replace(/\s*\(.*\)$/, ''))})` : ''} since it takes longest, then switch dishes with the tabs above while things simmer.</span></p>` : ''}
          ${lastTimeHtml(r, store.meta(r.id))}
          ${s.practice ? `<p class="multi-note">${icon('i-stopwatch')}<span><b>Practice run.</b> The clock starts when you tap “Let’s cook”, and every step is timed.</span></p>` : ''}
          <p class="eyebrow">${this.multi ? esc(r.title) + ' · ' : ''}Before you start · mise en place</p>
          <h2 class="stage-h">Gather ${nIng} ingredients</h2>
          ${f !== 1 ? `<p class="muted">Scaled ${esc(RB.formatQty(f, 'frac'))}×</p>` : ''}
          <div class="prep-list">${this.ingListHtml()}</div>
          ${r.yield || r.time ? `<p class="muted">${[r.yield, r.time].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
          <p class="wake-note muted small" ${this.wake ? '' : 'hidden'}>${icon('i-sparkle')} Your screen will stay on while cooking.</p>
        </div>`;
      } else if (st.kind === 'step') {
        const b = st.text.match(/^\*\*([^*]+?):?\*\*:?\s*(.*)$/);
        const head = b ? b[1] : '';
        const body = b ? b[2] : st.text;
        const uses = RB.ingredientsForStep(st.text, r.ingredients);
        const tms = RB.findTimers(st.text);
        const next = s.flat[s.i + 1];
        const label = stepLabel(r, st.text, st.n);
        html = `<div class="stage-inner">
          <p class="eyebrow">Step ${st.n} of ${s.total}${st.group ? ' · ' + esc(st.group) : ''}</p>
          ${head ? `<h2 class="stage-h">${esc(head)}</h2>` : ''}
          <p class="stage-text">${stepHtml(stepText(body || st.text), label)}</p>
          ${tms.length ? `<div class="stage-timers">${tms.map((t) => `<button class="btn timer-btn" data-act="timer" data-secs="${t.seconds}" data-label="${esc(label)}">${icon('i-timer')} Start ${esc(RB.fmtDurationWords(t.seconds))} timer${t.maxSeconds ? `<small>up to ${esc(RB.fmtDurationWords(t.maxSeconds))}</small>` : ''}</button>`).join('')}</div>` : ''}
          ${uses.length ? `<div class="uses"><p class="eyebrow">For this step</p><ul>${uses.map((u) => `<li>${qtyHtml(ingText(u.item, f))}</li>`).join('')}</ul></div>` : ''}
          ${next && next.kind === 'step' ? `<p class="up-next"><span>Up next</span> ${esc(RB.stripMd(next.text).slice(0, 110))}${RB.stripMd(next.text).length > 110 ? '…' : ''}</p>` : ''}
        </div>`;
        const ds = doneSet(r.id);
        for (let k = 1; k < s.flat.length; k++) { const x = s.flat[k]; if (x.kind === 'step') { if (k < s.i) ds.add(x.gi + ':' + x.si); } }
      } else {
        const cooked = store.meta(r.id).cooked || [];
        const today = cooked.length && new Date(cooked[cooked.length - 1]).toDateString() === new Date().toDateString();
        const nextDish = this.multi ? this.multi.sessions.findIndex((x, k) => k !== this.multi.k && x.flat[x.i].kind !== 'done') : -1;
        html = `<div class="stage-inner center">
          <p class="done-mark">${icon('i-check')}</p>
          <h2 class="stage-h">That’s it. Enjoy!</h2>
          <p class="muted">${esc(r.title)}</p>
          ${r.notes.length || r.extras.length ? `<div class="done-notes">${r.notes.map((n) => `<p>${inlineMd(n)}</p>`).join('')}${r.extras.map((e) => `<h3>${esc(e.title)}</h3>${blockMd(e.body)}`).join('')}</div>` : ''}
          <div class="row center wrap-row">
            ${nextDish >= 0 ? `<button class="btn primary big" data-act="cook-dish" data-k="${nextDish}">Next dish: ${esc(this.multi.sessions[nextDish].r.title.replace(/\s*\(.*\)$/, ''))} ${icon('i-right')}</button>` : ''}
            ${today ? `<span class="pill">${icon('i-flame')} Logged today</span>` : `<button class="btn ${nextDish >= 0 ? '' : 'primary'} big" data-act="log-cook">${icon('i-flame')} Log this cook</button>`}
            <label class="btn big">${icon('i-camera')} Add a photo<input type="file" accept="image/*" data-act="add-photo" data-id="${esc(r.id)}" hidden></label>
            <button class="btn big ghost" data-act="cook-close">${this.multi ? 'Finish cooking' : 'Back to recipe'}</button>
          </div>
          ${plateItHtml(r)}
          ${this.practiceHtml(s)}
          ${this.tasteHtml(s)}
        </div>`;
      }
      stage.innerHTML = html;
      stage.classList.remove('in-left', 'in-right');
      void stage.offsetWidth;
      if (dir) stage.classList.add(dir > 0 ? 'in-right' : 'in-left');
      stage.scrollTop = 0;
      this.tickPractice();
      if (st.kind !== 'prep') LS.set('wrb.lastCook', { hash: this.multi ? '#/cook/' + this.multi.sessions.map((x) => encodeURIComponent(x.r.id)).join(',') : '#/r/' + encodeURIComponent(r.id) + '/cook?step=' + s.i,
        title: this.multi ? this.multi.sessions.map((x) => x.r.title.replace(/\s*\(.*\)$/, '')).join(' + ') : r.title, label: this.dishLabel(s), at: nowIso(),
        done: st.kind === 'done' && (!this.multi || this.multi.sessions.every((x) => x.flat[x.i].kind === 'done')) });
      // header + progress
      const stepN = st.kind === 'step' ? st.n : st.kind === 'prep' ? 0 : s.total;
      $('.cook-count').textContent = st.kind === 'prep' ? 'Mise en place' : st.kind === 'done' ? 'Finished' : `Step ${st.n} of ${s.total}`;
      const tab = $('.dish-tab.on small'); if (tab) tab.textContent = this.dishLabel(s);
      $('.cook-progress i').style.width = (s.total ? (stepN / s.total) * 100 : 100) + '%';
      $('[data-act="cook-prev"]').disabled = s.i === 0;
      const nextBtn = $('[data-act="cook-next"]');
      nextBtn.hidden = st.kind === 'done';
      nextBtn.innerHTML = (st.kind === 'prep' ? 'Let’s cook' : s.flat[s.i + 1] && s.flat[s.i + 1].kind === 'done' ? 'Finish' : 'Next') + ' ' + icon('i-right');
      $('.dots').innerHTML = s.flat.length <= 24 ? s.flat.map((x, i) => `<i class="${i === s.i ? 'on' : i < s.i ? 'past' : ''}"></i>`).join('') : `<span>${s.i + 1}/${s.flat.length}</span>`;
      // highlight in sheet
      if (st.kind === 'step') {
        const hl = new Set(RB.ingredientsForStep(st.text, r.ingredients).map((u) => u.g + ':' + u.i));
        const b = $('.cook-sheet .sheet-body'); if (b) b.innerHTML = this.ingListHtml(hl);
      }
    },
  };

  // ======================================================================
  // View: Add hub + import flows
  // ======================================================================
  let draft = LS.get(K.draft, null);
  function setDraft(r) { draft = r; LS.set(K.draft, r); }
  function openDraft(r) { setDraft(normalizeRecipe(r)); go('#/new'); }

  const CLAUDE_PROMPT = `Format this recipe for my recipe book. Reply with ONLY the recipe in this exact markdown format:

## Recipe Title

One or two sentences about the dish.

**Tags:** cuisine, main ingredient, occasion
**Time:** 45 min

**Serves 4**

**Ingredients**
- 1 cup example ingredient
- 2 tbsp another ingredient

(Use a bold sub-heading like **Sauce** above a list for each component if there are several.)

**Method**
1. **Short label:** First step, with times like 5 minutes.
2. Next step.

**Notes**
- Tips, swaps, storage.`;

  /** Shared page header: eyebrow, title, optional subtitle and actions. */
  const brandSign = () => '<div class="brand-sign" aria-hidden="true"><svg><use href="#logo-ring"/></svg><small>waynesdays · est. mmxxvi</small></div>';
  const pageHead = (eyebrow, title, sub, actions) => `<header class="page-head"><div>${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${actions ? `<div class="row wrap-row">${actions}</div>` : ''}</header>`;
  function viewAdd(main, mode) {
    if (mode === 'voice') return viewAddVoice(main);
    if (mode === 'web') return viewAddWeb(main);
    if (mode === 'chat') return viewAddChat(main);
    main.innerHTML = `
      <section class="wrap narrow add-hub">
        ${pageHead('Add a recipe', 'Bring a recipe in', 'Pick whatever’s easiest. Every option ends in a quick review screen so you can fix anything before saving.')}
        <div class="add-grid">
          <a class="add-tile" href="#/add/voice"><span class="add-ic">${icon('i-mic')}</span><b>Say it</b><span>Dictate the recipe out loud. Great with messy hands.</span></a>
          <a class="add-tile" href="#/add/web"><span class="add-ic">${icon('i-link')}</span><b>From a website</b><span>Paste a link. We pull the ingredients and steps.</span></a>
          <a class="add-tile" href="#/add/chat"><span class="add-ic">${icon('i-chat')}</span><b>From a chat</b><span>Paste a recipe from Claude, a text, notes or an email.</span></a>
          <label class="add-tile"><span class="add-ic">${icon('i-camera')}</span><b>Snap a photo</b><span>A cookbook page, recipe card or screenshot. Claude reads it for you.</span><input type="file" accept="image/*" multiple data-act="photo-recipe" hidden></label>
          <a class="add-tile" href="#/new" data-act="new-blank"><span class="add-ic">${icon('i-pencil')}</span><b>Type it</b><span>Start with a blank recipe card.</span></a>
          <label class="add-tile"><span class="add-ic">${icon('i-file')}</span><b>Import a file</b><span>Markdown, text, a shared recipe page (.html) or a JSON backup.</span><input type="file" accept=".md,.markdown,.txt,.json,.html,.htm,text/*,application/json" data-act="import-file" hidden></label>
        </div>
        ${draft ? `<div class="tip">${icon('i-pencil')}<p>You have an unsaved draft: <b>${esc(draft.title || 'Untitled')}</b></p><a class="btn small" href="#/new">Resume</a><button class="icon-btn" data-act="discard-draft" aria-label="Discard draft">${icon('i-x')}</button></div>` : ''}
      </section>`;
  }

  function viewAddVoice(main) {
    main.innerHTML = `
      <section class="wrap narrow">
        <nav class="crumbs"><a href="#/add" class="back">${icon('i-back')} Add a recipe</a></nav>
        <h1>Say it</h1>
        <p class="sub">Tap the mic and talk naturally. Use the words in bold to jump between sections, and say <b>“next”</b> between items.</p>
        <div class="voice-box">
          <button class="mic-big" data-act="voice-dictate" aria-label="Start dictation" ${voice.supported ? '' : 'disabled'}>${icon('i-mic')}</button>
          <p class="mic-status" id="mic-status">${voice.supported ? 'Tap to start' : 'Voice input isn’t supported in this browser. Tap the box below and use your keyboard’s microphone instead, following the same pattern.'}</p>
          <p class="interim" id="interim"></p>
        </div>
        <div class="example">
          <p class="eyebrow">Example</p>
          <p>“<b>Title</b> garlic butter rice. <b>Serves</b> 4. <b>Ingredients</b> 2 cups jasmine rice <b>next</b> 4 cloves garlic <b>next</b> 3 tablespoons butter. <b>Steps</b> rinse the rice <b>next</b> fry the garlic in butter for 2 minutes <b>next</b> add rice and water and simmer 18 minutes. <b>Notes</b> day-old rice works too. <b>Tags</b> rice, side.”</p>
        </div>
        <label class="field"><span>Transcript <small>(edit freely)</small></span>
          <textarea id="transcript" rows="8" placeholder="Your words appear here…">${esc(LS.get('wrb.transcript', ''))}</textarea></label>
        <div class="row between">
          <button class="btn ghost" data-act="clear-transcript">Clear</button>
          <button class="btn primary big" data-act="build-voice">${icon('i-sparkle')} Build recipe</button>
        </div>
      </section>`;
    const ta = $('#transcript');
    ta.addEventListener('input', debounce(() => LS.set('wrb.transcript', ta.value), 300));
  }

  function viewAddWeb(main, prefill) {
    const bm = bookmarklet();
    main.innerHTML = `
      <section class="wrap narrow">
        <nav class="crumbs"><a href="#/add" class="back">${icon('i-back')} Add a recipe</a></nav>
        <h1>From a website</h1>
        <p class="sub">Most recipe sites publish structured recipe data. Paste the link and we’ll grab the ingredients, steps, times and photo.</p>
        <form class="url-form" data-form="web">
          <input id="url" type="url" inputmode="url" required placeholder="https://www.example.com/best-pancakes" value="${esc(prefill || '')}" aria-label="Recipe link">
          <button class="btn primary" type="submit">${icon('i-download')} Import</button>
        </form>
        <p class="status" id="web-status" hidden></p>
        <details class="panel fallback" id="web-fallback">
          <summary><b>Site won’t import?</b> Paste the page instead</summary>
          <p class="muted small">Some sites block apps from reading them. Open the recipe, select all (or just the recipe part), copy, and paste here.</p>
          <textarea id="web-text" rows="7" placeholder="Paste page text or HTML…"></textarea>
          <button class="btn" data-act="parse-web-text">${icon('i-sparkle')} Read recipe</button>
        </details>
        <section class="panel">
          <h2>One-tap import button</h2>
          <p>Drag this button to your browser’s bookmarks bar. On any recipe page, tap it to send the recipe straight here — works even on sites that block the link importer.</p>
          <p class="center"><a class="btn bookmarklet" href="${esc(bm)}" onclick="event.preventDefault(); alert('Drag this button to your bookmarks bar, then click it on any recipe page.')">${icon('i-book')} Save to Recipe Book</a></p>
          <details><summary class="small">On iPhone / iPad or Android</summary>
            <p class="small">Bookmark any page, then edit the bookmark and replace its address with the code below. Or just use your phone’s <b>Share</b> button: on Android, once this app is installed it appears in the share menu; on iPhone, share → Copy, then paste the link above.</p>
            <button class="btn small" data-act="copy-bookmarklet">${icon('i-copy')} Copy bookmarklet code</button>
          </details>
        </section>
      </section>`;
    if (prefill) setTimeout(() => $('.url-form').requestSubmit(), 50);
  }

  function bookmarklet() {
    const app = location.origin + location.pathname;
    const code = `(function(){var j=[].slice.call(document.querySelectorAll('script[type="application/ld+json"]')).map(function(s){return s.textContent}).filter(function(t){return /Recipe/.test(t)}).join('\\n<<<RB>>>\\n');var p={u:location.href,t:document.title,j:j.slice(0,120000)};if(!j){var s=String(getSelection());p.x=(s||document.body.innerText).slice(0,30000)}window.open('${app}#/import?d='+encodeURIComponent(JSON.stringify(p)),'_blank')})()`;
    return 'javascript:' + code;
  }

  const PROXIES = [
    (u) => u,
    (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    (u) => 'https://r.jina.ai/' + u,
  ];
  async function fetchWithTimeout(url, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try { return await fetch(url, { signal: ctl.signal, credentials: 'omit' }); } finally { clearTimeout(t); }
  }
  async function importFromUrl(url, status) {
    let lastErr = null;
    for (let i = 0; i < PROXIES.length; i++) {
      status(i === 0 ? 'Fetching the page…' : i === PROXIES.length - 1 ? 'Trying a reader service…' : 'Site is guarded, trying another route…');
      try {
        const res = await fetchWithTimeout(PROXIES[i](url), 15000);
        if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
        const text = await res.text();
        let found = [];
        if (i === PROXIES.length - 1) {
          // reader returns markdown: "Title: …\nURL Source: …\nMarkdown Content:\n…"
          const title = (text.match(/^Title:\s*(.+)$/m) || [])[1];
          const body = text.split(/Markdown Content:\s*/)[1] || text;
          const embedded = RB.parseHtml(body, url);
          found = embedded.length ? embedded : RB.parseText(body);
          if (found[0]) { if (title && found[0].title === 'Untitled recipe') found[0].title = title.trim(); if (!found[0].sources.length) found[0].sources.push({ label: RB.hostLabel(url), url }); }
        } else {
          found = RB.parseHtml(text, url);
        }
        found = found.filter((r) => r.ingredients.length || r.steps.length);
        if (found.length) return found;
        lastErr = new Error('No recipe found on the page');
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Could not import');
  }

  function viewAddChat(main, prefill) {
    main.innerHTML = `
      <section class="wrap narrow">
        <nav class="crumbs"><a href="#/add" class="back">${icon('i-back')} Add a recipe</a></nav>
        <h1>From a chat</h1>
        <p class="sub">Paste a recipe from a Claude chat, a text message, notes app or email. Markdown, bullet lists and numbered steps are all understood. Paste a whole recipe book and we’ll split it into separate recipes.</p>
        <div class="row">
          <button class="btn" data-act="paste-clipboard">${icon('i-copy')} Paste from clipboard</button>
          <button class="btn ghost" data-act="copy-prompt" title="Copy a prompt that asks Claude to format a recipe perfectly for this book">${icon('i-sparkle')} Copy prompt for Claude</button>
        </div>
        <label class="field"><span>Recipe text</span>
          <textarea id="chat-text" rows="14" placeholder="## Grandma’s Chili&#10;&#10;**Ingredients**&#10;- 2 lb ground beef&#10;- …&#10;&#10;**Method**&#10;1. Brown the beef…">${esc(prefill || '')}</textarea></label>
        <div class="row between">
          <span class="muted small">Tip: ask Claude “format this for my recipe book” using the prompt button for perfect results.</span>
          <button class="btn primary big" data-act="parse-chat">${icon('i-sparkle')} Read recipe</button>
        </div>
        <div id="multi"></div>
      </section>`;
  }

  function showMulti(recipes) {
    const el = $('#multi') || $('#main');
    el.innerHTML = `<section class="panel multi">
      <h2>Found ${recipes.length} recipes</h2>
      <p class="muted small">Recipes with the same title as one you already have will be updated.</p>
      <ul class="multi-list">${recipes.map((r, i) => `<li><label class="check on"><input type="checkbox" checked data-i="${i}"><span class="box">${icon('i-check')}</span>
        <span><b>${esc(r.title)}</b> <small class="muted">${esc(r.category || RB.guessCategory(r.title))} · ${r.ingredients.reduce((a, g) => a + g.items.length, 0)} ingredients · ${r.steps.reduce((a, g) => a + g.items.length, 0)} steps${store.recipes.some((x) => norm(x.title) === norm(r.title)) ? ' · <em>update</em>' : ''}</small></span></label></li>`).join('')}</ul>
      <div class="row end"><button class="btn primary" data-act="import-multi">Import selected</button></div></section>`;
    el._recipes = recipes;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function importMany(recipes) {
    let added = 0, updated = 0;
    recipes.forEach((r0) => {
      const r = normalizeRecipe(r0);
      if (!r.category) r.category = RB.guessCategory(r.title + ' ' + r.tags.join(' '));
      const existing = store.recipes.find((x) => x.id === r.id) || store.recipes.find((x) => norm(x.title) === norm(r.title));
      if (existing) { r.id = existing.id; r.createdAt = existing.createdAt; updated++; } else { r.id = store.uniqueId(r.title); r.createdAt = ''; added++; }
      r.updatedAt = nowIso(); if (!r.createdAt) r.createdAt = r.updatedAt;
      const i = store.recipes.findIndex((x) => x.id === r.id);
      if (i >= 0) store.recipes[i] = r; else store.recipes.push(r);
      delete store.book.deleted[r.id];
    });
    store.save();
    toast(`Imported ${added} new${updated ? `, updated ${updated}` : ''}`);
  }

  function handleParsed(recipes, sourceNote) {
    const good = recipes.filter((r) => r && (r.ingredients.length || r.steps.length || r.extras.length));
    if (!good.length) { toast('Couldn’t find a recipe in that. Check it has ingredients or steps.'); return; }
    if (good.length === 1) {
      const r = good[0];
      if (!r.category) r.category = RB.guessCategory(r.title + ' ' + r.tags.join(' '));
      if (sourceNote && !r.sources.length) r.sources.push(sourceNote);
      openDraft(r);
    } else showMulti(good);
  }

  function viewImportPayload(main, d) {
    main.innerHTML = `<section class="wrap narrow"><p class="sub">Reading recipe…</p></section>`;
    let p = null;
    try { p = JSON.parse(d || ''); } catch (e) { /* */ }
    if (!p) { main.innerHTML = `<section class="wrap narrow empty"><p class="empty-title">Nothing to import</p><a class="btn" href="#/add">Add a recipe</a></section>`; return; }
    let recipes = [];
    if (p.j) p.j.split('\n<<<RB>>>\n').forEach((block) => { try { RB.findRecipeNodes(JSON.parse(block)).forEach((n) => recipes.push(RB.fromSchema(n, p.u))); } catch (e) { /* */ } });
    if (!recipes.length && p.x) { recipes = RB.parseText(p.x); if (recipes[0]) { if (p.t && /untitled/i.test(recipes[0].title)) recipes[0].title = p.t; recipes[0].sources.push({ label: RB.hostLabel(p.u), url: p.u }); } }
    history.replaceState(null, '', '#/add');
    if (!recipes.length) { viewAddWeb(main); toast('No recipe found on that page. Try pasting the text.'); return; }
    viewAddChat(main);
    handleParsed(recipes);
  }

  // ======================================================================
  // View: Editor
  // ======================================================================
  const groupsToText = (groups) => groups.map((g) => (g.name || g.note ? (g.name || 'Ingredients') + (g.note ? ' (' + g.note + ')' : '') + ':\n' : '') + g.items.join('\n')).join('\n\n');
  const stepsToText = (groups) => groups.map((g) => (g.name ? g.name + ':\n' : '') + g.items.join('\n')).join('\n\n');
  function textToGroups(text, numbered) {
    const groups = [];
    let cur = null;
    String(text || '').split('\n').forEach((ln) => {
      let t = ln.trim();
      if (!t) return;
      const header = t.match(/^#+\s*(.+)$/) || t.match(/^\*\*(.+?)\*\*:?$/) || (!/^[-*•\d]/.test(t) && t.length < 50 && /:$/.test(t) ? [t, t.slice(0, -1)] : null);
      if (header) {
        const h = header[1].replace(/:$/, '').trim();
        const note = (h.match(/\(([^)]*)\)\s*$/) || [])[1] || '';
        let name = note ? h.replace(/\s*\([^)]*\)\s*$/, '') : h;
        if (/^(ingredients|method|steps|instructions|directions)$/i.test(name)) name = '';
        cur = { name, note, items: [] }; groups.push(cur); return;
      }
      t = t.replace(/^[-*•]\s+/, '');
      if (numbered) t = t.replace(/^(\d+[.)]|step\s+\d+[:.)]?)\s+/i, '');
      if (!cur) { cur = { name: '', note: '', items: [] }; groups.push(cur); }
      cur.items.push(t);
    });
    return groups.filter((g) => g.items.length);
  }
  const extrasToText = (extras) => extras.map((e) => '### ' + e.title + '\n' + e.body).join('\n\n');
  function textToExtras(text) {
    const out = []; let cur = null;
    String(text || '').split('\n').forEach((ln) => {
      const h = ln.match(/^#{1,6}\s+(.+)$/);
      if (h) { cur = { title: h[1].trim(), body: '' }; out.push(cur); return; }
      if (!cur) { if (!ln.trim()) return; cur = { title: 'More', body: '' }; out.push(cur); }
      cur.body += ln + '\n';
    });
    out.forEach((e) => { e.body = e.body.trim(); });
    return out.filter((e) => e.body || e.title !== 'More');
  }
  const sourcesToText = (s) => s.map((x) => (x.label ? x.label + ': ' : '') + x.url).join('\n');
  const textToSources = (t) => String(t || '').split('\n').map((l) => { const m = l.match(/^(.*?)(https?:\/\/\S+)/); return m ? { label: m[1].replace(/[:\s–-]+$/, '').trim(), url: m[2] } : null; }).filter(Boolean);

  function viewEdit(main, id) {
    const existing = id ? store.byId(id) : null;
    if (id && !existing) { go('#/'); return; }
    const r = existing ? JSON.parse(JSON.stringify(existing)) : (draft ? normalizeRecipe(draft) : Object.assign(RB.emptyRecipe(), { category: '' }));
    const isNew = !existing;
    const cats = RB.CATEGORIES.concat(categoriesInUse().map((c) => c.name)).filter((c, i, a) => a.indexOf(c) === i);
    const allTags = tagsInUse().map(([t]) => t);
    const mic = (target, mode) => voice.supported ? `<button type="button" class="icon-btn mic" data-act="dictate" data-target="${target}" data-mode="${mode}" aria-label="Dictate">${icon('i-mic')}</button>` : '';
    main.innerHTML = `
      <section class="wrap narrow editor">
        <nav class="crumbs"><a href="${isNew ? '#/add' : '#/r/' + encodeURIComponent(r.id)}" class="back">${icon('i-back')} ${isNew ? 'Add a recipe' : 'Back to recipe'}</a></nav>
        <h1>${isNew ? (draft ? 'Review & save' : 'New recipe') : 'Edit recipe'}</h1>
        ${isNew && draft ? `<p class="sub">Check everything looks right, then save. ${draft.sources && draft.sources[0] ? `Imported from ${esc(draft.sources[0].label || RB.hostLabel(draft.sources[0].url))}.` : ''}</p>` : ''}
        <form id="edit-form" autocomplete="off">
          <label class="field"><span>Title</span><div class="with-mic"><input name="title" required value="${esc(r.title)}" placeholder="e.g. Sunday Sugo">${mic('title', 'text')}</div></label>
          <div class="field-row">
            <label class="field"><span>Category</span>
              <input name="category" list="cat-list" value="${esc(r.category)}" placeholder="Mains">
              <datalist id="cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
            <label class="field"><span>Time</span><input name="time" value="${esc(r.time)}" placeholder="45 min"></label>
            <label class="field"><span>Yield</span><input name="yield" value="${esc(r.yield)}" placeholder="Serves 4"></label>
          </div>
          <div class="field"><span>Tags</span>
            <div class="tag-input" id="tag-input">
              ${r.tags.map((t) => `<span class="tag on" data-tag="${esc(t)}">#${esc(t)}<button type="button" data-act="rm-tag" aria-label="Remove ${esc(t)}">${icon('i-x')}</button></span>`).join('')}
              <input id="tag-new" list="tag-list" placeholder="${r.tags.length ? 'Add tag' : 'thai, weeknight, make-ahead…'}" enterkeyhint="done">
              <datalist id="tag-list">${allTags.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
            </div>
          </div>
          <label class="field"><span>Short description</span><div class="with-mic"><textarea name="description" rows="2" placeholder="What makes it good?">${esc(r.description)}</textarea>${mic('description', 'text')}</div></label>
          <label class="field"><span>Ingredients <small>one per line · a line ending in “:” starts a group (e.g. “Sauce:”)</small></span>
            <div class="with-mic"><textarea name="ingredients" rows="10" placeholder="2 cups flour&#10;1 tsp salt&#10;&#10;Sauce:&#10;2 tbsp soy sauce">${esc(groupsToText(r.ingredients))}</textarea>${mic('ingredients', 'lines')}</div></label>
          <label class="field"><span>Method <small>one step per line · start with “**Label:**” for a bold lead-in</small></span>
            <div class="with-mic"><textarea name="steps" rows="10" placeholder="Whisk the dry ingredients.&#10;Cook 5 minutes until golden.">${esc(stepsToText(r.steps))}</textarea>${mic('steps', 'lines')}</div></label>
          <label class="field"><span>Notes <small>one per line</small></span>
            <div class="with-mic"><textarea name="notes" rows="4">${esc(r.notes.join('\n'))}</textarea>${mic('notes', 'lines')}</div></label>
          <details class="more-fields" ${r.extras.length || r.sources.length || r.image ? 'open' : ''}>
            <summary>More: extra sections, sources, photo</summary>
            <label class="field"><span>Extra sections <small>“### Title” then text · e.g. Serving, Variations, Timeline</small></span>
              <textarea name="extras" rows="6" placeholder="### Serving&#10;Over rice with lime wedges.">${esc(extrasToText(r.extras))}</textarea></label>
            <label class="field"><span>Sources <small>one per line · “Label: https://…”</small></span>
              <textarea name="sources" rows="2" placeholder="https://claude.ai/chat/…">${esc(sourcesToText(r.sources))}</textarea></label>
            <label class="field"><span>Photo URL</span><input name="image" type="text" inputmode="url" value="${esc(r.image)}" placeholder="https://…/photo.jpg"></label>
          </details>
          <div class="save-bar">
            ${isNew ? `<button type="button" class="btn ghost" data-act="discard-draft-edit">Discard</button>` : `<a class="btn ghost" href="#/r/${encodeURIComponent(r.id)}">Cancel</a>`}
            <button class="btn primary big" type="submit">${icon('i-check')} Save recipe</button>
          </div>
        </form>
      </section>`;

    const form = $('#edit-form');
    const tagInput = $('#tag-new');
    const addTag = (v) => {
      RB.normTags(String(v).split(',')).forEach((t) => {
        if ($$('#tag-input .tag').some((x) => x.dataset.tag === t)) return;
        const span = document.createElement('span');
        span.className = 'tag on'; span.dataset.tag = t;
        span.innerHTML = `#${esc(t)}<button type="button" data-act="rm-tag" aria-label="Remove ${esc(t)}">${icon('i-x')}</button>`;
        $('#tag-input').insertBefore(span, tagInput);
      });
      tagInput.value = '';
    };
    tagInput.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ',') && tagInput.value.trim()) { e.preventDefault(); addTag(tagInput.value); }
      else if (e.key === 'Backspace' && !tagInput.value) { const last = $$('#tag-input .tag').pop(); if (last) last.remove(); }
    });
    tagInput.addEventListener('change', () => { if (tagInput.value.trim()) addTag(tagInput.value); });
    const collect = () => {
      const fd = new FormData(form);
      if (tagInput.value.trim()) addTag(tagInput.value);
      return normalizeRecipe(Object.assign({}, r, {
        title: String(fd.get('title') || '').trim(),
        category: String(fd.get('category') || '').trim(),
        time: String(fd.get('time') || '').trim(),
        yield: String(fd.get('yield') || '').trim(),
        description: String(fd.get('description') || '').trim(),
        tags: $$('#tag-input .tag').map((x) => x.dataset.tag),
        ingredients: textToGroups(fd.get('ingredients'), false),
        steps: textToGroups(fd.get('steps'), true).map((g) => ({ name: g.name, items: g.items })),
        notes: String(fd.get('notes') || '').split('\n').map((x) => x.replace(/^[-*•]\s+/, '').trim()).filter(Boolean),
        extras: textToExtras(fd.get('extras')),
        sources: textToSources(fd.get('sources')),
        image: String(fd.get('image') || '').trim(),
      }));
    };
    if (isNew) form.addEventListener('input', debounce(() => setDraft(collect()), 400));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const nr = collect();
      if (!nr.title) { toast('Give it a title first'); form.elements.title.focus(); return; }
      if (!nr.category) nr.category = RB.guessCategory(nr.title + ' ' + nr.tags.join(' '));
      if (isNew) { nr.id = store.uniqueId(nr.title); nr.createdAt = ''; }
      store.upsert(nr);
      if (isNew) { draft = null; LS.del(K.draft); LS.del('wrb.transcript'); }
      toast(isNew ? 'Recipe saved' : 'Changes saved');
      go('#/r/' + encodeURIComponent(nr.id));
    });
  }

  // ======================================================================
  // View: Groceries
  // ======================================================================
  const staplesList = () => settings.staples || RK.DEFAULT_STAPLES;
  const groceryMerged = () => RK.mergeGroceries(groceries.list, { system: settings.units === 'metric' ? 'metric' : 'us', staples: staplesList() });
  function viewGroceries(main) {
    const list = groceries.list;
    const left = list.filter((x) => !x.checked).length;
    const view = settings.gView === 'recipe' ? 'recipe' : 'aisle';
    let body = '';
    if (view === 'aisle') {
      const merged = groceryMerged();
      const row = (g) => `<li><label class="check ${g.checked ? 'on' : ''}" title="${esc(g.raws.join('\n'))}"><input type="checkbox" data-act="g-check-many" data-ids="${esc(g.ids.join(','))}" ${g.checked ? 'checked' : ''}><span class="box">${icon('i-check')}</span>
        <span>${g.amount ? `<b class="qty">${esc(g.amount)}</b> ` : ''}${esc(g.display)}${g.approx ? ' <small class="muted">+ more</small>' : ''}${g.sources.length ? `<small class="g-src">${esc(g.sources.join(' · '))}</small>` : ''}</span></label></li>`;
      const byAisle = RK.AISLE_ORDER.map((a) => ({ a, items: merged.filter((g) => !g.staple && g.aisle === a) })).filter((x) => x.items.length);
      const staples = merged.filter((g) => g.staple);
      body = byAisle.map((x) => `<section class="panel g-group aisle"><div class="panel-head"><h2>${esc(RK.AISLE_LABEL[x.a])}</h2><small class="muted">${x.items.filter((g) => !g.checked).length || '✓'}</small></div>
          <ul class="ing-list">${x.items.slice().sort((a, b) => a.checked - b.checked).map(row).join('')}</ul></section>`).join('')
        + (staples.length ? `<details class="panel g-group staples"><summary><h2>Pantry staples</h2><span class="muted small">${staples.length} item${staples.length === 1 ? '' : 's'} you probably have · tap to check</span></summary>
          <ul class="ing-list">${staples.map(row).join('')}</ul></details>` : '');
    } else {
      const groups = [];
      list.forEach((x) => { const k = x.recipeTitle || 'Other items'; let g = groups.find((y) => y.k === k); if (!g) groups.push(g = { k, id: x.recipeId, items: [] }); g.items.push(x); });
      groups.sort((a, b) => (a.k === 'Other items') - (b.k === 'Other items'));
      body = groups.map((g) => `<section class="panel g-group">
          <div class="panel-head"><h2>${g.id && store.byId(g.id) ? `<a href="#/r/${encodeURIComponent(g.id)}">${esc(g.k)}</a>` : esc(g.k)}</h2>
          <button class="linkish" data-act="g-remove-group" data-k="${esc(g.k)}">Remove</button></div>
          <ul class="ing-list">${g.items.slice().sort((a, b) => a.checked - b.checked).map((x) => `<li><label class="check ${x.checked ? 'on' : ''}"><input type="checkbox" data-act="g-check" data-id="${x.id}" ${x.checked ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span>${esc(x.text)}</span></label></li>`).join('')}</ul>
        </section>`).join('');
    }
    const recipesOnList = new Set(list.map((x) => x.recipeId).filter(Boolean)).size;
    main.innerHTML = `
      <section class="wrap narrow groceries">
        ${pageHead('Groceries', list.length ? `${left} to get` : 'Your list', list.length ? `${list.length - left ? `${list.length - left} in the cart · ` : ''}${recipesOnList ? `from ${recipesOnList} recipe${recipesOnList === 1 ? '' : 's'}` : 'your own items'}` : 'Add a recipe’s ingredients from its page or the meal plan, or add items here.')}
        <form class="add-item" data-form="grocery">
          <div class="with-mic"><input id="g-new" placeholder="Add an item…" enterkeyhint="done" aria-label="Add an item">${voice.supported ? `<button type="button" class="icon-btn mic" data-act="dictate" data-target="g-new" data-mode="text" aria-label="Dictate">${icon('i-mic')}</button>` : ''}</div>
          <button class="btn primary" type="submit">${icon('i-plus')} Add</button>
        </form>
        ${list.length ? `<div class="g-view row between"><div class="seg" role="radiogroup" aria-label="Group by">
            <button role="radio" aria-checked="${view === 'aisle'}" class="${view === 'aisle' ? 'on' : ''}" data-act="g-view" data-v="aisle">By aisle</button>
            <button role="radio" aria-checked="${view === 'recipe'}" class="${view === 'recipe' ? 'on' : ''}" data-act="g-view" data-v="recipe">By recipe</button></div>
          ${view === 'aisle' ? '<span class="muted small">Duplicates combined</span>' : ''}</div>` : ''}
        ${body}
        ${list.length ? `<div class="row wrap-row">
          <button class="btn" data-act="g-share">${icon('i-share')} Share list</button>
          <button class="btn" data-act="g-copy">${icon('i-copy')} Copy</button>
          <button class="btn ghost" data-act="g-clear-checked" ${list.length - left ? '' : 'disabled'}>Clear checked</button>
          <button class="btn ghost danger" data-act="g-clear-all">Clear all</button>
        </div>` : `<div class="empty"><p>${icon('i-bag', 'huge')}</p><div class="row center"><a class="btn" href="#/">Browse recipes</a><a class="btn ghost" href="#/plan">Plan the week</a></div></div>`}
        <details class="panel staples-edit">
          <summary class="linkish">Pantry staples</summary>
          <p class="muted small">Items you always keep at home. They’re tucked into their own section so the list stays short, and “What can I make?” assumes you have them.</p>
          <textarea id="staples" rows="3">${esc(staplesList().join(', '))}</textarea>
          <div class="row end"><button class="btn small ghost" data-act="staples-reset">Reset</button><button class="btn small" data-act="staples-save">Save staples</button></div>
        </details>
      </section>`;
  }
  const groceryText = () => {
    if (settings.gView !== 'recipe') {
      const merged = groceryMerged().filter((g) => !g.checked);
      const main = merged.filter((g) => !g.staple);
      return RK.AISLE_ORDER.map((a) => {
        const items = main.filter((g) => g.aisle === a);
        return items.length ? RK.AISLE_LABEL[a] + '\n' + items.map((g) => '☐ ' + g.label).join('\n') : '';
      }).filter(Boolean).join('\n\n');
    }
    const groups = {};
    groceries.list.filter((x) => !x.checked).forEach((x) => { (groups[x.recipeTitle || 'Other'] = groups[x.recipeTitle || 'Other'] || []).push(x.text); });
    return Object.entries(groups).map(([k, v]) => k + '\n' + v.map((x) => '☐ ' + x).join('\n')).join('\n\n');
  };

  // ======================================================================
  // View: The Chef's Notebook (techniques & cheat codes)
  // ======================================================================
  const TIPS = window.RB_TIPS || { categories: [], tips: [], temps: [], sugar: [], ratios: [], tempsNote: '' };
  /** Built-in techniques plus the ones you've written. */
  const allTips = () => TIPS.tips.concat(store.book.customTips.map((t) => Object.assign({ how: [], useIn: [], match: '', pro: '', why: '', level: 'Foundation' }, t, { custom: true })));
  const tipsUi = { q: '', cat: '', saved: false };
  const savedTips = new Set(LS.get('wrb.tipsSaved', []));
  const saveSavedTips = () => LS.set('wrb.tipsSaved', Array.from(savedTips));
  const tipCat = (id) => TIPS.categories.find((c) => c.id === id) || { id, label: id, blurb: '' };
  const levelRank = (t) => ({ Foundation: 0, Pro: 1, Michelin: 2 }[t.level] || 0);
  const tipRx = {};
  const recipeTextCache = new Map();
  function recipeText(r) {
    const key = r.id + '|' + (r.updatedAt || '');
    if (!recipeTextCache.has(key)) recipeTextCache.set(key, [r.title, r.description].concat(r.ingredients.flatMap((g) => g.items), r.steps.flatMap((g) => g.items), r.notes, r.extras.map((e) => e.body)).join('\n'));
    return recipeTextCache.get(key);
  }
  function tipMatches(t, text) {
    if (!t.match) return 0;
    const key = t.id + '|' + t.match;
    let rx = tipRx[key];
    if (!rx) { try { rx = tipRx[key] = new RegExp(t.match, 'gi'); } catch (e) { return 0; } }
    const m = text.match(rx);
    return m ? m.length : 0;
  }
  function tipsForRecipe(r, n) {
    const text = recipeText(r);
    return allTips().map((t) => { const n = Math.min(tipMatches(t, text), 3); return { t, score: (t.useIn.includes(r.id) ? 10 : 0) + (t.custom && n ? 20 : 0) + n }; })
      .filter((x) => x.score >= (x.t.useIn.includes(r.id) || x.t.custom ? 1 : 2))
      .sort((a, b) => b.score - a.score || levelRank(b.t) - levelRank(a.t))
      .slice(0, n || 3).map((x) => x.t);
  }
  function recipesForTip(t) {
    const ids = t.useIn.filter((id) => store.byId(id));
    if (ids.length < 5 && t.match) {
      store.recipes.map((r) => ({ r, n: tipMatches(t, recipeText(r)) })).filter((x) => x.n > 0 && !ids.includes(x.r.id))
        .sort((a, b) => b.n - a.n).slice(0, 5 - ids.length).forEach((x) => ids.push(x.r.id));
    }
    return ids.map((id) => store.byId(id));
  }
  function chefNotesHtml(r) {
    const list = tipsForRecipe(r, 3);
    if (!list.length) return '';
    return `<section class="panel chef-notes no-print">
      <div class="panel-head"><h2>Chef’s notes</h2><a class="linkish" href="#/tips">All techniques</a></div>
      <ul class="chef-list">${list.map((t) => `<li><a href="#/tips?t=${encodeURIComponent(t.id)}">
        <span class="level level-${t.level.toLowerCase()}">${esc(t.level)}</span>
        <b>${esc(t.title)}</b><span>${esc(t.rule)}</span></a></li>`).join('')}</ul>
    </section>`;
  }
  function tipCardHtml(t, open) {
    const recipes = recipesForTip(t);
    const saved = savedTips.has(t.id);
    return `<details class="tip-card" id="tip-${esc(t.id)}" ${open ? 'open' : ''}>
      <summary>
        <div class="tip-top"><span class="eyebrow">${esc(tipCat(t.cat).label)}</span>${t.custom ? '<span class="level level-yours">Yours</span>' : `<span class="level level-${t.level.toLowerCase()}">${esc(t.level)}</span>`}</div>
        <h3>${esc(t.title)}</h3>
        <p class="tip-rule">${esc(t.rule)}</p>
        <span class="tip-more"><span class="when-closed">How it works</span><span class="when-open">Close</span>${icon('i-right')}</span>
        <button type="button" class="tip-save ${saved ? 'on' : ''}" data-act="tip-save" data-id="${esc(t.id)}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from' : 'Save to'} saved techniques">${icon('i-bookmark')}</button>
      </summary>
      <div class="tip-body">
        <p class="tip-why">${esc(t.why)}</p>
        <ol class="tip-how">${t.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
        ${t.pro ? `<p class="tip-pro"><span class="eyebrow">Chef’s move</span>${esc(t.pro)}</p>` : ''}
        ${recipes.length ? `<div class="tip-uses"><span class="eyebrow">Use it in</span><div>${recipes.map((r) => `<a href="#/r/${encodeURIComponent(r.id)}">${esc(r.title)}</a>`).join('')}</div></div>` : ''}
        ${t.custom ? `<div class="row end"><button class="btn small ghost" data-act="tip-edit" data-id="${esc(t.id)}">${icon('i-pencil')} Edit</button></div>` : ''}
      </div>
    </details>`;
  }
  function filteredTips() {
    const q = norm(tipsUi.q).trim();
    const toks = q ? q.split(/\s+/) : [];
    return allTips().filter((t) => (!tipsUi.cat || (tipsUi.cat === 'mine' ? t.custom : t.cat === tipsUi.cat)) && (!tipsUi.saved || savedTips.has(t.id))
      && toks.every((k) => norm([t.title, t.rule, t.why, t.how.join(' '), t.pro, tipCat(t.cat).label, t.level].join(' ')).includes(k)));
  }
  function renderTipResults(openId) {
    const el = $('#tip-results');
    if (!el) return;
    const list = filteredTips();
    if (!list.length) {
      el.innerHTML = `<div class="empty"><p class="empty-title">${tipsUi.saved && !savedTips.size ? 'No saved techniques yet' : 'Nothing matches that'}</p><p>${tipsUi.saved && !savedTips.size ? 'Tap the bookmark on any technique to keep it here.' : 'Try another word or category.'}</p></div>`;
      return;
    }
    if (!tipsUi.q && !tipsUi.cat && !tipsUi.saved) {
      el.innerHTML = TIPS.categories.map((c) => {
        const items = list.filter((t) => t.cat === c.id);
        if (!items.length) return '';
        return `<section class="tip-section"><div class="tip-section-head"><h2>${esc(c.label)}</h2><p>${esc(c.blurb)}</p></div>
          <div class="tip-grid">${items.map((t) => tipCardHtml(t, t.id === openId)).join('')}</div></section>`;
      }).join('');
    } else {
      el.innerHTML = `<p class="result-count">${list.length} technique${list.length === 1 ? '' : 's'}</p><div class="tip-grid">${list.map((t) => tipCardHtml(t, t.id === openId)).join('')}</div>`;
    }
  }
  function viewTips(main) {
    const p = route.params;
    if (p.t) { tipsUi.q = ''; tipsUi.cat = ''; tipsUi.saved = false; }
    if (p.cat) tipsUi.cat = p.cat;
    const day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
    const today = TIPS.tips[day % TIPS.tips.length];
    const nLevels = (lv) => TIPS.tips.filter((t) => t.level === lv).length;
    const mine = store.book.customTips.length;
    main.innerHTML = `
      <section class="notebook wrap">
        <header class="nb-hero">
          <p class="eyebrow">The Chef’s Notebook</p>
          <h1>Cheat codes for a Michelin kitchen at home</h1>
          <p class="sub">${TIPS.tips.length} techniques, ratios and plating moves that separate good cooking from unforgettable, each linked to the recipes in your book where it pays off.</p>
          <p class="nb-levels"><span class="level level-foundation">Foundation</span> ${nLevels('Foundation')} everyday habits <span class="level level-pro">Pro</span> ${nLevels('Pro')} real upgrades <span class="level level-michelin">Michelin</span> ${nLevels('Michelin')} fine-dining moves</p>
          <p><button class="btn small" data-act="tip-new">${icon('i-plus')} Add your own technique</button></p>
        </header>
        ${today ? `<article class="spotlight after-dark">
          <div class="spot-copy">
            <p class="eyebrow">Today’s cheat code · ${esc(tipCat(today.cat).label)}</p>
            <h2>${esc(today.title)}</h2>
            <p class="spot-rule">${esc(today.rule)}</p>
            <p class="spot-why">${esc(today.why)}</p>
            <a class="btn" href="#/tips?t=${encodeURIComponent(today.id)}">Learn the technique ${icon('i-right')}</a>
          </div>
          <span class="level level-${today.level.toLowerCase()}">${esc(today.level)}</span>
        </article>` : ''}
        <form class="searchbar" role="search" onsubmit="return false">
          ${icon('i-search', 'lead')}
          <input id="tip-q" type="search" autocomplete="off" placeholder="Search techniques: sear, emulsion, plating…" value="${esc(tipsUi.q)}" aria-label="Search techniques">
        </form>
        <div class="chips tip-chips" role="tablist" aria-label="Technique categories">
          <button class="chip ${!tipsUi.cat && !tipsUi.saved ? 'on' : ''}" data-act="tip-cat" data-cat="">All <small>${TIPS.tips.length + mine}</small></button>
          ${mine ? `<button class="chip ${tipsUi.cat === 'mine' ? 'on' : ''}" data-act="tip-cat" data-cat="mine">Mine <small>${mine}</small></button>` : ''}
          ${TIPS.categories.map((c) => `<button class="chip ${tipsUi.cat === c.id ? 'on' : ''}" data-act="tip-cat" data-cat="${c.id}">${esc(c.label)} <small>${allTips().filter((t) => t.cat === c.id).length}</small></button>`).join('')}
          <button class="chip ${tipsUi.saved ? 'on' : ''}" data-act="tip-saved">${icon('i-bookmark')} Saved <small data-saved-count>${savedTips.size}</small></button>
        </div>
        <div id="tip-results"></div>
        <section class="reference" id="numbers">
          <div class="tip-section-head"><h2>Numbers worth memorizing</h2><p>The ratios and temperatures chefs carry in their heads.</p></div>
          <div class="ref-grid">
            <div class="ref-card ref-wide">
              <h3>Doneness temperatures</h3>
              <div class="table-wrap"><table class="ref-table"><thead><tr><th>What</th><th>Pull at</th><th>After resting</th></tr></thead>
                <tbody>${TIPS.temps.map((x) => `<tr><td>${esc(x.item)}</td><td class="num">${esc(x.pull)}</td><td>${esc(x.final)}</td></tr>`).join('')}</tbody></table></div>
              <p class="ref-note">${esc(TIPS.tempsNote)}</p>
            </div>
            <div class="ref-card">
              <h3>Ratios</h3>
              <dl class="ratio-list">${TIPS.ratios.map((x) => `<div><dt>${esc(x.name)}</dt><dd><b>${esc(x.ratio)}</b><span>${esc(x.note)}</span></dd></div>`).join('')}</dl>
            </div>
            <div class="ref-card">
              <h3>Sugar stages</h3>
              <dl class="ratio-list">${TIPS.sugar.map((x) => `<div><dt>${esc(x.stage)}</dt><dd><b>${esc(x.temp)}</b><span>${esc(x.use)}</span></dd></div>`).join('')}</dl>
            </div>
          </div>
        </section>
      </section>`;
    renderTipResults(p.t);
    const q = $('#tip-q');
    q.addEventListener('input', debounce(() => { tipsUi.q = q.value; renderTipResults(); }, 120));
    if (p.t) setTimeout(() => { const card = document.getElementById('tip-' + p.t); if (card) card.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
  }

  // ======================================================================
  // View: Settings
  // ======================================================================
  function viewSettings(main) {
    const gh = settings.gh;
    const total = store.recipes.length;
    const cooked = Object.values(store.book.meta).reduce((a, m) => a + (m.cooked || []).length, 0);
    const favs = Object.values(store.book.meta).filter((m) => m.fav).length;
    const langs = [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'Español'], ['es-MX', 'Español (MX)'], ['fr-FR', 'Français'], ['it-IT', 'Italiano'], ['pt-BR', 'Português (BR)'], ['de-DE', 'Deutsch'], ['ja-JP', '日本語'], ['ko-KR', '한국어'], ['th-TH', 'ไทย']];
    main.innerHTML = `
      <section class="wrap narrow settings">
        ${pageHead('Settings', 'Your kitchen', 'Appearance, units, Claude and syncing between devices.')}
        <div class="stats">
          <div><b>${total}</b><span>recipes</span></div>
          <div><b>${tagsInUse().length}</b><span>tags</span></div>
          <div><b>${favs}</b><span>favorites</span></div>
          <div><b>${cooked}</b><span>times cooked</span></div>
        </div>

        <nav class="set-nav" aria-label="Settings sections">${[['appearance', 'Appearance'], ['kitchen', 'Kitchen'], ['claude', 'Claude'], ['sync', 'Sync'], ['backup', 'Backup'], ['reset', 'Reset'], ['about', 'About']].map(([k, l]) => `<a href="#/settings" data-act="set-jump" data-k="${k}">${l}</a>`).join('')}</nav>

        <section class="panel" id="set-appearance">
          <h2>Appearance &amp; voice</h2>
          <div class="field"><span>Text size <small>for every page</small></span>
            <div class="seg ts-seg" role="radiogroup">${[[0.9, 'Small'], [1, 'Default'], [1.12, 'Large'], [1.25, 'Extra large']].map(([v, l]) => `<button role="radio" aria-checked="${settings.textSize === v}" class="${settings.textSize === v ? 'on' : ''}" data-act="text-size" data-v="${v}">${l}</button>`).join('')}</div></div>
          <div class="field"><span>Theme</span>
            <div class="seg" role="radiogroup">${['auto', 'light', 'dark'].map((t) => `<button role="radio" aria-checked="${settings.theme === t}" class="${settings.theme === t ? 'on' : ''}" data-act="theme" data-theme="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
          <label class="field"><span>Voice language <small>for dictation, voice search and read-aloud</small></span>
            <select id="lang">${langs.map(([v, l]) => `<option value="${v}" ${settings.lang === v ? 'selected' : ''}>${l}</option>`).join('')}${langs.some(([v]) => v === settings.lang) ? '' : `<option selected value="${esc(settings.lang)}">${esc(settings.lang)}</option>`}</select></label>
          ${voice.supported ? '' : '<p class="muted small">Voice input isn’t available in this browser. Chrome, Edge and Safari support it.</p>'}
        </section>

        <section class="panel" id="set-kitchen">
          <h2>Kitchen</h2>
          <div class="field"><span>Units <small>for ingredients, oven temperatures and the grocery list</small></span>${unitsSeg()}</div>
          <label class="check setting ${settings.planGroceries !== false ? 'on' : ''}"><input type="checkbox" id="plan-groc" ${settings.planGroceries !== false ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span>Add planned meals to the grocery list automatically <small class="muted">taking a meal off the plan takes its ingredients off again</small></span></label>
          <label class="field"><span>Pantry staples <small>always on hand; tucked away on the grocery list</small></span><textarea id="staples" rows="2">${esc(staplesList().join(', '))}</textarea></label>
          <label class="field"><span>Your plates &amp; bowls <small>the plating studio designs with these</small></span><input id="set-plates" value="${esc(settings.plates || '')}" placeholder="11-inch white rimmed plates, shallow pasta bowls, black slate board"></label>
          <div class="row end"><button class="btn small" data-act="kitchen-save">Save kitchen settings</button></div>
        </section>

        <section class="panel" id="set-claude">
          <h2>${icon('i-sparkle')} Claude</h2>
          <p class="small">Powers <b>Ask Claude</b> on every recipe and <b>Snap a photo</b> in Add a recipe. Inside the Claude app it works with no setup. On your own site, paste an Anthropic API key; it stays on this device and is sent only to Anthropic.</p>
          <form data-form="ai" class="gh-form">
            <label class="field"><span>Anthropic API key</span><input name="key" type="password" autocomplete="off" value="${esc(settings.claudeKey)}" placeholder="sk-ant-…"></label>
            <div class="row between"><span class="muted small" id="ai-status">${ai.sample ? 'Connected through the Claude app' : settings.claudeKey ? 'Key saved on this device' : 'Not connected'}</span><button class="btn" type="submit">Save</button></div>
          </form>
        </section>

        <section class="panel" id="set-sync">
          <h2>${icon('i-cloud')} Sync across devices</h2>
          <p class="small">Recipes are saved on this device automatically. To keep your phone, tablet and computer in sync, connect GitHub: the app saves the book to <code>${esc(gh.path)}</code> in your site’s repo, and every device pulls from it. The same file is the book everyone sees on your site.</p>
          <form data-form="gh" class="gh-form">
            <label class="field"><span>GitHub token <small>fine-grained, “Contents: read &amp; write” on this repo only · stays on this device</small></span>
              <input name="token" type="password" autocomplete="off" value="${esc(gh.token)}" placeholder="github_pat_…"></label>
            <div class="field-row">
              <label class="field"><span>Repository</span><input name="repo" value="${esc(gh.repo)}"></label>
              <label class="field"><span>Branch</span><input name="branch" value="${esc(gh.branch)}"></label>
            </div>
            <label class="field"><span>File path</span><input name="path" value="${esc(gh.path)}"></label>
            <label class="check-line"><input type="checkbox" name="auto" ${gh.auto ? 'checked' : ''}> Sync automatically after changes</label>
            <div class="row between">
              <span class="muted small" id="sync-status">${gh.lastSync ? 'Last synced ' + esc(new Date(gh.lastSync).toLocaleString()) : gh.token ? 'Not synced yet' : 'Not connected'}</span>
              <div class="row"><button class="btn" type="submit">Save</button><button class="btn primary" type="button" data-act="sync-now" ${gh.token ? '' : 'disabled'}>${icon('i-refresh')} Sync now</button></div>
            </div>
            <details class="small"><summary>How to make a token</summary>
              <ol><li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate.</li>
              <li>Repository access: <b>Only select repositories</b> → <code>${esc(gh.repo)}</code>.</li>
              <li>Permissions → Repository → <b>Contents: Read and write</b>. Generate, copy, paste above.</li>
              <li>Do the same paste on each device (the token is never uploaded anywhere else).</li></ol>
            </details>
          </form>
        </section>

        <section class="panel" id="set-backup">
          <h2>Backup &amp; export</h2>
          <div class="row wrap-row">
            <button class="btn" data-act="export-json">${icon('i-download')} Backup (.json)</button>
            <button class="btn" data-act="export-md">${icon('i-download')} Recipe book (.md)</button>
            <label class="btn">${icon('i-upload')} Import file<input type="file" accept=".md,.markdown,.txt,.json,.html,.htm,text/*,application/json" data-act="import-file" hidden></label>
          </div>
          <p class="muted small">The Markdown export uses the same format as your original recipe book, so it can be pasted back into a chat or imported here.</p>
        </section>

        <section class="panel">
          <h2>Install on your phone</h2>
          <p class="small"><b>iPhone:</b> open in Safari → Share → <b>Add to Home Screen</b>. <b>Android:</b> Chrome menu → <b>Install app</b>. It opens full-screen, works offline, and (on Android) shows up in the Share menu so you can send recipe links straight to it.</p>
        </section>

        <section class="panel danger-zone" id="set-reset">
          <h2>Reset</h2>
          <div class="row wrap-row">
            <button class="btn" data-act="restore-seed">${icon('i-refresh')} Restore original recipes</button>
            <button class="btn danger" data-act="erase-all">${icon('i-trash')} Erase everything on this device</button>
          </div>
          <p class="muted small">Restore brings back any of the original book’s recipes you deleted, without touching your own.</p>
        </section>
        <section class="panel" id="set-about">
          <h2>About</h2>
          <p class="muted">waynesdays is a personal recipe book. The logos, colours and type are collected in the brand kit.</p>
          <div class="row wrap-row"><a class="btn" href="brand/index.html" target="_blank" rel="noopener">${icon('i-book')} Brand guidelines</a></div>
          ${brandSign()}
        </section>
      </section>`;
    $('#lang').addEventListener('change', (e) => { settings.lang = e.target.value; saveSettings(); toast('Voice language saved'); });
    $('#plan-groc').addEventListener('change', (e) => {
      settings.planGroceries = e.target.checked; saveSettings(); e.target.closest('.check').classList.toggle('on', e.target.checked);
      const n = e.target.checked ? syncPlanGroceries() : 0;
      toast(e.target.checked ? (n ? `Added ingredients for ${n} planned meal${n === 1 ? '' : 's'}` : 'Planned meals will go on the grocery list') : 'Planned meals won’t be added to the list');
    });
  }

  // ======================================================================
  // Meal plan
  // ======================================================================
  const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Dessert', 'Drinks'];
  const defaultMeal = (r) => { const k = catKey(r.category); return k === 'breakfast' ? 'Breakfast' : k === 'baking' ? 'Dessert' : k === 'drinks' ? 'Drinks' : 'Dinner'; };
  const dayLabel = (key, opts) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString(undefined, opts || { weekday: 'long', month: 'short', day: 'numeric' }); };
  const planGrocNote = (day) => (settings.planGroceries !== false && day >= RK.dateKey(new Date()) ? ' · ingredients on your grocery list' : '');
  function planAdd(day, recipeId, meal) {
    const r = store.byId(recipeId); if (!r) return;
    const items = store.planDay(day).concat({ id: uid(), recipeId, meal: meal || defaultMeal(r) });
    items.sort((a, b) => MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal));
    store.setPlanDay(day, items);
  }

  function viewPlan(main) {
    const w = parseInt(route.params.w, 10) || 0;
    const days = RK.weekDays(w);
    const todayKey = RK.dateKey(new Date());
    const keys = days.map(RK.dateKey);
    const count = keys.reduce((a, k) => a + store.planDay(k).filter((it) => store.byId(it.recipeId)).length, 0);
    const title = w === 0 ? 'This week' : w === 1 ? 'Next week' : w === -1 ? 'Last week' : 'Week of ' + days[0].toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
    const range = days[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' – ' + days[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const dayHtml = (d) => {
      const key = RK.dateKey(d);
      const items = store.planDay(key).filter((it) => store.byId(it.recipeId));
      const rs = items.map((it) => store.byId(it.recipeId));
      const sides = RK.suggestSides(rs, store.recipes, 2);
      return `<section class="day ${key === todayKey ? 'today' : ''} ${key < todayKey ? 'past' : ''}">
        <header class="day-head"><span class="dow">${esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</span><b>${d.getDate()}</b>${key === todayKey ? '<span class="today-dot">Today</span>' : ''}</header>
        <ul class="day-items">${items.map((it) => { const r = store.byId(it.recipeId); const m = store.meta(r.id); return `<li class="plan-item" style="--cat:var(--c-${catKey(r.category)})">
          <a href="#/r/${encodeURIComponent(r.id)}"><span class="pi-art">${artHtml(r, m, 'mini')}</span><span class="pi-txt"><small>${esc(it.meal)}</small><b>${esc(r.title)}</b></span></a>
          <button class="icon-btn" data-act="plan-remove" data-day="${key}" data-pid="${esc(it.id)}" aria-label="Remove ${esc(r.title)}">${icon('i-x')}</button></li>`; }).join('')}</ul>
        ${sides.length ? `<div class="pairs"><span class="eyebrow">Pairs well</span>${sides.map((x) => `<button class="pair-chip" data-act="plan-add-direct" data-day="${key}" data-rid="${esc(x.id)}">${icon('i-plus')}${esc(x.title)}</button>`).join('')}</div>` : ''}
        <div class="day-foot"><button class="btn small ghost" data-act="plan-pick" data-day="${key}">${icon('i-plus')} Add</button>
          ${rs.some((r) => r.steps.length) ? `<button class="btn small ghost" data-act="plan-schedule" data-day="${key}">${icon('i-clock')} Timing</button>` : ''}
          ${rs.filter((r) => r.steps.length).length > 1 ? `<a class="btn small ghost" href="#/cook/${rs.map((r) => encodeURIComponent(r.id)).join(',')}">${icon('i-play')} Cook together</a>` : rs.length === 1 && rs[0].steps.length ? `<a class="btn small ghost" href="#/r/${encodeURIComponent(rs[0].id)}/cook">${icon('i-play')} Cook</a>` : ''}</div>
      </section>`;
    };
    main.innerHTML = `
      <section class="wrap plan">
        <header class="page-head">
          <div><p class="eyebrow">Meal plan</p><h1>${esc(title)}</h1><p class="sub">${esc(range)} · ${count ? `${count} dish${count === 1 ? '' : 'es'} planned` : 'Nothing planned yet'}</p></div>
          <div class="week-nav">
            <a class="icon-btn" href="#/plan?w=${w - 1}" aria-label="Previous week">${icon('i-left')}</a>
            ${w !== 0 ? '<a class="btn small ghost" href="#/plan">This week</a>' : ''}
            <a class="icon-btn" href="#/plan?w=${w + 1}" aria-label="Next week">${icon('i-right')}</a>
          </div>
        </header>
        <div class="row wrap-row plan-actions">
          ${settings.planGroceries !== false ? `<a class="btn primary" href="#/groceries">${icon('i-bag')} Grocery list</a><span class="muted small plan-auto">Planned meals add their ingredients to the list automatically.</span>` : `<button class="btn primary" data-act="plan-groceries" data-w="${w}" ${count ? '' : 'disabled'}>${icon('i-bag')} Add week to groceries</button>`}
          <button class="btn ghost" data-act="plan-clear" data-w="${w}" ${count ? '' : 'disabled'}>Clear week</button>
        </div>
        <div class="week">${days.map(dayHtml).join('')}</div>
      </section>`;
    hydratePhotos(main);
  }
  /** Pick a recipe for a given day. */
  function openPlanPicker(day) {
    let meal = 'Dinner';
    const listHtml = (q) => {
      const rs = q.trim() ? search(q).map((x) => x.r) : store.recipes.slice().sort((a, b) => (store.meta(b.id).fav ? 1 : 0) - (store.meta(a.id).fav ? 1 : 0) || a.title.localeCompare(b.title));
      return rs.slice(0, 60).map((r) => `<li><button class="pick-row" data-rid="${esc(r.id)}" style="--cat:var(--c-${catKey(r.category)})">${icon('c-' + catKey(r.category))}<span><b>${esc(r.title)}</b><small>${esc(r.category || '')}${r.time ? ' · ' + esc(r.time.replace(/\s*\(.*\)$/, '')) : ''}</small></span>${store.meta(r.id).fav ? icon('i-heart', 'fav-i') : ''}</button></li>`).join('') || '<li class="muted small">No matches</li>';
    };
    sheet.open({ title: 'Add to ' + dayLabel(day), body: `
      <div class="seg meal-seg" role="radiogroup" aria-label="Meal">${MEALS.map((m) => `<button role="radio" data-meal="${m}" class="${m === meal ? 'on' : ''}" aria-checked="${m === meal}">${m}</button>`).join('')}</div>
      <div class="searchbar small-search">${icon('i-search', 'lead')}<input id="pick-q" type="search" placeholder="Search recipes…" autocomplete="off" autofocus></div>
      <ul class="pick-list">${listHtml('')}</ul>`,
    onMount: (el) => {
      const q = $('#pick-q', el), ul = $('.pick-list', el);
      q.addEventListener('input', debounce(() => { ul.innerHTML = listHtml(q.value); }, 80));
      el.addEventListener('click', (e) => {
        const mb = e.target.closest('[data-meal]');
        if (mb) { meal = mb.dataset.meal; $$('[data-meal]', el).forEach((b) => { b.classList.toggle('on', b === mb); b.setAttribute('aria-checked', b === mb); }); return; }
        const row = e.target.closest('.pick-row');
        if (row) { planAdd(day, row.dataset.rid, meal); sheet.close(true); toast('Added to ' + dayLabel(day, { weekday: 'long' }) + planGrocNote(day), planGrocNote(day) ? { label: 'View list', run: () => go('#/groceries') } : undefined); if (route.name === 'plan') viewPlan($('#main')); else if (route.name === 'book') viewBook($('#main')); }
      });
    } });
  }
  /** Pick a day for a given recipe (from its page). */
  function openPlanDays(r) {
    let meal = defaultMeal(r);
    const start = new Date();
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
    sheet.open({ title: 'Plan ' + r.title, body: `
      <div class="seg meal-seg" role="radiogroup" aria-label="Meal">${MEALS.map((m) => `<button role="radio" data-meal="${m}" class="${m === meal ? 'on' : ''}" aria-checked="${m === meal}">${m}</button>`).join('')}</div>
      <div class="day-pick">${days.map((d, i) => { const key = RK.dateKey(d); const n = store.planDay(key).length; return `<button data-day="${key}"><small>${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : esc(d.toLocaleDateString(undefined, { weekday: 'short' }))}</small><b>${d.getDate()}</b><span>${esc(d.toLocaleDateString(undefined, { month: 'short' }))}${n ? ` · ${n}` : ''}</span></button>`; }).join('')}</div>`,
    onMount: (el) => el.addEventListener('click', (e) => {
      const mb = e.target.closest('[data-meal]');
      if (mb) { meal = mb.dataset.meal; $$('[data-meal]', el).forEach((b) => { b.classList.toggle('on', b === mb); b.setAttribute('aria-checked', b === mb); }); return; }
      const db = e.target.closest('[data-day]');
      if (db) { planAdd(db.dataset.day, r.id, meal); sheet.close(true); toast('Planned for ' + dayLabel(db.dataset.day, { weekday: 'long', month: 'short', day: 'numeric' }) + planGrocNote(db.dataset.day), { label: 'View plan', run: () => go('#/plan') }); }
    }) });
  }
  /** Pick other dishes to cook alongside this one. */
  function openCookWith(r) {
    const others = store.recipes.filter((x) => x.id !== r.id && x.steps.length);
    const sides = RK.suggestSides([r], store.recipes, 3).map((x) => x.id);
    others.sort((a, b) => (sides.includes(b.id) ? 1 : 0) - (sides.includes(a.id) ? 1 : 0) || a.title.localeCompare(b.title));
    sheet.open({ title: 'Cook together', body: `<p class="muted small">Pick the dishes to cook alongside <b>${esc(r.title)}</b>. You’ll get one cooking mode with a tab for each dish, and timers labeled by dish.</p>
      <ul class="pick-list checks">${others.map((x) => `<li><label class="check"><input type="checkbox" value="${esc(x.id)}"><span class="box">${icon('i-check')}</span><span><b>${esc(x.title)}</b>${sides.includes(x.id) ? ' <small class="pairs-tag">pairs well</small>' : ''}</span></label></li>`).join('')}</ul>
      <div class="sheet-foot"><button class="btn primary" data-go>${icon('i-play')} Start cooking</button></div>`,
    onMount: (el) => {
      el.addEventListener('change', (e) => { const c = e.target.closest('.check'); if (c) c.classList.toggle('on', e.target.checked); });
      $('[data-go]', el).addEventListener('click', () => {
        const ids = [r.id].concat($$('input:checked', el).map((c) => c.value));
        sheet.close(true); go('#/cook/' + ids.map(encodeURIComponent).join(','));
      });
    } });
  }

  // ======================================================================
  // Collections
  // ======================================================================
  const colRecipes = (c) => c.recipeIds.map((id) => store.byId(id)).filter(Boolean);
  function colTileHtml(c) {
    const rs = colRecipes(c);
    const pick = rs.filter((r) => r.image).concat(rs.filter((r) => !r.image)).slice(0, 3);
    return `<a class="col-tile" href="#/c/${encodeURIComponent(c.id)}">
      <span class="col-art n${pick.length}">${pick.map((r) => `<span class="col-cell">${tcover(r, pick.length > 1 ? 'mini' : '')}${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`).join('') || icon('i-grid')}</span>
      <span class="col-body"><b>${esc(c.name)}</b><small>${rs.length} recipe${rs.length === 1 ? '' : 's'}</small></span></a>`;
  }
  function collectionsStripHtml() {
    const cs = store.book.collections;
    return `<section class="col-strip" aria-label="Collections">
      <div class="strip-head"><h2>Collections</h2><a class="linkish" href="#/collections">All collections</a></div>
      <div class="col-scroll">${cs.map(colTileHtml).join('')}<button class="col-tile new" data-act="col-new"><span class="col-art">${icon('i-plus')}</span><span class="col-body"><b>New collection</b><small>Group recipes for an occasion</small></span></button></div>
    </section>`;
  }
  function viewCollections(main) {
    main.innerHTML = `<section class="wrap collections">
      <header class="page-head"><div><p class="eyebrow">Collections</p><h1>Menus for every occasion</h1><p class="sub">Group recipes for a holiday, a dinner party or practice runs, with a timeline for the day itself.</p></div>
        <button class="btn primary" data-act="col-new">${icon('i-plus')} New collection</button></header>
      <div class="col-grid">${store.book.collections.map(colTileHtml).join('')}</div>
      ${store.book.collections.length ? '' : '<div class="empty"><p class="empty-title">No collections yet</p></div>'}
    </section>`;
  }
  function viewCollection(main, id) {
    const c = store.byCollection(id);
    if (!c) { main.innerHTML = `<section class="wrap narrow empty"><p class="empty-title">Collection not found</p><a class="btn" href="#/collections">All collections</a></section>`; return; }
    const rs = colRecipes(c);
    const cookable = rs.filter((r) => r.steps.length);
    main.innerHTML = `<section class="wrap collection">
      <nav class="crumbs"><a href="#/collections" class="back">${icon('i-back')} Collections</a></nav>
      <header class="page-head">
        <div><p class="eyebrow">Collection · ${rs.length} recipe${rs.length === 1 ? '' : 's'}</p><h1>${esc(c.name)}</h1>${c.description ? `<p class="sub">${inlineMd(c.description)}</p>` : ''}</div>
        <div class="row wrap-row">
          ${cookable.length > 1 ? `<a class="btn primary" href="#/cook/${cookable.slice(0, 6).map((r) => encodeURIComponent(r.id)).join(',')}">${icon('i-play')} Cook together</a>` : ''}
          ${cookable.length ? `<button class="btn" data-act="col-schedule" data-cid="${esc(c.id)}">${icon('i-clock')} Timing</button>` : ''}
          <button class="btn" data-act="col-groceries" data-cid="${esc(c.id)}" ${rs.length ? '' : 'disabled'}>${icon('i-bag')} Add all to groceries</button>
          <button class="btn" data-act="col-edit" data-cid="${esc(c.id)}">${icon('i-pencil')} Edit</button>
        </div>
      </header>
      <div class="col-layout ${c.timeline ? '' : 'no-tl'}">
        <div>${rs.length ? `<div class="grid">${rs.map((r) => cardHtml({ r })).join('')}</div>` : '<div class="empty"><p>No recipes yet. Open any recipe and choose <b>Add to collection</b> from the ⋯ menu.</p></div>'}
          ${menuDrinksHtml(rs)}</div>
        ${c.timeline ? `<aside class="panel timeline"><h2>Game plan</h2>${blockMd(c.timeline)}</aside>` : `<p class="muted small add-tl"><button class="linkish" data-act="col-edit" data-cid="${esc(c.id)}">Add a day-of timeline</button></p>`}
      </div>
    </section>`;
    hydratePhotos(main);
  }
  function menuDrinksHtml(rs) {
    const rows = rs.map((r) => ({ r, p: RK.pairDrink(r, store.recipes) })).filter((x) => x.p);
    if (!rows.length) return '';
    return `<section class="panel menu-drinks"><h2>The menu, with drinks</h2><ul>${rows.map(({ r, p }) => `<li><a href="#/r/${encodeURIComponent(r.id)}">${esc(r.title)}</a>
      <span><b>${esc(p.cocktail)}</b><small>${esc(p.wine)} · zero-proof: ${esc(p.zero)}${p.book.length ? ` · from your book: ${p.book.map((d) => `<a href="#/r/${encodeURIComponent(d.id)}">${esc(d.title)}</a>`).join(', ')}` : ''}</small></span></li>`).join('')}</ul></section>`;
  }
  function openCollectionEditor(c, presetIds) {
    const isNew = !c;
    c = c ? JSON.parse(JSON.stringify(c)) : { id: '', name: '', description: '', recipeIds: presetIds || [], timeline: '' };
    const rs = colRecipes(c);
    sheet.open({ title: isNew ? 'New collection' : 'Edit collection', wide: true, body: `
      <form class="col-form">
        <label class="field"><span>Name</span><input name="name" required value="${esc(c.name)}" placeholder="e.g. Sunday Supper" autofocus></label>
        <label class="field"><span>Description</span><textarea name="description" rows="2" placeholder="What it’s for">${esc(c.description)}</textarea></label>
        <label class="field"><span>Timeline <small>optional · “Day before:” lines start a section, “-” for each task</small></span>
          <textarea name="timeline" rows="7" placeholder="**Day before**&#10;- Make the dough&#10;&#10;**2 hours out**&#10;- Start the braise">${esc(c.timeline)}</textarea></label>
        ${rs.length ? `<div class="field"><span>Recipes <small>untick to remove</small></span><ul class="pick-list checks">${rs.map((r) => `<li><label class="check on"><input type="checkbox" checked value="${esc(r.id)}"><span class="box">${icon('i-check')}</span><span>${esc(r.title)}</span></label></li>`).join('')}</ul></div>` : ''}
        <div class="sheet-foot">${isNew ? '' : '<button type="button" class="btn ghost danger" data-del>Delete</button>'}<span></span><button class="btn primary" type="submit">${icon('i-check')} Save</button></div>
      </form>`,
    onMount: (el) => {
      const form = $('form', el);
      el.addEventListener('change', (e) => { const ch = e.target.closest('.check'); if (ch) ch.classList.toggle('on', e.target.checked); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('name') || '').trim();
        if (!name) return;
        const keep = new Set($$('.pick-list input:checked', el).map((x) => x.value));
        c.name = name; c.description = String(fd.get('description') || '').trim(); c.timeline = String(fd.get('timeline') || '').trim();
        if (rs.length) c.recipeIds = c.recipeIds.filter((id) => keep.has(id) || !store.byId(id));
        if (isNew) { let base = 'c-' + RB.slugify(name), id = base, n = 2; while (store.byCollection(id)) id = base + '-' + n++; c.id = id; }
        store.saveCollection(c); sheet.close(true);
        toast(isNew ? 'Collection created' : 'Collection saved');
        if (isNew && !presetIds) go('#/c/' + encodeURIComponent(c.id)); else render();
      });
      const del = $('[data-del]', el);
      if (del) del.addEventListener('click', async () => {
        if (!(await ask(`Delete the “${c.name}” collection? The recipes themselves stay in your book.`, { ok: 'Delete', danger: true }))) { openCollectionEditor(store.byCollection(c.id)); return; }
        store.removeCollection(c.id); toast('Collection deleted'); go('#/collections');
      });
    } });
  }
  function openAddToCollection(r) {
    const body = () => `<ul class="pick-list checks">${store.book.collections.map((c) => { const on = c.recipeIds.includes(r.id); return `<li><label class="check ${on ? 'on' : ''}"><input type="checkbox" value="${esc(c.id)}" ${on ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span><b>${esc(c.name)}</b> <small class="muted">${colRecipes(c).length}</small></span></label></li>`; }).join('')}</ul>
      <form class="add-item new-col"><input placeholder="New collection name" aria-label="New collection name"><button class="btn" type="submit">${icon('i-plus')} Create</button></form>`;
    sheet.open({ title: 'Add to collection', body: body(), onMount: (el) => {
      el.addEventListener('change', (e) => {
        const inp = e.target; if (inp.type !== 'checkbox') return;
        const c = JSON.parse(JSON.stringify(store.byCollection(inp.value)));
        c.recipeIds = inp.checked ? c.recipeIds.concat(r.id) : c.recipeIds.filter((id) => id !== r.id);
        store.saveCollection(c); inp.closest('.check').classList.toggle('on', inp.checked);
        toast(inp.checked ? 'Added to ' + c.name : 'Removed from ' + c.name);
      });
      el.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = $('.new-col input', el).value.trim(); if (!name) return;
        let base = 'c-' + RB.slugify(name), id = base, n = 2; while (store.byCollection(id)) id = base + '-' + n++;
        store.saveCollection({ id, name, description: '', recipeIds: [r.id], timeline: '' });
        toast('Added to ' + name); $('.sheet-content', el).innerHTML = body();
      });
    } });
  }

  // ======================================================================
  // What can I make?
  // ======================================================================
  let pantryCommon = null;
  function viewPantry(main) {
    const have = LS.get(K.pantry, []);
    if (!pantryCommon) {
      const freq = new Map();
      store.recipes.forEach((r) => RK.recipeNeeds(r, staplesList()).forEach((raw, name) => { if (name.length < 26) freq.set(name, (freq.get(name) || 0) + 1); }));
      pantryCommon = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).map(([n]) => n);
    }
    const quick = pantryCommon.filter((n) => !have.some((h) => RK.normalizeName(h) === n)).slice(0, 18);
    const results = RK.whatCanIMake(have, store.recipes, staplesList()).slice(0, 30);
    main.innerHTML = `<section class="wrap pantry">
      <header class="page-head"><div><p class="eyebrow">What can I make?</p><h1>Cook from what you have</h1>
        <p class="sub">Add what’s in your fridge and pantry. Recipes are ranked by how little you’d need to buy. Staples like ${esc(staplesList().slice(0, 4).join(', '))} are assumed.</p></div>
        <label class="btn">${icon('i-camera')} Snap your fridge<input type="file" accept="image/*" multiple data-act="pantry-photo" hidden></label></header>
      <p class="status" id="pantry-status" hidden></p>
      <form class="add-item" data-form="pantry">
        <div class="with-mic"><input id="pantry-new" list="pantry-list" placeholder="chicken, rice, limes…" enterkeyhint="done" aria-label="Add an ingredient you have" autocomplete="off">${voice.supported ? `<button type="button" class="icon-btn mic" data-act="dictate" data-target="pantry-new" data-mode="text" aria-label="Dictate">${icon('i-mic')}</button>` : ''}</div>
        <datalist id="pantry-list">${pantryCommon.slice(0, 300).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <button class="btn primary" type="submit">${icon('i-plus')} Add</button>
      </form>
      ${have.length ? `<div class="have"><span class="eyebrow">You have</span>${have.map((h) => `<button class="tag on" data-act="pantry-rm" data-v="${esc(h)}">${esc(h)} ${icon('i-x')}</button>`).join('')}<button class="linkish" data-act="pantry-clear">Clear</button></div>` : ''}
      <div class="have quick"><span class="eyebrow">Common</span>${quick.map((n) => `<button class="tag" data-act="pantry-add" data-v="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>
      ${leftoversHtml(have)}
      ${have.length ? '<h2 class="can-head">From what you have</h2>' : ''}
      ${have.length ? (results.length ? `<ol class="can-make">${results.map((x) => {
        const pct = Math.round((x.have.length / x.total) * 100);
        return `<li class="can-row" style="--cat:var(--c-${catKey(x.recipe.category)})">
          <a class="can-main" href="#/r/${encodeURIComponent(x.recipe.id)}"><span class="can-art">${artHtml(x.recipe, store.meta(x.recipe.id), 'mini')}</span>
            <span class="can-txt"><b>${esc(x.recipe.title)}</b>
            <span class="can-meter"><i style="width:${pct}%"></i></span>
            <small>${x.missing.length ? `Need ${x.missing.length}: ${esc(x.missing.slice(0, 6).join(', '))}${x.missing.length > 6 ? '…' : ''}` : 'You have everything!'}</small></span></a>
          ${x.missing.length ? `<button class="btn small ghost" data-act="pantry-missing" data-id="${esc(x.recipe.id)}">${icon('i-bag')} Add ${x.missing.length} to list</button>` : `<span class="pill">${icon('i-check')} Ready</span>`}
        </li>`; }).join('')}</ol>` : '<div class="empty"><p class="empty-title">No matches yet</p><p>Add a few more ingredients.</p></div>')
      : '<div class="empty"><p>Start by adding a few ingredients, or tap the common ones above.</p></div>'}
    </section>`;
    hydratePhotos(main);
  }
  function leftoversHtml(have) {
    const los = leftovers.list().slice().sort((a, b) => leftovers.daysLeft(a) - leftovers.daysLeft(b));
    const ideas = leftoverIdeas(have);
    return `<section class="leftovers">
      <div class="lo-head"><h2>Leftovers to use up</h2><p class="muted small">Log what’s left and how long it keeps. Recipes that use the most urgent things come first.</p></div>
      <form class="add-item" data-form="leftover"><input id="lo-new" placeholder="2 cups birria broth, half a bunch of cilantro…" aria-label="Leftover" autocomplete="off">
        <select id="lo-days" aria-label="Use within"><option value="0">Use today</option><option value="1">Tomorrow</option><option value="2">2 days</option><option value="3" selected>3 days</option><option value="5">5 days</option><option value="7">A week</option></select>
        <button class="btn" type="submit">${icon('i-plus')} Add</button></form>
      ${los.length ? `<ul class="lo-list">${los.map((x) => { const n = leftovers.daysLeft(x); return `<li class="${n < 0 ? 'past' : n <= 1 ? 'urgent' : ''}"><span>${esc(x.text)}</span><small>${leftovers.label(x)}</small><button class="icon-btn" data-act="lo-rm" data-id="${esc(x.id)}" aria-label="Used it">${icon('i-check')}</button></li>`; }).join('')}</ul>` : ''}
      ${ideas.length ? `<ol class="can-make">${ideas.map((x) => `<li class="can-row" style="--cat:var(--c-${catKey(x.recipe.category)})">
          <a class="can-main" href="#/r/${encodeURIComponent(x.recipe.id)}"><span class="can-art">${artHtml(x.recipe, store.meta(x.recipe.id), 'mini')}</span>
          <span class="can-txt"><b>${esc(x.recipe.title)}</b><small>Uses ${x.uses.map((u) => `<span class="${leftovers.daysLeft(u) <= 1 ? 'urgent-txt' : ''}">${esc(u.text)}</span>`).join(', ')}${x.missing.length ? ` · need ${x.missing.length} more` : ' · you have the rest'}</small></span></a></li>`).join('')}</ol>` : los.length ? '<p class="muted small">No recipes in your book use these yet.</p>' : ''}
    </section>`;
  }
  async function pantryPhoto(files) {
    const st = $('#pantry-status'); if (!st) return;
    st.hidden = false; st.className = 'status'; st.innerHTML = `${icon('i-sparkle')} Claude is looking at your photo…`;
    await ai.init();
    if (!(await ai.imagesOk())) { st.className = 'status error'; st.innerHTML = 'Reading photos needs Claude. Add an Anthropic API key in <a href="#/settings">Settings</a>, or open the book in the Claude app.'; return; }
    try {
      const imgs = await Promise.all(files.map((f) => resizeImage(f, 1568, 0.85)));
      const text = await ai.ask('List the food ingredients you can clearly identify in this photo of a fridge, pantry or counter. Reply with ONLY a JSON array of short, lowercase, generic ingredient names, like ["eggs","whole milk","scallions","cheddar"]. No brands, no quantities, no non-food items.', { images: imgs });
      const list = parseJsonLoose(text);
      if (!Array.isArray(list) || !list.length) throw new Error('Couldn’t make out any ingredients. Try a brighter, closer photo.');
      const clean = list.map((x) => String(x).toLowerCase().trim()).filter((x) => x && x.length < 40);
      const before = LS.get(K.pantry, []);
      pantrySet(before.concat(clean));
      toast(`Added ${clean.filter((x) => !before.includes(x)).length} ingredients from your photo`);
    } catch (e) { st.className = 'status error'; st.textContent = e.message === 'NO_KEY' ? 'Add an Anthropic API key in Settings to read photos.' : e.message; }
  }
  function pantrySet(list) { LS.set(K.pantry, Array.from(new Set(list.map((x) => x.trim()).filter(Boolean)))); viewPantry($('#main')); }

  // ======================================================================
  // Claude: Ask Claude + photo-to-recipe. Uses the Claude app when available, else your API key.
  // ======================================================================
  const ai = {
    sample: null, ready: null,
    init() {
      if (!this.ready) {
        this.ready = (async () => {
          try { if (window.claude && typeof window.claude.use === 'function') this.sample = await window.claude.use('sample'); } catch (e) { this.sample = null; }
          return this.sample;
        })();
      }
      return this.ready;
    },
    available() { return !!(this.sample || settings.claudeKey); },
    async imagesOk() {
      if (this.sample) { try { const l = await this.sample.limits(); if (l && l.images) return true; } catch (e) { /* */ } }
      return !!settings.claudeKey;
    },
    async ask(prompt, opts) {
      opts = opts || {};
      if (this.sample && (!opts.images || await this.imagesOk())) {
        try {
          const res = await this.sample(prompt, { onText: opts.onText ? ({ text }) => opts.onText(text) : undefined, signal: opts.signal, images: opts.images, cache: false });
          return res.text;
        } catch (e) {
          if (e && e.name === 'AbortError') throw e;
          if (e && e.code === 'not_granted') { this.sample = null; if (!settings.claudeKey) throw new Error('Claude access wasn’t allowed for this page.'); }
          else if (e && e.code === 'rate_limited') throw new Error('Claude is busy. Try again in a minute.');
          else throw new Error((e && e.message) || 'Claude is unavailable right now.');
        }
      }
      if (!settings.claudeKey) throw new Error('NO_KEY');
      return this.api(prompt, opts);
    },
    async api(prompt, opts) {
      const content = [];
      for (const b of opts.images || []) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToBase64(await resizeImage(b, 1568, 0.85)) } });
      content.push({ type: 'text', text: prompt });
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: opts.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': settings.claudeKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 8000, thinking: { type: 'adaptive' }, stream: true, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) {
        let msg = 'Claude API error ' + res.status;
        try { const j = await res.json(); msg = (j.error && j.error.message) || msg; } catch (e) { /* */ }
        throw new Error(res.status === 401 ? 'Your API key was rejected. Check it in Settings.' : msg);
      }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '', text = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          let ev; try { ev = JSON.parse(line.slice(5)); } catch (e) { continue; }
          if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') { text += ev.delta.text; if (opts.onText) opts.onText(text); }
          else if (ev.type === 'error') throw new Error((ev.error && ev.error.message) || 'Claude stopped unexpectedly');
        }
      }
      return text;
    },
  };
  const aiSetupHtml = () => `<div class="ai-setup">${icon('i-sparkle')}<p>To ask Claude from your own site, add an Anthropic API key in <a href="#/settings">Settings</a>. It stays on this device. Inside the Claude app this works with no setup.</p></div>`;
  const ASK_CHIPS = ['What can I substitute if I’m missing something?', 'Scale this for 8 people', 'Make it dairy-free', 'How far ahead can I make it?', 'What should I serve with it?', 'How do I take this to restaurant level?'];
  async function openAsk(r, preset) {
    await ai.init();
    let ctl = null, lastQ = '', lastA = '';
    sheet.open({ title: 'Ask Claude', wide: true, cls: 'ask-claude', body: `
      <p class="muted small">About <b>${esc(r.title)}</b>. Claude sees the full recipe and your notes.</p>
      ${ai.available() ? '' : aiSetupHtml()}
      <div class="ask-chips">${ASK_CHIPS.map((q) => `<button class="tag" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form class="ask-form"><textarea rows="2" placeholder="Ask anything: swaps, timing, fixing a mistake…" aria-label="Your question" autofocus></textarea><button class="btn primary" type="submit">${icon('i-sparkle')} Ask</button></form>
      <div class="ask-answer" aria-live="polite" hidden></div>
      <div class="row end ask-after" hidden><button class="btn small ghost" data-copy>${icon('i-copy')} Copy</button><button class="btn small" data-save>${icon('i-pencil')} Save to my notes</button></div>`,
    onClose: () => { if (ctl) ctl.abort(); },
    onMount: (el) => {
      const ta = $('textarea', el), out = $('.ask-answer', el), after = $('.ask-after', el), btn = $('.ask-form button', el);
      const run = async (q) => {
        if (!q.trim()) return;
        if (ctl) ctl.abort();
        ctl = new AbortController();
        lastQ = q; lastA = '';
        out.hidden = false; after.hidden = true; out.innerHTML = '<p class="muted thinking">Thinking…</p>'; btn.disabled = true;
        const m = store.meta(r.id);
        const prompt = `You are a warm, precise professional chef helping a home cook with one recipe from their personal recipe book.
Answer the question below about this recipe. Be concise: under about 180 words unless they ask for a full rewritten ingredient list or method. Use short markdown: a sentence or two, then bullet points with **bold** key amounts or times. Use ${settings.units === 'metric' ? 'metric units and °C' : settings.units === 'us' ? 'US units and °F' : 'the same units the recipe uses'}. If the question isn't about cooking, steer back to the recipe.

RECIPE
${RB.toMarkdown(r)}
${m.notes ? '\nTHEIR NOTES\n' + m.notes + '\n' : ''}
QUESTION
${q}`;
        try {
          lastA = await ai.ask(prompt, { signal: ctl.signal, onText: (t) => { out.innerHTML = blockMd(t); } });
          out.innerHTML = blockMd(lastA) || '<p class="muted">No answer came back.</p>';
          after.hidden = !lastA;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          out.innerHTML = e.message === 'NO_KEY' ? aiSetupHtml() : `<p class="error-text">${esc(e.message || 'Something went wrong')}</p>`;
        } finally { btn.disabled = false; }
      };
      $('.ask-form', el).addEventListener('submit', (e) => { e.preventDefault(); run(ta.value); });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(ta.value); } });
      $$('[data-q]', el).forEach((b) => b.addEventListener('click', () => { ta.value = b.dataset.q; run(b.dataset.q); }));
      if (preset && ai.available()) { ta.value = preset; run(preset); }
      $('[data-copy]', el).addEventListener('click', () => copyText(lastA, 'Answer copied'));
      $('[data-save]', el).addEventListener('click', () => {
        const m = store.meta(r.id);
        const add = `Asked Claude: ${lastQ}\n${RB.stripMd(lastA).replace(/\n{3,}/g, '\n\n')}`;
        store.setMeta(r.id, { notes: (m.notes ? m.notes.replace(/\s+$/, '') + '\n\n' : '') + add });
        toast('Saved to your notes'); const n = $('#my-notes'); if (n) n.value = store.meta(r.id).notes;
        $('[data-save]', el).disabled = true;
      });
    } });
  }
  async function photoToRecipe(files) {
    const main = $('#main');
    await ai.init();
    const imgs = await Promise.all(files.map((f) => resizeImage(f, 1568, 0.85)));
    const thumbs = imgs.map((b) => URL.createObjectURL(b));
    main.innerHTML = `<section class="wrap narrow photo-import">
      <nav class="crumbs"><a href="#/add" class="back">${icon('i-back')} Add a recipe</a></nav>
      <h1>Reading your photo${files.length > 1 ? 's' : ''}</h1>
      <div class="photo-thumbs">${thumbs.map((u) => `<img src="${u}" alt="">`).join('')}</div>
      <p class="status" id="photo-status">${icon('i-sparkle')} Claude is transcribing the recipe…</p>
      <pre class="photo-stream" id="photo-stream"></pre>
    </section>`;
    const st = $('#photo-status'), stream = $('#photo-stream');
    if (!(await ai.imagesOk())) {
      st.className = 'status error';
      st.innerHTML = ai.sample ? 'Photo reading isn’t available in this view. Open your book on your site with an API key, or paste the recipe text instead.' : 'Photo reading needs Claude. Add an Anthropic API key in <a href="#/settings">Settings</a>, or open the book in the Claude app.';
      return;
    }
    const prompt = `Transcribe the recipe in ${files.length > 1 ? 'these photos (they may be pages of one recipe)' : 'this photo'} for my recipe book. Keep the original quantities, wording and order; fix obvious typos. Leave out sections the photo doesn't have. If it contains several recipes, give each its own "## " section.

${CLAUDE_PROMPT}`;
    try {
      const text = await ai.ask(prompt, { images: imgs, onText: (t) => { stream.textContent = t; stream.scrollTop = stream.scrollHeight; } });
      const list = RB.parseText(text).filter((r) => r.ingredients.length || r.steps.length);
      if (!list.length) throw new Error('Couldn’t find a recipe in that photo. Try a sharper, closer shot.');
      st.innerHTML = `${icon('i-check')} Got it`;
      handleParsed(list);
    } catch (e) {
      st.className = 'status error';
      st.innerHTML = e.message === 'NO_KEY' ? 'Photo reading needs Claude. Add an Anthropic API key in <a href="#/settings">Settings</a>.' : esc(e.message || 'Something went wrong');
    }
  }

  // ======================================================================
  // Share a recipe: card image, clean text or a standalone web page
  // ======================================================================
  /** Recipe as plain text. mode: full | ingredients | short. note goes on top. */
  function shareText(r, mode, note) {
    mode = mode || 'full';
    const f = getScale(r.id);
    const lines = [];
    if (note && note.trim()) lines.push(note.trim(), '');
    lines.push(r.title.toUpperCase());
    if (mode !== 'ingredients' && r.description) lines.push(RB.stripMd(r.description));
    const facts = [r.time, f !== 1 ? (r.yield ? r.yield + ' (×' + (+f.toFixed(2)) + ')' : '×' + (+f.toFixed(2)) + ' batch') : r.yield].filter(Boolean).join(' · ');
    if (facts) lines.push(facts);
    if (mode !== 'short' && r.ingredients.length) {
      lines.push('', 'INGREDIENTS');
      r.ingredients.forEach((g) => { if (g.name) lines.push(g.name + ':'); g.items.forEach((it) => lines.push('• ' + RB.stripMd(ingText(it, f)))); });
    }
    if (mode === 'full' && r.steps.length) {
      lines.push('', 'METHOD'); let n = 0;
      r.steps.forEach((g) => { if (g.name) lines.push(g.name + ':'); g.items.forEach((s) => lines.push(++n + '. ' + RB.stripMd(stepText(s)))); });
    }
    if (mode === 'full' && r.notes.length) { lines.push('', 'NOTES'); r.notes.forEach((x) => lines.push('• ' + RB.stripMd(x))); }
    if (mode !== 'ingredients' && r.sources.length) lines.push('', 'Source: ' + r.sources.map((x) => x.url).join(' '));
    lines.push('', '— from waynesdays');
    return lines.join('\n');
  }
  function recipePage(r) {
    const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
    const ld = { '@context': 'https://schema.org', '@type': 'Recipe', name: r.title, description: RB.stripMd(r.description || ''), recipeCategory: r.category, keywords: r.tags.join(', '),
      recipeYield: r.yield || undefined, image: r.image && !/^data:/.test(r.image) ? abs(r.image) : undefined,
      recipeIngredient: r.ingredients.flatMap((g) => g.items.map((x) => RB.stripMd(x))),
      recipeInstructions: r.steps.map((g) => (g.name ? { '@type': 'HowToSection', name: g.name, itemListElement: g.items.map((t) => ({ '@type': 'HowToStep', text: RB.stripMd(t) })) } : g.items.map((t) => ({ '@type': 'HowToStep', text: RB.stripMd(t) })))).flat() };
    const md = RB.toMarkdown(r).replace(/<\/script/gi, '<\\/script');
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(r.title)}</title>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="text/markdown" id="wrb-recipe">${md}</script>
<style>
:root{--bg:#f8f5ee;--ink:#141714;--ink2:#4a4d46;--ink3:#8a8577;--line:#e6dfd0;--accent:#9a7744;--green:#1d3a2c}
@media (prefers-color-scheme:dark){:root{--bg:#0f1a14;--ink:#f1ebdd;--ink2:#c6bfad;--ink3:#8a8a78;--line:#22332a;--accent:#d2b07a;--green:#f1ebdd}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:300 17px/1.65 'Jost','Avenir Next',system-ui,sans-serif}
article{max-width:760px;margin:0 auto;padding:48px 20px 64px}img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:6px;margin-bottom:28px}
.eyebrow{font:500 .7rem/1.4 'Jost',system-ui,sans-serif;letter-spacing:.24em;text-transform:lowercase;color:var(--accent)}
h1,h2,h3{font-family:'Cormorant Garamond','EB Garamond',Garamond,Georgia,serif;font-weight:500;line-height:1.05;margin:.2em 0;color:var(--green)}h1{font-size:clamp(2.4rem,6.4vw,3.8rem)}
h2{font-style:italic;font-weight:400;font-size:1.7rem;border-bottom:1px solid var(--ink);padding-bottom:10px;margin-top:40px}h3{font-size:1.1rem;margin-top:20px}
.lede{color:var(--ink2);font-size:1.1rem}.facts{color:var(--ink3);font-size:.85rem;letter-spacing:.14em;text-transform:uppercase}
ul,ol{padding-left:1.2em}li{margin:.45em 0}ul li::marker{color:var(--accent)}ol li::marker{font-family:Georgia,serif;color:var(--accent)}
footer{border-top:1px solid var(--line);margin-top:48px;padding-top:16px;color:var(--ink3);font-size:.8rem;letter-spacing:.14em}
footer b{font:500 1.3rem/1 'Cormorant Garamond',Garamond,Georgia,serif;letter-spacing:0;color:var(--green);margin-right:8px}
a{color:inherit}
</style></head><body><article>
${r.image && !/^data:/.test(r.image) ? `<img src="${esc(abs(r.image))}" alt="">` : ''}
<p class="eyebrow">${esc(r.category || 'Recipe')}</p>
<h1>${esc(r.title)}</h1>
${r.description ? `<p class="lede">${inlineMd(r.description)}</p>` : ''}
${r.time || r.yield ? `<p class="facts">${[r.time, r.yield].filter(Boolean).map(esc).join(' · ')}</p>` : ''}
${r.ingredients.length ? `<h2>Ingredients</h2>${r.ingredients.map((g) => `${g.name ? `<h3>${esc(g.name)}</h3>` : ''}<ul>${g.items.map((it) => `<li>${inlineMd(it)}</li>`).join('')}</ul>`).join('')}` : ''}
${r.steps.length ? `<h2>Method</h2>${r.steps.map((g) => `${g.name ? `<h3>${esc(g.name)}</h3>` : ''}<ol>${g.items.map((it) => `<li>${inlineMd(it)}</li>`).join('')}</ol>`).join('')}` : ''}
${r.notes.length ? `<h2>Notes</h2><ul>${r.notes.map((n) => `<li>${inlineMd(n)}</li>`).join('')}</ul>` : ''}
${r.extras.map((e) => `<h2>${esc(e.title)}</h2>${blockMd(e.body)}`).join('')}
${r.sources.length ? `<p class="facts">Source: ${r.sources.map((x) => `<a href="${esc(x.url)}">${esc(x.label || RB.hostLabel(x.url))}</a>`).join(' · ')}</p>` : ''}
<footer><b>waynesdays</b> import this file into the app to save it</footer>
</article></body></html>
`;
  }
  // ---- brand art for exported images ----
  const BRAND = { green: '#1d3a2c', cream: '#f1ebdd', brass: '#b08d57', brassText: '#9a7744', ink: '#141714', ink2: '#4a4d46', stone: '#8a8577',
    serif: '"Cormorant Garamond", "EB Garamond", Garamond, Georgia, serif', sans: 'Jost, "Avenir Next", system-ui, sans-serif' };
  const brandArtCache = {};
  /** One of the outlined logo SVGs from the brand kit, as an Image (null if it can't load). */
  function brandArt(name) {
    if (!brandArtCache[name]) brandArtCache[name] = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = 'brand/logos/svg/waynesdays-' + name + '.svg'; });
    return brandArtCache[name];
  }
  /** The tab: a fine rule from x0 to x1 that ends in five brass stripes. */
  function drawTab(x, x0, x1, y, rule) {
    const sw = 13, gap = 13;
    x.fillStyle = rule; x.fillRect(x0, y - 0.75, x1 - x0 - (gap * 4 + sw) - 16, 1.5);
    x.strokeStyle = BRAND.brass; x.lineWidth = 3.2; x.beginPath();
    for (let i = 0; i < 5; i++) { const sx = x1 - (gap * 4 + sw) + i * gap; x.moveTo(sx, y + 9); x.lineTo(sx + sw - 2, y - 11); }
    x.stroke();
  }
  async function drawSignature(x, left, bottom, h, variant) {
    const im = await brandArt('wordmark-signed-' + (variant || 'green'));
    if (im) { const w = h * (im.naturalWidth || im.width) / (im.naturalHeight || im.height); x.drawImage(im, left, bottom - h, w, h); return; }
    x.fillStyle = BRAND.green; x.font = `500 ${Math.round(h * 0.7)}px ${BRAND.serif}`; x.fillText('waynesdays', left, bottom - h * 0.3);
  }
  const CARD_SIZES = { story: { W: 1080, H: 1920, ih: 900, label: 'Story', hint: '9:16' }, post: { W: 1080, H: 1350, ih: 600, label: 'Post', hint: '4:5' }, square: { W: 1080, H: 1080, ih: 470, label: 'Square', hint: '1:1' } };
  /** Story slides (1080×1920), made for someone tapping through on Instagram or TikTok: a full-bleed cover,
      what you need, the steps a few at a time in big type, and a closing slide. Text stays inside the
      apps' safe zone (clear of the top 250px and bottom 340px, where their buttons sit). */
  async function storySlides(r, opts) {
    const W = 1080, H = 1920, P = 96, TOP = 270, BOT = H - 360;
    const full = opts.length === 'full';
    const dark = opts.look === 'green';
    const { serif, sans } = BRAND;
    const C = dark ? { bg: BRAND.green, title: BRAND.cream, eyebrow: '#d2b07a', text: BRAND.cream, soft: '#c6bfad', rule: BRAND.cream, accent: '#d2b07a', chip: 'rgba(210,176,122,.16)' }
      : { bg: BRAND.cream, title: BRAND.green, eyebrow: BRAND.brassText, text: BRAND.ink, soft: BRAND.ink2, rule: BRAND.green, accent: BRAND.brass, chip: 'rgba(176,141,87,.14)' };
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* */ }
    const m = store.meta(r.id);
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    let img = null;
    if (m.cover) { const u = await photos.url(m.cover, 'full'); if (u) img = await load(u); }
    if (!img && r.image && !m.hideImage) { try { if (new URL(r.image, location.href).origin === location.origin) img = await load(r.image); } catch (e) { /* */ } }
    const title = r.title.replace(/\s*\(.*\)$/, '');
    const f = getScale(r.id);
    const words = (t) => String(t).split(/\s+/).filter(Boolean).length;
    const wrap = (x, text, font, maxW) => { x.font = font; const out = []; let cur = ''; String(text).split(/\s+/).forEach((w) => { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }); if (cur) out.push(cur); return out; };
    const spaced = (x, t, px, y, size, color, align) => { x.fillStyle = color; x.font = `500 ${size}px ${sans}`; if ('letterSpacing' in x) x.letterSpacing = Math.round(size * 0.24) + 'px'; x.textAlign = align || 'left'; x.fillText(t, px, y); if ('letterSpacing' in x) x.letterSpacing = '0px'; x.textAlign = 'left'; };
    const slides = [];
    const slide = (bg, readMs) => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.readMs = readMs || 4000; const x = c.getContext('2d'); x.fillStyle = bg || C.bg; x.fillRect(0, 0, W, H); slides.push(c); return x; };
    const heading = (x, eyebrow, big) => {
      spaced(x, eyebrow, P, TOP + 10, 26, C.eyebrow);
      x.fillStyle = C.title; x.font = `500 ${big ? 92 : 64}px ${serif}`;
      const lh = big ? 96 : 78;
      const tl = wrap(x, big || title, x.font, W - P * 2).slice(0, 2); tl.forEach((ln, i) => x.fillText(ln, P, TOP + (big ? 110 : 92) + i * lh));
      const y = TOP + (big ? 110 : 92) + (tl.length - 1) * lh + 46; drawTab(x, P, W - P, y, C.rule); return y + 76;
    };
    // a step's bold lead ("Marinate:") and the rest
    const parseStep = (raw) => {
      const t = stepText(raw);
      const mm = t.match(/^\s*\*\*([^*]+?):?\*\*:?\s*/);
      const label = mm ? mm[1].trim() : '';
      const body = RB.stripMd(mm ? t.slice(mm[0].length) : t).trim();
      const tm = body.match(/(\d+(?:\s*(?:to|-|–)\s*\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i);
      const temp = body.match(/(\d{3})\s*°\s*([FC])/);
      return { label, body, time: tm ? tm[1].replace(/\s*(?:-|–)\s*/, ' to ') + ' ' + tm[2].replace(/^(sec|min|hr|hour)\w*$/i, (w) => ({ s: 'sec', m: 'min', h: 'hr' })[w[0].toLowerCase()] || w) : '', temp: temp ? temp[1] + '°' + temp[2] : '' };
    };
    const clock = (x, cx, cy, rr, color) => { x.strokeStyle = color; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, rr, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - rr * 0.6); x.moveTo(cx, cy); x.lineTo(cx + rr * 0.45, cy + rr * 0.2); x.stroke(); };
    const chip = (x, px, y, text) => {
      x.font = `500 32px ${sans}`; const w = x.measureText(text).width + 90;
      x.fillStyle = C.chip; x.beginPath(); if (x.roundRect) x.roundRect(px, y - 38, w, 56, 28); else x.rect(px, y - 38, w, 56); x.fill();
      clock(x, px + 34, y - 10, 13, C.accent); x.fillStyle = C.title; x.fillText(text, px + 62, y);
      return w;
    };
    // an ingredient line with its quantity in bold
    const qtyRe = /^((?:about |juice of |zest of )?[\d½⅓⅔¼¾⅛⅜⅝⅞][\d\s./½⅓⅔¼¾⅛⅜⅝⅞]*(?:\s*(?:to|-|–)\s*[\d./½⅓⅔¼¾⅛⅜⅝⅞]+)?\s*(?:\(\d+[^)]*\)\s*)?(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g|kg|ml|l|inch(?:es)?|cans?|cloves?|sticks?|pieces?|heads?|bunch|slices?|large|medium|small)?\b)/i;
    const ingLine = (x, text, px, y, size, maxW) => {
      const lines = wrap(x, text, `400 ${size}px ${sans}`, maxW);
      lines.forEach((ln, k) => {
        const q = k === 0 && ln.match(qtyRe);
        if (q) { x.fillStyle = C.title; x.font = `600 ${size}px ${sans}`; x.fillText(q[1], px, y); const qw = x.measureText(q[1]).width; x.fillStyle = C.text; x.font = `400 ${size}px ${sans}`; x.fillText(ln.slice(q[1].length), px + qw, y); }
        else { x.fillStyle = C.text; x.font = `400 ${size}px ${sans}`; x.fillText(ln, px, y + k * size * 1.3); }
      });
      return lines.length;
    };
    const nIng = r.ingredients.reduce((a, g) => a + g.items.length, 0);
    const allSteps = [];
    r.steps.forEach((g) => g.items.forEach((t) => allSteps.push(parseStep(t))));

    // 1. cover: full-bleed photo, title over a soft gradient
    {
      const x = slide(BRAND.green, 3500);
      if (img) {
        const k = Math.max(W / img.width, H / img.height), dw = img.width * k, dh = img.height * k;
        x.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        const g = x.createLinearGradient(0, H * 0.34, 0, H);
        g.addColorStop(0, 'rgba(12,22,17,0)'); g.addColorStop(0.5, 'rgba(12,22,17,.7)'); g.addColorStop(1, 'rgba(12,22,17,.93)');
        x.fillStyle = g; x.fillRect(0, 0, W, H);
      } else {
        x.strokeStyle = 'rgba(210,176,122,.5)'; x.lineWidth = 2; x.strokeRect(P / 2, TOP - 60, W - P, BOT - TOP + 160);
        const seal = await brandArt('monogram-cream'); if (seal) x.drawImage(seal, W / 2 - 90, TOP + 120, 180, 180);
      }
      const lines = wrap(x, title, `500 116px ${serif}`, W - P * 2).slice(0, 4);
      const noteLines = opts.note ? wrap(x, '“' + opts.note.trim() + '”', `italic 500 46px ${serif}`, W - P * 2).slice(0, 3) : [];
      const time = r.time && r.time.replace(/\s*\(.*\)$/, '');
      const facts = [time, f !== 1 ? (r.yield ? r.yield + ' ×' + (+f.toFixed(2)) : '×' + (+f.toFixed(2))) : r.yield].filter(Boolean).join('  ·  ');
      const counts = [nIng ? nIng + ' ingredients' : '', allSteps.length ? allSteps.length + ' steps' : ''].filter(Boolean).join('  ·  ');
      const factLines = facts ? wrap(x, facts, `500 38px ${sans}`, W - P * 2).slice(0, 2) : [];
      let h = lines.length * 116 + factLines.length * 50 + (factLines.length ? 14 : 0) + (counts ? 52 : 0) + (noteLines.length ? 40 + noteLines.length * 60 : 0);
      let y = BOT - h;
      spaced(x, String(r.category || 'recipe').toLowerCase(), P, y - 6, 28, '#d2b07a');
      x.fillStyle = '#f7f2e8'; x.font = `500 116px ${serif}`; lines.forEach((ln, i) => x.fillText(ln, P, y + 104 + i * 116));
      y += 104 + (lines.length - 1) * 116;
      if (factLines.length) { y += 14; x.fillStyle = '#ece5d4'; x.font = `500 38px ${sans}`; factLines.forEach((ln) => { y += 50; x.fillText(ln, P, y); }); }
      if (counts) { y += 52; x.fillStyle = '#cfc6b2'; x.font = `400 32px ${sans}`; x.fillText(counts, P, y); }
      if (noteLines.length) { y += 40; x.fillStyle = '#f7f2e8'; x.font = `italic 500 46px ${serif}`; noteLines.forEach((ln) => { y += 60; x.fillText(ln, P, y); }); }
      spaced(x, 'tap for the recipe  →', W - P, BOT + 80, 24, '#d2b07a', 'right');
    }
    // 2. what you need: one slide if it fits (two columns for long lists), more only in full mode
    if (opts.ingredients && r.ingredients.length) {
      const items = [];
      r.ingredients.forEach((g) => { if (g.name && r.ingredients.length > 1) items.push({ head: g.name }); g.items.forEach((it) => items.push({ text: RB.stripMd(ingText(it, f)) })); });
      const oneCol = items.length <= 15, size = oneCol ? 42 : items.length <= 26 ? 34 : 30;
      const colW = oneCol ? W - P * 2 : (W - P * 2 - 40) / 2;
      let x = null, y = 0, cont = false, col = 0, top = 0;
      const start = () => { x = slide(C.bg, 4000); y = top = heading(x, cont ? 'what you need, continued' : `what you need · ${nIng}`); cont = true; col = 0; };
      start();
      for (const it of items) {
        const px = P + col * (colW + 40);
        if (it.head) {
          const hl = wrap(x, it.head, `italic 500 ${size}px ${serif}`, colW).slice(0, 2);
          if (y + size * 1.3 * hl.length + size * 0.3 > BOT) { if (!oneCol && col === 0) { col = 1; y = top; } else start(); }
          x.fillStyle = C.eyebrow; x.font = `italic 500 ${size}px ${serif}`; hl.forEach((ln, k) => x.fillText(ln, P + col * (colW + 40), y + 4 + k * size * 1.2)); y += size * 1.2 * (hl.length - 1) + size * 1.55; continue;
        }
        const n = wrap(x, it.text, `400 ${size}px ${sans}`, colW - 36).length;
        if (y + n * size * 1.3 > BOT) { if (!oneCol && col === 0) { col = 1; y = top; } else start(); }
        const qx = P + col * (colW + 40);
        x.fillStyle = C.accent; x.beginPath(); x.arc(qx + 8, y - size * 0.3, 6, 0, Math.PI * 2); x.fill();
        ingLine(x, it.text, qx + 34, y, size, colW - 36);
        y += n * size * 1.3 + size * 0.36;
      }
      slides[slides.length - 1].readMs = 3000 + items.length * 330;
    }
    // 3. the method
    if (opts.method && allSteps.length) {
      if (!full) {
        // highlights: how it comes together, each step as a headline
        let x = null, y = 0, n = 0;
        const start = () => { x = slide(C.bg, 4500); y = heading(x, 'how it comes together', 'The steps'); };
        start();
        for (const st of allSteps) {
          n++;
          const head = st.label || st.body.split(/(?<=[.;])\s/)[0].replace(/[.;]$/, '');
          const hl = wrap(x, head, `500 48px ${serif}`, W - P * 2 - 120 - (st.time ? 0 : 0)).slice(0, 2);
          const need = hl.length * 58 + (st.time || st.temp ? 64 : 0) + 34;
          if (y + need > BOT) start();
          x.fillStyle = C.accent; x.font = `500 64px ${serif}`; x.fillText(String(n), P, y + 8);
          x.fillStyle = C.title; x.font = `500 48px ${serif}`; hl.forEach((ln, k) => x.fillText(ln, P + 96, y + k * 58));
          y += (hl.length - 1) * 58;
          if (st.time || st.temp) { y += 64; chip(x, P + 96, y, [st.temp, st.time].filter(Boolean).join(' · ')); }
          y += 70;
        }
        slides.slice(-1)[0].readMs = 2500 + allSteps.length * 700;
      } else {
        // every step, in full: the label as a headline with its timer, then the whole instruction.
        // Measure first, then spread the steps evenly over the slides they need.
        const IND = 100, TW = W - P * 2 - IND;
        const probe = document.createElement('canvas').getContext('2d');
        const laid = allSteps.map((st) => {
          const tag = [st.temp, st.time].filter(Boolean).join(' · ');
          probe.font = `500 32px ${sans}`; const chipW = tag ? probe.measureText(tag).width + 110 : 0;
          const hl = st.label ? wrap(probe, st.label, `500 50px ${serif}`, TW - chipW) : [];
          const bl = wrap(probe, st.body, `400 40px ${sans}`, TW);
          return { st, tag, hl, bl, h: hl.length * 58 + (hl.length ? 4 : 0) + (tag && !hl.length ? 66 : 0) + bl.length * 52 + 54 };
        });
        const cap = BOT - (TOP + 92 + 46 + 76) + 54;
        const pack = (limit) => { const pages = [[]]; let used = 0; laid.forEach((l) => { if (pages[pages.length - 1].length && used + l.h > limit) { pages.push([]); used = 0; } pages[pages.length - 1].push(l); used += l.h; }); return pages; };
        const k = pack(cap).length;
        const total = laid.reduce((a, l) => a + l.h, 0);
        let pages = pack(cap);
        for (let lim = Math.ceil(total / k); lim <= cap; lim += 20) { const p2 = pack(lim); if (p2.length === k) { pages = p2; break; } }
        let n = 0;
        pages.forEach((group) => {
          const x = slide(C.bg);
          let y = heading(x, ' ');
          const first = n + 1;
          let wordsOn = 0;
          group.forEach(({ st, tag, hl, bl }) => {
            n++; wordsOn += words(st.body);
            x.fillStyle = C.accent; x.font = `500 84px ${serif}`; x.fillText(String(n), P, y + 40);
            let yy = y;
            if (hl.length) {
              x.fillStyle = C.title; x.font = `500 50px ${serif}`; hl.forEach((ln) => { x.fillText(ln, P + IND, yy); yy += 58; });
              if (tag) { x.font = `500 50px ${serif}`; chip(x, P + IND + x.measureText(hl[hl.length - 1]).width + 24, yy - 58 - 2, tag); }
              yy += 4;
            } else if (tag) { chip(x, P + IND, yy + 4, tag); yy += 66; }
            x.fillStyle = C.text; x.font = `400 40px ${sans}`; bl.forEach((ln) => { x.fillText(ln, P + IND, yy); yy += 52; });
            y = yy + 54;
          });
          spaced(x, first === n ? `step ${n} of ${allSteps.length}` : `steps ${first}–${n} of ${allSteps.length}`, P, TOP + 10, 26, C.eyebrow);
          slides[slides.length - 1].readMs = Math.min(12000, Math.max(4000, 2000 + wordsOn * 230));
        });
      }
    }
    // 4. close
    {
      const x = slide(BRAND.green, 3000);
      const seal = await brandArt('seal-cream');
      if (seal) { const s2 = 400; x.drawImage(seal, (W - s2) / 2, H / 2 - 430, s2, s2 * (seal.naturalHeight || seal.height) / (seal.naturalWidth || seal.width)); }
      x.textAlign = 'center';
      x.fillStyle = '#f7f2e8'; x.font = `500 88px ${serif}`;
      x.fillText('Your turn', W / 2, H / 2 + 110);
      x.fillStyle = '#d2b07a'; x.font = `italic 500 50px ${serif}`;
      wrap(x, title, x.font, W - P * 2).slice(0, 2).forEach((ln, i) => x.fillText(ln, W / 2, H / 2 + 200 + i * 62));
      x.fillStyle = '#cfc6b2'; x.font = `400 34px ${sans}`;
      wrap(x, full ? 'Screenshot the ingredients for your shopping trip.' : 'Screenshot the ingredients, and ask me for the full recipe.', x.font, W - P * 2 - 80).forEach((ln, i) => x.fillText(ln, W / 2, H / 2 + 360 + i * 46));
      x.textAlign = 'left';
      spaced(x, 'from waynesdays', W / 2, BOT + 60, 26, '#c6bfad', 'center');
    }
    slides.forEach((c, i) => { if (i === 0 || i === slides.length - 1) return; spaced(c.getContext('2d'), `${i + 1} / ${slides.length}`, W - P, BOT + 80, 22, C.soft, 'right'); });
    return { canvases: slides, blobs: await Promise.all(slides.map((c) => new Promise((res) => c.toBlob(res, 'image/png')))) };
  }
  /** The story slides as a short video (MP4 where the browser can record it, else WebM), with gentle crossfades
      and a slow push-in on the cover. Recorded in real time, so it takes about as long as it plays. */
  async function storyVideo(canvases, onProgress) {
    const W = 1080, H = 1920, fps = 30;
    const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const type = types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error('NO_VIDEO');
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const durs = canvases.map((c) => c.readMs || 4000);
    const fade = 450, total = durs.reduce((a, b) => a + b, 0);
    const stream = c.captureStream(fps);
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 });
    const chunks = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((res) => { rec.onstop = res; });
    const frame = (t) => {
      let acc = 0, i = 0; while (i < durs.length - 1 && t >= acc + durs[i]) { acc += durs[i]; i++; }
      const local = t - acc;
      const drawAt = (k, a, zoom) => { x.globalAlpha = a; const z = zoom || 1; const dw = W * z, dh = H * z; x.drawImage(canvases[k], (W - dw) / 2, (H - dh) / 2, dw, dh); };
      x.globalAlpha = 1; x.fillStyle = '#0f1a14'; x.fillRect(0, 0, W, H);
      drawAt(i, 1, i === 0 ? 1 + 0.05 * Math.min(1, local / durs[0]) : 1);
      if (local > durs[i] - fade && i < durs.length - 1) drawAt(i + 1, (local - (durs[i] - fade)) / fade, 1);
      x.globalAlpha = 1;
    };
    rec.start(250);
    const t0 = performance.now();
    await new Promise((res) => {
      const tick = () => { const t = performance.now() - t0; frame(Math.min(t, total - 1)); if (onProgress) onProgress(Math.min(1, t / total)); if (t >= total) res(); else requestAnimationFrame(tick); };
      tick();
    });
    rec.stop(); await done; stream.getTracks().forEach((tr) => tr.stop());
    return { blob: new Blob(chunks, { type: type.split(';')[0] }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
  }
  /** Shareable recipe cards: the cover card (photo, title, ingredients), then method pages with every step.
      opts: size (post | story | square), look (cream | green), ingredients (bool), method (bool), note. Returns PNG blobs. */
  async function cardImages(r, opts) {
    opts = Object.assign({ size: 'post', look: 'cream', ingredients: true, method: true, note: '' }, opts || {});
    if (opts.size === 'story') { const st = await storySlides(r, opts); lastStoryCanvases = st.canvases; return st.blobs; }
    const S = CARD_SIZES[opts.size] || CARD_SIZES.post;
    const W = S.W, H = S.H, P = 84;
    const dark = opts.look === 'green';
    const C = dark ? { bg: BRAND.green, title: BRAND.cream, eyebrow: '#d2b07a', facts: '#c6bfad', text: BRAND.cream, rule: BRAND.cream, bullet: '#d2b07a', more: '#a9a28f' }
      : { bg: BRAND.cream, title: BRAND.green, eyebrow: BRAND.brassText, facts: BRAND.ink2, text: BRAND.ink, rule: BRAND.green, bullet: BRAND.brass, more: BRAND.stone };
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* */ }
    const { serif, sans } = BRAND;
    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    // photo: your cover, else the recipe photo if it's on this site (other sites' images can't be drawn)
    let img = null;
    const m = store.meta(r.id);
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    if (m.cover) { const u = await photos.url(m.cover, 'full'); if (u) img = await load(u); }
    if (!img && r.image && !m.hideImage) { try { if (new URL(r.image, location.href).origin === location.origin) img = await load(r.image); } catch (e) { /* */ } }
    let y;
    const ih = opts.ingredients ? S.ih : Math.round(S.ih * 1.25);
    if (img) {
      const k = Math.max(W / img.width, ih / img.height), dw = img.width * k, dh = img.height * k;
      x.save(); x.beginPath(); x.rect(0, 0, W, ih); x.clip(); x.drawImage(img, (W - dw) / 2, (ih - dh) / 2, dw, dh); x.restore();
      y = ih + 78;
    } else {
      x.fillStyle = dark ? '#d2b07a' : BRAND.green; x.fillRect(0, 0, W, 16); y = opts.size === 'story' ? 260 : 150;
    }
    const wrap = (text, font, maxW, maxLines) => {
      x.font = font; const words = String(text).split(/\s+/); const lines = []; let cur = '';
      words.forEach((w) => { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
      if (cur) lines.push(cur);
      if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
      return lines;
    };
    x.fillStyle = C.eyebrow; x.font = `500 24px ${sans}`;
    if ('letterSpacing' in x) x.letterSpacing = '6px';
    x.fillText(String(r.category || 'Recipe').toLowerCase(), P, y);
    if ('letterSpacing' in x) x.letterSpacing = '0px';
    y += 26;
    x.fillStyle = C.title;
    const big = !img || opts.size === 'story';
    const tl = wrap(r.title.replace(/\s*\(.*\)$/, ''), `500 ${big ? 88 : 70}px ${serif}`, W - P * 2, big ? 3 : 2);
    tl.forEach((ln) => { y += big ? 92 : 72; x.fillText(ln, P, y); });
    const f = getScale(r.id);
    const facts = [r.time && r.time.replace(/\s*\(.*\)$/, ''), f !== 1 ? (r.yield ? r.yield + ' ×' + (+f.toFixed(2)) : '×' + (+f.toFixed(2)) + ' batch') : r.yield, m.rating ? '★'.repeat(m.rating) : ''].filter(Boolean).join('   ·   ');
    if (facts) { y += 52; x.fillStyle = C.facts; x.font = `400 26px ${sans}`; x.fillText(facts, P, y); }
    if (opts.note) {
      const nl = wrap('“' + opts.note.trim() + '”', `italic 500 34px ${serif}`, W - P * 2, 3);
      x.fillStyle = C.title; nl.forEach((ln) => { y += 46; x.fillText(ln, P, y); });
    }
    y += 42; drawTab(x, P, W - P, y, C.rule); y += 56;
    const bottom = H - 150;
    let leftover = [];
    if (opts.ingredients) {
      // ingredients in two columns
      const items = r.ingredients.flatMap((g) => g.items.map((it) => RB.stripMd(ingText(it, f))));
      x.font = `400 25px ${sans}`;
      const colW = (W - P * 2 - 48) / 2, lineH = 36;
      const rows = Math.max(1, Math.floor((bottom - y) / lineH));
      let col = 0, row = 0, shown = 0;
      for (const it of items) {
        const lines = wrap(it, `400 25px ${sans}`, colW - 26, 2);
        if (row + lines.length > rows) { if (col === 1) break; col = 1; row = 0; }
        const cx = P + col * (colW + 48);
        x.fillStyle = C.bullet; x.beginPath(); x.arc(cx + 5, y + row * lineH - 8, 4, 0, Math.PI * 2); x.fill();
        x.fillStyle = C.text; lines.forEach((ln, k) => x.fillText(ln, cx + 22, y + (row + k) * lineH));
        row += lines.length; shown++;
      }
      if (shown < items.length) { leftover = items.slice(shown); x.fillStyle = C.more; x.font = `italic 500 26px ${serif}`; x.fillText(`+ ${leftover.length} more on the next card`, P + (col ? colW + 48 : 0) + 22, Math.min(bottom, y + row * lineH)); }
    } else if (r.description) {
      const dl = wrap(RB.stripMd(r.description), `300 32px ${sans}`, W - P * 2, Math.max(1, Math.floor((bottom - y) / 46)));
      x.fillStyle = C.text; dl.forEach((ln, k) => x.fillText(ln, P, y + k * 46));
    }
    const pages = [c];
    // method pages: numbered steps, as many pages as they need
    // continuation cards: ingredients that didn't fit on the cover, then the method
    const steps = leftover.map((t) => ({ text: t, bullet: true, sec: 'ingredients' }));
    if (opts.method) r.steps.forEach((g) => { if (g.name) steps.push({ head: g.name, sec: 'method' }); g.items.forEach((t) => steps.push({ text: RB.stripMd(stepText(t)), sec: 'method' })); });
    let n = 0, page = null, py = 0, sec = '';
    const startPage = (label) => {
      const pc = document.createElement('canvas'); pc.width = W; pc.height = H;
      const px = pc.getContext('2d');
      px.fillStyle = C.bg; px.fillRect(0, 0, W, H);
      px.fillStyle = dark ? '#d2b07a' : BRAND.green; px.fillRect(0, 0, W, 16);
      px.fillStyle = C.eyebrow; px.font = `500 24px ${sans}`; if ('letterSpacing' in px) px.letterSpacing = '6px';
      px.fillText(label, P, 110); if ('letterSpacing' in px) px.letterSpacing = '0px';
      px.fillStyle = C.title; px.font = `500 56px ${serif}`;
      const t = r.title.replace(/\s*\(.*\)$/, ''); let tt = t; while (px.measureText(tt).width > W - P * 2 && tt.length > 8) tt = tt.slice(0, -2); px.fillText(tt === t ? t : tt.replace(/\s*\S*$/, '') + '…', P, 180);
      drawTab(px, P, W - P, 222, C.rule);
      pages.push(pc); page = px; py = 290;
    };
    const lineH = opts.size === 'square' ? 36 : 39, fsz = opts.size === 'square' ? 26 : 28, stepBottom = H - 160;
    const wrapOn = (ctx, text, font, maxW) => { ctx.font = font; const out = []; let cur = ''; String(text).split(/\s+/).forEach((w) => { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }); if (cur) out.push(cur); return out; };
    const label = (st) => (st.sec === 'ingredients' ? 'ingredients, continued' : sec === 'method' ? 'method, continued' : 'method');
    for (const st of steps) {
      if (!page || (st.sec === 'method' && sec === 'ingredients' && py + 140 > stepBottom)) { startPage(label(st)); sec = st.sec; }
      else if (st.sec !== sec) {
        // method starts on the same card as the last ingredients: a heading, then the steps
        py += 20; page.fillStyle = C.eyebrow; page.font = `500 24px ${sans}`; if ('letterSpacing' in page) page.letterSpacing = '6px'; page.fillText('method', P, py); if ('letterSpacing' in page) page.letterSpacing = '0px'; py += 50; sec = st.sec;
      }
      if (st.head) {
        if (py + 60 > stepBottom) startPage(label(st));
        page.fillStyle = C.eyebrow; page.font = `italic 500 34px ${serif}`; page.fillText(st.head, P, py + 6); py += 56; continue;
      }
      if (!st.bullet) n++;
      const ind = st.bullet ? 30 : 64;
      let lines = wrapOn(page, st.text, `400 ${fsz}px ${sans}`, W - P * 2 - ind);
      while (lines.length) {
        const room = Math.floor((stepBottom - py) / lineH);
        if (room < Math.min(2, lines.length)) { startPage(label(st)); continue; }
        const chunk = lines.slice(0, room);
        if (st.bullet) { page.fillStyle = C.bullet; page.beginPath(); page.arc(P + 6, py - 9, 5, 0, Math.PI * 2); page.fill(); }
        else { page.fillStyle = C.bullet; page.font = `500 ${fsz + 6}px ${serif}`; page.fillText(String(n), P, py); }
        page.fillStyle = C.text; page.font = `400 ${fsz}px ${sans}`;
        chunk.forEach((ln, k) => page.fillText(ln, P + ind, py + k * lineH));
        py += chunk.length * lineH + (st.bullet ? 8 : 22);
        lines = lines.slice(chunk.length);
        if (lines.length) startPage(label(st));
      }
    }
    // signature and page numbers
    for (let i = 0; i < pages.length; i++) {
      const px = pages[i].getContext('2d');
      await drawSignature(px, P, H - 58, 92, dark ? 'cream' : 'green');
      if (pages.length > 1) { px.fillStyle = C.more; px.font = `500 24px ${sans}`; px.textAlign = 'right'; px.fillText(`${i + 1} / ${pages.length}`, W - P, H - 74); px.textAlign = 'left'; }
    }
    return Promise.all(pages.map((pc) => new Promise((res) => pc.toBlob(res, 'image/png'))));
  }
  let lastStoryCanvases = [];
  /** The share sheet: a live card preview with size, colour and note, three text formats, and quick sends. */
  function openShare(r) {
    const slug = RB.slugify(r.title) || 'recipe';
    const isWeb = /^https?:/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname) && !window.claude;
    const link = isWeb ? location.origin + location.pathname + '#/r/' + encodeURIComponent(r.id) : '';
    const saved = LS.get('wrb.shareOpts', {});
    const o = { length: saved.lenV2 ? saved.length : 'full', as: saved.as || 'card', size: saved.sizeV2 ? saved.size : 'story', look: saved.look || 'cream', ingredients: saved.ingredients !== false, method: saved.method !== false, text: saved.text || 'full', note: '' };
    let blobs = [], drawing = 0, shown = 0;
    const canVideo = !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
    const f = getScale(r.id);
    const seg = (name, val, opts) => `<div class="seg sh-seg" role="radiogroup" data-o="${name}">${opts.map(([v, l, h]) => `<button type="button" role="radio" data-v="${v}" class="${val === v ? 'on' : ''}" aria-checked="${val === v}">${l}${h ? `<small>${h}</small>` : ''}</button>`).join('')}</div>`;
    const el = sheet.open({ title: 'Share recipe', wide: true, cls: 'share-sheet', body: `
      <div class="sh-layout">
        <div class="sh-preview" aria-live="polite">
          <div class="sh-card"><div class="sh-spin">Drawing card…</div><div class="sh-frame"><div class="sh-bars"></div><img alt="Recipe card preview" hidden><button type="button" class="sh-tap prev" data-tap="-1" aria-label="Previous card"></button><button type="button" class="sh-tap next" data-tap="1" aria-label="Next card"></button></div><div class="sh-pages" hidden></div><p class="sh-hint muted small" hidden>Tap the sides to flip through, like your friends will.</p></div>
          <pre class="sh-text" hidden></pre>
          <div class="sh-page" hidden>${icon('i-file')}<b>${esc(r.title)}</b><p>A single web page anyone can open in a browser: photo-free, printable, with the full recipe. Anyone using waynesdays can import it straight into their book.</p></div>
        </div>
        <div class="sh-controls">
          <div class="field"><span>Share as</span>${seg('as', o.as, [['card', 'Card'], ['text', 'Text'], ['page', 'Web page']])}</div>
          <div class="sh-opt" data-for="card">
            <div class="field"><span>Size</span>${seg('size', o.size, Object.entries(CARD_SIZES).map(([k, v]) => [k, v.label, v.hint]))}</div>
            <div class="field sh-len"><span>Story length</span>${seg('length', o.length, [['full', 'Every step', 'complete'], ['highlights', 'Quick look', '4–5 slides']])}</div>
            <div class="field"><span>Look</span>${seg('look', o.look, [['cream', 'Cream'], ['green', 'Green']])}</div>
            <label class="check setting ${o.ingredients ? 'on' : ''}"><input type="checkbox" data-o="ingredients" ${o.ingredients ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span class="lbl-ing">Ingredients</span></label>
            ${r.steps.length ? `<label class="check setting ${o.method ? 'on' : ''}"><input type="checkbox" data-o="method" ${o.method ? 'checked' : ''}><span class="box">${icon('i-check')}</span><span class="lbl-met">Steps <small class="muted">every step, on its own cards</small></span></label>` : ''}
          </div>
          <div class="sh-opt" data-for="text">
            <div class="field"><span>Include</span>${seg('text', o.text, [['full', 'Full recipe'], ['ingredients', 'Ingredients'], ['short', 'Just a taste']])}</div>
          </div>
          <label class="field sh-note-f" data-for-not="page"><span>Add a note <small>optional</small></span><input id="sh-note" maxlength="140" placeholder="Made this Sunday, you have to try it"></label>
          ${f !== 1 ? `<p class="muted small sh-scale">${icon('i-utensils')} Shared at your current ${+f.toFixed(2)}× scale.</p>` : ''}
          <div class="sh-actions">
            <button class="btn primary big" data-sh="share">${icon('i-share')} <span>Share</span></button>
            <button class="btn" data-sh="video" hidden>${icon('i-play')} <span>Story video</span></button>
            <button class="btn" data-sh="save">${icon('i-download')} <span>Save</span></button>
            <button class="btn" data-sh="copy">${icon('i-copy')} <span>Copy text</span></button>
          </div>
          <div class="sh-quick" data-for-not="page"><span class="muted small">Send the text</span>
            <a class="sh-q" data-q="sms" href="#" aria-label="Send by text message">${icon('i-chat')} Messages</a>
            <a class="sh-q" data-q="wa" href="#" target="_blank" rel="noopener" aria-label="Send on WhatsApp">${icon('i-chat')} WhatsApp</a>
            <a class="sh-q" data-q="mail" href="#" aria-label="Send by email">${icon('i-file')} Email</a>
            ${link ? `<button class="sh-q" data-sh="link">${icon('i-link')} Copy link</button>` : ''}
          </div>
        </div>
      </div>`,
    onMount: () => {} });
    const text = () => shareText(r, o.text, o.note) + (link && o.text !== 'full' ? '\n' + link : '');
    const refreshQuick = () => {
      const t = text();
      const q = (k) => $(`[data-q="${k}"]`, el);
      if (q('sms')) q('sms').href = 'sms:?&body=' + encodeURIComponent(t);
      if (q('wa')) q('wa').href = 'https://wa.me/?text=' + encodeURIComponent(t);
      if (q('mail')) q('mail').href = 'mailto:?subject=' + encodeURIComponent(r.title) + '&body=' + encodeURIComponent(t);
    };
    const urls = [];
    const showPage = (i) => {
      shown = i; const img = $('.sh-frame img', el); img.src = urls[i]; img.hidden = false;
      $$('.sh-pages button', el).forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-current', k === i); });
      $('.sh-bars', el).innerHTML = o.size === 'story' && urls.length > 1 ? urls.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('') : '';
    };
    const draw = async () => {
      const n = ++drawing;
      const card = $('.sh-card', el);
      card.classList.add('busy'); card.dataset.size = o.size;
      try {
        const bs = await cardImages(r, o);
        if (n !== drawing) return;
        urls.forEach((u) => URL.revokeObjectURL(u)); urls.length = 0;
        blobs = bs; bs.forEach((b) => urls.push(URL.createObjectURL(b)));
        const strip = $('.sh-pages', el);
        strip.hidden = bs.length < 2;
        $('.sh-hint', el).hidden = !(o.size === 'story' && bs.length > 1);
        $('[data-sh="video"]', el).hidden = !(o.size === 'story' && canVideo);
        strip.innerHTML = bs.length > 1 ? urls.map((u, i) => `<button type="button" data-page="${i}" aria-label="Card ${i + 1} of ${bs.length}"><img src="${u}" alt=""></button>`).join('') + `<span class="muted small">${bs.length} cards · shared as a set</span>` : '';
        showPage(Math.min(shown, bs.length - 1));
      } catch (e) { console.error('card', e); if (n === drawing) toast('Couldn’t draw the card'); } finally { if (n === drawing) card.classList.remove('busy'); }
    };
    const redrawSoon = debounce(draw, 250);
    const render = (what) => {
      el.dataset.as = o.as;
      $('.sh-card', el).hidden = o.as !== 'card';
      $('.sh-text', el).hidden = o.as !== 'text';
      $('.sh-page', el).hidden = o.as !== 'page';
      $$('[data-for]', el).forEach((n) => { n.hidden = n.dataset.for !== o.as; });
      $$('[data-for-not]', el).forEach((n) => { n.hidden = n.dataset.forNot === o.as; });
      $('[data-sh="save"] span', el).textContent = o.as === 'card' ? (o.method && r.steps.length ? 'Save cards' : 'Save image') : o.as === 'page' ? 'Download page' : 'Save as file';
      $('[data-sh="copy"]', el).hidden = o.as === 'page';
      if (o.as === 'text') $('.sh-text', el).textContent = text();
      refreshQuick();
      if (o.as === 'card' && what !== 'note-only') (what === 'note' ? redrawSoon : draw)();
      $('.sh-len', el).hidden = o.size !== 'story';
      LS.set('wrb.shareOpts', { length: o.length, lenV2: true, as: o.as, size: o.size, sizeV2: true, look: o.look, ingredients: o.ingredients, method: o.method, text: o.text });
    };
    const payload = () => (o.as === 'card' ? blobs.map((b, i) => ({ blob: b, name: slug + (o.size === 'post' ? '' : '-' + o.size) + (blobs.length > 1 ? '-' + (i + 1) : '') + '.png' }))
      : o.as === 'page' ? [{ blob: new Blob([recipePage(r)], { type: 'text/html' }), name: slug + '.html' }]
        : [{ blob: new Blob([text()], { type: 'text/plain' }), name: slug + '.txt' }]);
    el.addEventListener('click', async (e) => {
      const sb = e.target.closest('.sh-seg [data-v]');
      if (sb) {
        const name = sb.parentElement.dataset.o; o[name] = sb.dataset.v;
        $$('[data-v]', sb.parentElement).forEach((b) => { b.classList.toggle('on', b === sb); b.setAttribute('aria-checked', b === sb); });
        render(name === 'text' ? 'note-only' : name); return;
      }
      const pg = e.target.closest('[data-page]'); if (pg) { showPage(+pg.dataset.page); return; }
      const tp = e.target.closest('[data-tap]'); if (tp) { if (urls.length) showPage((shown + +tp.dataset.tap + urls.length) % urls.length); return; }
      const act = e.target.closest('[data-sh]'); if (!act) return;
      const k = act.dataset.sh;
      if (k === 'copy') copyText(text(), 'Recipe copied');
      else if (k === 'link') copyText(link, 'Link copied');
      else if (k === 'video') {
        if (!lastStoryCanvases.length) return;
        act.disabled = true; const lb = $('span', act); const was = lb.textContent;
        try {
          const v = await storyVideo(lastStoryCanvases, (p) => { lb.textContent = `Recording ${Math.round(p * 100)}%`; });
          lb.textContent = was;
          const name = slug + '-story.' + v.ext, file = new File([v.blob], name, { type: v.blob.type });
          if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: r.title }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
          await saveFile(v.blob, name); toast('Story video saved. Post it to your story');
        } catch (err) { toast('Couldn’t record a video in this browser. Share the story cards instead'); } finally { act.disabled = false; lb.textContent = was; }
      }
      else if (k === 'save') { const pl = payload(); for (const x of pl) { if (!(await saveFile(x.blob, x.name))) break; } }
      else if (k === 'share') {
        act.disabled = true;
        try {
          const pl = payload();
          if (navigator.share) {
            const data = { title: r.title, text: o.as === 'card' ? (o.note ? o.note + '\n\n' : '') + r.title + (link ? '\n' + link : '') : o.as === 'text' ? text() : r.title };
            if (o.as !== 'text' && pl.length) { const files = pl.map((x) => new File([x.blob], x.name, { type: x.blob.type })); if (navigator.canShare && navigator.canShare({ files })) data.files = files; }
            try { await navigator.share(data); return; } catch (err) { if (err && err.name === 'AbortError') return; }
          }
          if (o.as === 'text') copyText(text(), 'Copied. Paste it anywhere');
          else if (pl.length) { for (const x of pl) { if (!(await saveFile(x.blob, x.name))) break; } toast(o.as === 'card' ? (pl.length > 1 ? `${pl.length} cards saved. Attach them to any message` : 'Card saved. Attach it to any message') : 'Page saved'); }
        } finally { act.disabled = false; }
      }
    });
    el.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-o="ingredients"], [data-o="method"]');
      if (cb) { o[cb.dataset.o] = cb.checked; cb.closest('.check').classList.toggle('on', cb.checked); render(cb.dataset.o); }
    });
    $('#sh-note', el).addEventListener('input', (e) => { o.note = e.target.value; render('note'); });
    render();
  }

  // ======================================================================
  // Your own techniques
  // ======================================================================
  function openTipEditor(t) {
    const isNew = !t;
    t = t ? JSON.parse(JSON.stringify(t)) : { id: '', cat: tipsUi.cat && tipsUi.cat !== 'mine' ? tipsUi.cat : 'workflow', level: 'Foundation', title: '', rule: '', why: '', how: [], pro: '', useIn: [], words: '' };
    sheet.open({ title: isNew ? 'Add your own technique' : 'Edit technique', wide: true, body: `
      <form class="tip-form">
        <label class="field"><span>Title</span><input name="title" required value="${esc(t.title)}" placeholder="e.g. Bloom the curry powder in oil" autofocus></label>
        <div class="field-row two">
          <label class="field"><span>Section</span><select name="cat">${TIPS.categories.map((c) => `<option value="${c.id}" ${t.cat === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
          <label class="field"><span>Level</span><select name="level">${['Foundation', 'Pro', 'Michelin'].map((l) => `<option ${t.level === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <label class="field"><span>The rule <small>one line</small></span><input name="rule" value="${esc(t.rule)}" placeholder="Fry it in hot oil for 30 seconds before adding liquid."></label>
        <label class="field"><span>Why it works</span><textarea name="why" rows="2">${esc(t.why)}</textarea></label>
        <label class="field"><span>How <small>one step per line</small></span><textarea name="how" rows="4">${esc((t.how || []).join('\n'))}</textarea></label>
        <label class="field"><span>Chef’s move <small>optional</small></span><input name="pro" value="${esc(t.pro)}"></label>
        <label class="field"><span>Show on recipes that mention <small>comma-separated words</small></span><input name="words" value="${esc(t.words || '')}" placeholder="curry powder, curry"></label>
        <div class="sheet-foot">${isNew ? '' : '<button type="button" class="btn ghost danger" data-del>Delete</button>'}<span></span><button class="btn primary" type="submit">${icon('i-check')} Save</button></div>
      </form>`,
    onMount: (el) => {
      const form = $('form', el);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const title = String(fd.get('title') || '').trim(); if (!title) return;
        const words = String(fd.get('words') || '').split(',').map((w) => w.trim()).filter(Boolean);
        Object.assign(t, { title, cat: fd.get('cat'), level: fd.get('level'), rule: String(fd.get('rule') || '').trim(), why: String(fd.get('why') || '').trim(),
          how: String(fd.get('how') || '').split('\n').map((x) => x.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean), pro: String(fd.get('pro') || '').trim(),
          words: words.join(', '), match: words.length ? '\\b(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')' : '' });
        if (isNew) { let base = 'my-' + RB.slugify(title), id = base, n = 2; while (allTips().some((x) => x.id === id)) id = base + '-' + n++; t.id = id; }
        delete t.custom;
        store.saveTip(t); sheet.close(true); toast(isNew ? 'Technique added to your notebook' : 'Technique saved');
        tipsUi.q = ''; if (route.name === 'tips') { viewTips($('#main')); setTimeout(() => { const card = document.getElementById('tip-' + t.id); if (card) { card.open = true; card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 60); }
      });
      const del = $('[data-del]', el);
      if (del) del.addEventListener('click', async () => {
        if (!(await ask(`Delete “${t.title}”?`, { ok: 'Delete', danger: true }))) return;
        store.removeTip(t.id); toast('Technique deleted'); if (route.name === 'tips') viewTips($('#main'));
      });
    } });
  }
  function openPhoto(id) {
    sheet.open({ title: 'Photo', wide: true, cls: 'photo-sheet', body: `<img data-photo="${esc(id)}" data-size="full" alt="">`, onMount: (el) => hydratePhotos(el) });
  }
  async function addPhotos(rid, files) {
    const r = store.byId(rid); if (!r || !files.length) return;
    toast('Saving photo…');
    try {
      const ids = [];
      for (const f of files) ids.push(await photos.put(f));
      const m = store.meta(rid);
      const patch = journal.photoPatch(m, ids);
      store.setMeta(rid, patch);
      toast((ids.length > 1 ? `${ids.length} photos added` : 'Photo added') + (patch.cover ? ' · it’s the new cover' : ''),
        patch.cover ? { label: 'Undo cover', run: () => { store.setMeta(rid, { cover: m.cover || '' }); refreshAfterJournal(rid); } } : { label: 'Make cover', run: () => { store.setMeta(rid, { cover: ids[0] }); refreshAfterJournal(rid); } });
      refreshAfterJournal(rid);
    } catch (e) { toast('Couldn’t save that photo on this device'); }
  }

  // ======================================================================
  // Cook journal. Every cook is logged with how it went, what changed and its photos.
  // Photos from cooks fill the recipe's gallery, and the first photo of yours becomes
  // the cover. Recipes cooked lately or planned soon that have no photo of yours are
  // flagged, and a cook logged without photos can ask for them later.
  // ======================================================================
  /** Book photos that need the cook's OK: cleaned-up screenshots and low-quality images. Each can be kept,
      replaced with a photo of yours, or removed (the title cover shows instead). */
  const PHOTO_REVIEW = {
    'butter-chicken': 'A cleaned-up video still: a spoon was removed, so the middle is soft.',
    'gochujang-chicken-and-rice': 'A cleaned-up video still: buttons and captions were removed.',
    'thai-lemongrass-chicken-with-coconut-curry-and-crispy-egg': 'A retouched screenshot; the chicken is motion-blurred.',
    'crack-fried-rice': 'A video still with its caption removed.',
    'spicy-coconut-chilli-and-lime-chicken-bone-broth-bowl': 'A cleaned-up video still: a spoon, hand and captions were removed.',
    'cajun-honey-butter-chicken-with-crispy-smashed-potatoes': 'A video still with its caption removed.',
    'coconut-hot-chocolate': 'Small and blurry.',
  };
  /** Book photos that are the cook's own (sent in chat and added to the book), so they count as "yours". */
  const OWN_BOOK_PHOTOS = new Set(['soft-and-chewy-oatmeal-chocolate-chip-cookies', 'soft-and-chewy-ginger-molasses-cookies', 'brownie-crinkle-cookies', 'christmas-m-and-m-cookies']);
  const journal = {
    /** A recipe's cooks, newest first. Older "cooked" dates with no journal entry show as plain entries. */
    cooks(id) {
      const m = store.meta(id);
      const list = (m.cooks || []).slice();
      const days = new Set(list.map((c) => RK.dateKey(new Date(c.at))));
      (m.cooked || []).forEach((d) => { const k = RK.dateKey(new Date(d)); if (!days.has(k)) { list.push({ id: 'legacy-' + d, at: d, legacy: true, photos: [] }); days.add(k); } });
      return list.sort((a, b) => b.at.localeCompare(a.at));
    },
    ownCover(id) { const m = store.meta(id); return !!(m.cover && (m.photos || []).includes(m.cover)); },
    /** Book photos waiting for the cook's OK. */
    toApprove() {
      return Object.keys(PHOTO_REVIEW).map((id) => store.byId(id)).filter((r) => r && r.image && !this.ownCover(r.id) && !store.meta(r.id).photoOk && !store.meta(r.id).hideImage);
    },
    needsPhoto(id) { return store.meta(id).photoWanted !== false && !this.ownCover(id) && !(OWN_BOOK_PHOTOS.has(id) && !store.meta(id).hideImage); },
    /** Add photos to the gallery; the first photo of yours replaces a stock or empty cover. */
    photoPatch(m, ids) {
      const patch = { photos: (m.photos || []).concat(ids) };
      if (!(m.cover && (m.photos || []).includes(m.cover))) patch.cover = ids[0];
      return patch;
    },
    async log(r, entry, files) {
      const ids = [];
      for (const f of files || []) ids.push(await photos.put(f));
      const m = store.meta(r.id);
      const c = { id: uid(), at: entry.at, rating: entry.rating || 0, notes: entry.notes || '', tweaks: entry.tweaks || '', photos: ids, photoDue: ids.length ? '' : entry.photoDue || '' };
      const patch = { cooks: (m.cooks || []).concat(c), cooked: (m.cooked || []).concat(entry.at).sort() };
      if (entry.rating) patch.rating = entry.rating;
      if (ids.length) Object.assign(patch, this.photoPatch(m, ids));
      store.setMeta(r.id, patch);
      return { cook: c, coverSet: !!patch.cover, prevCover: m.cover };
    },
    async addPhotos(r, cookId, files) {
      const ids = [];
      for (const f of files) ids.push(await photos.put(f));
      const m = store.meta(r.id);
      const patch = this.photoPatch(m, ids);
      if (cookId) patch.cooks = (m.cooks || []).map((c) => (c.id === cookId ? Object.assign({}, c, { photos: (c.photos || []).concat(ids), photoDue: '' }) : c));
      store.setMeta(r.id, patch);
      return { n: ids.length, coverSet: !!patch.cover, prevCover: m.cover };
    },
    update(id, cookId, p) {
      const m = store.meta(id);
      const old = (m.cooks || []).find((c) => c.id === cookId); if (!old) return;
      const patch = { cooks: m.cooks.map((c) => (c.id === cookId ? Object.assign({}, c, p) : c)) };
      if (p.at && p.at !== old.at) { const cooked = (m.cooked || []).slice(); const i = cooked.lastIndexOf(old.at); if (i >= 0) cooked[i] = p.at; patch.cooked = cooked.sort(); }
      store.setMeta(id, patch);
    },
    remove(id, cookId) {
      const m = store.meta(id);
      const c = (m.cooks || []).find((x) => x.id === cookId); if (!c) return;
      const cooked = (m.cooked || []).slice(); const i = cooked.lastIndexOf(c.at); if (i >= 0) cooked.splice(i, 1);
      store.setMeta(id, { cooks: m.cooks.filter((x) => x.id !== cookId), cooked });
    },
    /** What wants a photo: cooks whose photo reminder is due, recipes cooked in the last 45 days, and
        meals planned for the next 14 days, each without a photo of yours. */
    wanted() {
      const now = Date.now(), due = [], recent = [], upcoming = [], seen = new Set();
      store.recipes.forEach((r) => {
        const m = store.meta(r.id);
        (m.cooks || []).forEach((c) => { if (c.photoDue && !(c.photos || []).length && Date.parse(c.photoDue) <= now) due.push({ r, c }); });
        if (!this.needsPhoto(r.id)) return;
        const last = (m.cooked || []).slice(-1)[0];
        if (last && now - Date.parse(last) < 45 * 864e5) { recent.push({ r, at: last }); seen.add(r.id); }
      });
      const d0 = new Date();
      for (let i = 0; i < 14; i++) {
        const d = new Date(d0); d.setDate(d0.getDate() + i); const k = RK.dateKey(d);
        store.planDay(k).forEach((it) => { const r = store.byId(it.recipeId); if (r && !seen.has(r.id) && this.needsPhoto(r.id)) { upcoming.push({ r, day: k }); seen.add(r.id); } });
      }
      recent.sort((a, b) => b.at.localeCompare(a.at));
      due.sort((a, b) => b.c.at.localeCompare(a.c.at));
      return { due, recent, upcoming };
    },
    /** Recipe ids flagged for a photo (cooked lately or planned soon), cached per save. */
    flagged() {
      const key = store.book.updatedAt + RK.dateKey(new Date());
      if (this._fk !== key) { const w = this.wanted(); this._f = new Set(w.recent.concat(w.upcoming).map((x) => x.r.id)); this._fk = key; }
      return this._f;
    },
    /** Meals planned for the last three days, today included, that weren't logged as cooked. */
    unlogged() {
      const skip = new Set(LS.get('wrb.journalSkip', [])), out = [], now = new Date();
      for (let i = 2; i >= 0; i--) {
        const d = new Date(now); d.setDate(now.getDate() - i); const k = RK.dateKey(d);
        store.planDay(k).forEach((it) => {
          const r = store.byId(it.recipeId); if (!r || skip.has(it.id)) return;
          if ((store.meta(r.id).cooked || []).some((x) => RK.dateKey(new Date(x)) >= k)) return;
          out.push({ r, day: k, pid: it.id });
        });
      }
      return out;
    },
  };
  const starsHtmlSm = (n) => (n ? `<span class="stars sm" aria-label="${n} of 5 stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>` : '');
  /** When a photo reminder should go off: in an hour, tonight at 8, or tomorrow at 9. */
  function reminderTime(kind) {
    const d = new Date();
    if (kind === '1h') return new Date(Date.now() + 3600e3).toISOString();
    if (kind === 'tonight') { d.setHours(20, 0, 0, 0); if (d <= new Date()) return new Date(Date.now() + 3600e3).toISOString(); return d.toISOString(); }
    if (kind === 'morning') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.toISOString(); }
    return '';
  }
  /** Log a new cook, or edit one (opts.cook). */
  function openLogCook(r, opts) {
    opts = opts || {};
    const c = opts.cook || null;
    let rating = c ? c.rating || 0 : store.meta(r.id).rating || 0;
    const files = [];
    const todayKey = RK.dateKey(new Date());
    const dayVal = c ? RK.dateKey(new Date(c.at)) : opts.day || todayKey;
    sheet.open({ title: c ? 'Edit cook' : 'Log a cook', cls: 'log-cook', body: `
      <p class="lc-title">${esc(r.title)}</p>
      <div class="lc-grid">
        <label class="field"><span>When</span><input type="date" id="lc-date" value="${dayVal}" max="${todayKey}"></label>
        <div class="field"><span>How was it?</span><div class="rate lc-rate" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" data-v="${n}" class="${rating >= n ? 'on' : ''}" aria-checked="${rating === n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div></div>
      </div>
      <label class="field"><span>Notes <small>how it went, who you cooked for</small></span><textarea id="lc-notes" rows="2" placeholder="Made it for Sunday dinner. Everyone went back for seconds.">${esc(c ? c.notes || '' : '')}</textarea></label>
      <label class="field"><span>Changes &amp; tweaks <small>what you changed, or will next time</small></span><textarea id="lc-tweaks" rows="2" placeholder="Half the chili; 5 more minutes in the oven; double the sauce">${esc(c ? c.tweaks || '' : '')}</textarea></label>
      ${c ? '' : `<div class="field"><span>Photos</span><div class="lc-photos"><label class="ph-add">${icon('i-camera')}<span>Add photos</span><input type="file" accept="image/*" multiple id="lc-files" hidden></label></div></div>
      <label class="field lc-remind"><span>No photos yet? Remind me</span><select id="lc-remind"><option value="">Don’t remind me</option><option value="1h">In an hour</option><option value="tonight" selected>Tonight at 8</option><option value="morning">Tomorrow morning</option></select></label>`}
      <div class="row end"><button class="btn primary" data-lc-save>${c ? 'Save changes' : `${icon('i-flame')} Log cook`}</button></div>`,
    onMount: (el) => {
      const rate = $('.lc-rate', el);
      rate.addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]'); if (!b) return;
        rating = +b.dataset.v === rating ? 0 : +b.dataset.v;
        $$('[data-v]', rate).forEach((x) => { x.classList.toggle('on', rating >= +x.dataset.v); x.setAttribute('aria-checked', rating === +x.dataset.v); });
      });
      const fin = $('#lc-files', el);
      if (fin) fin.addEventListener('change', () => {
        Array.from(fin.files).forEach((f) => { files.push(f); const img = document.createElement('img'); img.src = URL.createObjectURL(f); img.alt = ''; $('.lc-photos', el).insertBefore(img, $('.lc-photos .ph-add', el)); });
        fin.value = '';
        const rm = $('.lc-remind', el); if (rm) rm.hidden = files.length > 0;
      });
      $('[data-lc-save]', el).addEventListener('click', async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        const day = $('#lc-date', el).value || todayKey;
        const at = day === todayKey ? nowIso() : new Date(day + 'T19:00:00').toISOString();
        const notes = $('#lc-notes', el).value.trim(), tweaks = $('#lc-tweaks', el).value.trim();
        try {
          if (c) {
            journal.update(r.id, c.id, { at: day === RK.dateKey(new Date(c.at)) ? c.at : at, rating, notes, tweaks });
            if (rating) store.setMeta(r.id, { rating });
            sheet.close(true); toast('Cook updated');
          } else {
            const remind = files.length ? '' : ($('#lc-remind', el) || {}).value || '';
            if (remind && 'Notification' in window && Notification.permission === 'default') { try { Notification.requestPermission(); } catch (err) { /* */ } }
            toast(files.length ? 'Saving your photos…' : 'Logging…');
            const res = await journal.log(r, { at, rating, notes, tweaks, photoDue: reminderTime(remind) }, files);
            sheet.close(true);
            const msg = res.coverSet ? 'Cook logged · your photo is the new cover' : remind ? `Cook logged · photo reminder ${remind === 'morning' ? 'tomorrow morning' : remind === '1h' ? 'in an hour' : 'tonight'}` : 'Cook logged';
            toast(msg, res.coverSet ? { label: 'Undo cover', run: () => { store.setMeta(r.id, { cover: res.prevCover || '' }); refreshAfterJournal(r.id); } } : undefined);
          }
          refreshAfterJournal(r.id);
        } catch (err) { btn.disabled = false; toast('Couldn’t save that on this device'); }
      });
    } });
  }
  function refreshAfterJournal(id) {
    updateBadges();
    if (cook.state) cook.renderStage(0);
    else if (route.name === 'recipe' && route.params.id === id) viewRecipe($('#main'), id);
    else if (route.name === 'journal') viewJournal($('#main'));
    else if (route.name === 'book') viewBook($('#main'));
  }
  async function addCookPhotos(rid, cookId, files) {
    const r = store.byId(rid); if (!r || !files.length) return;
    toast('Saving photo…');
    try {
      const res = await journal.addPhotos(r, cookId, files);
      toast(res.coverSet ? `${res.n > 1 ? res.n + ' photos added' : 'Photo added'} · it’s the new cover` : res.n > 1 ? `${res.n} photos added` : 'Photo added',
        res.coverSet ? { label: 'Undo cover', run: () => { store.setMeta(rid, { cover: res.prevCover || '' }); refreshAfterJournal(rid); } } : undefined);
      refreshAfterJournal(rid);
    } catch (e) { toast('Couldn’t save that photo on this device'); }
  }
  /** Photo reminders: due ones show on the Today panel and the Journal, and as a device notification
      when the app is open or next opened (a static site can't wake a closed app). */
  const photoReminders = {
    check() {
      try {
        const due = journal.wanted().due;
        updateBadges();
        if (!due.length || !('Notification' in window) || Notification.permission !== 'granted') return;
        const sent = new Set(LS.get('wrb.photoNotified', []));
        const fresh = due.filter((x) => !sent.has(x.c.id));
        if (!fresh.length) return;
        fresh.forEach((x) => sent.add(x.c.id)); LS.set('wrb.photoNotified', [...sent].slice(-200));
        const title = fresh.length === 1 ? `Add a photo of your ${fresh[0].r.title.replace(/\s*\(.*\)$/, '')}` : `${fresh.length} cooks are waiting for photos`;
        const body = fresh.length === 1 ? `You cooked it ${relDays(fresh[0].c.at)}. Tap to add it to the gallery.` : fresh.slice(0, 3).map((x) => x.r.title.replace(/\s*\(.*\)$/, '')).join(', ');
        const url = fresh.length === 1 ? '#/r/' + encodeURIComponent(fresh[0].r.id) + '?tab=yours' : '#/journal';
        const opts = { body, icon: 'icon-192.png', badge: 'brand/icons/favicon-32.png', tag: 'wd-photos', data: { url } };
        if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts)).catch(() => {});
        else { const n = new Notification(title, opts); n.onclick = () => { window.focus(); go(url); n.close(); }; }
      } catch (e) { /* notifications are best effort */ }
    },
    start() {
      this.check();
      setInterval(() => this.check(), 60000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.check(); });
      if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.go) go(e.data.go); });
    },
  };
  function cookEntryHtml(r, c, withTitle) {
    const ph = c.photos || [];
    return `<li class="cook-entry ${c.legacy ? 'legacy' : ''}">
      <div class="ce-head">${withTitle ? `<a class="ce-recipe" href="#/r/${encodeURIComponent(r.id)}?tab=yours">${esc(r.title)}</a>` : ''}<b>${esc(fmtDate(c.at, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</b>${starsHtmlSm(c.rating)}
        ${c.legacy ? '<small class="muted">logged as cooked</small>' : `<span class="ce-tools"><button class="icon-btn" data-act="cook-edit" data-id="${esc(r.id)}" data-cid="${esc(c.id)}" aria-label="Edit this cook">${icon('i-pencil')}</button><button class="icon-btn" data-act="cook-del" data-id="${esc(r.id)}" data-cid="${esc(c.id)}" aria-label="Delete this cook">${icon('i-trash')}</button></span>`}</div>
      ${c.notes ? `<p class="ce-notes">${esc(c.notes)}</p>` : ''}
      ${c.tweaks ? `<p class="ce-tweak"><b>Tweaks</b> ${esc(c.tweaks)}</p>` : ''}
      ${c.legacy ? '' : `<div class="ce-photos">${ph.map((id) => `<button class="ph" data-act="photo-view" data-pid="${esc(id)}" aria-label="View photo"><img data-photo="${esc(id)}" alt=""></button>`).join('')}
        <label class="ph-add sm">${icon('i-camera')}<span>${ph.length ? 'More' : 'Add photos'}</span><input type="file" accept="image/*" multiple data-act="cook-photo" data-id="${esc(r.id)}" data-cid="${esc(c.id)}" hidden></label>
        ${!ph.length && c.photoDue ? `<small class="ce-due">${Date.parse(c.photoDue) <= Date.now() ? 'photo reminder due' : 'reminder ' + esc(new Date(c.photoDue).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</small>` : ''}</div>`}
    </li>`;
  }
  function approveBoxHtml(r, withArt) {
    return `<div class="approve-box">${withArt ? `<a href="#/r/${encodeURIComponent(r.id)}" class="ab-art"><img src="${esc(r.image)}" alt=""></a>` : ''}
      <div class="ab-txt">${withArt ? `<a href="#/r/${encodeURIComponent(r.id)}"><b>${esc(r.title)}</b></a>` : `<b>${icon('i-image')} Is this photo OK?</b>`}<p>${esc(PHOTO_REVIEW[r.id] || '')}</p>
        <div class="ab-act"><button class="btn small" data-act="photo-ok" data-id="${esc(r.id)}">${icon('i-check')} Looks good</button>
          <label class="btn small primary">${icon('i-camera')} Use my photo<input type="file" accept="image/*" multiple data-act="add-photo" data-id="${esc(r.id)}" hidden></label>
          <button class="linkish" data-act="photo-hide" data-id="${esc(r.id)}">Remove photo</button></div></div></div>`;
  }
  function journalPanelHtml(r) {
    const cooks = journal.cooks(r.id);
    const flag = journal.needsPhoto(r.id);
    return `<section class="panel journal-panel no-print">
      <div class="panel-head"><h2>Cook journal</h2><button class="btn small primary" data-act="log-cook">${icon('i-flame')} Log a cook</button></div>
      ${journal.toApprove().some((x) => x.id === r.id) ? approveBoxHtml(r) : flag ? `<p class="photo-want">${icon('i-camera')} No photo of yours yet. Add one when you log a cook and it becomes the cover.</p>` : ''}
      ${cooks.length ? `<ol class="cook-timeline">${cooks.map((c) => cookEntryHtml(r, c)).join('')}</ol>` : '<p class="muted small">Each time you make this, log how it went, what you changed and a photo. It builds up here, cook by cook.</p>'}
    </section>`;
  }
  function viewJournal(main) {
    const w = journal.wanted();
    const un = journal.unlogged();
    const all = [];
    store.recipes.forEach((r) => journal.cooks(r.id).forEach((c) => all.push({ r, c })));
    all.sort((a, b) => b.c.at.localeCompare(a.c.at));
    const gallery = [];
    store.recipes.forEach((r) => { const m = store.meta(r.id); (m.photos || []).forEach((id) => gallery.push({ r, id, cover: m.cover === id })); });
    gallery.sort((a, b) => b.id.localeCompare(a.id));
    const row = (r, ctx, extra) => `<li class="jw-row"><a href="#/r/${encodeURIComponent(r.id)}?tab=yours" class="jw-art">${artHtml(r, store.meta(r.id), 'mini')}</a>
      <div class="jw-txt"><a href="#/r/${encodeURIComponent(r.id)}?tab=yours"><b>${esc(r.title)}</b></a><small>${esc(ctx)}</small></div>
      <div class="jw-act">${extra}</div></li>`;
    const dayName = (k) => { const [y, mo, d] = k.split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }); };
    const wantN = w.due.length + w.recent.length + w.upcoming.length;
    main.innerHTML = `<section class="wrap journal">
      ${pageHead('Cook journal', 'Your cooks &amp; photos', `${all.length} cook${all.length === 1 ? '' : 's'} logged · ${gallery.length} photo${gallery.length === 1 ? '' : 's'} of yours`)}
      ${w.due.length ? `<section class="panel jw due"><h2>${icon('i-camera')} Photos to add</h2><p class="muted small">You asked for a reminder on these cooks.</p><ul class="jw-list">${w.due.map((x) => row(x.r, 'cooked ' + relDays(x.c.at), `<label class="btn small primary">${icon('i-camera')} Add photo<input type="file" accept="image/*" multiple data-act="cook-photo" data-id="${esc(x.r.id)}" data-cid="${esc(x.c.id)}" hidden></label><button class="linkish" data-act="cook-remind-off" data-id="${esc(x.r.id)}" data-cid="${esc(x.c.id)}">Skip</button>`)).join('')}</ul></section>` : ''}
      ${journal.toApprove().length ? `<section class="panel jw approve"><h2>${icon('i-image')} Photos to approve</h2><p class="muted small">These book photos are cleaned-up screenshots or low quality. Keep each one, swap in a photo of yours, or remove it.</p>${journal.toApprove().map((r) => approveBoxHtml(r, true)).join('')}</section>` : ''}
      ${un.length ? `<section class="panel jw"><h2>${icon('i-flame')} Did you cook it?</h2><p class="muted small">Planned, but not logged yet.</p><ul class="jw-list">${un.map((x) => row(x.r, 'planned ' + dayName(x.day), `<button class="btn small primary" data-act="log-cook" data-id="${esc(x.r.id)}" data-day="${x.day}">Log it</button><button class="linkish" data-act="journal-skip" data-pid="${esc(x.pid)}">Didn’t make it</button>`)).join('')}</ul></section>` : ''}
      <section class="panel jw"><h2>${icon('i-image')} Your photo wanted</h2>
        <p class="muted small">Recipes you’ve cooked lately or have planned that don’t have a photo of yours yet. Your first photo becomes the cover.</p>
        ${w.recent.length || w.upcoming.length ? `<ul class="jw-list">${w.recent.map((x) => row(x.r, 'cooked ' + relDays(x.at), `<label class="btn small">${icon('i-camera')} Add photo<input type="file" accept="image/*" multiple data-act="add-photo" data-id="${esc(x.r.id)}" hidden></label><button class="linkish" data-act="photo-unwant" data-id="${esc(x.r.id)}">Not needed</button>`)).join('')}${w.upcoming.map((x) => row(x.r, 'planned ' + dayName(x.day) + ' · snap it when you cook', `<button class="linkish" data-act="photo-unwant" data-id="${esc(x.r.id)}">Not needed</button>`)).join('')}</ul>` : `<p class="empty-note">${wantN ? '' : 'Nothing waiting. Plan or log a cook and recipes that need a photo of yours show up here.'}</p>`}
      </section>
      <section class="panel jw"><div class="panel-head"><h2>${icon('i-history')} Recent cooks</h2></div>
        ${all.length ? `<ol class="cook-timeline">${all.slice(0, 40).map((x) => cookEntryHtml(x.r, x.c, true)).join('')}</ol>` : '<p class="muted small">No cooks logged yet. Open any recipe and choose <b>Log a cook</b>, or finish cooking mode and log it there.</p>'}
      </section>
      <section class="panel jw"><h2>${icon('i-camera')} Gallery</h2>
        ${gallery.length ? `<div class="jw-gallery">${gallery.map((g) => `<figure class="${g.cover ? 'is-cover' : ''}"><button class="ph" data-act="photo-view" data-pid="${esc(g.id)}" aria-label="View photo"><img data-photo="${esc(g.id)}" alt=""></button><figcaption><a href="#/r/${encodeURIComponent(g.r.id)}?tab=yours">${esc(g.r.title.replace(/\s*\(.*\)$/, ''))}</a>${g.cover ? '<small>cover</small>' : ''}</figcaption></figure>`).join('')}</div>` : '<p class="muted small">Photos you add to cooks and recipes collect here.</p>'}
      </section>
      ${brandSign()}
    </section>`;
    hydratePhotos(main);
  }

  // ======================================================================
  // Taste notes, practice log, plating, drink pairing, family story
  // ======================================================================
  const hasStory = (m) => !!(m.story && (m.story.text || m.story.audio));
  /** Pull the first JSON object or array out of a model reply. */
  function parseJsonLoose(text) {
    const t = String(text || '').replace(/```(?:json)?/g, '');
    const i = t.search(/[[{]/); if (i < 0) return null;
    const close = t[i] === '[' ? ']' : '}';
    const j = t.lastIndexOf(close); if (j < i) return null;
    try { return JSON.parse(t.slice(i, j + 1)); } catch (e) { return null; }
  }
  function tasteSummary(t) {
    const w = { salt: ['less salt', 'more salt'], acid: ['less acid', 'more acid'], heat: ['milder', 'hotter'], done: ['cook it shorter', 'cook it longer'] };
    const parts = Object.keys(w).filter((k) => t[k] === -1 || t[k] === 1).map((k) => w[k][t[k] === 1 ? 1 : 0]);
    const perfect = Object.keys(w).filter((k) => t[k] === 0).length;
    if (!parts.length && perfect) parts.push('nailed it');
    return parts;
  }
  function lastTimeHtml(r, m) {
    const t = (m.taste || [])[(m.taste || []).length - 1];
    const runs = m.runs || [];
    if (!t && !runs.length) return '';
    const best = runs.reduce((a, x) => (a == null || x.total < a ? x.total : a), null);
    const parts = t ? tasteSummary(t) : [];
    return `<div class="last-time">${icon('i-flame')}<div>
      ${t ? `<p><b>Last time</b> <small>${esc(fmtDate(t.at, { month: 'short', day: 'numeric' }))}</small>${parts.length ? ' · ' + parts.map(esc).join(' · ') : ''}${t.note ? ` — <em>“${esc(t.note)}”</em>` : ''}</p>` : ''}
      ${runs.length ? `<p class="muted small">${runs.length} practice run${runs.length === 1 ? '' : 's'} · best ${RB.fmtDuration(best)} · last ${RB.fmtDuration(runs[runs.length - 1].total)}</p>` : ''}
    </div></div>`;
  }
  function practiceLogHtml(r, m) {
    const runs = m.runs || [];
    if (!runs.length) return '';
    const best = Math.min(...runs.map((x) => x.total));
    const max = Math.max(...runs.map((x) => x.total));
    const avg = (k) => { const v = runs.filter((x) => x.scores && x.scores[k]).map((x) => x.scores[k]); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–'; };
    // average seconds per step across runs → the steps that eat the clock
    const per = {};
    runs.forEach((x) => (x.steps || []).forEach((st) => { (per[st.n] = per[st.n] || []).push(st.secs); }));
    const flat = r.steps.flatMap((g) => g.items);
    const slow = Object.entries(per).map(([n, v]) => ({ n: +n, secs: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => b.secs - a.secs).slice(0, 3);
    const recent = runs.slice(-10);
    return `<section class="panel practice-log no-print">
      <div class="panel-head"><h2>Practice log</h2><button class="btn small ghost" data-act="cook-practice-start">${icon('i-stopwatch')} New timed run</button></div>
      <div class="pl-stats"><div><b>${RB.fmtDuration(best)}</b><span>Best</span></div><div><b>${RB.fmtDuration(runs[runs.length - 1].total)}</b><span>Last</span></div><div><b>${avg('taste')}</b><span>Taste</span></div><div><b>${avg('plating')}</b><span>Plating</span></div><div><b>${avg('timing')}</b><span>Timing</span></div></div>
      <div class="pl-bars" aria-label="Run times">${recent.map((x) => `<div class="pl-bar ${x.total === best ? 'best' : ''}" title="${esc(fmtDate(x.at))}: ${RB.fmtDuration(x.total)}"><i style="height:${Math.max(8, Math.round((x.total / max) * 100))}%"></i><small>${esc(fmtDate(x.at, { month: 'numeric', day: 'numeric' }))}</small></div>`).join('')}</div>
      ${slow.length ? `<p class="eyebrow">Steps that eat the clock</p><ul class="pl-slow">${slow.map((x) => `<li><b>${RB.fmtDuration(x.secs)}</b> avg · Step ${x.n}: ${esc(RB.stripMd(flat[x.n - 1] || '').slice(0, 80))}</li>`).join('')}</ul>` : ''}
      ${runs.some((x) => x.note) ? `<ul class="pl-notes">${runs.slice().reverse().filter((x) => x.note).slice(0, 4).map((x) => `<li><small>${esc(fmtDate(x.at, { month: 'short', day: 'numeric' }))}</small> ${esc(x.note)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  // ======================================================================
  // Plating studio: Claude designs concepts, we draw them like a chef's sketch
  // ======================================================================
  const PLATE_COLORS = ['#7a4a2a', '#6c7f55', '#a3352b', '#e2b45a', '#4f4c45', '#9c6a72', '#5b7c7a'];
  const PLATE_STYLES = [
    ['classic', 'Classic fine dining', 'Composed, centered, a sauce element and height'],
    ['modern', 'Modern minimal', 'Off-center, lots of negative space, odd numbers'],
    ['rustic', 'Rustic family-style', 'Generous, natural and abundant, made to share'],
    ['competition', 'Competition showpiece', 'Precise, tall, every element earning its place'],
    ['bistro', 'Bistro', 'Relaxed and confident, a little sauce swagger'],
  ];
  const SHAPES = 'mound|quenelle|swoosh|pool|dots|scatter|drizzle|slices|nest|stack|sprig|crumble|shard|wedge';
  // tiny deterministic random so a sketch looks the same every time
  const seeded = (str) => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const hexRgb = (h) => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); return isNaN(n) ? [120, 90, 60] : [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgbHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const shade = (h, k) => { const c = hexRgb(h); return rgbHex(c.map((v) => (k >= 0 ? v + (255 - v) * k : v * (1 + k)))); };
  const lum = (h) => { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const f1 = (n) => Math.round(n * 10) / 10;
  /** Smooth closed path through points (Catmull-Rom → Bézier). */
  function smoothPath(pts) {
    const n = pts.length; let d = `M${f1(pts[0][0])} ${f1(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += ` C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
    }
    return d + 'Z';
  }
  const blob = (cx, cy, rx, ry, irr, rnd, n) => { n = n || 12; const pts = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 1 + (rnd() - 0.5) * irr; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); } return smoothPath(pts); };

  /** Accept old (clock positions) and new (x/y concepts) shapes. */
  function normalizePlating(p) {
    if (!p) return null;
    if (Array.isArray(p.concepts)) return p;
    const els = (p.elements || []).map((e, i) => {
      let x = 50, y = 50;
      if (e.pos && !/center|middle/i.test(e.pos)) { const h = parseInt(e.pos, 10) || 12; const a = ((h % 12) / 12) * Math.PI * 2 - Math.PI / 2; x = 50 + Math.cos(a) * 24; y = 50 + Math.sin(a) * 24; }
      return Object.assign({ id: 'e' + (i + 1), x, y }, e);
    });
    return { concepts: [{ name: 'Sketch', style: 'classic', plate: { type: 'round', color: '#f6f3ec', label: p.plate || '' }, elements: els, steps: (p.steps || []).map((t) => ({ text: t })), garnish: p.garnish, tip: p.tip }], active: 0, reviews: [] };
  }

  /** Draw one concept as SVG. opts: {labels, uid, highlight} */
  function plateSvgString(c, opts) {
    opts = opts || {};
    const uidp = opts.uid || 'p';
    const plate = c.plate || {};
    const type = /slate|board|bowl|coupe/.test(plate.type) ? plate.type.match(/slate|board|bowl|coupe/)[0] : 'round';
    const pc = /^#[0-9a-f]{3,8}$/i.test(plate.color || '') ? plate.color : type === 'slate' ? '#2c2e31' : type === 'board' ? '#b88a5a' : '#f6f3ec';
    const dark = lum(pc) < 0.4;
    const rect = type === 'slate' || type === 'board';
    const map = (x, y) => (rect ? [20 + (x / 100) * 360, 60 + (y / 100) * 280] : [x * 4, y * 4]);
    const defs = [];
    defs.push(`<filter id="${uidp}-sh0" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity=".18"/></filter>`);
    defs.push(`<filter id="${uidp}-sh1" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="1" dy="3" stdDeviation="2.5" flood-color="#000" flood-opacity=".26"/></filter>`);
    defs.push(`<filter id="${uidp}-sh2" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="3" dy="8" stdDeviation="5" flood-color="#000" flood-opacity=".32"/></filter>`);
    defs.push(`<filter id="${uidp}-plate" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#000" flood-opacity=".22"/></filter>`);
    let plateG;
    if (type === 'slate' || type === 'board') {
      defs.push(`<linearGradient id="${uidp}-pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(pc, 0.12)}"/><stop offset="1" stop-color="${shade(pc, -0.18)}"/></linearGradient>`);
      const rnd = seeded('grain' + pc);
      const grain = Array.from({ length: type === 'board' ? 14 : 22 }, (_, i) => { const y = 66 + i * (type === 'board' ? 20 : 12) + rnd() * 6; return `<path d="M24 ${f1(y)} C 120 ${f1(y + (rnd() - 0.5) * 10)}, 260 ${f1(y + (rnd() - 0.5) * 10)}, 376 ${f1(y + (rnd() - 0.5) * 6)}" stroke="${shade(pc, type === 'board' ? -0.22 : 0.12)}" stroke-opacity="${type === 'board' ? 0.35 : 0.18}" stroke-width="${f1(0.6 + rnd())}" fill="none"/>`; }).join('');
      plateG = `<g filter="url(#${uidp}-plate)"><rect x="12" y="52" width="376" height="296" rx="${type === 'board' ? 22 : 10}" fill="url(#${uidp}-pl)"/></g>${grain}<rect x="12.5" y="52.5" width="375" height="295" rx="${type === 'board' ? 22 : 10}" fill="none" stroke="${shade(pc, 0.25)}" stroke-opacity=".4"/>`;
    } else {
      defs.push(`<radialGradient id="${uidp}-pl" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="${shade(pc, dark ? 0.12 : 0.6)}"/><stop offset=".75" stop-color="${pc}"/><stop offset="1" stop-color="${shade(pc, -0.12)}"/></radialGradient>`);
      defs.push(`<radialGradient id="${uidp}-well" cx="46%" cy="42%" r="62%"><stop offset="0" stop-color="${shade(pc, dark ? 0.08 : 0.5)}"/><stop offset=".8" stop-color="${shade(pc, type === 'bowl' ? -0.1 : 0.05)}"/><stop offset="1" stop-color="${shade(pc, type === 'bowl' ? -0.22 : -0.06)}"/></radialGradient>`);
      const wellR = type === 'coupe' ? 170 : type === 'bowl' ? 150 : 128;
      plateG = `<g filter="url(#${uidp}-plate)"><circle cx="200" cy="200" r="190" fill="url(#${uidp}-pl)"/></g>
        <circle cx="200" cy="200" r="189" fill="none" stroke="${shade(pc, -0.2)}" stroke-opacity=".35"/>
        ${type === 'coupe' ? '' : `<circle cx="200" cy="200" r="${wellR}" fill="url(#${uidp}-well)"/><circle cx="200" cy="200" r="${wellR}" fill="none" stroke="${shade(pc, -0.25)}" stroke-opacity=".35"/><path d="M${200 - wellR + 6} ${200 - 40} A ${wellR} ${wellR} 0 0 1 ${200 - 40} ${200 - wellR + 6}" stroke="#fff" stroke-opacity="${dark ? 0.12 : 0.5}" stroke-width="2" fill="none"/>`}
        <path d="M38 150 A 175 175 0 0 1 150 38" stroke="#fff" stroke-opacity="${dark ? 0.15 : 0.7}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    }
    const els = (c.elements || []).slice(0, 10);
    const grad = (id, col, gloss) => { defs.push(`<radialGradient id="${id}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${shade(col, gloss ? 0.35 : 0.22)}"/><stop offset=".55" stop-color="${col}"/><stop offset="1" stop-color="${shade(col, -0.32)}"/></radialGradient>`); return `url(#${id})`; };
    const spots = [];
    const shapes = els.map((e, i) => {
      const rnd = seeded((e.id || i) + e.name + e.shape);
      const col = /^#[0-9a-f]{3,8}$/i.test(e.color || '') ? e.color : PLATE_COLORS[i % PLATE_COLORS.length];
      const [cx, cy] = map(Math.max(4, Math.min(96, +e.x || 50)), Math.max(4, Math.min(96, +e.y || 50)));
      const R = { s: 16, m: 27, l: 42 }[e.size] || 27;
      const rot = +e.rotation || 0;
      const shape = String(e.shape || 'mound').toLowerCase().match(new RegExp(SHAPES)) ? String(e.shape).toLowerCase().match(new RegExp(SHAPES))[0] : 'mound';
      const gid = `${uidp}-g${i}`;
      const glossy = /sauce|protein/.test(e.kind || '') || /pool|swoosh|quenelle|dots/.test(shape);
      let body = '';
      if (shape === 'mound') {
        body = `<path d="${blob(cx, cy, R, R * 0.9, 0.22, rnd, 14)}" fill="${grad(gid, col, glossy)}"/>`;
        if (/starch|grain|rice/.test((e.kind || '') + e.name.toLowerCase())) body += Array.from({ length: 26 }, () => { const a = rnd() * 6.28, d = rnd() * R * 0.8; return `<ellipse cx="${f1(cx + Math.cos(a) * d)}" cy="${f1(cy + Math.sin(a) * d)}" rx="2.6" ry="1.1" transform="rotate(${Math.round(rnd() * 180)} ${f1(cx + Math.cos(a) * d)} ${f1(cy + Math.sin(a) * d)})" fill="${shade(col, 0.35)}" opacity=".7"/>`; }).join('');
        body += `<ellipse cx="${f1(cx - R * 0.3)}" cy="${f1(cy - R * 0.35)}" rx="${f1(R * 0.28)}" ry="${f1(R * 0.14)}" fill="#fff" opacity="${glossy ? 0.35 : 0.18}" transform="rotate(-25 ${f1(cx - R * 0.3)} ${f1(cy - R * 0.35)})"/>`;
      } else if (shape === 'quenelle') {
        const L = R * 1.15, W = R * 0.62;
        body = `<g transform="rotate(${rot} ${cx} ${cy})"><path d="M${f1(cx - L)} ${cy} C ${f1(cx - L * 0.5)} ${f1(cy - W * 1.25)}, ${f1(cx + L * 0.5)} ${f1(cy - W * 1.25)}, ${f1(cx + L)} ${cy} C ${f1(cx + L * 0.5)} ${f1(cy + W * 1.2)}, ${f1(cx - L * 0.5)} ${f1(cy + W * 1.2)}, ${f1(cx - L)} ${cy}Z" fill="${grad(gid, col, true)}"/>
          <path d="M${f1(cx - L * 0.8)} ${f1(cy - W * 0.1)} C ${f1(cx - L * 0.3)} ${f1(cy - W * 0.7)}, ${f1(cx + L * 0.3)} ${f1(cy - W * 0.7)}, ${f1(cx + L * 0.8)} ${f1(cy - W * 0.1)}" stroke="${shade(col, 0.4)}" stroke-width="1.6" fill="none" opacity=".8"/>
          <path d="M${f1(cx - L * 0.7)} ${f1(cy + W * 0.25)} C ${f1(cx - L * 0.2)} ${f1(cy - W * 0.15)}, ${f1(cx + L * 0.2)} ${f1(cy - W * 0.15)}, ${f1(cx + L * 0.7)} ${f1(cy + W * 0.25)}" stroke="${shade(col, -0.3)}" stroke-width="1.2" fill="none" opacity=".5"/></g>`;
      } else if (shape === 'swoosh') {
        // tapered brush stroke along an arc
        const span = 1.9, rad = R * 2.1, a0 = ((rot - 90) * Math.PI) / 180 - span / 2, ox = cx - Math.cos(a0 + span / 2) * rad, oy = cy - Math.sin(a0 + span / 2) * rad;
        const left = [], right = [];
        // a spoon swoosh: round drop at the start, tapering to a fine tail
        const w0 = R * 0.46;
        for (let k = 0; k <= 28; k++) { const t = k / 28, a = a0 + span * t, w = w0 * Math.pow(1 - t, 0.7) * (0.94 + rnd() * 0.12) + 0.5; const px = ox + Math.cos(a) * rad, py = oy + Math.sin(a) * rad; left.push([px + Math.cos(a) * w, py + Math.sin(a) * w]); right.unshift([px - Math.cos(a) * w, py - Math.sin(a) * w]); }
        const pts = left.concat(right);
        const hx = ox + Math.cos(a0) * rad, hy = oy + Math.sin(a0) * rad;
        body = `<circle cx="${f1(hx)}" cy="${f1(hy)}" r="${f1(w0 * 1.02)}" fill="${col}" opacity=".94"/><path d="M${pts.map((p) => f1(p[0]) + ' ' + f1(p[1])).join(' L')}Z" fill="${col}" opacity=".94"/>
          <path d="M${left.slice(3, 18).map((p, k) => { const a = a0 + span * ((k + 3) / 24); const px = ox + Math.cos(a) * (rad + R * 0.1), py = oy + Math.sin(a) * (rad + R * 0.1); return f1(px) + ' ' + f1(py); }).join(' L')}" stroke="${shade(col, 0.45)}" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>`;
      } else if (shape === 'pool') {
        body = `<path d="${blob(cx, cy, R * 1.25, R * 1.1, 0.12, rnd, 12)}" fill="${col}"/><path d="${blob(cx, cy, R * 1.05, R * 0.9, 0.1, rnd, 10)}" fill="${shade(col, 0.08)}"/>
          <ellipse cx="${f1(cx - R * 0.35)}" cy="${f1(cy - R * 0.4)}" rx="${f1(R * 0.38)}" ry="${f1(R * 0.13)}" fill="#fff" opacity=".35" transform="rotate(-20 ${f1(cx - R * 0.35)} ${f1(cy - R * 0.4)})"/>`;
      } else if (shape === 'dots') {
        const a = (rot * Math.PI) / 180, n = 6;
        body = Array.from({ length: n }, (_, k) => { const t = k - (n - 1) / 2, rr = R * (0.26 - Math.abs(t) * 0.035) + 1; const x = cx + Math.cos(a) * t * R * 0.55, y = cy + Math.sin(a) * t * R * 0.55; return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" fill="${grad(gid + 'd' + k, col, true)}"/><circle cx="${f1(x - rr * 0.35)}" cy="${f1(y - rr * 0.35)}" r="${f1(rr * 0.28)}" fill="#fff" opacity=".5"/>`; }).join('');
      } else if (shape === 'scatter' || shape === 'crumble') {
        const n = shape === 'crumble' ? 16 : 11;
        body = Array.from({ length: n }, () => { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * R, s = R * (shape === 'crumble' ? 0.07 + rnd() * 0.08 : 0.1 + rnd() * 0.12); const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d; return shape === 'crumble' ? `<path d="M${f1(x - s)} ${f1(y)} L${f1(x)} ${f1(y - s * (0.8 + rnd()))} L${f1(x + s)} ${f1(y + s * 0.3)} L${f1(x - s * 0.2)} ${f1(y + s)}Z" fill="${shade(col, (rnd() - 0.5) * 0.4)}"/>` : `<path d="${blob(x, y, s, s * 0.85, 0.3, rnd, 7)}" fill="${shade(col, (rnd() - 0.5) * 0.3)}"/>`; }).join('');
      } else if (shape === 'drizzle') {
        const a = (rot * Math.PI) / 180, L = R * 1.6; let d = '';
        for (let k = 0; k <= 30; k++) { const t = (k / 30) * 2 - 1, x = t * L, y = Math.sin(t * 7 + rnd()) * R * 0.18; d += (k ? ' L' : 'M') + f1(cx + x * Math.cos(a) - y * Math.sin(a)) + ' ' + f1(cy + x * Math.sin(a) + y * Math.cos(a)); }
        body = `<path d="${d}" stroke="${col}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".92"/>`;
      } else if (shape === 'slices') {
        const n = 4, w = R * 0.62, h = R * 1.5;
        body = `<g transform="rotate(${rot} ${cx} ${cy})">${Array.from({ length: n }, (_, k) => { const x = cx + (k - (n - 1) / 2) * R * 0.42; return `<rect x="${f1(x - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(w * 0.42)}" fill="${grad(gid + 's' + k, col, false)}" stroke="${shade(col, -0.35)}" stroke-width=".8"/><rect x="${f1(x - w * 0.25)}" y="${f1(cy - h * 0.38)}" width="${f1(w * 0.5)}" height="${f1(h * 0.76)}" rx="${f1(w * 0.25)}" fill="${shade(col, 0.28)}" opacity=".55"/>`; }).join('')}</g>`;
      } else if (shape === 'nest') {
        body = Array.from({ length: 14 }, (_, k) => { const rr = R * (0.35 + rnd() * 0.65), a = rnd() * 6.28, sw = 2.6 + rnd() * 1.6; return `<ellipse cx="${f1(cx + (rnd() - 0.5) * R * 0.3)}" cy="${f1(cy + (rnd() - 0.5) * R * 0.3)}" rx="${f1(rr)}" ry="${f1(rr * (0.7 + rnd() * 0.3))}" transform="rotate(${Math.round((a * 180) / Math.PI)} ${cx} ${cy})" fill="none" stroke="${shade(col, (k % 3 - 1) * 0.15)}" stroke-width="${f1(sw)}" stroke-dasharray="${Math.round(rr * 3)} ${Math.round(rr * 1.5)}" stroke-linecap="round"/>`; }).join('');
      } else if (shape === 'stack') {
        body = [1, 0.78, 0.56].map((k, j) => `<circle cx="${f1(cx - j * 1.5)}" cy="${f1(cy - j * 2.5)}" r="${f1(R * k)}" fill="${grad(gid + 'k' + j, shade(col, j * 0.08), j === 2)}" stroke="${shade(col, -0.3)}" stroke-width=".8"/>`).join('');
      } else if (shape === 'sprig') {
        body = Array.from({ length: 7 }, (_, k) => { const a = (k / 7) * 6.28 + rnd(), d = R * (0.15 + rnd() * 0.45), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, lr = R * (0.2 + rnd() * 0.12); return `<g transform="rotate(${Math.round((a * 180) / Math.PI)} ${f1(x)} ${f1(y)})"><path d="M${f1(x - lr)} ${f1(y)} Q ${f1(x)} ${f1(y - lr * 0.75)} ${f1(x + lr)} ${f1(y)} Q ${f1(x)} ${f1(y + lr * 0.75)} ${f1(x - lr)} ${f1(y)}Z" fill="${shade(col, (rnd() - 0.4) * 0.3)}"/><path d="M${f1(x - lr * 0.8)} ${f1(y)} L${f1(x + lr * 0.8)} ${f1(y)}" stroke="${shade(col, -0.35)}" stroke-width=".7"/></g>`; }).join('');
      } else if (shape === 'shard') {
        body = `<g transform="rotate(${rot} ${cx} ${cy})"><path d="M${f1(cx - R * 0.5)} ${f1(cy + R * 0.7)} L${f1(cx + R * 0.15)} ${f1(cy - R * 1.1)} L${f1(cx + R * 0.6)} ${f1(cy + R * 0.45)}Z" fill="${grad(gid, col, true)}" stroke="${shade(col, 0.4)}" stroke-width="1"/></g>`;
      } else if (shape === 'wedge') {
        const rr = R * 0.7;
        body = `<g transform="rotate(${rot} ${cx} ${cy})"><path d="M${f1(cx - rr)} ${cy} A ${f1(rr)} ${f1(rr)} 0 0 0 ${f1(cx + rr)} ${cy} Z" fill="${shade(col, 0.3)}" stroke="${shade(col, -0.25)}" stroke-width="3"/>${[-0.6, -0.2, 0.2, 0.6].map((t) => `<path d="M${cx} ${cy} L${f1(cx + Math.sin(t * 1.4) * rr * 0.85)} ${f1(cy + Math.cos(t * 1.4) * rr * 0.85)}" stroke="${shade(col, 0.55)}" stroke-width="1.2"/>`).join('')}</g>`;
      }
      const h = e.height === 'tall' ? 2 : e.height === 'flat' ? 0 : /pool|swoosh|drizzle|dots/.test(shape) ? 0 : 1;
      spots.push({ i, cx, cy, R: /swoosh/.test(shape) ? R * 1.2 : R });
      return `<g class="pl-el" data-i="${i}" filter="url(#${uidp}-sh${h})"${opts.highlight != null && opts.highlight !== i ? ' opacity=".35"' : ''}>${body}<circle cx="${cx}" cy="${cy}" r="${R + 6}" fill="transparent"/></g>`;
    }).join('');
    // number labels: pushed outward from the plate center, nudged around until they don't collide
    let labels = '';
    if (opts.labels) {
      const placed = [];
      const ink = dark ? '#f6f3ec' : '#15140f';
      spots.forEach((sp) => {
        let a = Math.atan2(sp.cy - 200, sp.cx - 200);
        if (Math.hypot(sp.cx - 200, sp.cy - 200) < 12) a = -Math.PI / 4;
        let lx, ly;
        for (let t = 0; t < 16; t++) {
          const aa = a + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.38;
          const d = sp.R + 14 + Math.floor(t / 8) * 10;
          lx = sp.cx + Math.cos(aa) * d; ly = sp.cy + Math.sin(aa) * d;
          lx = Math.max(12, Math.min(388, lx)); ly = Math.max(12, Math.min(388, ly));
          const clear = placed.every((q) => Math.hypot(q[0] - lx, q[1] - ly) > 21) && spots.every((o) => o === sp || Math.hypot(o.cx - lx, o.cy - ly) > o.R * 0.75);
          if (clear) break;
        }
        placed.push([lx, ly]);
        const ang = Math.atan2(ly - sp.cy, lx - sp.cx);
        const ex = sp.cx + Math.cos(ang) * sp.R * 0.7, ey = sp.cy + Math.sin(ang) * sp.R * 0.7;
        labels += `<g class="pl-num" pointer-events="none"><path d="M${f1(ex)} ${f1(ey)} L${f1(lx - Math.cos(ang) * 9)} ${f1(ly - Math.sin(ang) * 9)}" stroke="${ink}" stroke-opacity=".45" stroke-width="1"/><circle cx="${f1(lx)}" cy="${f1(ly)}" r="9" fill="${ink}" opacity=".92"/><text x="${f1(lx)}" y="${f1(ly + 3.6)}" text-anchor="middle" font-size="10.5" font-family="system-ui, sans-serif" font-weight="600" fill="${dark ? '#15140f' : '#fff'}">${sp.i + 1}</text></g>`;
      });
    }
    return `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" class="plate-svg" role="img" aria-label="Plating sketch: ${esc(c.name || '')}"><defs>${defs.join('')}</defs>${plateG}${shapes}${labels}</svg>`;
  }

  function platingHtml(r, m) {
    if (catKey(r.category) === 'drinks' || catKey(r.category) === 'sauces') return '';
    const P = normalizePlating(m.plating), ref = m.platingRef;
    const busy = platingBusy === r.id;
    const head = `<div class="panel-head"><h2>Plating studio</h2><div class="row">
        <button class="btn small ${P ? 'ghost' : 'primary'}" data-act="plate-sketch" ${busy ? 'disabled' : ''}>${icon('i-sparkle')} ${busy ? 'Designing…' : P ? 'New concepts' : 'Design with Claude'}</button>
        <button class="btn small ghost" data-act="plate-ref">${icon('i-camera')} ${ref ? 'Change' : 'Reference'} photo</button></div></div>`;
    if (!P) {
      return `<section class="panel plating no-print">${head}
        ${busy ? `<div class="plate-loading"><span class="plate-spinner"></span><p>Claude is designing three plating concepts…</p></div>` : `<div class="plate-empty"><svg viewBox="0 0 400 400" class="plate-svg ghost">${plateSvgString({ plate: { type: 'round' }, elements: [] }, { uid: 'ghost' }).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>
          <div><p class="td-big">Get three restaurant-style ways to plate this dish.</p><p class="muted small">Pick the styles you like, use the plates you own, then build it step by step and check your plate against the sketch.</p></div></div>`}
        ${ref ? `<figure class="plate-ref"><img data-photo="${esc(ref)}" data-size="full" alt="Your best plating"><figcaption>Your best plating, the one to match</figcaption></figure>` : ''}
      </section>`;
    }
    const a = Math.min(P.active || 0, P.concepts.length - 1), c = P.concepts[a];
    const review = (P.reviews || []).filter((x) => x.concept === a || x.concept == null).slice(-1)[0];
    return `<section class="panel plating no-print" data-rid="${esc(r.id)}">${head}
      ${P.concepts.length > 1 ? `<div class="plate-tabs" role="tablist">${P.concepts.map((x, i) => `<button role="tab" class="${i === a ? 'on' : ''}" aria-selected="${i === a}" data-act="plate-concept" data-i="${i}"><b>${esc(x.name || 'Concept ' + (i + 1))}</b><small>${esc((PLATE_STYLES.find((s) => s[0] === x.style) || [0, x.style || ''])[1])}</small></button>`).join('')}</div>` : ''}
      <div class="plate-studio">
        <div class="plate-stage ${platingEdit === r.id ? 'editing' : ''}">
          ${plateSvgString(c, { labels: true, uid: 'pl' + a })}
          <div class="plate-tools">
            <button class="btn small" data-act="plate-build">${icon('i-play')} Build it</button>
            <button class="btn small ghost ${platingEdit === r.id ? 'on' : ''}" data-act="plate-edit">${icon('i-pencil')} ${platingEdit === r.id ? 'Done adjusting' : 'Adjust'}</button>
            <label class="btn small ghost">${icon('i-camera')} Check my plate<input type="file" accept="image/*" data-act="plate-check" hidden></label>
            <button class="btn small ghost" data-act="plate-card">${icon('i-download')} Card</button>
          </div>
          ${platingEdit === r.id ? '<p class="muted small center">Drag any component to move it. Changes save automatically.</p>' : ''}
        </div>
        <div class="plate-notes">
          <p class="eyebrow">${esc((c.plate && c.plate.label) || (c.plate && c.plate.type) || 'Plate')}</p>
          ${c.why ? `<p class="plate-why">${esc(c.why)}</p>` : ''}
          <ol class="plate-legend">${(c.elements || []).map((e, i) => `<li data-act="plate-focus" data-i="${i}"><i style="background:${/^#[0-9a-f]{3,8}$/i.test(e.color || '') ? e.color : PLATE_COLORS[i % PLATE_COLORS.length]}"></i><span><b>${esc(e.name)}</b>${e.note ? `<small>${esc(e.note)}</small>` : ''}</span><em>${esc(e.shape || '')}${e.height && e.height !== 'low' ? ' · ' + esc(e.height) : ''}</em></li>`).join('')}</ol>
          ${(c.steps || []).length ? `<p class="eyebrow">Plate it</p><ol class="plate-steps">${c.steps.map((st, k) => `<li data-step="${k}" data-act="plate-focus" data-i="${(c.elements || []).findIndex((e) => e.id === st.el)}">${esc(st.text || st)}</li>`).join('')}</ol>` : ''}
          ${c.garnish ? `<p><b>Garnish:</b> ${esc(c.garnish)}</p>` : ''}
          ${c.tip ? `<p class="tip-pro"><span class="eyebrow">Chef’s move</span>${esc(c.tip)}</p>` : ''}
        </div>
      </div>
      ${review ? plateReviewHtml(review, m) : ''}
      ${ref ? `<figure class="plate-ref"><img data-photo="${esc(ref)}" data-size="full" alt="Your best plating"><figcaption>Your best plating, the one to match</figcaption></figure>` : ''}
    </section>`;
  }
  function plateItHtml(r) {
    const P = normalizePlating(store.meta(r.id).plating);
    if (!P || !P.concepts.length) return '';
    const c = P.concepts[P.active || 0];
    return `<div class="plate-it"><p class="eyebrow">Plate it like this · ${esc(c.name || '')}</p><div class="plate-it-body">${plateSvgString(c, { labels: true, uid: 'pi' })}
      <ol>${(c.steps || []).map((st) => `<li>${esc(st.text || st)}</li>`).join('')}</ol></div>
      <label class="btn small">${icon('i-camera')} Check my plate<input type="file" accept="image/*" data-act="plate-check-cook" data-id="${esc(r.id)}" hidden></label></div>`;
  }
  function plateReviewHtml(rv, m) {
    const runs = m.runs || [];
    return `<div class="plate-review">
      ${rv.photo ? `<img data-photo="${esc(rv.photo)}" alt="Your plate">` : ''}
      <div>
        <p class="eyebrow">Plate check · ${esc(fmtDate(rv.at, { month: 'short', day: 'numeric' }))}</p>
        <p class="pr-score"><b>${esc(String(rv.score))}</b><span>/10</span></p>
        ${rv.summary ? `<p>${esc(rv.summary)}</p>` : ''}
        <div class="pr-cols">${(rv.good || []).length ? `<div><span class="eyebrow">Working</span><ul>${rv.good.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${(rv.fix || []).length ? `<div><span class="eyebrow">Next time</span><ul>${rv.fix.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>
        <div class="row">${rv.photo ? `<button class="btn small ghost" data-act="plate-use-ref" data-pid="${esc(rv.photo)}">Make it my reference</button>` : ''}${runs.length ? `<button class="btn small ghost" data-act="plate-score-run" data-v="${esc(String(rv.score))}">Add to last practice run</button>` : ''}</div>
      </div></div>`;
  }
  let platingBusy = '', platingEdit = '';
  function openPlatingStudio(r) {
    let picked = ['classic', 'modern', 'rustic'];
    sheet.open({ title: 'Design the plate', wide: true, body: `
      <p class="muted small">Pick up to three styles. Claude designs one concept for each, using the plates you own.</p>
      <div class="style-pick">${PLATE_STYLES.map(([k, l, d]) => `<button type="button" class="style-opt ${picked.includes(k) ? 'on' : ''}" data-style="${k}"><b>${l}</b><span>${d}</span></button>`).join('')}</div>
      <label class="field"><span>Your plates &amp; bowls <small>saved for next time</small></span><input id="my-plates" value="${esc(settings.plates || '')}" placeholder="11-inch white rimmed plates, shallow pasta bowls, black slate board"></label>
      <label class="field"><span>Anything to aim for? <small>optional</small></span><input id="plate-goal" placeholder="e.g. more height for a competition, make it feel festive"></label>
      <div class="sheet-foot"><span></span><button class="btn primary" data-go>${icon('i-sparkle')} Design concepts</button></div>`,
    onMount: (el) => {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-style]');
        if (b) {
          const k = b.dataset.style;
          picked = picked.includes(k) ? picked.filter((x) => x !== k) : picked.concat(k).slice(-3);
          $$('[data-style]', el).forEach((x) => x.classList.toggle('on', picked.includes(x.dataset.style)));
        }
        if (e.target.closest('[data-go]')) {
          if (!picked.length) { toast('Pick at least one style'); return; }
          settings.plates = $('#my-plates', el).value.trim(); saveSettings();
          const goal = $('#plate-goal', el).value.trim();
          sheet.close(true); sketchPlating(r, picked, goal);
        }
      });
    } });
  }
  async function sketchPlating(r, styles, goal) {
    await ai.init();
    if (!ai.available()) { sheet.open({ title: 'Plating with Claude', body: aiSetupHtml() }); return; }
    platingBusy = r.id; if (route.name === 'recipe') viewRecipe($('#main'), r.id);
    const styleText = styles.map((k) => { const s = PLATE_STYLES.find((x) => x[0] === k); return `- "${k}": ${s[1]} (${s[2]})`; }).join('\n');
    const prompt = `You are a Michelin-trained chef designing plating for a home cook. Create ${styles.length} distinct plating concept${styles.length > 1 ? 's' : ''} for the recipe below, one per style:
${styleText}
${settings.plates ? `Use only plates they own: ${settings.plates}.` : 'Choose a suitable plate for each.'}
${goal ? `Their goal: ${goal}.` : ''}

Reply with ONLY JSON:
{"concepts":[{"name":"evocative 2-4 word name","style":"one of the style keys above","plate":{"type":"round|coupe|bowl|slate|board","color":"#hex of the plate","label":"plate description"},
"why":"one sentence on the composition (focal point, height, negative space, color contrast)",
"elements":[{"id":"e1","name":"component from the recipe","kind":"protein|starch|veg|sauce|garnish|crunch","shape":"${SHAPES}","x":0-100,"y":0-100,"size":"s|m|l","height":"flat|low|tall","rotation":0-359,"color":"#hex close to the food's real cooked color","note":"short how-to for this component"}],
"steps":[{"text":"plating step in order","el":"element id it places"}],
"garnish":"one line","tip":"one chef's trick specific to this dish"}]}

Coordinates: x and y are percentages of the plate, 50,50 is the center. Keep food inside a radius of about 32 from center on round plates (the rim stays clean), and within 12-88 on slates and boards. Use 3 to 7 elements, odd numbers when it helps, real components only. Sauces are "swoosh", "pool", "dots" or "drizzle"; herbs are "sprig"; crunchy bits are "crumble" or "shard"; sliced proteins are "slices"; noodles and greens are "nest"; citrus wedges are "wedge". Make the concepts genuinely different.

RECIPE
${RB.toMarkdown(r)}`;
    try {
      const text = await ai.ask(prompt, {});
      const j = parseJsonLoose(text);
      const concepts = (j && (j.concepts || (Array.isArray(j) ? j : null))) || [];
      if (!concepts.length || !concepts.every((c) => Array.isArray(c.elements))) throw new Error('Claude didn’t return a plating. Try again.');
      concepts.forEach((c) => { c.elements.forEach((e, i) => { e.id = e.id || 'e' + (i + 1); e.x = +e.x; e.y = +e.y; }); c.steps = (c.steps || []).map((s) => (typeof s === 'string' ? { text: s } : s)); });
      const old = normalizePlating(store.meta(r.id).plating);
      store.setMeta(r.id, { plating: { concepts, active: 0, at: nowIso(), reviews: old ? old.reviews || [] : [] } });
      toast(`${concepts.length} plating concept${concepts.length > 1 ? 's' : ''} ready`);
    } catch (e) {
      toast(e.message === 'NO_KEY' ? 'Add an Anthropic API key in Settings' : e.message || 'Couldn’t design a plating');
    } finally {
      platingBusy = '';
      if (route.name === 'recipe' && route.params.id === r.id) viewRecipe($('#main'), r.id);
    }
  }
  function setPlating(rid, fn) {
    const P = normalizePlating(store.meta(rid).plating); if (!P) return null;
    fn(P); store.setMeta(rid, { plating: P }); return P;
  }
  /** Animate the components appearing in plating order. */
  function buildPlate(sec) {
    const svg = $('.plate-svg', sec); if (!svg) return;
    const steps = $$('.plate-steps li', sec);
    const els = $$('.pl-el', svg), nums = $$('.pl-num', svg);
    const order = steps.length ? steps.map((li) => +li.dataset.i).filter((i) => i >= 0) : els.map((_, i) => i);
    els.forEach((x, i) => { if (!order.includes(i)) order.push(i); });
    els.concat(nums).forEach((x) => { x.style.transition = 'none'; x.style.opacity = '0'; });
    let k = 0;
    const next = () => {
      if (k >= order.length) { steps.forEach((li) => li.classList.remove('now')); nums.forEach((n) => { n.style.transition = 'opacity .4s'; n.style.opacity = '1'; }); return; }
      const i = order[k];
      const el = els[i];
      if (el) { el.style.transition = 'opacity .5s ease, transform .5s cubic-bezier(.2,.7,.2,1)'; el.style.transformOrigin = 'center'; el.style.transformBox = 'fill-box'; el.style.transform = 'scale(.6)'; requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'scale(1)'; }); }
      steps.forEach((li) => li.classList.toggle('now', +li.dataset.i === i));
      k++; setTimeout(next, 1100);
    };
    setTimeout(next, 300);
  }
  function focusPlate(sec, i) {
    $$('.pl-el', sec).forEach((x) => { x.style.transition = 'opacity .25s'; x.style.opacity = i < 0 || +x.dataset.i === i ? '1' : '.25'; });
    $$('.plate-legend li', sec).forEach((li) => li.classList.toggle('now', +li.dataset.i === i));
    clearTimeout(focusPlate.t); focusPlate.t = setTimeout(() => focusPlate(sec, -1), 2200);
  }
  /** Drag components around the plate in adjust mode. */
  function initPlateDrag(root) {
    const stage = $('.plate-stage.editing', root); if (!stage) return;
    const sec = stage.closest('.plating'); const rid = sec.dataset.rid;
    const svg = $('svg', stage);
    let drag = null;
    const toPct = (ev) => {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const P = normalizePlating(store.meta(rid).plating); const c = P.concepts[P.active || 0];
      const rect = /slate|board/.test((c.plate || {}).type || '');
      return rect ? [((p.x - 20) / 360) * 100, ((p.y - 60) / 280) * 100] : [p.x / 4, p.y / 4];
    };
    svg.addEventListener('pointerdown', (ev) => {
      const g = ev.target.closest('.pl-el'); if (!g) return;
      ev.preventDefault(); svg.setPointerCapture(ev.pointerId);
      const [x0, y0] = toPct(ev);
      const P = normalizePlating(store.meta(rid).plating); const e = P.concepts[P.active || 0].elements[+g.dataset.i];
      drag = { g, i: +g.dataset.i, x0, y0, ex: +e.x, ey: +e.y, dx: 0, dy: 0, rect: /slate|board/.test((P.concepts[P.active || 0].plate || {}).type || '') };
      g.classList.add('dragging');
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const [x, y] = toPct(ev); drag.dx = x - drag.x0; drag.dy = y - drag.y0;
      drag.g.setAttribute('transform', `translate(${drag.dx * (drag.rect ? 3.6 : 4)} ${drag.dy * (drag.rect ? 2.8 : 4)})`);
    });
    const end = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (Math.abs(d.dx) + Math.abs(d.dy) < 0.5) { d.g.removeAttribute('transform'); d.g.classList.remove('dragging'); return; }
      setPlating(rid, (P) => { const e = P.concepts[P.active || 0].elements[d.i]; e.x = Math.max(4, Math.min(96, d.ex + d.dx)); e.y = Math.max(4, Math.min(96, d.ey + d.dy)); });
      viewRecipe($('#main'), rid);
    };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  }
  async function checkPlate(r, file) {
    await ai.init();
    if (!(await ai.imagesOk())) { toast('Checking photos needs Claude. Add an API key in Settings.'); return; }
    const P = normalizePlating(store.meta(r.id).plating);
    const c = P ? P.concepts[P.active || 0] : null;
    const sec = $('.plating'); if (sec) { const t = document.createElement('div'); t.className = 'plate-loading'; t.innerHTML = '<span class="plate-spinner"></span><p>Claude is looking at your plate…</p>'; sec.appendChild(t); t.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    try {
      const [pid, img] = await Promise.all([photos.put(file), resizeImage(file, 1568, 0.85)]);
      const prompt = `You are a supportive Michelin-level chef judging a home cook's plating of "${r.title}" from a photo.
${c ? `They were aiming for this concept: ${JSON.stringify({ name: c.name, plate: c.plate, why: c.why, elements: c.elements.map((e) => ({ name: e.name, shape: e.shape, x: e.x, y: e.y, size: e.size, height: e.height })) })}` : ''}
Judge composition, height, color contrast, cleanliness of the rim, portion and how close it is to the concept. Reply with ONLY JSON:
{"score": 1-10, "summary": "one encouraging sentence", "good": ["2-3 specific things working"], "fix": ["2-3 specific, practical changes for next time"]}`;
      const text = await ai.ask(prompt, { images: [img] });
      const j = parseJsonLoose(text);
      if (!j || j.score == null) throw new Error('Couldn’t read the plate. Try a brighter photo from above.');
      const m = store.meta(r.id);
      const review = { at: nowIso(), score: Math.max(1, Math.min(10, Math.round(+j.score))), summary: String(j.summary || ''), good: (j.good || []).slice(0, 3).map(String), fix: (j.fix || []).slice(0, 3).map(String), photo: pid, concept: P ? P.active || 0 : null };
      const patch = { photos: (m.photos || []).concat(pid) };
      if (P) { P.reviews = (P.reviews || []).concat(review).slice(-6); patch.plating = P; } else patch.plating = { concepts: [], active: 0, reviews: [review] };
      store.setMeta(r.id, patch);
      toast(`Plate check: ${review.score}/10`);
      if (cook.state) { $$('.plate-loading').forEach((x) => x.remove()); sheet.open({ title: 'Plate check', wide: true, body: plateReviewHtml(review, store.meta(r.id)).replace(/<div class="row">[\s\S]*?<\/div>\s*<\/div><\/div>$/, '</div></div>'), onMount: (el) => hydratePhotos(el) }); return; }
    } catch (e) { toast(e.message === 'NO_KEY' ? 'Add an API key in Settings' : e.message || 'Couldn’t check the plate'); }
    if (route.name === 'recipe') viewRecipe($('#main'), r.id);
  }
  /** Export a plating card (PNG) with the sketch, components and steps. */
  async function plateCard(r) {
    const P = normalizePlating(store.meta(r.id).plating); if (!P) return;
    const c = P.concepts[P.active || 0];
    const svg = plateSvgString(c, { labels: true, uid: 'card' });
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const W = 1080, H = 1500, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const { serif, sans } = BRAND;
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* */ }
    x.fillStyle = BRAND.cream; x.fillRect(0, 0, W, H);
    x.fillStyle = BRAND.brassText; x.font = `500 24px ${sans}`; if ('letterSpacing' in x) x.letterSpacing = '5px';
    x.fillText(('plating · ' + (c.name || '')).toLowerCase(), 80, 96); if ('letterSpacing' in x) x.letterSpacing = '0px';
    x.fillStyle = BRAND.green; x.font = `500 66px ${serif}`; x.fillText(r.title.replace(/\s*\(.*\)$/, '').slice(0, 34), 80, 168);
    x.drawImage(img, 140, 200, 800, 800);
    let y = 1060; x.font = `400 26px ${sans}`;
    (c.elements || []).forEach((e, i) => { const col = i % 2, row = Math.floor(i / 2); x.fillStyle = e.color || PLATE_COLORS[i % 7]; x.beginPath(); x.arc(92 + col * 470, y + row * 44 - 9, 9, 0, 6.3); x.fill(); x.fillStyle = BRAND.ink; x.fillText(`${i + 1}. ${e.name}`.slice(0, 30), 112 + col * 470, y + row * 44); });
    y += Math.ceil((c.elements || []).length / 2) * 44 + 30;
    x.fillStyle = BRAND.ink2; x.font = `400 23px ${sans}`;
    (c.steps || []).slice(0, 6).forEach((s, k) => { if (y < H - 130) { x.fillText(`${k + 1}  ${String(s.text || s).slice(0, 78)}`, 80, y); y += 36; } });
    await drawSignature(x, 80, H - 44, 64);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
    saveFile(blob, RB.slugify(r.title) + '-plating.png', { share: true, title: r.title });
  }
  function openPlatingRef(r) {
    const m = store.meta(r.id);
    sheet.open({ title: 'Reference photo', body: `<p class="muted small">Pick the photo of your best plating. It shows on the recipe and when you finish cooking.</p>
      <div class="my-photos pick">${(m.photos || []).map((id) => `<button class="ph ${m.platingRef === id ? 'on' : ''}" data-ref="${esc(id)}"><img data-photo="${esc(id)}" alt=""></button>`).join('')}
      <label class="ph-add">${icon('i-camera')}<span>New photo</span><input type="file" accept="image/*" data-act="plate-ref-upload" data-id="${esc(r.id)}" hidden></label></div>
      ${m.platingRef ? '<div class="row end"><button class="btn small ghost" data-ref="">Remove reference</button></div>' : ''}`,
    onMount: (el) => {
      hydratePhotos(el);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ref]'); if (!b) return;
        store.setMeta(r.id, { platingRef: b.dataset.ref }); sheet.close(true); viewRecipe($('#main'), r.id);
      });
    } });
  }
  function pairingHtml(r) {
    const p = RK.pairDrink(r, store.recipes);
    if (!p) return '';
    return `<section class="panel pairing no-print">
      <div class="panel-head"><h2>Pair it with</h2><button class="btn small ghost" data-act="pair-ask">${icon('i-sparkle')} Ask Claude</button></div>
      <dl class="pair-list"><div><dt>Wine &amp; beer</dt><dd>${esc(p.wine)}</dd></div><div><dt>Cocktail</dt><dd>${esc(p.cocktail)}</dd></div><div><dt>Zero-proof</dt><dd>${esc(p.zero)}</dd></div></dl>
      ${p.book.length ? `<p class="pair-book"><span class="eyebrow">From your book</span>${p.book.map((d) => `<a href="#/r/${encodeURIComponent(d.id)}">${esc(d.title)}</a>`).join(' · ')}</p>` : ''}
    </section>`;
  }
  function storyHtml(r, m) {
    const st = m.story;
    if (!hasStory(m)) {
      return `<section class="panel story empty-story no-print"><div class="story-cta">${icon('i-quote', 'story-ic')}<div><h3>The story behind it</h3><p class="muted small">Who taught you this? Record them telling it in their own words and keep it with the recipe.</p></div>
        <button class="btn small" data-act="story-edit">${icon('i-mic')} Add the story</button></div></section>`;
    }
    return `<section class="panel story">
      <div class="panel-head"><h2>The story</h2><button class="btn small ghost no-print" data-act="story-edit">${icon('i-pencil')} Edit</button></div>
      ${st.by ? `<p class="story-by">As told by <b>${esc(st.by)}</b>${st.at ? ' · ' + esc(fmtDate(st.at, { month: 'long', year: 'numeric' })) : ''}</p>` : ''}
      ${st.audio ? `<audio controls preload="none" data-audio="${esc(st.audio)}"></audio>` : ''}
      ${st.text ? `<blockquote class="story-text">${blockMd(st.text)}</blockquote>` : ''}
    </section>`;
  }
  function hydrateAudio(root) {
    $$('audio[data-audio]', root || document).forEach(async (a) => {
      const u = await photos.url(a.dataset.audio, 'raw');
      if (u) a.src = u; else a.outerHTML = '<p class="muted small">The recording was made on another device.</p>';
    });
  }
  function openStoryEditor(r) {
    const m = store.meta(r.id);
    const st = Object.assign({ by: '', text: '', audio: '' }, m.story || {});
    let rec = null, chunks = [], newBlob = null, removeAudio = false, stream = null, dictation = null;
    const canRecord = !!(navigator.mediaDevices && window.MediaRecorder);
    sheet.open({ title: 'The story', wide: true, body: `
      <form class="story-form">
        <label class="field"><span>As told by</span><input name="by" value="${esc(st.by)}" placeholder="e.g. Grandma Lorna"></label>
        <div class="field"><span>Recording <small>${canRecord ? 'stays on this device' : 'not supported in this browser'}</small></span>
          <div class="rec-row">
            ${canRecord ? `<button type="button" class="btn rec-btn" data-rec>${icon('i-mic')} Record</button>` : ''}
            <span class="rec-time muted small"></span>
            <audio controls class="rec-audio" ${st.audio ? `data-audio="${esc(st.audio)}"` : 'hidden'}></audio>
            ${st.audio ? '<button type="button" class="linkish" data-rm-audio>Remove recording</button>' : ''}
          </div>
          ${voice.supported && canRecord ? '<p class="muted small">While you record, their words are written into the story below so you can tidy them up.</p>' : ''}
        </div>
        <label class="field"><span>The story</span><textarea name="text" rows="8" placeholder="Where it comes from, who made it, the little tricks they swore by…">${esc(st.text)}</textarea></label>
        <div class="sheet-foot"><span></span><button class="btn primary" type="submit">${icon('i-check')} Save story</button></div>
      </form>`,
    onClose: () => { try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) { /* */ } if (stream) stream.getTracks().forEach((t) => t.stop()); if (dictation) voice.stop(); },
    onMount: (el) => {
      hydrateAudio(el);
      const ta = $('textarea', el), btn = $('[data-rec]', el), time = $('.rec-time', el), audio = $('.rec-audio', el);
      let t0 = 0, tick = null;
      const stopAll = () => { if (rec && rec.state !== 'inactive') rec.stop(); if (dictation) { voice.stop(); dictation = null; } clearInterval(tick); };
      if (btn) btn.addEventListener('click', async () => {
        if (rec && rec.state === 'recording') { stopAll(); return; }
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { toast('Microphone access was blocked'); return; }
        chunks = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = () => {
          newBlob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          audio.hidden = false; audio.removeAttribute('data-audio'); audio.src = URL.createObjectURL(newBlob);
          btn.innerHTML = icon('i-mic') + ' Record again'; btn.classList.remove('recording');
          stream.getTracks().forEach((t) => t.stop()); stream = null;
        };
        rec.start(); t0 = Date.now();
        btn.innerHTML = icon('i-x') + ' Stop'; btn.classList.add('recording');
        tick = setInterval(() => { time.textContent = '● ' + RB.fmtDuration((Date.now() - t0) / 1000); }, 500);
        if (voice.supported) {
          dictation = voice.start({ keepAlive: true, interim: false, onFinal: (t) => { if (t) { ta.value = ta.value.replace(/\s+$/, '') + (ta.value.trim() ? ' ' : '') + t; } } });
        }
      });
      const rm = $('[data-rm-audio]', el);
      if (rm) rm.addEventListener('click', () => { removeAudio = true; newBlob = null; audio.hidden = true; rm.remove(); });
      $('form', el).addEventListener('submit', async (e) => {
        e.preventDefault(); stopAll();
        await new Promise((res) => setTimeout(res, 250));
        const fd = new FormData(e.target);
        const out = { by: String(fd.get('by') || '').trim(), text: String(fd.get('text') || '').trim(), audio: st.audio, at: st.at || nowIso() };
        try {
          if (newBlob) { if (st.audio) await photos.del(st.audio); out.audio = await photos.putRaw(newBlob); }
          else if (removeAudio && st.audio) { await photos.del(st.audio); out.audio = ''; }
        } catch (err) { toast('Couldn’t save the recording on this device'); }
        store.setMeta(r.id, { story: out }); sheet.close(true); toast('Story saved'); viewRecipe($('#main'), r.id);
      });
    } });
  }

  // ======================================================================
  // Version history
  // ======================================================================
  const recipeLines = (r) => ({ ing: r.ingredients.flatMap((g) => (g.name ? ['— ' + g.name] : []).concat(g.items)), steps: r.steps.flatMap((g) => g.items), notes: r.notes || [] });
  const diffLines = (a, b) => { const A = new Set(a), B = new Set(b); return { removed: a.filter((x) => !B.has(x)), added: b.filter((x) => !A.has(x)) }; };
  function changeSummary(old, cur) {
    const o = recipeLines(old), c = recipeLines(cur);
    const parts = [];
    const n = (d) => Math.max(d.removed.length, d.added.length);
    const ni = n(diffLines(o.ing, c.ing)), ns = n(diffLines(o.steps, c.steps)), nn = n(diffLines(o.notes, c.notes));
    if (old.title !== cur.title) parts.push('title');
    if (ni) parts.push(ni + ' ingredient' + (ni > 1 ? 's' : ''));
    if (ns) parts.push(ns + ' step' + (ns > 1 ? 's' : ''));
    if (nn) parts.push('notes');
    if (old.time !== cur.time || old.yield !== cur.yield) parts.push('time/yield');
    if (old.description !== cur.description) parts.push('description');
    return parts.length ? parts.join(', ') : 'small edits';
  }
  function openVersions(r) {
    const list = versions.list(r.id);
    const diffHtml = (old, cur, label) => {
      const o = recipeLines(old), c = recipeLines(cur);
      const sec = (title, d) => (d.removed.length || d.added.length ? `<h4>${title}</h4><ul class="diff">${d.removed.map((x) => `<li class="rm">${inlineMd(x)}</li>`).join('')}${d.added.map((x) => `<li class="add">${inlineMd(x)}</li>`).join('')}</ul>` : '');
      const meta = [['Title', 'title'], ['Time', 'time'], ['Yield', 'yield']].filter(([, k]) => (old[k] || '') !== (cur[k] || '')).map(([l, k]) => `<li class="rm">${l}: ${esc(old[k] || '—')}</li><li class="add">${l}: ${esc(cur[k] || '—')}</li>`).join('');
      const body = (meta ? `<h4>Details</h4><ul class="diff">${meta}</ul>` : '') + sec('Ingredients', diffLines(o.ing, c.ing)) + sec('Method', diffLines(o.steps, c.steps)) + sec('Notes', diffLines(o.notes, c.notes));
      return `<p class="eyebrow">${esc(label)}</p>${body || '<p class="muted small">No differences in ingredients, method or notes.</p>'}`;
    };
    sheet.open({ title: 'Version history', wide: true, body: list.length ? `
      <p class="muted small">Every time you save an edit, the previous version is kept here on this device (last 25).</p>
      <ul class="versions">
        <li class="current"><b>v${list.length + 1}</b><span>Current · ${esc(fmtDate(r.updatedAt, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></li>
        ${list.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => `<li><b>v${i + 1}</b><span>${esc(fmtDate(v.at, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))} · <small>since then: ${esc(changeSummary(v.r, (list[i + 1] || { r }).r))}</small></span>
          <button class="btn small ghost" data-cmp="${i}">Compare</button><button class="btn small ghost" data-restore="${i}">Restore</button></li>`).join('')}
      </ul>
      <div class="diff-view" hidden></div>` : '<p class="muted">No earlier versions yet. Each time you save an edit, the version before it is kept here so you can compare and roll back.</p>',
    onMount: (el) => el.addEventListener('click', async (e) => {
      const c = e.target.closest('[data-cmp]'), rs = e.target.closest('[data-restore]');
      if (c) {
        const i = +c.dataset.cmp; const dv = $('.diff-view', el);
        dv.hidden = false; dv.innerHTML = diffHtml(list[i].r, r, `v${i + 1} → current`); dv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (rs) {
        const i = +rs.dataset.restore;
        if (!(await ask(`Restore v${i + 1}? The current version is kept in the history.`, { ok: 'Restore' }))) { openVersions(store.byId(r.id)); return; }
        const back = normalizeRecipe(JSON.parse(JSON.stringify(list[i].r)));
        back.id = r.id; back.createdAt = r.createdAt;
        store.upsert(back); toast(`Restored v${i + 1}`); viewRecipe($('#main'), r.id);
      }
    }) });
  }

  // ======================================================================
  // Leftovers
  // ======================================================================
  const leftovers = {
    list() { return LS.get(K.leftovers, []); },
    save(l) { LS.set(K.leftovers, l); },
    daysLeft(x) { const d = new Date(x.until); const t = new Date(); t.setHours(0, 0, 0, 0); d.setHours(0, 0, 0, 0); return Math.round((d - t) / 86400000); },
    label(x) { const n = this.daysLeft(x); return n < 0 ? 'past due' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : n + ' days'; },
    name(x) { return RK.parseIngredient(x.text).name || x.text.toLowerCase(); },
  };

  const LO_STOP = new Set('half quarter bunch bunches cup cups tbsp tsp leftover leftovers some piece pieces container bowl bag about little bit of the and with from cooked extra small large'.split(' '));
  const loWords = (x) => RK.normalizeName(x.text.replace(/^[\d\s/½¼¾⅓⅔.]+/, '')).split(/[^a-zñéíóú]+/).filter((w) => w.length > 3 && !LO_STOP.has(w)).map(RK.singular);
  /** Recipes that use up your leftovers, the ones about to turn first. */
  function leftoverIdeas(have) {
    const los = leftovers.list();
    if (!los.length) return [];
    const all = have.concat(los.map((x) => leftovers.name(x)));
    return store.recipes.map((r) => {
      const text = norm(r.title + ' ' + r.ingredients.flatMap((g) => g.items).join(' ')).split(/[^a-zñéíóú]+/).map(RK.singular);
      const set = new Set(text);
      const uses = los.filter((lo) => { const w = loWords(lo); return w.length && w.some((x) => set.has(x)); });
      return { recipe: r, uses };
    }).filter((e) => e.uses.length).map((e) => {
      const fit = RK.whatCanIMake(all, [e.recipe], staplesList())[0] || { missing: [] };
      return Object.assign(e, { urgency: Math.min(...e.uses.map((x) => leftovers.daysLeft(x))), missing: fit.missing });
    }).sort((a, b) => a.urgency - b.urgency || b.uses.length - a.uses.length || a.missing.length - b.missing.length).slice(0, 8);
  }

  // ======================================================================
  // Day-of schedule: work backward from when you want to eat
  // ======================================================================
  const fmtClock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function openSchedule(rs, opts) {
    opts = opts || {};
    rs = rs.filter((r) => r.steps.length);
    if (!rs.length) { toast('These recipes have no steps to schedule'); return; }
    const base = opts.day ? new Date(opts.day + 'T00:00') : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    let date = base.getFullYear() + '-' + pad(base.getMonth() + 1) + '-' + pad(base.getDate());
    let time = opts.time || '19:00';
    const toMd = (s) => {
      const out = [];
      const ahead = s.warnings.filter((w) => w.kind === 'ahead');
      if (ahead.length) out.push('**Ahead of time**', ...ahead.map((w) => '- ' + w.text), '');
      let last = '';
      s.events.forEach((e) => { const c = fmtClock(e.at); if (c !== last) { out.push((last ? '\n' : '') + '**' + c + '**'); last = c; } out.push(`- ${e.dish.replace(/\s*\(.*\)$/, '')}: ${e.text.split(/(?<=\.)\s/)[0].slice(0, 110)}`); });
      out.push('', '**' + fmtClock(s.serve) + '**', '- Serve');
      return out.join('\n');
    };
    let current = null;
    const draw = (el) => {
      const serveAt = new Date(date + 'T' + time);
      if (isNaN(serveAt)) return;
      const s = current = RK.schedule(rs, serveAt);
      const lead = Math.round((s.serve - s.start) / 60000);
      $('.sched-out', el).innerHTML = `
        <p class="sched-sum">Start at <b>${fmtClock(s.start)}</b> · ${lead >= 60 ? Math.floor(lead / 60) + ' h ' + (lead % 60 ? (lead % 60) + ' min ' : '') : lead + ' min '}before serving${s.start < Date.now() && s.serve > Date.now() ? ' · <span class="error-text">that’s already passed</span>' : ''}</p>
        ${s.warnings.length ? `<ul class="sched-warn">${s.warnings.map((w) => `<li class="${w.kind}">${icon(w.kind === 'oven' ? 'i-flame' : 'i-clock')}<span>${esc(w.text)}</span></li>`).join('')}</ul>` : ''}
        <div class="sched-dishes">${s.dishes.map((d) => `<span style="--cat:var(--c-${catKey((store.byId(d.id) || {}).category)})"><i></i>${esc(d.title.replace(/\s*\(.*\)$/, ''))} <b>${fmtClock(d.start)}</b></span>`).join('')}</div>
        <ol class="sched-list">${s.events.map((e) => `<li class="${e.first ? 'first' : ''}" style="--cat:var(--c-${catKey((store.byId(e.id) || {}).category)})"><time>${fmtClock(e.at)}</time><div><small>${esc(e.dish.replace(/\s*\(.*\)$/, ''))} · step ${e.n} · ${e.minutes} min</small><p>${esc(e.text.length > 150 ? e.text.slice(0, 148) + '…' : e.text)}</p></div></li>`).join('')}
          <li class="serve"><time>${fmtClock(s.serve)}</time><div><p><b>Serve</b></p></div></li></ol>`;
    };
    sheet.open({ title: opts.title ? 'Timing · ' + opts.title : 'Timing', wide: true, body: `
      <div class="sched-form"><label class="field"><span>Serve on</span><input type="date" value="${date}" data-k="date"></label><label class="field"><span>At</span><input type="time" value="${time}" data-k="time" step="300"></label></div>
      <p class="muted small">Times come from each recipe’s timers and stated total time. Real kitchens vary, so give yourself a cushion.</p>
      <div class="sched-out"></div>
      <div class="sheet-foot">
        ${opts.collection ? '<button class="btn ghost" data-save-tl>Save as collection timeline</button>' : ''}<button class="btn ghost" data-copy>${icon('i-copy')} Copy</button><span></span>
        ${rs.length > 1 ? `<a class="btn primary" href="#/cook/${rs.slice(0, 6).map((r) => encodeURIComponent(r.id)).join(',')}">${icon('i-play')} Cook together</a>` : `<a class="btn primary" href="#/r/${encodeURIComponent(rs[0].id)}/cook">${icon('i-play')} Start cooking</a>`}
      </div>`,
    onMount: (el) => {
      draw(el);
      $$('[data-k]', el).forEach((inp) => inp.addEventListener('input', () => { if (inp.dataset.k === 'date') date = inp.value; else time = inp.value; draw(el); }));
      $('[data-copy]', el).addEventListener('click', () => current && copyText(RB.stripMd(toMd(current)).replace(/\n\n+/g, '\n\n'), 'Schedule copied'));
      const sv = $('[data-save-tl]', el);
      if (sv) sv.addEventListener('click', () => {
        const c = JSON.parse(JSON.stringify(store.byCollection(opts.collection)));
        c.timeline = toMd(current); store.saveCollection(c); sheet.close(true); toast('Saved as the collection’s timeline'); render();
      });
    } });
  }

  // ======================================================================
  // Search everything (⌘K / "/")
  // ======================================================================
  const recentViewed = () => LS.get('wrb.recent', []).filter((id) => store.byId(id));
  function paletteItems(q) {
    const t = norm(q).trim();
    const today = RK.dateKey(new Date());
    const lc = LS.get('wrb.lastCook', null);
    const actions = [
      ['Plan tonight’s dinner', 'i-calendar', () => openPlanPicker(today), 'plan meal today dinner'],
      ['This week’s meal plan', 'i-calendar', () => go('#/plan'), 'plan week calendar'],
      ['Groceries', 'i-bag', () => go('#/groceries'), 'shopping list grocery'],
      ['Cook journal & photos', 'i-camera', () => go('#/journal'), 'journal cooks log photos gallery tweaks'],
      ['What can I make?', 'i-basket', () => go('#/pantry'), 'pantry fridge ingredients have'],
      ['Leftovers to use up', 'i-clock', () => go('#/pantry'), 'leftovers use soon'],
      ['Collections', 'i-grid', () => go('#/collections'), 'menus occasion'],
      ['Techniques & tips', 'i-chef', () => go('#/tips'), 'notebook chef tips cheat codes'],
      ['Add a recipe', 'i-plus', () => go('#/add'), 'new import link voice photo chat'],
      ['Settings', 'i-gear', () => go('#/settings'), 'preferences sync units text size theme'],
      ['Text size & display', 'i-gear', () => { go('#/settings'); setTimeout(() => { const a = document.getElementById('set-appearance'); if (a) a.scrollIntoView({ behavior: 'smooth' }); }, 80); }, 'font accessibility bigger larger dark mode theme'],
      ['Take the tour', 'i-sparkle', () => openTour(), 'help tour features new'],
    ];
    if (lc && !lc.done) actions.unshift(['Continue cooking: ' + lc.title, 'i-play', () => go(lc.hash), 'resume continue cooking']);
    const out = [];
    const acts = t ? actions.filter((a) => norm(a[0] + ' ' + a[3]).includes(t)) : actions.slice(0, 6);
    acts.forEach((a) => out.push({ group: 'Go to', label: a[0], icon: a[1], run: a[2] }));
    const recipes = t ? search(q).slice(0, 8).map((x) => x.r) : recentViewed().map((id) => store.byId(id)).slice(0, 6);
    recipes.forEach((r) => out.push({ group: t ? 'Recipes' : 'Recently viewed', label: r.title, sub: [r.category, r.time && r.time.replace(/\s*\(.*\)$/, '')].filter(Boolean).join(' · '), art: r, run: () => go('#/r/' + encodeURIComponent(r.id)) }));
    if (t) {
      store.book.collections.filter((c) => norm(c.name + ' ' + c.description).includes(t)).slice(0, 3)
        .forEach((c) => out.push({ group: 'Collections', label: c.name, sub: colRecipes(c).length + ' recipes', icon: 'i-grid', run: () => go('#/c/' + encodeURIComponent(c.id)) }));
      allTips().filter((x) => norm(x.title + ' ' + x.rule).includes(t)).slice(0, 4)
        .forEach((x) => out.push({ group: 'Techniques', label: x.title, sub: x.rule, icon: 'i-chef', run: () => go('#/tips?t=' + encodeURIComponent(x.id)) }));
      out.push({ group: 'Search', label: `Every recipe that mentions “${q.trim()}”`, icon: 'i-search', run: () => { ui.q = q.trim(); go('#/'); setTimeout(() => { const i = $('#q'); if (i) i.value = ui.q; renderResults(); }, 30); } });
    }
    return out;
  }
  function openPalette() {
    if (sheet.el && sheet.el.classList.contains('palette')) return;
    let items = [], sel = 0;
    sheet.open({ title: 'Search everything', cls: 'palette', body: `
      <div class="searchbar pal-search">${icon('i-search', 'lead')}<input id="pal-q" type="search" placeholder="Recipes, ingredients, techniques, actions…" autocomplete="off" aria-label="Search everything" autofocus></div>
      <div class="pal-list" role="listbox" aria-label="Results"></div>
      <p class="pal-hint muted small"><kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p>`,
    onMount: (el) => {
      const inp = $('#pal-q', el), list = $('.pal-list', el);
      const draw = () => {
        items = paletteItems(inp.value); sel = Math.min(sel, Math.max(0, items.length - 1));
        let lastGroup = '';
        list.innerHTML = items.map((it, i) => { const head = it.group !== lastGroup ? `<p class="pal-group">${esc(it.group)}</p>` : ''; lastGroup = it.group;
          return head + `<button class="pal-item ${i === sel ? 'on' : ''}" role="option" aria-selected="${i === sel}" data-i="${i}">${it.art ? `<span class="pal-art">${artHtml(it.art, store.meta(it.art.id), 'mini')}</span>` : `<span class="pal-ic">${icon(it.icon || 'i-search')}</span>`}<span class="pal-txt"><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`; }).join('') || '<p class="muted small pal-empty">Nothing found. Try an ingredient, a dish or a technique.</p>';
        hydratePhotos(list);
      };
      const run = (i) => { const it = items[i]; if (!it) return; sheet.close(true); it.run(); };
      inp.addEventListener('input', () => { sel = 0; draw(); });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); draw(); const b = $('.pal-item.on', list); if (b) b.scrollIntoView({ block: 'nearest' }); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); const b = $('.pal-item.on', list); if (b) b.scrollIntoView({ block: 'nearest' }); }
        else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
      });
      list.addEventListener('click', (e) => { const b = e.target.closest('.pal-item'); if (b) run(+b.dataset.i); });
      draw();
      inp.focus(); setTimeout(() => inp.focus(), 30);
    } });
  }

  // ======================================================================
  // Tour + "new" dots
  // ======================================================================
  const TOUR = [
    ['i-search', 'Search everything', 'Press / or ⌘K, or tap the search icon, to jump to any recipe, technique, collection or action.'],
    ['i-calendar', 'Plan the week', 'Drop dishes on days, get pairing ideas, see a timing plan that works back from dinner time, and send the week to groceries.'],
    ['i-basket', 'What can I make?', 'List what you have, or snap your fridge. Log leftovers and get recipes that use them before they turn.'],
    ['i-stopwatch', 'Practice runs', 'Time every step in cooking mode, score taste, plating and timing, and watch your runs get faster.'],
    ['i-sparkle', 'Plating studio', 'Claude designs plating concepts for any dish. Build it step by step, then check your plate against the sketch.'],
    ['i-tablet', 'Countertop view', 'Big type, ingredients beside steps and the screen kept on. Open it from any recipe’s action row.'],
  ];
  function openTour() {
    let k = 0;
    const body = () => `<div class="tour"><div class="tour-ic">${icon(TOUR[k][0])}</div><p class="eyebrow">${k + 1} of ${TOUR.length}</p><h3>${esc(TOUR[k][1])}</h3><p>${esc(TOUR[k][2])}</p>
      <div class="tour-dots">${TOUR.map((_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>
      <div class="sheet-foot"><button class="btn ghost" data-t="skip">${k ? 'Back' : 'Skip'}</button><span></span><button class="btn primary" data-t="next">${k === TOUR.length - 1 ? 'Start cooking' : 'Next'}</button></div></div>`;
    sheet.open({ title: 'What’s here', cls: 'tour-sheet', body: body(), onMount: (el) => el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      if (b.dataset.t === 'next') { if (k === TOUR.length - 1) { sheet.close(true); LS.set(K.tips, true); const tip = $('.tour-tip'); if (tip) tip.remove(); return; } k++; }
      else if (k) k--; else { sheet.close(true); return; }
      $('.sheet-content', el).innerHTML = body();
    }) });
  }
  const NEW_NAV = ['plan', 'collections', 'tips'];
  function updateNewDots() {
    const seen = LS.get('wrb.seen', {});
    if (NEW_NAV.includes(navFor(route.name)) && !seen[navFor(route.name)]) { seen[navFor(route.name)] = true; LS.set('wrb.seen', seen); }
    $$('[data-nav]').forEach((a) => a.classList.toggle('has-new', NEW_NAV.includes(a.dataset.nav) && !seen[a.dataset.nav]));
  }

  // ======================================================================
  // GitHub sync
  // ======================================================================
  const b64encode = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64decode = (b64) => { const bin = atob(String(b64).replace(/\s/g, '')); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return new TextDecoder().decode(bytes); };
  const sync = {
    busy: false, timer: null,
    enabled() { return !!(settings.gh.token && settings.gh.repo && settings.gh.path); },
    schedule() { if (!this.enabled() || !settings.gh.auto) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.run(true), 4000); },
    status(msg) { const el = $('#sync-status'); if (el) el.textContent = msg; },
    async run(quiet) {
      if (!this.enabled() || this.busy) return;
      this.busy = true; this.status('Syncing…');
      const { token, repo, branch, path } = settings.gh;
      const url = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
      const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const res = await fetch(url + '?ref=' + encodeURIComponent(branch) + '&t=' + Date.now(), { headers, cache: 'no-store' });
          let sha = null, changed = 0, remoteText = '';
          if (res.status === 200) {
            const j = await res.json();
            sha = j.sha;
            remoteText = j.content ? b64decode(j.content) : '';
            if (!remoteText && j.download_url) remoteText = await (await fetch(j.download_url, { cache: 'no-store' })).text();
            if (remoteText) changed = store.merge(JSON.parse(remoteText));
          } else if (res.status !== 404) {
            throw new Error(res.status === 401 ? 'Token rejected (401). Check it hasn’t expired.' : res.status === 403 ? 'Token lacks permission (403). It needs Contents: read & write.' : 'GitHub error ' + res.status);
          }
          const data = store.exportData();
          const body = JSON.stringify(data, null, 1) + '\n';
          // Only write when our copy differs from what's there
          let same = false;
          const keyOf = (d) => JSON.stringify([d.recipes, d.deleted, d.meta, d.plan || {}, d.collections || [], d.collectionsDeleted || {}, d.customTips || [], d.tipsDeleted || {}]);
          try { const r = JSON.parse(remoteText || 'null'); same = r && keyOf(r) === keyOf(data); } catch (e) { /* */ }
          if (!same) {
            const put = await fetch(url, { method: 'PUT', headers, body: JSON.stringify({ message: 'Update recipe book (' + data.recipes.length + ' recipes)', content: b64encode(body), branch, sha: sha || undefined }) });
            if (put.status === 409 || put.status === 422) { if (attempt === 0) continue; }
            if (!put.ok) throw new Error('Could not save to GitHub (' + put.status + ')');
          }
          settings.gh.lastSync = nowIso(); saveSettings();
          store.book.seedAt = ''; LS.set(K.book, store.book);
          this.status('Last synced ' + new Date().toLocaleString());
          if (changed) { index.dirty = true; if (!cook.state && !['edit'].includes(route.name)) render(); }
          if (!quiet) toast(changed ? `Synced · ${changed} update${changed === 1 ? '' : 's'} pulled in` : 'Synced');
          break;
        }
      } catch (e) {
        this.status('Sync failed: ' + e.message);
        if (!quiet) toast('Sync failed: ' + e.message);
      } finally { this.busy = false; }
    },
  };

  // ======================================================================
  // File import
  // ======================================================================
  async function importFile(file) {
    const text = await file.text();
    if (/\.html?$/i.test(file.name) || /^\s*<(!doctype|html)/i.test(text)) {
      const md = (text.match(/<script type="text\/markdown" id="wrb-recipe">([\s\S]*?)<\/script>/) || [])[1];
      const list = md ? RB.parseText(md.replace(/<\\\/script/gi, '</script')) : RB.parseHtml(text, '');
      go('#/add/chat'); setTimeout(() => handleParsed(list), 30); return;
    }
    if (/\.json$/i.test(file.name) || /^\s*[{[]/.test(text)) {
      try {
        const data = JSON.parse(text);
        if (data && data.format === 'waynesdays-recipes') {
          const n = store.merge(data, { restore: true });
          LS.set(K.book, store.book); index.dirty = true;
          toast(`Backup merged · ${n} change${n === 1 ? '' : 's'}`); sync.schedule(); render(); return;
        }
        const list = RB.fromAnyJson(data);
        if (list.length) { go('#/add/chat'); setTimeout(() => handleParsed(list), 30); return; }
      } catch (e) { /* fall through to text */ }
    }
    const book = RB.parseBook(text);
    const good = book.recipes.filter((r) => r.ingredients.length || r.steps.length || r.extras.length);
    const list = good.length > 1 ? good : RB.parseText(text);
    go('#/add/chat');
    setTimeout(() => handleParsed(list), 30);
  }

  // ======================================================================
  // Global event delegation
  // ======================================================================
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) {
      // close open menus when clicking elsewhere
      $$('details.menu[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
      return;
    }
    const act = el.dataset.act;
    const rid = route.params.id;
    const r = rid ? store.byId(rid) : null;
    switch (act) {
      // library
      case 'cat': ui.cat = el.dataset.cat; saveUi(); $$('.cats .chip').forEach((c) => c.classList.toggle('on', c === el)); renderResults(); break;
      case 'filters': openFilters(); break;
      case 'toggle-fav-filter': ui.fav = !ui.fav; saveUi(); refreshFilters(); break;
      case 'toggle-quick': ui.quick = !ui.quick; saveUi(); refreshFilters(); break;
      case 'tag-filter': {
        const t = el.dataset.tag;
        ui.tags = ui.tags.includes(t) ? ui.tags.filter((x) => x !== t) : ui.tags.concat(t); saveUi();
        if (route.name !== 'book') { go('#/'); break; }
        refreshFilters(); break;
      }
      case 'toggle-story': ui.story = !ui.story; saveUi(); refreshFilters(); break;
      case 'clear-filters': ui.tags = []; ui.fav = false; ui.quick = false; ui.story = false; if (!sheet.el) { ui.q = ''; ui.cat = ''; } saveUi(); if (sheet.el) refreshFilters(); else viewBook($('#main')); break;
      case 'hide-tip': LS.set(K.tips, true); el.closest('.tip').remove(); break;
      case 'voice-search': {
        const q = $('#q');
        if (el.classList.contains('listening')) { voice.stop(); break; }
        voice.start({ continuous: false, onState: (on) => el.classList.toggle('listening', on),
          onInterim: (t) => { if (t) q.value = t; },
          onFinal: (t) => { q.value = t.replace(/[.?!]$/, ''); ui.q = q.value; renderResults(); } });
        break;
      }
      case 'fav': {
        e.preventDefault();
        const id = el.dataset.id;
        store.setMeta(id, { fav: !store.meta(id).fav });
        const on = store.meta(id).fav;
        el.classList.toggle('on', on); el.setAttribute('aria-pressed', on);
        if (el.classList.contains('btn')) el.innerHTML = icon('i-heart') + (on ? ' Favorited' : ' Favorite');
        if (el.classList.contains('act')) $('.act-lb', el).textContent = on ? 'Saved' : 'Favorite';
        toast(on ? 'Added to favorites' : 'Removed from favorites');
        if (route.name === 'book' && ui.fav) renderResults();
        break;
      }
      // recipe
      case 'cook': go('#/r/' + encodeURIComponent(rid) + '/cook'); break;
      case 'scale': {
        const f = getScale(rid);
        const steps = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
        let nf;
        if (el.dataset.d === '+') nf = steps.find((s) => s > f + 1e-9) || f + 1;
        else nf = steps.slice().reverse().find((s) => s < f - 1e-9) || 0.25;
        setScale(rid, nf); viewRecipe($('#main'), rid); break;
      }
      case 'scale-reset': setScale(rid, 1); viewRecipe($('#main'), rid); break;
      case 'ing-check': {
        const id = cook.state ? cook.state.r.id : rid;
        const set = checkSet(id); const k = el.dataset.k;
        if (el.checked) set.add(k); else set.delete(k);
        $$(`input[data-act="ing-check"][data-k="${k}"]`).forEach((c) => { c.checked = el.checked; c.closest('.check').classList.toggle('on', el.checked); });
        break;
      }
      case 'ing-reset': checkSet(rid).clear(); viewRecipe($('#main'), rid); break;
      case 'step-done': {
        if (e.target.closest('a, button')) break;
        const set = doneSet(rid); const k = el.dataset.k;
        if (set.has(k)) set.delete(k); else set.add(k);
        el.classList.toggle('done', set.has(k));
        if (el.dataset.ing) { linkHighlight(document, el.dataset.ing.split(' ').filter(Boolean), [el]); clearTimeout(linkHighlight.t); linkHighlight.t = setTimeout(() => linkHighlight(document, null), 2600); }
        break;
      }
      case 'timer': {
        e.stopPropagation(); timers.add(+el.dataset.secs, el.dataset.label || 'Timer', rid);
        const ct = route.name === 'counter' && el.closest('.ct-step');
        if (ct && +ct.dataset.k !== counter.i) { counter.i = +ct.dataset.k; viewCounter($('#main'), counter.id); }
        break;
      }
      case 'timer-toggle': timers.toggle(el.dataset.tid); break;
      case 'timer-plus': timers.plus(el.dataset.tid, 60); break;
      case 'timer-remove': timers.remove(el.dataset.tid); break;
      case 'timer-dismiss': timers.remove(el.dataset.tid); break;
      case 'grocery-add': if (r) { groceries.addRecipe(r, getScale(r.id)); toast(`Added ${r.ingredients.reduce((a, g) => a + g.items.length, 0)} items to groceries`, { label: 'View list', run: () => go('#/groceries') }); $$('[data-act="grocery-add"]').forEach((b) => { b.classList.add('on'); const lb = $('.act-lb', b); if (lb) lb.textContent = 'On list'; }); } break;
      case 'mark-cooked':
      case 'log-cook': {
        const id = el.dataset.id || (cook.state ? cook.state.r.id : rid);
        $$('details.menu[open]').forEach((d) => { d.open = false; });
        const rr = store.byId(id); if (rr) openLogCook(rr, { day: el.dataset.day });
        break;
      }
      case 'cook-edit': { const rr = store.byId(el.dataset.id); const c = rr && (store.meta(rr.id).cooks || []).find((x) => x.id === el.dataset.cid); if (c) openLogCook(rr, { cook: c }); break; }
      case 'cook-del': {
        if (!(await ask('Delete this cook from the journal? Its photos stay in the gallery.', { ok: 'Delete', danger: true }))) break;
        journal.remove(el.dataset.id, el.dataset.cid); refreshAfterJournal(el.dataset.id); break;
      }
      case 'cook-remind-off': journal.update(el.dataset.id, el.dataset.cid, { photoDue: '' }); refreshAfterJournal(el.dataset.id); break;
      case 'journal-skip': LS.set('wrb.journalSkip', LS.get('wrb.journalSkip', []).concat(el.dataset.pid).slice(-300)); refreshAfterJournal(''); if (route.name === 'book') viewBook($('#main')); break;
      case 'photo-ok': { const id = el.dataset.id; store.setMeta(id, { photoOk: true }); toast('Photo approved', { label: 'Undo', run: () => { store.setMeta(id, { photoOk: false }); refreshAfterJournal(id); } }); refreshAfterJournal(id); break; }
      case 'photo-hide': { const id = el.dataset.id; store.setMeta(id, { hideImage: true }); toast('Photo removed. The title cover shows until you add yours', { label: 'Undo', run: () => { store.setMeta(id, { hideImage: false }); refreshAfterJournal(id); } }); refreshAfterJournal(id); break; }
      case 'photo-unwant': {
        const id = el.dataset.id || rid; store.setMeta(id, { photoWanted: false });
        toast('Won’t ask for a photo of this one', { label: 'Undo', run: () => { store.setMeta(id, { photoWanted: true }); refreshAfterJournal(id); } });
        refreshAfterJournal(id); break;
      }
      case 'unmark-cooked': { const m = store.meta(rid); store.setMeta(rid, { cooked: (m.cooked || []).slice(0, -1) }); viewRecipe($('#main'), rid); break; }
      case 'share': if (r) openShare(r); break;
      case 'r-tab': {
        const tab = el.dataset.tab; rTab = { id: rid, tab };
        $$('.r-tabs [data-act="r-tab"]').forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
        $$('.r-pane').forEach((p) => { p.hidden = p.id !== 'pane-' + tab; });
        const tabs = $('.r-tabs'); if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView({ block: 'start', behavior: 'smooth' });
        break;
      }
      case 'versions': if (r) { el.closest('details').open = false; openVersions(r); } break;
      case 'plate-sketch': if (r) openPlatingStudio(r); break;
      case 'plate-concept': setPlating(rid, (P) => { P.active = +el.dataset.i; }); platingEdit = ''; viewRecipe($('#main'), rid); break;
      case 'plate-build': buildPlate(el.closest('.plating')); break;
      case 'plate-edit': platingEdit = platingEdit === rid ? '' : rid; viewRecipe($('#main'), rid); break;
      case 'plate-focus': if (+el.dataset.i >= 0) focusPlate(el.closest('.plating'), +el.dataset.i); break;
      case 'plate-card': if (r) plateCard(r).catch(() => toast('Couldn’t make the card')); break;
      case 'plate-use-ref': store.setMeta(rid, { platingRef: el.dataset.pid }); toast('Saved as your reference plate'); viewRecipe($('#main'), rid); break;
      case 'plate-score-run': {
        const m = store.meta(rid); const runs = (m.runs || []).slice(); if (!runs.length) break;
        runs[runs.length - 1] = Object.assign({}, runs[runs.length - 1], { scores: Object.assign({}, runs[runs.length - 1].scores, { plating: +el.dataset.v }) });
        store.setMeta(rid, { runs }); toast('Plating score added to your last practice run'); viewRecipe($('#main'), rid); break;
      }
      case 'plate-ref': if (r) openPlatingRef(r); break;
      case 'pair-ask': if (r) openAsk(r, 'What should I drink with this? Give one wine or beer, one cocktail and one zero-proof option, and say briefly why each works with this dish.'); break;
      case 'story-edit': if (r) openStoryEditor(r); break;
      case 'col-schedule': { const c = store.byCollection(el.dataset.cid); if (c) openSchedule(colRecipes(c), { title: c.name, collection: c.id }); break; }
      case 'plan-schedule': { const rs = store.planDay(el.dataset.day).map((it) => store.byId(it.recipeId)).filter(Boolean); openSchedule(rs, { title: dayLabel(el.dataset.day, { weekday: 'long' }), day: el.dataset.day }); break; }
      case 'lo-rm': leftovers.save(leftovers.list().filter((x) => x.id !== el.dataset.id)); viewPantry($('#main')); break;
      case 'plan-recipe': if (r) openPlanDays(r); break;
      case 'ask-claude': if (r) openAsk(r); break;
      case 'col-add': if (r) { el.closest('details').open = false; openAddToCollection(r); } break;
      case 'cook-with': if (r) { el.closest('details').open = false; openCookWith(r); } break;
      case 'rate': {
        const v = +el.dataset.v; const cur = store.meta(rid).rating || 0;
        store.setMeta(rid, { rating: cur === v ? 0 : v });
        const nv = store.meta(rid).rating;
        $$('.rate button').forEach((b) => { b.classList.toggle('on', +b.dataset.v <= nv); b.setAttribute('aria-checked', +b.dataset.v === nv); });
        toast(nv ? `Rated ${nv} star${nv > 1 ? 's' : ''}` : 'Rating cleared'); break;
      }
      case 'units': {
        settings.units = el.dataset.u; saveSettings();
        $$('.seg.units button').forEach((b) => { const on = b.dataset.u === settings.units; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
        if (cook.state) { cook.renderSheet(); cook.renderStage(0); } else if (route.name === 'recipe') viewRecipe($('#main'), rid); else if (route.name === 'counter') viewCounter($('#main'), rid);
        break;
      }
      case 'photo-view': openPhoto(el.dataset.pid); break;
      case 'photo-cover': { const m = store.meta(rid); store.setMeta(rid, { cover: m.cover === el.dataset.pid ? '' : el.dataset.pid }); viewRecipe($('#main'), rid); break; }
      case 'photo-del': {
        if (!(await ask('Delete this photo from this device?', { ok: 'Delete', danger: true }))) break;
        const pid = el.dataset.pid; const m = store.meta(rid);
        store.setMeta(rid, { photos: (m.photos || []).filter((x) => x !== pid), cover: m.cover === pid ? '' : m.cover, cooks: (m.cooks || []).map((c) => ((c.photos || []).includes(pid) ? Object.assign({}, c, { photos: c.photos.filter((x) => x !== pid) }) : c)) });
        await photos.del(pid); viewRecipe($('#main'), rid); break;
      }
      case 'copy-md': copyText(RB.toMarkdown(r), 'Recipe copied as text'); el.closest('details').open = false; break;
      case 'duplicate': {
        const copy = JSON.parse(JSON.stringify(r)); copy.title = r.title + ' (copy)'; copy.id = store.uniqueId(copy.title); copy.createdAt = '';
        store.upsert(copy); toast('Duplicated'); go('#/edit/' + encodeURIComponent(copy.id)); break;
      }
      case 'print': el.closest('details').open = false; setTimeout(() => window.print(), 50); break;
      case 'delete': {
        el.closest('details').open = false;
        if (!(await ask(`Delete “${r.title}”? You can undo right after.`, { ok: 'Delete', danger: true }))) break;
        const removed = store.remove(r.id);
        go('#/');
        toast('Recipe deleted', { label: 'Undo', run: () => { store.upsert(removed); render(); } });
        break;
      }
      // cook mode
      case 'cook-close': cook.close(); break;
      case 'cook-next': cook.move(1); break;
      case 'cook-prev': cook.move(-1); break;
      case 'cook-sheet': cook.toggleSheet(); break;
      case 'cook-voice': cook.toggleVoice(); break;
      case 'cook-speak': settings.speak = !settings.speak; saveSettings(); cook.syncButtons(); if (settings.speak) cook.readCurrent(); else speech.stop(); break;
      case 'cook-dish': cook.switchDish(+el.dataset.k); break;
      case 'resume-dismiss': LS.del('wrb.lastCook'); el.closest('.td-card').remove(); break;
      case 'cook-practice': cook.togglePractice(); break;
      case 'cook-practice-start': go('#/r/' + encodeURIComponent(rid) + '/cook'); setTimeout(() => { if (cook.state && !cook.state.practice) cook.togglePractice(); }, 120); break;
      case 'practice-save': {
        const s = cook.state; if (!s || !s.practice) break;
        const card = el.closest('.practice-card');
        const scores = {}; $$('[data-score]', card).forEach((i) => { scores[i.dataset.score] = +i.value; });
        const run = { at: nowIso(), total: Math.round(((s.practice.end || Date.now()) - s.practice.start) / 1000), steps: cook.practiceSteps(s).map((x) => ({ n: x.n, secs: x.secs })), scores, note: $('.pr-note', card).value.trim() };
        const m = store.meta(s.r.id); store.setMeta(s.r.id, { runs: (m.runs || []).concat(run).slice(-60) });
        s.practice.saved = true; card.outerHTML = cook.practiceHtml(s); toast('Run saved to the practice log'); break;
      }
      case 'taste-pick': {
        const s = cook.state; if (!s) break;
        const k = el.dataset.k, v = +el.dataset.v;
        s.taste[k] = s.taste[k] === v ? undefined : v;
        $$(`[data-act="taste-pick"][data-k="${k}"]`).forEach((b) => b.classList.toggle('on', s.taste[k] === +b.dataset.v)); break;
      }
      case 'taste-save': {
        const s = cook.state; if (!s) break;
        const card = el.closest('.taste-card');
        const t = { at: nowIso(), note: $('.tc-note', card).value.trim() };
        ['salt', 'acid', 'heat', 'done'].forEach((k) => { if (s.taste[k] != null) t[k] = s.taste[k]; });
        if (Object.keys(t).length <= 2 && !t.note) { toast('Tap at least one, or write a note'); break; }
        const m = store.meta(s.r.id); store.setMeta(s.r.id, { taste: (m.taste || []).concat(t).slice(-40) });
        s.taste = { saved: true }; card.outerHTML = cook.tasteHtml(s); break;
      }
      case 'cook-ask': cook.openAsk(); break;
      case 'cook-ask-close': $('.cook-ask').hidden = true; speech.stop(); break;
      case 'cook-ask-mic': {
        if (cook.listen) { toast('I’m already listening. Say “chef, …” and your question.'); break; }
        const inp = $('.ca-form input');
        voice.start({ continuous: false, onState: (on) => el.classList.toggle('listening', on), onInterim: (t) => { if (t) inp.value = t; }, onFinal: (t) => { if (t) cook.askChef(t, true); } });
        break;
      }
      case 'sheet-close': sheet.close(); break;
      case 'palette': openPalette(); break;
      case 'ct-step': if (!e.target.closest('a, button')) { counter.i = +el.dataset.k; viewCounter($('#main'), counter.id); } break;
      case 'ct-move': counterMove(+el.dataset.d); break;
      case 'ct-size': settings.counterSize = Math.max(0.8, Math.min(1.7, Math.round(((settings.counterSize || 1) + (+el.dataset.d) * 0.12) * 100) / 100)); saveSettings(); $('.counter').style.setProperty('--ct-size', settings.counterSize); break;
      case 'tour': openTour(); break;
      case 'cook-size': settings.cookSize = Math.max(0.8, Math.min(1.8, Math.round((settings.cookSize + (+el.dataset.d) * 0.15) * 100) / 100)); saveSettings(); $('.cook').style.setProperty('--cook-size', settings.cookSize); break;
      // add flows
      case 'new-blank': if (draft) { e.preventDefault(); if (await ask('Start a blank recipe? Your unsaved draft will be discarded.', { ok: 'Start blank' })) { draft = null; LS.del(K.draft); go('#/new'); } } break;
      case 'discard-draft': draft = null; LS.del(K.draft); el.closest('.tip').remove(); break;
      case 'discard-draft-edit': if (await ask('Discard this recipe?', { ok: 'Discard', danger: true })) { draft = null; LS.del(K.draft); go('#/add'); } break;
      case 'voice-dictate': {
        const ta = $('#transcript'), st = $('#mic-status'), interim = $('#interim');
        if (el.classList.contains('listening')) { voice.stop(); break; }
        voice.start({ keepAlive: true,
          onState: (on) => { el.classList.toggle('listening', on); st.textContent = on ? 'Listening… tap to stop' : 'Tap to continue'; if (!on) interim.textContent = ''; },
          onInterim: (t) => { interim.textContent = t; },
          onFinal: (t) => { ta.value = ta.value.replace(/\s+$/, '') + (ta.value.trim() ? ' ' : '') + t; interim.textContent = ''; LS.set('wrb.transcript', ta.value); ta.scrollTop = ta.scrollHeight; } });
        break;
      }
      case 'clear-transcript': $('#transcript').value = ''; LS.del('wrb.transcript'); break;
      case 'build-voice': {
        const txt = $('#transcript').value.trim();
        if (!txt) { toast('Say or type something first'); break; }
        voice.stop();
        openDraft(RB.parseSpoken(txt)); break;
      }
      case 'dictate': { const f = document.getElementById(el.dataset.target) || $(`[name="${el.dataset.target}"]`); if (f) toggleDictation(el, f, el.dataset.mode); break; }
      case 'paste-clipboard': {
        try { const t = await navigator.clipboard.readText(); $('#chat-text').value = t; if (t.trim()) handleParsed(RB.parseText(t)); }
        catch (err) { toast('Clipboard blocked. Long-press the box and choose Paste.'); $('#chat-text').focus(); }
        break;
      }
      case 'copy-prompt': copyText(CLAUDE_PROMPT, 'Prompt copied. Paste it into Claude along with the recipe.'); break;
      case 'parse-chat': { const t = $('#chat-text').value; if (!t.trim()) { toast('Paste a recipe first'); break; } handleParsed(RB.parseText(t)); break; }
      case 'parse-web-text': {
        const t = $('#web-text').value; if (!t.trim()) break;
        const url = $('#url').value.trim();
        let list = /<\w+[^>]*>/.test(t) ? RB.parseHtml(t, url) : [];
        if (!list.length) list = RB.parseText(t.replace(/<[^>]+>/g, '\n'));
        handleParsed(list, url ? { label: RB.hostLabel(url), url } : null); break;
      }
      case 'import-multi': {
        const box = el.closest('#multi') || $('#main');
        const all = box._recipes || [];
        const picked = $$('.multi-list input', box).filter((c) => c.checked).map((c) => all[+c.dataset.i]);
        if (!picked.length) { toast('Nothing selected'); break; }
        importMany(picked); go('#/'); break;
      }
      case 'copy-bookmarklet': copyText(bookmarklet(), 'Bookmarklet code copied'); break;
      // groceries
      case 'g-check': { const it = groceries.list.find((x) => x.id === el.dataset.id); if (it) { it.checked = el.checked; groceries.save(); setTimeout(() => viewGroceries($('#main')), 180); } break; }
      case 'g-remove-group': groceries.list = groceries.list.filter((x) => (x.recipeTitle || 'Other items') !== el.dataset.k); groceries.save(); viewGroceries($('#main')); break;
      case 'g-clear-checked': {
        // what you bought goes into the pantry for "What can I make?"
        const bought = groceries.list.filter((x) => x.checked).map((x) => RK.parseIngredient(x.text).name).filter((n) => n && n !== 'water' && !staplesList().includes(n));
        const before = LS.get(K.pantry, []);
        const added = Array.from(new Set(bought)).filter((n) => !before.includes(n));
        if (added.length) LS.set(K.pantry, before.concat(added));
        groceries.list = groceries.list.filter((x) => !x.checked); groceries.save(); viewGroceries($('#main'));
        toast(added.length ? `Cleared · ${added.length} added to your pantry` : 'Cleared', added.length ? { label: 'What can I make?', run: () => go('#/pantry') } : null); break;
      }
      case 'g-clear-all': if (await ask('Clear the whole grocery list?', { ok: 'Clear list', danger: true })) { groceries.list = []; groceries.save(); viewGroceries($('#main')); } break;
      case 'g-check-many': {
        const ids = new Set(el.dataset.ids.split(','));
        groceries.list.forEach((x) => { if (ids.has(x.id)) x.checked = el.checked; });
        groceries.save(); el.closest('.check').classList.toggle('on', el.checked);
        setTimeout(() => { if (route.name === 'groceries') viewGroceries($('#main')); }, 220); break;
      }
      case 'g-view': settings.gView = el.dataset.v; saveSettings(); viewGroceries($('#main')); break;
      case 'staples-save': settings.staples = $('#staples').value.split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean); saveSettings(); pantryCommon = null; toast('Pantry staples saved'); viewGroceries($('#main')); break;
      case 'kitchen-save': settings.staples = $('#staples').value.split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean); settings.plates = $('#set-plates').value.trim(); saveSettings(); pantryCommon = null; toast('Kitchen settings saved'); break;
      case 'set-jump': { e.preventDefault(); const t = document.getElementById('set-' + el.dataset.k); if (t) t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); break; }
      case 'text-size': settings.textSize = +el.dataset.v; saveSettings(); applyTheme(); $$('.ts-seg button').forEach((b) => { const on = +b.dataset.v === settings.textSize; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); break;
      case 'staples-reset': settings.staples = null; saveSettings(); pantryCommon = null; viewGroceries($('#main')); break;
      // meal plan
      case 'plan-pick': openPlanPicker(el.dataset.day); break;
      case 'plan-add-direct': planAdd(el.dataset.day, el.dataset.rid, 'Dinner'); toast('Added ' + (store.byId(el.dataset.rid) || {}).title + planGrocNote(el.dataset.day)); viewPlan($('#main')); break;
      case 'plan-remove': {
        const day = el.dataset.day; const before = store.planDay(day);
        store.setPlanDay(day, before.filter((x) => x.id !== el.dataset.pid));
        viewPlan($('#main'));
        toast('Removed from plan', { label: 'Undo', run: () => { store.setPlanDay(day, before); if (route.name === 'plan') viewPlan($('#main')); } }); break;
      }
      case 'plan-groceries': {
        const counts = new Map();
        RK.weekDays(+el.dataset.w || 0).forEach((d) => store.planDay(RK.dateKey(d)).forEach((it) => { if (store.byId(it.recipeId)) counts.set(it.recipeId, (counts.get(it.recipeId) || 0) + 1); }));
        counts.forEach((n, id) => groceries.addRecipe(store.byId(id), n * getScale(id)));
        toast(`Added ingredients for ${counts.size} recipe${counts.size === 1 ? '' : 's'}`, { label: 'View list', run: () => go('#/groceries') }); break;
      }
      case 'plan-clear': {
        if (!(await ask('Clear every meal planned for this week?', { ok: 'Clear week', danger: true }))) break;
        RK.weekDays(+el.dataset.w || 0).forEach((d) => { const k = RK.dateKey(d); if (store.planDay(k).length) store.book.plan[k] = { items: [], updatedAt: nowIso() }; });
        store.save(); viewPlan($('#main')); break;
      }
      // collections
      case 'col-new': openCollectionEditor(null); break;
      case 'col-edit': openCollectionEditor(store.byCollection(el.dataset.cid)); break;
      case 'col-groceries': {
        const c = store.byCollection(el.dataset.cid); if (!c) break;
        const rs = colRecipes(c); rs.forEach((x) => groceries.addRecipe(x, getScale(x.id)));
        toast(`Added ingredients for ${rs.length} recipes`, { label: 'View list', run: () => go('#/groceries') }); break;
      }
      // what can I make
      case 'pantry-add': pantrySet(LS.get(K.pantry, []).concat(el.dataset.v)); break;
      case 'pantry-rm': pantrySet(LS.get(K.pantry, []).filter((x) => x !== el.dataset.v)); break;
      case 'pantry-clear': pantrySet([]); break;
      case 'pantry-missing': {
        const x = RK.whatCanIMake(LS.get(K.pantry, []), [store.byId(el.dataset.id)], staplesList())[0];
        if (!x) break;
        const rec = x.recipe; const needs = RK.recipeNeeds(rec, staplesList());
        x.missing.forEach((name) => groceries.list.push({ id: uid(), text: RB.stripMd(needs.get(name) || name), recipeId: '', recipeTitle: rec.title, checked: false }));
        groceries.save(); toast(`Added ${x.missing.length} item${x.missing.length === 1 ? '' : 's'} for ${rec.title}`, { label: 'View list', run: () => go('#/groceries') }); break;
      }
      case 'g-copy': copyText(groceryText(), 'List copied'); break;
      case 'g-share': { const t = groceryText(); if (navigator.share) { try { await navigator.share({ title: 'Grocery list', text: t }); } catch (err) { /* */ } } else copyText(t, 'List copied'); break; }
      // chef's notebook
      case 'tip-cat': tipsUi.cat = el.dataset.cat; tipsUi.saved = false; $$('.tip-chips .chip').forEach((c) => c.classList.toggle('on', c === el)); renderTipResults(); break;
      case 'tip-saved': tipsUi.saved = !tipsUi.saved; tipsUi.cat = ''; $$('.tip-chips .chip').forEach((c) => c.classList.toggle('on', tipsUi.saved ? c === el : !c.dataset.cat && c.dataset.act === 'tip-cat')); renderTipResults(); break;
      case 'tip-new': openTipEditor(null); break;
      case 'tip-edit': e.preventDefault(); openTipEditor(store.book.customTips.find((x) => x.id === el.dataset.id)); break;
      case 'tip-save': {
        e.preventDefault(); e.stopPropagation();
        const id = el.dataset.id;
        if (savedTips.has(id)) savedTips.delete(id); else savedTips.add(id);
        saveSavedTips();
        const on = savedTips.has(id);
        el.classList.toggle('on', on); el.setAttribute('aria-pressed', on);
        const c = $('[data-saved-count]'); if (c) c.textContent = savedTips.size;
        toast(on ? 'Saved to your techniques' : 'Removed from saved');
        if (tipsUi.saved) renderTipResults();
        break;
      }
      // settings
      case 'theme': settings.theme = el.dataset.theme; saveSettings(); applyTheme(); $$('.seg button').forEach((b) => { const on = b.dataset.theme === settings.theme; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); break;
      case 'sync-now': sync.run(false); break;
      case 'export-json': download('recipe-book-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(store.exportData(), null, 1), 'application/json'); break;
      case 'export-md': download('recipe-book-' + new Date().toISOString().slice(0, 10) + '.md', RB.bookToMarkdown(store.book.title, store.recipes), 'text/markdown'); break;
      case 'restore-seed': {
        try { const seed = await loadSeed(); const n = store.merge(seed, { restore: true }); store.save(); toast(n ? `Restored ${n} recipe${n === 1 ? '' : 's'}` : 'All original recipes are already here'); }
        catch (err) { toast('Couldn’t load the original book (offline?)'); }
        break;
      }
      case 'erase-all': {
        if (!(await ask('Erase all recipes, notes, lists and settings on this device? Your GitHub copy, if any, is not touched.', { ok: 'Erase everything', danger: true }))) break;
        Object.values(K).forEach((k) => LS.del(k)); LS.del('wrb.transcript');
        location.hash = '#/'; location.reload(); break;
      }
      default: break;
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-act="import-file"]') && el.files && el.files[0]) { importFile(el.files[0]); el.value = ''; }
    if (el.matches('[data-act="add-photo"]') && el.files && el.files.length) { addPhotos(el.dataset.id || route.params.id, Array.from(el.files)); el.value = ''; }
    if (el.matches('[data-act="cook-photo"]') && el.files && el.files.length) { addCookPhotos(el.dataset.id, el.dataset.cid, Array.from(el.files)); el.value = ''; }
    if (el.matches('[data-act="photo-recipe"]') && el.files && el.files.length) { photoToRecipe(Array.from(el.files).slice(0, 4)); el.value = ''; }
    if (el.matches('[data-act="plate-check-cook"]') && el.files && el.files[0]) { const rr = store.byId(el.dataset.id); if (rr) checkPlate(rr, el.files[0]); el.value = ''; }
    if (el.matches('[data-act="plate-check"]') && el.files && el.files[0]) { const rr = store.byId(route.params.id); if (rr) checkPlate(rr, el.files[0]); el.value = ''; }
    if (el.matches('[data-act="pantry-photo"]') && el.files && el.files.length) { pantryPhoto(Array.from(el.files).slice(0, 3)); el.value = ''; }
    if (el.matches('[data-act="plate-ref-upload"]') && el.files && el.files[0]) {
      const rid = el.dataset.id; const f = el.files[0]; el.value = '';
      photos.put(f).then((id) => { const m = store.meta(rid); store.setMeta(rid, { photos: (m.photos || []).concat(id), platingRef: id }); sheet.close(true); toast('Reference photo saved'); viewRecipe($('#main'), rid); }).catch(() => toast('Couldn’t save that photo'));
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    const kind = form.dataset.form;
    if (!kind) return;
    e.preventDefault();
    if (kind === 'web') {
      const url = $('#url').value.trim();
      const st = $('#web-status');
      const btn = $('button[type="submit"]', form);
      st.hidden = false; st.className = 'status'; btn.disabled = true;
      try {
        const list = await importFromUrl(url, (m) => { st.textContent = m; });
        st.textContent = 'Found it!';
        if (list.length === 1) openDraft(list[0]); else { viewAddChat($('#main')); showMulti(list); }
      } catch (err) {
        st.className = 'status error';
        st.textContent = 'Couldn’t read a recipe from that page (' + (err.message || 'blocked') + '). Use the paste box below, or the one-tap import button.';
        $('#web-fallback').open = true;
      } finally { btn.disabled = false; }
    }
    if (kind === 'grocery') {
      const inp = $('#g-new'); const v = inp.value.trim(); if (!v) return;
      v.split(/\s*(?:,|\bnext\b|\n)\s*/i).filter(Boolean).forEach((t) => groceries.list.push({ id: uid(), text: t.charAt(0).toUpperCase() + t.slice(1), recipeId: '', recipeTitle: '', checked: false }));
      groceries.save(); viewGroceries($('#main')); setTimeout(() => $('#g-new') && $('#g-new').focus(), 30);
    }
    if (kind === 'cook-ask') { const q = $('input', form).value; cook.askChef(q, false); return; }
    if (kind === 'leftover') {
      const v = $('#lo-new').value.trim(); if (!v) return;
      const days = +$('#lo-days').value; const until = new Date(); until.setDate(until.getDate() + days);
      const l = leftovers.list();
      v.split(/\s*(?:;|\n)\s*/).filter(Boolean).forEach((t) => l.push({ id: uid(), text: t, at: nowIso(), until: until.toISOString() }));
      leftovers.save(l); viewPantry($('#main')); setTimeout(() => $('#lo-new') && $('#lo-new').focus(), 30); return;
    }
    if (kind === 'ai') {
      settings.claudeKey = String(new FormData(form).get('key') || '').trim(); saveSettings();
      const st = $('#ai-status'); if (st) st.textContent = ai.sample ? 'Connected through the Claude app' : settings.claudeKey ? 'Key saved on this device' : 'Not connected';
      toast(settings.claudeKey ? 'API key saved on this device' : 'API key removed');
    }
    if (kind === 'pantry') {
      const inp = $('#pantry-new'); const v = inp.value.trim(); if (!v) return;
      pantrySet(LS.get(K.pantry, []).concat(v.split(/\s*(?:,|\band\b|\bnext\b|\n)\s*/i).map((x) => x.toLowerCase())));
      setTimeout(() => $('#pantry-new') && $('#pantry-new').focus(), 30);
    }
    if (kind === 'gh') {
      const fd = new FormData(form);
      Object.assign(settings.gh, { token: String(fd.get('token') || '').trim(), repo: String(fd.get('repo') || '').trim(), branch: String(fd.get('branch') || '').trim() || 'master', path: String(fd.get('path') || '').trim(), auto: !!fd.get('auto') });
      saveSettings(); toast('Sync settings saved');
      $('[data-act="sync-now"]').disabled = !settings.gh.token;
      if (settings.gh.token) sync.run(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!cook.state) openPalette(); return; }
    if (e.key === 'Escape' && !$('#sheet-root').hidden) { e.preventDefault(); e.stopImmediatePropagation(); sheet.close(); return; }
    if (!$('#sheet-root').hidden) return; // page shortcuts stay quiet while a sheet is open
    if (cook.state) return;
    if (e.target.matches('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (route.name === 'counter' && (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'ArrowLeft')) { e.preventDefault(); counterMove(e.key === 'ArrowLeft' ? -1 : 1); return; }
    if (e.key === '/') { e.preventDefault(); openPalette(); }
    else if (e.key === 'n') go('#/add');
    else if (e.key === 'c' && route.name === 'recipe') go('#/r/' + encodeURIComponent(route.params.id) + '/cook');
  });

  function applyTheme() {
    if (settings.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = settings.theme;
    // browser chrome follows the app's theme, not just the system's
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    $$('meta[name="theme-color"]').forEach((m) => { m.content = dark ? '#0f1a14' : '#f8f5ee'; });
    document.documentElement.style.setProperty('--ts', settings.textSize || 1);
  }

  // ======================================================================
  // Boot
  // ======================================================================
  async function boot() {
    applyTheme();
    ai.init();
    const topH = () => { const t = $('.topbar'); if (t) document.documentElement.style.setProperty('--topbar-h', t.offsetHeight + 'px'); };
    topH(); window.addEventListener('resize', debounce(topH, 150));
    await initStore();
    // Share target / deep links: ?url=…&text=…&title=…
    const sp = new URLSearchParams(location.search);
    const sharedUrl = sp.get('url') || ((sp.get('text') || '').match(/https?:\/\/\S+/) || [])[0];
    const sharedText = sp.get('text');
    if (sharedUrl || sharedText) {
      history.replaceState(null, '', location.pathname + '#/add');
      route = parseRoute();
      if (sharedUrl && (!sharedText || sharedText.trim().length < 300)) { viewAddWeb($('#main'), sharedUrl); }
      else { viewAddChat($('#main'), sharedText); handleParsed(RB.parseText(sharedText)); }
    } else render();
    window.addEventListener('hashchange', navigate);
    syncPlanGroceries();
    updateBadges();
    photoReminders.start();
    timers.renderTray(); if (timers.list.length) { timers.loop(); timers.checkRing(); }
    if (sync.enabled()) sync.run(true);
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();
})();
