/**
 * process-14.12 (P1-2): инжект не должен тащить мёртвые гипотезы.
 * Источники правды: строка «Гипотезы в инжекте» в scripts/inject-template.md
 * и живой реестр (tasks/improvement-cycle.md). Архивные подтверждённые H
 * трогать нельзя — guard требует, чтобы их правила доходили до брифа.
 */
const CLOSED = /снята|заморожена|отброшена|недостаточно данных/i;

export function injectDeclaredIds(injectText) {
  const line = String(injectText ?? '').split(/\r?\n/).find((l) => /Гипотезы в инжекте:/.test(l)) ?? '';
  return [...new Set([...line.matchAll(/H\d+/g)].map((m) => m[0]))];
}

/**
 * Мёртвые = живые H со статусом снятия и без единого наблюдения.
 * Архивные (нет строки в живом реестре) сюда не попадают: это правила, а не мусор.
 */
export function injectDeadIds({ injectText, rows = [], observedIds = new Set(), currentIteration = 0 }) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return injectDeclaredIds(injectText).filter((id) => {
    const row = byId.get(id);
    if (!row || observedIds.has(id)) return false;
    const status = String(row.status ?? '');
    if (CLOSED.test(status)) return true;
    // Открытая H без единого наблюдения и с прошедшим дедлайном — тоже мёртвая.
    const open = /^(проверяется|в проверке)/i.test(status);
    const deadline = String([row.deadlineCell, row.status, row.evidence].filter(Boolean).join(' '))
      .match(/дедлайн[^|\d]*(\d+)/i);
    return open && Boolean(deadline) && currentIteration > 0 && Number(deadline[1]) < currentIteration;
  });
}

export function cleanInjectLine(injectText, deadIds = []) {
  const dead = new Set(deadIds);
  return String(injectText ?? '')
    .split(/\r?\n/)
    .map((l) => /Гипотезы в инжекте:/.test(l)
      ? l.replace(/((?:H\d+[,\s]*)+)/, (list) => [...list.matchAll(/H\d+/g)].map((m) => m[0]).filter((id) => !dead.has(id)).join(', '))
      : l)
    .join('\n');
}
