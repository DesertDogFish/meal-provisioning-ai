/**
 * k5808: инструменты журналов итерации - journal_rotate, iteration_close и journal_fix (k5906).
 *
 * journal_rotate - штатная ротация журнала с архивом (план по умолчанию, --apply пишет).
 * iteration_close - транзакция закрытия итерации: строка метрики и ретро в store+рендер,
 * финальный guard --closing-card/--closing-iteration, откат при красном (кроме долга итераций).
 *
 * Слой не пишет SQL и не режет журналы сам: обе операции - сервисы lib/services.
 * Мутирующие вызовы разрешены оркестратору и владельцу, агенту-исполнителю - только чтение.
 */
import fs from 'node:fs';
import path from 'node:path';

import { runGuard } from '../guard/index.mjs';
import { parseRawRecords, stagesForCard } from '../guard/lib/metrics-raw.mjs';
import { sectionForRule } from '../guard/sections.mjs';
import {
  closeIteration, debtOnlyProblems, nextIterationNumber, workspaceJournalPaths,
} from '../services/iteration.mjs';
import { rotateJournal } from '../services/journal-rotation.mjs';
import { fixJournalRow } from '../services/iteration-journal.mjs';
import {
  MEASURED_ARG_FIELDS, gateStageCount, gatesRetroLine, gatesValue, manualFieldError, measuredFieldValues, metricsForCard,
} from '../services/iteration-metrics.mjs';

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  FORBIDDEN: 'FORBIDDEN',
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  CONFIG: 'CONFIG',
});

export class JournalToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'JournalToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new JournalToolError(code, message);
};

/** Акторы, которым разрешены мутации журналов: оркестратор и владелец. */
export const JOURNAL_MUTATOR_ACTORS = Object.freeze(['lead', 'user']);

const isFilled = (value) => typeof value === 'string' && value.trim().length > 0;
const NUMERIC = /^\d+(?:[.,]\d+)?$/;

/** Неотрицательное число из числа или строки: пусто - отказ, а не молчаливый ноль. */
function metricNumber(value, name) {
  if (value === undefined || value === null || value === '') {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'iteration_close.' + name + ': число обязательно');
  }
  const text = String(value).trim();
  if (!NUMERIC.test(text)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'iteration_close.' + name + ': неотрицательное число, получено «' + text + '»');
  }
  return text;
}

/** Локальная дата журнала: UTC-срез сдвигал ночные итерации на предыдущий день. */
const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Stage-записи gates в legacy-журнале metrics-raw: у карточки без замера гейты берутся оттуда, а не 0. */
function countRawGateStages(root, card) {
  try {
    const records = parseRawRecords(fs.readFileSync(path.join(root, 'tasks', 'metrics-raw.jsonl'), 'utf8'));
    return gateStageCount(stagesForCard(records, card));
  } catch {
    return 0;
  }
}

/** Заметка строки метрики: свободный текст плюс маркеры модели/типа/объёма, как у metric.mjs. */
function noteOf({ note, model, kind, lines }) {
  return [
    isFilled(note) ? note.trim() : '',
    isFilled(model) ? '[модель: ' + model.trim() + ']' : '',
    isFilled(kind) ? '[тип: ' + kind.trim() + ']' : '',
    isFilled(lines) ? '[объём: ' + lines.trim() + ' строк]' : '',
  ].filter(Boolean).join(' ').replace(/\|/g, '/');
}

/**
 * Строка метрики в формате живого журнала: обязательные поля проверены до записи.
 * k5891: measured - агрегат metricsForCard из store; тогда t-code/t-review/rounds/gates
 * берутся только из замера (число или «нет данных: причина»), не из рук.
 */
export function metricRowOf(args = {}, measured = null, { rawGateStages = 0 } = {}) {
  const values = measured ? measuredFieldValues(measured, new Map()) : null;
  const valueOf = (key, name) => (values ? values[key] : metricNumber(args[name], name));
  // k6021: у карточки без замера гейтов не было - 0, а не «нет данных».
  const gates = measured ? gatesValue(measured, { rawGateStages }).value : metricNumber(args.gates, 'gates');
  return {
    date: localDate(),
    card: args.card,
    tCode: valueOf('t-code', 'tCode'),
    tReview: valueOf('t-review', 'tReview'),
    rounds: valueOf('rounds', 'rounds'),
    gates,
    flakes: isFilled(args.flakes) ? args.flakes.trim() : (/^\d+$/.test(gates) && Number(gates) > 0 ? '0 из ' + gates : '—'),
    files: metricNumber(args.files, 'files'),
    tree: isFilled(args.tree) ? args.tree.trim() : '—',
    outcome: isFilled(args.outcome) ? args.outcome.trim() : '—',
    note: noteOf({ note: args.note, model: args.model, kind: args.kind, lines: args.lines }),
    source: measured && measured.coderCount > 0 ? 'measured' : 'manual',
  };
}

/** Одна проблема guard строкой: секция, правило, текст и команда починки. */
export function problemLine(problem = {}) {
  const section = problem.section ?? sectionForRule(problem.rule);
  const fix = isFilled(problem.fix) ? ' → ' + problem.fix.trim() : '';
  return '[' + section + '] ' + problem.rule + ': ' + (problem.text ?? problem.message ?? '') + fix;
}

/**
 * Инструменты журналов над проектом.
 *
 * @param {{root: string, store?: object, actor?: 'user'|'lead'|'agent'|'system',
 *   guard?: Function}} params
 *   root - корень проекта; store - открытый store (нужен iteration_close);
 *   actor - кто вызывает (§16.1); guard - прогон guard (подмена в тестах).
 */
export function createJournalTools({ root, store = null, actor = 'lead', guard = runGuard } = {}) {
  if (!isFilled(root)) fail(ERROR_CODES.CONFIG, 'createJournalTools.root: корень проекта обязателен');
  const projectRoot = path.resolve(root);
  const paths = workspaceJournalPaths({ root: projectRoot });
  const requireMutator = (tool) => {
    if (!JOURNAL_MUTATOR_ACTORS.includes(actor)) {
      fail(ERROR_CODES.FORBIDDEN, tool + ': журналы меняет оркестратор или владелец, не «' + actor + '»');
    }
  };

  /**
   * journal_rotate({file?, keep?, apply?}): план ротации или применение с архивом.
   * Путь журнала и каталог архива - из workspace-конфига, если не заданы.
   */
  const journalRotate = (args = {}) => {
    if (args.apply === true) requireMutator('journal_rotate');
    if (args.keep !== undefined && (!Number.isInteger(args.keep) || args.keep < 1)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'journal_rotate.keep: целое >= 1');
    }
    if (args.file !== undefined && !isFilled(args.file)) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'journal_rotate.file: непустая строка или пропуск');
    }
    const result = rotateJournal({
      root: projectRoot,
      file: args.file,
      keep: args.keep,
      apply: args.apply === true,
      log: () => {},
    });
    if (result.code !== 0) fail(ERROR_CODES.INVALID_ARGUMENT, result.error);
    const { code, ...value } = result;
    return { ok: true, ...value };
  };

  /**
   * iteration_close({card, retro, tCode, tReview, rounds, gates, files, …}):
   * записать метрику и ретро, прогнать финальный guard и откатить записи, если он красный
   * не только по долгу итераций. Номер итерации по умолчанию - следующий из store.journals (k5887).
   */
  const iterationClose = (args = {}) => {
    requireMutator('iteration_close');
    if (!store) fail(ERROR_CODES.CONFIG, 'iteration_close: нужен открытый store');
    if (!isFilled(args.card)) fail(ERROR_CODES.INVALID_ARGUMENT, 'iteration_close.card: непустая строка обязательна');
    if (!isFilled(args.retro)) fail(ERROR_CODES.INVALID_ARGUMENT, 'iteration_close.retro: мини-ретро обязательно');
    const card = store.cards.get(args.card);
    if (!card) fail(ERROR_CODES.CARD_NOT_FOUND, 'iteration_close: карточки «' + args.card + '» нет в доске');
    const iteration = args.iteration ?? nextIterationNumber({ root: projectRoot, paths });
    if (!Number.isInteger(Number(iteration)) || Number(iteration) < 1) {
      fail(ERROR_CODES.INVALID_ARGUMENT, 'iteration_close.iteration: целое >= 1');
    }
    for (const key of MEASURED_ARG_FIELDS) {
      if (args[key] !== undefined && args[key] !== null && String(args[key]).trim() !== '') {
        fail(ERROR_CODES.INVALID_ARGUMENT, manualFieldError(key));
      }
    }
    const measured = metricsForCard(store, args.card);
    const rawGateStages = countRawGateStages(projectRoot, args.card);
    const row = metricRowOf(args, measured, { rawGateStages });
    // k6021: карточка без замера закрывается с gates 0, и ретро называет причину.
    const gatesLine = gatesRetroLine(gatesValue(measured, { rawGateStages }).source);
    const retro = {
      iteration: String(iteration),
      card: args.card,
      lesson: [args.retro.trim(), gatesLine].filter(Boolean).join('\n') + '\n',
      ts: new Date().toISOString(),
    };
    let problems = [];
    const verify = () => {
      const verdict = guard({
        root: projectRoot,
        strict: true,
        closingCard: args.card,
        closingIteration: Number(iteration),
        write: () => {},
      });
      problems = verdict.problems ?? [];
      return { ok: problems.length === 0, output: problems.map(problemLine).join('\n') };
    };
    const outcome = closeIteration({
      store,
      root: projectRoot,
      paths,
      card: args.card,
      iteration,
      metric: { row, model: args.model ?? null, kind: args.kind ?? null },
      retro,
      guard: verify,
      isDebtOnly: () => debtOnlyProblems(problems),
    });
    return {
      ok: outcome.status !== 'red',
      status: outcome.status,
      card: args.card,
      iteration: Number(iteration),
      committed: outcome.committed,
      removed: outcome.removed,
      excerpt: outcome.excerpt,
      problems,
    };
  };

  /**
   * journal_fix({journal?, id, remove?, set?}): исправить или удалить строку журнала по id.
   * Store - источник правды: строка меняется там, событие journal_row_changed пишется
   * той же транзакцией, а markdown перерендеривается из store (файл руками не правится).
   */
  const journalFix = (args = {}) => {
    requireMutator('journal_fix');
    if (!store) fail(ERROR_CODES.CONFIG, 'journal_fix: нужен открытый store');
    try {
      return fixJournalRow({
        store,
        root: projectRoot,
        journal: args.journal ?? 'iterations',
        id: args.id,
        remove: args.remove === true,
        set: args.set ?? {},
        actor: actor === 'user' ? 'user' : 'lead',
      });
    } catch (error) {
      fail(ERROR_CODES.INVALID_ARGUMENT, error.message);
    }
  };

  return Object.freeze({ journalRotate, iterationClose, journalFix });
}
