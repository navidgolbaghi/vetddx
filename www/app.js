/* VetDDx app logic — offline, no server needed. */
(function () {
  const $ = s => document.querySelector(s);
  const PLUS = ['', '+', '++', '+++'];
  const LIST_LIMIT = 150;
  const state = { sp: 'dog', db: {}, sel: { dog: [], cat: [] }, cat: 'All', q: '', open: null };

  // ---------- storage: IndexedDB for imported databases, localStorage for small prefs
  const idb = (() => {
    let p;
    const open = () => p || (p = new Promise((res, rej) => {
      try {
        const r = indexedDB.open('vetddx', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('db');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    }));
    const tx = (mode, fn) => open().then(d => new Promise((res, rej) => {
      const t = d.transaction('db', mode); const q = fn(t.objectStore('db'));
      t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error);
    }));
    return {
      get: k => tx('readonly', s => s.get(k)).catch(() => null),
      set: (k, v) => tx('readwrite', s => s.put(v, k)),
      del: k => tx('readwrite', s => s.delete(k)).catch(() => null),
    };
  })();
  const pref = {
    get(k, d) { try { const v = localStorage.getItem('vetddx.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('vetddx.' + k, JSON.stringify(v)); } catch (e) {} },
  };

  async function loadDb(sp) {
    const imported = await idb.get('db-' + sp);
    if (imported) return imported;
    const r = await fetch('data/' + sp + '.json');
    return r.json();
  }

  // ---------- helpers
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); }
  const db = () => state.db[state.sp];
  const sel = () => state.sel[state.sp];

  // ---------- render
  function renderCats() {
    const cats = ['All', ...new Set(db().signs.map(s => s.category))];
    if (!cats.includes(state.cat)) state.cat = 'All';
    $('#cats').innerHTML = cats.map(c => `<button class="${c === state.cat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  }

  function renderSigns() {
    const q = norm(state.q.trim());
    const words = q.split(/\s+/).filter(Boolean);
    const chosen = new Set(sel());
    let list = db().signs.filter(s => (state.cat === 'All' || s.category === state.cat) &&
      words.every(w => norm(s.name).includes(w)));
    if (q) list.sort((a, b) => (norm(a.name).startsWith(q) ? 0 : 1) - (norm(b.name).startsWith(q) ? 0 : 1));
    const total = list.length;
    list = list.slice(0, LIST_LIMIT);
    const showCat = state.cat === 'All';
    $('#signList').innerHTML = list.map(s =>
      `<li class="${chosen.has(s.name) ? 'on' : ''}" data-s="${esc(s.name)}"><span class="box"></span><span class="nm">${esc(s.name)}</span>${showCat ? `<span class="ct">${esc(s.category)}</span>` : ''}</li>`
    ).join('') + (total > LIST_LIMIT ? `<li class="more">${total - LIST_LIMIT} more. Type to narrow the list.</li>` : '') +
      (!total ? `<li class="more">No matching signs</li>` : '');
    $('#selected').innerHTML = sel().map(s => `<button class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('');
    $('#selCount').textContent = sel().length || '';
  }

  function renderResults() {
    const res = VetParser.rank(db(), sel());
    const top = res.length ? res[0].score : 1;
    $('#resEmpty').style.display = res.length ? 'none' : '';
    $('#resEmpty').textContent = sel().length ? 'No disease in the database matches these signs.' : 'Select clinical signs to see the ranked differentials.';
    $('#resCount').textContent = res.length ? res.length + ' diseases' : '';
    $('#topHint').textContent = res.length || '';
    const chosen = new Set(sel());
    $('#results').innerHTML = res.slice(0, 100).map((r, i) => {
      const d = db().diseases.find(x => x.name === r.name);
      const missing = Object.entries(d.s).filter(([s, v]) => v >= 2 && !chosen.has(s)).sort((a, b) => b[1] - a[1]).slice(0, 8);
      return `<li class="res ${state.open === r.name ? 'open' : ''}" data-d="${esc(r.name)}">
        <div class="row"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="sc">${r.score}</span></div>
        <div class="bar"><i style="width:${Math.round(r.score / top * 100)}%"></i></div>
        <div class="meta">${r.matched.length} of ${sel().length} selected signs match · ${r.matched.length}/${r.total} of this disease's signs</div>
        <div class="detail">
          <h4>Matching signs</h4>
          <ul>${r.matched.sort((a, b) => b[1] - a[1]).map(([s, v]) => `<li><span>${esc(s)}</span><span class="plus">${PLUS[v]}</span></li>`).join('')}</ul>
          ${missing.length ? `<h4>Other key signs to check</h4><ul>${missing.map(([s, v]) => `<li><span>${esc(s)}</span><span><span class="plus">${PLUS[v]}</span> <button class="add" data-add="${esc(s)}">add</button></span></li>`).join('')}</ul>` : ''}
        </div></li>`;
    }).join('');
  }

  function renderInfo() {
    const d = db();
    $('#demoBanner').hidden = !d.demo;
    $('#spName').textContent = state.sp;
    $('#dbInfo').textContent = `${state.sp === 'dog' ? 'Dog' : 'Cat'}: ${d.diseases.length} diseases, ${d.signs.length} signs. ${d.imported ? 'Imported from ' + d.file + ' (' + d.date + ')' : (d.source || 'Built-in')}`;
    document.querySelectorAll('.species button').forEach(b => b.setAttribute('aria-selected', b.dataset.sp === state.sp));
  }

  function renderAll() { renderInfo(); renderCats(); renderSigns(); renderResults(); }
  function changed() { pref.set('sel', state.sel); renderSigns(); renderResults(); }

  function toggle(name) {
    const a = sel(); const i = a.indexOf(name);
    if (i >= 0) a.splice(i, 1); else a.push(name);
    changed();
  }

  // ---------- events
  $('#signList').addEventListener('click', e => { const li = e.target.closest('li[data-s]'); if (li) toggle(li.dataset.s); });
  $('#selected').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) toggle(c.dataset.s); });
  $('#cats').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { state.cat = b.dataset.c; renderCats(); renderSigns(); } });
  $('#q').addEventListener('input', e => { state.q = e.target.value; renderSigns(); });
  $('#results').addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (add) { e.stopPropagation(); if (!sel().includes(add.dataset.add)) toggle(add.dataset.add); return; }
    const li = e.target.closest('.res'); if (!li) return;
    state.open = state.open === li.dataset.d ? null : li.dataset.d; renderResults();
  });
  document.querySelectorAll('.species button').forEach(b => b.addEventListener('click', () => {
    state.sp = b.dataset.sp; state.cat = 'All'; state.open = null; pref.set('sp', state.sp); renderAll();
  }));
  $('#tabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.body.classList.toggle('show-results', b.dataset.tab === 'resultsPane');
    window.scrollTo(0, 0);
  });
  $('#menuBtn').addEventListener('click', () => { renderInfo(); $('#menu').showModal(); });
  $('#clearSel').addEventListener('click', () => { state.sel[state.sp] = []; changed(); $('#menu').close(); });
  $('#resetDb').addEventListener('click', async () => {
    await idb.del('db-' + state.sp);
    state.db[state.sp] = await loadDb(state.sp);
    state.sel[state.sp] = []; changed(); renderAll(); $('#menu').close(); toast('Built-in database restored');
  });
  $('#xlsx').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const parsed = VetParser.parseWorkbook(XLSX, await f.arrayBuffer());
      const d = { species: state.sp, imported: true, file: f.name, date: new Date().toLocaleDateString(), ...parsed };
      await idb.set('db-' + state.sp, d);
      state.db[state.sp] = d;
      const names = new Set(d.signs.map(s => s.name));
      state.sel[state.sp] = sel().filter(s => names.has(s));
      changed(); renderAll(); $('#menu').close();
      toast(`Loaded ${d.diseases.length} diseases and ${d.signs.length} signs from "${d.sheet}"`);
    } catch (err) { toast('Could not read this file: ' + err.message); }
  });

  // ---------- start
  (async function init() {
    state.sp = pref.get('sp', 'dog');
    const saved = pref.get('sel', null); if (saved && saved.dog) state.sel = saved;
    [state.db.dog, state.db.cat] = await Promise.all([loadDb('dog'), loadDb('cat')]);
    renderAll();
    const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    $('#apkLink').hidden = native || !location.protocol.startsWith('http');
    if (!native && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  })();
})();
