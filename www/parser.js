/* VetDDx — Excel → database parser.
 * Shared by the app (browser) and tools/excel-to-json.mjs (Node).
 *
 * Expected sheet ("Diseases", or the first sheet):
 *   Row 1      : header. First cell = "Sign" (or similar), optional
 *                "Category" column next to it, then one column per disease.
 *   Rows 2..n  : one sign per row; cells are 0-3 (none/weak/moderate/strong)
 *                or "+", "++", "+++". Blank = 0.
 * The transposed layout (diseases as rows, signs as columns) is detected too.
 */
(function (root) {
  const CAT_RE = /^(category|type|section|group|class|kind)$/i;
  const DIS_RE = /^(disease|diseases|diagnosis|differential|condition|cause)s?$/i;

  function toScore(v) {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'number') return Math.max(0, Math.min(3, Math.round(v)));
    const s = String(v).trim();
    if (!s) return 0;
    if (/^\++$/.test(s)) return Math.min(3, s.length);
    const n = parseFloat(s);
    return isNaN(n) ? 0 : Math.max(0, Math.min(3, Math.round(n)));
  }
  const clean = v => (v === null || v === undefined) ? '' : String(v).replace(/\s+/g, ' ').trim();

  /** rows: array of arrays (first row = header). Returns {signs, diseases}. */
  function parseRows(rows, opts) {
    opts = opts || {};
    if (!rows[0]) throw new Error('Row 1 (the header row) is empty.');
    let header = Array.from(rows[0] || [], clean);

    let transposed = opts.transpose;
    if (transposed === undefined) transposed = DIS_RE.test(header[0] || '');
    if (transposed) {
      // diseases are rows → flip to signs-as-rows
      const w = Math.max(...rows.map(r => (r || []).length));
      const flipped = [];
      for (let c = 0; c < w; c++) flipped.push(Array.from(rows, r => r ? r[c] : undefined));
      rows = flipped;
      header = Array.from(rows[0] || [], clean);
    }

    const catCol = CAT_RE.test(header[1] || '') ? 1 : -1;
    const firstDis = catCol === 1 ? 2 : 1;
    const diseaseNames = header.slice(firstDis);

    const signs = [];
    const diseases = diseaseNames.map(n => ({ name: n, s: {} }));
    let lastCat = '';
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      const name = clean(row[0]);
      if (!name) continue;
      let cat = catCol === 1 ? clean(row[1]) : '';
      if (catCol === 1) { if (cat) lastCat = cat; else cat = lastCat; }
      let any = false;
      row.forEach((v, c) => {
        if (c < firstDis) return;
        const d = diseases[c - firstDis];
        if (!d || !d.name) return;
        const sc = toScore(v);
        if (sc > 0) { d.s[name] = sc; any = true; }
      });
      if (any) signs.push({ name, category: cat || 'Signs' });
    }
    const out = diseases.filter(d => d.name && Object.keys(d.s).length);
    if (!signs.length || !out.length) throw new Error('No signs or diseases with scores were found.');
    return { signs, diseases: out };
  }

  const TYPE_CODES = { S: 'Symptom', E: 'Physical exam', L: 'Lab', I: 'Imaging / test', P: 'Paraclinical' };

  /** Sheet → sparse rows (only filled cells; empty cells cost nothing). */
  function sheetRows(XLSX, ws) {
    const rows = [];
    for (const k in ws) {
      if (k[0] === '!') continue;
      const v = ws[k].v;
      if (v === null || v === undefined || v === '') continue;
      const a = XLSX.utils.decode_cell(k);
      (rows[a.r] || (rows[a.r] = []))[a.c] = v;
    }
    return rows;
  }

  /** XLSX = SheetJS global/module; data = ArrayBuffer */
  function parseWorkbook(XLSX, data, opts) {
    const names = XLSX.read(data, { type: 'array', bookSheets: true }).SheetNames;
    const name = names.find(n => /^diseases?$/i.test(n.trim())) || names.find(n => /disease/i.test(n)) || names[0];
    const typeName = names.find(n => /sign.?type|^types?$|categor/i.test(n));
    const wb = XLSX.read(data, { type: 'array', sheets: typeName ? [name, typeName] : [name], dense: false });
    const db = parseRows(sheetRows(XLSX, wb.Sheets[name]), opts);
    db.sheet = name;
    if (typeName && wb.Sheets[typeName]) {
      const map = {};
      sheetRows(XLSX, wb.Sheets[typeName]).slice(1).forEach(r => {
        if (!r || !r[0]) return;
        const code = clean(r[1]).toUpperCase();
        const label = TYPE_CODES[code] || clean(r[2]) || clean(r[1]);
        if (label) map[clean(r[0])] = label;
      });
      db.signs.forEach(s => { if (map[s.name]) s.category = map[s.name]; });
    }
    return db;
  }

  /** Ranking: sum of scores of selected signs; tie-break by matches, then coverage. */
  function rank(db, selected) {
    if (!selected.length) return [];
    const res = [];
    for (const d of db.diseases) {
      let score = 0; const matched = [];
      for (const s of selected) { const v = d.s[s]; if (v) { score += v; matched.push([s, v]); } }
      if (!score) continue;
      const total = Object.keys(d.s).length;
      res.push({ name: d.name, score, matched, max: selected.length * 3,
                 coverage: matched.length / total, total });
    }
    res.sort((a, b) => b.score - a.score || b.matched.length - a.matched.length || b.coverage - a.coverage || a.name.localeCompare(b.name));
    return res;
  }

  const api = { parseRows, parseWorkbook, rank, toScore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VetParser = api;
})(typeof self !== 'undefined' ? self : this);
