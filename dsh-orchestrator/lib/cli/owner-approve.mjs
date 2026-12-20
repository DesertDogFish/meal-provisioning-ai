#!/usr/bin/env node
/**
 * k4537: управление разрешением владельца (owner approval).
 *
 *   node scripts/owner-approve.mjs add --card k1 --quote "…" [--hours N]
 *   node scripts/owner-approve.mjs list
 *   node scripts/owner-approve.mjs remove --card k1
 *
 * Точечные записи живут в эфемерном tmp/owner-approvals.json (формат - массив,
 * как в подсказках прежних команд); глобальная настройка - scripts/process-config.json
 * → ownerApprovals (её включает владелец, CLI её не меняет).
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  OWNER_APPROVALS_FILE,
  OWNER_APPROVALS_SOURCE,
  expiresAtOf,
  isExpired,
  ownerApprovalFromConfig,
  readOwnerApprovals,
} from '../process/owner-approval.mjs';
import { loadProcessConfig } from '../session-settings.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'list';
const get = (k, d = '') => {
  const i = argv.indexOf('--' + k);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};
const file = get('file', OWNER_APPROVALS_FILE);
const write = (list) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list, null, 2) + '\n', 'utf8');
};

if (cmd === 'add') {
  const card = get('card').trim();
  const quote = get('quote').trim();
  const hours = Number(get('hours', ''));
  if (!card || !quote) {
    console.error('нужны --card <k…> и --quote "<цитата>"');
    process.exit(2);
  }
  if (get('hours') && !(Number.isFinite(hours) && hours > 0)) {
    console.error('--hours: положительное число часов');
    process.exit(2);
  }
  const list = readOwnerApprovals(file);
  if (list.some((r) => r.card === card && r.quote === quote)) {
    console.log(`уже есть: ${card} · ${quote}`);
    process.exit(0);
  }
  const rec = { card, at: new Date().toISOString(), quote, ...(hours > 0 ? { maxAgeHours: hours } : {}) };
  write([...list, rec]);
  console.log(`добавлено: ${card} · ${quote}${hours > 0 ? ` · ${hours} ч` : ' · без срока'}`);
} else if (cmd === 'list') {
  const now = new Date();
  const list = readOwnerApprovals(file);
  console.log(`файл ${file}: записей ${list.length}`);
  for (const r of list) {
    const until = expiresAtOf(r);
    console.log(`  ${isExpired(r, now) ? 'ИСТЁК ' : 'активен'} · ${r.card} · ${r.quote}${until ? ` · до ${until.toISOString()}` : ' · без срока'}`);
  }
  const global = ownerApprovalFromConfig(loadProcessConfig());
  console.log(`глобальная настройка ${OWNER_APPROVALS_SOURCE}: ${global ? (isExpired(global, now) ? 'ИСТЕКЛА' : 'активна') + ' · ' + global.quote : 'выключена/нет'}`);
} else if (cmd === 'remove') {
  const card = get('card').trim();
  if (!card) {
    console.error('нужен --card <k…>');
    process.exit(2);
  }
  const list = readOwnerApprovals(file);
  const kept = list.filter((r) => r.card !== card);
  write(kept);
  console.log(`снято ${list.length - kept.length} записей по ${card}; осталось ${kept.length}`);
} else {
  console.error('использование: add --card k… --quote "…" [--hours N] | list | remove --card k…');
  process.exit(2);
}
