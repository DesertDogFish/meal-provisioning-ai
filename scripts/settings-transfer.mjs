#!/usr/bin/env node
// k5903: код живёт в пакете @local/dsh-orchestrator - тонкая CLI-обёртка для старых вызовов.
export * from '../dsh-orchestrator/lib/cli/settings-transfer.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = fileURLToPath(new URL('../dsh-orchestrator/lib/cli/settings-transfer.mjs', import.meta.url));
  const res = spawnSync(process.execPath, [target, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exitCode = res.status ?? 1;
}
