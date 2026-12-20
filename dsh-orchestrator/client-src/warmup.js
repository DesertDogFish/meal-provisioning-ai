/**
 * Ленивый прогрев лент панели.
 *
 * Панель показывает один экран за раз, поэтому на входе греется только быстрая
 * живая лента агентов, а остальные ресурсы - по намерению: наведение или фокус
 * на вкладке шапки (shell.jsx). Экран при открытии грузит свои данные сам, так что
 * прогрев лишь убирает скелетон при переключении и ничего не грузит заранее.
 *
 * Прогрев не дублирует открытый экран (shell пропускает ресурс текущего маршрута),
 * ошибки не ломают панель - экран повторит загрузку сам.
 */
import { sharedBoardSource } from './board-source.js'
import { writeFeedCache } from './feed-cache.js'
import { dedupeById, loadAgents } from './screens/agents.jsx'
import { JOURNAL_FEED, journalQueryKey, journalServerQuery, loadJournalPage } from './screens/journal-feed.js'
import { loadMetricsFeed, PERIOD_DAYS } from './screens/metrics.jsx'
import { readUiPrefs } from './ui-prefs.js'

/**
 * Ресурс, который уже грузит открытый экран: прогрев его пропускает.
 * null - экран без лент (настройки, Соул), греть можно всё.
 */
export function resourceOfPath(path = '') {
  if (path === '/board' || path.startsWith('/board/') || path.startsWith('/card/')) return 'board'
  if (path === '/agents' || path.startsWith('/agents/')) return 'agents'
  if (path === '/journal' || path.startsWith('/journal/')) return 'journal'
  if (path === '/metrics' || path.startsWith('/metrics/')) return 'metrics'
  if (path === '/sidebar' || path.startsWith('/sidebar/')) return 'board'
  return null
}

/** Загрузчик одного ресурса: кладёт снимок в общий кеш лент (feed-cache.js). */
const WARMERS = Object.freeze({
  board: (transport) => sharedBoardSource(transport).ensureFresh(),
  agents: (transport) => loadAgents(transport).then((page) => {
    writeFeedCache(transport, 'agents', { agents: dedupeById(page.agents), cursor: page.cursor })
  }),
  // Журнал греется одной последней страницей: весь журнал по сети не читается.
  // Фильтры - те же, что восстановит экран (panel.ui), чтобы снимок совпал с его запросом.
  journal: (transport) => {
    const query = journalServerQuery(readUiPrefs().journalFilters)
    return loadJournalPage(transport, { latest: true, ...query }).then((page) => {
      writeFeedCache(transport, JOURNAL_FEED, { ...page, queryKey: journalQueryKey(query) })
    })
  },
  metrics: (transport) => loadMetricsFeed(transport, PERIOD_DAYS[0]).then(({ days, data }) => {
    writeFeedCache(transport, 'metrics', { days, data })
  }),
})

/** Имена ресурсов, которые умеет греть warmResource. */
export const WARM_RESOURCES = Object.freeze(Object.keys(WARMERS))

/**
 * Прогреть один ресурс. Неизвестный ресурс - no-op, ошибка не выходит наружу.
 * @param {object} transport - клиент панели.
 * @param {string} resource - 'board'|'agents'|'journal'|'metrics'.
 */
export async function warmResource(transport, resource) {
  const warm = WARMERS[resource]
  if (!warm) return
  try {
    await warm(transport)
  } catch {
    // Прогрев - необязательная оптимизация: экран покажет ошибку сам.
  }
}
