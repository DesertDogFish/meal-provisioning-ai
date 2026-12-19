// Мастер добавления модели - стили модалки 13-model-wizard макета
// provisions/orchestrator-panel-app (screens/raw/13-model-wizard.css и общие компоненты
// app.css: .modal, .field, .select, .btn, .tag, .notice) и масок .i-*;
// скоуп - .orch-mzw. Токены приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-mzw) {
  :scope {
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-copy: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='9' y='9' width='12' height='12' rx='2'/%3E%3Cpath d='M5 15V5a2 2 0 0 1 2-2h10'/%3E%3C/svg%3E");
    --ic-expand: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5'/%3E%3C/svg%3E");
    display: block;
    height: 100%;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, p, pre { margin: 0; }

  /* ---------- иконки: app.css; .i, .i-chev-down и .i-x уже есть в shell.jsx ---------- */
  .i-alert { --icon: var(--ic-alert); }
  .i-copy { --icon: var(--ic-copy); }
  .i-expand { --icon: var(--ic-expand); }
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }

  /* ---------- модалка: app.css .modal + 13-model-wizard.css ---------- */
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .mzw-modal { width: 720px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }
  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .modal-body { display: flex; flex: 1; min-height: 0; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; text-decoration: none; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- поля: app.css ---------- */
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }
  .field-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  /* .input - в shell.jsx; здесь только select и отключённые поля */
  .select { width: 100%; min-width: 0; height: 32px; padding: 0 10px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card); color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .select:hover { border-color: var(--border-strong); }
  .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .input:disabled, .select:disabled { background: var(--bg); color: var(--text-dim); cursor: not-allowed; }
  .select-wrap { position: relative; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
  .select { appearance: none; -webkit-appearance: none; padding-right: 28px; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }

  /* ---------- тег и уведомление: app.css ---------- */
  .tag { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: transparent; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .notice { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: var(--r-card); background: var(--surface-2); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .notice .i { --sz: 16px; margin-top: 0; }
  .notice--warning { background: var(--warning-soft); color: var(--warning-ink); }

  /* ---------- страница 13-model-wizard ---------- */
  .mzw-body { flex: 1; flex-direction: column; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .mzw-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 18px; }
  .mzw-step { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 40px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text-muted); font-family: inherit; font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; text-align: left; text-decoration: none; appearance: none; cursor: pointer; }
  .mzw-step:hover { border-color: var(--border-strong); color: var(--text); }
  .mzw-num { display: grid; place-items: center; width: 22px; height: 22px; flex: none; border: 1px solid var(--border); border-radius: 50%; font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 1; }
  [data-state="model"] .mzw-step[data-step="model"],
  [data-state="check"] .mzw-step[data-step="check"],
  [data-state="slots"] .mzw-step[data-step="slots"] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  [data-state="model"] .mzw-step[data-step="model"] .mzw-num,
  [data-state="check"] .mzw-step[data-step="check"] .mzw-num,
  [data-state="slots"] .mzw-step[data-step="slots"] .mzw-num { border-color: transparent; background: var(--accent); color: var(--accent-contrast); }
  [data-state="check"] .mzw-step[data-step="model"] .mzw-num,
  [data-state="slots"] .mzw-step[data-step="model"] .mzw-num,
  [data-state="slots"] .mzw-step[data-step="check"] .mzw-num { border-color: transparent; background: var(--success-soft); color: var(--success-ink); }
  .mzw-content { display: none; flex-direction: column; gap: 14px; }
  [data-state="model"] .mzw-content[data-step="model"],
  [data-state="check"] .mzw-content[data-step="check"],
  [data-state="slots"] .mzw-content[data-step="slots"] { display: flex; }
  .mzw-lead { max-width: 64ch; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .mzw-content > .field-hint { max-width: 64ch; }
  .mzw-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .mzw-check { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 28px; align-self: flex-start; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }
  .mzw-check input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .mzw-check input:disabled { cursor: not-allowed; }
  .mzw-check input:disabled + .mzw-check-box { opacity: 0.5; }
  .mzw-check-box { width: 16px; height: 16px; flex: none; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--surface); }
  .mzw-check input:checked + .mzw-check-box { border-color: var(--accent); background: var(--accent); }
  .mzw-check input:focus-visible + .mzw-check-box { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mzw-summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .mzw-summary-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .mzw-summary-label { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .mzw-summary-model { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); overflow-wrap: anywhere; }
  .mzw-banner { display: flex; align-items: flex-start; gap: 10px; padding: 12px; border: 1px solid var(--warning); border-left-width: 4px; border-radius: var(--r-card); background: var(--warning-soft); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .mzw-banner .i { --sz: 16px; flex: none; color: var(--warning); }
  .mzw-banner strong { display: block; margin-bottom: 2px; font-weight: 600; }
  .mzw-code-card { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .mzw-code-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .mzw-code { margin: 0; padding: 12px; overflow-x: auto; color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 1.6; white-space: pre; }
  .mzw-code-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .mzw-status { display: flex; align-items: center; justify-content: space-between; gap: 12px; max-width: 420px; padding: 8px 0; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .mzw-preview { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .mzw-preview-head, .mzw-preview-row, .mzw-preview-total { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .mzw-preview-head { border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .mzw-preview-row { border-bottom: 1px solid var(--border); }
  .mzw-preview-row .mono { overflow-wrap: anywhere; }
  .mzw-preview-row .count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .mzw-preview-total { background: var(--bg); color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
  .mzw-foot { display: none; }
  [data-state="model"] .mzw-foot[data-foot="model"],
  [data-state="check"] .mzw-foot[data-foot="check"],
  [data-state="slots"] .mzw-foot[data-foot="slots"] { display: flex; }
  .mzw-foot-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* S10 внутри модалки: тело не тянет высоту экрана */
  .orch-states.mzw-state { flex: 1; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }
  .mzw-state .state-body { padding: 16px 0; }
}
`
