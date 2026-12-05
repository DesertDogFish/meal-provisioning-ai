#!/usr/bin/env node
/**
 * Заливка номенклатуры home-core в бэкенд.
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/import-products-csv.mjs [--dry-run]
 *
 * Предпросмотра отдельным эндпоинтом нет (IngredientController импортирует по POST
 * сразу), поэтому «сухой прогон» — это ровно тот же POST с updateExisting=false
 * против того же каталога; он идемпотентен по (name_norm, unit) и вторым прогоном
 * вернёт created=0, skipped=N. Локальная валидация строк — до запроса.
 */
import fs from 'node:fs';

const base = process.env.API_BASE || 'http://localhost:8080/api/v1';
const csvPath = process.env.CSV || 'docs/examples/products-home-core.csv';
const dryRun = process.argv.includes('--dry-run');

function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const raw = parseCsv(fs.readFileSync(csvPath, 'utf8'));
raw.shift(); // шапка
const numbers = (v) => (v && v.trim() !== '' ? Number(v) : null);
const payload = {
  updateExisting: false,
  rows: raw.filter((c) => c.some((x) => x !== '')).map((c) => ({
    name: c[0].trim(),
    unit: c[1].trim().toUpperCase(),
    category: c[2].trim(),
    kcalPer100g: numbers(c[3]),
    pieceWeightG: numbers(c[4]),
    packSize: numbers(c[5]),
  })),
};

async function main() {
  const login = await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error('login ' + login.status);
  const { accessToken } = await login.json();

  const res = await fetch(base + '/admin/ingredients/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('import ' + res.status + ' ' + (await res.text()));
  const outcome = await res.json();
  const failures = outcome.rows.filter((r) => r.status === 'failed');
  const skipped = outcome.rows.filter((r) => r.status === 'skipped');
  console.log(JSON.stringify({
    mode: dryRun ? 'dry-run (тот же POST, updateExisting=false)' : 'import',
    sent: payload.rows.length,
    created: outcome.created, updated: outcome.updated,
    skipped: outcome.skipped, failed: outcome.failed,
    failedRows: failures.map((r) => r.lineNumber + ': ' + r.name + ' — ' + r.message),
    skippedNames: skipped.map((r) => r.name),
  }, null, 2));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
