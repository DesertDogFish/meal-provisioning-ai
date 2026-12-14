#!/usr/bin/env node
/**
 * Штатная работа с исключениями tasks/waivers.jsonl (process-14.12).
 *   node scripts/waivers.mjs list [--expiring <дней>] [--json]   что действует, что истекает
 *   node scripts/waivers.mjs add --rule R --id I --reason "…" --owner O --until YYYY-MM-DD
 *   node scripts/waivers.mjs renew <rule:id> --until YYYY-MM-DD [--reason "…"] [--owner O]
 *   node scripts/waivers.mjs resolve <rule:id>                   снять (нарушение снова блокирует)
 *
 * Ручная правка файла — обход: схема, сортировка и сроки проверяются здесь.
 * Файл пишется атомарно, записи остаются одной минифицированной строкой на исключение.
 */
import fs from 'node:fs';
import path from 'node:path';

import { WAIVERS_FILE } from './lib/waivers.mjs';
import {
  addWaiver, parseWaivers, renewWaiver, resolveWaiver, serializeWaivers, validateWaiver, waiverStatus,
} from './lib/waivers-edit.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (name) => argv.includes('--' + name);
const arg = (name, def = '') => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const today = new Date().toISOString().slice(0, 10);

function readFile() {
  try { return fs.readFileSync(WAIVERS_FILE, 'utf8'); } catch { return ''; }
}
function writeAtomic(text) {
  const dir = path.dirname(WAIVERS_FILE);
  fs.mkdirSync(dir, { recursive: true });
  // Temp-файл рядом с целевым: rename между дисками (os.tmpdir на C:, репо на D:) даёт EXDEV.
  const tmp = path.join(dir, `.waivers-${process.pid}-${Date.now()}.tmp`);
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, WAIVERS_FILE);
}

function fail(msg) {
  console.error('✗ ' + msg);
  process.exit(2);
}

function cmdList() {
  const { records, invalid } = parseWaivers(readFile());
  const days = Number(arg('expiring', '14')) || 14;
  const all = waiverStatus(records, { today, days });
  const onlyExpiring = argv.includes('--expiring');
  const shown = onlyExpiring ? all.filter((r) => r.status === 'expired' || r.status === 'expiring') : all;
  if (flag('json')) {
    console.log(JSON.stringify({ today, days, total: all.length, invalid, waivers: shown }, null, 2));
    return;
  }
  if (invalid.length) console.log(`⚠ битые строки: ${invalid.map((x) => x.line).join(', ')} — починить: node scripts/waivers.mjs list --json`);
  const order = { expired: 0, expiring: 1, active: 2, 'no-date': 3 };
  shown.sort((a, b) => (order[a.status] - order[b.status]) || String(a.until).localeCompare(String(b.until)));
  console.log(`исключений: ${all.length}; истекают/истекли: ${all.filter((r) => r.status === 'expired' || r.status === 'expiring').length}`);
  if (!shown.length) { console.log('нет записей под фильтр'); return; }
  console.log('| до | статус | правило:id | владелец | причина |');
  console.log('|---|---|---|---|---|');
  for (const r of shown) {
    const note = r.status === 'expired' ? `истёк ${Math.abs(r.daysLeft)} дн. назад` : r.status === 'expiring' ? `осталось ${r.daysLeft} дн.` : '';
    console.log(`| ${r.until} | ${r.status}${note ? ' (' + note + ')' : ''} | ${r.rule}:${r.id} | ${r.owner} | ${String(r.reason).replace(/\|/g, '/').slice(0, 90)} |`);
  }
  console.log('\nпродлить: node scripts/waivers.mjs renew "<rule:id>" --until YYYY-MM-DD --reason "…" · снять: resolve "<rule:id>"');
}

function cmdAdd() {
  const rec = { rule: arg('rule').trim(), id: arg('id').trim(), reason: arg('reason').trim(), owner: arg('owner').trim(), until: arg('until').trim() };
  const errors = validateWaiver(rec, { today });
  if (errors.length) fail(errors.join('; '));
  const { records } = parseWaivers(readFile());
  const res = addWaiver(records, rec);
  if (!res.ok) fail(res.error);
  writeAtomic(serializeWaivers(res.records));
  console.log(`✓ исключение добавлено: ${rec.rule}:${rec.id} до ${rec.until}`);
}

function keyFromArgv() {
  const key = argv[1] && !argv[1].startsWith('--') ? argv[1] : '';
  if (!key || !key.includes(':')) fail('укажи ключ rule:id, например "гипотезы:H68"');
  return key;
}

function cmdRenew() {
  const key = keyFromArgv();
  const { records, invalid } = parseWaivers(readFile());
  if (invalid.length) fail(`сначала починить битые строки: ${invalid.map((x) => x.line).join(', ')}`);
  const res = renewWaiver(records, key, { until: arg('until').trim(), reason: arg('reason').trim(), owner: arg('owner').trim() });
  if (!res.ok) fail(res.error);
  const errors = validateWaiver(res.entry, { today });
  if (errors.length) fail(errors.join('; '));
  writeAtomic(serializeWaivers(res.records));
  console.log(`✓ исключение продлено: ${key} до ${res.entry.until}`);
}

function cmdResolve() {
  const key = keyFromArgv();
  const { records } = parseWaivers(readFile());
  const res = resolveWaiver(records, key);
  if (!res.ok) fail(res.error);
  writeAtomic(serializeWaivers(res.records));
  console.log(`✓ исключение снято: ${key} (нарушение снова блокирует)`);
  console.log('дальше проверь, что долг действительно закрыт: node scripts/guard-api.mjs');
}

if (cmd === 'list' || !cmd) cmdList();
else if (cmd === 'add') cmdAdd();
else if (cmd === 'renew') cmdRenew();
else if (cmd === 'resolve') cmdResolve();
else fail(`неизвестная команда "${cmd}": list | add | renew | resolve`);
