// 5A.11 · Эксперименты - стили страниц S4 (/metrics/experiments) и S6
// (/settings/experiments) макета provisions/orchestrator-panel-app: 04-metrics.css
// (каркас .metric-card и блок .exp-*), EXPERIMENTS_CSS экрана Experiments.tsx,
// 06-settings.css (форма настроек) и общие компоненты app.css (.btn, .field,
// .input, .select, иконки).
// Все селекторы скоупятся корнем .orch-experiments: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-experiments) {
  :scope {
    --ic-chev-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");

    min-height: 0;
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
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
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-chev-down { --icon: var(--ic-chev-down); }
  .i-x { --icon: var(--ic-x); }
  .i-clock { --icon: var(--ic-clock); }
  .i-check { --icon: var(--ic-check); }
  .i-alert { --icon: var(--ic-alert); }
  .i-play { --icon: var(--ic-play); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-danger { background: var(--danger-fill); border-color: var(--danger-fill); color: var(--danger-contrast); }
  .btn-danger:hover { background: var(--danger-fill-hover); border-color: var(--danger-fill-hover); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled], .is-disabled { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- поля и селекты: app.css ---------- */
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }
  .input, .select, .textarea { width: 100%; min-width: 0; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card); color: var(--text); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .input, .select { height: 32px; padding: 0 10px; font-size: var(--fs-body); line-height: var(--lh-body); }
  .input::placeholder { color: var(--text-muted); opacity: 1; }
  .input:hover, .select:hover { border-color: var(--border-strong); }
  .input:focus, .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .select-wrap { position: relative; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
  .select { appearance: none; -webkit-appearance: none; padding-right: 28px; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }

  /* ---------- карточка метрик: 04-metrics.css ---------- */
  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }

  /* ---------- подсказка пустого списка: 05-journal.css ---------- */
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- ошибка калибровки: 04-metrics.css ---------- */
  .calib-error { display: none; align-items: flex-start; gap: 10px; margin-top: 4px; }
  .calib-error > .i { --sz: 16px; flex: none; margin-top: 1px; color: var(--danger); }
  .calib-error-copy { min-width: 0; }
  .calib-error strong { display: block; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .calib-error p { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .calib-error .btn { flex: none; margin-left: auto; }

  /* ---------- блок экспериментов: 04-metrics.css ---------- */
  .exp-section { display: flex; flex-direction: column; gap: 10px; }
  .exp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .exp-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-count { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: stretch; }
  .exp-card { gap: 8px; }
  .exp-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
  .exp-arms { display: flex; align-items: center; gap: 8px; }
  .exp-arm { display: inline-flex; align-items: baseline; gap: 4px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }
  .exp-arm strong { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-effect { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; margin-top: 2px; }
  .exp-effect-value { color: var(--success-ink); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-ci { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .exp-meta { margin-top: auto; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-budget { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-budget strong { color: var(--danger-ink); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-bar { height: 6px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
  .exp-bar i { display: block; height: 100%; border-radius: inherit; background: var(--danger); }
  .exp-decisions { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .exp-decision { display: inline-flex; align-items: center; gap: 5px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-decision .i { --sz: 13px; color: var(--success); }
  .exp-decision.is-reverted .i { color: var(--danger); }

  @media (max-width: 1200px) {
    .exp-grid { grid-template-columns: minmax(0, 1fr); }
  }

  /* ---------- новые элементы среза: EXPERIMENTS_CSS макета ---------- */
  .exp-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .exp-start { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: end; gap: 12px; margin-top: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .exp-card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
  .exp-stop { display: flex; align-items: end; gap: 8px; margin-top: 8px; }
  .exp-stop .field { flex: 1; }
  .exp-progress { display: grid; gap: 4px; margin-top: 8px; }
  .exp-progress-row { display: flex; justify-content: space-between; gap: 8px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .exp-progress .exp-bar { margin: 0; }
  .exp-history { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 0; }
  .exp-history li { display: grid; grid-template-columns: 64px 72px minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--border); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-history li:first-child { border-top: 0; }
  .exp-history time, .exp-history .exp-history-kind { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
  .exp-history .exp-history-kind { text-transform: uppercase; }
  .exp-history .exp-history-actor { color: var(--text-muted); font-size: var(--fs-micro); }
  .exp-settings { display: block; }
  .exp-settings-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .exp-settings-actions .modal-hint { margin-right: auto; }
  .exp-field-error { margin-top: 2px; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-save-error { margin-top: 8px; }
  .exp-history-card { gap: 10px; }
  .exp-history-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
  .exp-history-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .exp-history-kpi { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-history-kpi strong { color: var(--success-ink); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-history-kpi .exp-meta { margin: 0; }
  .exp-history-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 2px 0 8px; }
  .exp-history-toolbar .field-label { margin: 0; }
  .exp-history-toolbar .select-wrap { min-width: 180px; }
  .exp-history-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-history-table-wrap { overflow-x: auto; }
  .exp-history-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-history-table th { padding: 0 8px 6px 0; border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; text-align: left; white-space: nowrap; }
  .exp-history-table td { padding: 7px 8px 7px 0; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .exp-history-table tbody tr:last-child td { border-bottom: 0; }
  .exp-history-table .exp-rule { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
  .exp-history-table .exp-num { text-align: right; font-variant-numeric: tabular-nums; }
  .exp-history-table .exp-date { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .exp-history-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-history-chip.is-adopt { background: var(--success-soft); color: var(--success-ink); }
  .exp-history-chip.is-revert { background: var(--danger-soft); color: var(--danger-ink); }
  .exp-history-chip.is-extend { background: var(--accent-soft); color: var(--accent-ink); }
  @media (max-width: 900px) { .exp-start { grid-template-columns: 1fr; } }

  /* ---------- настройки: 06-settings.css ---------- */
  .set-head { margin-bottom: 16px; }
  .set-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .set-head p { margin-top: 4px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .unit-input { position: relative; }
  .unit-input .input { padding-right: 32px; font-variant-numeric: tabular-nums; }
  .unit-input > span { position: absolute; top: 50%; right: 9px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); pointer-events: none; transform: translateY(-50%); }
  .modal-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-weights, .exp-fields { display: grid; gap: 12px; }
  .exp-weights { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .exp-fields { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 14px; }
  .exp-block-title { margin-top: 16px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }

  /* ---------- состояния S10 внутри блоков без рамки страницы ---------- */
  .orch-states.exp-states { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }
}
`
