// Convert your DDx Excel workbook into the app's built-in database.
// Usage:  node tools/excel-to-json.mjs <workbook.xlsx> <dog|cat> ["Source description"]
// Writes www/data/<species>.json. Then bump VERSION in www/sw.js and push.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const P = require('../www/parser.js');

const [file, species, source] = process.argv.slice(2);
if (!file || !['dog', 'cat'].includes(species)) {
  console.error('Usage: node tools/excel-to-json.mjs <workbook.xlsx> <dog|cat> ["source"]'); process.exit(1);
}
const db = P.parseWorkbook(XLSX, fs.readFileSync(file));
const out = { species, source: source || `Built from ${file.split(/[\\/]/).pop()}`,
  version: new Date().toISOString().slice(0, 10), ...db };
fs.writeFileSync(new URL(`../www/data/${species}.json`, import.meta.url), JSON.stringify(out));
const cats = {}; db.signs.forEach(s => cats[s.category] = (cats[s.category] || 0) + 1);
console.log(`${species}: ${db.diseases.length} diseases, ${db.signs.length} signs from sheet "${db.sheet}"`, cats);
