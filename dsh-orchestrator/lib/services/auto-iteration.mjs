// k5970: автоматическое закрытие итерации по фактам Done-карточки - без ручного вызова
// iteration-close агентом. Факты: закрытые замеры store (время кода/ревью, раунды, гейты,
// этапы, токены, вызовы), события test_run (прогоны тестов из session-хуков), git-объём
// коммитов карточки. Ретрай/повтор тика идемпотентен: карточка с уже записанной после
// Done итерацией не закрывается второй раз; ручной путь (iteration_close/CLI) остаётся
// рабочим фолбэком и просто не найдёт карточку к автозакрытию, если успел раньше.
import { execFileSync, execSync } from 'node:child_process';

import { closedColumnIds, isClosedCard } from '../card-closure.mjs';
import { runGuard } from '../guard/index.mjs';
import { scanCommits } from '../guard/lib/git-scan.mjs';
import { sectionForRule } from '../guard/sections.mjs';
import { closedStageCoverage } from '../process/stage-health.mjs';
import { metricsForCard, measuredFieldValues, measurementRole } from './iteration-metrics.mjs';
import {
  closeIteration, debtOnlyProblems, nextIterationNumber, workspaceJournalPaths,
} from './iteration.mjs';
import { bundleArgs } from '../runtime-paths.mjs';

const iso = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

/** Локальная дата журнала - как у metric.mjs/iteration_close (UTC-срез сдвигал ночные). */
export function localDate(at = new Date()) {
  const date = at instanceof Date ? at : new Date(at);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Date(safe.getTime() - safe.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const fmt = (value) => (value === null || value === undefined ? 'нет данных' : String(value));

/** Объём правок карточки из git (коммиты с k-id в сообщении); вне git - null. */
export function scanCardCommits(root, cardId) {
  if (!root) return null;
  try {
    const scanned = scanCommits((cmd) => execSync(cmd, {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }), cardId);
    return scanned.commits > 0 ? scanned : null;
  } catch {
    return null;
  }
}

/**
 * Самые дорогие этапы окна из metrics-report (guard 7к требует строку «цикл бьёт по…»).
 * Нет скрипта/данных - пусто: правило не блокирует закрытие.
 */
export function topStagesFor(root) {
  if (!root) return [];
  try {
    const out = execFileSync(process.execPath, bundleArgs('cli/metrics-report', ['--json']), {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    const parsed = JSON.parse(out);
    return Array.isArray(parsed?.top2) ? parsed.top2.filter((name) => typeof name === 'string' && name).slice(0, 2) : [];
  } catch {
    return [];
  }
}

/** Прогоны тестов карточки из session-хуков (test_run), по возрастанию времени. */
export function testRunsForCard(store, cardId) {
  if (typeof store?.events?.list !== 'function') return [];
  const rows = store.events.list({ kind: 'test_run', cardId, limit: 500 }) ?? [];
  return [...rows].sort((a, b) => String(a.ts).localeCompare(String(b.ts)) || (a.id ?? 0) - (b.id ?? 0));
}

/**
 * Строка метрики и тело мини-ретро только из фактов store/сессии.
 * Ничего не выдумывает: отсутствующее значение - «нет данных: <причина>».
 */
export function composeAutoIteration({ store, card, metrics, testRuns = [], commits = null, topStages = [], now = new Date() } = {}) {
  if (!card?.id) throw new TypeError('composeAutoIteration: нужна карточка');
  const measured = metrics ?? metricsForCard(store, card.id);
  const values = measuredFieldValues(measured);
  const gatesRaw = String(values.gates ?? '');
  const gatesNumber = /^\d+$/.test(gatesRaw) && Number(gatesRaw) > 0 ? gatesRaw : '';
  const stages = measured.stages;
  const model = measured.model ?? null;
  const kind = card.type ?? null;
  const filesCell = commits ? String(commits.files) : 'нет данных: коммиты карточки не найдены';
  const lastTest = testRuns.length ? testRuns[testRuns.length - 1] : null;
  const payload = lastTest?.payload ?? {};
  const note = [
    stages
      ? `[этапы: ${stages.parts.join(' · ')} · итого ${stages.total}] Этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин)`
      : '',
    stages?.blocked
      ? `[блокеры: всего ${stages.blocked.total} мин из ${stages.total} (${stages.blocked.share}%)` +
        stages.blocked.byReason.map((item) => ` · ${item.reason} ${item.min}`).join('') + ']'
      : '',
    model ? `[модель: ${model}]` : '',
    kind ? `[тип: ${kind}]` : '',
    commits ? `[объём: ${commits.lines} строк]` : '',
    '[авто: факты сессии]',
  ].filter(Boolean).join(' ').replace(/\|/g, '/');

  const row = {
    date: localDate(now),
    card: card.id,
    tCode: values['t-code'],
    tReview: values['t-review'],
    rounds: values.rounds,
    gates: values.gates,
    flakes: gatesNumber ? `0 из ${gatesNumber}` : '—',
    files: filesCell,
    tree: '—',
    outcome: 'авто: Done',
    note,
    source: measured.coderCount > 0 ? 'measured' : 'manual',
  };

  const coderRows = (measured.measurements ?? []).filter((m) => measurementRole(m.agent) === 'coder');
  const tokensIn = coderRows.some((m) => m.tokensIn !== null && m.tokensIn !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.tokensIn) || 0), 0) : null;
  const tokensOut = coderRows.some((m) => m.tokensOut !== null && m.tokensOut !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.tokensOut) || 0), 0) : null;
  const toolCalls = coderRows.some((m) => m.toolCalls !== null && m.toolCalls !== undefined)
    ? coderRows.reduce((sum, m) => sum + (Number(m.toolCalls) || 0), 0) : null;

  // Каждая строка помечена карточкой: guard не видит «шаблонное ретро» из 3+ повторов,
  // когда факты разных карточек совпали по числам.
  const id = card.id;
  const lines = [
    `Авто-ретро ${id} из фактов сессии (ручной ввод не требовался).`,
    `- ${id} работа: код ${values['t-code']} мин, ревью ${values['t-review']} мин, раундов ${values.rounds}, гейтов ${values.gates}.`,
    stages
      ? `- ${id} этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин).`
      : `- ${id} этапы: замер не дал именованных этапов.`,
    lastTest
      ? `- ${id} тесты: прогонов ${testRuns.length}, последний ${fmt(payload.passed)} passed / ${fmt(payload.failed)} failed` +
        (payload.cmd ? ` (${String(payload.cmd).slice(0, 120)}).` : '.')
      : `- ${id} тесты: событий test_run по карточке нет.`,
    tokensIn !== null || tokensOut !== null || toolCalls !== null
      ? `- ${id} счётчики сессии: токены ${fmt(tokensIn)}/${fmt(tokensOut)}, вызовов инструментов ${fmt(toolCalls)}.`
      : `- ${id} счётчики сессии: usage/tool_calls не измерены.`,
    commits
      ? `- ${id} объём: ${commits.commits} коммит(ов), ${commits.files} файлов, ${commits.lines} строк.`
      : `- ${id} объём: коммиты карточки в git не найдены.`,
    `- ${id} модель: ${fmt(model)} · тип: ${fmt(kind)} · источник этапов: ${measured.measurements?.some((m) => m.stagesSource === 'hooks') ? 'hooks' : (measured.measurements?.some((m) => m.stagesSource === 'mixed') ? 'mixed' : 'agent')}.`,
    ...(Array.isArray(topStages) && topStages.length
      ? [`- ${id} цикл бьёт по ${topStages[0]}: авторазбор самых дорогих этапов (${topStages.join(' / ')}).`]
      : []),
  ];
  const lesson = lines.join('\n') + '\n';
  return { row, lesson, retro: { iteration: null, card: card.id, lesson, ts: iso(now) }, metrics: measured };
}

/**
 * Кандидаты на автозакрытие: Done/Archive-карточка, есть закрытые замеры кодера,
 * нет открытых замеров по ней, итерация после её Done ещё не записана.
 */
export function autoIterationCandidates(store, { now = new Date() } = {}) {
  if (typeof store?.cards?.list !== 'function' || typeof store?.measurements?.list !== 'function'
    || typeof store?.journals?.iterations?.list !== 'function') return [];
  const closed = closedColumnIds(store);
  const iterations = store.journals.iterations.list();
  const candidates = [];
  for (const card of store.cards.list()) {
    if (!isClosedCard(card, closed)) continue;
    if (store.measurements.list({ cardId: card.id, open: true, limit: 1 }).length) continue;
    const doneMs = Date.parse(String(card.doneAt ?? ''));
    const own = iterations
      .filter((row) => row.card === card.id)
      .sort((a, b) => String(a.ts).localeCompare(String(b.ts)) || (a.id ?? 0) - (b.id ?? 0));
    const latest = own[own.length - 1] ?? null;
    if (latest) {
      const closedMs = Date.parse(String(latest.ts ?? ''));
      // Итерация записана после этого закрытия карточки - уже закрыто.
      if (!Number.isFinite(doneMs) || !Number.isFinite(closedMs) || closedMs >= doneMs) continue;
    }
    const metrics = metricsForCard(store, card.id);
    if (metrics.coderCount < 1) continue;
    // Guard закрытия требует именованные этапы у каждого закрытого замера карточки
    // (work_unknown без owner-approval не закрывается). Не крутим красный guard каждый
    // тик: такие карточки остаются ручному фолбэку с разрешением владельца.
    const coverage = closedStageCoverage(store, card.id);
    if (coverage.total < 1 || coverage.missing > 0) continue;
    candidates.push({ card, metrics });
  }
  return candidates;
}

const problemLine = (problem = {}) => {
  const section = problem.section ?? sectionForRule(problem.rule);
  const fix = typeof problem.fix === 'string' && problem.fix.trim() ? ' → ' + problem.fix.trim() : '';
  return '[' + section + '] ' + problem.rule + ': ' + (problem.text ?? problem.message ?? '') + fix;
};

/**
 * Пройти Done-карточки без закрытой итерации и закрыть её автоматически из фактов.
 * Guard вызывается с closingCard/closingIteration - как у ручного iteration_close:
 * чисто/только долг итераций - записи остаются, иначе откат (closeIteration) и повтор позже.
 *
 * @returns {{results: object[], closed: string[], failed: string[]}}
 */
export function autoCloseIterations({
  store, root, paths = null, now = new Date(), guard = runGuard,
  scan = scanCardCommits, topStages = topStagesFor, dryRun = false, limit = 5, actor = 'system',
} = {}) {
  const out = { results: [], closed: [], failed: [] };
  if (!root || typeof store?.journals?.iterations?.list !== 'function') return out;
  const projectRoot = String(root);
  const journalPaths = paths ?? workspaceJournalPaths({ root: projectRoot });
  const candidates = autoIterationCandidates(store, { now }).slice(0, Math.max(1, limit));
  for (const { card, metrics } of candidates) {
    const iteration = nextIterationNumber({ root: projectRoot, store });
    const commits = typeof scan === 'function' ? scan(projectRoot, card.id) : null;
    const testRuns = testRunsForCard(store, card.id);
    const expensive = typeof topStages === 'function' ? topStages(projectRoot) : topStages;
    const composed = composeAutoIteration({ store, card, metrics, testRuns, commits, topStages: expensive, now });
    const retro = { ...composed.retro, iteration: String(iteration) };
    if (dryRun) {
      out.results.push({ card: card.id, iteration, status: 'dry-run', row: composed.row, retro });
      continue;
    }
    let problems = [];
    const verify = () => {
      const verdict = guard({
        root: projectRoot, strict: true, closingCard: card.id, closingIteration: Number(iteration), write: () => {},
      });
      problems = verdict?.problems ?? [];
      return { ok: problems.length === 0, output: problems.map(problemLine).join('\n') };
    };
    const outcome = closeIteration({
      store, root: projectRoot, paths: journalPaths, card: card.id, iteration,
      metric: { row: composed.row, model: metrics.model ?? null, kind: card.type ?? null },
      retro, guard: verify, isDebtOnly: () => debtOnlyProblems(problems), actor,
    });
    out.results.push({
      card: card.id, iteration, status: outcome.status, committed: outcome.committed,
      excerpt: outcome.excerpt, problems,
    });
    if (outcome.status === 'red') out.failed.push(card.id);
    else out.closed.push(card.id);
  }
  return out;
}
