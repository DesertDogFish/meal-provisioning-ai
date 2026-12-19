/**
 * k5805: CLI guard поверх runGuard. Вывод не меняется: runGuard пишет тем же write,
 * что и прежний guard.mjs, код возврата уходит в process.exitCode.
 */
import { pathToFileURL } from 'node:url';

import { runGuard } from './run.mjs';
import { recordGuardHitsForRoot } from './hits.mjs';

export function runCli(argv = process.argv.slice(2)) {
  const result = runGuard({ argv });
  if (result.problems.length) recordGuardHitsForRoot({ root: process.cwd(), problems: result.problems, actor: 'system' });
  // Старый guard завершал процесс явно (process.exit): хуки и тесты ждут код возврата,
  // а не висящие открытые хендлы store. В плагине runCli не вызывается - там runGuard.
  process.exit(result.exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
