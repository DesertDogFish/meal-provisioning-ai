#!/usr/bin/env node
// Ставит git-хуки: коммит только при чистом guard, бюджете, покрытии и валидном сиде.
//   node scripts/install-hooks.mjs
// Вне git-репозитория (Docker-контекст, распакованный архив) — предупреждение и exit 0:
// prepare в package.json не должен ломать сборку там, где коммитить всё равно нечего.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { commitMsgHookBody, hookBody, prePushHookBody } from './lib/hooks.mjs';

let dir;
try {
  dir = execSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
} catch {
  console.log('install-hooks: не git-репозиторий — хуки пропущены (prepare вне git безопасен)');
  process.exit(0);
}
fs.mkdirSync(dir, { recursive: true });
// k2564: pre-commit (guard и бюджеты) + commit-msg (Conventional Commits до записи коммита)
// + pre-push (coverage.include и guard --ci — то, что CI проверяет после отправки).
for (const [name, body] of [['pre-commit', hookBody()], ['commit-msg', commitMsgHookBody()], ['pre-push', prePushHookBody()]]) {
  const hook = path.join(dir, name);
  fs.writeFileSync(hook, body, 'utf8');
  try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
  console.log(`${name} установлен: ${hook}`);
}
