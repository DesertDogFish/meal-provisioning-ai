// 5A.2 · Агенты - стили страницы макета provisions/orchestrator-panel-app:
// 04-metrics.css (каркас .dash/.table-scroll), AGENTS_CSS экрана Agents.tsx и
// общие компоненты app.css (.btn, .seg, .modal, .field-label, .feed-hint).
// Все селекторы скоупятся корнем .orch-agents: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx;
// .surface-panel, .mono и .input уже определены там же.
export default `
@scope (.orch-agents) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select, textarea { font: inherit; color: inherit; }
  img, svg { display: block; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i-refresh { --icon: var(--ic-refresh); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 16px 20px 20px;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  .dash-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .dash-head h1 {
    font-size: var(--fs-h1);
    line-height: var(--lh-h1);
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .dash-sub {
    margin-top: 2px;
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
  .table-scroll {
    max-height: 258px;
    overflow-x: hidden;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--r-icon);
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  /* 05-journal.css */
  .feed-hint {
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  /* ---------- кнопки: app.css (.btn) ---------- */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--r-card);
    font-family: var(--font-sans);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out),
      transform var(--dur-fast) var(--ease-out);
  }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-danger { background: var(--danger-fill); border-color: var(--danger-fill); color: var(--danger-contrast); }
  .btn-danger:hover { background: var(--danger-fill-hover); border-color: var(--danger-fill-hover); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled], .is-disabled { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- сегменты: app.css (.seg) ---------- */
  .seg {
    display: inline-flex;
    align-items: center;
    height: 32px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--surface-2);
  }
  .seg button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid transparent;
    border-radius: var(--r-icon);
    color: var(--text-dim);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    font-weight: 500;
    white-space: nowrap;
    transition:
      background var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- подпись поля: app.css ---------- */
  .field-label {
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 500;
    color: var(--text-dim);
  }

  /* ---------- модалка: app.css ---------- */
  .modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: var(--overlay);
  }
  .modal {
    position: fixed;
    top: 50%;
    left: 50%;
    z-index: 50;
    display: flex;
    flex-direction: column;
    width: 960px;
    height: 720px;
    max-width: calc(100vw - 32px);
    max-height: 100vh;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    box-shadow: var(--shadow-modal);
    transform: translate(-50%, -50%);
  }
  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex: none;
    height: 56px;
    padding: 0 16px 0 24px;
    border-bottom: 1px solid var(--border);
  }
  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .modal-body { display: flex; flex: 1; min-height: 0; }
  .modal-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex: none;
    height: 64px;
    padding: 0 24px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }

  /* ---------- состояния S10 внутри каркаса ---------- */
  .orch-states.agents-state { flex: none; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .agents-state .state-body { padding: 12px 0; }
.pool-state { min-width: 0; }

  /* ---------- экран: AGENTS_CSS из Agents.tsx (1:1) ---------- */
  .agents-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }
  .agents-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .agents-scroll { max-height: 420px; }
  .agents-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .agents-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .agents-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  .agents-table tbody tr:last-child td { border-bottom: 0; }
  .agents-name { font-variant-numeric: tabular-nums; }
  .agents-arm { margin-left: 6px; padding: 1px 5px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .agents-model { color: var(--text-muted); }
  .agents-owner { color: var(--text-muted); }
  .agents-remote { margin-left: 6px; padding: 1px 5px; border-radius: var(--r-chip); background: var(--warning-soft); color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .agents-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .agent-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .agent-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
  .agent-status.is-idle { background: var(--surface-2); color: var(--text-muted); }
  .agent-status.is-stale { background: var(--warning-soft); color: var(--warning-ink); }
  .agent-status.is-dead { background: var(--danger-soft); color: var(--danger-ink); }
  .agent-status.is-retired { background: var(--surface-2); color: var(--text-dim); }
  .agent-stall { display: inline-flex; align-items: center; margin-left: 6px; padding: 1px 6px; border-radius: var(--r-chip); background: var(--warning-soft); color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .agents-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }
  .agents-actions { display: flex; align-items: center; gap: 6px; }
  .agents-actions .btn { white-space: nowrap; }
  .agents-pending { margin-left: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .agents-action-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 10px; padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--r-card); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .agents-modal { width: 440px; max-width: calc(100vw - 32px); }
  .agents-retire-reason { min-height: 76px; resize: vertical; }
  .agents-retire-error { margin: 6px 0 0; color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .agents-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }

  /* ---------- k5935: подвкладки Агенты/Пул и таблица пула ---------- */
  .agents-tabs { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .agents-tab { display: inline-flex; align-items: center; height: 28px; padding: 0 12px; border-radius: var(--r-card); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; }
  .agents-tab:hover { color: var(--text); }
  .agents-tab.is-active { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
  .pool-toolbar { margin: 0 0 10px; }
  .pool-scroll { max-height: 420px; }
  .pool-table td { vertical-align: top; white-space: normal; }
  .pool-model { white-space: nowrap; }
  .pool-slots { color: var(--text-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .pool-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .pool-status.is-active { background: var(--accent-soft); color: var(--accent-ink); }
  .pool-status.is-cooldown { background: var(--warning-soft); color: var(--warning-ink); }
  .pool-scope { margin-left: 6px; padding: 1px 5px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .pool-window { min-width: 150px; }
  .pool-until { display: block; margin-top: 2px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .pool-reason { font-variant-numeric: tabular-nums; }
  .pool-probe { color: var(--text-muted); white-space: nowrap; }
}
`
