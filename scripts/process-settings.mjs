#!/usr/bin/env node
/**
 * Единый реестр настроек процесса: все значения разом с источниками и описаниями.
 *   node scripts/process-settings.mjs            таблица по группам
 *   node scripts/process-settings.mjs --json     JSON: settings[] + byKey
 *   node scripts/process-settings.mjs --key staleMin   одна настройка: значение и что значит
 * Значения не меняет — только собирает то, что уже действует (process-budget.json,
 * scripts/process-config.json, *-budget.json, константы либ).
 */
import { collectSettings, groupSettings, settingByKey } from '../dsh-orchestrator/lib/guard/lib/process-settings.mjs';
import { DEFAULT_BASELINE, LIMIT_FACTOR } from './bundle-size.mjs';

const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const keyIdx = argv.indexOf('--key');
  const rows = collectSettings({ bundleBaseline: DEFAULT_BASELINE, bundleLimitFactor: LIMIT_FACTOR });
  if (keyIdx >= 0) {
    const key = argv[keyIdx + 1] ?? '';
    const row = settingByKey(rows, key);
    if (!row) {
      console.error(`настройки «${key}» нет. Доступные ключи: ${rows.map((r) => r.key).join(', ')}`);
      process.exit(2);
    }
    console.log(`${row.key} = ${row.value}`);
    console.log(`источник: ${row.source}`);
    console.log(`что значит: ${row.description}`);
    process.exit(0);
  }
  if (argv.includes('--json')) {
    const byKey = {};
    for (const r of rows) byKey[r.key] = r.value;
    console.log(JSON.stringify({ generatedAt: new Date().toISOString(), settings: rows, byKey }, null, 2));
    process.exit(0);
  }
  for (const { group, items } of groupSettings(rows)) {
    console.log(`\n## ${group}`);
    for (const r of items) console.log(`  ${r.key} = ${r.value}  (${r.source}) — ${r.description}`);
  }
  console.log(`\nвсего настроек: ${rows.length}; одна: node scripts/process-settings.mjs --key <ключ>`);
}
