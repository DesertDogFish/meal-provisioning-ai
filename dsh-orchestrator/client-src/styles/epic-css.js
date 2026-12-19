// S9 · Стек эпика - стили страницы 09-epic-stack макета provisions/orchestrator-panel-app
// (screens/raw/09-epic-stack.css) и компонентов TaskCard/EpicStack (styles/app.css:
// task-card, слои стека, статусные иконки, колонка). Все селекторы скоупятся корнем
// .orch-epic: панель не красит чужой DSH UI. Токены (--surface, --accent, --r-card, ...)
// приходят от .orch-panel-root в shell.jsx.
export default `@scope (.orch-epic) {
  :scope {
    --ic-chev-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-pause: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M9 5v14M15 5v14'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--bg);
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, p { margin: 0; }
  ul { margin: 0; padding: 0; list-style: none; }

  /* ---------- иконки-маски: app.css ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-chev-down { --icon: var(--ic-chev-down); }
  .i-lock { --icon: var(--ic-lock); }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-plus { --icon: var(--ic-plus); }
  .i-alert { --icon: var(--ic-alert); }

  /* статусные иконки: маска, цвет и движение по статусу */
  .status-i { --sz: 14px; }
  .status-i[data-status="running"] { --icon: var(--ic-refresh); color: var(--st-running); animation: st-spin 1.4s linear infinite; transform-origin: center; }
  .status-i[data-status="suspended"] { --icon: var(--ic-pause); color: var(--st-suspended); }
  .status-i[data-status="blocked"] { --icon: var(--ic-lock); color: var(--st-blocked); animation: st-sway var(--dur-sway) ease-in-out infinite; }
  .status-i[data-status="waiting"] { --icon: var(--ic-clock); color: var(--st-waiting); animation: st-breathe var(--dur-breathe) ease-in-out infinite; }
  .status-i[data-status="done"] { --icon: var(--ic-check); color: var(--st-done); }
  .status-i[data-status="failed"] { --icon: var(--ic-x); color: var(--st-failed); animation: st-shake 320ms ease-out 1; }
  @keyframes st-spin { to { transform: rotate(360deg); } }
  @keyframes st-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
  @keyframes st-sway { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(8deg); } }
  @keyframes st-shake { 0%, 100% { transform: none; } 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }

  /* ---------- страница S9: 09-epic-stack.css ---------- */
  /* корень страницы в каркасе панели: занимает слот вкладки (как .journal) */
  .epic { flex: 1; min-height: 0; }
  .epic-page { display: flex; align-items: flex-start; justify-content: center; flex: 1; min-height: 0; overflow: auto; padding: 24px; background: var(--bg); }
  .epic-spec { display: grid; grid-template-columns: minmax(0, 1fr) 320px; align-items: start; gap: 48px; width: 100%; max-width: 980px; }
  .epic-copy { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .eyebrow { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .epic-copy h1 { color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .epic-copy p { max-width: 48ch; color: var(--text-dim); font-size: var(--fs-body); line-height: var(--lh-body); }

  .order-legend { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; }
  .order-legend li { display: flex; align-items: flex-start; gap: 10px; }
  .order-legend strong { display: block; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .order-legend .legend-note { display: block; color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .order-legend .legend-locked strong { color: var(--text-dim); }

  .order-badge { position: absolute; top: 8px; left: 0; z-index: 2; display: grid; place-items: center; width: 22px; height: 22px; border: 2px solid var(--surface); border-radius: 50%; background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-small); line-height: 1; font-weight: 600; font-variant-numeric: tabular-nums; }
  .order-badge.is-static { position: static; flex: none; }
  .order-badge.is-locked { background: var(--surface-2); color: var(--text-dim); }
  .order-badge .i { --sz: 12px; }

  /* ---------- колонка: app.css ---------- */
  .column { display: flex; flex-direction: column; flex: none; min-height: 0; }
  .epic-column { justify-self: end; width: 320px; max-width: 100%; }
  .col-head { display: flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 2px 6px; }
  .col-name { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .count-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-wip { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-add { display: grid; place-items: center; width: 28px; height: 28px; margin-left: auto; flex: none; border: 0; border-radius: var(--r-icon); background: none; color: var(--text-muted); cursor: pointer; }
  .col-add:hover { background: var(--surface-2); color: var(--text); }
  .col-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow-x: hidden; overflow-y: auto; padding: 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--col-bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .epic-col-body { flex: none; height: auto; overflow: visible; }

  .epic-stack { display: flex; flex-direction: column; max-height: 520px; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .epic-states { display: flex; flex-direction: column; min-height: 240px; }
  .epic-states > * { flex: 1; }

  /* ---------- карточка-стопка: TaskCard + EpicStack ---------- */
  /* flex: none - эпик не сжимается в колонке доски (и в .epic-stack): иначе раскрытые дети вылезают на соседние карточки */
  .d1-epic, :scope.d1-epic { display: flex; flex-direction: column; flex: none; min-height: auto; background: none; }
  .d1-epic + .d1-epic { margin-top: 16px; }

  .task-card { position: relative; display: block; width: 100%; border-radius: var(--r-card); color: var(--text); outline: none; transition: transform var(--dur-fast) var(--ease-out); }
  button.task-card { padding: 0; border: 0; background: none; font: inherit; text-align: left; cursor: pointer; }
  .task-card:has(.tc-stack-n:not(:empty)) { margin-top: 8px; }
  .d1-stack-card:has(.tc-stack-n:empty) .tc-layers,
  .d1-stack-card:has(.tc-stack-n:empty) .tc-stack { display: none; }
  /* hover не двигает карточку: transform на :hover ломает hit-area и даёт мигание у края */
  .task-card:active { transform: scale(0.99); }
  .task-card:focus-visible .task-card__surface { outline: 2px solid var(--accent); outline-offset: 2px; }
  .task-card .task-card__surface { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 6px; min-height: 84px; padding: 10px 10px 10px 14px; border: 2px solid var(--border); border-radius: var(--r-card); background: var(--surface); transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out); }
  .task-card .task-card__surface::before { content: ""; position: absolute; top: 8px; bottom: 8px; left: 0; width: 6px; border-radius: 0 3px 3px 0; background: var(--strip, var(--border-strong)); }
  .task-card:hover .task-card__surface { border-color: var(--border-strong); }
  .task-card[data-type="feat"] { --strip: var(--type-feat-strip); }
  .task-card[data-type="bug"] { --strip: var(--type-bug-strip); }
  .task-card[data-type="process"] { --strip: var(--type-process-strip); }
  .task-card[data-type="ci"] { --strip: var(--type-ci-strip); }
  .task-card[data-type="docs"] { --strip: var(--type-docs-strip); }
  .task-card[data-type="tech"] { --strip: var(--type-tech-strip); }
  .task-card[data-epic] .task-card__surface { padding-right: 6px; border-width: 4px; }
  .task-card[data-epic="mint"] .task-card__surface { border-color: var(--epic-mint); }
  .task-card[data-epic="mint"] .tc-layer { border-color: var(--epic-mint); }
  .task-card[data-epic][data-epic-role="child"] .task-card__surface { border-width: 3px; border-style: dashed; box-shadow: none; }
  .task-card[data-status="running"] .task-card__surface { background: color-mix(in srgb, var(--success) 4%, var(--surface)); }
  .task-card[data-status="blocked"] .task-card__surface { border-color: color-mix(in srgb, var(--danger) 12%, var(--border)); background: color-mix(in srgb, var(--danger) 6%, var(--surface)); box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 8%, transparent); animation: tc-blocked-glow 2.4s ease-in-out infinite; }
  @keyframes tc-blocked-glow { 0%, 100% { box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 8%, transparent); } 50% { box-shadow: 0 0 15px color-mix(in srgb, var(--danger) 18%, transparent); } }
  .task-card[data-status="blocked"] .tc-id,
  .task-card[data-status="blocked"] .tc-c { color: var(--text-muted); }

  .task-card .tc-layers { position: absolute; top: -8px; right: 14px; left: 14px; height: 20px; z-index: 0; pointer-events: none; }
  .task-card .tc-layer { position: absolute; right: 0; left: 0; height: 20px; border: 1px solid var(--border-strong); border-radius: var(--r-card); background: var(--surface); }
  .task-card .tc-layer.l1 { top: 4px; }
  .task-card .tc-layer.l2 { top: 0; }
  .task-card .tc-top { display: flex; align-items: center; gap: 6px; height: 18px; min-width: 0; }
  .task-card:has(.tc-stack-n:not(:empty)) .tc-top { padding-right: 30px; }
  .task-card .tc-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .task-card .tc-crit { display: inline-flex; align-items: center; gap: 4px; color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .task-card .tc-crit-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--crit-p3); }
  .task-card[data-priority="P0"] .tc-crit-dot { background: var(--crit-p0); }
  .task-card[data-priority="P1"] .tc-crit-dot { background: var(--crit-p1); }
  .task-card[data-priority="P2"] .tc-crit-dot { background: var(--crit-p2); }
  .task-card[data-priority="P3"] .tc-crit-dot { background: var(--crit-p3); }
  .task-card .tc-c { display: inline-flex; align-items: center; height: 18px; margin-left: auto; padding: 0 5px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 1; font-weight: 600; white-space: nowrap; }
  .task-card .tc-title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; letter-spacing: -0.005em; overflow-wrap: anywhere; }
  .task-card .tc-meta { display: flex; align-items: center; gap: 4px; min-width: 0; min-height: 18px; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .task-card .tc-status { --sz: 14px; }
  .task-card .tc-agent { color: var(--text); font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
  .task-card .tc-done { flex: none; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .task-card .tc-chevron { --sz: 14px; margin-left: auto; color: var(--text-muted); transition: transform var(--dur-fast) var(--ease-out); }
  .d1-epic.is-open .tc-chevron { transform: rotate(180deg); }
  .task-card .tc-stack { position: absolute; top: 7px; right: 8px; width: 26px; height: 24px; }
  .task-card .tc-stack-layer { position: absolute; width: 12px; height: 14px; border: 1px solid var(--border-strong); border-radius: 3px; background: var(--surface); }
  .task-card .tc-stack-layer.a { top: 8px; left: 0; }
  .task-card .tc-stack-layer.b { top: 5px; left: 4px; }
  .task-card .tc-stack-layer.c { top: 2px; left: 8px; }
  .task-card .tc-stack-n { position: absolute; right: -2px; bottom: -1px; display: grid; place-items: center; min-width: 16px; height: 16px; padding: 0 3px; border: 2px solid var(--surface); border-radius: var(--r-pill); background: var(--accent-fill); color: var(--accent-contrast); font-size: var(--fs-micro); line-height: 1; font-weight: 600; }

  /* ---------- раскрытый стек: EpicStack ---------- */
  .d1-epic-children { display: flex; flex-direction: column; min-width: 0; }
  .d1-epic-children-inner { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 8px 0 2px 18px; }
  .d1-epic.is-opening .d1-epic-children-inner { animation: d1-epic-in var(--dur-stack) var(--ease-spring); }
  @keyframes d1-epic-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
  .d1-epic-children-inner::before { content: ""; position: absolute; top: 14px; bottom: 6px; left: 9px; width: 1px; background: var(--border); }
  .d1-epic-child { position: relative; display: flex; align-items: flex-start; }
  .d1-order { position: absolute; top: 8px; left: -18px; z-index: 2; display: grid; place-items: center; width: 20px; height: 20px; border: 2px solid var(--surface); border-radius: 50%; background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: 1; font-weight: 600; }
  .d1-order.is-locked { background: var(--surface-2); color: var(--text-muted); }
  .d1-order .i { --sz: 10px; }
  .d1-epic-child-card { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); cursor: pointer; }
  .d1-epic-child-card:hover { border-color: var(--border-strong); }
  .d1-epic-child-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .d1-epic-child.is-locked .d1-epic-child-card { background: var(--bg); }
  .d1-epic-child.is-dragging .d1-epic-child-card { opacity: 0.35; }
  .d1-epic-child.is-current .d1-epic-child-card { border-color: var(--accent); background: var(--accent-soft); }
  .d1-child-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .d1-child-top .tc-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .d1-child-top .status-i { --sz: 13px; }
  .d1-child-col { margin-left: auto; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .d1-child-title { overflow: hidden; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .d1-epic-child.is-locked .d1-child-title { color: var(--text-muted); }
  .d1-epic-child.is-locked .status-i { animation: none; }
  .d1-current { align-self: flex-start; color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .d1-lock { position: absolute; right: 8px; bottom: 6px; color: var(--warning); }
  .d1-lock .i { --sz: 12px; }

  /* ---------- прогресс, ближайшие, подвал ---------- */
  .epic-progress { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 8px; padding: 0 0 4px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .epic-progress-text { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
  .epic-progress-percent { font-variant-numeric: tabular-nums; }
  .epic-progress-bar { grid-column: 1 / -1; height: 4px; overflow: hidden; border-radius: 2px; background: var(--surface-2); }
  .epic-progress-fill { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width var(--dur-card) var(--ease-out); }
  .epic-ribbon { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; padding-bottom: 4px; }
  .epic-ribbon-chip { display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text-dim); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 1; }
  .epic-note { display: flex; align-items: flex-start; gap: 6px; margin: 0 0 6px; padding: 8px 10px; border: 1px solid var(--warning); border-left-width: 4px; border-radius: var(--r-card); background: var(--warning-soft); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .epic-note .i { --sz: 14px; margin-top: 1px; color: var(--warning); }
  .epic-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 2px; }
  .epic-add { align-self: flex-start; margin-top: 4px; }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  @media (max-width: 900px) {
    .epic-spec { grid-template-columns: minmax(0, 1fr); gap: 24px; }
    .epic-column { justify-self: start; }
  }
}
`
