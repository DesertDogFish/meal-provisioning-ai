// k5936: подписи времени на доске. Только форматирование полей, которые посчитал
// сервер (/board): своей арифметики остатка/перерасхода здесь нет - числа совпадают
// с бэкендом на одних и тех же данных.

const int = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.round(number) : 0
}

/** Компактная длительность колонки: «45 мин», «1 ч», «4 ч 20 м». */
export function durationLabel(minutes) {
  const total = Math.max(0, int(minutes))
  if (total < 60) return total + ' мин'
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest ? hours + ' ч ' + rest + ' м' : hours + ' ч'
}

/**
 * Чип времени карточки: { text, title, overrun } или null.
 * null - нечего показать: нет прогноза или колонка Done/Archive (sumKind null).
 * Неначатая - «~60 мин», в работе - «осталось ~25 мин», перерасход - акцентом.
 */
export function cardTimeView(card, column) {
  if (!card || card.forecastMin === null || card.forecastMin === undefined) return null
  const sumKind = column?.time?.sumKind ?? null
  if (!sumKind) return null
  const forecast = int(card.forecastMin)
  const elapsed = int(card.elapsedMin)
  const overrun = card.overrunMin === null || card.overrunMin === undefined ? 0 : int(card.overrunMin)
  const remaining = card.remainingMin === null || card.remainingMin === undefined ? 0 : Math.max(0, int(card.remainingMin))
  if (overrun > 0) {
    return {
      text: 'перерасход ' + overrun + ' мин',
      title: 'прогноз ' + forecast + ' мин · прошло ' + elapsed + ' мин · перерасход ' + overrun + ' мин',
      overrun: true,
    }
  }
  const title = 'прогноз ' + forecast + ' мин · прошло ' + elapsed + ' мин · осталось ' + remaining
  if (card.started === true) return { text: 'осталось ~' + remaining + ' мин', title, overrun: false }
  return { text: '~' + forecast + ' мин', title, overrun: false }
}

/**
 * Подпись суммы колонки: { text, title, overrun } или null (Done/Archive, нет оценок).
 * Текст неброский: «Σ ~4 ч 20 м»; tooltip - карточек, без оценки, перерасход если есть.
 */
export function columnTimeView(column) {
  const time = column?.time
  if (!time || !time.sumKind || time.sumMin === null || time.sumMin === undefined) return null
  const sum = Math.max(0, int(time.sumMin))
  const overrun = time.overrunMin === null || time.overrunMin === undefined ? 0 : int(time.overrunMin)
  const parts = ['карточек: ' + int(time.cards), 'без оценки: ' + int(time.noEstimate)]
  if (overrun > 0) parts.push('перерасход: ' + overrun + ' мин')
  return { text: 'Σ ~' + durationLabel(sum), title: parts.join(' · '), overrun: overrun > 0 }
}
