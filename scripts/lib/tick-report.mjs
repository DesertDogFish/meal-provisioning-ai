/**
 * k3879: тик-отчёт оркестратора — чистая сборка markdown-блока из данных источников.
 * Файловое чтение и запуск next-card.mjs живут в scripts/tick-report.mjs.
 */
import { ago, formatDateTime } from './dashboard-time.mjs';
import { shortTitle } from './dashboard-sections.mjs';

const MISSING = (reason) => 'нет данных: ' + reason;

function round1(n) {
  return Math.round(n * 10) / 10;
}

function sign(n) {
  return (n > 0 ? '+' : '') + n;
}

function cell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function names(items, empty = 'нет') {
  if (!Array.isArray(items)) return MISSING('список не передан');
  if (!items.length) return empty;
  return items.map((item) => (typeof item === 'string' ? item : [item.id, item.text ? '— ' + item.text : ''].filter(Boolean).join(' '))).join(', ');
}

function estimateText(card) {
  const noData = card.complexity == null && card.calibratedMin == null && card.baseMin == null;
  if (noData) return MISSING(card.estimateReason ?? 'оценка не указана');
  const parts = [];
  if (card.complexity != null) parts.push('C' + card.complexity);
  if (card.calibratedMin != null) {
    const group = card.k != null ? ' (k=' + card.k + ', n=' + (card.n ?? 0) + ')' : '';
    parts.push('прогноз ' + card.calibratedMin + ' мин' + group);
  } else {
    parts.push('прогноз ' + MISSING(card.calibrationReason ?? 'калибровка пуста'));
  }
  if (card.baseMin != null) parts.push('база ' + card.baseMin + ' мин');
  return parts.join(' · ');
}

function elapsedText(card, now) {
  if (!card.startedAt) return MISSING(card.startReason ?? 'нет старта в metrics-raw');
  const started = Date.parse(card.startedAt);
  if (!Number.isFinite(started)) return MISSING('время старта не разобрано');
  const minutes = Math.max(0, Math.round((new Date(now).getTime() - started) / 60000));
  return minutes + ' мин (с ' + formatDateTime(card.startedAt) + ')';
}

function sectionInProgress(progress, now) {
  const lines = ['### 1. Задачи в работе'];
  if (!progress || progress.error) {
    lines.push('- ' + MISSING(progress?.error ?? 'нет данных о карточках в работе'));
    return lines.join('\n');
  }
  const cards = progress.cards ?? [];
  if (!cards.length) {
    lines.push('- в работе 0 карточек');
    return lines.join('\n');
  }
  lines.push('', '| карточка | заголовок | агент | модель | этап | оценка | идёт |', '|---|---|---|---|---|---|---|');
  for (const c of cards) {
    lines.push('| ' + [
      c.id,
      cell(shortTitle(c.title ?? '', 60)),
      c.agent || MISSING(c.agentReason ?? 'замер не открыт'),
      c.model || MISSING('модель не записана'),
      c.stage || 'этап не заявлен',
      estimateText(c),
      elapsedText(c, now),
    ].map(cell).join(' | ') + ' |');
  }
  return lines.join('\n');
}

function factVsEstimate(iter) {
  if (iter.estimateMin == null || iter.factMin == null) {
    return MISSING(iter.factReason ?? 'нет finish-замера с оценкой');
  }
  const delta = iter.deltaMin ?? round1(iter.factMin - iter.estimateMin);
  const pct = iter.errorPct ?? (iter.estimateMin ? round1((delta / iter.estimateMin) * 100) : null);
  return iter.factMin + ' мин против ' + iter.estimateMin + ' мин (Δ ' + sign(delta) + ' мин' +
    (pct != null ? ', ' + sign(pct) + '%' : '') + ')';
}

function sectionLastIteration(iter, now) {
  const lines = ['### 2. Последняя итерация'];
  if (!iter || iter.error) {
    lines.push('- ' + MISSING(iter?.error ?? 'нет записи в tasks/retro-log.md'));
    return lines.join('\n');
  }
  const when = iter.closedAt
    ? formatDateTime(iter.closedAt) + ' (' + ago(now, iter.closedAt) + ')'
    : MISSING(iter.closedReason ?? 'нет строки «Снято»');
  lines.push('- итерация ' + (iter.number ?? '?') + ' · ' + (iter.card ?? 'карточка не указана') + ' · ' + when);
  lines.push('- результат: ' + (iter.result ?? MISSING(iter.resultReason ?? 'результат не определён')));
  lines.push('- факт против оценки: ' + factVsEstimate(iter));
  return lines.join('\n');
}

function sectionRetro(iter) {
  const lines = ['### 3. Ретро'];
  if (!iter || iter.error) {
    lines.push('- урок: ' + MISSING(iter?.error ?? 'ретро-журнал пуст'));
  } else if (!iter.lesson) {
    lines.push('- урок: ' + MISSING(iter.lessonReason ?? 'в последней записи ретро нет строки «Урок:»'));
  } else {
    lines.push('- урок: ' + iter.lesson);
  }
  return lines.join('\n');
}

function sectionPractices(practices) {
  const lines = ['### 4. Практики'];
  if (!practices || practices.error) {
    lines.push('- ' + MISSING(practices?.error ?? 'docs/practices.md не прочитан'));
    return lines.join('\n');
  }
  lines.push('- активных: ' + practices.activeCount + ' · кандидатов: ' + practices.candidateCount);
  if (practices.promoted == null) {
    lines.push('- поднято за последнюю итерацию: ' + MISSING(practices.promotedReason ?? 'нет данных об итерации'));
  } else if (!practices.promoted.length) {
    lines.push('- поднято за последнюю итерацию: нет записей' + (practices.card ? ' (в docs/practices.md нет активных с ' + practices.card + ')' : ''));
  } else {
    lines.push('- поднято за последнюю итерацию: ' + practices.promoted.map((p) => cell(shortTitle(p, 140))).join('; '));
  }
  return lines.join('\n');
}

function sectionCalibration(cal) {
  const lines = ['### 5. Коэффициент сложности (k)'];
  if (!cal || cal.error) {
    lines.push('- ' + MISSING(cal?.error ?? 'калибровка не рассчитана'));
    return lines.join('\n');
  }
  if (cal.global == null) {
    lines.push('- ' + MISSING(cal.reason ?? 'в metrics-raw.jsonl нет пар оценка→факт с C'));
    return lines.join('\n');
  }
  lines.push('- глобальный k: ' + cal.global + ' (окно ' + cal.n + ' пар' + (cal.window ? ' из ' + cal.window : '') + ')');
  if (cal.previousGlobal == null) {
    lines.push('- с предыдущей итерации: ' + MISSING(cal.previousReason ?? 'до итерации не было пар с C'));
  } else {
    const delta = round1(cal.global - cal.previousGlobal);
    lines.push('- с предыдущей итерации: было ' + cal.previousGlobal + ' → стало ' + cal.global + ' (Δ ' + sign(delta) + ')');
  }
  const levels = [1, 2, 3, 4, 5].map((level) => {
    const value = cal.levels?.[level]?.coefficient;
    return 'C' + level + ' ' + (value ?? '—');
  });
  lines.push('- по сложности: ' + levels.join(' · '));
  return lines.join('\n');
}

function sectionRemovedWorktrees(removed) {
  const lines = ['### 6. Worktree, удалённые за последнюю итерацию'];
  if (!removed || removed.error) {
    lines.push('- ' + MISSING(removed?.error ?? 'журнал сносов не прочитан'));
    return lines.join('\n');
  }
  const items = removed.items ?? [];
  if (!items.length) {
    lines.push('- снятых worktree за итерацию нет' + (removed.journal ? ' (журнал: ' + removed.journal + ')' : ''));
    return lines.join('\n');
  }
  for (const item of items) {
    lines.push('- ' + (item.worktree || item.path || '?') + ' (ветка ' + (item.branch || '—') + ', снят ' +
      (item.at ? formatDateTime(item.at) : '—') + ')');
  }
  return lines.join('\n');
}

function idsOf(items) {
  if (!Array.isArray(items)) return null;
  return items.map((item) => (typeof item === 'string' ? item : item.id));
}

function sectionHypotheses(h) {
  const lines = ['### 7. Гипотезы'];
  if (!h || h.error) {
    lines.push('- ' + MISSING(h?.error ?? 'реестр гипотез не прочитан'));
    return lines.join('\n');
  }
  if (h.openCount != null || h.confirmedCount != null) {
    lines.push('- в реестре: открыто ' + (h.openCount ?? '?') + ' · подтверждено ' + (h.confirmedCount ?? '?'));
  }
  const freshLabel = h.dateLabel ? ' (дата итерации ' + h.dateLabel + ')' : '';
  lines.push('- новые' + freshLabel + ': ' + names(idsOf(h.new), 'нет новых за итерацию'));
  lines.push('- подтверждены: ' + names(idsOf(h.confirmed), 'нет подтверждённых за итерацию'));
  const routes = h.routes ?? {};
  lines.push('- ушли в правила: ' + names(routes.rules, 'нет') + ' · в практики: ' + names(routes.practices, 'нет') +
    ' · в инжект: ' + names(routes.inject, 'нет'));
  return lines.join('\n');
}

function sectionNextCard(next) {
  const lines = ['### 8. Следующая задача в работу'];
  if (!next || next.error) {
    lines.push('- ' + MISSING(next?.error ?? 'next-card.mjs не дал ответа'));
    return lines.join('\n');
  }
  lines.push('- ' + next.id + ' · ' + (next.title ? cell(next.title) + ' · ' : '') + 'почему: ' + (next.reason ?? '—'));
  return lines.join('\n');
}

function sectionPool(pool) {
  const lines = ['### 9. Пул'];
  if (!pool || pool.error) {
    lines.push('- ' + MISSING(pool?.error ?? 'пул не прочитан'));
    return lines.join('\n');
  }
  const models = pool.models ?? [];
  if (!models.length) {
    lines.push('- ' + MISSING(pool.reason ?? 'в scripts/process-config.json → pool.models нет моделей'));
    return lines.join('\n');
  }
  lines.push('- слотов занято: ' + (pool.occupiedSlots ?? '?') + ' из ' + (pool.totalSlots ?? '?'));
  for (const m of models) {
    lines.push('- ' + m.model + ' ×' + m.count + ': занято ' + (m.occupied ?? '?') + ', свободно ' + (m.free ?? '?') +
      (m.supportsImages ? ' · картинки' : ''));
  }
  if (Array.isArray(pool.extra) && pool.extra.length) lines.push('- вне пула: ' + pool.extra.join(', '));
  return lines.join('\n');
}

export function renderTickReport(data = {}) {
  const now = data.now ? new Date(data.now) : new Date();
  const blocks = [
    '## Тик-отчёт оркестратора · ' + formatDateTime(now) + ' (МСК)',
    sectionInProgress(data.inProgress, now),
    sectionLastIteration(data.lastIteration, now),
    sectionRetro(data.lastIteration),
    sectionPractices(data.practices),
    sectionCalibration(data.calibration),
    sectionRemovedWorktrees(data.removedWorktrees),
    sectionHypotheses(data.hypotheses),
    sectionNextCard(data.nextCard),
    sectionPool(data.pool),
  ];
  return blocks.join('\n\n');
}
