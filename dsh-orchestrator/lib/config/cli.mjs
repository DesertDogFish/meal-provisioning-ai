/**
 * CLI проектного конфига (запуск из корня проекта):
 *   node dsh-orchestrator/lib/config/cli.mjs show [--root <dir>]
 *   node dsh-orchestrator/lib/config/cli.mjs init [--from <файл>] [--force] [--dry-run] [--root <dir>]
 *
 * show печатает действующую конфигурацию (дефолты пакета + объявленное) и проблемы схемы;
 * init - одноразовый импорт legacy-конфига в .dsh-orchestrator.json, старый файл не трогается.
 */
import { pathToFileURL } from 'node:url';

import { LEGACY_CONFIG_FILE, initProjectConfig, loadProjectConfig } from './index.mjs';

export function runConfigCli(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  const command = argv[0] || 'show';
  const arg = (name, fallback = '') => {
    const index = argv.indexOf('--' + name);
    return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : fallback;
  };
  const root = arg('root', process.cwd());
  if (command === 'show') {
    const { config, problems } = loadProjectConfig({ root });
    log(JSON.stringify(config, null, 2));
    for (const problem of problems) error(problem.path + ': ' + problem.message);
    return problems.length ? 1 : 0;
  }
  if (command === 'init') {
    const result = initProjectConfig({ root, from: arg('from', LEGACY_CONFIG_FILE), force: argv.includes('--force'), dryRun: argv.includes('--dry-run') });
    if (!result.ok) {
      error('✗ ' + result.message);
      return 1;
    }
    log('✓ ' + result.file + ': ключей ' + result.keys + ' из ' + result.from + (result.dryRun ? ' (dry-run, не записан)' : ''));
    return 0;
  }
  error('использование: show | init [--from <файл>] [--force] [--dry-run] [--root <dir>]');
  return 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runConfigCli();
