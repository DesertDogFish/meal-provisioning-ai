/**
 * CLI настроек процесса (k5877): store - канон, файл - импорт/экспорт.
 *   node dsh-orchestrator/lib/config/cli.mjs show [--root <dir>] [--store <файл>]
 *   node dsh-orchestrator/lib/config/cli.mjs import [--from <файл>] [--dry-run] [--root <dir>] [--store <файл>]
 *   node dsh-orchestrator/lib/config/cli.mjs export [--to <файл>] [--dry-run] [--root <dir>] [--store <файл>]
 *
 * show печатает действующую конфигурацию из store и проблемы схемы;
 * import переносит scripts/process-config.json в store идемпотентно;
 * export снимает store обратно в файл (без --to - только печатает).
 */
import { pathToFileURL } from 'node:url';

import { PROCESS_CONFIG_FILE, exportProjectConfig, importProjectConfig, loadProjectConfig } from './index.mjs';

export function runConfigCli(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  const command = argv[0] || 'show';
  const arg = (name, fallback = '') => {
    const index = argv.indexOf('--' + name);
    return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : fallback;
  };
  const root = arg('root', process.cwd());
  const storeFile = arg('store', '');
  if (command === 'show') {
    const { config, problems, store, storeFile: file } = loadProjectConfig({ root, storeFile });
    log(JSON.stringify(config, null, 2));
    if (!store) error('store не найден: ' + file + ' - работают дефолты пакета');
    for (const problem of problems) error(problem.path + ': ' + problem.message);
    return problems.length ? 1 : 0;
  }
  if (command === 'import') {
    const result = importProjectConfig({
      root, storeFile, from: arg('from', PROCESS_CONFIG_FILE), dryRun: argv.includes('--dry-run'),
    });
    if (!result.ok) {
      error('✗ ' + result.message);
      return 1;
    }
    log('✓ ' + result.file + ': ключей ' + result.keys + ' из ' + result.from
      + ' · записано ' + result.applied.length + ', без изменений ' + result.unchanged.length
      + (result.dryRun ? ' (dry-run, не записано)' : ''));
    for (const change of result.applied) log('  ' + change.key + ': ' + JSON.stringify(change.old) + ' -> ' + JSON.stringify(change.new));
    return 0;
  }
  if (command === 'export') {
    const result = exportProjectConfig({
      root, storeFile, to: arg('to', ''), dryRun: argv.includes('--dry-run'),
    });
    if (!result.ok) {
      error('✗ ' + result.message);
      return 1;
    }
    if (!result.target) log(JSON.stringify(result.config, null, 2));
    else log('✓ ' + result.target + ': ключей ' + result.keys + (result.dryRun ? ' (dry-run, не записано)' : ''));
    return 0;
  }
  error('использование: show | import [--from <файл>] [--dry-run] | export [--to <файл>] [--dry-run] [--root <dir>] [--store <файл>]');
  return 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runConfigCli();
