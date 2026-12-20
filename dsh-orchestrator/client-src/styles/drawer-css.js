// S3 drawer CSS строкой: сборка esbuild и node:test не умеют импорт .css.
import { STATUS_TOGGLE_CSS } from './components-css.js'

export default `/* S3 · Drawer карточки - стили страницы 03-card-drawer макета
   provisions/orchestrator-panel-app (app.css + card.css, перенесены 1:1).
   Все селекторы скоупятся корнем .orch-card-drawer: панель не красит чужой DSH UI.
   Токены (--bg, --surface, --accent, ...) приходят от .orch-panel-root в shell.jsx. */

@keyframes st-spin { to { transform: rotate(360deg); } }
@keyframes st-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.9); }
}
@keyframes st-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}
@keyframes st-sway {
  0%, 100% { transform: rotate(-8deg); }
  50% { transform: rotate(8deg); }
}
@keyframes st-shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-2px); }
  40% { transform: translateX(2px); }
  60% { transform: translateX(-1px); }
  80% { transform: translateX(1px); }
}

/* Раскрытие центральной карточки: только opacity и transform - без дёрганья лейаута. */
@keyframes card-drawer-open {
  from { opacity: 0; transform: translateY(16px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes card-drawer-backdrop-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@scope (.orch-card-drawer) {
  /* ---------- иконки (набор drawer'а) ---------- */
  :scope {
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-arrow-left: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12H5M11 18l-6-6 6-6'/%3E%3C/svg%3E");
    --ic-arrow-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");
    --ic-commit: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='3.5'/%3E%3Cpath d='M2 12h6.5M15.5 12H22'/%3E%3C/svg%3E");
    --ic-message: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z'/%3E%3C/svg%3E");
    --ic-upload: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 16V4M7 9l5-5 5 5M4 20h16'/%3E%3C/svg%3E");
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-key: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='15' r='4'/%3E%3Cpath d='M11 12l9-9M17 4l3 3M14 7l2 2'/%3E%3C/svg%3E");
    --ic-layers: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E");
    --ic-link: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2'/%3E%3Cpath d='M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2'/%3E%3C/svg%3E");
    --ic-sliders: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 7h9M17 7h3M4 17h3M11 17h9'/%3E%3Ccircle cx='15' cy='7' r='2'/%3E%3Ccircle cx='7' cy='17' r='2'/%3E%3C/svg%3E");
    --ic-journal: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M8 6h12M8 12h12M8 18h12'/%3E%3Ccircle cx='4' cy='6' r='1'/%3E%3Ccircle cx='4' cy='12' r='1'/%3E%3Ccircle cx='4' cy='18' r='1'/%3E%3C/svg%3E");
    --ic-pause: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M9 5v14M15 5v14'/%3E%3C/svg%3E");
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  a { color: inherit; text-decoration: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select, textarea { font: inherit; color: inherit; }
  img, svg { display: block; }

  .sr-only {
    position: absolute !important;
    width: 1px; height: 1px;
    padding: 0; margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* ---------- иконки-маски ---------- */
  .i {
    --sz: 16px;
    display: inline-block;
    width: var(--sz);
    height: var(--sz);
    flex: none;
    background-color: currentColor;
    -webkit-mask: var(--icon) center / contain no-repeat;
    mask: var(--icon) center / contain no-repeat;
  }
  .i-x { --icon: var(--ic-x); }
  .i-plus { --icon: var(--ic-plus); }
  .i-arrow-left { --icon: var(--ic-arrow-left); }
  .i-arrow-right { --icon: var(--ic-arrow-right); }
  .i-lock { --icon: var(--ic-lock); }
  .i-clock { --icon: var(--ic-clock); }
  .i-check { --icon: var(--ic-check); }
  .i-alert { --icon: var(--ic-alert); }
  .i-play { --icon: var(--ic-play); }
  .i-commit { --icon: var(--ic-commit); }
  .i-message { --icon: var(--ic-message); }
  .i-upload { --icon: var(--ic-upload); }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-key { --icon: var(--ic-key); }
  .i-layers { --icon: var(--ic-layers); }
  .i-link { --icon: var(--ic-link); }
  .i-sliders { --icon: var(--ic-sliders); }
  .i-journal { --icon: var(--ic-journal); }
  .i-pause { --icon: var(--ic-pause); }

  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }
  .muted { color: var(--text-muted); }
  .truncate { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .link { color: var(--accent-ink); font-weight: 500; text-decoration: none; }
  .link:hover { text-decoration: underline; text-underline-offset: 2px; }
  .code {
    display: inline-block;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--surface-2);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 18px;
  }

  /* ---------- кнопки ---------- */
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
    transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);
  }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-ghost-danger { border-color: transparent; background: transparent; color: var(--danger-ink); }
  .btn-ghost-danger:hover { border-color: transparent; background: var(--danger-soft); color: var(--danger-ink); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled], .is-disabled { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .btn-icon {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border: 1px solid transparent;
    border-radius: var(--r-icon);
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);
  }
  .btn-icon .i { --sz: 16px; }
  .btn-icon:hover { background: var(--surface-2); color: var(--text); }
  .btn-icon:active { transform: scale(0.92); }

  /* ---------- чипы, бейджи, аватары ---------- */
  .c-badge {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--r-chip);
    background: var(--surface-2);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: var(--fs-micro);
    line-height: 1;
    font-weight: 600;
    white-space: nowrap;
  }
  .type-chip {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 6px;
    border-radius: var(--r-chip);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 600;
    letter-spacing: 0.01em;
    white-space: nowrap;
  }
  .type-chip[data-type="feat"] { background: var(--type-feat-bg); color: var(--type-feat-ink); }
  .type-chip[data-type="bug"] { background: var(--type-bug-bg); color: var(--type-bug-ink); }
  .type-chip[data-type="process"] { background: var(--type-process-bg); color: var(--type-process-ink); }
  .type-chip[data-type="ci"] { background: var(--type-ci-bg); color: var(--type-ci-ink); }
  .type-chip[data-type="docs"] { background: var(--type-docs-bg); color: var(--type-docs-ink); }
  .type-chip[data-type="tech"] { background: var(--type-tech-bg); color: var(--type-tech-ink); }

  .crit {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 600;
    color: var(--text);
    white-space: nowrap;
  }
  .crit-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--crit-p3); }
  .crit-dot[data-priority="P0"] { background: var(--crit-p0); }
  .crit-dot[data-priority="P1"] { background: var(--crit-p1); }
  .crit-dot[data-priority="P2"] { background: var(--crit-p2); }
  .crit-dot[data-priority="P3"] { background: var(--crit-p3); }

  .tag {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border: 1px solid var(--border);
    border-radius: var(--r-chip);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    white-space: nowrap;
  }

  .av {
    display: inline-grid;
    place-items: center;
    width: var(--av, 28px);
    height: var(--av, 28px);
    flex: none;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text);
    font-size: var(--fs-micro);
    line-height: 1;
    font-weight: 600;
    user-select: none;
  }
  .av--accent { background: var(--accent-soft); color: var(--accent-ink); }
  .av-ring {
    display: inline-grid;
    place-items: center;
    width: var(--av, 28px);
    height: var(--av, 28px);
    flex: none;
    border-radius: 50%;
    background: conic-gradient(var(--accent) 0 70%, var(--surface-2) 70% 100%);
  }
  .av-ring > .av { width: calc(var(--av, 28px) - 4px); height: calc(var(--av, 28px) - 4px); }
  .av-ring.is-running { animation: st-pulse var(--dur-pulse) ease-in-out infinite; }

  /* ---------- статусные иконки ---------- */
  .status-i { --sz: 14px; }
  .status-i--lg { --sz: 20px; }
  ${STATUS_TOGGLE_CSS}
  .status-i[data-status="running"] { --icon: var(--ic-refresh); color: var(--st-running); animation: st-spin 1.4s linear infinite; transform-origin: center; }
  .status-i[data-status="suspended"] { --icon: var(--ic-pause); color: var(--st-suspended); }
  .status-i[data-status="blocked"] { --icon: var(--ic-lock); color: var(--st-blocked); animation: st-sway var(--dur-sway) ease-in-out infinite; }
  .status-i[data-status="waiting"] { --icon: var(--ic-clock); color: var(--st-waiting); animation: st-breathe var(--dur-breathe) ease-in-out infinite; }
  .status-i[data-status="done"] { --icon: var(--ic-check); color: var(--st-done); }
  .status-i[data-status="failed"] { --icon: var(--ic-x); color: var(--st-failed); animation: st-shake 320ms ease-out 1; }

  /* ---------- переключатель ---------- */
  .switch {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--text);
    cursor: pointer;
    user-select: none;
  }
  .switch > input { position: absolute; width: 1px; height: 1px; opacity: 0; margin: 0; }
  .switch-track {
    position: relative;
    flex: none;
    width: 36px;
    height: 20px;
    border: 1px solid var(--border);
    border-radius: var(--r-pill);
    background: var(--surface-2);
    transition: background var(--dur-switch) var(--ease-out), border-color var(--dur-switch) var(--ease-out);
  }
  .switch-track::after {
    content: "";
    position: absolute;
    top: 1px;
    left: 1px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--switch-knob);
    box-shadow: var(--shadow-sm);
    transition: transform var(--dur-switch) var(--ease-spring);
  }
  .switch > input:checked + .switch-track { border-color: var(--accent); background: var(--accent); }
  .switch > input:checked + .switch-track::after { transform: translateX(16px); }
  .switch > input:focus-visible + .switch-track { outline: 2px solid var(--accent); outline-offset: 2px; }
  .switch > input:disabled + .switch-track { opacity: 0.4; }

  /* ---------- заметки ---------- */
  .notice {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--r-card);
    background: var(--surface-2);
    color: var(--text);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
  .notice .i { --sz: 16px; margin-top: 0; flex: none; }
  .notice .btn { margin-left: auto; flex: none; }
  .notice--danger { background: var(--danger-soft); color: var(--danger-ink); }

  /* ---------- overlay и drawer ---------- */
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: var(--overlay);
    animation: card-drawer-backdrop-in var(--dur-backdrop) var(--ease-out);
  }

  /* Центр экрана: fixed + inset 0 + margin auto центрирует по обеим осям,
     min() ограничивает размер вьюпортом с отступами. */
  .drawer {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    width: min(1100px, calc(100vw - 64px));
    height: min(900px, calc(100vh - 48px));
    height: min(900px, calc(100dvh - 48px));
    margin: auto;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-drawer);
    box-shadow: var(--shadow-modal);
    animation: card-drawer-open var(--dur-drawer) var(--ease-drawer);
  }
  .drawer:focus { outline: none; }

  .drawer-head { position: relative; flex: none; padding: 16px 20px 0 24px; }
  .drawer-close { position: absolute; top: 14px; right: 14px; }
  .drawer-top {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 28px;
    padding-right: 34px;
  }
  .drawer-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }
  .drawer-title {
    max-width: 90ch;
    margin-top: 10px;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    font-size: var(--fs-h2);
    line-height: var(--lh-h2);
    font-weight: 600;
    text-wrap: balance;
  }

  .drawer-meta {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 10px 16px;
    margin-top: 12px;
    padding: 12px 0;
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
  }
  .meta-item { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .meta-label { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .meta-value { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .meta-value .mono { font-size: var(--fs-small); line-height: var(--lh-small); }
  .meta-value .link { display: inline-flex; align-items: center; min-height: 24px; max-width: 100%; }
  .meta-value .truncate { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta-value--stack { flex-direction: column; align-items: flex-start; gap: 4px; }
  .agent-identity { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .agent-live {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 20px;
    padding: 1px 6px;
    overflow: hidden;
    border-radius: var(--r-chip);
    background: var(--surface-2);
    color: var(--text-dim);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .agent-live-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--success); }
  .meta-value .av-ring, .meta-value .av { --av: 22px; }
  .meta-tags { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .meta-tags .meta-label { margin-right: 2px; }
  .nav-pair { display: inline-flex; align-items: center; gap: 2px; }
  .nav-pair .btn-icon { width: 24px; height: 24px; }
  .nav-pair .btn-icon .i { --sz: 14px; }

  .drawer-tabs {
    display: flex;
    align-items: stretch;
    gap: 18px;
    height: 40px;
    margin-top: 14px;
    border-bottom: 1px solid var(--border);
  }
  .drawer-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 40px;
    margin-bottom: -1px;
    border-bottom: 2px solid transparent;
    color: var(--text-muted);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
    white-space: nowrap;
    transition: color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
  }
  .drawer-tab:hover { color: var(--text); }
  .tab-dirty { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--warning); }
  .tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 16px;
    margin-left: 6px;
    padding: 0 5px;
    border-radius: var(--r-pill);
    background: var(--surface-2);
    color: var(--text-dim);
    font-size: var(--fs-micro);
    line-height: 1;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  [data-state="description"] .drawer-tab[data-tab="description"],
  [data-state="comments"] .drawer-tab[data-tab="comments"],
  [data-state="brief"] .drawer-tab[data-tab="brief"],
  [data-state="history"] .drawer-tab[data-tab="history"],
  [data-state="attachments"] .drawer-tab[data-tab="attachments"],
  [data-state="attachments-empty"] .drawer-tab[data-tab="attachments"],
  [data-state="measures"] .drawer-tab[data-tab="measures"] {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 500;
  }

  .drawer-body {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 16px 24px 20px;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  .drawer-pane { display: none; }
  [data-state="description"] .pane-description,
  [data-state="comments"] .pane-comments,
  [data-state="brief"] .pane-brief,
  [data-state="history"] .pane-history,
  [data-state="attachments"] .pane-attachments,
  [data-state="attachments-empty"] .pane-attachments,
  [data-state="measures"] .pane-measures { display: block; }

  /* ---------- шапка панели: card.css ---------- */
  .pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }

  .pane-title {
    color: var(--text-dim);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  [data-state="comments"] .drawer-body { display: flex; flex-direction: column; overflow: hidden; }
  [data-state="comments"] .pane-comments { display: flex; flex: 1; flex-direction: column; min-height: 0; }
  [data-state="comments"] .comment-list {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    padding-right: 2px;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  [data-state="comments"] .composer { flex: none; margin-top: 10px; }

  .drawer-loading {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 24px 0;
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
  .drawer-loading .i { animation: st-spin 1.4s linear infinite; }

  .drawer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    min-height: 64px;
    padding: 12px 24px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  .drawer-foot-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .foot-error { max-width: 40ch; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .empty-note { padding: 8px 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- markdown-редактор ---------- */
  .md-editor {
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--surface);
    transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
  }
  .md-editor:focus-within { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .md-toolbar {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 36px;
    padding: 0 6px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
  }
  .md-btn {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: var(--r-icon);
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--fs-small);
    line-height: 1;
    font-weight: 600;
  }
  .md-btn .i { --sz: 14px; }
  .md-btn:hover { background: var(--surface-2); color: var(--text); }
  .md-hint { margin-left: auto; padding-right: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .md-reset {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    margin-left: 6px;
    padding: 0 8px;
    border-radius: var(--r-icon);
    color: var(--text-muted);
    font-family: inherit;
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    font-weight: 500;
  }
  .md-reset:hover { background: var(--surface-2); color: var(--text); }
  .md-reset .i { --sz: 13px; }
  .md-reset[disabled] { opacity: 0.4; pointer-events: none; }
  .md-save { margin-left: 6px; height: 28px; padding: 0 9px; font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .md-save .i { --sz: 12px; }
  .md-area {
    display: block;
    width: 100%;
    height: clamp(220px, 44vh, 560px);
    min-height: 220px;
    padding: 10px 12px;
    border: 0;
    outline: 0;
    resize: vertical;
    background: var(--surface);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: var(--fs-mono);
    line-height: 20px;
  }

  .save-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .save-state { display: inline-flex; align-items: center; gap: 5px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .save-state .i { --sz: 14px; }
  .save-state.is-dirty { color: var(--warning-ink); }

  /* ---------- комментарии ---------- */
  .comment { display: flex; align-items: flex-start; gap: 10px; padding: 14px 0; border-bottom: 1px solid var(--border); }
  .comment:first-child { padding-top: 0; }
  .comment-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .comment-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .comment-author { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .comment-time { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .comment-required {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border-radius: var(--r-chip);
    background: var(--warning-soft);
    color: var(--warning-ink);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 500;
    white-space: nowrap;
  }
  .comment-read { margin-left: auto; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .comment-text { max-width: 65ch; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); white-space: pre-wrap; overflow-wrap: anywhere; }
  .comment-acked { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; margin-top: 6px; color: var(--success); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .comment-acked .i { --sz: 14px; }
  .ack-btn { align-self: flex-start; height: 24px; margin-top: 4px; padding: 0 6px; font-size: var(--fs-micro); }
  .ack-btn .i { --sz: 14px; }

  .composer { margin-top: 14px; padding: 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .composer-label { display: block; margin-bottom: 6px; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .composer-area {
    display: block;
    width: 100%;
    min-height: 56px;
    padding: 8px 10px;
    resize: none;
    border: 1px solid var(--border);
    border-radius: var(--r-icon);
    outline: 0;
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
  }
  .composer-area::placeholder { color: var(--text-muted); }
  .composer-area:focus { border-color: var(--accent); box-shadow: var(--focus-ring); }
  .composer-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .composer-count { margin-left: auto; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .composer-count.is-over { color: var(--danger); }

  /* ---------- история ---------- */
  .history-hint { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .history-hint .i { --sz: 12px; }
  .timeline { display: flex; flex-direction: column; }
  .timeline-item { position: relative; display: flex; gap: 10px; padding-bottom: 16px; }
  .timeline-item:last-child { padding-bottom: 0; }
  .timeline-item:not(:last-child)::before {
    content: "";
    position: absolute;
    top: 28px;
    bottom: 0;
    left: 14px;
    width: 1px;
    background: var(--border);
  }
  .timeline-icon {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-muted);
  }
  .timeline-icon .i { --sz: 14px; }
  .timeline-item.t-ok .timeline-icon { background: var(--success-soft); color: var(--success); }
  .timeline-item.t-accent .timeline-icon { background: var(--accent-soft); color: var(--accent-ink); }
  .timeline-item.t-warn .timeline-icon { background: var(--warning-soft); color: var(--warning); }
  .timeline-item.t-danger .timeline-icon { background: var(--danger-soft); color: var(--danger); }
  .timeline-body { min-width: 0; padding-top: 3px; display: flex; flex-direction: column; gap: 2px; }
  .timeline-text { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); }
  .timeline-time { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .card-event-chip {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 6px;
    margin-right: 8px;
    border-radius: var(--r-chip);
    background: var(--surface-2);
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 600;
  }
  .card-event-payload { color: var(--text-muted); overflow-wrap: anywhere; }

  /* ---------- бриф ---------- */
  .brief-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
  .brief-version-label { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .brief-version {
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: var(--r-icon);
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
  .brief-version:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .brief-hash { color: var(--text-muted); }
  .brief-copy { margin-left: auto; }
  .brief-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 8px;
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
  }
  .brief-current {
    padding: 1px 6px;
    border-radius: var(--r-chip);
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-weight: 500;
  }
  .brief-notice { margin-bottom: 8px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .brief-text {
    margin: 0;
    max-height: 52vh;
    overflow: auto;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: var(--fs-mono);
    line-height: 20px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* ---------- замеры ---------- */
  .measure-count {
    padding: 0 6px;
    border-radius: var(--r-pill);
    background: var(--surface-2);
    color: var(--text-dim);
    font-size: var(--fs-micro);
    line-height: 1.6;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .measure-list { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .measure-item {
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--bg);
  }
  .measure-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .measure-agent { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .measure-model { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .measure-status {
    margin-left: auto;
    padding: 1px 6px;
    border-radius: var(--r-chip);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    font-weight: 500;
    white-space: nowrap;
  }
  .measure-status--open { background: var(--accent-soft); color: var(--accent-ink); }
  .measure-status--closed { background: var(--surface-2); color: var(--text-muted); }
  .measure-meta {
    display: flex;
    align-items: center;
    gap: 4px 10px;
    flex-wrap: wrap;
    margin-top: 6px;
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
  }
  .measure-stages { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; padding: 0; list-style: none; }
  .measure-stage {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 7px;
    border-radius: var(--r-chip);
    background: var(--surface-2);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
  }
  .measure-stage-name { color: var(--text); font-weight: 500; }
  .measure-stage-time { color: var(--text-muted); font-variant-numeric: tabular-nums; }

  /* ---------- вложения ---------- */
  .attach-filled { display: none; }
  [data-state="attachments"] .attach-filled { display: block; }
  .attach-empty {
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 240px;
    padding: 28px 16px;
    border: 1px dashed var(--border-strong);
    border-radius: var(--r-card);
    background: var(--bg);
    text-align: center;
  }
  [data-state="attachments-empty"] .attach-empty { display: flex; }
  .attach-empty .i-upload { --sz: 26px; color: var(--text-muted); }
  .attach-empty-title { font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; }
  .attach-empty-text { max-width: 40ch; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .attach-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
  .attach-count { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .attach-grid { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  .thumb { position: relative; width: 96px; height: 96px; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); cursor: zoom-in; }
  .thumb-open { display: block; width: 100%; height: 100%; }
  .thumb img { width: 100%; height: 100%; object-fit: cover; }
  .thumb-remove {
    position: absolute;
    top: 4px;
    right: 4px;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 1px solid var(--border);
    border-radius: var(--r-icon);
    background: var(--surface);
    color: var(--text-muted);
    cursor: pointer;
  }
  .thumb-remove .i { --sz: 12px; }
  .thumb-remove:hover { color: var(--text); }
  .dropzone {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 96px;
    padding: 12px;
    border: 1px dashed var(--border-strong);
    border-radius: var(--r-card);
    background: var(--bg);
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    text-align: center;
    cursor: pointer;
    transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
  }
  .dropzone:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .dropzone.is-drag { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  .dropzone .i { --sz: 20px; margin-bottom: 2px; }
  .dropzone strong { color: var(--text); font-weight: 500; }
  .dropzone.is-drag strong { color: var(--accent-ink); }
  .attach-limit { margin-top: 8px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- просмотр вложения ---------- */
  .card-lightbox {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: grid;
    place-items: center;
    padding: 32px;
    background: rgba(0, 0, 0, 0.72);
  }
  .card-lightbox-close { position: absolute; top: 16px; right: 16px; color: #fff; background: rgba(255, 255, 255, 0.12); }
  .card-lightbox-close:hover { background: rgba(255, 255, 255, 0.24); color: #fff; }
  .card-lightbox-figure { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 100%; max-height: 100%; }
  .card-lightbox-media {
    display: grid;
    place-items: center;
    max-width: min(1000px, 90vw);
    max-height: 78vh;
    overflow: hidden;
    border-radius: var(--r-card);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }
  .card-lightbox-media img { max-width: 100%; max-height: 78vh; object-fit: contain; }
  .card-lightbox-caption { color: #fff; font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- подтверждения ---------- */
  .card-modal {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: grid;
    place-items: center;
    padding: 24px;
    background: var(--overlay);
  }
  .card-modal-card {
    width: min(440px, 100%);
    padding: 20px;
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    background: var(--surface);
    box-shadow: var(--shadow-modal);
  }
  .card-modal-title { font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .card-modal-text { margin-top: 8px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .card-modal-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 16px; }

  /* ---------- шапка карточки: правки S3 поверх общих ---------- */
  .card-drawer .drawer-head { padding-top: 14px; }
  .card-drawer .agent-live { align-items: center; overflow: visible; white-space: normal; text-overflow: clip; }
  .card-drawer .drawer-meta { gap: 8px 16px; margin-top: 10px; padding: 10px 0; }
  .card-drawer .comment { padding: 8px 0; }
  .card-drawer .composer { padding: 8px; }
  .card-drawer .composer-label { display: none; }
  .card-drawer .composer-area { min-height: 44px; }
  .card-drawer .composer-row { margin-top: 6px; }

  /* ---------- узкий экран: карточка почти на весь вьюпорт ---------- */
  @media (max-width: 760px) {
    .drawer {
      width: calc(100vw - 16px);
      height: calc(100vh - 16px);
      height: calc(100dvh - 16px);
      border-radius: var(--r-panel);
    }
    .drawer-head { padding: 14px 14px 0 16px; }
    .drawer-body { padding: 12px 16px 16px; }
    .drawer-foot { padding: 10px 16px; }
    .drawer-meta { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .drawer-tabs { gap: 12px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
    .drawer-tabs::-webkit-scrollbar { display: none; }
    .md-toolbar { height: auto; min-height: 36px; flex-wrap: wrap; padding: 4px 6px; }
    .md-hint { display: none; }
    .md-area { height: clamp(180px, 38vh, 420px); }
  }

  @media (max-width: 480px) {
    .drawer-meta { grid-template-columns: minmax(0, 1fr); }
    .drawer-foot { flex-wrap: wrap; }
  }

  /* Анимация раскрытия - украшение: при reduce показываем сразу конечное состояние. */
  @media (prefers-reduced-motion: reduce) {
    .drawer, .backdrop { animation: none; transition: none; }
  }
}
`
