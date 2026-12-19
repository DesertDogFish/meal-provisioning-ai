// S7 sidebar CSS строкой: сборка esbuild и node:test не умеют импорт .css.
// Перенос из provisions/orchestrator-panel-app: screens/raw/07-sidebar.css и примитивы
// app.css (кнопки-иконки, чипы, тултипы, компактная карточка). Селекторы скоупятся
// корнем .orch-sb, токены (--surface, --accent, --r-card, ...) приходят от .orch-panel-root.
export default `@scope (.orch-sb) {
  :scope {
    --sb-w: 380px;
    display: flex;
    flex-direction: column;
    width: var(--sb-w);
    min-width: 320px;
    max-width: 480px;
    height: 100%;
    max-height: 100vh;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    background: var(--surface);
    box-shadow: var(--shadow-md);
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  h2, p { margin: 0; }

  /* ---------- шапка: пул, активный релиз, открыть полную ---------- */
  .sb-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; height: 48px; padding: 0 10px 0 12px; border-bottom: 1px solid var(--border); }
  .sb-head-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .sb-pool { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .sb-pool-label { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .sb-pool-group { display: inline-flex; align-items: center; gap: 4px; min-width: 0; cursor: default; }
  .sb-pool-name { max-width: 72px; overflow: hidden; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); text-overflow: ellipsis; white-space: nowrap; }
  .pdots { display: inline-flex; align-items: center; gap: 2px; }
  .pd { display: inline-block; width: 6px; height: 6px; flex: none; border: 1px solid var(--border-strong); border-radius: 50%; background: transparent; }
  .pd.on { border-color: var(--accent); background: var(--accent); }
  .sb-release { display: inline-flex; align-items: center; flex: none; height: 22px; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sb-open { display: inline-flex; align-items: center; gap: 6px; flex: none; height: 28px; padding: 0 8px; border-radius: var(--r-icon); color: var(--accent-ink); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; text-decoration: none; white-space: nowrap; }
  .sb-open:hover { background: var(--accent-soft); }

  /* ---------- каркас: стек, полосы, выезжающие панели ---------- */
  .sb-main { position: relative; display: flex; flex: 1; min-height: 0; gap: 8px; padding: 8px 10px; }
  .sb-board { flex: 1; min-width: 0; overflow-x: hidden; overflow-y: auto; padding-right: 2px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .sb-main.is-flyout .sb-board, .sb-main.is-flyout .sb-strip { visibility: hidden; }
  .sb-strip { display: flex; flex-direction: column; align-items: center; gap: 8px; flex: none; width: 28px; padding: 10px 0; border: 1px solid var(--border); border-radius: var(--r-icon); background: var(--bg); color: var(--text-muted); transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .sb-strip:hover { border-color: var(--border-strong); background: var(--surface-2); color: var(--text); }
  .sb-strip-left { align-self: stretch; }
  .sb-strip-n { display: inline-grid; place-items: center; min-width: 22px; height: 20px; padding: 0 4px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font-size: var(--fs-micro); line-height: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .sb-strip-label { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; letter-spacing: 0.02em; writing-mode: vertical-rl; }
  .sb-strip:hover .sb-strip-label { color: var(--text); }
  .sb-strips-right { display: flex; flex-direction: column; gap: 8px; flex: none; width: 28px; }
  .sb-strips-right .sb-strip { flex: 1; height: auto; }
  .sb-scrim { position: absolute; inset: 0; z-index: 10; background: var(--overlay); }
  .sb-flyout { position: absolute; top: 8px; bottom: 8px; z-index: 20; display: flex; flex-direction: column; width: 280px; max-width: calc(100% - 20px); overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-lg); }
  .sb-flyout-left { left: 10px; }
  .sb-flyout-right { right: 10px; }
  .sb-flyout-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; min-height: 40px; padding: 4px 6px 4px 12px; border-bottom: 1px solid var(--border); }
  .sb-flyout-title { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .sb-flyout-tabs { display: flex; align-items: center; gap: 4px; flex: none; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  .sb-flyout-tab { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border-radius: var(--r-icon); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .sb-flyout-tab:hover { background: var(--surface-2); color: var(--text); }
  .sb-flyout-tab.is-active { background: var(--accent-soft); color: var(--accent-ink); }
  .sb-flyout-body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; background: var(--bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .sb-flyout-list { display: flex; flex-direction: column; gap: 8px; }
  .sb-flyout-foot { flex: none; padding: 6px 8px; border-top: 1px solid var(--border); background: var(--surface); }
  .sb-flyout-collapse { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 28px; border-radius: var(--r-icon); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .sb-flyout-collapse:hover { background: var(--surface-2); color: var(--text); }

  /* ---------- стек колонок ---------- */
  .sb-group + .sb-group { margin-top: 10px; }
  .sb-group-head { display: flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 2px 6px; }
  .sb-group-head .sb-icon-btn { margin-left: auto; }
  .sb-group-name { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .sb-group-wip { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sb-group-wip.is-over { color: var(--danger); font-weight: 600; }
  .sb-cards { display: flex; flex-direction: column; gap: 8px; }
  .sb-empty { padding: 8px 2px; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- компактная карточка (task-card app.css) ---------- */
  .sb-card { position: relative; display: grid; gap: 6px; padding: 8px 8px 8px 12px; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .sb-card::before { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 3px; background: var(--type-color, var(--border-strong)); }
  .sb-card[data-type="feat"] { --type-color: var(--type-feat-strip); }
  .sb-card[data-type="bug"] { --type-color: var(--type-bug-strip); }
  .sb-card[data-type="process"] { --type-color: var(--type-process-strip); }
  .sb-card[data-type="ci"] { --type-color: var(--type-ci-strip); }
  .sb-card[data-type="docs"] { --type-color: var(--type-docs-strip); }
  .sb-card[data-type="tech"] { --type-color: var(--type-tech-strip); }
  .sb-card-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .sb-card-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .sb-card-priority { color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .sb-card-c { display: inline-flex; align-items: center; height: 16px; padding: 0 4px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-family: var(--font-mono); font-size: 10px; font-weight: 600; }
  .sb-status { width: 8px; height: 8px; margin-left: auto; flex: none; border-radius: 50%; background: var(--st-waiting, var(--text-muted)); }
  .sb-status[data-status="running"], .sb-status[data-status="done"] { background: var(--st-running, var(--success)); }
  .sb-status[data-status="blocked"] { background: var(--st-blocked, var(--warning)); }
  .sb-status[data-status="failed"] { background: var(--st-failed, var(--danger)); }
  .sb-card-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; overflow-wrap: anywhere; }
  .sb-card-meta { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .sb-card-agent { overflow: hidden; font-family: var(--font-mono); text-overflow: ellipsis; white-space: nowrap; }
  .sb-card-tags { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* ---------- низ: быстрые рычаги ---------- */
  .sb-foot { display: flex; align-items: center; justify-content: flex-start; gap: 8px; flex: none; height: 48px; padding: 0 10px; border-top: 1px solid var(--border); background: var(--surface); }
  .sb-levers { display: inline-flex; align-items: center; gap: 2px; }
  .sb-icon-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; flex: none; border: 1px solid transparent; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .sb-icon-btn:hover { background: var(--surface-2); color: var(--text); }
  .sb-levers .sb-icon-btn.is-on { background: var(--accent-soft); color: var(--accent-ink); }
  .sb-levers .sb-icon-btn.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .sb-levers .sb-icon-btn.is-danger:hover { background: var(--danger-soft); color: var(--danger-ink); }
  .sb-levers .sb-icon-btn[disabled] { opacity: 0.75; cursor: default; }

  /* ---------- чипы, тултипы, иконки ---------- */
  .sb-count { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tip { position: relative; }
  .tip::after { content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 8px); z-index: 80; padding: 6px 10px; border-radius: 8px; background: var(--tooltip-bg); color: var(--tooltip-fg); font-size: var(--fs-small); line-height: 16px; font-weight: 400; white-space: nowrap; opacity: 0; pointer-events: none; transform: translate(-50%, 2px); transition: opacity var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .tip:hover::after, .tip:focus-visible::after { opacity: 1; transform: translate(-50%, 0); }
  .sb-head .tip::after { top: calc(100% + 8px); bottom: auto; }
  .sb-icon { width: 16px; height: 16px; flex: none; }
  .sb-open .sb-icon, .sb-strip .sb-icon, .sb-flyout-collapse .sb-icon { width: 14px; height: 14px; }

  /* ---------- состояния S10 внутри контейнера ---------- */
  .sb-state { flex: 1; min-height: 0; }
  .sb-snapshot { display: flex; flex-direction: column; gap: 6px; }
  .sb-snapshot-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); font-size: var(--fs-small); line-height: var(--lh-small); }
}`
