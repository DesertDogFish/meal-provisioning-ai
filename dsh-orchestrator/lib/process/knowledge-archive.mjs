/**
 * k5896: экспорт-архив старых знаний процесса (спека tasks/orchestrator-plugin-epic.md §1.3, §M.2).
 *
 * Гипотезы (tasks/improvement-cycle.md) и теории (tasks/theories.jsonl) больше не
 * действующие сущности: содержимое уходит в tasks/archive/, а живой файл становится
 * указателем. Бриф, инжект и guard читают живые файлы - в указателе нет ни H-, ни T-строк,
 * поэтому архивное знание не подмешивается в брифы.
 *
 * Не удаляет данные: архив пишется ДО указателя, исходный текст сохраняется целиком.
 * Идемпотентно: повторный вызов видит архив и ничего не перезаписывает.
 */
import fs from 'node:fs';

import { parseRegistry } from '../guard/lib/hypothesis-registry.mjs';
import { latestTheories, parseTheoryLog, theoryStatus } from '../guard/lib/theories.mjs';

export const HYPOTHESES_LIVE = 'tasks/improvement-cycle.md';
export const THEORIES_LIVE = 'tasks/theories.jsonl';
export const HYPOTHESES_ARCHIVE = 'tasks/archive/improvement-cycle-export.md';
export const THEORIES_ARCHIVE = 'tasks/archive/theories-export.jsonl';
/** Метка архива: по ней видно, что файл - экспорт, а не живой реестр. */
export const ARCHIVE_MARKER = 'экспорт-архив k5896';

const statusOf = (value) => String(value ?? '').trim().toLowerCase();

/** Счётчики реестра гипотез: открытые / вердикты / снятые. */
export function summarizeHypotheses(rows = []) {
  const out = { total: rows.length, open: 0, confirmed: 0, refuted: 0, removed: 0, other: 0 };
  for (const row of rows) {
    const status = statusOf(row?.status);
    if (/^(проверяется|в проверке|ожидает-ci|ожидает ci)/.test(status)) out.open += 1;
    else if (/^подтверждена/.test(status)) out.confirmed += 1;
    else if (/^опровергнута/.test(status)) out.refuted += 1;
    else if (/^(снята|заморожена)/.test(status)) out.removed += 1;
    else out.other += 1;
  }
  return out;
}

/** Счётчики реестра теорий: последняя строка по id побеждает (журнал). */
export function summarizeTheories(records = []) {
  const latest = latestTheories(records);
  const byStatus = {};
  for (const record of latest) {
    const status = theoryStatus(record) || 'неизвестен';
    byStatus[status] = (byStatus[status] ?? 0) + 1;
  }
  return { total: latest.length, lines: records.length, byStatus };
}

/** Числа «активных / в архиве» для отчёта и карточки. */
export function knowledgeCounts({ hypothesesText = '', theoriesText = '' } = {}) {
  return {
    hypotheses: summarizeHypotheses(parseRegistry(hypothesesText)),
    theories: summarizeTheories(parseTheoryLog(theoriesText)),
  };
}

const countLine = (h) => `Записей: ${h.total} (открыто ${h.open} · подтверждено ${h.confirmed} · опровергнуто ${h.refuted} · снято ${h.removed})`;

/** Тело архива гипотез: шапка с числами + исходный реестр целиком. */
export function hypothesesArchiveText({ hypothesesText = '', counts, date = new Date().toISOString() } = {}) {
  const h = counts?.hypotheses ?? summarizeHypotheses(parseRegistry(hypothesesText));
  return [
    '# Экспорт-архив реестра гипотез',
    '',
    `${ARCHIVE_MARKER} · ${date}`,
    'Источник: `' + HYPOTHESES_LIVE + '` (живой файл после экспорта - указатель).',
    countLine(h),
    'Статус: не действующие сущности (спека §1.3/§M.2). Guard, бриф и инжект этот файл не читают;',
    'история сохранена для разбора и доступна целиком ниже.',
    '',
    '---',
    '',
    String(hypothesesText ?? '').replace(/\s+$/, ''),
    '',
  ].join('\n');
}

/** Живой указатель вместо реестра: без H-строк, чтобы правила не приняли его за реестр. */
export function hypothesesPointer({ counts, date = new Date().toISOString() } = {}) {
  const h = counts?.hypotheses ?? { total: 0, open: 0, confirmed: 0, refuted: 0, removed: 0 };
  return [
    '# Цикл улучшений: реестр в архиве',
    '',
    `${ARCHIVE_MARKER} · ${date}`,
    'Гипотезы больше не действующие сущности (k5896, спека §1.3/§M.2): реестр выведен из',
    'рантайм-правил guard и инжекта. Полный экспорт: `' + HYPOTHESES_ARCHIVE + '`;',
    'более ранняя история: `tasks/archive/improvement-cycle-history.md`.',
    '',
    countLine(h) + ' на момент экспорта.',
    'Живой процесс улучшений ведёт экспериментальная петля (спека §15) в store; этот файл не источник правил.',
    '',
  ].join('\n');
}

/** Живой указатель теорий: одна JSON-строка без id - парсер очереди её пропускает. */
export function theoriesPointer({ counts, date = new Date().toISOString() } = {}) {
  return JSON.stringify({
    archived: true,
    archive: THEORIES_ARCHIVE,
    exportedAt: date,
    theories: counts?.theories?.total ?? 0,
    marker: ARCHIVE_MARKER,
  }) + '\n';
}

/**
 * Перенести живые реестры в архив. fs - интерфейс с project-путями (в guard это projectFs).
 * Возвращает { ok, already, counts, files } - числа до/после пишутся в карточку.
 */
export function archiveKnowledge({ fs: files = fs, date = new Date().toISOString(), dryRun = false } = {}) {
  const read = (file) => {
    try { return files.readFileSync(file, 'utf8'); } catch { return null; }
  };
  const exists = (file) => {
    try { return files.existsSync(file); } catch { return false; }
  };
  if (exists(HYPOTHESES_ARCHIVE) || exists(THEORIES_ARCHIVE)) {
    const archived = knowledgeCounts({
      hypothesesText: read(HYPOTHESES_ARCHIVE) ?? '',
      theoriesText: read(THEORIES_ARCHIVE) ?? '',
    });
    return { ok: true, already: true, counts: archived, files: [HYPOTHESES_ARCHIVE, THEORIES_ARCHIVE] };
  }
  const hypothesesText = read(HYPOTHESES_LIVE) ?? '';
  const theoriesText = read(THEORIES_LIVE) ?? '';
  const counts = knowledgeCounts({ hypothesesText, theoriesText });
  if (!counts.hypotheses.total && !counts.theories.total) {
    return { ok: true, already: false, empty: true, counts, files: [] };
  }
  const filesOut = [HYPOTHESES_ARCHIVE, THEORIES_ARCHIVE];
  if (!dryRun) {
    files.mkdirSync('tasks/archive', { recursive: true });
    // Архив - первым: указатель не может появиться раньше сохранённых данных.
    files.writeFileSync(HYPOTHESES_ARCHIVE, hypothesesArchiveText({ hypothesesText, counts, date }));
    files.writeFileSync(THEORIES_ARCHIVE, theoriesText.endsWith('\n') ? theoriesText : theoriesText + '\n');
    files.writeFileSync(HYPOTHESES_LIVE, hypothesesPointer({ counts, date }));
    files.writeFileSync(THEORIES_LIVE, theoriesPointer({ counts, date }));
  }
  return { ok: true, already: false, counts, files: filesOut };
}

/** Архив уже сделан: живое знание не действует. */
export function isKnowledgeArchived({ fs: files = fs } = {}) {
  try { return files.existsSync(HYPOTHESES_ARCHIVE); } catch { return false; }
}

/** Строки записей архива (H-строки и JSON-теории) - единица проверки «архив не в брифе». */
export function archiveRecordLines(archiveText = '') {
  return String(archiveText ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\|\s*H\d+\s*\|/.test(line) || /^\{"id":"T-\d+"/.test(line));
}

/** Записи архива, подмешанные в текст брифа: пусто - чисто. */
export function archiveLeaks(briefText = '', archiveText = '') {
  const brief = String(briefText ?? '');
  return archiveRecordLines(archiveText).filter((line) => brief.includes(line));
}

/** CLI: dsh-orchestrator knowledge archive [--dry-run] - печатает числа активных/архивных. */
export function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const result = archiveKnowledge({ date: new Date().toISOString(), dryRun });
  const h = result.counts?.hypotheses ?? {};
  const t = result.counts?.theories ?? {};
  console.log(
    `знания: гипотез ${h.total ?? 0} (открыто ${h.open ?? 0} · подтверждено ${h.confirmed ?? 0} · снято ${h.removed ?? 0}) · теорий ${t.total ?? 0}`,
  );
  console.log(result.already
    ? 'уже в архиве: ' + HYPOTHESES_ARCHIVE
    : result.empty
      ? 'архивировать нечего'
      : (dryRun ? 'dry-run: будет перенесено в ' : 'перенесено в ') + HYPOTHESES_ARCHIVE + ' и ' + THEORIES_ARCHIVE);
  return result;
}
