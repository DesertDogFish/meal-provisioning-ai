/** process-14.12 (P2): Done — история, а не очередь; больше лимита просим удалить старейшие. */
export function oldestDoneOverLimit(cards = [], limit = 15, doneColumnId = 'c4') {
  const done = (cards ?? []).filter((c) => c.columnId === doneColumnId);
  if (done.length <= limit) return { count: done.length, over: [] };
  const over = [...done]
    .sort((a, b) => String(a.completedAt ?? a.createdAt ?? '').localeCompare(String(b.completedAt ?? b.createdAt ?? '')))
    .slice(0, done.length - limit);
  return { count: done.length, over };
}
