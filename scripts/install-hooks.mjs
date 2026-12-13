#!/usr/bin/env node
// Ставит git-хуки: коммит только при чистом guard, бюджете, покрытии и валидном сиде.
//   node scripts/install-hooks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { hookBody } from './lib/hooks.mjs';

const dir = execSync('git rev-parse --git-path hooks', { encoding: 'utf8' }).trim();
fs.mkdirSync(dir, { recursive: true });
const hook = path.join(dir, 'pre-commit');
fs.writeFileSync(hook, hookBody(), 'utf8');
try { fs.chmodSync(hook, 0o755); } catch { /* Windows не всегда умеет */ }
console.log('pre-commit установлен: ' + hook);
