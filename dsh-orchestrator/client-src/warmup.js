/**
 * Прогрев лент при открытии панели.
 *
 * Панель показывает один экран за раз, но переключение вкладок не должно
 * начинаться со скелетона: пока пользователь смотрит на первую вкладку, ленты
 * остальных экранов один раз тихо загружаются в общий кеш (feed-cache.js).
 * Дальше любой экран открывается с данными и обновляет их в фоне.
 *
 * Прогрев не дублирует открытый экран (skip), уважает фон: запускается только
 * когда панель реально видна и окно в фокусе (runWhenActive в shell.jsx).
 * Ошибки прогрева не ломают панель - экран повторит загрузку сам.
 */
import { sharedBoardSource } from './board-source.js'
import { writeFeedCache } from './feed-cache.js'
import { dedupeById, loadAgents, loadPoolFeed } from './screens/agents.jsx'
import { loadJournalEvents } from './screens/journal.jsx'
import { loadMetricsFeed, PERIOD_DAYS } from './screens/metrics.jsx'

/**
 * Ресурс, который уже грузит открытый экран: прогрев его пропускает.
 * null - экран без лент (настройки, Соул), греть можно всё.
 */
export function resourceOfPath(path = '') {
  if (path === '/board' || path.startsWith('/board/') || path.startsWith('/card/')) return 'board'
  if (path === '/agents' || path.startsWith('/agents/')) return 'agents'
  if (path === '/journal' || path.startsWith('/journal/')) return 'journal'
  if (path === '/metrics' || path.startsWith('/metrics/')) return 'metrics'
  return null
}

/**
 * Один прогрев всех лент на общем транспорте.
 * @param {object} transport - клиент панели.
 * @param {{skip?: string|null}} options - ресурс активного экрана ('board'|'agents'|'journal'|'metrics').
 */
export async function warmFeeds(transport, { skip = null } = {}) {
  const jobs = []

  if (skip !== 'board') jobs.push(sharedBoardSource(transport).ensureFresh())

  if (skip !== 'agents') {
    jobs.push(loadAgents(transport).then((page) => {
      writeFeedCache(transport, 'agents', { agents: dedupeById(page.agents), cursor: page.cursor })
    }))
  }

  if (skip !== 'pool') {
    jobs.push(loadPoolFeed(transport).then((page) => {
      writeFeedCache(transport, 'pool', { models: page.models, at: page.at })
    }))
  }

  if (skip !== 'journal') {
    jobs.push(loadJournalEvents(transport).then((feed) => writeFeedCache(transport, 'journal', feed)))
  }

  if (skip !== 'metrics') {
    jobs.push(loadMetricsFeed(transport, PERIOD_DAYS[0]).then(({ days, data }) => {
      writeFeedCache(transport, 'metrics', { days, data })
    }))
  }

  await Promise.allSettled(jobs)
}
