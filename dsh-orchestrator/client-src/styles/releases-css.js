// 5A.4 · Релизы - стили страницы макета provisions/orchestrator-panel-app:
// 04-metrics.css (каркас .dash/.kpi/.table-scroll), RELEASES_CSS экрана Releases.tsx,
// RELEASE_DRAWER_CSS и общие компоненты app.css (.btn, .modal, .notice, .input).
// Все селекторы скоупятся корнем .orch-releases: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-releases) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-arrow-up: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 20V5M5 12l7-7 7 7'/%3E%3C/svg%3E");
    --ic-flag: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4m0 0h11l-2 4 2 4H5'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--bg);
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, p { margin: 0; }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-check { --icon: var(--ic-check); }
  .i-x { --icon: var(--ic-x); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }
  .i-plus { --icon: var(--ic-plus); }
  .i-arrow-up { --icon: var(--ic-arrow-up); }
  .i-flag { --icon: var(--ic-flag); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover:not([disabled]) { border-color: var(--border-strong); background: var(--surface-2); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover:not([disabled]) { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-ghost-danger { border-color: transparent; background: transparent; color: var(--danger-ink); }
  .btn-ghost-danger:hover:not([disabled]) { border-color: transparent; background: var(--danger-soft); color: var(--danger-ink); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- поля и подсказки ---------- */
  .input { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
  .input:focus-visible { outline: none; box-shadow: var(--focus-ring); }
  .field-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .field-hint.is-danger { color: var(--danger-ink); }
  .hint-lock { display: flex; align-items: center; gap: 6px; }
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .release-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .table-scroll { overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  /* ---------- S10 внутри страницы ---------- */
  .orch-states.releases-state { flex: none; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .releases-state .state-body { padding: 12px 0; }

  /* ---------- список релизов: RELEASES_CSS макета ---------- */
  .release-layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  .release-scroll { max-height: 520px; }
  .release-table { font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .release-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; white-space: nowrap; }
  .release-table tbody tr:last-child td { border-bottom: 0; }
  .release-table tbody tr { cursor: pointer; }
  .release-table tbody tr:hover td { background: var(--surface-2); }
  .release-table tbody tr.is-selected td { background: var(--accent-soft); }
  .release-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .release-row { display: flex; align-items: baseline; gap: 8px; max-width: 280px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .release-row:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
  .release-version { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
  .release-id { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
  .release-branch-cell { max-width: 210px; overflow: hidden; text-overflow: ellipsis; }
  .release-active { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: 1; font-weight: 600; white-space: nowrap; }
  .release-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .release-status.is-preparing { background: var(--surface-2); color: var(--text-muted); }
  .release-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
  .release-status.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }
  .release-status.is-pushing { background: var(--warning-soft); color: var(--warning-ink); }
  .release-status.is-done { background: var(--success-soft); color: var(--success-ink); }
  .release-status.is-cancelled { background: var(--surface-2); color: var(--text-dim); }

  /* ---------- карточка релиза ---------- */
  .release-panel { display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .release-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .release-panel-head h2 { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
  .release-panel-chips { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .release-panel-sub { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); overflow-wrap: anywhere; }
  .release-panel-sub a { color: var(--accent-ink); }
  .release-loading { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-loading .i { animation: release-spin 1.4s linear infinite; }
  @keyframes release-spin { to { transform: rotate(360deg); } }

  .release-branches { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
  .release-branches div { display: grid; gap: 1px; min-width: 0; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--bg); }
  .release-branches dt { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .release-branches dd { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .release-warnings { display: grid; gap: 6px; }
  .release-warning { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: var(--r-chip); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-warning .i { --sz: 14px; margin-top: 1px; }
  .release-warning.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .release-warning.is-warning { background: var(--warning-soft); color: var(--warning-ink); }
  .release-warning.is-info { background: var(--accent-soft); color: var(--accent-ink); }

  /* ---------- секции карточки ---------- */
  .release-section { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--border); }
  .release-section-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 24px; }
  .release-section-head h3 { margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .release-section-head .btn { margin-left: auto; }
  .release-flag { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .release-flag .i { --sz: 12px; }
  .release-flag.is-locked { background: var(--success-soft); color: var(--success-ink); }
  .release-flag.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }

  .release-cards-scroll { max-height: 260px; }
  .release-cards-table { font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-cards-table th { padding: 6px 8px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .release-cards-table td { padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
  .release-cards-table tbody tr:last-child td { border-bottom: 0; }
  .release-card-id { color: var(--accent-ink); white-space: nowrap; }
  .release-card-title { overflow-wrap: anywhere; }
  .release-column { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }

  /* ---------- набор карточек в скоуп ---------- */
  .release-picker { display: grid; gap: 6px; padding: 8px; border: 1px dashed var(--border-strong); border-radius: var(--r-chip); }
  .release-candidates { display: grid; gap: 2px; max-height: 220px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .release-candidate { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: var(--r-chip); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }
  .release-candidate:hover { background: var(--surface-2); }
  .release-candidate input { flex: none; }
  .release-candidate-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .release-picker-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }

  /* ---------- проверки ---------- */
  .release-checks { display: grid; gap: 4px; }
  .release-check { display: grid; grid-template-columns: auto minmax(80px, 1fr) minmax(0, 2fr) auto; align-items: center; gap: 8px; padding: 5px 8px; border-radius: var(--r-chip); background: var(--surface-2); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-check.is-ok { color: var(--success-ink); }
  .release-check.is-fail { background: var(--danger-soft); color: var(--danger-ink); }
  .release-check-name { font-weight: 600; overflow-wrap: anywhere; }
  .release-check-num { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); overflow-wrap: anywhere; }
  .release-check-meta { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .release-check.is-fail .release-check-num,
  .release-check.is-fail .release-check-meta { color: inherit; }

  /* ---------- блокировка и действия ---------- */
  .release-block-form { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .release-block-form .input { flex: 1 1 220px; }
  .release-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 12px; border-top: 1px solid var(--border); }

  /* ---------- уведомления ---------- */
  .notice { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: var(--r-card); background: var(--surface-2); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .notice .i { --sz: 16px; flex: none; }
  .notice > span { flex: 1; min-width: 0; }
  .notice--warning { background: var(--warning-soft); color: var(--warning-ink); }
  .notice--danger { background: var(--danger-soft); color: var(--danger-ink); }
  .notice--success { background: var(--success-soft); color: var(--success-ink); }
  .notice--info { background: var(--accent-soft); color: var(--accent-ink); }
  .notice .btn { flex: none; }

  /* ---------- подтверждение: app.css modal ---------- */
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .release-confirm { width: 520px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; min-height: 52px; padding: 10px 20px; border-bottom: 1px solid var(--border); }
  .modal-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .modal-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 20px; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; min-height: 60px; padding: 10px 20px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .release-confirm-body { display: grid; gap: 10px; }
  .release-confirm-text { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- адаптив ---------- */
  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .release-layout { grid-template-columns: minmax(0, 1fr); }
  }

  @media (max-width: 640px) {
    .kpi-grid, .release-kpi { grid-template-columns: minmax(0, 1fr); }
    .release-branches { grid-template-columns: minmax(0, 1fr); }
    .release-confirm { width: calc(100vw - 24px); }
    .modal-foot { align-items: flex-start; flex-direction: column; }
    .release-check { grid-template-columns: auto minmax(0, 1fr); }
    .release-check-num, .release-check-meta { grid-column: 2; }
  }
}
`
