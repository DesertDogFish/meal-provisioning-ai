// S7 sidebar CSS строкой: сборка esbuild и node:test не умеют импорт .css.
// Перенос из provisions/orchestrator-panel-app: screens/raw/07-sidebar.css и примитивы
// app.css (кнопки-иконки, чипы, тултипы, компактная карточка). Селекторы скоупятся
// корнем .orch-sb, токены (--surface, --accent, --r-card, ...) приходят от .orch-panel-root.
export default `@scope (.orch-sb) {
  :scope {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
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
  .sb-pool-name { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); text-transform: capitalize; white-space: nowrap; }
  .pdots { display: inline-flex; align-items: center; gap: 2px; }
  .pd { display: inline-block; width: 6px; height: 6px; flex: none; border: 1px solid var(--border-strong); border-radius: 50%; background: transparent; }
  .pd.on { border-color: var(--accent); background: var(--accent); }
  .sb-release { display: inline-flex; align-items: center; flex: none; height: 22px; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sb-open { display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; height: 28px; padding: 0 8px; border: 1px solid transparent; border-radius: var(--r-card); color: var(--accent-ink); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; text-decoration: none; white-space: nowrap; }
  .sb-open:hover { background: var(--surface-2); }
/* Занятость тихого повтора доски: прошлый снимок на экране, текст не прыгает. */
.sb-refreshing { flex: none; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; animation: sb-pulse 1.4s ease-in-out infinite; }
@keyframes sb-pulse { 50% { opacity: .45; } }

  /* ---------- каркас: стек, полосы, выезжающие панели ---------- */
  .sb-main { position: relative; display: flex; flex: 1; min-height: 0; gap: 8px; padding: 8px 10px; }
  .sb-board { flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; overflow: hidden; }
  .sb-col { min-width: 0; min-height: 0; overflow-x: hidden; overflow-y: auto; padding-right: 2px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .sb-col-left { padding-right: 4px; }
  .sb-col-right { padding-right: 2px; }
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
  .sb-flyout { position: absolute; top: 8px; bottom: 8px; z-index: 20; display: flex; flex-direction: column; width: calc(100% - 20px); max-width: none; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-lg); }
  .sb-flyout-left { left: 10px; }
  .sb-flyout-right { right: 10px; }
  .sb-flyout-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; min-height: 40px; padding: 4px 6px 4px 12px; border-bottom: 1px solid var(--border); }
  .sb-flyout-title { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .sb-flyout-tabs { display: flex; align-items: center; gap: 4px; flex: none; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  .sb-flyout-tab { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border-radius: var(--r-icon); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .sb-flyout-tab:hover { background: var(--surface-2); color: var(--text); }
  .sb-flyout-tab.is-active { background: var(--accent-soft); color: var(--accent-ink); }
  .sb-flyout-body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; background: var(--bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .sb-flyout-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; align-items: start; }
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

  /* ---------- компактная карточка (task-card components.css) ---------- */
  .sb-card { position: relative; display: flex; flex-direction: column; gap: 6px; min-height: 84px; padding: 10px 10px 10px 14px; border: 2px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text); transition: transform var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out); }
  .sb-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
  .sb-card:active { transform: scale(0.99); }
  .sb-card::before { content: ""; position: absolute; top: 8px; bottom: 8px; left: 0; width: 6px; border-radius: 0 3px 3px 0; background: var(--type-color, var(--border-strong)); }
  .sb-card[data-type="feat"] { --type-color: var(--type-feat-strip); }
  .sb-card[data-type="bug"] { --type-color: var(--type-bug-strip); }
  .sb-card[data-type="process"] { --type-color: var(--type-process-strip); }
  .sb-card[data-type="ci"] { --type-color: var(--type-ci-strip); }
  .sb-card[data-type="docs"] { --type-color: var(--type-docs-strip); }
  .sb-card[data-type="tech"] { --type-color: var(--type-tech-strip); }
  .sb-card[data-status="running"] { background: color-mix(in srgb, var(--success) 4%, var(--surface)); }
  .sb-card[data-status="blocked"] { border-color: color-mix(in srgb, var(--danger) 12%, var(--border)); background: color-mix(in srgb, var(--danger) 6%, var(--surface)); animation: sb-blocked-glow 2.4s ease-in-out infinite; }
  .sb-card[data-status="blocked"] .sb-card-id, .sb-card[data-status="blocked"] .sb-card-c { color: var(--text-dim); }
  .sb-card-top { display: flex; align-items: center; gap: 6px; height: 18px; min-width: 0; }
  .sb-card-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .sb-card-priority { display: inline-flex; align-items: center; gap: 4px; color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .sb-crit-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--crit-p3); }
  .sb-card[data-priority="P0"] .sb-crit-dot { background: var(--crit-p0); }
  .sb-card[data-priority="P1"] .sb-crit-dot { background: var(--crit-p1); }
  .sb-card[data-priority="P2"] .sb-crit-dot { background: var(--crit-p2); }
  .sb-card[data-priority="P3"] .sb-crit-dot { background: var(--crit-p3); }
  .sb-card-c { display: inline-flex; align-items: center; height: 18px; margin-left: auto; padding: 0 5px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 1; font-weight: 600; white-space: nowrap; }
  .sb-card-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; letter-spacing: -0.005em; overflow-wrap: anywhere; }
  .sb-card-meta { display: flex; align-items: center; gap: 4px; min-width: 0; min-height: 18px; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .sb-card-agent { overflow: hidden; color: var(--text); font-weight: 500; text-overflow: ellipsis; }
  .sb-card-tags { overflow: hidden; text-overflow: ellipsis; }
  .sb-status { display: inline-grid; place-items: center; width: 14px; height: 14px; flex: none; color: var(--st-waiting, var(--text-muted)); }
  .sb-status .sb-icon { width: 14px; height: 14px; }
  .sb-status[data-status="running"] { color: var(--st-running); animation: sb-spin 1.4s linear infinite; transform-origin: center; }
  .sb-status[data-status="suspended"] { color: var(--st-suspended); }
  .sb-status[data-status="blocked"] { color: var(--st-blocked); animation: sb-sway var(--dur-sway) ease-in-out infinite; }
  .sb-status[data-status="waiting"] { color: var(--st-waiting); animation: sb-breathe var(--dur-breathe) ease-in-out infinite; }
  .sb-status[data-status="done"] { color: var(--st-done); }
  .sb-status[data-status="failed"] { color: var(--st-failed); animation: sb-shake 320ms ease-out 1; }

  /* ---------- эпики в колонках: прогресс и подзадачи по клику ---------- */
  .sb-epic { display: flex; flex-direction: column; gap: 6px; --epic-color: var(--border-strong); }
  .sb-epic[data-epic="mint"] { --epic-color: var(--epic-mint); }
  .sb-epic[data-epic="blue"] { --epic-color: var(--epic-blue); }
  .sb-epic[data-epic="yellow"] { --epic-color: var(--epic-yellow); }
  .sb-epic[data-epic="pink"] { --epic-color: var(--epic-pink); }
  .sb-epic[data-epic="violet"] { --epic-color: var(--epic-violet); }
  .sb-epic[data-epic="orange"] { --epic-color: var(--epic-orange); }
  .sb-epic-head { display: flex; flex-direction: column; gap: 6px; width: 100%; padding: 10px 10px 10px 14px; border: 1px solid color-mix(in srgb, var(--epic-color) 65%, var(--border)); border-radius: var(--r-card); background: var(--surface); color: var(--text); text-align: left; transition: background var(--dur-fast) var(--ease-out); }
  .sb-epic-head:hover { background: var(--surface-2); }
  .sb-epic-count { display: inline-flex; align-items: center; margin-left: auto; padding: 0 5px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sb-epic-count::after { content: " ▸"; }
  .sb-epic.is-open .sb-epic-count::after { content: " ▾"; }
  .sb-epic-progress { display: block; width: 100%; height: 4px; overflow: hidden; border-radius: 999px; background: var(--surface-2); }
  .sb-epic-progress i { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
  .sb-epic-children { display: flex; flex-direction: column; gap: 6px; padding-left: 10px; border-left: 1px dashed color-mix(in srgb, var(--epic-color) 55%, var(--border)); }
  .sb-epic-children .sb-card { min-height: 64px; border-width: 1px; border-style: dashed; border-color: color-mix(in srgb, var(--epic-color) 55%, var(--border)); }

  /* ---------- низ: быстрые рычаги ---------- */
  .sb-foot { display: flex; align-items: center; justify-content: flex-start; gap: 8px; flex: none; height: 48px; padding: 0 10px; border-top: 1px solid var(--border); background: var(--surface); }
  .sb-levers { display: inline-flex; align-items: center; gap: 2px; }
  .sb-icon-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; flex: none; border: 1px solid transparent; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .sb-icon-btn:hover { background: var(--surface-2); color: var(--text); }
  .sb-levers .sb-icon-btn.is-on { background: var(--accent-soft); color: var(--accent-ink); }
  .sb-levers .sb-icon-btn.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .sb-levers .sb-icon-btn.is-danger:hover { background: var(--danger-soft); color: var(--danger-ink); }
  .sb-levers .sb-icon-btn[disabled] { cursor: default; }
  .sb-lever-error { flex: 1; min-width: 0; overflow: hidden; color: var(--danger); font-size: var(--fs-micro); line-height: var(--lh-micro); text-overflow: ellipsis; white-space: nowrap; }

  /* ---------- чипы, тултипы, иконки ---------- */
  .sb-count { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tip { position: relative; }
  .tip::after { content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 8px); z-index: 80; padding: 6px 10px; border-radius: 8px; background: var(--tooltip-bg); color: var(--tooltip-fg); font-size: var(--fs-small); line-height: 16px; font-weight: 400; white-space: nowrap; opacity: 0; pointer-events: none; transform: translate(-50%, 2px); transition: opacity var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .tip:hover::after, .tip:focus-visible::after { opacity: 1; transform: translate(-50%, 0); }
  .sb-head .tip::after { top: calc(100% + 8px); bottom: auto; }
  .sb-icon { width: 16px; height: 16px; flex: none; }
  .sb-strip .sb-icon { width: 12px; height: 12px; }
  .sb-flyout-collapse .sb-icon { width: 14px; height: 14px; }

  /* ---------- состояния S10 внутри контейнера ---------- */
  .sb-state { flex: 1; min-height: 0; }
  .sb-snapshot { display: flex; flex-direction: column; gap: 6px; }
  .sb-snapshot-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); font-size: var(--fs-small); line-height: var(--lh-small); }
}

/* Анимации карточки: имена с префиксом sb-, чтобы не спорить с чужим DSH UI. */
@keyframes sb-spin { to { transform: rotate(360deg); } }
@keyframes sb-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
@keyframes sb-sway { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(8deg); } }
@keyframes sb-shake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-2px); } 40% { transform: translateX(2px); } 60% { transform: translateX(-1px); } 80% { transform: translateX(1px); } }
@keyframes sb-blocked-glow { 0%, 100% { box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 8%, transparent); } 50% { box-shadow: 0 0 15px color-mix(in srgb, var(--danger) 18%, transparent); } }

/* standalone-обёртка better-sidebar: .orch-panel-root с токенами вокруг .orch-sb */
@scope (.orch-sb-standalone) { :scope { height: 100%; min-height: 0; } }`
