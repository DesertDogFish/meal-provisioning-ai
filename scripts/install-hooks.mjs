#!/usr/bin/env node
// Ставит git-хуки: коммит только при чистом guard, бюджете, покрытии и валидном сиде.
//   node scripts/install-hooks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { commitMsgHookBody, hookBody } from './lib/hooks.mjs';

const dir = execSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
fs.mkdirSync(dir, { recursive: true });
// k2564: pre-commit (guard и бюджеты) + commit-msg (Conventional Commits до записи коммита).
for (const [name, body] of [['pre-commit', hookBody()], ['commit-msg', commitMsgHookBody()]]) {
  const hook = path.join(dir, name);
  fs.writeFileSync(hook, body, 'utf8');
  try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
  console.log(`${name} установлен: ${hook}`);
}
