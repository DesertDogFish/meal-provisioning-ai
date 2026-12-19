// 5A.8 · Глобальный поиск в шапке - CSS строкой: сборка esbuild и node:test не умеют импорт .css.
// Перенос из provisions/orchestrator-panel-app: app.css (.search, .input, .search-clear) и
// инлайн-стили GlobalSearch.tsx. Корень .orch-gsearch внутри .orch-panel-root: токены
// (--border, --surface, --r-card, --fs-small, ...) приходят от корня панели.
export default `@scope (.orch-gsearch) {
  /* Контрол: app.css .search + wrapStyle макета (место в левой колонке шапки). */
  :scope { position: relative; display: flex; align-items: center; flex: 0 1 200px; min-width: 0; }

  :scope > .i-search { position: absolute; left: 9px; --sz: 14px; color: var(--text-muted); pointer-events: none; }
  :scope .input { padding-left: 29px; padding-right: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  :scope .input:not(:placeholder-shown) { padding-right: 28px; }
  :scope .input::-webkit-search-cancel-button { display: none; }
  .search-clear { position: absolute; right: 2px; display: none; place-items: center; width: 26px; height: 26px; border: 0; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); cursor: pointer; }
  .search-clear:hover { background: var(--surface-2); color: var(--text); }
  :scope .input:not(:placeholder-shown) + .search-clear { display: grid; }

  /* Выпадающий список: инлайн-стили listStyle / hintStyle / markStyle / itemStyle / metaStyle. */
  .gs-list { position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 100; min-width: 280px; padding: 4px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-md); }
  .gs-hint { margin: 0; padding: 8px 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .gs-mark { padding: 0 1px; border-radius: 3px; background: var(--accent-soft); color: var(--accent-ink); }
  .gs-item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; padding: 6px 10px; border: 0; border-radius: var(--r-chip); background: transparent; color: var(--text); font: inherit; font-size: var(--fs-small); line-height: var(--lh-small); text-align: left; cursor: pointer; }
  .gs-item[aria-selected="true"] { background: var(--surface-2); }
  .gs-meta { color: var(--text-muted); font-size: var(--fs-micro); }
}
`
