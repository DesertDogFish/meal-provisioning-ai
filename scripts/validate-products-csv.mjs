#!/usr/bin/env node
/**
 * Валидатор номенклатуры docs/examples/products-home-core.csv.
 *
 * Правила — те же, что в строке импорта (IngredientImportService.validateRow),
 * плюс проверка dup'ов по нормализованному имени против каталога:
 * импорт пропускает совпадения по (name_norm, unit), а смысловые дубли не ловит.
 *
 *   node scripts/validate-products-csv.mjs [--base http://localhost:8080/api/v1]
 *
 * Без --base проверяются только правила файла. С --base (и переменными
 * ADMIN_EMAIL/ADMIN_PASSWORD из окружения) — ещё и несовпадения с живым каталогом.
 */
import fs from 'node:fs';
import path from 'node:path';

const CSV = path.resolve('docs/examples/products-home-core.csv');
const args = process.argv.slice(2);
const baseIdx = args.indexOf('--base');
const base = baseIdx >= 0 ? args[baseIdx + 1] : null;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;

const UNITS = new Set(['KG', 'L', 'PCS', 'PACK']);
const norm = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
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

const text = fs.readFileSync(CSV, 'utf8');
if (text.charCodeAt(0) === 0xfeff) throw new Error('Файл с BOM — нужен чистый UTF-8');
const raw = parseCsv(text);
const header = raw.shift().map((h) => h.trim());
const expect = ['name', 'unit', 'category', 'kcal', 'piece_weight_g', 'pack_size'];
if (header.join(',') !== expect.join(',')) {
  throw new Error('Неверная шапка: ' + header.join(',') + ' (ожидалось ' + expect.join(',') + ')');
}

const errors = [];
const data = [];
const seen = new Map();
const perCategory = new Map();
let suspicious = 0;

raw.forEach((cells, idx) => {
  const line = idx + 2;
  if (cells.every((c) => c === '')) return;
  if (cells.length !== 6) { errors.push('строка ' + line + ': ' + cells.length + ' колонок вместо 6'); return; }
  let [name, unit, category, kcal, pieceWeight, packSize] = cells;
  name = name.trim(); unit = unit.trim().toUpperCase(); category = category.trim();
  if (!name) errors.push('строка ' + line + ': пустое имя');
  if (name.length > 255) errors.push('строка ' + line + ': имя длиннее 255');
  if (!UNITS.has(unit)) errors.push('строка ' + line + ': unit=' + unit + ' не из KG/L/PCS/PACK');
  if (!category) errors.push('строка ' + line + ': пустая категория');
  const k = kcal.trim() === '' ? null : Number(kcal);
  if (k !== null && (!Number.isFinite(k) || k < 0 || k > 900)) errors.push('строка ' + line + ': kcal ' + kcal + ' вне 0–900');
  const w = pieceWeight.trim() === '' ? null : Number(pieceWeight);
  if (w !== null && !(w > 0)) errors.push('строка ' + line + ': piece_weight_g должен быть > 0');
  if ((unit === 'PCS' || unit === 'PACK') && w === null) errors.push('строка ' + line + ': для ' + unit + ' нет piece_weight_g');
  if (unit === 'KG' && w !== null) errors.push('строка ' + line + ': piece_weight_g у KG лишний');
  if (packSize.trim() !== '' && !(Number(packSize) > 0)) errors.push('строка ' + line + ': pack_size не положительный');

  const key = norm(name) + '|' + unit;
  if (seen.has(key)) errors.push('строка ' + line + ': дубль внутри файла (' + key + ', см. строка ' + seen.get(key) + ')');
  seen.set(key, line);

  // Ловушки КБЖУ (подзадача 4): масло ≈880–900, соль 0, сухофрукты 200–370, орехи 500–700.
  if (/масло|гхи/i.test(name) && !/сливочн/i.test(name) && (k === null || k < 800)) { suspicious++; }
  if (/^соль/i.test(name) && k !== 0) { suspicious++; }
  if (/сахар|мёд|мед$/i.test(name) && (k === null || k < 250 || k > 420)) { suspicious++; }

  perCategory.set(category, (perCategory.get(category) || 0) + 1);
  data.push({ line, name, unit, category, kcal: k, pieceWeightG: w });
});

const summary = {
  file: path.relative(process.cwd(), CSV),
  rows: data.length,
  byUnit: data.reduce((acc, r) => ((acc[r.unit] = (acc[r.unit] || 0) + 1), acc), {}),
  byCategory: Object.fromEntries([...perCategory.entries()].sort((a, b) => b[1] - a[1])),
  suspiciousKcal: suspicious,
  errors: errors.length,
};
console.log(JSON.stringify(summary, null, 2));
if (errors.length) {
  console.error('\nОШИБКИ:\n' + errors.slice(0, 50).join('\n'));
  process.exit(1);
}

if (base) {
  if (!email || !password) throw new Error('Нужны ADMIN_EMAIL и ADMIN_PASSWORD в окружении');
  const login = await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error('login ' + login.status);
  const { accessToken } = await login.json();
  const products = [];
  for (let page = 0; ; page++) {
    const res = await fetch(base + '/admin/products?size=200&page=' + page, {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (!res.ok) throw new Error('products ' + res.status);
    const body = await res.json();
    products.push(...body.content);
    if (body.last || body.content.length === 0 || page > 50) break;
  }
  const catalog = new Map(products.map((p) => [norm(p.name) + '|' + p.unit, p]));
  const collisions = data.filter((r) => catalog.has(norm(r.name) + '|' + r.unit));
  console.log('\nКаталог: ' + products.length + ' позиций; совпадают по (name_norm, unit): ' + collisions.length
    + (collisions.length ? '\n  ' + collisions.map((c) => c.name + ' [' + c.unit + ']').join('\n  ') : ''));
  if (collisions.length) process.exit(2);
}
