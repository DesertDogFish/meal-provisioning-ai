/**
 * k5911: разбор прогона тестов из session-событий DSH в событие store `test_run`.
 *
 * Поток агента исполняет тесты shell-инструментом (pwsh/bash внутри run_code):
 * `tool/ptc-dispatch`/`tool/result` несут команду и её вывод. Чистый разбор без IO:
 * команда -> счётчики passed/failed, длительность и имя команды для payload O.2.
 * Неизвестное число тестов не выдумываем: при ошибке команды failed>=1, иначе 0/0.
 */

/** Команда прогона тестов/проверок типов и линта (та же семья, что мапится в этап tests). */
export const TEST_COMMAND_RE = /\b(node\s+--test|node\s+--import\b[^\n]*--test|vitest|npm\s+(run\s+)?test|npm\s+run\s+typecheck|mvn\b[^\n]*\b(test|verify)|pytest|jest|playwright\s+test|tsc\b|eslint\b|npm\s+run\s+lint)\b/i;

/** Команда гейтов (guard/parity/ci-local/...), не прогон тестов. */
export const GATE_COMMAND_RE = /(guard(\.mjs)?\b|parity|ci-local|check-[a-z-]+\.mjs|check:coverage|check:csp|semgrep|knip|gates?\b)/i;

/** Аргументы shell-инструмента: объект или JSON-строка; иначе ищем command в строке. */
export function toolArgsObject(args) {
  if (args && typeof args === 'object') return args;
  if (typeof args === 'string') {
    try {
      const parsed = JSON.parse(args);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* не JSON - ниже строка как команда */ }
    return { command: args };
  }
  return {};
}

/** Команда shell-инструмента (pwsh/bash/shell/...); пустая строка для остальных. */
export function shellCommandOf(name, args) {
  const tool = String(name ?? '').toLowerCase();
  if (!['pwsh', 'bash', 'shell', 'run_shell', 'ops_bash'].includes(tool)) return '';
  const options = toolArgsObject(args);
  return String(options.command ?? options.cmd ?? options.script ?? '').trim();
}

/** Текст блоков вывода DSH: content[] или message.content[]. */
export function contentText(value) {
  const blocks = Array.isArray(value)
    ? value
    : (Array.isArray(value?.content) ? value.content : (Array.isArray(value?.message?.content) ? value.message.content : []));
  return blocks
    .map((block) => (typeof block === 'string' ? block : (block && typeof block.text === 'string' ? block.text : '')))
    .filter(Boolean)
    .join('\n');
}

const lastNumber = (text, re) => {
  let found = null;
  for (const match of text.matchAll(re)) found = Number(match[1]);
  return Number.isFinite(found) ? found : null;
};

/**
 * Счётчики прогона из вывода тест-раннера.
 * Поддержаны node --test (spec/tap), vitest, jest, maven surefire, pytest.
 * @returns {{passed: number, failed: number} | null}
 */
export function parseTestCounts(output = '') {
  const text = String(output ?? '');
  if (!text) return null;
  // node --test spec reporter: ℹ tests 5 / ℹ pass 4 / ℹ fail 1 (tap: # pass 4)
  const nodePass = lastNumber(text, /^[ \t]*[ℹ#]\s*pass\s+(\d+)\s*$/gm);
  const nodeFail = lastNumber(text, /^[ \t]*[ℹ#]\s*fail\s+(\d+)\s*$/gm);
  if (nodePass !== null || nodeFail !== null) {
    return { passed: nodePass ?? 0, failed: nodeFail ?? 0 };
  }
  // vitest: Tests  1 failed | 4 passed (5) / Tests  5 passed (5)
  const vitest = /^[ \t]*Tests[ \t]+(.+?)\(\d+\)\s*$/m.exec(text);
  if (vitest) {
    const passed = /(\d+)\s+passed/.exec(vitest[1]);
    const failed = /(\d+)\s+failed/.exec(vitest[1]);
    if (passed || failed) return { passed: passed ? Number(passed[1]) : 0, failed: failed ? Number(failed[1]) : 0 };
  }
  // jest: Tests:  1 failed, 2 passed, 3 total
  const jest = /^[ \t]*Tests:\s*(.+)$/m.exec(text);
  if (jest) {
    const passed = /(\d+)\s+passed/.exec(jest[1]);
    const failed = /(\d+)\s+failed/.exec(jest[1]);
    if (passed || failed) return { passed: passed ? Number(passed[1]) : 0, failed: failed ? Number(failed[1]) : 0 };
  }
  // maven surefire: Tests run: 3, Failures: 1, Errors: 0, Skipped: 0 (берём последнюю строку - итог)
  let maven = null;
  for (const match of text.matchAll(/Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+),\s*Skipped:\s*(\d+)/g)) {
    maven = match;
  }
  if (maven) {
    const total = Number(maven[1]);
    const failed = Number(maven[2]) + Number(maven[3]);
    return { passed: Math.max(0, total - failed - Number(maven[4])), failed };
  }
  // pytest: 3 passed, 1 failed in 0.12s (строка итога)
  const pytest = /^[=\s]*(?:\d+\s+(?:passed|failed|error|skipped|warning|deselected)[, ]*)+in\s+[\d.]+s/m.exec(text)
    ?? /(?:^|\n)(\d+\s+(?:passed|failed|error|skipped|warning|deselected)(?:[, ]+\d+\s+(?:passed|failed|error|skipped|warning|deselected))*)/.exec(text);
  if (pytest) {
    const passed = /(\d+)\s+passed/.exec(pytest[0]);
    const failed = /(\d+)\s+failed/.exec(pytest[0]);
    const errors = /(\d+)\s+error/.exec(pytest[0]);
    if (passed || failed || errors) {
      return { passed: passed ? Number(passed[1]) : 0, failed: (failed ? Number(failed[1]) : 0) + (errors ? Number(errors[1]) : 0) };
    }
  }
  return null;
}

/** Код выхода из вывода shell или признак ошибки инструмента. */
function exitCodeOf(output, isError) {
  const match = /\[exit code:\s*(\d+)\]/i.exec(output) ?? /\bexit code[:= ]+(\d+)\b/i.exec(output);
  if (match) return Number(match[1]);
  return isError ? 1 : 0;
}

/**
 * Событие test_run из завершённого вызова инструмента.
 * @returns {{payload: {passed: number, failed: number, durationSec: number, cmd?: string}} | null}
 *   null - инструмент/команда не прогон тестов.
 */
export function testRunFromTool({ name, args, content, isError = false, durationMs = null } = {}) {
  const command = shellCommandOf(name, args);
  if (!command || !TEST_COMMAND_RE.test(command)) return null;
  const output = contentText(content);
  const counts = parseTestCounts(output);
  const exitCode = exitCodeOf(output, isError);
  let passed = counts ? counts.passed : 0;
  let failed = counts ? counts.failed : (exitCode === 0 ? 0 : 1);
  if (exitCode !== 0) failed = Math.max(failed, 1);
  const sec = Number.isFinite(durationMs) ? Math.max(0, Math.round(durationMs / 1000)) : 0;
  const cmd = command.length > 300 ? command.slice(0, 300) : command;
  return { payload: { passed, failed, durationSec: sec, cmd } };
}
