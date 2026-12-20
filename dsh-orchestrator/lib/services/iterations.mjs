#!/usr/bin/env node
/**
 * k5808: номера итераций - единая точка правды в пакете.
 *
 *   iterations                    таблица номеров итераций
 *   iterations --check            exit 1 при дубле или разрыве
 *   iterations --json             машиночитаемый вывод (для guard и iteration-close)
 *   iterations --renumber         диагностика перенумерации, без записи
 *
 * Зачем: номер итерации раньше был свободным текстом в заголовке ретро, поэтому
 * итерации 13 и 14 записались дважды (48 записей при 46 уникальных), а Math.max
 * в guard этого не видел. Теперь счётчик один и проверяется машиной.
 *
 * Правило перенумерации: записи идут в порядке файла; первая встреча номера сохраняет его,
 * повтор идёт следующим свободным. Ссылки «(итерация N)» в реестре гипотез правятся по карте
 * «позиция записи → старый номер → новый номер», а не по номеру: иначе повтор получит два смысла.
 *
 * Пути журналов - из workspace-конфига (lib/config → journals), дефолты - tasks/*.
 */
import { analyzeIterations } from '../guard/rules/iteration-log.mjs';
import { workspaceJournalPaths } from './iteration.mjs';
import { readJournalTexts } from './iteration-journal.mjs';
import { isCliEntry } from '../cli-entry.mjs';

/** Журналы, которые читают нумерация и guard: проектное соглашение, конфиг может переопределить. */
export function iterationJournalPaths({ root = process.cwd() } = {}) {
  return workspaceJournalPaths({ root });
}

/** Строки журнала метрик: 3-й столбец - номер карточки kNNNN. */
export function parseMetricRows(text) {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .filter((l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l))
    .map((l) => {
      const cells = l.split('|').map((c) => c.trim());
      return { date: cells[1], card: cells[2], tCode: cells[3], tReview: cells[4] };
    });
}

/**
 * Разбор живых журналов: номера итераций плюс строки метрик.
 * @param {{root?: string}} [params] корень проекта (журналы читаются из store, k5887).
 */
export function analyzeJournals({ root = process.cwd() } = {}) {
  // k5887: журналы читаются из store; markdown-файлы - рендер/экспорт, не источник.
  const journals = readJournalTexts({ root });
  const a = analyzeIterations(journals.retroText);
  return {
    entries: a.entries,
    entriesCount: a.entriesCount,
    uniqueCount: a.uniqueLabels,
    dups: a.dupsLabels,
    gaps: a.gaps,
    last: a.last,
    outOfOrder: a.outOfOrder,
    metrics: parseMetricRows(journals.metricsText),
  };
}

/**
 * Диагноз дублей БЕЗ перенумерации.
 *
 * Почему не перенумеровываем: номера после точки дубля уже верны и на них ссылается реестр
 * гипотез (`(итерация 37)`, `(итерация 40)` и т.д.). Сдвиг на 2 испортил бы 36 реальных ссылок.
 * Дубли 13/14 - записи, вставленные задним числом. Правильное действие - пометить повтор как
 * «13b/14b» вручную, решив по карточке, а не двигать весь файл автоматом.
 */
export function duplicateDiagnosis(a) {
  return a.dups.map((d) => {
    const first = a.entries[d.positions[0]];
    const second = a.entries[d.positions[1]];
    return {
      number: d.number,
      suggested: `${d.number}b`,
      first: { line: first.line + 1, tail: first.tail },
      second: { line: second.line + 1, tail: second.tail },
    };
  });
}

/** Строки таблицы номеров (их печатает CLI; тесты читают без перехвата консоли). */
export function tableLines(a, paths = iterationJournalPaths()) {
  const lines = [`файл ${paths.retro}: записей ${a.entriesCount}, уникальных ${a.uniqueCount}, последняя ${a.last}`];
  if (a.dups.length) {
    for (const d of a.dups) {
      lines.push(`  ✗ дубль итерации ${d.number}: позиции ${d.positions.join(' и ')}`);
      for (const p of d.positions) lines.push(`      ${a.entries[p].line + 1}: ${a.entries[p].tail.slice(0, 70)}`);
    }
  }
  if (a.gaps.length) lines.push(`  ✗ разрывы: ${a.gaps.join(', ')}`);
  if (a.outOfOrder) lines.push('  ✗ номера идут не по возрастанию');
  if (!a.dups.length && !a.gaps.length && !a.outOfOrder) lines.push('  ✓ номера итераций уникальны и без разрывов');
  lines.push(`журнал метрик: строк ${a.metrics.length}, карточек ${new Set(a.metrics.map((m) => m.card)).size}`);
  return lines;
}

/**
 * CLI нумерации итераций: код возврата вместо process.exit - так же вызывается инструментом.
 * @param {string[]} [argv] аргументы без имени скрипта.
 * @param {{root?: string, paths?: object, log?: Function}} [opts] корень, пути журналов, вывод.
 * @returns {number} 0 - отчёт; 1 - дубли/разрывы/порядок при --check.
 */
export function main(argv = process.argv.slice(2), {
  root = process.cwd(),
  paths = iterationJournalPaths({ root }),
  log = console.log,
} = {}) {
  const has = (f) => argv.includes('--' + f);
  const a = analyzeJournals({ root });

  if (has('json')) {
    log(JSON.stringify({
      entriesCount: a.entriesCount,
      uniqueCount: a.uniqueCount,
      last: a.last,
      dups: a.dups.map((d) => d.number),
      gaps: a.gaps,
      outOfOrder: a.outOfOrder,
      entries: a.entries.map((e) => ({ number: e.label, tail: e.tail })),
    }));
    return 0;
  }

  if (has('check')) {
    for (const line of tableLines(a, paths)) log(line);
    return a.dups.length || a.gaps.length || a.outOfOrder ? 1 : 0;
  }

  if (has('renumber')) {
    const diag = duplicateDiagnosis(a);
    if (!diag.length) {
      log('дублей нет — перенумерация не требуется');
      return 0;
    }
    log('перенумерация НЕ выполняется намеренно: номера после точки дубля верны,');
    log('на них ссылается реестр гипотез. Автосдвиг испортил бы живые ссылки.');
    log('правильное действие — пометить повтор вручную (например «13b») по карточке:');
    for (const d of diag) {
      log(`  итерация ${d.number}:`);
      log(`      строка ${d.first.line}: ${d.first.tail.slice(0, 70)}`);
      log(`      строка ${d.second.line}: ${d.second.tail.slice(0, 70)}  ← предложено «${d.suggested}»`);
    }
    log('это диагностика, файлы не изменены');
    return 0;
  }

  for (const line of tableLines(a, paths)) log(line);
  return 0;
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
