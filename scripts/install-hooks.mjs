#!/usr/bin/env node
// Ставит git-хуки: коммит только при чистом guard, бюджете, покрытии и валидном сиде.
//   node scripts/install-hooks.mjs
// Вне git-репозитория (Docker-контекст, распакованный архив) — предупреждение и exit 0:
// prepare в package.json не должен ломать сборку там, где коммитить всё равно нечего.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { commitMsgHookBody, hookBody, prePushHookBody } from './lib/hooks.mjs';

// k3865: pre-push повторяет CI-шаги (lint с бюджетом из package.json, фронтенд-тесты,
// guard --strict --ci) через scripts/ci-local.mjs. Текст самого хука - в lib/hooks.mjs,
// здесь только подключение локального CI: старый worktree без файла не ломается.
const prePushCiLocal = `
# k3865: локальный повтор CI-шагов до отправки.
if [ -f scripts/ci-local.mjs ]; then
  node scripts/ci-local.mjs || {
    echo ""
    echo "ci-local красный - push запрещён: те же шаги упадут в CI."
    exit 1
  }
else
  echo "ci-local.mjs нет в этом дереве (старый worktree) - локальный CI-прогон пропущен"
fi
`;

let dir;
try {
  dir = execSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
} catch {
  console.log('install-hooks: не git-репозиторий — хуки пропущены (prepare вне git безопасен)');
  process.exit(0);
}
fs.mkdirSync(dir, { recursive: true });
for (const [name, body] of [['pre-commit', hookBody()], ['commit-msg', commitMsgHookBody()], ['pre-push', prePushHookBody() + prePushCiLocal]]) {
  const hook = path.join(dir, name);
  fs.writeFileSync(hook, body, 'utf8');
  try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
  console.log(`${name} установлен: ${hook}`);
}
