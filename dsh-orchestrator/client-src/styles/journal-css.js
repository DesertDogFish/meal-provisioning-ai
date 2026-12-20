// S5 journal CSS строкой: сборка esbuild и node:test не умеют импорт .css.
export default `/* S5 · Журнал событий - стили страницы 05-journal макета
   provisions/orchestrator-panel-app (05-journal.css + недостающие примитивы app.css,
   перенесены 1:1). Все селекторы скоупятся корнем .orch-journal: панель не красит
   чужой DSH UI. Токены (--surface, --text, --accent, ...) приходят от .orch-panel-root
   в shell.jsx, поэтому здесь только журнальные классы и их примитивы. */

@scope (.orch-journal) {
  :scope {
    /* иконки ленты: в shell.jsx определены только search/x/chev-down */
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-arrow-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E");
    --ic-pause: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M9 5v14M15 5v14'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-commit: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='3.5'/%3E%3Cpath d='M2 12h6.5M15.5 12H22'/%3E%3C/svg%3E");
    --ic-message: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z'/%3E%3C/svg%3E");

    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, p { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select { font: inherit; color: inherit; }

  /* ---------- иконки-маски ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-plus { --icon: var(--ic-plus); }
  .i-arrow-right { --icon: var(--ic-arrow-right); }
  .i-pause { --icon: var(--ic-pause); }
  .i-play { --icon: var(--ic-play); }
  .i-clock { --icon: var(--ic-clock); }
  .i-check { --icon: var(--ic-check); }
  .i-alert { --icon: var(--ic-alert); }
  .i-commit { --icon: var(--ic-commit); }
  .i-message { --icon: var(--ic-message); }

  /* ---------- примитивы app.css, которых нет в shell.jsx ---------- */
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }
  .code { display: inline-block; padding: 1px 5px; border-radius: 4px; background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: 12px; line-height: 18px; }

  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }

  .select-wrap { position: relative; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
  .select { width: 100%; min-width: 0; height: 32px; padding: 0 28px 0 10px; appearance: none; -webkit-appearance: none; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .select:hover { border-color: var(--border-strong); }
  .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }

  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .empty-found { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 16px 2px; }

  /* ---------- страница S5 (05-journal.css) ---------- */
  .journal { flex: 1; min-height: 0; }

  .journal-filters { display: flex; align-items: flex-end; gap: 12px; flex: none; flex-wrap: wrap; padding: 12px 14px; border-bottom: 1px solid var(--border); background: var(--surface); }
  .journal-filters .field { width: 150px; }
  .journal-filters .field-search { flex: 1 1 220px; width: auto; min-width: 200px; }

  .journal-live { display: flex; align-items: center; gap: 8px; flex: none; padding: 8px 14px; border-bottom: 1px solid var(--border); background: var(--surface); }
  .live-status { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--success); }
  .journal-live.is-paused .live-dot { animation: none; background: var(--text-muted); }
  .journal-live.is-down .live-dot { background: var(--warning); }
  .journal-live.is-paused .live-status { color: var(--text-muted); }
/* Идёт повтор ленты: старые данные на экране, рядом честная пометка занятости. */
.live-busy { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); animation: journal-pulse 1.4s ease-in-out infinite; }
@keyframes journal-pulse { 50% { opacity: .45; } }

  .j-new { margin-left: auto; min-height: 24px; height: 24px; padding: 0 7px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }

  .journal-scroll { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 0 14px 16px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  /* S10 внутри прокручиваемой ленты: свой скролл и фон не нужны */
  .journal-scroll .orch-states { height: auto; min-height: 100%; padding: 16px 0; overflow: visible; background: transparent; }

  .day-head { position: sticky; top: 0; z-index: 2; display: flex; align-items: baseline; gap: 8px; padding: 12px 2px 8px; border-bottom: 1px solid var(--border); background: var(--surface); }
  .day-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .day-head span { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .j-row { display: grid; grid-template-columns: 28px minmax(0, 1fr) 76px 68px 104px 44px; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--border); transition: background var(--dur-fast) var(--ease-out); }
  .j-row:hover { background: var(--bg); }

  .j-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--surface-2); color: var(--text-muted); }
  .j-icon .i { --sz: 14px; }
  .j-icon.is-success { background: var(--success-soft); color: var(--success); }
  .j-icon.is-accent { background: var(--accent-soft); color: var(--accent-ink); }
  .j-icon.is-warning { background: var(--warning-soft); color: var(--warning); }
  .j-icon.is-danger { background: var(--danger-soft); color: var(--danger); }

  .j-text { min-width: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); overflow-wrap: anywhere; }
  .j-text .code { font-size: var(--fs-small); }
  .j-text .mono { font-size: var(--fs-small); line-height: var(--lh-small); }

  .j-card { display: inline-flex; align-items: center; min-height: 24px; color: var(--accent-ink); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; }
  .j-card:hover { text-decoration: underline; text-underline-offset: 2px; }
  .j-card-none { color: var(--text-dim); }

  .j-actor { min-width: 0; overflow: hidden; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); text-overflow: ellipsis; white-space: nowrap; }
  .j-agent { min-width: 0; overflow: hidden; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); text-overflow: ellipsis; white-space: nowrap; }
  .j-time { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

  .feed-more { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 14px 2px 0; }
  .feed-count { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- новые элементы среза (в макете их ещё нет) ---------- */
  .j-active { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; flex: 1 1 100%; }
  .j-chip { display: inline-flex; align-items: center; gap: 2px; height: 24px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .j-chip:hover { border-color: var(--border-strong); }

  @media (max-width: 1100px) {
    .journal-filters .field { width: 140px; }
    .j-row { grid-template-columns: 28px minmax(0, 1fr) 68px 58px 84px 40px; gap: 8px; }
  }
}`
