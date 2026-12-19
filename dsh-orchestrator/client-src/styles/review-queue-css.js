// 5A.3 · Очередь Review - стили страницы макета provisions/orchestrator-panel-app:
// 04-metrics.css (каркас .dash/.kpi), REVIEW_CSS экрана ReviewQueue.tsx и общие
// компоненты app.css (.btn, .seg, drawer, .field-hint).
// Все селекторы скоупятся корнем .orch-review: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx;
// .input, .search, .i-search и .i-x уже определены там же.
export default `
@scope (.orch-review) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  select { font: inherit; color: inherit; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i-refresh { --icon: var(--ic-refresh); }
  .i-check { --icon: var(--ic-check); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover:not([disabled]) { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active:not([disabled]) { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover:not([disabled]) { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover:not([disabled]) { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost-danger { border-color: transparent; background: transparent; color: var(--danger-ink); }
  .btn-ghost-danger:hover:not([disabled]) { border-color: transparent; background: var(--danger-soft); color: var(--danger-ink); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .btn-icon { display: inline-grid; place-items: center; width: 28px; height: 28px; flex: none; border: 1px solid transparent; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); cursor: pointer; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .btn-icon .i { --sz: 16px; }
  .btn-icon:hover { background: var(--surface-2); color: var(--text); }

  /* ---------- сегменты: app.css ---------- */
  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }

  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .table-scroll { overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  /* ---------- спектр сложности C1-C5 ---------- */
  .review-spectrum { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .review-spectrum-item { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); text-align: left; transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out); }
  .review-spectrum-item:hover { border-color: var(--border-strong); }
  .review-spectrum-item.is-active { border-color: var(--accent); background: var(--accent-soft); }
  .review-spectrum-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
  .review-spectrum-name { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .review-spectrum-item.is-active .review-spectrum-name { color: var(--accent-ink); }
  .review-spectrum-bar { display: block; height: 4px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
  .review-spectrum-bar i { display: block; height: 100%; width: var(--w, 0%); border-radius: inherit; background: var(--accent); transition: width var(--dur-card) var(--ease-out); }
  .review-spectrum-foot { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- панель инструментов: REVIEW_CSS макета ---------- */
  .review-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .review-toolbar .seg { flex-wrap: wrap; height: auto; min-height: 32px; }
  .review-search { flex: 1 1 220px; min-width: 220px; }
  .review-sort { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-sort select { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
  .review-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }

  /* ---------- раскладка: таблица и очередь ревьюера ---------- */
  .review-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .review-main { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .review-rail { min-width: 0; }
  .review-rail-list { display: flex; flex-direction: column; gap: 2px; max-height: 440px; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .review-rail-item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; border-radius: var(--r-icon); text-align: left; transition: background var(--dur-fast) var(--ease-out); }
  .review-rail-item:hover { background: var(--surface-2); }
  .review-rail-title { overflow: hidden; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); text-overflow: ellipsis; white-space: nowrap; }
  .review-rail-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; font-variant-numeric: tabular-nums; }

  /* ---------- таблица кандидатов ---------- */
  .review-scroll { max-height: 440px; }
  .review-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .review-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .review-table tbody tr:last-child td { border-bottom: 0; }
  .review-table tbody tr:hover { background: var(--surface-2); }
  .review-card-link { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .review-card-link:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
  .review-card-link:hover .review-card-title { text-decoration: underline; text-underline-offset: 2px; }
  .review-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
  .review-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .review-c { display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .review-p { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .review-klass { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .review-klass.is-approved { background: var(--success-soft); color: var(--success-ink); }
  .review-klass.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }
  .review-klass.is-pending { background: var(--accent-soft); color: var(--accent-ink); }
  .review-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }

  /* ---------- drawer карточки: app.css ---------- */
  .backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 50; display: flex; flex-direction: column; width: 720px; max-width: 100vw; overflow: hidden; background: var(--surface); border-radius: var(--r-drawer) 0 0 var(--r-drawer); box-shadow: var(--shadow-drawer); }
  .drawer-head { position: relative; flex: none; padding: 16px 20px 0 24px; }
  .drawer-close { position: absolute; top: 14px; right: 14px; }
  .drawer-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 28px; padding-right: 34px; }
  .drawer-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }
  .drawer-title { max-width: 64ch; margin-top: 10px; font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; text-wrap: balance; }
  .drawer-body { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 16px 24px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .review-drawer { width: 480px; }
  .drawer-loading { display: flex; align-items: center; gap: 8px; padding: 4px 0 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .drawer-loading .i { animation: review-spin 1.4s linear infinite; }
  @keyframes review-spin { to { transform: rotate(360deg); } }

  /* ---------- гейты, вердикт: REVIEW_CSS макета ---------- */
  .review-gates { display: grid; gap: 6px; margin: 0 0 14px; padding: 0; list-style: none; }
  .review-gate { display: flex; align-items: center; gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-gate.is-ok { color: var(--success-ink); }
  .review-gate.is-missing { color: var(--danger-ink); }
  .review-gate.is-unknown { color: var(--text-muted); }
  .review-gate-label { min-width: 96px; color: var(--text); font-weight: 500; }
  .review-drawer-row { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-verdict { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .review-verdict-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .review-verdict-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .review-verdict-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .review-notice { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-notice.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .review-notice .i { --sz: 14px; }
  .review-notice span { flex: 1 1 160px; min-width: 0; }
  .review-notice .btn { flex: none; }

  .field-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .field-hint.is-danger { color: var(--danger-ink); }
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }

  /* S10 внутри страницы: снимаем собственную рамку и отступы контейнера состояний. */
  .orch-states.review-state { flex: none; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .review-state .state-body { padding: 12px 0; }

  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .review-layout { grid-template-columns: minmax(0, 1fr); }
    .review-rail-list { max-height: 260px; }
  }

  @media (max-width: 640px) {
    .kpi-grid { grid-template-columns: minmax(0, 1fr); }
    .review-drawer { width: 100%; }
  }
}
`
