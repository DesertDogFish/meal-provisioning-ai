/**
 * Вуаль — слой из макета поверх страницы: янтарь 10% сверху по центру и бирюза
 * 8% справа снизу (в макете её вставлял `design-lab/app.js` в `documentElement`,
 * стиль — `design-lab/net.css`). Заменяет прежний фон `--grad-dusk` и «зерно
 * плёнки» на `body::before` (k1553).
 *
 * В макете слой висел над контентом, и это единственный вариант, при котором он
 * вообще виден: при отрицательном `z-index` его закрашивает фон `body`
 * (фон блока рисуется после слоёв с отрицательным z-index). Поэтому здесь
 * `z-index: 1` — над контентом, но под модалками и навигацией (у них 40+).
 * Клики не ловит, в печати скрыт, при `prefers-reduced-transparency` фон
 * отключается — см. `src/styles/surfaces.css`.
 */
export default function AppVeil() {
  return <div className="app-veil" aria-hidden="true" data-testid="app-veil" />;
}
