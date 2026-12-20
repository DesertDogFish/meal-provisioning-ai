// S8 notifications CSS строкой: сборка esbuild и node:test не умеют импорт .css.
export default `/* S8 · Уведомления - стили страницы 08-notifications макета
   provisions/orchestrator-panel-app: 08-notifications.css (страница) + app.css
   (центр уведомлений, тост, колокол, кнопки, иконки), перенесены 1:1.
   Все селекторы скоупятся корнем .orch-notif-ui: панель не красит чужой DSH UI.
   Токены (--surface, --text, --accent, ...) приходят от .orch-panel-root в shell.jsx.
   Отличия от макета только там, где панель живёт в слоте, а не в окне браузера:
   .notif-page - 100% вместо 100vh; .toast-stack не fixed, а плавающий слой
   .toast-layer (страница S8 показывает стек в колонке макета). */

@scope (.orch-notif-ui) {
  :scope {
    /* иконки-маски S8: модуль самодостаточен, даже если shell.jsx ещё не смонтирован */
    --ic-bell: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9'/%3E%3Cpath d='M13.7 21a2 2 0 0 1-3.4 0'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-chev-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3z'/%3E%3Cpath d='M12 9v5M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-activity: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12h4l3-8 4 16 3-8h4'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");

    --font-sans: var(--orch-font, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
    --r-card: var(--orch-radius-md, 10px);
    --r-panel: var(--orch-radius, 14px);
    --r-icon: var(--orch-radius-sm, 6px);
    --r-pill: 999px;

    color: var(--text);
    font: 14px/20px var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, p { margin: 0; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select { font: inherit; color: inherit; }

  /* ---------- иконки (app.css) ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor;
       -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-bell { --icon: var(--ic-bell); }
  .i-x { --icon: var(--ic-x); }
  .i-chev-down { --icon: var(--ic-chev-down); }
  .i-alert { --icon: var(--ic-alert); }
  .i-check { --icon: var(--ic-check); }
  .i-activity { --icon: var(--ic-activity); }
  .i-play { --icon: var(--ic-play); }

  /* ---------- кнопки (app.css) ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px;
         border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans);
         font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer;
         transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out),
                     color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled], .is-disabled { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- страница S8 (08-notifications.css) ---------- */
  .notif-page {
    height: 100%; /* макет: min-height 100vh - панель живёт в слоте, а не в окне */
    overflow: auto;
    padding: 32px 24px;
    background: var(--bg);
    color: var(--text);
  }
  .notif-wrap { width: 100%; max-width: 1100px; margin: 0 auto; }
  .notif-page-head { display: flex; flex-direction: column; gap: 4px; margin-bottom: 24px; }
  .notif-page-head h1 { color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .notif-page-head p { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .eyebrow { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600;
             letter-spacing: 0.08em; text-transform: uppercase; }
  .notif-grid { display: grid; grid-template-columns: minmax(0, 1fr) 360px; align-items: start; gap: 48px; }
  .spec-col { min-width: 0; }
  .spec-label { margin-bottom: 8px; color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small);
                font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .spec-label:not(:first-child) { margin-top: 20px; }

  /* ---------- чат-строка (08-notifications.css) ---------- */
  .chat-surface { overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); }
  .chat-line { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px;
               font-size: var(--fs-body); line-height: var(--lh-body); }
  .chat-line + .chat-line { border-top: 1px solid var(--border); }
  .chat-line .i { --sz: 16px; flex: none; }
  .chat-line.is-success { color: var(--success-ink); }
  .chat-line.is-warning { color: var(--warning-ink); }
  /* дополнено к макету: тона уведомлений danger/accent тоже красят строку */
  .chat-line.is-danger { color: var(--danger-ink); }
  .chat-line.is-accent { color: var(--accent-ink); }

  .notif-col { display: flex; flex-direction: column; gap: 20px; min-width: 0; }

  @media (max-width: 960px) {
    .notif-grid { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  }

  /* ---------- центр уведомлений (app.css) ---------- */
  .notif-center { width: 360px; max-width: 100%; overflow: hidden; background: var(--surface);
                   border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-toast); }
  .notif-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 44px;
                padding: 0 8px 0 14px; border-bottom: 1px solid var(--border); }
  .notif-title { font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .notif-readall { display: inline-flex; align-items: center; height: 28px; padding: 0 8px; border-radius: var(--r-icon);
                   color: var(--accent-ink); font-size: var(--fs-small); line-height: var(--lh-small);
                   transition: background var(--dur-fast) var(--ease-out); }
  .notif-readall:hover { background: var(--accent-soft); }
  .notif-readall[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }
  .notif-filter { display: flex; align-items: center; gap: 4px; padding: 6px 10px; border-bottom: 1px solid var(--border); }
  .notif-filter-btn { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: var(--r-pill);
                      color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .notif-filter-btn:hover { background: var(--surface-2); color: var(--text); }
  .notif-filter-btn.is-active { background: var(--accent-soft); color: var(--accent-ink); }
  .notif-all { display: flex; align-items: center; justify-content: center; min-height: 36px; padding: 0 14px;
               border-top: 1px solid var(--border); color: var(--accent-ink);
               font-size: var(--fs-small); line-height: var(--lh-small); }
  .notif-all:hover { background: var(--accent-soft); }
  .notif-list { display: flex; flex-direction: column; padding: 4px; }
  .notif-item { position: relative; display: flex; align-items: flex-start; gap: 10px; width: 100%;
                padding: 8px 10px; border-radius: var(--r-card); background: transparent; text-align: left;
                transition: background var(--dur-fast) var(--ease-out); }
  .notif-item:hover { background: var(--bg); }
  .notif-item[disabled] { opacity: 0.55; cursor: progress; }
  .notif-icon { display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: 50%;
                background: var(--surface-2); color: var(--text-muted); }
  .notif-icon .i { --sz: 14px; }
  .notif-icon.is-danger { background: var(--danger-soft); color: var(--danger); }
  .notif-icon.is-warning { background: var(--warning-soft); color: var(--warning); }
  .notif-icon.is-success { background: var(--success-soft); color: var(--success); }
  .notif-icon.is-accent { background: var(--accent-soft); color: var(--accent-ink); }
  .notif-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; padding-right: 12px; }
  .notif-text { font-size: var(--fs-small); line-height: var(--lh-small); color: var(--text); }
  .notif-time { font-size: var(--fs-micro); line-height: var(--lh-micro); color: var(--text-muted); }
  .notif-dot { position: absolute; top: 14px; right: 10px; width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }

  /* ---------- колокол (components.css) ---------- */
  .notif-bell { position: relative; display: inline-flex; }
  .app-bell { position: relative; display: grid; place-items: center; width: 28px; height: 28px;
              border-radius: var(--r-icon); color: var(--text-muted);
              transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .app-bell:hover { background: var(--surface-2); color: var(--text); }
  .app-bell .i-bell { --sz: 18px; }
  .app-bell-count { position: absolute; top: -4px; right: -4px; display: grid; place-items: center; min-width: 16px;
                    height: 16px; padding: 0 4px; border: 2px solid var(--surface); border-radius: var(--r-pill);
                    background: var(--accent-fill); color: var(--accent-contrast); font-size: var(--fs-micro);
                    line-height: 1; font-weight: 600; }
  .notif-pop { position: absolute; top: calc(100% + 8px); right: 0; z-index: 100; }

  /* ---------- тост (app.css) ---------- */
  .toast { position: relative; display: flex; flex-direction: column; gap: 8px; width: 360px; max-width: 100%;
           padding: 12px 12px 10px 14px; border: 1px solid var(--border); border-left: 4px solid var(--tone, var(--accent));
           border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-toast); color: var(--text); }
  .toast--danger { --tone: var(--danger); }
  .toast--warning { --tone: var(--warning); }
  .toast--success { --tone: var(--success); }
  .toast--accent { --tone: var(--accent); }
  .toast-head { display: flex; align-items: flex-start; gap: 8px; padding-right: 24px; }
  .toast-icon { --sz: 18px; margin-top: 1px; color: var(--tone, var(--accent)); }
  .toast-title { font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .toast-count { margin-left: 6px; color: var(--text-muted); font-size: var(--fs-micro); font-weight: 500; }
  .toast-close { position: absolute; top: 8px; right: 8px; width: 24px; height: 24px; display: grid; place-items: center;
                 border-radius: var(--r-icon); color: var(--text-muted); }
  .toast-close:hover { background: var(--surface-2); color: var(--text); }
  .toast-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .toast-text { flex: 1 1 160px; min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
                overflow: hidden; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .toast-actions { display: flex; align-items: center; gap: 2px; flex: none; }
  .toast-actions .btn { height: 28px; padding: 0 8px; border-radius: var(--r-icon); font-size: var(--fs-small); line-height: var(--lh-small); }
  .toast-actions .btn-accent { color: var(--accent-ink); }

  /* ---------- стек тостов (app.css + слой для каркаса) ---------- */
  .toast-layer { position: fixed; right: 16px; bottom: 16px; z-index: 120; display: flex; justify-content: flex-end;
                 max-width: calc(100vw - 32px); pointer-events: none; }
  .toast-stack { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: 100%; }
  .toast-stack .toast { pointer-events: auto; animation: notif-toast-in var(--dur-toast) var(--ease-out); }
  @keyframes notif-toast-in {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }

  /* ---------- дополнено: подсказки, матрица, звук, состояния ---------- */
  .notif-hint { padding: 4px 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .notif-hint.is-error { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 10px;
                          border-radius: var(--r-card); background: var(--danger-soft); color: var(--danger-ink); }
  .notif-matrix { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .notif-matrix th { padding: 4px 6px; color: var(--text-muted); font-weight: 600; text-align: left; }
  .notif-matrix th:not(:first-child) { width: 44px; text-align: center; }
  .notif-matrix td { padding: 5px 6px; border-top: 1px solid var(--border); vertical-align: middle; }
  .notif-matrix td:not(:first-child) { text-align: center; }
  .notif-matrix td.notif-matrix-action { width: 92px; text-align: right; }
  .notif-matrix input[type="checkbox"] { accent-color: var(--accent); }
  .notif-sound { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 12px; }
  .notif-sound .field { flex: 1 1 150px; min-width: 0; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field-label { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .select-wrap { position: relative; }
  .select { width: 100%; height: 32px; padding: 0 28px 0 10px; border: 1px solid var(--border); border-radius: var(--r-card);
            background: var(--surface); color: var(--text); font-size: var(--fs-small); appearance: none; }
  .select-wrap .i-chev-down { position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
                              color: var(--text-muted); pointer-events: none; }
  input[type="range"] { width: 100%; accent-color: var(--accent); }
  .notif-state { height: auto; min-height: 220px; padding: 12px; overflow: visible; background: transparent; gap: 8px; }
  .notif-state .state-body { padding: 12px 0; }
  .orch-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
                          clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
}
`
