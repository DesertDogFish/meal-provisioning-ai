// S11 · форма новой карточки: стили страницы макета
// provisions/orchestrator-panel-app (screens/raw/11-new-card.css) и общие компоненты
// app.css (.modal, .field, .input/.select, .btn, .type-chip, .prio-chip, .crit-dot,
// .seg, .md-editor). Селекторы скоупятся корнем .orch-nc: панель не красит чужой DSH UI.
// Токены (--surface, --accent, --r-card, ...) приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-nc) {
  :scope {
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-journal: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M8 6h12M8 12h12M8 18h12'/%3E%3Ccircle cx='4' cy='6' r='1'/%3E%3Ccircle cx='4' cy='12' r='1'/%3E%3Ccircle cx='4' cy='18' r='1'/%3E%3C/svg%3E");
    --ic-eye: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E");
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, p { margin: 0; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }

  /* ---------- иконки: маски app.css, которых нет в S1 ---------- */
  .i-plus { --icon: var(--ic-plus); } .i-journal { --icon: var(--ic-journal); } .i-eye { --icon: var(--ic-eye); }

  /* ---------- модалка: app.css .modal + 11-new-card.css ---------- */
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .nc-modal { width: 640px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }
  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; }
  .nc-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .nc-form { display: flex; flex-direction: column; gap: 10px; }
  .nc-grid { display: grid; gap: 12px; } .nc-grid--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .nc-grid--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .nc-grid--epic { grid-template-columns: 1.2fr 0.4fr 0.6fr; }
  .nc-editor .md-area { height: 124px; }
  .nc-foot-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .nc-state { flex: 1; min-height: 0; }

  /* ---------- поля: app.css ---------- */
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }
  .input, .select { width: 100%; min-width: 0; height: 32px; padding: 0 10px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card); color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .input::placeholder { color: var(--text-muted); opacity: 1; }
  .input:hover, .select:hover { border-color: var(--border-strong); }
  .input:focus, .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .input:disabled, .select:disabled { background: var(--bg); color: var(--text-dim); cursor: not-allowed; }
  .select-wrap { position: relative; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
  .select { appearance: none; -webkit-appearance: none; padding-right: 28px; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; text-decoration: none; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }
  .btn-icon { display: inline-grid; place-items: center; width: 28px; height: 28px; flex: none; border: 1px solid transparent; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); cursor: pointer; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn-icon .i { --sz: 16px; }
  .btn-icon:hover { background: var(--surface-2); color: var(--text); }

  /* ---------- тип, критичность, сложность: app.css ---------- */
  .type-picker, .prio-picker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 32px; }
  .type-option, .prio-option { position: relative; display: inline-flex; cursor: pointer; }
  .type-option input, .prio-option input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .type-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.01em; white-space: nowrap; }
  .type-option .type-chip { height: 28px; padding: 0 10px; border: 1px solid transparent; pointer-events: none; }
  .type-chip[data-type="feat"] { background: var(--type-feat-bg); color: var(--type-feat-ink); } .type-chip[data-type="bug"] { background: var(--type-bug-bg); color: var(--type-bug-ink); } .type-chip[data-type="process"] { background: var(--type-process-bg); color: var(--type-process-ink); } .type-chip[data-type="ci"] { background: var(--type-ci-bg); color: var(--type-ci-ink); } .type-chip[data-type="docs"] { background: var(--type-docs-bg); color: var(--type-docs-ink); } .type-chip[data-type="tech"] { background: var(--type-tech-bg); color: var(--type-tech-ink); }
  .type-option input:checked + .type-chip, .prio-option input:checked + .prio-chip { outline: 2px solid var(--accent); outline-offset: 1px; }
  .type-option input:focus-visible + .type-chip, .prio-option input:focus-visible + .prio-chip { outline: 2px solid var(--accent); outline-offset: 2px; }
  .prio-chip { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-icon); background: var(--surface); color: var(--text); font-size: var(--fs-micro); font-weight: 600; font-variant-numeric: tabular-nums; pointer-events: none; }
  .prio-option input:checked + .prio-chip { border-color: transparent; background: var(--accent-soft); color: var(--accent-ink); }
  .crit-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--crit-p3); }
  .crit-dot[data-priority="P0"] { background: var(--crit-p0); } .crit-dot[data-priority="P1"] { background: var(--crit-p1); } .crit-dot[data-priority="P2"] { background: var(--crit-p2); } .crit-dot[data-priority="P3"] { background: var(--crit-p3); }
  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- markdown-редактор: app.css ---------- */
  .md-editor { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .md-editor:focus-within { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .md-toolbar { display: flex; align-items: center; gap: 2px; height: 36px; padding: 0 6px; border-bottom: 1px solid var(--border); background: var(--bg); }
  .md-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: var(--r-icon); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-small); line-height: 1; font-weight: 600; }
  .md-btn .i { --sz: 14px; }
  .md-btn:hover, .md-btn[aria-pressed="true"] { background: var(--surface-2); color: var(--text); }
  .md-area { display: block; width: 100%; height: 200px; padding: 10px 12px; border: 0; outline: 0; resize: none; background: var(--surface); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: 20px; }
}
`
