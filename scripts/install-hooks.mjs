#!/usr/bin/env node
// Ставит git-хуки: коммит без чистого guard невозможен (правило владельца 11.12.2026).
//   node scripts/install-hooks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const dir = execSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
fs.mkdirSync(dir, { recursive: true });
const hook = path.join(dir, 'pre-commit');
const body = `#!/bin/sh
# Установлено scripts/install-hooks.mjs: коммит только при чистом guard.
node scripts/guard.mjs --strict || {
  echo ""
  echo "guard НЕ чист - коммит запрещён. Разберись с замечаниями выше."
  echo "Осознанный обход: git commit --no-verify (только для аварийной починки самого guard)."
  exit 1
}
node scripts/lint-budget.mjs || {
  echo ""
  echo "линт-бюджет превышен - коммит запрещён. Бюджет можно только уменьшать."
  exit 1
}
# k2209: покрытие проверяем по последнему локальному прогону, если он есть (полный прогон в хуке слишком дорог).
if [ -f coverage/coverage-summary.json ]; then
  node scripts/coverage-gate.mjs || {
    echo ""
    echo "покрытие ниже baseline - коммит запрещён (npm run test:coverage обновит числа)."
    exit 1
  }
fi
`;
fs.writeFileSync(hook, body, 'utf8');
try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
console.log('pre-commit установлен: ' + hook);
