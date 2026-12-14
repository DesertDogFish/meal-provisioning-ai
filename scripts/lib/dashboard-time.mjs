/** process-14.12: «как давно» вместо голой даты — владелец видит протухший срез. */
export function ago(now = new Date(), then = null) {
  if (!then) return 'нет даты';
  const t = Date.parse(String(then));
  if (!Number.isFinite(t)) return 'невалидная дата';
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000));
  if (mins < 1) return 'только что';
  if (mins < 60) return mins + ' мин назад';
  const hours = Math.round(mins / 60);
  if (hours < 48) return hours + ' ч назад';
  return Math.round(hours / 24) + ' дн назад';
}

/** Сколько итераций прошло с последнего события: «виснет N итераций». */
export function iterationsAgo(current = 0, last = null) {
  if (!Number.isFinite(Number(last)) || Number(last) <= 0) return 'нет наблюдений';
  const n = Math.max(0, Number(current) - Number(last));
  return n === 0 ? 'эта итерация' : n + ' итер назад';
}
