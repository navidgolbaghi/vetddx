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
    rows = rows.filter(r => r && r.some(c => clean(c) !== ''));
    if (rows.length < 2) throw new Error('The sheet looks empty.');
    let header = rows[0].map(clean);

    let transposed = opts.transpose;
    if (transposed === undefined) transposed = DIS_RE.test(header[0] || '');
    if (transposed) {
      // diseases are rows → flip to signs-as-rows
      const w = Math.max(...rows.map(r => r.length));
      const flipped = [];
      for (let c = 0; c < w; c++) flipped.push(rows.map(r => r[c]));
      rows = flipped.filter(r => r && r.some(c => clean(c) !== ''));
      header = rows[0].map(clean);
    }

    const catCol = CAT_RE.test(header[1] || '') ? 1 : -1;
    const firstDis = catCol === 1 ? 2 : 1;
    const diseaseNames = header.slice(firstDis);

    const signs = [];
    const diseases = diseaseNames.map(n => ({ name: n, s: {} }));
    let lastCat = '';
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const name = clean(row[0]);
      if (!name) continue;
      let cat = catCol === 1 ? clean(row[1]) : '';
      if (catCol === 1 && !cat) cat = lastCat; else lastCat = cat;
      let any = false;
      diseaseNames.forEach((dn, i) => {
        if (!dn) return;
        const sc = toScore(row[firstDis + i]);
        if (sc > 0) { diseases[i].s[name] = sc; any = true; }
      });
      // a row with no scores and no disease columns filled may be a category divider
      if (!any && catCol === -1 && row.slice(1).every(c => clean(c) === '')) { lastCat = name; continue; }
      if (!any && catCol === -1 && lastCat) cat = lastCat;
      if (catCol === -1 && lastCat && !cat) cat = lastCat;
      signs.push({ name, category: cat || 'Signs' });
    }
    const out = diseases.filter(d => d.name && Object.keys(d.s).length);
    if (!signs.length || !out.length) throw new Error('No signs or diseases with scores were found.');
    return { signs, diseases: out };
  }

  /** XLSX = SheetJS global/module; data = ArrayBuffer */
  function parseWorkbook(XLSX, data, opts) {
    const wb = XLSX.read(data, { type: 'array' });
    const name = wb.SheetNames.find(n => /disease/i.test(n)) || wb.SheetNames[0];
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const db = parseRows(rows, opts);
    db.sheet = name;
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
