// Отчёт тика - стили модалки 12-tick-report макета provisions/orchestrator-panel-app
// (12-tick-report.css + app.css .modal/.btn) и масок .i-*; скоуп - .orch-tick-report.
export default `
@scope (.orch-tick-report) {
  .i-shield { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z'/%3E%3C/svg%3E"); }
  .i-layers { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E"); }
  .i-check { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E"); }
  .i-arrow-right { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E"); }
  .i-flag { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4M5 4h11l-2 4 2 4H5'/%3E%3C/svg%3E"); }
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }
  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .tr-modal { width: 660px; }
  .tr-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .tr-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .tr-fact { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tr-kicker { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .tr-fact strong { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
  .tr-fact:last-child strong { font-size: var(--fs-body); line-height: var(--lh-h2); }
  .tr-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .tr-chip { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tr-chip .i { --sz: 13px; }
  .tr-chip.is-ok { border-color: transparent; background: var(--success-soft); color: var(--success-ink); }
  .tr-section { margin-top: 18px; }
  .tr-section-title { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .tr-events { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; border-top: 1px solid var(--border); }
  .tr-event { display: flex; gap: 10px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--border); }
  .tr-event-icon { display: grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: var(--r-icon); background: var(--accent-soft); color: var(--accent-ink); }
  .tr-event-icon .i { --sz: 13px; }
  .tr-event-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tr-event-main { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-event-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .tr-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; }
  .tr-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
  .tr-check { display: flex; align-items: center; gap: 6px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-check .i { --sz: 14px; color: var(--success); }
  .tr-check.is-bad .i { color: var(--danger); }
  .tr-next { margin-top: 8px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-foot-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .orch-states.tr-state { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }
  .tr-state .state-body { padding: 16px 0; }
}
`
