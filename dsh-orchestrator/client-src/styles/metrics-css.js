// S4 · Метрики - стили страницы 04-metrics макета provisions/orchestrator-panel-app
// (перенесены из 04-metrics.css и app.css, ветка пустых данных).
// Все селекторы скоупятся корнем .orch-metrics: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-metrics) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  a { color: inherit; text-decoration: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select, textarea { font: inherit; color: inherit; }
  img, svg { display: block; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i-refresh { --icon: var(--ic-refresh); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }

  /* ---------- кнопки и сегменты: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-value .unit { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }

  .charts-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: stretch; }
  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }

  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .bottom-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .table-card { gap: 10px; }
  .table-scroll { max-height: 258px; overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .iter-table { font-size: var(--fs-small); line-height: var(--lh-small); }
.derived-metrics { min-width: 0; }
.derived-table { font-variant-numeric: tabular-nums; }
  .iter-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .iter-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); color: var(--text); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .iter-table tbody tr:last-child td { border-bottom: 0; }
  .iter-table .ta-r, .iter-table th.ta-r { text-align: right; }
  .iter-table .model { color: var(--text-muted); }
  .bottom-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }

  .exp-section { display: flex; flex-direction: column; gap: 10px; }
  .exp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .exp-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-count { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }

  /* ---------- живой отчёт: LIVE_METRICS_CSS макета ---------- */
  .live-metrics { display: flex; flex-direction: column; gap: 10px; }
  .live-kpi { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  @media (max-width: 900px) { .live-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .live-metrics .metric-head { flex-wrap: wrap; }
  .live-metrics .metric-head .btn { margin-left: auto; }
  .live-table-scroll { max-height: 320px; }
  .live-table tr.is-empty td { color: var(--text-muted); }
  .live-note { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .live-tables { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 900px) { .live-tables { grid-template-columns: minmax(0, 1fr); } }

  /* Состояния S10 внутри блока: снимаем собственную рамку и отступы страницы. */
  .orch-states.metrics-state { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .metrics-state .state-body { padding: 12px 0; }

  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .bottom-row { grid-template-columns: minmax(0, 1fr); }
    .bottom-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  }
}
`
