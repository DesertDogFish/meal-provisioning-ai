// S6.8 «Роли и Соул» и «История версий»: CSS строкой (сборка esbuild и node:test
// не умеют импорт .css). Перенос из provisions/orchestrator-panel-app:
// screens/raw/06b-roles-soul.css, 06c-roles-history.css и примитивы app.css
// (кнопки, чипы, теги, markdown-редактор, модалка). Селекторы скоупятся корнем
// .orch-soul, токены (--surface, --accent, --r-card, ...) приходят от .orch-panel-root.
export const SOUL_CSS = `@scope (.orch-soul) {
  :scope {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  button, textarea, input { font: inherit; color: inherit; }
  button { border: 0; padding: 0; background: none; cursor: pointer; }
  h1, h2, h3, p { margin: 0; }
  a { color: inherit; }

  /* ---------- иконки и примитивы app.css ---------- */
  .i { --sz: 16px; display: inline-grid; place-items: center; width: var(--sz); height: var(--sz); flex: none; background: none; -webkit-mask: none; mask: none; }
  .i svg { width: var(--sz); height: var(--sz); }

  .link { color: var(--accent-ink); font-weight: 500; text-decoration: none; }
  .link:hover { text-decoration: underline; text-underline-offset: 2px; }
  .code { display: inline-block; padding: 1px 5px; border-radius: 4px; background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: 12px; line-height: 18px; }
  .tag { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: transparent; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .count-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }

  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; text-decoration: none; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover:not(:disabled) { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active:not(:disabled) { transform: scale(0.98); }
  .btn:disabled { opacity: .55; cursor: not-allowed; }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover:not(:disabled) { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover:not(:disabled) { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover:not(:disabled) { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-icon { display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: var(--r-icon); color: var(--text-muted); }
  .btn-icon:hover { background: var(--surface-2); color: var(--text); }
  .btn-icon .i { --sz: 16px; }

  /* ---------- каркас: модалка макета как экран панели ---------- */
  .soul-frame { display: flex; flex-direction: column; flex: 1; width: 100%; max-width: 960px; height: 100%; max-height: 720px; min-height: 0; margin: 0 auto; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-md); }
  .soul-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }
  .soul-head-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .soul-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .soul-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; min-height: 64px; padding: 8px 24px; border-top: 1px solid var(--border); background: var(--surface); }
  .soul-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

  /* S10 внутри каркаса: свой padding и фон не нужны (как .journal-scroll .orch-states) */
  .rs-body { display: flex; flex-direction: column; flex: 1; min-height: 0; }
  .rs-body .rs-state { display: flex; flex-direction: column; flex: 1; min-height: 0; height: auto; padding: 0; gap: 0; overflow: hidden; background: transparent; }

  /* ---------- Роли и Соул (06b-roles-soul.css) ---------- */
  .rs-back { height: 28px; padding: 0 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .rs-back:hover { color: var(--text); }

  .rs-cols { display: grid; grid-template-columns: 200px minmax(0, 1fr) 272px; flex: 1; min-height: 0; overflow: hidden; }

  .rs-roles { min-width: 0; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 12px; border-right: 1px solid var(--border); background: var(--bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .rs-roles-head { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; }
  .rs-kicker { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .rs-role-list { display: flex; flex-direction: column; gap: 4px; }
  .role-item { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; width: 100%; padding: 8px; border: 1px solid transparent; border-radius: var(--r-card); background: transparent; color: var(--text); text-align: left; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
  .role-item:hover { background: var(--surface-2); }
  .role-item.is-active { border-color: var(--accent-soft); background: var(--accent-soft); }
  .role-top { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .role-icon { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: var(--r-icon); background: var(--surface-2); color: var(--text-muted); transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .role-icon .i { --sz: 14px; }
  .role-item.is-active .role-icon { background: var(--surface); color: var(--accent-ink); }
  .role-name { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .role-badges { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .role-badge { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .role-badge.is-empty { border-color: transparent; background: var(--warning-soft); color: var(--warning-ink); }
  .role-count { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }

  .rs-main { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 16px; background: var(--surface); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .rs-main-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; flex: none; }
  .rs-role-title { margin-top: 2px; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .rs-editor-wrap { display: flex; flex-direction: column; flex: none; }
  .rs-editor { display: flex; flex-direction: column; height: 320px; flex: none; }
  .rs-editor .md-area { flex: 1; height: auto; min-height: 0; line-height: 20px; }
  .rs-main-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .rs-status { color: var(--success-ink); font-size: var(--fs-small); line-height: var(--lh-small); }

  .soul-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; height: 320px; flex: none; padding: 24px; border: 1px dashed var(--border-strong); border-radius: var(--r-card); background: var(--bg); text-align: center; }
  .soul-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--surface-2); color: var(--text-muted); }
  .soul-empty-icon .i { --sz: 20px; }
  .soul-empty-text { max-width: 32ch; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; }

  .rs-feed { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; overflow: hidden; padding: 12px; border-left: 1px solid var(--border); background: var(--surface); }
  .rs-feed-head { display: flex; align-items: center; gap: 6px; flex: none; }
  .rs-feed-title { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .insert-list { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; padding-right: 2px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .insert-card { display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .insert-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .insert-author { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; white-space: nowrap; }
  .insert-time { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .insert-remove { margin-left: auto; height: 24px; padding: 0 4px; border-radius: var(--r-chip); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .insert-remove:hover:not(:disabled) { background: var(--danger-soft); color: var(--danger-ink); }
  .insert-remove:disabled { opacity: .5; cursor: not-allowed; }
  .insert-text { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); overflow-wrap: anywhere; }
  .insert-text .code { font-size: var(--fs-small); }
  .insert-empty { display: flex; flex: 1; min-height: 0; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 16px; border: 1px dashed var(--border-strong); border-radius: var(--r-card); background: var(--bg); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); text-align: center; }
  .insert-empty .i { --sz: 20px; }
  .insert-add { display: flex; flex-direction: column; gap: 6px; flex: none; padding-top: 10px; border-top: 1px solid var(--border); }
  .rs-field-label { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; }
  .insert-input { display: block; width: 100%; min-height: 56px; padding: 8px 10px; resize: none; border: 1px solid var(--border); border-radius: var(--r-icon); outline: 0; background: var(--surface); color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); }
  .insert-input::placeholder { color: var(--text-muted); }
  .insert-input:focus { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .insert-add-row { display: flex; justify-content: flex-end; }

  .brief-preview { flex: none; border-top: 1px solid var(--border); background: var(--bg); }
  .brief-summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; padding: 0 16px; list-style: none; cursor: pointer; user-select: none; }
  .brief-summary::-webkit-details-marker { display: none; }
  .brief-summary:hover { background: var(--surface-2); }
  .brief-summary-main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; min-width: 0; }
  .brief-title { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .brief-meta { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .brief-chevron { --sz: 16px; color: var(--text-muted); transition: transform var(--dur-switch) var(--ease-out); }
  .brief-preview[open] .brief-chevron { transform: rotate(180deg); }
  .brief-body { padding: 0 16px 12px; }
  .brief-flow { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr); gap: 8px; align-items: stretch; }
  .brief-block { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .brief-label { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap; }
  .brief-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .brief-arrow { align-self: center; color: var(--text-muted); }
  .brief-arrow .i { --sz: 16px; }

  .rs-history { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; cursor: pointer; list-style: none; }
  .rs-history::-webkit-details-marker { display: none; }
  .rs-history .i { --sz: 14px; }
  .rs-history-drop { position: relative; }
  .rs-history-drop:not([open]) .rs-history-pop { display: none; }
  .rs-history-pop { position: absolute; left: 0; bottom: calc(100% + 8px); z-index: 60; width: 380px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-lg); }
  .rs-history-pop-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--border); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .rs-history-pop-head .link { display: inline-flex; align-items: center; min-height: 24px; font-weight: 500; }
  .rs-snapshot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border); }
  .rs-snapshot:last-child { padding-bottom: 0; border-bottom: 0; }
  .rs-snapshot-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .rs-snapshot-ver { display: flex; align-items: center; gap: 6px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .rs-snapshot-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .rs-snapshot .btn { flex: none; height: 24px; padding: 0 7px; font-size: var(--fs-micro); }
  .rs-snapshot-empty { padding: 9px 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- markdown-редактор (app.css) ---------- */
  .md-editor { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .md-editor:focus-within { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .md-toolbar { display: flex; align-items: center; gap: 2px; height: 36px; padding: 0 6px; border-bottom: 1px solid var(--border); background: var(--bg); }
  .md-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: var(--r-icon); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-small); line-height: 1; font-weight: 600; }
  .md-btn .i { --sz: 14px; }
  .md-btn:hover { background: var(--surface-2); color: var(--text); }
  .md-btn[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent-ink); }
  .md-area { display: block; width: 100%; height: 200px; padding: 10px 12px; border: 0; outline: 0; resize: none; background: var(--surface); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: 20px; }
  .md-preview { flex: 1; min-height: 0; overflow: auto; padding: 10px 12px; background: var(--surface); color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); }
  .md-preview > * + * { margin-top: 8px; }
  .md-preview h2 { font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .md-preview h3, .md-preview h4, .md-preview h5, .md-preview h6 { font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .md-preview ul { margin: 0; padding-left: 20px; }
  .md-preview pre { margin: 0; padding: 8px 10px; overflow: auto; border-radius: var(--r-icon); background: var(--bg); font-family: var(--font-mono); font-size: var(--fs-mono); }

  /* ---------- История версий (06c-roles-history.css) ---------- */
  .hist-body { display: grid; grid-template-columns: 280px minmax(0, 1fr); flex: 1; min-height: 0; }
  .hist-list { min-width: 0; min-height: 0; overflow-y: auto; padding: 16px 16px 16px 24px; border-right: 1px solid var(--border); background: var(--bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .hist-kicker { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .hist-list-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .hist-role { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .hist-list-hint { margin-top: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .hist-items { display: flex; flex-direction: column; gap: 6px; margin-top: 12px; }
  .hist-item { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text); font-family: inherit; text-align: left; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
  .hist-item:hover { border-color: var(--border-strong); }
  .hist-item.is-selected { border-color: var(--accent); background: var(--accent-soft); }
  .hist-version { display: flex; align-items: center; gap: 6px; font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .hist-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .hist-item.is-selected .hist-meta { color: var(--text-dim); }
  .hist-detail { display: flex; flex-direction: column; gap: 16px; min-width: 0; min-height: 0; overflow-y: auto; padding: 20px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .hist-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .hist-title { margin-top: 4px; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .hist-sub { margin-top: 4px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .hist-notice { padding: 8px 10px; border-radius: var(--r-card); background: var(--success-soft); color: var(--success-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .hist-section { display: flex; flex-direction: column; gap: 6px; }
  .hist-section-title { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .hist-diff { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 20px; }
  .hist-line { display: flex; gap: 8px; padding: 1px 10px; color: var(--text); white-space: pre-wrap; }
  .hist-sign { flex: none; width: 10px; color: inherit; font-weight: 600; user-select: none; }
  .hist-line code { font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; }
  .hist-same { padding: 10px 12px; border: 1px dashed var(--border); border-radius: var(--r-card); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .hist-detail-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-top: auto; padding-top: 4px; }
  .hist-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .hist-foot-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- узкий экран панели ---------- */
  @media (max-width: 900px) {
    .rs-cols { grid-template-columns: 1fr; overflow-y: auto; }
    .rs-roles { border-right: 0; border-bottom: 1px solid var(--border); }
    .rs-feed { border-left: 0; border-top: 1px solid var(--border); }
    .brief-flow { grid-template-columns: 1fr; }
    .brief-arrow { justify-self: center; transform: rotate(90deg); }
    .hist-body { grid-template-columns: 1fr; }
    .hist-list { border-right: 0; border-bottom: 1px solid var(--border); }
  }
}
`

export default SOUL_CSS
