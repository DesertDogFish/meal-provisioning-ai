window.__ModuleLoader__.load({id:'@local/dsh-orchestrator',factory(require){var module={exports:{}};var exports=module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client-src/entry.jsx
var entry_exports = {};
__export(entry_exports, {
  AppShell: () => AppShell,
  SidebarView: () => SidebarView,
  default: () => entry_default
});
module.exports = __toCommonJS(entry_exports);
var import_react36 = __toESM(require("react"), 1);

// client-src/shell.jsx
var import_react34 = __toESM(require("react"), 1);
var import_react35 = require("react");

// client-src/screens/board.jsx
var import_react4 = __toESM(require("react"), 1);

// client-src/screens/drawer.jsx
var import_react = __toESM(require("react"), 1);

// client-src/styles/drawer-css.js
var drawer_css_default = `/* S3 · Drawer карточки - стили страницы 03-card-drawer макета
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
  .backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }

  .drawer {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    width: 720px;
    max-width: 100vw;
    overflow: hidden;
    background: var(--surface);
    border-radius: var(--r-drawer) 0 0 var(--r-drawer);
    box-shadow: var(--shadow-drawer);
    transition: transform var(--dur-drawer) var(--ease-drawer);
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
    max-width: 64ch;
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
    grid-template-columns: repeat(3, minmax(0, 1fr));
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
    height: 200px;
    padding: 10px 12px;
    border: 0;
    outline: 0;
    resize: none;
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

  .card-backdrop { opacity: 1; }
  .card-drawer { transform: none; }

  @media (prefers-reduced-motion: reduce) {
    .card-backdrop, .card-drawer { transition: none; }
  }
}
`;

// client-src/styles/epic-frame-css.js
var epic_frame_css_default = `
  [data-epic="mint"] { --epic-color: var(--epic-mint); }
  [data-epic="blue"] { --epic-color: var(--epic-blue); }
  [data-epic="yellow"] { --epic-color: var(--epic-yellow); }
  [data-epic="pink"] { --epic-color: var(--epic-pink); }
  [data-epic="violet"] { --epic-color: var(--epic-violet); }
  [data-epic="orange"] { --epic-color: var(--epic-orange); }
  .task-card[data-epic] .task-card__surface { padding-right: 6px; border-width: 4px; border-color: var(--epic-color); }
  .task-card[data-epic] .tc-layer { border-color: var(--epic-color); }
  .task-card[data-epic][data-epic-role="child"] .task-card__surface { border-width: 3px; border-style: dashed; box-shadow: none; }
  .d1-epic-child-card[data-epic] { border-color: var(--epic-color); border-style: dashed; }
`;

// client-src/styles/epic-css.js
var epic_css_default = `@scope (.orch-epic) {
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
${epic_frame_css_default}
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
`;

// client-src/transport.js
var PANEL_BASE = "/api/orchestrator";
var NOT_CONNECTED = "NOT_CONNECTED";
var ToolError = class extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
};
var ROUTES = Object.freeze({
  board: Object.freeze({ method: "GET", path: "/board" }),
  card: Object.freeze({ method: "GET", path: "/card" }),
  brief: Object.freeze({ method: "GET", path: "/card/brief" }),
  briefs: Object.freeze({ method: "GET", path: "/card/briefs" }),
  measures: Object.freeze({ method: "GET", path: "/card/measures" }),
  change: Object.freeze({ method: "POST", path: "/card/change" }),
  settingsChange: Object.freeze({ method: "POST", path: "/settings/change" }),
  move: Object.freeze({ method: "POST", path: "/card/move" }),
  comment: Object.freeze({ method: "POST", path: "/card/comment" }),
  ack: Object.freeze({ method: "POST", path: "/card/ack" }),
  attach: Object.freeze({ method: "POST", path: "/card/attach" }),
  detach: Object.freeze({ method: "POST", path: "/card/detach" }),
  flowEvent: Object.freeze({ method: "POST", path: "/flow/event" }),
  metrics: Object.freeze({ method: "GET", path: "/metrics" }),
  journal: Object.freeze({ method: "GET", path: "/journal" }),
  settings: Object.freeze({ method: "GET", path: "/settings" }),
  soul: Object.freeze({ method: "GET", path: "/soul" }),
  soulInsert: Object.freeze({ method: "POST", path: "/soul/insert" }),
  soulRemove: Object.freeze({ method: "POST", path: "/soul/remove" }),
  soulSet: Object.freeze({ method: "POST", path: "/soul/set" }),
  soulRestore: Object.freeze({ method: "POST", path: "/soul/restore" }),
  // §5A.16: агенты, релизы, эксперименты и поиск - те же пути, что у PANEL_ROUTES хоста.
  agentStatus: Object.freeze({ method: "GET", path: "/agents" }),
  agentPing: Object.freeze({ method: "POST", path: "/agents/ping" }),
  agentStop: Object.freeze({ method: "POST", path: "/agents/stop" }),
  agentHandover: Object.freeze({ method: "POST", path: "/agents/handover" }),
  agentRetire: Object.freeze({ method: "POST", path: "/agents/retire" }),
  releaseList: Object.freeze({ method: "GET", path: "/releases" }),
  releaseShow: Object.freeze({ method: "GET", path: "/releases/show" }),
  releaseScope: Object.freeze({ method: "POST", path: "/releases/scope" }),
  releaseChecks: Object.freeze({ method: "POST", path: "/releases/checks" }),
  releasePush: Object.freeze({ method: "POST", path: "/releases/push" }),
  releaseBlock: Object.freeze({ method: "POST", path: "/releases/block" }),
  releaseCancel: Object.freeze({ method: "POST", path: "/releases/cancel" }),
  experimentList: Object.freeze({ method: "GET", path: "/experiments" }),
  experimentStart: Object.freeze({ method: "POST", path: "/experiments/start" }),
  experimentStop: Object.freeze({ method: "POST", path: "/experiments/stop" }),
  // S8: уведомления - те же имена, что ждёт экран (NOTIFICATION_ROUTES).
  notifications: Object.freeze({ method: "GET", path: "/notifications" }),
  notificationAck: Object.freeze({ method: "POST", path: "/notifications/ack" }),
  notificationsAck: Object.freeze({ method: "POST", path: "/notifications/ack-all" })
  // search не подключён: экран поиска (search.test.mjs) всё ещё ждёт NOT_CONNECTED, а тест вне среза.
});
function notConnected(tool) {
  return new ToolError(NOT_CONNECTED, "Инструмент «" + tool + "» не подключён к панели: у него нет роута " + PANEL_BASE);
}
function isNotConnected(error) {
  return error instanceof ToolError && error.code === NOT_CONNECTED;
}
function workspaceOf(location) {
  try {
    return new URLSearchParams(location?.search ?? "").get("workspaceId") ?? "";
  } catch {
    return "";
  }
}
function toQuery(args) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(args ?? {})) {
    if (value === void 0 || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(name, value.join(","));
      continue;
    }
    params.set(name, String(value));
  }
  return params;
}
function createTransport({ fetchImpl, baseUrl = PANEL_BASE, location = globalThis.location } = {}) {
  const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  function urlOf(route, args) {
    const params = toQuery(args);
    const workspace = workspaceOf(location);
    if (workspace) params.set("workspaceId", workspace);
    const query = params.toString();
    return baseUrl + route.path + (query ? "?" + query : "");
  }
  async function call(tool, args = {}) {
    const route = ROUTES[tool];
    if (route === void 0) throw notConnected(tool);
    const init = { method: route.method, credentials: "same-origin", headers: { accept: "application/json" } };
    if (route.method === "POST") {
      init.headers["content-type"] = "application/json";
      init.body = JSON.stringify(args ?? {});
    }
    let response;
    try {
      response = await doFetch(urlOf(route, route.method === "GET" ? args : {}), init);
    } catch (cause) {
      throw new ToolError("OFFLINE", "Нет связи с панелью оркестратора: " + (cause?.message ?? cause));
    }
    const text = await response.text();
    let value;
    try {
      value = text ? JSON.parse(text) : {};
    } catch {
      throw new ToolError("MALFORMED", "Ответ панели - не JSON (HTTP " + response.status + ")");
    }
    if (value?.ok === false) throw new ToolError(value.code ?? "ERROR", value.message ?? "Панель отказала без описания");
    if (!response.ok) throw new ToolError("HTTP_" + response.status, "Панель ответила HTTP " + response.status);
    return value;
  }
  return Object.freeze({
    call,
    board: () => call("board"),
    card: (id) => call("card", { id }),
    brief: (id) => call("brief", { id }),
    briefs: (id) => call("briefs", { id }),
    measures: (id) => call("measures", { id }),
    move: (params) => call("move", params),
    comment: (id, content) => call("comment", { id, content }),
    ack: (id, commentId) => call("ack", { id, commentId }),
    attach: (params) => call("attach", params),
    detach: (id, attachmentId) => call("detach", { id, attachmentId }),
    flowEvent: (params) => call("flowEvent", params),
    metrics: (params = {}) => call("metrics", params),
    experimentList: (params = {}) => call("experimentList", params),
    journal: (params = {}) => call("journal", params),
    settings: () => call("settings"),
    settingsChange: (params) => call("settingsChange", params),
    releases: () => call("releaseList"),
    releaseChecks: (params) => call("releaseChecks", params),
    releasePush: (params) => call("releasePush", params),
    releaseBlock: (params) => call("releaseBlock", params),
    soul: (role) => call("soul", { role }),
    notifications: (params = {}) => call("notifications", params),
    notificationAck: (id) => call("notificationAck", { id }),
    notificationsAck: () => call("notificationsAck")
  });
}

// client-src/ui-prefs.js
var UI_PREFS_KEY = "panel.ui";
var UI_PREFS_VERSION = 1;
var AGENT_STATUS_PREFS = Object.freeze(["all", "running", "idle", "stale", "dead", "retired"]);
var BOARD_FILTER_KEYS = Object.freeze(["column", "status", "type", "priority", "complexity", "agent", "tag"]);
var DEFAULT_UI_PREFS = Object.freeze({
  version: UI_PREFS_VERSION,
  collapsedColumns: Object.freeze({}),
  openEpics: Object.freeze({}),
  drawerTab: "description",
  agentsStatus: "all",
  boardFilters: Object.freeze({
    column: "",
    status: "",
    type: "",
    priority: "",
    complexity: "",
    agent: "",
    tag: ""
  }),
  boardSearch: ""
});
var UNSAFE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function flagsOf(value) {
  const result = {};
  if (!isPlainObject(value)) return result;
  for (const [key, flag] of Object.entries(value)) {
    if (flag === true && key && !UNSAFE_KEYS.has(key)) result[key] = true;
  }
  return result;
}
function emptyBoardFilters() {
  const filters = {};
  for (const key of BOARD_FILTER_KEYS) filters[key] = "";
  return filters;
}
function boardFiltersOf(value) {
  const filters = {};
  const source = isPlainObject(value) ? value : {};
  for (const key of BOARD_FILTER_KEYS) {
    filters[key] = typeof source[key] === "string" ? source[key] : "";
  }
  return filters;
}
function defaultUiPrefs() {
  return {
    version: UI_PREFS_VERSION,
    collapsedColumns: {},
    openEpics: {},
    drawerTab: DEFAULT_UI_PREFS.drawerTab,
    agentsStatus: DEFAULT_UI_PREFS.agentsStatus,
    boardFilters: emptyBoardFilters(),
    boardSearch: DEFAULT_UI_PREFS.boardSearch
  };
}
function sanitizeUiPrefs(value) {
  if (!isPlainObject(value) || value.version !== UI_PREFS_VERSION) return defaultUiPrefs();
  return {
    version: UI_PREFS_VERSION,
    collapsedColumns: flagsOf(value.collapsedColumns),
    openEpics: flagsOf(value.openEpics),
    drawerTab: typeof value.drawerTab === "string" && value.drawerTab ? value.drawerTab : DEFAULT_UI_PREFS.drawerTab,
    agentsStatus: AGENT_STATUS_PREFS.includes(value.agentsStatus) ? value.agentsStatus : DEFAULT_UI_PREFS.agentsStatus,
    boardFilters: boardFiltersOf(value.boardFilters),
    boardSearch: typeof value.boardSearch === "string" ? value.boardSearch : DEFAULT_UI_PREFS.boardSearch
  };
}
function readUiPrefs(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(UI_PREFS_KEY);
    if (!raw) return defaultUiPrefs();
    return sanitizeUiPrefs(JSON.parse(raw));
  } catch {
    return defaultUiPrefs();
  }
}
function writeUiPrefs(prefs, storage = defaultStorage()) {
  const clean = sanitizeUiPrefs(prefs);
  try {
    storage?.setItem(UI_PREFS_KEY, JSON.stringify(clean));
  } catch {
  }
  return clean;
}
function updateUiPrefs(updater, storage = defaultStorage()) {
  const current = readUiPrefs(storage);
  const next = updater(current);
  return writeUiPrefs(isPlainObject(next) ? next : current, storage);
}
function toggledFlag(flags, id) {
  const next = {};
  if (!id || UNSAFE_KEYS.has(id)) return next;
  for (const [key, value] of Object.entries(flags ?? {})) {
    if (key !== id && value === true && !UNSAFE_KEYS.has(key)) next[key] = true;
  }
  if (!flags?.[id]) next[id] = true;
  return next;
}

// client-src/screens/drawer.jsx
var CARD_TABS = Object.freeze([
  { id: "description", label: "Описание" },
  { id: "comments", label: "Комментарии" },
  { id: "brief", label: "Бриф" },
  { id: "history", label: "История" },
  { id: "attachments", label: "Вложения" },
  { id: "measures", label: "Замеры" }
]);
var ACTOR = "user";
var COMMENT_MAX = 2e3;
var ATTACHMENT_LIMIT = Object.freeze({ files: 10, bytes: 5 * 1024 * 1024 });
var ATTACHMENT_MIME = Object.freeze(["image/png", "image/jpeg", "image/webp", "image/gif"]);
var EMPTY_ATTACHMENTS_STATE = "attachments-empty";
var STATUS_LABELS = Object.freeze({
  running: "работает",
  suspended: "приостановлена",
  blocked: "заблокирована",
  waiting: "ждёт",
  done: "готово",
  failed: "сбой"
});
var EVENT_ICONS = Object.freeze({
  card_created: "i-plus",
  card_updated: "i-arrow-right",
  order_changed: "i-layers",
  comment_added: "i-message",
  comment_ack: "i-check",
  status_change: "i-clock",
  manual_move: "i-arrow-right",
  flow_transition: "i-arrow-right",
  settings_change: "i-sliders",
  attachment_added: "i-upload"
});
var MARKDOWN_WRAPS = Object.freeze({
  bold: ["**", "**", "текст"],
  italic: ["_", "_", "текст"],
  code: ["`", "`", "код"],
  link: ["[", "](https://)", "ссылка"]
});
function initials(name) {
  const parts = String(name ?? "").split(/[-_\s]+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}
function formatRelative(iso, now = Date.now()) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return String(iso ?? "");
  const minutes = Math.max(0, Math.round((now - time) / 6e4));
  if (minutes < 1) return "только что";
  if (minutes < 60) return minutes + " мин назад";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + " ч назад";
  const days = Math.round(hours / 24);
  if (days < 7) return days + " дн назад";
  return new Date(time).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function formatClock(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return String(iso ?? "");
  return new Date(time).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}
function formatDateTime(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return String(iso ?? "");
  return new Date(time).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function formatStageSeconds(sec) {
  const value = Number(sec);
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value < 60) return Math.round(value) + " с";
  return String(Math.round(value / 60 * 10) / 10).replace(".", ",") + " мин";
}
function formatSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",") + " МБ";
  return Math.max(1, Math.round(bytes / 1024)) + " КБ";
}
function eventTone(kind) {
  if (kind === "flow_transition" || kind === "manual_move" || kind === "card_created") return "t-accent";
  if (kind === "comment_ack") return "t-ok";
  if (kind === "status_change") return "t-warn";
  return "";
}
function inlineParts(text) {
  return String(text ?? "").split(/(\u0060[^\u0060]+\u0060|\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`")) return /* @__PURE__ */ import_react.default.createElement("span", { className: "code", key: index }, part.slice(1, -1));
    if (part.startsWith("**") && part.endsWith("**")) return /* @__PURE__ */ import_react.default.createElement("strong", { key: index }, part.slice(2, -2));
    return part;
  });
}
function fileProblem(file, count) {
  if (count >= ATTACHMENT_LIMIT.files) return "Не больше " + ATTACHMENT_LIMIT.files + " файлов на карточку";
  if (!ATTACHMENT_MIME.includes(file.type)) return "Только картинки: PNG, JPG, WEBP или GIF";
  if (file.size > ATTACHMENT_LIMIT.bytes) return "Файл больше 5 МБ";
  return null;
}
function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл «" + file.name + "»"));
    reader.onload = () => {
      const data = String(reader.result ?? "");
      const comma = data.indexOf(",");
      resolve(comma >= 0 ? data.slice(comma + 1) : data);
    };
    reader.readAsDataURL(file);
  });
}
function useAction() {
  const [state, setState] = (0, import_react.useState)({ pending: false, error: null });
  const run = (0, import_react.useCallback)(async (task) => {
    setState({ pending: true, error: null });
    try {
      const value = await task();
      setState({ pending: false, error: null });
      return value;
    } catch (error) {
      setState({ pending: false, error });
      return null;
    }
  }, []);
  return { pending: state.pending, error: state.error, run };
}
function useCard(cardId, transport) {
  const [state, setState] = (0, import_react.useState)({ status: "loading", card: null, error: null });
  const request = (0, import_react.useRef)(0);
  (0, import_react.useEffect)(() => {
    setState({ status: "loading", card: null, error: null });
  }, [cardId]);
  const reload = (0, import_react.useCallback)(async () => {
    const token = ++request.current;
    setState((prev) => ({ status: prev.card ? "ready" : "loading", card: prev.card, error: null }));
    try {
      const card = await transport.card(cardId);
      if (token === request.current) setState({ status: "ready", card, error: null });
    } catch (error) {
      if (token === request.current) setState((prev) => ({ status: prev.card ? "ready" : "error", card: prev.card, error }));
    }
  }, [cardId, transport]);
  (0, import_react.useEffect)(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);
  return { ...state, reload };
}
function ActionNotice({ error, message, onRetry }) {
  if (!error && !message) return null;
  const connected = error ? !isNotConnected(error) : true;
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "notice" + (connected ? " notice--danger" : ""), role: "alert" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i " + (connected ? "i-alert" : "i-lock"), "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, error ? error.message : message), connected && onRetry ? /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onRetry }, "Повторить") : null);
}
function NotConnected({ tool }) {
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "notice", role: "status" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, notConnected(tool).message));
}
function MetaItem({ label: label3, value }) {
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "meta-item" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-label" }, label3), /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-value" }, value));
}
function CardLink({ id, onOpenCard, children }) {
  if (!onOpenCard) return /* @__PURE__ */ import_react.default.createElement("span", { className: "link" }, children);
  return /* @__PURE__ */ import_react.default.createElement("button", { className: "link", type: "button", onClick: () => onOpenCard(id) }, children);
}
function MetaBlock({ card, onOpenCard }) {
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-meta" }, card.agent ? /* @__PURE__ */ import_react.default.createElement("div", { className: "meta-item" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-label" }, "Агент"), /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-value meta-value--stack" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "agent-identity" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "av-ring", "aria-hidden": "true" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "av" }, initials(card.agent))), /* @__PURE__ */ import_react.default.createElement("span", { className: "truncate" }, card.agent)), card.status ? /* @__PURE__ */ import_react.default.createElement("span", { className: "agent-live" }, STATUS_LABELS[card.status] ?? card.status) : null)) : null, card.model ? /* @__PURE__ */ import_react.default.createElement(MetaItem, { label: "Модель", value: card.model }) : null, card.release ? /* @__PURE__ */ import_react.default.createElement(MetaItem, { label: "Релиз", value: /* @__PURE__ */ import_react.default.createElement("span", { className: "mono" }, card.release) }) : null, card.parent ? /* @__PURE__ */ import_react.default.createElement(MetaItem, { label: "Родитель", value: /* @__PURE__ */ import_react.default.createElement(CardLink, { id: card.parent, onOpenCard }, /* @__PURE__ */ import_react.default.createElement("span", { className: "mono" }, card.parent)) }) : null, card.prev ? /* @__PURE__ */ import_react.default.createElement(MetaItem, { label: "Соседние", value: /* @__PURE__ */ import_react.default.createElement("span", { className: "nav-pair" }, /* @__PURE__ */ import_react.default.createElement(CardLink, { id: card.prev, onOpenCard }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-arrow-left", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", { className: "mono" }, card.prev))) }) : null, card.tags?.length ? /* @__PURE__ */ import_react.default.createElement("div", { className: "meta-tags" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-label" }, "Теги"), card.tags.map((tag) => /* @__PURE__ */ import_react.default.createElement("span", { className: "tag", key: tag }, tag))) : null);
}
function DrawerHead({ card, cardId, tab, dirty, onTab, onClose }) {
  const counts = {
    comments: card?.comments?.length ?? 0,
    attachments: card?.attachments?.length ?? 0
  };
  const onTabKeyDown = (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = CARD_TABS.findIndex((item) => item.id === tab);
    const next = CARD_TABS[(index + step + CARD_TABS.length) % CARD_TABS.length];
    onTab(next.id);
    document.getElementById("drawer-tab-" + next.id)?.focus();
  };
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-head" }, /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      className: "btn-icon drawer-close",
      type: "button",
      "aria-label": "Закрыть карточку",
      title: dirty ? "Есть несохранённые правки — при закрытии спросит подтверждение" : "Закрыть карточку",
      onClick: onClose
    },
    /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })
  ), /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-top" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "drawer-id" }, card?.id ?? cardId), card?.type ? /* @__PURE__ */ import_react.default.createElement("span", { className: "type-chip", "data-type": card.type }, card.type) : null, card?.priority ? /* @__PURE__ */ import_react.default.createElement("span", { className: "crit" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "crit-dot", "data-priority": card.priority, "aria-hidden": "true" }), card.priority) : null, card?.complexity ? /* @__PURE__ */ import_react.default.createElement("span", { className: "c-badge" }, "C", card.complexity) : null, card?.status ? /* @__PURE__ */ import_react.default.createElement(
    "i",
    {
      className: "i status-i status-i--lg",
      "data-status": card.status,
      role: "img",
      "aria-label": "Статус: " + (STATUS_LABELS[card.status] ?? card.status)
    }
  ) : null), /* @__PURE__ */ import_react.default.createElement("h1", { className: "drawer-title", id: "drawer-title" }, card?.title ?? "Загрузка карточки…"), card ? /* @__PURE__ */ import_react.default.createElement(MetaBlock, { card }) : null, /* @__PURE__ */ import_react.default.createElement("nav", { className: "drawer-tabs", role: "tablist", "aria-label": "Разделы карточки" }, CARD_TABS.map((item) => /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      key: item.id,
      id: "drawer-tab-" + item.id,
      className: "drawer-tab",
      type: "button",
      role: "tab",
      "data-tab": item.id,
      "aria-selected": tab === item.id,
      "aria-controls": "drawer-pane-" + item.id,
      tabIndex: tab === item.id ? 0 : -1,
      onClick: () => onTab(item.id),
      onKeyDown: onTabKeyDown
    },
    item.label,
    item.id === "description" && dirty ? /* @__PURE__ */ import_react.default.createElement("span", { className: "tab-dirty", role: "img", "aria-label": "Есть несохранённые правки" }) : null,
    counts[item.id] ? /* @__PURE__ */ import_react.default.createElement("span", { className: "tab-count" }, counts[item.id]) : null
  ))));
}
function DescriptionPane({ draft, dirty, pending, error, onDraft, onSave, onReset, extras }) {
  const areaRef = (0, import_react.useRef)(null);
  const pendingSelection = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => {
    const selection = pendingSelection.current;
    if (!selection || !areaRef.current) return;
    areaRef.current.focus();
    areaRef.current.setSelectionRange(selection[0], selection[1]);
    pendingSelection.current = null;
  });
  const applyWrap = (kind) => {
    const area = areaRef.current;
    if (!area) return;
    const [before, after, fallback] = MARKDOWN_WRAPS[kind];
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const text = draft.slice(start, end) || fallback;
    onDraft(draft.slice(0, start) + before + text + after + draft.slice(end));
    pendingSelection.current = [start + before.length, start + before.length + text.length];
  };
  const applyList = () => {
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart;
    const end = area.selectionEnd;
    const lineStart = draft.lastIndexOf("\n", start - 1) + 1;
    const prefixed = draft.slice(lineStart, end).split("\n").map((line) => "- " + line).join("\n");
    onDraft(draft.slice(0, lineStart) + prefixed + draft.slice(end));
    pendingSelection.current = [lineStart + prefixed.length, lineStart + prefixed.length];
  };
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-description",
      id: "drawer-pane-description",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-description",
      "aria-label": "Описание"
    },
    /* @__PURE__ */ import_react.default.createElement("div", { className: "md-editor" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "md-toolbar", role: "toolbar", "aria-label": "Форматирование Markdown" }, /* @__PURE__ */ import_react.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Жирный", onClick: () => applyWrap("bold") }, "B"), /* @__PURE__ */ import_react.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Курсив", onClick: () => applyWrap("italic") }, "I"), /* @__PURE__ */ import_react.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Код", onClick: () => applyWrap("code") }, "</>"), /* @__PURE__ */ import_react.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Список", onClick: applyList }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-journal", "aria-hidden": "true" })), /* @__PURE__ */ import_react.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Ссылка", onClick: () => applyWrap("link") }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-link", "aria-hidden": "true" })), /* @__PURE__ */ import_react.default.createElement("span", { className: "md-hint" }, "Markdown · ", draft.split("\n").length, " строк"), /* @__PURE__ */ import_react.default.createElement("button", { className: "md-reset", type: "button", onClick: onReset, disabled: !dirty }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Сбросить"), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-primary btn-sm md-save", type: "button", onClick: onSave, disabled: !dirty || pending }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), "Сохранить описание")), /* @__PURE__ */ import_react.default.createElement(
      "textarea",
      {
        ref: areaRef,
        className: "md-area",
        "aria-label": "Описание карточки",
        spellCheck: false,
        value: draft,
        onChange: (event) => onDraft(event.target.value)
      }
    )),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "save-row" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "save-state" + (dirty ? " is-dirty" : "") }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i " + (dirty ? "i-alert" : "i-check"), "aria-hidden": "true" }), dirty ? "Не сохранено · есть изменения" : "Сохранено")),
    /* @__PURE__ */ import_react.default.createElement(ActionNotice, { error }),
    extras
  );
}
function CommentItem({ cardId, comment, transport, onReload }) {
  const { pending, error, run } = useAction();
  const acks = comment.acks ?? [];
  const acked = acks.some((ack) => ack.agent === ACTOR);
  const confirmAck = () => run(async () => {
    await transport.ack(cardId, comment.id);
    onReload();
  });
  return /* @__PURE__ */ import_react.default.createElement("article", { className: "comment" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "av" + (comment.source === "human" ? " av--accent" : ""), "aria-hidden": "true" }, initials(comment.author)), /* @__PURE__ */ import_react.default.createElement("div", { className: "comment-body" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "comment-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "comment-author" }, comment.author), /* @__PURE__ */ import_react.default.createElement("span", { className: "comment-time" }, formatRelative(comment.createdAt)), comment.requiresAck ? /* @__PURE__ */ import_react.default.createElement("span", { className: "comment-required" }, "обязательный к прочтению") : null, comment.requiresAck ? /* @__PURE__ */ import_react.default.createElement("span", { className: "comment-read" }, "прочитано ", acks.length) : null), /* @__PURE__ */ import_react.default.createElement("p", { className: "comment-text" }, inlineParts(comment.text)), comment.requiresAck && acked ? /* @__PURE__ */ import_react.default.createElement("span", { className: "comment-acked" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), "Прочтение подтверждено") : null, comment.requiresAck && !acked ? /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm ack-btn", type: "button", disabled: pending, onClick: confirmAck }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), "Подтвердить прочтение") : null, /* @__PURE__ */ import_react.default.createElement(ActionNotice, { error })));
}
function CommentsPane({ card, transport, onReload }) {
  const [text, setText] = (0, import_react.useState)("");
  const { pending, error, run } = useAction();
  const comments = card.comments ?? [];
  const send = () => run(async () => {
    await transport.comment(card.id, text.trim());
    setText("");
    onReload();
  });
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-comments",
      id: "drawer-pane-comments",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-comments",
      "aria-label": "Комментарии"
    },
    /* @__PURE__ */ import_react.default.createElement("div", { className: "comment-list" }, comments.length ? comments.map((comment) => /* @__PURE__ */ import_react.default.createElement(CommentItem, { key: comment.id, cardId: card.id, comment, transport, onReload })) : /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note" }, "Комментариев пока нет.")),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "composer" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "composer-label", htmlFor: "comment-new" }, "Новый комментарий"), /* @__PURE__ */ import_react.default.createElement(
      "textarea",
      {
        className: "composer-area",
        id: "comment-new",
        placeholder: "Написать комментарий…",
        maxLength: COMMENT_MAX,
        value: text,
        onChange: (event) => setText(event.target.value)
      }
    ), /* @__PURE__ */ import_react.default.createElement("div", { className: "composer-row" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "switch", title: "Роут комментария панели пока не принимает флаг «требует прочтения»" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", disabled: true }), /* @__PURE__ */ import_react.default.createElement("span", { className: "switch-track" }), /* @__PURE__ */ import_react.default.createElement("span", null, "Требует прочтения")), /* @__PURE__ */ import_react.default.createElement("span", { className: "composer-count" + (text.length >= COMMENT_MAX ? " is-over" : "") }, text.length, "/", COMMENT_MAX), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: !text.trim() || pending, onClick: send }, "Отправить"))),
    /* @__PURE__ */ import_react.default.createElement(ActionNotice, { error })
  );
}
function EventRow({ event }) {
  return /* @__PURE__ */ import_react.default.createElement("li", { className: "timeline-item " + eventTone(event.kind), "data-kind": event.kind, "data-event-id": event.id }, /* @__PURE__ */ import_react.default.createElement("span", { className: "timeline-icon", "aria-hidden": "true" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i " + (EVENT_ICONS[event.kind] ?? "i-clock") })), /* @__PURE__ */ import_react.default.createElement("div", { className: "timeline-body" }, /* @__PURE__ */ import_react.default.createElement("p", { className: "timeline-text" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "card-event-chip", "data-kind": event.kind }, event.kind), event.reason ? /* @__PURE__ */ import_react.default.createElement("span", { className: "card-event-payload" }, event.reason) : null), /* @__PURE__ */ import_react.default.createElement("span", { className: "timeline-time" }, /* @__PURE__ */ import_react.default.createElement("time", { dateTime: event.ts }, formatClock(event.ts)), " · ", event.agent ?? event.actor)));
}
function HistoryPane({ card }) {
  const events = card.events ?? [];
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-history",
      id: "drawer-pane-history",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-history",
      "aria-label": "История"
    },
    events.length ? /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("p", { className: "history-hint" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-clock", "aria-hidden": "true" }), "Показаны последние ", events.length, " событий карточки"), /* @__PURE__ */ import_react.default.createElement("ol", { className: "timeline", "aria-label": "Лента событий" }, events.map((event) => /* @__PURE__ */ import_react.default.createElement(EventRow, { key: event.id, event })))) : /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note" }, "Событий по карточке ещё нет.")
  );
}
function briefRow(raw) {
  if (!raw || typeof raw !== "object") return null;
  const text = typeof raw.text === "string" ? raw.text : "";
  if (!text) return null;
  return {
    version: raw.version ?? 1,
    text,
    hash: raw.hash ?? "",
    agent: raw.agent ?? "",
    createdAt: raw.createdAt ?? ""
  };
}
var byVersionDesc = (a, b) => String(b.version).localeCompare(String(a.version), void 0, { numeric: true });
function briefCurrent(raw) {
  return briefRow(raw?.brief ?? raw);
}
function briefVersions(raw) {
  const list = Array.isArray(raw) ? raw : raw?.briefs ?? raw?.versions ?? [];
  return list.map(briefRow).filter(Boolean).sort(byVersionDesc);
}
function withCurrentVersion(versions, current) {
  if (!current || versions.some((item) => String(item.version) === String(current.version))) return versions;
  return [...versions, current].sort(byVersionDesc);
}
async function copyToClipboard(text) {
  if (!navigator.clipboard?.writeText) throw new Error("буфер обмена недоступен");
  await navigator.clipboard.writeText(text);
}
function useBrief(cardId, transport, active) {
  const [state, setState] = (0, import_react.useState)({ status: "idle", current: null, versions: [], error: null });
  const request = (0, import_react.useRef)(0);
  const load = (0, import_react.useCallback)(async () => {
    const token = ++request.current;
    setState((prev) => ({ ...prev, status: prev.current || prev.versions.length ? "ready" : "loading", error: null }));
    try {
      const [one, many] = await Promise.all([
        transport.call("brief", { id: cardId }),
        transport.call("briefs", { id: cardId })
      ]);
      if (token !== request.current) return;
      const versions = briefVersions(many);
      setState({ status: "ready", current: briefCurrent(one) ?? versions[0] ?? null, versions, error: null });
    } catch (error) {
      if (token === request.current) setState((prev) => ({ ...prev, status: "error", error }));
    }
  }, [cardId, transport]);
  (0, import_react.useEffect)(() => {
    if (active && state.status === "idle") void load();
  }, [active, load, state.status]);
  (0, import_react.useEffect)(() => () => {
    request.current += 1;
  }, []);
  return { ...state, load };
}
function BriefPane({ cardId, transport, active }) {
  const { status, current, versions, error, load } = useBrief(cardId, transport, active);
  const [selected, setSelected] = (0, import_react.useState)(null);
  const [notice, setNotice] = (0, import_react.useState)(null);
  const options = (0, import_react.useMemo)(() => withCurrentVersion(versions, current), [versions, current]);
  const shown = (selected === null ? null : options.find((item) => String(item.version) === selected)) ?? current;
  (0, import_react.useEffect)(() => {
    setNotice(null);
  }, [shown?.version]);
  const copy = async () => {
    try {
      await copyToClipboard(shown.text);
      setNotice("Скопировано в буфер обмена");
    } catch (cause) {
      setNotice("Не удалось скопировать: " + (cause?.message ?? cause));
    }
  };
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-brief",
      id: "drawer-pane-brief",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-brief",
      "aria-label": "Бриф"
    },
    status === "idle" || status === "loading" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-loading", role: "status" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загрузка брифа…") : null,
    status === "error" ? isNotConnected(error) ? /* @__PURE__ */ import_react.default.createElement(NotConnected, { tool: "brief" }) : /* @__PURE__ */ import_react.default.createElement("div", { className: "notice notice--danger", role: "alert" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, error.message), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: load }, "Повторить")) : null,
    status === "ready" && !shown ? /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note" }, "Брифа нет.") : null,
    shown ? /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "brief-bar" }, options.length > 1 ? /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("label", { className: "brief-version-label", htmlFor: "brief-version" }, "Версия"), /* @__PURE__ */ import_react.default.createElement(
      "select",
      {
        id: "brief-version",
        className: "brief-version",
        value: String(shown.version),
        onChange: (event) => setSelected(event.target.value)
      },
      options.map((item) => /* @__PURE__ */ import_react.default.createElement("option", { key: item.version, value: String(item.version) }, "v", item.version, current && String(item.version) === String(current.version) ? " · текущая" : ""))
    )) : /* @__PURE__ */ import_react.default.createElement("span", { className: "brief-version-label" }, "v", shown.version), shown.hash ? /* @__PURE__ */ import_react.default.createElement("span", { className: "brief-hash mono", title: shown.hash }, shown.hash.slice(0, 12)) : null, /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm brief-copy", type: "button", onClick: copy }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-journal", "aria-hidden": "true" }), "Копировать")), /* @__PURE__ */ import_react.default.createElement("div", { className: "brief-meta" }, shown.agent ? /* @__PURE__ */ import_react.default.createElement("span", null, "Агент: ", shown.agent) : null, shown.createdAt ? /* @__PURE__ */ import_react.default.createElement("span", null, formatRelative(shown.createdAt)) : null, current && String(shown.version) === String(current.version) ? /* @__PURE__ */ import_react.default.createElement("span", { className: "brief-current" }, "текущая") : null), notice ? /* @__PURE__ */ import_react.default.createElement("p", { className: "brief-notice", role: "status" }, notice) : null, /* @__PURE__ */ import_react.default.createElement("pre", { className: "brief-text" }, shown.text)) : null
  );
}
function Lightbox({ attachment, onClose }) {
  (0, import_react.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return /* @__PURE__ */ import_react.default.createElement(
    "div",
    {
      className: "card-lightbox",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Просмотр вложения " + attachment.name,
      onClick: (event) => {
        if (event.target === event.currentTarget) onClose();
      }
    },
    /* @__PURE__ */ import_react.default.createElement("button", { className: "btn-icon card-lightbox-close", type: "button", "aria-label": "Закрыть просмотр", onClick: onClose }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })),
    /* @__PURE__ */ import_react.default.createElement("figure", { className: "card-lightbox-figure" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "card-lightbox-media" }, /* @__PURE__ */ import_react.default.createElement("img", { src: attachment.url, alt: attachment.name })), /* @__PURE__ */ import_react.default.createElement("figcaption", { className: "card-lightbox-caption" }, attachment.name, " · ", formatSize(attachment.size)))
  );
}
function ConfirmDialog({ title, text, actions, onClose }) {
  (0, import_react.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "card-modal", role: "presentation", onClick: (event) => {
    if (event.target === event.currentTarget) onClose();
  } }, /* @__PURE__ */ import_react.default.createElement("div", { className: "card-modal-card", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "confirm-title", "aria-describedby": "confirm-text" }, /* @__PURE__ */ import_react.default.createElement("p", { className: "card-modal-title", id: "confirm-title" }, title), /* @__PURE__ */ import_react.default.createElement("p", { className: "card-modal-text", id: "confirm-text" }, text), /* @__PURE__ */ import_react.default.createElement("div", { className: "card-modal-actions" }, actions.map((action) => /* @__PURE__ */ import_react.default.createElement("button", { key: action.label, className: "btn " + (action.className ?? "btn-secondary"), type: "button", onClick: action.onClick }, action.label)))));
}
function AttachmentsPane({ card, transport, onReload }) {
  const attachments = card.attachments ?? [];
  const fileRef = (0, import_react.useRef)(null);
  const [preview, setPreview] = (0, import_react.useState)(null);
  const [removeTarget, setRemoveTarget] = (0, import_react.useState)(null);
  const [dragging, setDragging] = (0, import_react.useState)(false);
  const [message, setMessage] = (0, import_react.useState)(null);
  const { pending, error, run } = useAction();
  const addFiles = (files) => {
    const list = [...files];
    if (!list.length) return;
    const problem = list.map((file) => fileProblem(file, attachments.length)).find(Boolean);
    if (problem) {
      setMessage(problem);
      return;
    }
    setMessage(null);
    run(async () => {
      for (const file of list) {
        const dataBase64 = await readFileBase64(file);
        await transport.attach({ id: card.id, name: file.name, dataBase64 });
      }
      onReload();
    });
  };
  const remove = () => run(async () => {
    await transport.detach(card.id, removeTarget.id);
    setRemoveTarget(null);
    onReload();
  });
  const pickFiles = () => fileRef.current?.click();
  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer?.files ?? []);
  };
  const onDropKey = (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    pickFiles();
  };
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-attachments",
      id: "drawer-pane-attachments",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-attachments",
      "aria-label": "Вложения"
    },
    /* @__PURE__ */ import_react.default.createElement(
      "input",
      {
        ref: fileRef,
        className: "sr-only",
        type: "file",
        accept: ATTACHMENT_MIME.join(","),
        multiple: true,
        onChange: (event) => {
          addFiles(event.target.files ?? []);
          event.target.value = "";
        }
      }
    ),
    attachments.length ? /* @__PURE__ */ import_react.default.createElement("div", { className: "attach-filled" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "attach-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "attach-count" }, attachments.length, " из ", ATTACHMENT_LIMIT.files, " файлов"), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: pickFiles, disabled: pending }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }), "Добавить")), /* @__PURE__ */ import_react.default.createElement("div", { className: "attach-grid" }, attachments.map((attachment) => /* @__PURE__ */ import_react.default.createElement("div", { className: "thumb", key: attachment.id, title: attachment.name + " · " + formatSize(attachment.size) }, /* @__PURE__ */ import_react.default.createElement("button", { className: "thumb-open", type: "button", onClick: () => setPreview(attachment), "aria-label": "Открыть " + attachment.name }, /* @__PURE__ */ import_react.default.createElement("img", { src: attachment.url, alt: attachment.name })), /* @__PURE__ */ import_react.default.createElement("button", { className: "thumb-remove", type: "button", "aria-label": "Удалить файл " + attachment.name, onClick: () => setRemoveTarget(attachment) }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-x", "aria-hidden": "true" }))))), /* @__PURE__ */ import_react.default.createElement(
      "div",
      {
        className: "dropzone" + (dragging ? " is-drag" : ""),
        role: "button",
        tabIndex: 0,
        onClick: pickFiles,
        onKeyDown: onDropKey,
        onDragOver: (event) => {
          event.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop
      },
      /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-upload", "aria-hidden": "true" }),
      /* @__PURE__ */ import_react.default.createElement("span", null, /* @__PURE__ */ import_react.default.createElement("strong", null, "Перетащи файлы сюда"), " · или нажми «Добавить»")
    ), /* @__PURE__ */ import_react.default.createElement("p", { className: "attach-limit" }, "до ", ATTACHMENT_LIMIT.files, " файлов, 5 МБ каждый")) : /* @__PURE__ */ import_react.default.createElement("div", { className: "attach-empty" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-upload", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("p", { className: "attach-empty-title" }, "Картинок нет — перетащи сюда"), /* @__PURE__ */ import_react.default.createElement("p", { className: "attach-empty-text" }, "PNG, JPG, WEBP или GIF. Можно добавить до ", ATTACHMENT_LIMIT.files, " файлов, 5 МБ каждый."), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: pickFiles }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }), "Добавить")),
    /* @__PURE__ */ import_react.default.createElement(ActionNotice, { error, message }),
    preview ? /* @__PURE__ */ import_react.default.createElement(Lightbox, { attachment: preview, onClose: () => setPreview(null) }) : null,
    removeTarget ? /* @__PURE__ */ import_react.default.createElement(
      ConfirmDialog,
      {
        title: "Удалить вложение?",
        text: removeTarget.name + " · " + formatSize(removeTarget.size) + " будет удалён из карточки.",
        onClose: () => setRemoveTarget(null),
        actions: [
          { label: "Отмена", onClick: () => setRemoveTarget(null) },
          { label: "Удалить", className: "btn-ghost-danger", onClick: remove }
        ]
      }
    ) : null
  );
}
function measureRow(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const startTs = typeof raw.startTs === "string" ? raw.startTs : "";
  const finishTs = typeof raw.finishTs === "string" && raw.finishTs ? raw.finishTs : null;
  const stages = (Array.isArray(raw.stages) ? raw.stages : []).filter((stage) => stage && typeof stage === "object").map((stage) => ({
    name: typeof stage.name === "string" && stage.name ? stage.name : "этап",
    sec: Number.isFinite(Number(stage.sec)) ? Number(stage.sec) : 0
  }));
  let totalMin = Number.isFinite(raw.totalMin) ? raw.totalMin : null;
  if (totalMin === null && finishTs && startTs) {
    const start = Date.parse(startTs);
    const finish = Date.parse(finishTs);
    if (Number.isFinite(start) && Number.isFinite(finish) && finish >= start) {
      totalMin = Math.round((finish - start) / 600) / 10;
    }
  }
  const open = typeof raw.open === "boolean" ? raw.open : finishTs === null;
  return {
    key: raw.id === void 0 || raw.id === null ? "m" + index : String(raw.id),
    id: raw.id ?? null,
    agent: typeof raw.agent === "string" ? raw.agent : "",
    model: typeof raw.model === "string" ? raw.model : "",
    startTs,
    finishTs,
    estimateMin: Number.isFinite(raw.estimateMin) ? raw.estimateMin : null,
    complexity: Number.isInteger(raw.complexity) ? raw.complexity : null,
    totalMin,
    workMin: Number.isFinite(raw.workMin) ? raw.workMin : null,
    stages,
    open
  };
}
function measureList(raw) {
  const list = Array.isArray(raw) ? raw : raw?.measurements ?? [];
  return list.map(measureRow).filter(Boolean);
}
function useMeasures(cardId, transport, active) {
  const [state, setState] = (0, import_react.useState)({ status: "idle", measurements: [], error: null });
  const request = (0, import_react.useRef)(0);
  const load = (0, import_react.useCallback)(async () => {
    const token = ++request.current;
    setState((prev) => ({ ...prev, status: prev.measurements.length ? "ready" : "loading", error: null }));
    try {
      const raw = await transport.call("measures", { id: cardId });
      if (token !== request.current) return;
      setState({ status: "ready", measurements: measureList(raw), error: null });
    } catch (error) {
      if (token === request.current) setState((prev) => ({ ...prev, status: "error", error }));
    }
  }, [cardId, transport]);
  (0, import_react.useEffect)(() => {
    if (active && state.status === "idle") void load();
  }, [active, load, state.status]);
  (0, import_react.useEffect)(() => () => {
    request.current += 1;
  }, []);
  return { ...state, load };
}
function MeasuresPane({ cardId, transport, active }) {
  const { status, measurements, error, load } = useMeasures(cardId, transport, active);
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-measures",
      id: "drawer-pane-measures",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-measures",
      "aria-label": "Замеры"
    },
    /* @__PURE__ */ import_react.default.createElement("div", { className: "pane-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "pane-title" }, "Замеры"), measurements.length ? /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-count" }, measurements.length) : null),
    status === "idle" || status === "loading" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-loading", role: "status" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загрузка замеров…") : null,
    status === "error" ? isNotConnected(error) ? /* @__PURE__ */ import_react.default.createElement(NotConnected, { tool: "measures" }) : /* @__PURE__ */ import_react.default.createElement("div", { className: "notice notice--danger", role: "alert" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, error.message), /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: load }, "Повторить")) : null,
    status === "ready" && !measurements.length ? /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note" }, "Замеров по карточке ещё нет.") : null,
    measurements.length ? /* @__PURE__ */ import_react.default.createElement("ol", { className: "measure-list", "aria-label": "Замеры карточки" }, measurements.map((row) => /* @__PURE__ */ import_react.default.createElement("li", { className: "measure-item", key: row.key, "data-measure-id": row.id ?? void 0 }, /* @__PURE__ */ import_react.default.createElement("div", { className: "measure-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-agent" }, row.agent || "без агента"), row.model ? /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-model" }, row.model) : null, /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-status" + (row.open ? " measure-status--open" : " measure-status--closed") }, row.open ? "открыт" : "закрыт")), /* @__PURE__ */ import_react.default.createElement("div", { className: "measure-meta" }, row.startTs ? /* @__PURE__ */ import_react.default.createElement("span", null, "старт: ", formatDateTime(row.startTs)) : null, row.finishTs ? /* @__PURE__ */ import_react.default.createElement("span", null, "финиш: ", formatDateTime(row.finishTs)) : null, row.complexity !== null ? /* @__PURE__ */ import_react.default.createElement("span", null, "сложность: C", row.complexity) : null, row.estimateMin !== null ? /* @__PURE__ */ import_react.default.createElement("span", null, "оценка: ", row.estimateMin, " мин") : null, row.totalMin !== null ? /* @__PURE__ */ import_react.default.createElement("span", null, "всего: ", row.totalMin, " мин") : null, row.workMin !== null ? /* @__PURE__ */ import_react.default.createElement("span", null, "работа: ", row.workMin, " мин") : null), row.stages.length ? /* @__PURE__ */ import_react.default.createElement("ul", { className: "measure-stages", "aria-label": "Этапы замера" }, row.stages.map((stage, index) => /* @__PURE__ */ import_react.default.createElement("li", { className: "measure-stage", key: stage.name + "-" + index }, /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-stage-name" }, stage.name), /* @__PURE__ */ import_react.default.createElement("span", { className: "measure-stage-time" }, formatStageSeconds(stage.sec))))) : null))) : null
  );
}
function DrawerFooter({ card, transport, onReload }) {
  const { pending, error, run } = useAction();
  const transitions = card.flow?.transitions ?? [];
  const canReturn = transitions.includes("return");
  const canAccept = transitions.includes("accept");
  const send = (event, decision) => run(async () => {
    await transport.flowEvent({ card: card.id, event, decision });
    onReload();
  });
  const noTransitions = transitions.length === 0 ? "На этом этапе переходов нет" : null;
  return /* @__PURE__ */ import_react.default.createElement("footer", { className: "drawer-foot" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-foot-group" }, /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      className: "btn btn-secondary",
      type: "button",
      disabled: pending || !canReturn,
      title: canReturn ? "Вернуть карточку на предыдущий этап" : noTransitions ?? "Переход «вернуть» недоступен на этапе «" + card.flow?.stage + "»",
      onClick: () => send("return", false)
    },
    /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-arrow-left", "aria-hidden": "true" }),
    "Вернуть"
  )), /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-foot-group" }, error ? /* @__PURE__ */ import_react.default.createElement("span", { className: "foot-error", role: "alert" }, error.message) : null, /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      className: "btn btn-primary",
      type: "button",
      disabled: pending || !canAccept,
      title: canAccept ? "Принять работу на этом этапе" : noTransitions ?? "Переход «принять» недоступен на этапе «" + card.flow?.stage + "»",
      onClick: () => send("accept", true)
    },
    /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }),
    "Принять"
  )));
}
function doneColumnIds(columns = []) {
  return new Set(columns.filter((column) => String(column.title ?? "").trim().toLowerCase() === "done").map((column) => column.id));
}
function stackProgress(children, doneIds) {
  const done = children.filter((child) => child.status === "done" || doneIds.has(child.columnId)).length;
  return { done, total: children.length, percent: children.length ? Math.round(done / children.length * 100) : 0 };
}
function childrenFromBoard(data, parent) {
  const byOrder = (a, b) => (a.orderNo ?? Number.MAX_SAFE_INTEGER) - (b.orderNo ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id);
  return (data?.cards ?? []).filter((item) => item.parent === parent).sort(byOrder);
}
function EpicStackSection({ card, transport, onOpenCard }) {
  const hasChildren = (card.children?.length ?? 0) > 0;
  const [state, setState] = (0, import_react.useState)({ status: "loading" });
  (0, import_react.useEffect)(() => {
    if (!hasChildren) return void 0;
    let alive = true;
    setState({ status: "loading" });
    transport.board().then((data) => {
      if (!alive) return;
      const children = childrenFromBoard(data, card.id);
      setState({ status: "ready", children, progress: stackProgress(children, doneColumnIds(data.columns)) });
    }).catch((cause) => {
      if (alive) setState({ status: "error", message: cause?.message ?? String(cause) });
    });
    return () => {
      alive = false;
    };
  }, [card.id, hasChildren, transport]);
  if (!hasChildren) return null;
  const open = (id) => onOpenCard?.(id);
  return /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-epic", "aria-label": "Стек эпика" }, /* @__PURE__ */ import_react.default.createElement("style", null, epic_css_default), /* @__PURE__ */ import_react.default.createElement("div", { className: "pane-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "pane-title" }, "Стек эпика")), state.status === "loading" ? /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note", role: "status" }, "Загрузка стека…") : null, state.status === "error" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "notice", role: "alert" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, "Стек эпика недоступен: ", state.message)) : null, state.status === "ready" ? /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "epic-progress" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "epic-progress-text" }, "готово ", state.progress.done, " из ", state.progress.total), /* @__PURE__ */ import_react.default.createElement("span", { className: "epic-progress-percent" }, state.progress.percent, "%"), /* @__PURE__ */ import_react.default.createElement(
    "span",
    {
      className: "epic-progress-bar",
      role: "progressbar",
      "aria-label": "Прогресс эпика",
      "aria-valuemin": 0,
      "aria-valuemax": state.progress.total,
      "aria-valuenow": state.progress.done
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "epic-progress-fill", style: { width: state.progress.percent + "%" } })
  )), /* @__PURE__ */ import_react.default.createElement("div", { className: "d1-epic-children-inner" }, state.children.map((child, index) => /* @__PURE__ */ import_react.default.createElement("div", { className: "d1-epic-child" + (child.status === "running" ? " is-current" : ""), key: child.id }, /* @__PURE__ */ import_react.default.createElement("span", { className: "d1-order", "aria-hidden": "true" }, index + 1), /* @__PURE__ */ import_react.default.createElement(
    "div",
    {
      className: "d1-epic-child-card",
      role: "button",
      tabIndex: 0,
      "aria-label": "Открыть карточку " + child.id + ": " + child.title,
      onClick: () => open(child.id),
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open(child.id);
        }
      }
    },
    /* @__PURE__ */ import_react.default.createElement("div", { className: "d1-child-top" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "tc-id" }, child.id), /* @__PURE__ */ import_react.default.createElement(
      "i",
      {
        className: "i status-i",
        "data-status": child.status ?? "waiting",
        role: "img",
        "aria-label": "Статус: " + (child.status ?? "waiting")
      }
    ), /* @__PURE__ */ import_react.default.createElement("span", { className: "d1-child-col" }, child.column ?? child.columnId ?? "")),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "d1-child-title" }, child.title)
  ))), state.children.length === 0 ? /* @__PURE__ */ import_react.default.createElement("p", { className: "empty-note" }, "В ответе доски детей нет.") : null)) : null);
}
function CardDrawer({ cardId, transport: provided, onClose, onOpenCard }) {
  const transport = (0, import_react.useMemo)(() => provided ?? createTransport(), [provided]);
  const { status, card, error, reload } = useCard(cardId, transport);
  const [tab, setTabState] = (0, import_react.useState)(() => {
    const saved = readUiPrefs().drawerTab;
    return CARD_TABS.some((item) => item.id === saved) ? saved : CARD_TABS[0].id;
  });
  const setTab = (0, import_react.useCallback)((next) => {
    if (!CARD_TABS.some((item) => item.id === next)) return;
    setTabState(next);
    updateUiPrefs((prefs) => ({ ...prefs, drawerTab: next }));
  }, []);
  const [draft, setDraft] = (0, import_react.useState)("");
  const [confirmClose, setConfirmClose] = (0, import_react.useState)(false);
  const drawerRef = (0, import_react.useRef)(null);
  const saveAction = useAction();
  const savedNote = card?.note ?? "";
  const dirty = card !== null && draft !== savedNote;
  (0, import_react.useEffect)(() => {
    setDraft(card?.note ?? "");
  }, [card?.id, card?.note]);
  (0, import_react.useEffect)(() => {
    drawerRef.current?.focus?.();
  }, [card?.id]);
  const requestClose = (0, import_react.useCallback)(() => {
    if (dirty) setConfirmClose(true);
    else onClose?.();
  }, [dirty, onClose]);
  (0, import_react.useEffect)(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (confirmClose) {
        setConfirmClose(false);
        return;
      }
      if (document.querySelector(".orch-card-drawer .card-lightbox, .orch-card-drawer .card-modal")) return;
      requestClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirmClose, requestClose]);
  const saveDescription = () => saveAction.run(async () => {
    await transport.call("change", { id: card.id, patch: { note: draft } });
    await reload();
  });
  const closeWithoutSaving = () => {
    setDraft(savedNote);
    setConfirmClose(false);
    onClose?.();
  };
  const activeState = tab === "attachments" && !card?.attachments?.length ? EMPTY_ATTACHMENTS_STATE : tab;
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-card-drawer" }, /* @__PURE__ */ import_react.default.createElement("style", null, drawer_css_default), /* @__PURE__ */ import_react.default.createElement("div", { className: "backdrop card-backdrop is-open", "aria-hidden": "true", onClick: requestClose }), /* @__PURE__ */ import_react.default.createElement(
    "aside",
    {
      className: "drawer card-drawer is-open",
      "data-state": activeState,
      ref: drawerRef,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "drawer-title",
      tabIndex: -1
    },
    /* @__PURE__ */ import_react.default.createElement(DrawerHead, { card, cardId, tab, dirty, onTab: setTab, onClose: requestClose }),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-body" }, status === "loading" ? /* @__PURE__ */ import_react.default.createElement("div", { className: "drawer-loading", role: "status" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загрузка карточки…") : null, error ? /* @__PURE__ */ import_react.default.createElement("div", { className: "notice" + (isNotConnected(error) ? "" : " notice--danger"), role: "alert" }, /* @__PURE__ */ import_react.default.createElement("i", { className: "i " + (isNotConnected(error) ? "i-lock" : "i-alert"), "aria-hidden": "true" }), /* @__PURE__ */ import_react.default.createElement("span", null, error.message), isNotConnected(error) ? null : /* @__PURE__ */ import_react.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: reload }, "Повторить")) : null, card ? /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement(
      DescriptionPane,
      {
        draft,
        dirty,
        pending: saveAction.pending,
        error: saveAction.error,
        onDraft: setDraft,
        onSave: saveDescription,
        onReset: () => setDraft(savedNote),
        extras: /* @__PURE__ */ import_react.default.createElement(EpicStackSection, { card, transport, onOpenCard })
      }
    ), /* @__PURE__ */ import_react.default.createElement(CommentsPane, { card, transport, onReload: reload }), /* @__PURE__ */ import_react.default.createElement(BriefPane, { key: cardId, cardId, transport, active: tab === "brief" }), /* @__PURE__ */ import_react.default.createElement(HistoryPane, { card }), /* @__PURE__ */ import_react.default.createElement(AttachmentsPane, { card, transport, onReload: reload }), /* @__PURE__ */ import_react.default.createElement(MeasuresPane, { key: "measures-" + cardId, cardId, transport, active: tab === "measures" })) : null),
    card ? /* @__PURE__ */ import_react.default.createElement(DrawerFooter, { card, transport, onReload: reload }) : null
  ), confirmClose ? /* @__PURE__ */ import_react.default.createElement(
    ConfirmDialog,
    {
      title: "Несохранённые правки",
      text: "Есть несохранённые правки описания - закрыть без сохранения?",
      onClose: () => setConfirmClose(false),
      actions: [
        { label: "Отмена", onClick: () => setConfirmClose(false) },
        { label: "Закрыть без сохранения", className: "btn-ghost-danger", onClick: closeWithoutSaving }
      ]
    }
  ) : null);
}

// client-src/screens/epic.jsx
var import_react3 = __toESM(require("react"), 1);

// client-src/screens/epic-color.js
var EPIC_TONES = Object.freeze(["mint", "blue", "yellow", "pink", "violet", "orange"]);
function epicTone(id) {
  const text = String(id ?? "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return EPIC_TONES[(hash >>> 0) % EPIC_TONES.length];
}

// client-src/screens/states.jsx
var import_react2 = __toESM(require("react"), 1);
var STATES_CSS = `
@scope (.orch-states) {
  :scope {
    --st-bg: var(--orch-bg, #F7F8FA);
    --st-surface: var(--orch-surface, #FFFFFF);
    --st-surface-2: var(--orch-surface-2, #F1F3F6);
    --st-text: var(--orch-text, #1B1F24);
    --st-muted: var(--orch-muted, #6B7280);
    --st-dim: var(--orch-dim, #5E6672);
    --st-border: var(--orch-border, #E5E7EB);
    --st-border-strong: var(--orch-border-strong, #D2D7DE);
    --st-accent: var(--orch-accent, #2F6FED);
    --st-accent-soft: var(--orch-accent-soft, #E8F0FF);
    --st-accent-ink: var(--orch-accent-ink, #1D4FBF);
    --st-danger: var(--orch-danger, #DC2626);
    --st-warning: var(--orch-warning, #D97706);
    --st-danger-soft: color-mix(in srgb, var(--st-danger) 14%, transparent);
    --st-warning-soft: color-mix(in srgb, var(--st-warning) 14%, transparent);
    --st-type-feat: var(--orch-type-feat, #15803D);
    --st-type-ci: var(--orch-type-ci, #C2410C);
    --st-type-feat-bg: color-mix(in srgb, var(--st-type-feat) 16%, transparent);
    --st-type-ci-bg: color-mix(in srgb, var(--st-type-ci) 16%, transparent);
    --st-r-card: var(--orch-radius-md, 10px);
    --st-r-panel: var(--orch-radius, 14px);
    --st-r-chip: var(--orch-radius-sm, 6px);
    --st-font: var(--orch-font, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
    --st-fs-h1: 20px;
    --st-lh-h1: 28px;
    --st-fs-h2: 16px;
    --st-lh-h2: 24px;
    --st-fs-small: 12px;
    --st-lh-small: 16px;
    --st-fs-micro: 12px;
    --st-lh-micro: 16px;

    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
    min-height: 0;
    overflow: auto;
    padding: 24px;
    background: var(--st-bg);
    color: var(--st-text);
    font: 14px/20px var(--st-font);
  }

  *, *::before, *::after { box-sizing: border-box; }

  /* ---------- страница S10 ---------- */
  .states-head { display: flex; flex-direction: column; gap: 4px; flex: none; }
  .states-head h1 { margin: 0; font-size: var(--st-fs-h1); line-height: var(--st-lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .states-head p { margin: 0; color: var(--st-muted); font-size: var(--st-fs-small); line-height: var(--st-lh-small); }
  .eyebrow { color: var(--st-dim); font-size: var(--st-fs-small); line-height: var(--st-lh-small); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .states-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; flex: 1; min-height: 0; }
  .state-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--st-border); border-radius: var(--st-r-panel); background: var(--st-surface); }
  .state-panel > :not(.state-label) { flex: 1; min-height: 0; overflow: auto; }
  .state-label { display: flex; align-items: center; gap: 8px; flex: none; height: 40px; padding: 0 16px; border-bottom: 1px solid var(--st-border); color: var(--st-dim); font-size: var(--st-fs-small); line-height: var(--st-lh-small); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  @media (max-width: 1100px) { .states-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 640px) { .states-grid { grid-template-columns: 1fr; } }

  /* ---------- загрузка ---------- */
  .state-skeleton { display: flex; flex-direction: column; gap: 8px; padding: 8px; min-width: 0; }
  .state-skeleton.is-board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; }
  .state-skeleton.is-lines { padding: 16px; }
  .sk { display: block; height: 8px; border-radius: 4px; background: var(--st-surface-2); animation: sk-pulse 1.6s ease-in-out infinite; }
  .sk-line { width: 100%; }
  .sk-title { width: 86%; height: 10px; }
  .sk-title.short { width: 58%; }
  .sk-id { width: 34px; height: 10px; }
  .sk-chip { width: 24px; height: 18px; border-radius: var(--st-r-chip); }
  .sk-pill { width: 26px; height: 16px; border-radius: var(--st-r-chip); }
  .sk-w20 { width: 20%; }
  .sk-w30 { width: 30%; }
  .sk-w40 { width: 40%; }
  .sk-w60 { width: 60%; }
  .sk-w70 { width: 70%; }
  .sk-w80 { width: 80%; }
  .sk-col { display: flex; flex-direction: column; gap: 8px; padding: 8px; border: 1px solid var(--st-border); border-radius: var(--st-r-card); background: var(--st-bg); }
  .sk-col-head { display: flex; align-items: center; gap: 6px; height: 28px; }
  .sk-card { display: flex; flex-direction: column; gap: 6px; min-height: 84px; padding: 10px 12px; border: 1px solid var(--st-border); border-radius: var(--st-r-card); background: var(--st-surface); }
  .sk-top { display: flex; align-items: center; gap: 6px; height: 18px; }
  .sk-top .sk-pill { margin-left: auto; }
  .sk-meta { display: flex; align-items: center; gap: 6px; margin-top: auto; }
  .sk-av { width: 14px; height: 14px; flex: none; border-radius: 50%; }
  .sk-card:nth-child(2) .sk { animation-delay: 0.15s; }
  .sk-card:nth-child(3) .sk { animation-delay: 0.3s; }
  @keyframes sk-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }

  /* ---------- пусто, ошибка ---------- */
  .state-body { display: flex; flex-direction: column; gap: 12px; min-height: 0; padding: 16px; }
  .state-body.is-center { align-items: center; justify-content: center; text-align: center; }
  .empty-art { width: 156px; height: auto; flex: none; margin-bottom: 4px; }
  .state-title { margin: 0; color: var(--st-text); font-size: var(--st-fs-h2); line-height: var(--st-lh-h2); font-weight: 600; text-wrap: balance; }
  .state-text { margin: 0; max-width: 36ch; color: var(--st-muted); font-size: var(--st-fs-small); line-height: var(--st-lh-small); text-wrap: pretty; }
  .state-hint { color: var(--st-dim); }
  .state-note { margin: 0; padding: 12px 16px; color: var(--st-muted); font-size: var(--st-fs-small); }
  .state-body .btn { margin-top: 4px; }
  .error-icon { display: grid; place-items: center; width: 44px; height: 44px; flex: none; border-radius: 50%; background: var(--st-danger-soft); color: var(--st-danger); }
  .error-icon .i { --sz: 22px; }
  .error-actions { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; }

  /* ---------- нет связи ---------- */
  .state-stack { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .offline-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--st-warning); border-left-width: 4px; border-radius: var(--st-r-card); background: var(--st-warning-soft); color: var(--st-text); font-size: var(--st-fs-small); line-height: var(--st-lh-small); }
  .offline-bar.is-error { border-color: var(--st-danger); background: var(--st-danger-soft); }
  .offline-bar > .i { --sz: 16px; flex: none; color: var(--st-warning); }
  .offline-bar.is-error > .i { color: var(--st-danger); }
  .offline-bar span { flex: 1 1 150px; min-width: 0; }
  .offline-bar .btn { flex: none; }
  .offline-wrap { display: flex; flex-direction: column; gap: 12px; }
  .offline-snapshot { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .offline-col { min-width: 0; padding: 8px; border: 1px solid var(--st-border); border-radius: var(--st-r-card); background: var(--st-bg); }
  .offline-col-title { display: block; color: var(--st-muted); font-size: var(--st-fs-micro); line-height: var(--st-lh-micro); font-weight: 600; }
  .offline-card { display: block; height: 34px; margin-top: 6px; border: 1px solid var(--st-border); border-radius: 6px; background: var(--st-surface); }
  .offline-note { margin: 0; color: var(--st-muted); font-size: var(--st-fs-micro); line-height: var(--st-lh-micro); }

  /* ---------- кнопки и иконки ---------- */
  .btn { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid var(--st-border); border-radius: 8px; background: var(--st-surface); color: var(--st-text); font: 500 13px/1 var(--st-font); white-space: nowrap; cursor: pointer; text-decoration: none; }
  .btn:hover { border-color: var(--st-border-strong); background: var(--st-surface-2); }
  .btn-primary { background: var(--st-accent); border-color: var(--st-accent); color: light-dark(#fff, #0B0D10); }
  .btn-primary:hover { background: color-mix(in srgb, var(--st-accent) 86%, #000); border-color: transparent; }
  .btn-secondary { background: var(--st-surface); }
  .btn-sm { height: 26px; padding: 0 8px; font-size: 12px; }
  .i { display: inline-grid; place-items: center; flex: none; }
  .i svg { width: var(--sz, 16px); height: var(--sz, 16px); }
}
`;
var SKELETON_LINES = {
  list: ["sk-w80", "sk-w60", "sk-w70", "sk-w40"],
  table: ["sk-w80", "sk-w70", "sk-w80", "sk-w60", "sk-w70", "sk-w40"]
};
var ICONS = {
  alert: /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement("path", { d: "M6.9 2.6 1.9 11.1A1.2 1.2 0 0 0 3 12.9h10a1.2 1.2 0 0 0 1-1.8L9.1 2.6a1.27 1.27 0 0 0-2.2 0z" }), /* @__PURE__ */ import_react2.default.createElement("path", { d: "M8 6v3.2M8 11.8v.2" })),
  refresh: /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, /* @__PURE__ */ import_react2.default.createElement("path", { d: "M13 8a5 5 0 1 1-1.5-3.5" }), /* @__PURE__ */ import_react2.default.createElement("path", { d: "M13 2.5V5h-2.5" })),
  plus: /* @__PURE__ */ import_react2.default.createElement("path", { d: "M8 3v10M3 8h10" })
};
function Icon({ name }) {
  return /* @__PURE__ */ import_react2.default.createElement("i", { className: "i i-" + name, "aria-hidden": "true" }, /* @__PURE__ */ import_react2.default.createElement("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", focusable: "false" }, ICONS[name]));
}
function StateSkeleton({ variant = "list" }) {
  if (variant === "board") {
    return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-skeleton is-board", role: "status", "aria-busy": "true", "aria-label": "Загрузка доски" }, [0, 1, 2].map((column) => /* @__PURE__ */ import_react2.default.createElement("div", { className: "sk-col", key: column, "aria-hidden": "true" }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "sk-col-head" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-id" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-pill" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-w30" })), [0, 1].map((card) => /* @__PURE__ */ import_react2.default.createElement("div", { className: "sk-card", key: card }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "sk-top" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-id" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-chip" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-pill" })), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-title" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-title short" }), /* @__PURE__ */ import_react2.default.createElement("div", { className: "sk-meta" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-av" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-w30" }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-w20" })))))));
  }
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-skeleton is-lines", role: "status", "aria-busy": "true", "aria-label": "Загрузка" }, SKELETON_LINES[variant].map((width, index) => /* @__PURE__ */ import_react2.default.createElement("span", { className: "sk sk-line " + width, key: width + "-" + index, "aria-hidden": "true" })));
}
function EmptyArt() {
  return /* @__PURE__ */ import_react2.default.createElement("svg", { className: "empty-art", viewBox: "0 0 160 112", role: "img", "aria-label": "Пустой лоток с карточками" }, /* @__PURE__ */ import_react2.default.createElement("ellipse", { cx: "80", cy: "99", rx: "52", ry: "6", fill: "var(--st-surface-2)" }), /* @__PURE__ */ import_react2.default.createElement("g", { transform: "rotate(-7 58 54)" }, /* @__PURE__ */ import_react2.default.createElement("rect", { x: "44", y: "24", width: "36", height: "46", rx: "7", fill: "var(--st-type-feat-bg)", stroke: "var(--st-type-feat)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "50", y: "32", width: "16", height: "4", rx: "2", fill: "var(--st-surface)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "50", y: "40", width: "22", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".85" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "50", y: "48", width: "18", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".7" })), /* @__PURE__ */ import_react2.default.createElement("g", { transform: "rotate(7 104 54)" }, /* @__PURE__ */ import_react2.default.createElement("rect", { x: "84", y: "22", width: "36", height: "46", rx: "7", fill: "var(--st-type-ci-bg)", stroke: "var(--st-type-ci)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "90", y: "30", width: "18", height: "4", rx: "2", fill: "var(--st-surface)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "90", y: "38", width: "22", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".85" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "90", y: "46", width: "14", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".7" })), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "60", y: "30", width: "42", height: "48", rx: "8", fill: "var(--st-accent-soft)", stroke: "var(--st-accent-soft)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "67", y: "39", width: "20", height: "4", rx: "2", fill: "var(--st-surface)" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "67", y: "47", width: "28", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".85" }), /* @__PURE__ */ import_react2.default.createElement("rect", { x: "67", y: "55", width: "16", height: "4", rx: "2", fill: "var(--st-surface)", opacity: ".7" }), /* @__PURE__ */ import_react2.default.createElement("path", { d: "M30 64 H64 L72 76 H88 L96 64 H130 V88 A10 10 0 0 1 120 98 H40 A10 10 0 0 1 30 88 Z", fill: "var(--st-surface)", stroke: "var(--st-border-strong)", strokeWidth: "1.5", strokeLinejoin: "round" }), /* @__PURE__ */ import_react2.default.createElement("path", { d: "M30 64 H64 L72 76 H88 L96 64 H130", fill: "none", stroke: "var(--st-border)", strokeWidth: "1.5", strokeLinejoin: "round" }));
}
function RetryButton({ onRetry }) {
  return /* @__PURE__ */ import_react2.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onRetry }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "refresh" }), "Повторить");
}
function EmptyPanel({ copy, reason }) {
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-body is-center" }, /* @__PURE__ */ import_react2.default.createElement(EmptyArt, null), /* @__PURE__ */ import_react2.default.createElement("h2", { className: "state-title" }, copy?.title ?? "Здесь пока пусто"), copy?.text ? /* @__PURE__ */ import_react2.default.createElement("p", { className: "state-text" }, copy.text) : null, reason ? /* @__PURE__ */ import_react2.default.createElement("p", { className: "state-text state-hint" }, reason) : null, copy?.action ?? null);
}
function ErrorPanel({ error, onRetry, onShowLog }) {
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-body is-center" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "error-icon", "aria-hidden": "true" }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "alert" })), /* @__PURE__ */ import_react2.default.createElement("h2", { className: "state-title" }, error?.title ?? "Не удалось загрузить данные"), /* @__PURE__ */ import_react2.default.createElement("p", { className: "state-text" }, error?.message), error?.hint ? /* @__PURE__ */ import_react2.default.createElement("p", { className: "state-text state-hint" }, error.hint) : null, /* @__PURE__ */ import_react2.default.createElement("div", { className: "error-actions" }, onRetry ? /* @__PURE__ */ import_react2.default.createElement("button", { className: "btn btn-primary", type: "button", onClick: onRetry }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "refresh" }), "Повторить") : null, onShowLog ? /* @__PURE__ */ import_react2.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: onShowLog }, "Показать лог") : null));
}
function ErrorBar({ error, onRetry, onShowLog }) {
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "offline-bar is-error", role: "alert" }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "alert" }), /* @__PURE__ */ import_react2.default.createElement("span", null, "Не удалось обновить: ", error?.message), onRetry ? /* @__PURE__ */ import_react2.default.createElement(RetryButton, { onRetry }) : null, onShowLog ? /* @__PURE__ */ import_react2.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onShowLog }, "Лог") : null);
}
function OfflineBar({ onRetry }) {
  return /* @__PURE__ */ import_react2.default.createElement("div", { className: "offline-bar", role: "status" }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "alert" }), /* @__PURE__ */ import_react2.default.createElement("span", null, "Нет связи с плагином - данные могли устареть, изменения недоступны"), onRetry ? /* @__PURE__ */ import_react2.default.createElement(RetryButton, { onRetry }) : null);
}
function StateView({ state, onRetry, onShowLog, empty, skeleton = "list", children = () => null }) {
  switch (state.status) {
    case "ready":
      return /* @__PURE__ */ import_react2.default.createElement(import_react2.default.Fragment, null, children(state.data));
    case "loading":
      return /* @__PURE__ */ import_react2.default.createElement(StateSkeleton, { variant: skeleton });
    case "empty":
      return /* @__PURE__ */ import_react2.default.createElement(EmptyPanel, { copy: empty, reason: state.reason });
    case "offline":
      return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-stack" }, /* @__PURE__ */ import_react2.default.createElement(OfflineBar, { onRetry }), state.lastData === void 0 ? /* @__PURE__ */ import_react2.default.createElement("p", { className: "state-note" }, "Данные не загружены - покажу их, как только появится связь.") : children(state.lastData));
    case "error":
      if (state.lastData === void 0) return /* @__PURE__ */ import_react2.default.createElement(ErrorPanel, { error: state.error, onRetry, onShowLog });
      return /* @__PURE__ */ import_react2.default.createElement("div", { className: "state-stack" }, /* @__PURE__ */ import_react2.default.createElement(ErrorBar, { error: state.error, onRetry, onShowLog }), children(state.lastData));
    default:
      return null;
  }
}

// client-src/screens/epic.jsx
var EPIC_STACK_TOOL = "epic_stack";
var FREE_COLUMNS = Object.freeze(["pre-release", "done"]);
var STATUS_LABELS2 = Object.freeze({
  running: "работает",
  suspended: "приостановлена",
  blocked: "заблокирована",
  waiting: "ждёт",
  done: "готово",
  failed: "сбой"
});
var MAX_ORDER = Number.MAX_SAFE_INTEGER;
var columnOf = (card) => card.column ?? card.columnId ?? "";
function columnIds(columns, titles) {
  return new Set(columns.filter((column) => titles.includes(String(column.title ?? "").trim().toLowerCase())).map((column) => column.id));
}
function columnFlags(columns = []) {
  return { free: columnIds(columns, FREE_COLUMNS), done: columnIds(columns, ["done"]) };
}
function groupEpics(cards = [], columns = []) {
  const children = /* @__PURE__ */ new Map();
  for (const card of cards) {
    if (!card.parent) continue;
    if (!children.has(card.parent)) children.set(card.parent, []);
    children.get(card.parent).push(card);
  }
  const position = new Map(columns.map((column) => [column.id, column.position ?? 0]));
  const byId = new Map(cards.map((card) => [card.id, card]));
  const byOrder = (a, b) => (a.orderNo ?? MAX_ORDER) - (b.orderNo ?? MAX_ORDER) || a.id.localeCompare(b.id);
  return [...children.entries()].map(([parentId, kids]) => ({
    epic: byId.get(parentId) ?? { id: parentId, title: parentId },
    children: [...kids].sort(byOrder)
  })).sort((a, b) => (position.get(a.epic.columnId) ?? 0) - (position.get(b.epic.columnId) ?? 0) || a.epic.id.localeCompare(b.epic.id));
}
function progressOf(children = [], doneIds = /* @__PURE__ */ new Set()) {
  const done = children.filter((child) => child.status === "done" || doneIds.has(child.columnId)).length;
  return { done, total: children.length, percent: children.length ? Math.round(done / children.length * 100) : 0 };
}
function lockOf(children, index, freeIds) {
  if (index === 0) return { locked: false };
  const previous = children[index - 1];
  if (freeIds.has(previous.columnId)) return { locked: false };
  return { locked: true, reason: "Доступно после перехода " + previous.id + " в Pre-release" };
}
function complexityLabel(value) {
  if (value === null || value === void 0 || value === "") return null;
  const text = String(value);
  return text.startsWith("C") ? text : "C" + text;
}
function describeError(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Стек эпика не подключён",
      message,
      hint: "У инструмента board нет роута панели: проверьте, что плагин оркестратора загружен."
    };
  }
  return { title: "Не удалось загрузить стек эпика", message };
}
function useEpicBoard(transport) {
  const [state, setState] = (0, import_react3.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react3.useState)(0);
  const reload = (0, import_react3.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react3.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.board().then((data) => {
      if (!alive) return;
      setState({ status: "ready", data });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function useEpicStack(transport, parent) {
  const [state, setState] = (0, import_react3.useState)({ status: "loading" });
  (0, import_react3.useEffect)(() => {
    let alive = true;
    setState({ status: "loading" });
    transport.call(EPIC_STACK_TOOL, { parent }).then((stack) => {
      if (alive) setState({ status: "ready", stack });
    }).catch((cause) => {
      if (!alive) return;
      setState(isNotConnected(cause) ? { status: "not-connected", message: cause.message } : { status: "error", message: cause?.message ?? String(cause) });
    });
    return () => {
      alive = false;
    };
  }, [transport, parent]);
  return state;
}
function StatusIcon({ status = "waiting", reason }) {
  const label3 = STATUS_LABELS2[status] ?? status;
  return /* @__PURE__ */ import_react3.default.createElement(
    "i",
    {
      className: "i status-i",
      "data-status": status,
      role: "img",
      "aria-label": "Статус: " + label3,
      title: reason ?? label3
    }
  );
}
function EpicChild({ child, order, lock, onOpenCard, epicId }) {
  const current = child.status === "running";
  const open = () => onOpenCard(child.id);
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "d1-epic-child" + (lock.locked ? " is-locked" : "") + (current ? " is-current" : "") }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "d1-order" + (lock.locked ? " is-locked" : ""), "aria-hidden": "true" }, lock.locked ? /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-lock" }) : order), /* @__PURE__ */ import_react3.default.createElement(
    "div",
    {
      className: "d1-epic-child-card",
      "data-epic": epicTone(epicId ?? child.parent ?? ""),
      "data-epic-role": "child",
      role: "button",
      tabIndex: 0,
      "aria-label": "Открыть карточку " + child.id + ": " + child.title,
      onClick: open,
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          open();
        }
      }
    },
    /* @__PURE__ */ import_react3.default.createElement("div", { className: "d1-child-top" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-id" }, child.id), /* @__PURE__ */ import_react3.default.createElement(StatusIcon, { status: child.status, reason: child.statusReason }), /* @__PURE__ */ import_react3.default.createElement("span", { className: "d1-child-col" }, columnOf(child))),
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "d1-child-title" }, child.title),
    current ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "d1-current" }, "в работе") : null,
    lock.locked ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "d1-lock", title: lock.reason }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-lock" })) : null
  ));
}
function EpicChildren({ epic, boardChildren, flags, transport, onOpenCard }) {
  const stack = useEpicStack(transport, epic.id);
  const live = stack.status === "ready" && Array.isArray(stack.stack) && stack.stack.length > 0;
  const children = live ? stack.stack : boardChildren;
  const progress = progressOf(children, flags.done);
  const nearest = children.filter((child) => child.status !== "done").slice(0, 3);
  const note = stack.status === "not-connected" ? "Стек эпика не подключён к панели: у инструмента epic_stack нет роута. Порядок детей показан по данным доски." : stack.status === "error" ? "Не удалось перечитать стек: " + stack.message : null;
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "d1-epic-children" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "d1-epic-children-inner" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-progress" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "epic-progress-text" }, "готово ", progress.done, " из ", progress.total), /* @__PURE__ */ import_react3.default.createElement("span", { className: "epic-progress-percent" }, progress.percent, "%"), /* @__PURE__ */ import_react3.default.createElement(
    "span",
    {
      className: "epic-progress-bar",
      role: "progressbar",
      "aria-label": "Прогресс эпика",
      "aria-valuemin": 0,
      "aria-valuemax": progress.total,
      "aria-valuenow": progress.done
    },
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "epic-progress-fill", style: { width: progress.percent + "%" } })
  )), nearest.length ? /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-ribbon", "aria-label": "Ближайшие по ордеру" }, nearest.map((child) => /* @__PURE__ */ import_react3.default.createElement("span", { className: "epic-ribbon-chip", key: child.id }, child.id))) : null, note ? /* @__PURE__ */ import_react3.default.createElement("p", { className: "epic-note", role: "status" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), note) : null, children.map((child, index) => /* @__PURE__ */ import_react3.default.createElement(EpicChild, { key: child.id, child, order: index + 1, lock: lockOf(children, index, flags.free), onOpenCard, epicId: epic.id })), /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-foot" }, /* @__PURE__ */ import_react3.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm epic-add",
      type: "button",
      disabled: true,
      title: "Не подключено: у панели нет роута для создания дочерней карточки"
    },
    /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }),
    "Дочерняя карточка"
  ))));
}
function EpicCard({ epic, boardChildren, flags, transport, onOpenCard }) {
  const [open, setOpen] = (0, import_react3.useState)(() => Boolean(readUiPrefs().openEpics[epic.id]));
  const toggle = (0, import_react3.useCallback)(() => {
    setOpen((value) => !value);
    updateUiPrefs((prefs) => ({ ...prefs, openEpics: toggledFlag(prefs.openEpics, epic.id) }));
  }, [epic.id]);
  const progress = progressOf(boardChildren, flags.done);
  const complexity = complexityLabel(epic.complexity);
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "d1-epic" + (open ? " is-open is-opening" : "") }, /* @__PURE__ */ import_react3.default.createElement(
    "button",
    {
      className: "task-card d1-stack-card",
      type: "button",
      "aria-expanded": open,
      "aria-label": epic.id + ": " + epic.title,
      "data-type": epic.type ?? "",
      "data-priority": epic.priority ?? "P2",
      "data-status": epic.status ?? "waiting",
      "data-epic": epicTone(epic.id),
      onClick: toggle
    },
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-layers", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-layer l2" }), /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-layer l1" })),
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "task-card__surface" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-top" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-id" }, epic.id), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-crit" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-crit-dot", "aria-hidden": "true" }), epic.priority ?? "P2"), complexity ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-c" }, complexity) : null), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-title" }, epic.title), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-meta" }, /* @__PURE__ */ import_react3.default.createElement(StatusIcon, { status: epic.status, reason: epic.statusReason }), epic.agent ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-agent" }, epic.agent) : null, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-done" }, "готово ", progress.done, "/", progress.total), /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-down tc-chevron", "aria-hidden": "true" }))),
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-stack", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-stack-layer a" }), /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-stack-layer b" }), /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-stack-layer c" }), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-stack-n" }, boardChildren.length))
  ), open ? /* @__PURE__ */ import_react3.default.createElement(
    EpicChildren,
    {
      epic,
      boardChildren,
      flags,
      transport,
      onOpenCard
    }
  ) : null);
}
function OrderLegend({ group, flags }) {
  if (!group) return null;
  return /* @__PURE__ */ import_react3.default.createElement("ul", { className: "order-legend" }, group.children.slice(0, 3).map((child, index) => {
    const lock = lockOf(group.children, index, flags.free);
    return /* @__PURE__ */ import_react3.default.createElement("li", { key: child.id, className: lock.locked ? "legend-locked" : void 0 }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "order-badge is-static" + (lock.locked ? " is-locked" : ""), "aria-hidden": "true" }, lock.locked ? /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-lock" }) : index + 1), /* @__PURE__ */ import_react3.default.createElement("div", null, /* @__PURE__ */ import_react3.default.createElement("strong", null, child.id, " · ", lock.locked ? "ждёт" : "доступна"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "legend-note" }, index === 0 ? "первая в ордере" : lock.locked ? lock.reason : "предыдущая в " + columnOf(group.children[index - 1]))));
  }));
}
function EpicSnapshot({ data }) {
  const epics = groupEpics(data.cards, data.columns);
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-wrap" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-snapshot", "aria-hidden": "true" }, epics.slice(0, 4).map(({ epic, children }) => /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-col", key: epic.id }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "offline-col-title" }, epic.id), Array.from({ length: Math.min(children.length, 4) }, (_, index) => /* @__PURE__ */ import_react3.default.createElement("span", { className: "offline-card", key: index }))))), /* @__PURE__ */ import_react3.default.createElement("p", { className: "offline-note" }, "Стек остаётся по последнему снимку доски; изменения недоступны до восстановления связи."));
}
function EpicScreen({ transport, onOpenCard }) {
  const api = (0, import_react3.useMemo)(() => transport ?? createTransport(), [transport]);
  const [state, reload] = useEpicBoard(api);
  const [openCardId, setOpenCardId] = (0, import_react3.useState)(null);
  const openCard = onOpenCard ?? setOpenCardId;
  const data = state.data ?? state.lastData;
  const epics = (0, import_react3.useMemo)(() => data ? groupEpics(data.cards, data.columns) : [], [data]);
  const flags = (0, import_react3.useMemo)(() => columnFlags(data?.columns ?? []), [data]);
  const childrenTotal = epics.reduce((sum, group) => sum + group.children.length, 0);
  const viewState = state.status === "ready" && epics.length === 0 ? { ...state, status: "empty" } : state;
  return /* @__PURE__ */ import_react3.default.createElement("section", { className: "surface-panel epic orch-epic", "aria-label": "Стек эпика оркестратора" }, /* @__PURE__ */ import_react3.default.createElement("style", null, epic_css_default), /* @__PURE__ */ import_react3.default.createElement("main", { className: "epic-page" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-spec" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-copy" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "eyebrow" }, "S9 · стек эпика"), /* @__PURE__ */ import_react3.default.createElement("h1", null, "Стек эпика"), /* @__PURE__ */ import_react3.default.createElement("p", null, "Карточка-стопка эпика: слои со смещением, по клику стек раскрывается вниз, дочерние карточки идут по ордеру."), /* @__PURE__ */ import_react3.default.createElement(OrderLegend, { group: epics[0], flags })), /* @__PURE__ */ import_react3.default.createElement("section", { className: "column epic-column", "aria-label": "Эпики" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "col-head" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-name" }, "Эпики"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "count-chip" }, epics.length), /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-wip" }, childrenTotal, " детей"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "col-add", type: "button", "aria-label": "Обновить стек", title: "Обновить", onClick: reload }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }))), /* @__PURE__ */ import_react3.default.createElement("div", { className: "col-body epic-col-body" }, viewState.status === "ready" ? /* @__PURE__ */ import_react3.default.createElement("div", { className: "epic-stack" }, epics.map(({ epic, children }) => /* @__PURE__ */ import_react3.default.createElement(
    EpicCard,
    {
      key: epic.id,
      epic,
      boardChildren: children,
      flags,
      transport: api,
      onOpenCard: openCard
    }
  ))) : /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-states epic-states" }, /* @__PURE__ */ import_react3.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react3.default.createElement(
    StateView,
    {
      state: viewState,
      skeleton: "list",
      onRetry: reload,
      empty: {
        title: "Эпиков нет",
        text: "На доске нет карточек с детьми: у эпика появится стек, когда у него будет хотя бы одна дочерняя карточка."
      }
    },
    (lastData) => /* @__PURE__ */ import_react3.default.createElement(EpicSnapshot, { data: lastData })
  )))))), openCardId ? /* @__PURE__ */ import_react3.default.createElement(CardDrawer, { cardId: openCardId, transport: api, onClose: () => setOpenCardId(null), onOpenCard: setOpenCardId }) : null);
}
var Component = EpicScreen;

// client-src/screens/board.jsx
var import_react5 = require("react");

// client-src/screens/board-time.js
var int = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : 0;
};
function durationLabel(minutes) {
  const total = Math.max(0, int(minutes));
  if (total < 60) return total + " мин";
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? hours + " ч " + rest + " м" : hours + " ч";
}
function cardTimeView(card, column) {
  if (!card || card.forecastMin === null || card.forecastMin === void 0) return null;
  const sumKind = column?.time?.sumKind ?? null;
  if (!sumKind) return null;
  const forecast = int(card.forecastMin);
  const elapsed = int(card.elapsedMin);
  const overrun = card.overrunMin === null || card.overrunMin === void 0 ? 0 : int(card.overrunMin);
  const remaining = card.remainingMin === null || card.remainingMin === void 0 ? 0 : Math.max(0, int(card.remainingMin));
  if (overrun > 0) {
    return {
      text: "перерасход " + overrun + " мин",
      title: "прогноз " + forecast + " мин · прошло " + elapsed + " мин · перерасход " + overrun + " мин",
      overrun: true
    };
  }
  const title = "прогноз " + forecast + " мин · прошло " + elapsed + " мин · осталось " + remaining;
  if (card.started === true) return { text: "осталось ~" + remaining + " мин", title, overrun: false };
  return { text: "~" + forecast + " мин", title, overrun: false };
}
function columnTimeView(column) {
  const time = column?.time;
  if (!time || !time.sumKind || time.sumMin === null || time.sumMin === void 0) return null;
  const sum = Math.max(0, int(time.sumMin));
  const overrun = time.overrunMin === null || time.overrunMin === void 0 ? 0 : int(time.overrunMin);
  const parts = ["карточек: " + int(time.cards), "без оценки: " + int(time.noEstimate)];
  if (overrun > 0) parts.push("перерасход: " + overrun + " мин");
  return { text: "Σ ~" + durationLabel(sum), title: parts.join(" · "), overrun: overrun > 0 };
}

// client-src/screens/board.jsx
var DONE_TITLE = "done";
var IN_PROGRESS_TITLE = "in progress";
var EMPTY_FILTERS = Object.freeze({
  column: "",
  status: "",
  type: "",
  priority: "",
  complexity: "",
  agent: "",
  tag: ""
});
var FILTER_KEYS = Object.freeze(["column", "status", "type", "priority", "complexity", "agent", "tag"]);
var FILTER_LABELS = Object.freeze({
  column: "Колонка",
  status: "Статус",
  type: "Тип",
  priority: "Приоритет",
  complexity: "Сложность",
  agent: "Агент",
  tag: "Тег"
});
var ARROW_STEP = 288;
var NOT_CONNECTED_TITLE = "Не подключено: у панели нет роута для этого действия";
var AUTO_LEVERS = Object.freeze([
  Object.freeze({ label: "Авто-пуш", key: "release.autoPush" }),
  Object.freeze({ label: "Авто-мерж ПР", key: "release.autoMergePr" }),
  Object.freeze({ label: "Авто-ретраи", key: "automation.autoRetry" }),
  Object.freeze({ label: "Failover модели", key: "automation.failoverModels" })
]);
var SWITCH_LEVERS = Object.freeze([
  Object.freeze({ title: "Приём из Triage", key: "board.intakeOpen", aria: "Приём из Triage открыт" }),
  Object.freeze({ title: "Ручной режим", key: "flow.manualMode", aria: "Ручной режим" })
]);
var PRE_RELEASE_TITLE = "pre-release";
var BOARD_CSS = `
/* ---------- иконки доски: маски app.css, которых не было в S1 ---------- */
@property --tc-angle {
  syntax: "<angle>";
  initial-value: 0deg;
  inherits: false;
}

@keyframes tc-border-run {
  to { --tc-angle: 360deg; }
}

@keyframes tc-blocked-glow {
  0%, 100% { box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 8%, transparent); }
  50% { box-shadow: 0 0 15px color-mix(in srgb, var(--danger) 18%, transparent); }
}

@keyframes board-spin {
  to { transform: rotate(360deg); }
}

@keyframes board-breathe {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

@keyframes board-sway {
  0%, 100% { transform: rotate(-8deg); }
  50% { transform: rotate(8deg); }
}

@scope (.orch-board) {
  :scope {
    --ic-chev-left: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M15 6l-6 6 6 6'/%3E%3C/svg%3E");
    --ic-chev-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9 6l6 6-6 6'/%3E%3C/svg%3E");
    --ic-filter: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 6h16M7 12h10M10 18h4'/%3E%3C/svg%3E");
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-pause: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M9 5v14M15 5v14'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-stop: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linejoin='round'%3E%3Crect x='5' y='5' width='14' height='14' rx='2'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-arrow-up: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 19V5M6 11l6-6 6 6'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }

  .i-chev-left { --icon: var(--ic-chev-left); }
  .i-chev-right { --icon: var(--ic-chev-right); }
  .i-filter { --icon: var(--ic-filter); }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-pause { --icon: var(--ic-pause); }
  .i-lock { --icon: var(--ic-lock); }
  .i-clock { --icon: var(--ic-clock); }
  .i-check { --icon: var(--ic-check); }
  .i-alert { --icon: var(--ic-alert); }
  .i-stop { --icon: var(--ic-stop); }
  .i-plus { --icon: var(--ic-plus); }
  .i-arrow-up { --icon: var(--ic-arrow-up); }

  /* ---------- кнопки и поля: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }
  .select { width: 100%; min-width: 0; height: 32px; padding: 0 28px 0 10px; appearance: none; -webkit-appearance: none; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .select:hover { border-color: var(--border-strong); }
  .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .select-wrap { position: relative; display: block; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }

  /* ---------- доска: каркас ---------- */
  .board-content { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; min-height: 48px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--surface); }
  .toolbar-left, .toolbar-right { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; min-width: 0; }
  .toolbar-right { justify-content: flex-end; }
  .lever { display: inline-flex; align-items: center; gap: 8px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .lever-label { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .toolbar-search { flex: 0 1 220px; width: 220px; min-width: 170px; }
  .release-lever { gap: 6px; }
  .release-lever .select-wrap { width: 112px; }
  .release-lever .select { height: 28px; padding: 0 26px 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .lever .switch { color: var(--text); }
  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover:not(:disabled) { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }
  .seg button:disabled { opacity: 0.55; cursor: not-allowed; }
  .switch { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 28px; font-size: var(--fs-small); line-height: var(--lh-small); color: var(--text); cursor: pointer; user-select: none; }
  .switch > input { position: absolute; width: 1px; height: 1px; opacity: 0; margin: 0; }
  .switch-track { position: relative; flex: none; width: 36px; height: 20px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface-2); transition: background var(--dur-switch) var(--ease-out), border-color var(--dur-switch) var(--ease-out); }
  .switch-track::after { content: ""; position: absolute; top: 1px; left: 1px; width: 16px; height: 16px; border-radius: 50%; background: var(--switch-knob); box-shadow: var(--shadow-sm); transition: transform var(--dur-switch) var(--ease-spring); }
  .switch > input:checked + .switch-track { border-color: var(--accent); background: var(--accent); }
  .switch > input:checked + .switch-track::after { transform: translateX(16px); }
  .switch > input:focus-visible + .switch-track { outline: 2px solid var(--accent); outline-offset: 2px; }
  .switch > input:disabled + .switch-track { opacity: 0.4; }
  .switch:has(input:disabled) { cursor: not-allowed; opacity: 0.7; }
  .tool-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .tool-chip .dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--border-strong); }
  .tool-chip:hover:not(:disabled) { border-color: var(--border-strong); }
  .tool-chip.is-on { border-color: transparent; background: var(--accent-soft); color: var(--accent-ink); font-weight: 500; }
  .tool-chip.is-on .dot { background: var(--accent); }
  .tool-chip:disabled { opacity: 0.55; cursor: not-allowed; }
  .stop-btn { gap: 4px; height: 28px; padding: 0 8px; font-size: var(--fs-small); }
  .stop-btn .i { --sz: 14px; color: var(--danger); }
  .stop-btn[aria-pressed="true"] { border-color: var(--danger); background: var(--danger-soft); color: var(--danger-ink); }
  .filter-btn { gap: 6px; }
  .filter-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: var(--r-pill); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: 18px; font-weight: 600; }

  .scope-line { display: flex; align-items: center; gap: 6px; flex: none; flex-wrap: wrap; min-height: 28px; padding: 6px 12px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .scope-dot { width: 6px; height: 6px; flex: none; border-radius: 50%; background: var(--accent); }

  /* ---------- фильтры ---------- */
  .filters-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 40px; padding: 6px 12px; border-bottom: 1px solid var(--border); background: var(--bg); }
  .filter-chip { display: inline-flex; align-items: center; gap: 2px; height: 28px; padding: 0 4px 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .filter-chip button { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 4px; color: var(--text-muted); }
  .filter-chip button:hover { background: var(--surface-2); color: var(--text); }
  .filter-reset { height: 28px; padding: 0 8px; border-radius: var(--r-icon); color: var(--accent-ink); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .filter-reset:hover { background: var(--accent-soft); }
  .filter-pop { position: relative; }
  .filter-pop > summary { list-style: none; }
  .filter-pop > summary::-webkit-details-marker { display: none; }
  .filter-pop[open] > summary { border-color: var(--border-strong); background: var(--surface-2); }
  .filter-pop:not([open]) > .filter-panel { display: none; }
  .filter-panel { position: absolute; top: calc(100% + 8px); right: 0; z-index: 40; width: 560px; max-width: calc(100vw - 24px); padding: 16px; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-lg); }
  .filter-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .filter-panel-title { margin: 0; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .filter-panel-note { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .filter-panel-hint { margin: 4px 0 0; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .filter-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
  .filter-panel-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 16px; }

  /* ---------- колонки ---------- */
  .board-viewport { position: relative; display: flex; flex: 1; min-height: 0; }
  .board-scroll { flex: 1; min-width: 0; min-height: 0; overflow-x: auto; overflow-y: hidden; padding: 12px 52px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .columns { display: flex; align-items: stretch; gap: 8px; width: max-content; min-width: 100%; height: 100%; }
  .column { display: flex; flex-direction: column; flex: none; min-height: 0; }
  .col-triage { width: 240px; }
  .col-standard { width: 280px; }
  .column[data-col="done"], .column[data-col="archive"] { width: 240px; }
  .col-head { display: flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 2px 6px; }
  .col-name { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .col-wip { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-wip.is-over { color: var(--danger); font-weight: 600; }
  /* k5936: неброская сумма колонки: сжимается/обрезается первой, не ломая шапку. */
  .col-time { min-width: 0; flex: 0 1 auto; overflow: hidden; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
  .count-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .col-add { display: grid; place-items: center; width: 28px; height: 28px; margin-left: auto; flex: none; border-radius: var(--r-icon); color: var(--text-muted); cursor: pointer; }
  .col-add:hover:not(:disabled) { background: var(--surface-2); color: var(--text); }
  .col-add:disabled { opacity: 0.45; cursor: not-allowed; }
  .col-add .i { --sz: 16px; }
  .col-fold { display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: var(--r-icon); color: var(--text-muted); cursor: pointer; }
  .col-fold:hover { background: var(--surface-2); color: var(--text); }
  .col-fold .i { --sz: 16px; }
  .pre-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: 0 2px 8px; }
  .pre-actions .btn { height: 24px; padding: 0 6px; gap: 4px; font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .pre-actions .btn .i { --sz: 12px; }
  .col-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow-x: hidden; overflow-y: auto; padding: 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--col-bg); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .col-body.is-drop { border-color: var(--accent); background: var(--accent-soft); }
  .col-empty { margin: auto 0; padding: 12px 4px; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; }
  .col-collapsed { display: flex; flex-direction: column; align-items: center; gap: 8px; flex: none; width: 40px; height: 100%; padding: 10px 0; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--col-bg); color: var(--text-muted); font: inherit; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
  .col-collapsed:hover { border-color: var(--border-strong); background: var(--surface-2); color: var(--text); }
  .col-collapsed-n { display: inline-grid; place-items: center; min-width: 22px; height: 20px; padding: 0 4px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font-size: var(--fs-micro); line-height: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .col-collapsed-label { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; letter-spacing: 0.02em; writing-mode: vertical-rl; }
  .col-collapsed-chevron { --sz: 12px; color: var(--text-muted); }
  .col-collapsed:hover .col-collapsed-chevron { color: var(--text); }

  .board-arrow { position: absolute; top: 50%; z-index: 4; display: grid; place-items: center; width: 36px; height: 36px; border: 1px solid var(--border); border-radius: 50%; background: color-mix(in srgb, var(--surface) 92%, transparent); color: var(--text); box-shadow: var(--shadow-md); backdrop-filter: blur(6px); cursor: pointer; transform: translateY(-50%); transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
  .board-arrow--prev { left: 10px; }
  .board-arrow--next { right: 10px; }
  .board-arrow .i { --sz: 18px; }
  .board-arrow:hover:not(:disabled) { border-color: var(--border-strong); background: var(--surface); }
  .board-arrow:disabled { opacity: 0.32; cursor: default; }
  .board-arrow[hidden] { display: none; }

  /* ---------- карточка ---------- */
  .task-card { position: relative; display: block; width: 100%; border-radius: var(--r-card); color: var(--text); outline: none; cursor: grab; user-select: none; -webkit-user-select: none; transition: transform var(--dur-fast) var(--ease-out); }
  .task-card:active { cursor: grabbing; }
  .task-card.is-dragging { opacity: 0.35; }
  /* hover меняет только цвет рамки: без transform, чтобы карточка не дёргалась под курсором */
  .task-card:active { transform: scale(0.99); }
  .task-card:focus-visible .task-card__surface { outline: 2px solid var(--accent); outline-offset: 2px; }
  .task-card .task-card__surface { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 6px; min-height: 84px; padding: 10px 10px 10px 14px; border: 2px solid var(--border); border-radius: var(--r-card); background: var(--surface); transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out); }
  .task-card .task-card__surface::before { content: ""; position: absolute; top: 8px; bottom: 8px; left: 0; width: 6px; border-radius: 0 3px 3px 0; background: var(--strip, var(--border-strong)); }
  .task-card:hover .task-card__surface { border-color: var(--border-strong); }
  ${epic_frame_css_default}
  .task-card[data-type="feat"] { --strip: var(--type-feat-strip); }
  .task-card[data-type="bug"] { --strip: var(--type-bug-strip); }
  .task-card[data-type="process"] { --strip: var(--type-process-strip); }
  .task-card[data-type="ci"] { --strip: var(--type-ci-strip); }
  .task-card[data-type="docs"] { --strip: var(--type-docs-strip); }
  .task-card[data-type="tech"] { --strip: var(--type-tech-strip); }
  .task-card[data-status="running"] .task-card__surface { background: color-mix(in srgb, var(--success) 4%, var(--surface)); }
  .task-card[data-status="running"] .task-card__surface::after { content: ""; position: absolute; inset: -2px; z-index: 2; padding: 2px; border-radius: calc(var(--r-card) + 2px); background: conic-gradient(from var(--tc-angle), transparent 0deg, transparent 300deg, color-mix(in srgb, var(--accent) 35%, transparent) 322deg, var(--accent) 342deg, transparent 358deg); -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); mask-composite: exclude; pointer-events: none; animation: tc-border-run 2.6s linear infinite; }
  .task-card[data-status="blocked"] .task-card__surface { border-color: color-mix(in srgb, var(--danger) 12%, var(--border)); background: color-mix(in srgb, var(--danger) 6%, var(--surface)); animation: tc-blocked-glow 2.4s ease-in-out infinite; }
  .task-card .tc-top { display: flex; align-items: center; gap: 6px; height: 18px; min-width: 0; }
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
  .task-card .tc-tags { overflow: hidden; color: var(--text-dim); font-size: var(--fs-micro); text-overflow: ellipsis; }
  /* k5936: время - мелкий чип в той же мета-строке, не новая строка и не плашка. */
  .task-card .tc-time { display: inline-flex; align-items: center; flex: none; height: 18px; margin-left: auto; padding: 0 5px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .task-card .tc-time.is-overrun { background: var(--danger-soft); color: var(--danger-ink); font-weight: 600; }

  /* ---------- статусные иконки: app.css ---------- */
  .status-i { --sz: 14px; }
  .status-i[data-status="running"] { --icon: var(--ic-refresh); color: var(--st-running); animation: board-spin 1.4s linear infinite; transform-origin: center; }
  .status-i[data-status="suspended"] { --icon: var(--ic-pause); color: var(--st-suspended); }
  .status-i[data-status="blocked"] { --icon: var(--ic-lock); color: var(--st-blocked); animation: board-sway var(--dur-sway) ease-in-out infinite; }
  .status-i[data-status="waiting"] { --icon: var(--ic-clock); color: var(--st-waiting); animation: board-breathe var(--dur-breathe) ease-in-out infinite; }
  .status-i[data-status="done"] { --icon: var(--ic-check); color: var(--st-done); }
  .status-i[data-status="failed"] { --icon: var(--ic-x); color: var(--st-failed); }

  /* ---------- полосы ошибки и подтверждения ---------- */
  .board-alert, .board-confirm, .board-note, .board-release { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--danger); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .board-alert .i, .board-confirm .i, .board-note .i, .board-release .i { --sz: 14px; }
  .board-alert .btn, .board-confirm .btn, .board-note .btn, .board-release .btn { margin-left: auto; }
  .board-confirm, .board-release { border-bottom-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  .board-note { border-bottom-color: var(--success); background: color-mix(in srgb, var(--success) 10%, var(--surface)); color: var(--text); }
  .board-release .input { flex: 1 1 200px; min-width: 160px; height: 28px; }

  /* ---------- футер ---------- */
  .panel-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 40px; padding: 0 12px; border-top: 1px solid var(--border); background: var(--surface); }
  .footer-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .footer-meta .sep { color: var(--text-muted); }

  /* ---------- состояния S10 внутри доски ---------- */
  .board-state { flex: 1; min-height: 0; background: var(--surface); }
  .board-state .state-body, .board-state .state-stack { flex: 1; }

  /* ---------- стек эпика: S9 (epic.jsx) внутри колонки ---------- */
  .board-epic .epic-foot .btn { width: 100%; justify-content: center; }
}
`;
function describeError2(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Доска не подключена",
      message,
      hint: "У инструмента board нет роута панели: проверьте, что плагин оркестратора загружен."
    };
  }
  return { title: "Не удалось загрузить доску", message };
}
function useBoard(transport) {
  const [state, setState] = (0, import_react5.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react5.useState)(0);
  const reload = (0, import_react5.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react5.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.board().then((data) => {
      if (!alive) return;
      setState(data.columns.length ? { status: "ready", data } : { status: "empty", data });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError2(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function uniqueValues(cards, pick) {
  const values = /* @__PURE__ */ new Set();
  for (const card of cards) for (const value of pick(card)) if (value) values.add(value);
  return [...values].sort((a, b) => String(a).localeCompare(String(b)));
}
function filterOptions(data) {
  const plain = (values) => values.map((value) => ({ value, label: value }));
  return {
    column: data.columns.map((column) => ({ value: column.id, label: column.title })),
    status: plain(uniqueValues(data.cards, (card) => [card.status])),
    type: plain(uniqueValues(data.cards, (card) => [card.type])),
    priority: plain(uniqueValues(data.cards, (card) => [card.priority])),
    complexity: plain(uniqueValues(data.cards, (card) => [card.complexity])),
    agent: plain(uniqueValues(data.cards, (card) => [card.agent])),
    tag: plain(uniqueValues(data.cards, (card) => card.tags ?? []))
  };
}
function cardMatches(card, filters, search) {
  const query = search.trim().toLowerCase();
  if (query) {
    const haystack = [card.id, card.title, card.agent, ...card.tags ?? []].join(" ").toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  if (filters.column && card.columnId !== filters.column) return false;
  if (filters.status && card.status !== filters.status) return false;
  if (filters.type && card.type !== filters.type) return false;
  if (filters.priority && card.priority !== filters.priority) return false;
  if (filters.complexity && card.complexity !== filters.complexity) return false;
  if (filters.agent && card.agent !== filters.agent) return false;
  if (filters.tag && !(card.tags ?? []).includes(filters.tag)) return false;
  return true;
}
function countInProgress(data) {
  const ids = new Set(data.columns.filter((column) => column.title.trim().toLowerCase() === IN_PROGRESS_TITLE).map((column) => column.id));
  return data.cards.filter((card) => ids.has(card.columnId)).length;
}
function activeFilterItems(filters, search, options) {
  const items = FILTER_KEYS.filter((key) => filters[key]).map((key) => {
    const match = options[key].find((option) => option.value === filters[key]);
    return { key, label: FILTER_LABELS[key] + ": " + (match?.label ?? filters[key]) };
  });
  if (search.trim()) items.push({ key: "search", label: "Поиск: " + search.trim() });
  return items;
}
function settingValue(settings, key, fallback) {
  let node = settings;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return fallback;
    node = node[part];
  }
  return node === void 0 || node === null ? fallback : node;
}
function activeRelease(releases) {
  return releases.find((release) => release.status === "pushing" && !release.blocked) ?? null;
}
function releaseMessage(tool, result) {
  if (tool === "releaseChecks") {
    const failed = Array.isArray(result?.failedRequired) && result.failedRequired.length ? " (обязательные: " + result.failedRequired.join(", ") + ")" : "";
    return "Проверки: пройдено " + (result?.passed ?? 0) + ", упало " + (result?.failed ?? 0) + failed;
  }
  if (tool === "releasePush") {
    if (result?.ok === false) return "Пуш остановлен: " + (result?.message ?? result?.code ?? "причина не указана");
    if (result?.merged) return "Релиз отправлен: ПР смержен";
    if (result?.prUrl) return "Релиз отправлен, ПР создан: " + result.prUrl;
    return result?.message ?? "Релиз отправлен";
  }
  if (tool === "releaseBlock") {
    return "Мержи в релиз " + (result?.id ?? "") + " заблокированы" + (result?.blockReason ? ": " + result.blockReason : "");
  }
  return "Готово";
}
function modeTitle(settings) {
  if (settings === null) return "режим не подключён";
  return settingValue(settings, "board.mode", "kanban") === "release" ? "Режим: релизы" : "Режим: канбан";
}
function releaseLine(release) {
  if (!release) return "релиз не выбран";
  return "релиз " + release.id + " · " + (release.status ?? "без статуса");
}
function useLevers(transport) {
  const supported = (0, import_react5.useMemo)(() => ({
    settings: typeof transport?.settings === "function",
    change: typeof transport?.settingsChange === "function",
    releases: typeof transport?.releases === "function",
    checks: typeof transport?.releaseChecks === "function",
    push: typeof transport?.releasePush === "function",
    block: typeof transport?.releaseBlock === "function"
  }), [transport]);
  const [loaded, setLoaded] = (0, import_react5.useState)({ settings: null, releases: [] });
  const [pending, setPending] = (0, import_react5.useState)(null);
  const [error, setError] = (0, import_react5.useState)(null);
  const [notice, setNotice] = (0, import_react5.useState)(null);
  const [selected, setSelected] = (0, import_react5.useState)(null);
  const [confirm, setConfirm] = (0, import_react5.useState)(null);
  const refresh = (0, import_react5.useCallback)(async () => {
    if (!supported.settings && !supported.releases) return;
    const [settingsAnswer, releasesAnswer] = await Promise.all([
      supported.settings ? transport.settings() : Promise.resolve(null),
      supported.releases ? transport.releases() : Promise.resolve(null)
    ]);
    setLoaded({
      settings: supported.settings ? settingsAnswer?.settings ?? {} : null,
      releases: supported.releases && Array.isArray(releasesAnswer?.releases) ? releasesAnswer.releases : []
    });
  }, [transport, supported]);
  (0, import_react5.useEffect)(() => {
    let alive = true;
    refresh().catch((cause) => {
      if (alive) setError("Не удалось загрузить рычаги и релизы: " + (cause?.message ?? cause));
    });
    return () => {
      alive = false;
    };
  }, [refresh]);
  const currentRelease = (0, import_react5.useMemo)(() => {
    const id = selected ?? activeRelease(loaded.releases)?.id ?? "";
    return loaded.releases.find((release) => release.id === id) ?? null;
  }, [loaded.releases, selected]);
  const change = (0, import_react5.useCallback)(async (key, value) => {
    if (!supported.change) {
      setError(NOT_CONNECTED_TITLE);
      return false;
    }
    setPending(key);
    setError(null);
    setNotice(null);
    try {
      await transport.settingsChange({ key, value, ownerInstruction: null });
      await refresh();
      return true;
    } catch (cause) {
      setError("Не удалось сохранить «" + key + "»: " + (cause?.message ?? cause));
      return false;
    } finally {
      setPending(null);
    }
  }, [transport, supported.change, refresh]);
  const runRelease = (0, import_react5.useCallback)(async (tool, args) => {
    if (typeof transport?.[tool] !== "function") {
      setError(NOT_CONNECTED_TITLE);
      return false;
    }
    setPending(tool);
    setError(null);
    setNotice(null);
    try {
      const result = await transport[tool](args);
      if (result?.ok === false) setError(releaseMessage(tool, result));
      else setNotice(releaseMessage(tool, result));
      await refresh();
      return result?.ok !== false;
    } catch (cause) {
      setError("Не удалось выполнить «" + tool + "»: " + (cause?.message ?? cause));
      return false;
    } finally {
      setPending(null);
    }
  }, [transport, refresh]);
  const request = (0, import_react5.useCallback)((kind) => {
    if (currentRelease) setConfirm({ kind, release: currentRelease, reason: "" });
  }, [currentRelease]);
  const confirmAction = (0, import_react5.useCallback)(async () => {
    if (!confirm) return;
    const ok = confirm.kind === "push" ? await runRelease("releasePush", { release: confirm.release.id, confirm: true }) : await runRelease("releaseBlock", { release: confirm.release.id, reason: confirm.reason.trim() || null });
    if (ok) setConfirm(null);
  }, [confirm, runRelease]);
  return {
    ready: loaded.settings !== null,
    settings: loaded.settings,
    releases: loaded.releases,
    currentRelease,
    selectedReleaseId: currentRelease?.id ?? "",
    selectRelease: setSelected,
    pending,
    busy: pending !== null,
    error,
    notice,
    confirm,
    setConfirmReason: (reason) => setConfirm((prev) => prev ? { ...prev, reason } : prev),
    dismiss: () => {
      setError(null);
      setNotice(null);
    },
    change,
    runRelease,
    request,
    confirmAction,
    cancelConfirm: () => setConfirm(null),
    supported
  };
}
function BoardCard({ card, dnd, column }) {
  const dragging = dnd.dragId === card.id;
  const epicRole = card.parent ? "child" : void 0;
  const time = cardTimeView(card, column);
  return /* @__PURE__ */ import_react4.default.createElement(
    "article",
    {
      className: "task-card" + (dragging ? " is-dragging" : ""),
      draggable: true,
      onClick: () => dnd.onOpen?.(card.id),
      "data-type": card.type ?? "feat",
      "data-priority": card.priority ?? "P2",
      "data-status": card.status ?? "waiting",
      "data-epic": epicRole ? epicTone(card.parent) : void 0,
      "data-epic-role": epicRole,
      "aria-label": card.id + ": " + card.title,
      onDragStart: (event) => {
        event.dataTransfer?.setData("text/plain", card.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
        dnd.onDragStart(card.id);
      },
      onDragEnd: dnd.onDragEnd
    },
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "task-card__surface" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-top" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-id" }, card.id), card.priority ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-crit" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-crit-dot", "aria-hidden": "true" }), card.priority) : null, card.complexity ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-c" }, card.complexity) : null), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-title" }, card.title), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-meta" }, /* @__PURE__ */ import_react4.default.createElement(
      "i",
      {
        className: "i status-i tc-status",
        "data-status": card.status ?? "waiting",
        role: "img",
        "aria-label": "Статус: " + (card.status ?? "waiting"),
        title: card.statusReason || void 0
      }
    ), card.agent ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-agent" }, card.agent) : null, card.tags?.length ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-tags" }, card.tags.join(" · ")) : null, time ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-time" + (time.overrun ? " is-overrun" : ""), title: time.title }, time.text) : null))
  );
}
function EpicProgress({ progress }) {
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "epic-progress" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "epic-progress-text" }, "готово ", progress.done, " из ", progress.total), /* @__PURE__ */ import_react4.default.createElement("span", { className: "epic-progress-percent" }, progress.percent, "%"), /* @__PURE__ */ import_react4.default.createElement(
    "span",
    {
      className: "epic-progress-bar",
      role: "progressbar",
      "aria-label": "Прогресс эпика",
      "aria-valuemin": 0,
      "aria-valuemax": progress.total,
      "aria-valuenow": progress.done
    },
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "epic-progress-fill", style: { width: progress.percent + "%" } })
  ));
}
function EpicChildRow({ child, order, lock, onOpen, dnd, epicId }) {
  const current = child.status === "running";
  const dragging = dnd?.dragId === child.id;
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "d1-epic-child" + (lock.locked ? " is-locked" : "") + (current ? " is-current" : "") + (dragging ? " is-dragging" : "") }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "d1-order" + (lock.locked ? " is-locked" : ""), "aria-hidden": "true" }, lock.locked ? /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-lock" }) : order), /* @__PURE__ */ import_react4.default.createElement(
    "div",
    {
      className: "d1-epic-child-card",
      "data-epic": epicTone(epicId ?? child.parent ?? ""),
      "data-epic-role": "child",
      role: "button",
      tabIndex: 0,
      draggable: true,
      "aria-label": "Открыть карточку " + child.id + ": " + child.title,
      onClick: onOpen,
      onDragStart: (event) => {
        event.dataTransfer?.setData("text/plain", child.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
        dnd?.onDragStart?.(child.id);
      },
      onDragEnd: dnd?.onDragEnd,
      onKeyDown: (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }
    },
    /* @__PURE__ */ import_react4.default.createElement("div", { className: "d1-child-top" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-id" }, child.id), /* @__PURE__ */ import_react4.default.createElement(
      "i",
      {
        className: "i status-i",
        "data-status": child.status ?? "waiting",
        role: "img",
        "aria-label": "Статус: " + (child.status ?? "waiting"),
        title: child.statusReason || void 0
      }
    ), /* @__PURE__ */ import_react4.default.createElement("span", { className: "d1-child-col" }, child.column ?? child.columnId ?? "")),
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "d1-child-title" }, child.title),
    current ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "d1-current" }, "в работе") : null,
    lock.locked ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "d1-lock", title: lock.reason }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-lock" })) : null
  ));
}
function EpicStack({ epic, stack, flags, onOpenCard, dnd }) {
  const [open, setOpen] = (0, import_react5.useState)(() => Boolean(readUiPrefs().openEpics[epic.id]));
  const toggle = (0, import_react5.useCallback)(() => {
    setOpen((value) => !value);
    updateUiPrefs((prefs) => ({ ...prefs, openEpics: toggledFlag(prefs.openEpics, epic.id) }));
  }, [epic.id]);
  const progress = progressOf(stack, flags.done);
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "orch-epic board-epic d1-epic" + (open ? " is-open is-opening" : "") }, /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "task-card d1-stack-card",
      type: "button",
      "aria-expanded": open,
      "aria-label": epic.id + ": " + epic.title,
      "data-type": epic.type ?? "feat",
      "data-priority": epic.priority ?? "P2",
      "data-status": epic.status ?? "waiting",
      "data-epic": epicTone(epic.id),
      onClick: toggle
    },
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-layers", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-layer l2" }), /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-layer l1" })),
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "task-card__surface" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-top" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-id" }, epic.id), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-crit" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-crit-dot", "aria-hidden": "true" }), epic.priority ?? "P2"), epic.complexity ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-c" }, epic.complexity) : null), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-title" }, epic.title), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-meta" }, /* @__PURE__ */ import_react4.default.createElement(
      "i",
      {
        className: "i status-i tc-status",
        "data-status": epic.status ?? "waiting",
        role: "img",
        "aria-label": "Статус: " + (epic.status ?? "waiting"),
        title: epic.statusReason || void 0
      }
    ), epic.agent ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-agent" }, epic.agent) : null, /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-done" }, "готово ", progress.done, "/", progress.total), /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-down tc-chevron", "aria-hidden": "true" }))),
    /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-stack", "aria-hidden": "true" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-stack-layer a" }), /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-stack-layer b" }), /* @__PURE__ */ import_react4.default.createElement("i", { className: "tc-stack-layer c" }), /* @__PURE__ */ import_react4.default.createElement("span", { className: "tc-stack-n" }, stack.length))
  ), open ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "d1-epic-children" }, /* @__PURE__ */ import_react4.default.createElement("div", { className: "d1-epic-children-inner" }, /* @__PURE__ */ import_react4.default.createElement(EpicProgress, { progress }), stack.map((child, index) => /* @__PURE__ */ import_react4.default.createElement(
    EpicChildRow,
    {
      key: child.id,
      child,
      order: index + 1,
      lock: lockOf(stack, index, flags.free),
      onOpen: () => onOpenCard?.(child.id),
      dnd,
      epicId: epic.id
    }
  )), /* @__PURE__ */ import_react4.default.createElement("div", { className: "epic-foot" }, /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm epic-add", type: "button", onClick: () => onOpenCard?.(epic.id) }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-right", "aria-hidden": "true" }), "Открыть карточку эпика")))) : null);
}
function BoardColumn({ model, column, cards, epics }) {
  const { collapsed, toggleColumn, dnd } = model;
  if (collapsed[column.id]) {
    return /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "col-collapsed",
        type: "button",
        "data-col": column.id,
        title: "Развернуть колонку " + column.title,
        "aria-label": "Развернуть " + column.title + ", карточек " + cards.length,
        onClick: () => toggleColumn(column.id)
      },
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "col-collapsed-n" }, cards.length),
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "col-collapsed-label" }, column.title),
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-right col-collapsed-chevron", "aria-hidden": "true" })
    );
  }
  const isDrop = dnd.dropColumn === column.id;
  const epicHere = new Set(cards.filter((card) => epics.children.get(card.id)?.length).map((card) => card.id));
  const visibleCards = cards.filter((card) => !(card.parent && epicHere.has(card.parent)));
  const isPreRelease = column.title.trim().toLowerCase() === PRE_RELEASE_TITLE;
  const time = columnTimeView(column);
  const levers = model.levers;
  const release = levers.currentRelease;
  const releaseTitle = (supported) => !supported ? NOT_CONNECTED_TITLE : release ? void 0 : "Выберите релиз в тулбаре";
  return /* @__PURE__ */ import_react4.default.createElement(
    "section",
    {
      className: "column " + (column.id === "triage" ? "col-triage" : "col-standard"),
      "data-col": column.id,
      "aria-label": column.title
    },
    /* @__PURE__ */ import_react4.default.createElement("div", { className: "col-head" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "col-name" }, column.title), /* @__PURE__ */ import_react4.default.createElement("span", { className: "count-chip" }, cards.length), time ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "col-time" + (time.overrun ? " is-overrun" : ""), title: time.title }, time.text) : null, column.wipLimit != null ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "col-wip" + (cards.length > column.wipLimit ? " is-over" : "") }, cards.length, " / ", column.wipLimit) : null, /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "col-add",
        type: "button",
        disabled: true,
        title: NOT_CONNECTED_TITLE,
        "aria-label": "Добавить карточку в " + column.title
      },
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" })
    ), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "col-fold",
        type: "button",
        title: "Свернуть колонку " + column.title,
        "aria-label": "Свернуть колонку " + column.title,
        onClick: () => toggleColumn(column.id)
      },
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-left", "aria-hidden": "true" })
    )),
    isPreRelease ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "pre-actions", role: "group", "aria-label": "Действия релиза в Pre-release" }, /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "btn btn-secondary btn-sm",
        type: "button",
        disabled: levers.busy || !release || !levers.supported.checks,
        title: releaseTitle(levers.supported.checks),
        onClick: () => {
          if (release) levers.runRelease("releaseChecks", { release: release.id });
        }
      },
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }),
      "Проверить"
    ), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "btn btn-secondary btn-sm",
        type: "button",
        disabled: levers.busy || !release || !levers.supported.push,
        title: releaseTitle(levers.supported.push),
        onClick: () => levers.request("push")
      },
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-arrow-up", "aria-hidden": "true" }),
      "Залить"
    ), /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "btn btn-secondary btn-sm",
        type: "button",
        disabled: levers.busy || !release || !levers.supported.block,
        title: releaseTitle(levers.supported.block),
        onClick: () => levers.request("block")
      },
      /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }),
      "Заблокировать мержи"
    )) : null,
    /* @__PURE__ */ import_react4.default.createElement(
      "div",
      {
        className: "col-body" + (isDrop ? " is-drop" : ""),
        onDragOver: (event) => {
          event.preventDefault();
          dnd.onDragOver(column.id);
        },
        onDragLeave: (event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) dnd.onDragLeave(column.id);
        },
        onDrop: (event) => {
          event.preventDefault();
          dnd.onDrop(column.id);
        }
      },
      visibleCards.map((card) => {
        const stack = epics.children.get(card.id);
        return stack?.length ? /* @__PURE__ */ import_react4.default.createElement(EpicStack, { key: card.id, epic: card, stack, flags: epics.flags, onOpenCard: dnd.onOpen, dnd }) : /* @__PURE__ */ import_react4.default.createElement(BoardCard, { key: card.id, card, dnd, column });
      }),
      visibleCards.length === 0 ? /* @__PURE__ */ import_react4.default.createElement("p", { className: "col-empty" }, "Карточек нет") : null
    )
  );
}
function BoardToolbar({ model }) {
  const { data, filters, levers } = model;
  const options = (0, import_react5.useMemo)(() => filterOptions(data), [data]);
  const filtersRef = (0, import_react5.useRef)(null);
  const activeCount = FILTER_KEYS.filter((key) => filters[key]).length;
  const settings = levers.settings;
  const ready = levers.ready && levers.supported.change;
  const disabled = !ready || levers.busy;
  const disabledTitle = ready ? void 0 : NOT_CONNECTED_TITLE;
  const mode = settingValue(settings, "board.mode", "kanban") === "release" ? "release" : "kanban";
  const stopped = settingValue(settings, "board.stop", false) === true;
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "toolbar" }, /* @__PURE__ */ import_react4.default.createElement("div", { className: "toolbar-left" }, /* @__PURE__ */ import_react4.default.createElement("label", { className: "lever release-lever" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "lever-label" }, "Релиз"), /* @__PURE__ */ import_react4.default.createElement("span", { className: "select-wrap" }, /* @__PURE__ */ import_react4.default.createElement(
    "select",
    {
      className: "select",
      "aria-label": "Активный релиз",
      value: levers.selectedReleaseId,
      disabled: !levers.supported.releases || levers.busy,
      title: levers.supported.releases ? void 0 : NOT_CONNECTED_TITLE,
      onChange: (event) => levers.selectRelease(event.target.value)
    },
    /* @__PURE__ */ import_react4.default.createElement("option", { value: "" }, "Канбан"),
    levers.releases.map((release) => /* @__PURE__ */ import_react4.default.createElement("option", { key: release.id, value: release.id }, release.id, " · ", release.name, release.blocked ? " (мержи заблокированы)" : ""))
  ), /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))), /* @__PURE__ */ import_react4.default.createElement("div", { className: "lever" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "lever-label" }, "Режим"), /* @__PURE__ */ import_react4.default.createElement("div", { className: "seg", role: "group", "aria-label": "Режим работы" }, /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      type: "button",
      className: mode === "kanban" ? "is-active" : void 0,
      "aria-pressed": mode === "kanban",
      disabled,
      title: disabledTitle,
      onClick: () => levers.change("board.mode", "kanban")
    },
    "Канбан"
  ), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      type: "button",
      className: mode === "release" ? "is-active" : void 0,
      "aria-pressed": mode === "release",
      disabled,
      title: disabledTitle,
      onClick: () => levers.change("board.mode", "release")
    },
    "Релиз"
  ))), SWITCH_LEVERS.map((lever) => {
    const on = settingValue(settings, lever.key, false) === true;
    return /* @__PURE__ */ import_react4.default.createElement("label", { className: "switch", key: lever.key, title: disabledTitle }, /* @__PURE__ */ import_react4.default.createElement(
      "input",
      {
        type: "checkbox",
        checked: on,
        disabled,
        "aria-label": lever.aria,
        onChange: () => levers.change(lever.key, !on)
      }
    ), /* @__PURE__ */ import_react4.default.createElement("span", { className: "switch-track" }), /* @__PURE__ */ import_react4.default.createElement("span", null, lever.title));
  }), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm stop-btn",
      type: "button",
      "aria-pressed": stopped,
      disabled,
      title: disabledTitle,
      onClick: () => levers.change("board.stop", !stopped)
    },
    /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-stop", "aria-hidden": "true" }),
    "Стоп"
  )), /* @__PURE__ */ import_react4.default.createElement("div", { className: "toolbar-right" }, AUTO_LEVERS.map((lever) => {
    const on = settingValue(settings, lever.key, false) === true;
    return /* @__PURE__ */ import_react4.default.createElement(
      "button",
      {
        className: "tool-chip" + (on ? " is-on" : ""),
        key: lever.key,
        type: "button",
        "aria-pressed": on,
        disabled,
        title: disabledTitle,
        onClick: () => levers.change(lever.key, !on)
      },
      /* @__PURE__ */ import_react4.default.createElement("span", { className: "dot", "aria-hidden": "true" }),
      lever.label
    );
  }), /* @__PURE__ */ import_react4.default.createElement("div", { className: "search toolbar-search" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement(
    "input",
    {
      className: "input",
      type: "search",
      placeholder: "Поиск по id, тексту, агенту…",
      "aria-label": "Поиск по карточкам",
      value: model.search,
      onChange: (event) => model.onSearch?.(event.target.value)
    }
  ), model.search ? /* @__PURE__ */ import_react4.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => model.onSearch?.("") }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null), /* @__PURE__ */ import_react4.default.createElement("details", { className: "filter-pop", ref: filtersRef }, /* @__PURE__ */ import_react4.default.createElement("summary", { className: "btn btn-secondary filter-btn" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-filter", "aria-hidden": "true" }), "Фильтры", activeCount ? /* @__PURE__ */ import_react4.default.createElement("span", { className: "filter-count" }, activeCount) : null), /* @__PURE__ */ import_react4.default.createElement("div", { className: "filter-panel", role: "group", "aria-label": "Фильтры доски" }, /* @__PURE__ */ import_react4.default.createElement("div", { className: "filter-panel-head" }, /* @__PURE__ */ import_react4.default.createElement("h2", { className: "filter-panel-title" }, "Фильтры"), /* @__PURE__ */ import_react4.default.createElement("span", { className: "filter-panel-note" }, "Активно: ", activeCount)), /* @__PURE__ */ import_react4.default.createElement("p", { className: "filter-panel-hint" }, "Показываются карточки, подходящие под все условия."), /* @__PURE__ */ import_react4.default.createElement("div", { className: "filter-grid" }, FILTER_KEYS.map((key) => /* @__PURE__ */ import_react4.default.createElement("div", { className: "field", key }, /* @__PURE__ */ import_react4.default.createElement("label", { className: "field-label", htmlFor: "board-filter-" + key }, FILTER_LABELS[key]), /* @__PURE__ */ import_react4.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react4.default.createElement(
    "select",
    {
      className: "select",
      id: "board-filter-" + key,
      value: filters[key],
      onChange: (event) => model.setFilter(key, event.target.value)
    },
    /* @__PURE__ */ import_react4.default.createElement("option", { value: "" }, "Все"),
    options[key].map((option) => /* @__PURE__ */ import_react4.default.createElement("option", { key: option.value, value: option.value }, option.label))
  ), /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))))), /* @__PURE__ */ import_react4.default.createElement("div", { className: "filter-panel-actions" }, /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.resetFilters }, "Сбросить всё"), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "btn btn-primary btn-sm",
      type: "button",
      onClick: () => {
        if (filtersRef.current) filtersRef.current.open = false;
      }
    },
    "Применить"
  ))))));
}
function FilterBar({ model }) {
  const options = (0, import_react5.useMemo)(() => filterOptions(model.data), [model.data]);
  const items = activeFilterItems(model.filters, model.search, options);
  if (!items.length) return null;
  const clear = (key) => key === "search" ? model.onSearch?.("") : model.setFilter(key, "");
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "filters-bar", "aria-label": "Активные фильтры" }, items.map((item) => /* @__PURE__ */ import_react4.default.createElement("span", { className: "filter-chip", key: item.key }, item.label, /* @__PURE__ */ import_react4.default.createElement("button", { type: "button", "aria-label": "Убрать фильтр «" + item.label + "»", onClick: () => clear(item.key) }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })))), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "filter-reset",
      type: "button",
      onClick: () => {
        model.resetFilters();
        model.onSearch?.("");
      }
    },
    "Сброс"
  ));
}
function BoardSnapshot({ data }) {
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "offline-wrap" }, /* @__PURE__ */ import_react4.default.createElement("div", { className: "offline-snapshot", "aria-hidden": "true" }, data.columns.map((column) => /* @__PURE__ */ import_react4.default.createElement("div", { className: "offline-col", key: column.id }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "offline-col-title" }, column.title), Array.from({ length: Math.min(column.cards, 6) }, (_, index) => /* @__PURE__ */ import_react4.default.createElement("span", { className: "offline-card", key: index }))))), /* @__PURE__ */ import_react4.default.createElement("p", { className: "offline-note" }, "Доска остаётся по последнему снимку; изменения недоступны до восстановления связи."));
}
function BoardContent({ model }) {
  const { data } = model;
  const scrollRef = (0, import_react5.useRef)(null);
  const [scroll, setScroll] = (0, import_react5.useState)({ left: 0, max: 0 });
  (0, import_react5.useEffect)(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setScroll({ left: element.scrollLeft, max: element.scrollWidth - element.clientWidth });
    update();
    globalThis.addEventListener?.("resize", update);
    return () => globalThis.removeEventListener?.("resize", update);
  }, [data.columns.length, model.collapsed]);
  const filtered = data.cards.filter((card) => cardMatches(card, model.filters, model.search));
  const byColumn = new Map(data.columns.map((column) => [column.id, []]));
  for (const card of filtered) byColumn.get(card.columnId)?.push(card);
  const inProgress = countInProgress(data);
  const epics = (0, import_react5.useMemo)(
    () => ({
      children: new Map(groupEpics(data.cards, data.columns).map((group) => [group.epic.id, group.children])),
      flags: columnFlags(data.columns)
    }),
    [data]
  );
  return /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-content" }, /* @__PURE__ */ import_react4.default.createElement(BoardToolbar, { model }), /* @__PURE__ */ import_react4.default.createElement("div", { className: "scope-line", "aria-label": "Сводка доски" }, /* @__PURE__ */ import_react4.default.createElement("span", { className: "scope-dot", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, modeTitle(model.levers.settings)), /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, releaseLine(model.levers.currentRelease)), model.levers.currentRelease?.blocked ? /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, "мержи заблокированы")) : null, filtered.length !== data.cards.length ? /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, "показано ", filtered.length)) : null), model.actionError ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-alert", role: "alert" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, model.actionError), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.dismissError }, "Скрыть")) : null, model.pending ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-confirm", role: "alertdialog", "aria-label": "Подтверждение переноса" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, "Перенести ", model.pending.cardId, " в «", model.pending.columnTitle, "»?"), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: model.busy, onClick: model.confirmPending }, "Подтвердить"), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.cancelPending }, "Отмена")) : null, model.levers.error ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-alert", role: "alert" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, model.levers.error), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.levers.dismiss }, "Скрыть")) : null, model.levers.notice ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-note", role: "status" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, model.levers.notice), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.levers.dismiss }, "Скрыть")) : null, model.levers.confirm ? /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-release", role: "alertdialog", "aria-label": "Подтверждение действия релиза" }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react4.default.createElement("span", null, model.levers.confirm.kind === "push" ? "Залить релиз " + model.levers.confirm.release.id + "? Ветка уйдёт в origin, затем создастся ПР." : "Заблокировать мержи в релиз " + model.levers.confirm.release.id + "?"), model.levers.confirm.kind === "block" ? /* @__PURE__ */ import_react4.default.createElement(
    "input",
    {
      className: "input",
      type: "text",
      "aria-label": "Причина блокировки",
      placeholder: "Причина (необязательно)",
      value: model.levers.confirm.reason,
      onChange: (event) => model.levers.setConfirmReason(event.target.value)
    }
  ) : null, /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: model.levers.busy, onClick: model.levers.confirmAction }, model.levers.busy ? "Выполняю…" : "Подтвердить"), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.levers.cancelConfirm }, "Отмена")) : null, /* @__PURE__ */ import_react4.default.createElement(FilterBar, { model }), /* @__PURE__ */ import_react4.default.createElement("div", { className: "board-viewport" }, /* @__PURE__ */ import_react4.default.createElement(
    "div",
    {
      className: "board-scroll",
      ref: scrollRef,
      "aria-label": "Колонки доски, прокрутка по горизонтали",
      onScroll: (event) => setScroll({
        left: event.currentTarget.scrollLeft,
        max: event.currentTarget.scrollWidth - event.currentTarget.clientWidth
      })
    },
    /* @__PURE__ */ import_react4.default.createElement("div", { className: "columns" }, data.columns.map((column) => /* @__PURE__ */ import_react4.default.createElement(BoardColumn, { key: column.id, model, column, cards: byColumn.get(column.id) ?? [], epics })))
  ), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "board-arrow board-arrow--prev",
      type: "button",
      "aria-label": "Прокрутить доску влево",
      title: "Влево",
      hidden: scroll.max <= 2,
      disabled: scroll.left <= 1,
      onClick: () => scrollRef.current?.scrollBy({ left: -ARROW_STEP, behavior: "smooth" })
    },
    /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-left", "aria-hidden": "true" })
  ), /* @__PURE__ */ import_react4.default.createElement(
    "button",
    {
      className: "board-arrow board-arrow--next",
      type: "button",
      "aria-label": "Прокрутить доску вправо",
      title: "Вправо",
      hidden: scroll.max <= 2,
      disabled: scroll.left >= scroll.max - 1,
      onClick: () => scrollRef.current?.scrollBy({ left: ARROW_STEP, behavior: "smooth" })
    },
    /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-chev-right", "aria-hidden": "true" })
  )), /* @__PURE__ */ import_react4.default.createElement("footer", { className: "panel-footer" }, /* @__PURE__ */ import_react4.default.createElement("div", { className: "footer-meta" }, /* @__PURE__ */ import_react4.default.createElement("span", null, "карточек ", data.cards.length), /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, "в работе ", inProgress), /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, "колонок ", data.columns.length), model.busy ? /* @__PURE__ */ import_react4.default.createElement(import_react4.default.Fragment, null, /* @__PURE__ */ import_react4.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react4.default.createElement("span", null, "перенос…")) : null), /* @__PURE__ */ import_react4.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.refresh, disabled: model.busy }, /* @__PURE__ */ import_react4.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Обновить")));
}
function BoardView({ transport, search = "", onSearch }) {
  const api = (0, import_react5.useMemo)(() => transport ?? createTransport(), [transport]);
  const [state, reload] = useBoard(api);
  const levers = useLevers(api);
  const [ownSearch, setOwnSearch] = (0, import_react5.useState)(() => readUiPrefs().boardSearch);
  const activeSearch = onSearch ? search : ownSearch;
  const changeSearch = (0, import_react5.useCallback)((value) => {
    if (onSearch) onSearch(value);
    else setOwnSearch(value);
    updateUiPrefs((prefs) => ({ ...prefs, boardSearch: value }));
  }, [onSearch]);
  const [filters, setFilters] = (0, import_react5.useState)(() => readUiPrefs().boardFilters);
  const [collapsed, setCollapsed] = (0, import_react5.useState)(() => readUiPrefs().collapsedColumns);
  const [dragId, setDragId] = (0, import_react5.useState)(null);
  const [dropColumn, setDropColumn] = (0, import_react5.useState)(null);
  const [pending, setPending] = (0, import_react5.useState)(null);
  const [actionError2, setActionError] = (0, import_react5.useState)(null);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  const [openCardId, setOpenCardId] = (0, import_react5.useState)(null);
  const data = state.data ?? state.lastData;
  const setFilter = (0, import_react5.useCallback)((key, value) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    updateUiPrefs((prefs) => ({ ...prefs, boardFilters: next }));
  }, [filters]);
  const resetFilters = (0, import_react5.useCallback)(() => {
    setFilters(EMPTY_FILTERS);
    updateUiPrefs((prefs) => ({ ...prefs, boardFilters: EMPTY_FILTERS }));
  }, []);
  const toggleColumn = (0, import_react5.useCallback)((id) => {
    setCollapsed((prev) => toggledFlag(prev, id));
    updateUiPrefs((prefs) => ({ ...prefs, collapsedColumns: toggledFlag(prefs.collapsedColumns, id) }));
  }, []);
  const moveCard = (0, import_react5.useCallback)(async (cardId, columnId, confirm = false) => {
    setBusy(true);
    setActionError(null);
    setPending(null);
    try {
      await api.move({ id: cardId, columnId, reason: "panel", ...confirm ? { confirm: true } : {} });
      reload();
    } catch (cause) {
      setActionError(cause?.message ?? String(cause));
    } finally {
      setBusy(false);
    }
  }, [api, reload]);
  const requestMove = (0, import_react5.useCallback)((cardId, columnId) => {
    if (!data) return;
    const card = data.cards.find((item) => item.id === cardId);
    const column = data.columns.find((item) => item.id === columnId);
    if (!card || !column || card.columnId === columnId) return;
    if (column.title.trim().toLowerCase() === DONE_TITLE) {
      setPending({ cardId, columnId, columnTitle: column.title });
      return;
    }
    moveCard(cardId, columnId);
  }, [data, moveCard]);
  const dnd = (0, import_react5.useMemo)(() => ({
    dragId,
    dropColumn,
    onDragStart: setDragId,
    onDragEnd: () => {
      setDragId(null);
      setDropColumn(null);
    },
    onDragOver: setDropColumn,
    onDragLeave: (columnId) => setDropColumn((prev) => prev === columnId ? null : prev),
    onDrop: (columnId) => {
      const cardId = dragId;
      setDragId(null);
      setDropColumn(null);
      if (cardId) requestMove(cardId, columnId);
    },
    onOpen: setOpenCardId
  }), [dragId, dropColumn, requestMove]);
  return /* @__PURE__ */ import_react4.default.createElement("section", { className: "surface-panel orch-board", "aria-label": "Доска оркестратора" }, /* @__PURE__ */ import_react4.default.createElement("style", null, BOARD_CSS), /* @__PURE__ */ import_react4.default.createElement("style", null, epic_css_default), state.status === "ready" ? /* @__PURE__ */ import_react4.default.createElement(
    BoardContent,
    {
      model: {
        data: state.data,
        search: activeSearch,
        onSearch: changeSearch,
        filters,
        setFilter,
        resetFilters,
        collapsed,
        toggleColumn,
        dnd,
        busy,
        actionError: actionError2,
        dismissError: () => setActionError(null),
        pending,
        cancelPending: () => setPending(null),
        confirmPending: () => pending && moveCard(pending.cardId, pending.columnId, true),
        refresh: reload,
        levers
      }
    }
  ) : /* @__PURE__ */ import_react4.default.createElement("div", { className: "orch-states board-state" }, /* @__PURE__ */ import_react4.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react4.default.createElement(
    StateView,
    {
      state,
      skeleton: "board",
      onRetry: reload,
      empty: {
        title: "Доска пуста",
        text: "В store нет ни одной колонки: создайте колонки и карточки, и доска появится здесь."
      }
    },
    (lastData) => /* @__PURE__ */ import_react4.default.createElement(BoardSnapshot, { data: lastData })
  )), openCardId ? /* @__PURE__ */ import_react4.default.createElement(CardDrawer, { cardId: openCardId, transport: api, onClose: () => setOpenCardId(null), onOpenCard: setOpenCardId }) : null);
}

// client-src/screens/placeholder.jsx
var import_react6 = __toESM(require("react"), 1);
function StateView2({ kind = "empty", title, text }) {
  return /* @__PURE__ */ import_react6.default.createElement("section", { "data-state": kind, role: "status" }, /* @__PURE__ */ import_react6.default.createElement("h2", { className: "state-title" }, title), text ? /* @__PURE__ */ import_react6.default.createElement("p", { className: "state-text" }, text) : null);
}

// client-src/screens/metrics.jsx
var import_react9 = __toESM(require("react"), 1);
var import_react10 = require("react");

// client-src/styles/metrics-css.js
var metrics_css_default = `
@scope (.orch-metrics) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  a { color: inherit; text-decoration: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select, textarea { font: inherit; color: inherit; }
  img, svg { display: block; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i-refresh { --icon: var(--ic-refresh); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }

  /* ---------- кнопки и сегменты: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-value .unit { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }

  .charts-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: stretch; }
  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }

  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .bottom-row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .table-card { gap: 10px; }
  .table-scroll { max-height: 258px; overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .iter-table { font-size: var(--fs-small); line-height: var(--lh-small); }
  .iter-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .iter-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); color: var(--text); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .iter-table tbody tr:last-child td { border-bottom: 0; }
  .iter-table .ta-r, .iter-table th.ta-r { text-align: right; }
  .iter-table .model { color: var(--text-muted); }
  .bottom-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }

  .exp-section { display: flex; flex-direction: column; gap: 10px; }
  .exp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .exp-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-count { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }

  /* ---------- живой отчёт: LIVE_METRICS_CSS макета ---------- */
  .live-metrics { display: flex; flex-direction: column; gap: 10px; }
  .live-kpi { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  @media (max-width: 900px) { .live-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .live-metrics .metric-head { flex-wrap: wrap; }
  .live-metrics .metric-head .btn { margin-left: auto; }
  .live-table-scroll { max-height: 320px; }
  .live-table tr.is-empty td { color: var(--text-muted); }
  .live-note { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .live-tables { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 900px) { .live-tables { grid-template-columns: minmax(0, 1fr); } }

  /* Состояния S10 внутри блока: снимаем собственную рамку и отступы страницы. */
  .orch-states.metrics-state { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .metrics-state .state-body { padding: 12px 0; }

  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .bottom-row { grid-template-columns: minmax(0, 1fr); }
    .bottom-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  }
}
`;

// client-src/screens/experiments.jsx
var import_react7 = __toESM(require("react"), 1);
var import_react8 = require("react");

// client-src/styles/experiments-css.js
var experiments_css_default = `
@scope (.orch-experiments) {
  :scope {
    --ic-chev-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");

    min-height: 0;
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  a { color: inherit; text-decoration: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  input, select, textarea { font: inherit; color: inherit; }
  img, svg { display: block; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-chev-down { --icon: var(--ic-chev-down); }
  .i-x { --icon: var(--ic-x); }
  .i-clock { --icon: var(--ic-clock); }
  .i-check { --icon: var(--ic-check); }
  .i-alert { --icon: var(--ic-alert); }
  .i-play { --icon: var(--ic-play); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost { background: transparent; border-color: transparent; color: var(--text-muted); }
  .btn-ghost:hover { background: var(--surface-2); border-color: transparent; color: var(--text); }
  .btn-danger { background: var(--danger-fill); border-color: var(--danger-fill); color: var(--danger-contrast); }
  .btn-danger:hover { background: var(--danger-fill-hover); border-color: var(--danger-fill-hover); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled], .is-disabled { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- поля и селекты: app.css ---------- */
  .field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .field-label { font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; color: var(--text-dim); }
  .input, .select, .textarea { width: 100%; min-width: 0; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-card); color: var(--text); transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out); }
  .input, .select { height: 32px; padding: 0 10px; font-size: var(--fs-body); line-height: var(--lh-body); }
  .input::placeholder { color: var(--text-muted); opacity: 1; }
  .input:hover, .select:hover { border-color: var(--border-strong); }
  .input:focus, .select:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .select-wrap { position: relative; min-width: 0; }
  .select-wrap .i { position: absolute; top: 50%; right: 9px; --sz: 14px; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
  .select { appearance: none; -webkit-appearance: none; padding-right: 28px; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }

  /* ---------- карточка метрик: 04-metrics.css ---------- */
  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }

  /* ---------- подсказка пустого списка: 05-journal.css ---------- */
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- ошибка калибровки: 04-metrics.css ---------- */
  .calib-error { display: none; align-items: flex-start; gap: 10px; margin-top: 4px; }
  .calib-error > .i { --sz: 16px; flex: none; margin-top: 1px; color: var(--danger); }
  .calib-error-copy { min-width: 0; }
  .calib-error strong { display: block; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .calib-error p { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .calib-error .btn { flex: none; margin-left: auto; }

  /* ---------- блок экспериментов: 04-metrics.css ---------- */
  .exp-section { display: flex; flex-direction: column; gap: 10px; }
  .exp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .exp-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-count { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: stretch; }
  .exp-card { gap: 8px; }
  .exp-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
  .exp-arms { display: flex; align-items: center; gap: 8px; }
  .exp-arm { display: inline-flex; align-items: baseline; gap: 4px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }
  .exp-arm strong { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .exp-effect { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; margin-top: 2px; }
  .exp-effect-value { color: var(--success-ink); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-ci { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .exp-meta { margin-top: auto; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-budget { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-budget strong { color: var(--danger-ink); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-bar { height: 6px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
  .exp-bar i { display: block; height: 100%; border-radius: inherit; background: var(--danger); }
  .exp-decisions { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .exp-decision { display: inline-flex; align-items: center; gap: 5px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-decision .i { --sz: 13px; color: var(--success); }
  .exp-decision.is-reverted .i { color: var(--danger); }

  @media (max-width: 1200px) {
    .exp-grid { grid-template-columns: minmax(0, 1fr); }
  }

  /* ---------- новые элементы среза: EXPERIMENTS_CSS макета ---------- */
  .exp-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .exp-start { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: end; gap: 12px; margin-top: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .exp-card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
  .exp-stop { display: flex; align-items: end; gap: 8px; margin-top: 8px; }
  .exp-stop .field { flex: 1; }
  .exp-progress { display: grid; gap: 4px; margin-top: 8px; }
  .exp-progress-row { display: flex; justify-content: space-between; gap: 8px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .exp-progress .exp-bar { margin: 0; }
  .exp-history { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 0; }
  .exp-history li { display: grid; grid-template-columns: 64px 72px minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--border); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-history li:first-child { border-top: 0; }
  .exp-history time, .exp-history .exp-history-kind { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
  .exp-history .exp-history-kind { text-transform: uppercase; }
  .exp-history .exp-history-actor { color: var(--text-muted); font-size: var(--fs-micro); }
  .exp-settings { display: block; }
  .exp-settings-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .exp-settings-actions .modal-hint { margin-right: auto; }
  .exp-field-error { margin-top: 2px; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-save-error { margin-top: 8px; }
  .exp-history-card { gap: 10px; }
  .exp-history-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
  .exp-history-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .exp-history-kpi { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-history-kpi strong { color: var(--success-ink); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
  .exp-history-kpi .exp-meta { margin: 0; }
  .exp-history-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 2px 0 8px; }
  .exp-history-toolbar .field-label { margin: 0; }
  .exp-history-toolbar .select-wrap { min-width: 180px; }
  .exp-history-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .exp-history-table-wrap { overflow-x: auto; }
  .exp-history-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-history-table th { padding: 0 8px 6px 0; border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; text-align: left; white-space: nowrap; }
  .exp-history-table td { padding: 7px 8px 7px 0; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .exp-history-table tbody tr:last-child td { border-bottom: 0; }
  .exp-history-table .exp-rule { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
  .exp-history-table .exp-num { text-align: right; font-variant-numeric: tabular-nums; }
  .exp-history-table .exp-date { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .exp-history-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .exp-history-chip.is-adopt { background: var(--success-soft); color: var(--success-ink); }
  .exp-history-chip.is-revert { background: var(--danger-soft); color: var(--danger-ink); }
  .exp-history-chip.is-extend { background: var(--accent-soft); color: var(--accent-ink); }
  @media (max-width: 900px) { .exp-start { grid-template-columns: 1fr; } }

  /* ---------- настройки: 06-settings.css ---------- */
  .set-head { margin-bottom: 16px; }
  .set-head h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .set-head p { margin-top: 4px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .unit-input { position: relative; }
  .unit-input .input { padding-right: 32px; font-variant-numeric: tabular-nums; }
  .unit-input > span { position: absolute; top: 50%; right: 9px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); pointer-events: none; transform: translateY(-50%); }
  .modal-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .exp-weights, .exp-fields { display: grid; gap: 12px; }
  .exp-weights { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .exp-fields { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 14px; }
  .exp-block-title { margin-top: 16px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }

  /* ---------- состояния S10 внутри блоков без рамки страницы ---------- */
  .orch-states.exp-states { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }
}
`;

// client-src/screens/experiments.jsx
var EXPERIMENT_LEVERS = Object.freeze([
  { no: 1, key: "stages.required", variants: "обязательно / нет", metric: "доля итераций с первого раза", rule: "≥10 п.п.", direction: "up" },
  { no: 2, key: "agents.maxSessionMinutes", variants: "60 / 45", metric: "total_min, падения", rule: "медиана −10% при 95% CI", direction: "down" },
  { no: 3, key: "review.wipLimit", variants: "3 / 1", metric: "queue Review, MTTR", rule: "−20% queue", direction: "down" },
  { no: 4, key: "slice.maxFiles", variants: "5 / 3", metric: "implement_min, rounds", rule: "меньше rounds", direction: "down" },
  { no: 5, key: "retry.backoff", variants: "10/30/60 / 30/60/120", metric: "восстановление провайдера", rule: "меньше провалов", direction: "down" },
  { no: 6, key: "brief.injectLimit", variants: "номера H / с текстом", metric: "повторные нарушения", rule: "−50% повторов", direction: "down" },
  { no: 7, key: "integrate.preCheck", variants: "авто-список файлов / ручной", metric: "integrate_refusal", rule: "0 отказов по файлам", direction: "down" },
  { no: 8, key: "worktree.syncBeforeCommit", variants: "да / нет", metric: "ложные красные guard", rule: "−80%", direction: "down" },
  { no: 9, key: "release.pushBy", variants: "owner / auto", metric: "готовность→пуш", rule: "−50% времени", direction: "down" },
  { no: 10, key: "pool.maxWorkers", variants: "1 / 3 на модель", metric: "throughput, токены/карточка", rule: "больше без роста токенов", direction: "up" },
  { no: 11, key: "agent.reuse", variants: "переиспользовать / новый", metric: "total_min, качество", rule: "дешевле без падения", direction: "down" },
  { no: 12, key: "done.limit", variants: "15 / 10", metric: "откаты, потери", rule: "0 откатов", direction: "down" }
]);
function leverOf(key) {
  return EXPERIMENT_LEVERS.find((lever) => lever.key === key);
}
var EXPERIMENT_STATUSES = Object.freeze(["running", "adopted", "reverted", "extended", "set_aside"]);
var EXPERIMENT_DECISIONS = Object.freeze(["adopt", "revert", "extend", "set_aside"]);
var STATUS_LABELS3 = Object.freeze({
  running: "идёт",
  adopted: "принят",
  reverted: "откачен",
  extended: "продолжаем",
  set_aside: "отложен"
});
var DECISION_LABELS = Object.freeze({
  adopt: "adopt",
  revert: "revert",
  extend: "extend",
  set_aside: "set-aside"
});
var DECISION_CHIP_LABELS = Object.freeze({
  adopt: "принят",
  revert: "откачен",
  extend: "продлён",
  set_aside: "отложен"
});
function isExperimentStatus(value) {
  return typeof value === "string" && EXPERIMENT_STATUSES.includes(value);
}
function isExperimentDecision(value) {
  return typeof value === "string" && EXPERIMENT_DECISIONS.includes(value);
}
var PAIN_METRICS = Object.freeze(["t_code", "t_review", "error", "flow_efficiency"]);
var PAIN_METRIC_LABELS = Object.freeze({
  t_code: "t_code",
  t_review: "t_review",
  error: "ошибка",
  flow_efficiency: "flow efficiency"
});
var MIN_N_STOP_CARDS = 15;
var MIN_N_STOP_EVENTS = 50;
var DEFAULT_EXPERIMENTS_SETTINGS = Object.freeze({
  painWeights: Object.freeze({ t_code: 1, t_review: 0.6, error: 0.8, flow_efficiency: 0.4 }),
  maxConcurrent: 2,
  nStopCards: MIN_N_STOP_CARDS,
  nStopEvents: MIN_N_STOP_EVENTS,
  killCriterionPct: 40,
  calibrationWindowCards: 180,
  errorBudgetThresholdPct: 20
});
var EXPERIMENT_TOOLS = Object.freeze({
  list: "experimentList",
  start: "experimentStart",
  stop: "experimentStop",
  report: "experimentReport"
});
var SETTINGS_TOOL = "settings";
var SETTINGS_CHANGE_TOOL = "settingsChange";
var isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function malformed(message) {
  throw new ToolError("MALFORMED", message);
}
var numberOr = (value, fallback) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
var numberOrNull = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
var stringOrNull = (value) => typeof value === "string" && value ? value : null;
function parseExperiment(value) {
  if (!isObject(value)) malformed("Эксперимент - не объект");
  const { id, ruleId, status } = value;
  if (typeof id !== "string" || !id) malformed("У эксперимента нет id");
  if (typeof ruleId !== "string" || !ruleId) malformed("У эксперимента " + id + " нет ruleId");
  if (!isExperimentStatus(status)) malformed("У эксперимента " + id + " неизвестный статус");
  const rule = isObject(value.decisionRule) ? value.decisionRule : {};
  const arms = isObject(rule.armValues) ? rule.armValues : {};
  const evaluation = isObject(value.evaluation) ? value.evaluation : null;
  const ci = evaluation && Array.isArray(evaluation.ciPct) ? evaluation.ciPct : [];
  return {
    id,
    ruleId,
    flagKey: typeof value.flagKey === "string" ? value.flagKey : ruleId,
    status,
    startedAt: typeof value.startedAt === "string" ? value.startedAt : "",
    endedAt: stringOrNull(value.endedAt),
    decisionRule: {
      metric: typeof rule.metric === "string" ? rule.metric : ruleId,
      direction: rule.direction === "down" ? "down" : "up",
      thresholdPct: numberOr(rule.thresholdPct, 0),
      nStopCards: numberOr(rule.nStopCards, MIN_N_STOP_CARDS),
      nStopEvents: numberOr(rule.nStopEvents, MIN_N_STOP_EVENTS),
      armValues: { A: arms.A ?? null, B: arms.B ?? null },
      owner: typeof rule.owner === "string" ? rule.owner : "lead"
    },
    evaluation: evaluation ? {
      effectPct: numberOrNull(evaluation.effectPct),
      ciPct: [numberOrNull(ci[0]), numberOrNull(ci[1])],
      pPositive: numberOrNull(evaluation.pPositive),
      nA: numberOr(evaluation.nA, 0),
      nB: numberOr(evaluation.nB, 0),
      eventsA: numberOr(evaluation.eventsA, 0),
      eventsB: numberOr(evaluation.eventsB, 0)
    } : null,
    decision: isExperimentDecision(value.decision) ? value.decision : null,
    decisionReason: stringOrNull(value.decisionReason),
    stopReason: stringOrNull(value.stopReason)
  };
}
function parseErrorBudget(value) {
  const raw = isObject(value) ? value : {};
  return {
    red: numberOr(raw.red, 0),
    windowCards: numberOr(raw.windowCards, 0),
    thresholdPct: numberOr(raw.thresholdPct, DEFAULT_EXPERIMENTS_SETTINGS.errorBudgetThresholdPct)
  };
}
function parseHistoryEntry(value) {
  if (!isObject(value) || typeof value.id !== "number" || typeof value.text !== "string") {
    malformed("Запись журнала экспериментов битая");
  }
  const kinds = ["start", "stop", "decision", "settings"];
  return {
    id: value.id,
    at: typeof value.at === "string" ? value.at : "",
    expId: stringOrNull(value.expId),
    kind: typeof value.kind === "string" && kinds.includes(value.kind) ? value.kind : "settings",
    actor: value.actor === "user" || value.actor === "lead" ? value.actor : "system",
    text: value.text
  };
}
function parseOverview(value) {
  if (!isObject(value)) malformed("Ответ экспериментов - не объект");
  if (!Array.isArray(value.experiments)) malformed("Ответ experiment_list без списка экспериментов");
  return {
    experiments: value.experiments.map(parseExperiment),
    history: Array.isArray(value.history) ? value.history.map(parseHistoryEntry) : [],
    errorBudget: parseErrorBudget(value.errorBudget)
  };
}
function parseCi(value) {
  if (value === null || value === void 0) return null;
  const pair = Array.isArray(value) ? value : [];
  const [low, high] = pair;
  if (pair.length !== 2 || typeof low !== "number" || !Number.isFinite(low) || typeof high !== "number" || !Number.isFinite(high)) {
    malformed("ci строки журнала - [low, high] из двух чисел или null");
  }
  return [low, high];
}
function parseDecisionRow(value) {
  if (!isObject(value)) malformed("Строка журнала экспериментов - не объект");
  const { id, ruleId, decision } = value;
  if (typeof id !== "string" || !id) malformed("У строки журнала нет id");
  if (typeof ruleId !== "string" || !ruleId) malformed("У строки " + id + " нет ruleId");
  if (!isExperimentDecision(decision)) malformed("У строки " + id + " неизвестное решение");
  return {
    id,
    ruleId,
    decision,
    effectPct: numberOrNull(value.effectPct),
    ci: parseCi(value.ci),
    nCards: numberOrNull(value.nCards) ?? 0,
    stoppedAt: typeof value.stoppedAt === "string" && value.stoppedAt ? value.stoppedAt : null
  };
}
function parseSummary(value) {
  return {
    adopted: numberOrNull(value.adopted) ?? 0,
    reverted: numberOrNull(value.reverted) ?? 0,
    extended: numberOrNull(value.extended) ?? 0,
    avgEffect: numberOrNull(value.avgEffect)
  };
}
var round2 = (value) => Math.round(value * 100) / 100;
function summarizeDecisions(records) {
  let adopted = 0;
  let reverted = 0;
  let extended = 0;
  let effectSum = 0;
  let effectN = 0;
  for (const record of records) {
    if (record.decision === "adopt") {
      adopted += 1;
      if (record.effectPct !== null && Number.isFinite(record.effectPct)) {
        effectSum += record.effectPct;
        effectN += 1;
      }
    } else if (record.decision === "revert") {
      reverted += 1;
    } else if (record.decision === "extend" && record.stoppedAt !== null) {
      extended += 1;
    }
  }
  return { adopted, reverted, extended, avgEffect: effectN ? round2(effectSum / effectN) : null };
}
function parseReport(value) {
  if (!isObject(value)) malformed("Ответ журнала решений - не объект");
  if (!Array.isArray(value.records)) malformed("Ответ experiment_report без строк журнала");
  const records = value.records.map(parseDecisionRow);
  const summary = isObject(value.summary) ? parseSummary(value.summary) : summarizeDecisions(records);
  return { records, summary };
}
var SETTINGS_MAP = Object.freeze([
  { field: "painWeights", key: "experiments.painWeights" },
  { field: "maxConcurrent", key: "experiments.maxConcurrent" },
  { field: "nStopCards", key: "experiments.nStopCards" },
  { field: "nStopEvents", key: "experiments.nStopEvents" },
  { field: "killCriterionPct", key: "experiments.killCriterion", scale: 100 },
  { field: "calibrationWindowCards", key: "experiments.calibrationWindow" },
  { field: "errorBudgetThresholdPct", key: "automation.errorBudgetMaxRedPct" }
]);
function valueAt(tree, key) {
  if (isObject(tree) && key in tree) return tree[key];
  let node = tree;
  for (const part of key.split(".")) {
    if (!isObject(node) || !(part in node)) return void 0;
    node = node[part];
  }
  return node;
}
function defaultSettings() {
  return { ...DEFAULT_EXPERIMENTS_SETTINGS, painWeights: { ...DEFAULT_EXPERIMENTS_SETTINGS.painWeights } };
}
function parseSettings(value) {
  if (!isObject(value)) malformed("Ответ настроек - не объект");
  if (!isObject(value.settings)) malformed("В ответе нет дерева settings");
  const tree = value.settings;
  const model = defaultSettings();
  for (const { field, key, scale } of SETTINGS_MAP) {
    const raw = valueAt(tree, key);
    if (field === "painWeights") {
      if (!isObject(raw)) continue;
      for (const metric of PAIN_METRICS) {
        const weight = raw[metric];
        if (typeof weight === "number" && Number.isFinite(weight)) model.painWeights[metric] = weight;
      }
      continue;
    }
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    model[field] = scale ? round2(raw * scale) : raw;
  }
  return model;
}
function settingsChanges(model, baseline) {
  const changes = [];
  for (const { field, key, scale } of SETTINGS_MAP) {
    if (field === "painWeights") {
      const changed = PAIN_METRICS.some((metric) => model.painWeights[metric] !== baseline.painWeights[metric]);
      if (changed) changes.push({ key, value: { ...model.painWeights } });
      continue;
    }
    if (model[field] === baseline[field]) continue;
    changes.push({ key, value: scale ? model[field] / scale : model[field] });
  }
  return changes;
}
function validateExperimentsSettings(draft) {
  const errors = {};
  let anyWeight = false;
  for (const metric of PAIN_METRICS) {
    const weight = draft.painWeights[metric];
    if (!Number.isFinite(weight) || weight < 0) errors["painWeights." + metric] = "Вес - число от 0";
    else if (weight > 0) anyWeight = true;
  }
  if (!anyWeight) errors["painWeights.t_code"] = "Хотя бы один вес больше нуля";
  if (!Number.isInteger(draft.maxConcurrent) || draft.maxConcurrent < 1 || draft.maxConcurrent > 10) {
    errors.maxConcurrent = "Целое от 1 до 10";
  }
  if (!Number.isInteger(draft.nStopCards) || draft.nStopCards < 1) {
    errors.nStopCards = "Целое ≥ 1";
  } else if (draft.nStopCards < MIN_N_STOP_CARDS && (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < MIN_N_STOP_EVENTS)) {
    errors.nStopCards = "§15.3: не меньше " + MIN_N_STOP_CARDS + " карточек или " + MIN_N_STOP_EVENTS + " событий на руку";
  }
  if (!Number.isInteger(draft.nStopEvents) || draft.nStopEvents < 1) errors.nStopEvents = "Целое ≥ 1";
  if (!Number.isFinite(draft.killCriterionPct) || draft.killCriterionPct < 0 || draft.killCriterionPct > 100) {
    errors.killCriterionPct = "Процент от 0 до 100";
  }
  if (!Number.isInteger(draft.calibrationWindowCards) || draft.calibrationWindowCards < 0) {
    errors.calibrationWindowCards = "Целое ≥ 0 (0 — вся история)";
  }
  if (!Number.isFinite(draft.errorBudgetThresholdPct) || draft.errorBudgetThresholdPct < 0 || draft.errorBudgetThresholdPct > 100) {
    errors.errorBudgetThresholdPct = "Процент от 0 до 100";
  }
  return errors;
}
function hasSettingsErrors(errors) {
  return Object.keys(errors).length > 0;
}
function settingsEqual(a, b) {
  return a.maxConcurrent === b.maxConcurrent && a.nStopCards === b.nStopCards && a.nStopEvents === b.nStopEvents && a.killCriterionPct === b.killCriterionPct && a.calibrationWindowCards === b.calibrationWindowCards && a.errorBudgetThresholdPct === b.errorBudgetThresholdPct && PAIN_METRICS.every((metric) => a.painWeights[metric] === b.painWeights[metric]);
}
var MINUS = "−";
function formatPct(value) {
  if (value === null || value === void 0 || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  return (rounded < 0 ? MINUS : rounded > 0 ? "+" : "") + Math.abs(rounded) + "%";
}
function formatCi(ci) {
  if (!ci) return "CI [—, —]";
  return "CI [" + formatPct(ci[0]) + ", " + formatPct(ci[1]) + "]";
}
function formatDay(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return match ? match[3] + "." + match[2] : "—";
}
function errorBudgetShare(budget) {
  return budget.windowCards > 0 ? budget.red / budget.windowCards * 100 : 0;
}
function errorBudgetExceeded(budget) {
  return errorBudgetShare(budget) > budget.thresholdPct;
}
function clampPct(value) {
  return Math.max(0, Math.min(100, value));
}
function experimentProgress(experiment) {
  const rule = experiment.decisionRule;
  const evaluation = experiment.evaluation;
  const cards = Math.min(evaluation?.nA ?? 0, evaluation?.nB ?? 0);
  const events = Math.min(evaluation?.eventsA ?? 0, evaluation?.eventsB ?? 0);
  return {
    cards,
    events,
    cardsPct: rule.nStopCards > 0 ? clampPct(cards / rule.nStopCards * 100) : 100,
    eventsPct: rule.nStopEvents > 0 ? clampPct(events / rule.nStopEvents * 100) : 100,
    reached: rule.nStopCards > 0 && cards >= rule.nStopCards || rule.nStopEvents > 0 && events >= rule.nStopEvents
  };
}
function dedupeById(items) {
  const byId = /* @__PURE__ */ new Map();
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}
var signedPctOf = (value) => value === null ? "нет данных" : formatPct(value);
function decisionText(experiment) {
  if (experiment.status === "running") return "";
  if (experiment.status === "adopted") {
    const evaluation = experiment.evaluation;
    return formatPct(evaluation?.effectPct ?? null) + " " + formatCi(evaluation?.ciPct) + " · решение " + DECISION_LABELS[experiment.decision ?? "adopt"];
  }
  return "причина: " + (experiment.decisionReason ?? experiment.stopReason ?? "нет данных");
}
function describeError3(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Эксперименты не подключены",
      message,
      hint: "У experiment-инструмента нет роута панели: экран заполнится, когда оркестратор подключит experiment-роуты."
    };
  }
  if (cause?.code === "MALFORMED") {
    return { title: "Ответ экспериментов не по контракту", message, hint: "Обновите панель и плагин оркестратора." };
  }
  return { message };
}
function actionErrorText(cause) {
  const message = cause?.message ?? String(cause);
  return isNotConnected(cause) ? "не подключено: " + message : message;
}
function dataOf(state) {
  if (state.status === "ready") return state.data;
  if (state.status === "empty") return void 0;
  return state.lastData;
}
function useQuery(load, deps, options = {}) {
  const [state, setState] = (0, import_react8.useState)({ status: "loading" });
  const [nonce, setNonce] = (0, import_react8.useState)(0);
  const loadRef = (0, import_react8.useRef)(load);
  loadRef.current = load;
  const emptyRef = (0, import_react8.useRef)(options.emptyWhen);
  emptyRef.current = options.emptyWhen ?? ((data) => Array.isArray(data) && data.length === 0);
  (0, import_react8.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data !== void 0 || prev.lastData !== void 0 ? prev : { status: "loading" });
    loadRef.current().then(
      (data) => {
        if (!alive) return;
        setState(emptyRef.current(data) ? { status: "empty", data } : { status: "ready", data });
      },
      (cause) => {
        if (!alive) return;
        setState((prev) => ({
          status: cause?.code === "OFFLINE" ? "offline" : "error",
          error: describeError3(cause),
          lastData: prev.data ?? prev.lastData
        }));
      }
    );
    return () => {
      alive = false;
    };
  }, [nonce, ...deps]);
  const reload = (0, import_react8.useCallback)(() => setNonce((value) => value + 1), []);
  return [state, reload];
}
async function callTool(transport, tool, args) {
  if (typeof transport?.call !== "function") throw notConnected(tool);
  return transport.call(tool, args);
}
async function loadOverview(transport) {
  return parseOverview(await callTool(transport, EXPERIMENT_TOOLS.list, {}));
}
async function loadDecisionReport(transport) {
  return parseReport(await callTool(transport, EXPERIMENT_TOOLS.report, {}));
}
async function loadSettings(transport) {
  return parseSettings(await callTool(transport, SETTINGS_TOOL, {}));
}
async function saveSettings(transport, model, baseline) {
  for (const change of settingsChanges(model, baseline)) {
    await callTool(transport, SETTINGS_CHANGE_TOOL, change);
  }
  return loadSettings(transport);
}
function StartForm({ busy, onStart, onCancel }) {
  const [ruleId, setRuleId] = (0, import_react8.useState)(EXPERIMENT_LEVERS[0].key);
  const [note, setNote] = (0, import_react8.useState)("");
  const lever = leverOf(ruleId);
  function submit(event) {
    event.preventDefault();
    onStart(ruleId, note.trim());
  }
  return /* @__PURE__ */ import_react7.default.createElement("form", { className: "exp-start", onSubmit: submit, "aria-label": "Запустить эксперимент" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "field-label", htmlFor: "exp-lever" }, "Рычаг"), /* @__PURE__ */ import_react7.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react7.default.createElement("select", { className: "select", id: "exp-lever", value: ruleId, onChange: (event) => setRuleId(event.target.value) }, EXPERIMENT_LEVERS.map((item) => /* @__PURE__ */ import_react7.default.createElement("option", { key: item.key, value: item.key }, item.no, ". ", item.key, " · ", item.metric))), /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "field-label", htmlFor: "exp-note" }, "Заметка"), /* @__PURE__ */ import_react7.default.createElement("input", { className: "input", id: "exp-note", value: note, onChange: (event) => setNote(event.target.value), placeholder: "что меняем и зачем" })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-card-actions", style: { marginTop: 0 } }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary btn-sm", type: "submit", disabled: busy }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-play", "aria-hidden": "true" }), "Запустить"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: onCancel }, "Отмена")), lever ? /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-meta", style: { gridColumn: "1 / -1" } }, "правило: ", lever.rule, " · варианты: ", lever.variants) : null);
}
function StopForm({ experiment, busy, onStop, onCancel }) {
  const [reason, setReason] = (0, import_react8.useState)("");
  function submit(event) {
    event.preventDefault();
    onStop(experiment.id, reason.trim());
  }
  return /* @__PURE__ */ import_react7.default.createElement("form", { className: "exp-stop", onSubmit: submit, "aria-label": "Остановить " + experiment.id }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "field-label", htmlFor: "stop-" + experiment.id }, "Причина остановки"), /* @__PURE__ */ import_react7.default.createElement(
    "input",
    {
      className: "input",
      id: "stop-" + experiment.id,
      value: reason,
      onChange: (event) => setReason(event.target.value),
      placeholder: "почему останавливаем - попадёт в журнал"
    }
  )), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-danger btn-sm", type: "submit", disabled: busy || !reason.trim() }, "Остановить эксперимент"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: onCancel }, "Отмена"));
}
function RunningCard({ experiment, busy, onStop }) {
  const [stopOpen, setStopOpen] = (0, import_react8.useState)(false);
  const progress = experimentProgress(experiment);
  const lever = leverOf(experiment.ruleId);
  return /* @__PURE__ */ import_react7.default.createElement("article", { className: "metric-card exp-card", "aria-label": "Эксперимент " + experiment.id + ": " + experiment.ruleId }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react7.default.createElement("h3", null, experiment.ruleId), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-status is-running" }, STATUS_LABELS3[experiment.status])), /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-meta" }, lever?.metric ?? experiment.decisionRule.metric, " · n_stop ", experiment.decisionRule.nStopCards, " карточек / ", experiment.decisionRule.nStopEvents, " событий"), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-arms" }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-arm" }, "A ", /* @__PURE__ */ import_react7.default.createElement("strong", null, experiment.evaluation?.nA ?? 0)), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-arm" }, "B ", /* @__PURE__ */ import_react7.default.createElement("strong", null, experiment.evaluation?.nB ?? 0))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-effect" }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-effect-value" }, signedPctOf(experiment.evaluation?.effectPct ?? null)), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-ci" }, formatCi(experiment.evaluation?.ciPct))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-progress", "aria-label": "Прогресс до n_stop: " + experiment.id }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-progress-row" }, /* @__PURE__ */ import_react7.default.createElement("span", null, "карточки ", progress.cards, "/", experiment.decisionRule.nStopCards), /* @__PURE__ */ import_react7.default.createElement("span", null, Math.round(progress.cardsPct), "%")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(progress.cardsPct), "aria-label": "карточек на руку: " + progress.cards + " из " + experiment.decisionRule.nStopCards }, /* @__PURE__ */ import_react7.default.createElement("i", { style: { width: progress.cardsPct + "%" } })), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-progress-row" }, /* @__PURE__ */ import_react7.default.createElement("span", null, "события ", progress.events, "/", experiment.decisionRule.nStopEvents), /* @__PURE__ */ import_react7.default.createElement("span", null, Math.round(progress.eventsPct), "%")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(progress.eventsPct), "aria-label": "событий на руку: " + progress.events + " из " + experiment.decisionRule.nStopEvents }, /* @__PURE__ */ import_react7.default.createElement("i", { style: { width: progress.eventsPct + "%" } })), progress.reached ? /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-meta" }, "n_stop достигнут - можно принимать решение") : null), stopOpen ? /* @__PURE__ */ import_react7.default.createElement(
    StopForm,
    {
      experiment,
      busy,
      onStop,
      onCancel: () => setStopOpen(false)
    }
  ) : /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-card-actions" }, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => setStopOpen(true) }, "Остановить")));
}
function ErrorBudgetCard({ budget }) {
  const share = errorBudgetShare(budget);
  const exceeded = errorBudgetExceeded(budget);
  return /* @__PURE__ */ import_react7.default.createElement("article", { className: "metric-card exp-card" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react7.default.createElement("h3", null, "Бюджет ошибок"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "metric-sub" }, "доля красных / окно")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-budget" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, budget.red), /* @__PURE__ */ import_react7.default.createElement("span", null, "/ ", budget.windowCards, " · ", Math.round(share), "% при пороге ", budget.thresholdPct, "%")), /* @__PURE__ */ import_react7.default.createElement(
    "div",
    {
      className: "exp-bar",
      role: "img",
      "aria-label": "Бюджет ошибок: " + budget.red + " красных из " + budget.windowCards + ", порог " + budget.thresholdPct + "%"
    },
    /* @__PURE__ */ import_react7.default.createElement("i", { style: { width: Math.min(100, share) + "%" } })
  ), /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-meta" }, exceeded ? "порог превышен - новые эксперименты не стартуют" : "в пределах порога"));
}
function HistoryList({ entries }) {
  return /* @__PURE__ */ import_react7.default.createElement("article", { className: "metric-card", "aria-label": "История экспериментов" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react7.default.createElement("h3", null, "История экспериментов"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "metric-sub" }, entries.length, " записей")), entries.length ? /* @__PURE__ */ import_react7.default.createElement("ol", { className: "exp-history" }, entries.map((entry) => /* @__PURE__ */ import_react7.default.createElement("li", { key: entry.id }, /* @__PURE__ */ import_react7.default.createElement("time", { dateTime: entry.at }, formatDay(entry.at)), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-history-kind" }, entry.kind), /* @__PURE__ */ import_react7.default.createElement("span", null, entry.text), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-history-actor" }, entry.actor)))) : /* @__PURE__ */ import_react7.default.createElement("p", { className: "feed-hint" }, "История пуста"));
}
function DecisionsHistory({ transport }) {
  const [state, reload] = useQuery(() => loadDecisionReport(transport), [transport], {
    emptyWhen: (data) => data.records.length === 0
  });
  const [filter, setFilter] = (0, import_react8.useState)("all");
  const summary = dataOf(state)?.summary;
  return /* @__PURE__ */ import_react7.default.createElement("article", { className: "metric-card exp-history-card", "aria-label": "История решений" }, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-history-head" }, /* @__PURE__ */ import_react7.default.createElement("h3", null, "История решений"), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-history-kpi" }, "средний эффект принятых ", /* @__PURE__ */ import_react7.default.createElement("strong", null, summary ? formatPct(summary.avgEffect) : "…"), summary ? /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-meta" }, "принято ", summary.adopted, " · откачено ", summary.reverted, " · продлено ", summary.extended) : null)), /* @__PURE__ */ import_react7.default.createElement("div", { className: "orch-states exp-states" }, /* @__PURE__ */ import_react7.default.createElement(
    StateView,
    {
      state,
      onRetry: reload,
      skeleton: "list",
      empty: { title: "Решений пока нет", text: "Журнал заполнится, когда петля примет первое решение по эксперименту." }
    },
    (data) => {
      const shown = filter === "all" ? data.records : data.records.filter((record) => record.decision === filter);
      return /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-history-toolbar" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "field-label", htmlFor: "exp-history-filter" }, "Решение"), /* @__PURE__ */ import_react7.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react7.default.createElement(
        "select",
        {
          className: "select",
          id: "exp-history-filter",
          value: filter,
          onChange: (event) => setFilter(event.target.value)
        },
        /* @__PURE__ */ import_react7.default.createElement("option", { value: "all" }, "Все решения"),
        EXPERIMENT_DECISIONS.map((decision) => /* @__PURE__ */ import_react7.default.createElement("option", { key: decision, value: decision }, DECISION_CHIP_LABELS[decision]))
      ), /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-history-count" }, shown.length, " из ", data.records.length)), shown.length ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-history-table-wrap" }, /* @__PURE__ */ import_react7.default.createElement("table", { className: "exp-history-table", "aria-label": "История решений по экспериментам" }, /* @__PURE__ */ import_react7.default.createElement("thead", null, /* @__PURE__ */ import_react7.default.createElement("tr", null, /* @__PURE__ */ import_react7.default.createElement("th", { scope: "col" }, "Правило"), /* @__PURE__ */ import_react7.default.createElement("th", { scope: "col" }, "Решение"), /* @__PURE__ */ import_react7.default.createElement("th", { scope: "col" }, "Эффект, CI"), /* @__PURE__ */ import_react7.default.createElement("th", { scope: "col", className: "exp-num" }, "Карточек"), /* @__PURE__ */ import_react7.default.createElement("th", { scope: "col" }, "Дата"))), /* @__PURE__ */ import_react7.default.createElement("tbody", null, shown.map((record) => /* @__PURE__ */ import_react7.default.createElement("tr", { key: record.id }, /* @__PURE__ */ import_react7.default.createElement("td", { className: "exp-rule" }, record.ruleId), /* @__PURE__ */ import_react7.default.createElement("td", null, /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-history-chip is-" + record.decision }, DECISION_CHIP_LABELS[record.decision])), /* @__PURE__ */ import_react7.default.createElement("td", null, formatPct(record.effectPct), " ", /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-ci" }, formatCi(record.ci))), /* @__PURE__ */ import_react7.default.createElement("td", { className: "exp-num" }, record.nCards), /* @__PURE__ */ import_react7.default.createElement("td", { className: "exp-date" }, record.stoppedAt ? formatDay(record.stoppedAt) : "идёт")))))) : /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-history-count" }, "Нет решений с этим фильтром"));
    }
  )));
}
var CHANNEL_BADGE = Object.freeze({
  label: "канал выкл",
  title: "Realtime-канал не подключён",
  style: Object.freeze({
    display: "inline-flex",
    alignItems: "center",
    height: 20,
    padding: "0 6px",
    borderRadius: "var(--r-chip)",
    fontSize: "var(--fs-micro)",
    lineHeight: "var(--lh-micro)",
    fontWeight: 600,
    whiteSpace: "nowrap",
    background: "var(--surface-2)",
    color: "var(--text-muted)"
  })
});
function ExperimentsScreen({ transport: provided } = {}) {
  const transport = (0, import_react8.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useQuery(() => loadOverview(transport), [transport], {
    emptyWhen: (data) => data.experiments.length === 0
  });
  const [startOpen, setStartOpen] = (0, import_react8.useState)(false);
  const [historyOpen, setHistoryOpen] = (0, import_react8.useState)(false);
  const [busy, setBusy] = (0, import_react8.useState)(false);
  const [actionError2, setActionError] = (0, import_react8.useState)(null);
  const overview = dataOf(state);
  const experiments = dedupeById(overview?.experiments ?? []);
  const running = experiments.filter((experiment) => experiment.status === "running");
  const decided = experiments.filter((experiment) => experiment.status !== "running");
  const runningLabel = state.status === "ready" ? running.length + " идут" : state.status === "empty" ? "0 идут" : "…";
  async function run(action) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      reload();
      return true;
    } catch (error) {
      setActionError(actionErrorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function start(ruleId, note) {
    const done = await run(() => callTool(transport, EXPERIMENT_TOOLS.start, note ? { ruleId, note } : { ruleId }));
    if (done) setStartOpen(false);
  }
  async function stop(id, reason) {
    await run(() => callTool(transport, EXPERIMENT_TOOLS.stop, { id, reason }));
  }
  return /* @__PURE__ */ import_react7.default.createElement("section", { className: "exp-section orch-experiments", "aria-label": "Эксперименты" }, /* @__PURE__ */ import_react7.default.createElement("style", null, experiments_css_default), /* @__PURE__ */ import_react7.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-head" }, /* @__PURE__ */ import_react7.default.createElement("div", null, /* @__PURE__ */ import_react7.default.createElement("h2", null, "Эксперименты"), /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-sub" }, "Идущие, последние решения и бюджет ошибок")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-head-actions" }, /* @__PURE__ */ import_react7.default.createElement("span", { role: "status", "aria-live": "polite", title: CHANNEL_BADGE.title, style: CHANNEL_BADGE.style }, CHANNEL_BADGE.label), /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-count" }, runningLabel), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", "aria-expanded": startOpen, onClick: () => setStartOpen((value) => !value) }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-play", "aria-hidden": "true" }), "Запустить эксперимент"), /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", "aria-expanded": historyOpen, onClick: () => setHistoryOpen((value) => !value) }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-clock", "aria-hidden": "true" }), "Посмотреть историю"))), actionError2 ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "calib-error", role: "alert", style: { display: "flex" } }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react7.default.createElement("div", { className: "calib-error-copy" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, "Действие не выполнено"), /* @__PURE__ */ import_react7.default.createElement("p", null, actionError2))) : null, startOpen ? /* @__PURE__ */ import_react7.default.createElement(StartForm, { busy, onStart: start, onCancel: () => setStartOpen(false) }) : null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "orch-states exp-states" }, /* @__PURE__ */ import_react7.default.createElement(
    StateView,
    {
      state,
      onRetry: reload,
      skeleton: "list",
      empty: {
        title: "Экспериментов нет",
        text: "Запустится по боли из журнала - или запусти вручную кнопкой выше."
      }
    },
    (data) => /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-grid" }, running.map((experiment) => /* @__PURE__ */ import_react7.default.createElement(RunningCard, { key: experiment.id, experiment, busy, onStop: stop })), /* @__PURE__ */ import_react7.default.createElement(ErrorBudgetCard, { budget: data.errorBudget })), decided.length ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-decisions", "aria-label": "Последние решения по экспериментам" }, decided.map((experiment) => /* @__PURE__ */ import_react7.default.createElement("span", { className: "exp-decision" + (experiment.status === "reverted" ? " is-reverted" : ""), key: experiment.id }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i " + (experiment.status === "adopted" ? "i-check" : "i-x"), "aria-hidden": "true" }), experiment.ruleId, " - ", STATUS_LABELS3[experiment.status], " ", decisionText(experiment)))) : null, historyOpen ? /* @__PURE__ */ import_react7.default.createElement(HistoryList, { entries: data.history }) : null)
  )), /* @__PURE__ */ import_react7.default.createElement(DecisionsHistory, { transport }));
}
function NumberField({ id, label: label3, value, error, unit, min, max, step, onChange }) {
  const input = /* @__PURE__ */ import_react7.default.createElement(
    "input",
    {
      className: "input",
      id,
      type: "number",
      min,
      max,
      step,
      value: Number.isFinite(value) ? value : "",
      "aria-invalid": Boolean(error),
      "aria-describedby": error ? id + "-error" : void 0,
      onChange: (event) => onChange(event.target.value)
    }
  );
  return /* @__PURE__ */ import_react7.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react7.default.createElement("label", { className: "field-label", htmlFor: id }, label3), unit ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "unit-input" }, input, /* @__PURE__ */ import_react7.default.createElement("span", null, unit)) : input, error ? /* @__PURE__ */ import_react7.default.createElement("p", { className: "exp-field-error", id: id + "-error" }, error) : null);
}
function SettingsForm({ initial, transport }) {
  const [baseline, setBaseline] = (0, import_react8.useState)(initial);
  const [draft, setDraft] = (0, import_react8.useState)(null);
  const [saving, setSaving] = (0, import_react8.useState)(false);
  const [notice, setNotice] = (0, import_react8.useState)(null);
  const [saveError, setSaveError] = (0, import_react8.useState)(null);
  const model = draft ?? baseline;
  const errors = validateExperimentsSettings(model);
  const dirty = !settingsEqual(model, baseline);
  const canSave = dirty && !hasSettingsErrors(errors) && !saving;
  function patchNumber(key, raw) {
    const value = raw === "" ? Number.NaN : Number(raw);
    setDraft({ ...model, [key]: value });
    setNotice(null);
  }
  function patchWeight(metric, raw) {
    const value = raw === "" ? Number.NaN : Number(raw);
    setDraft({ ...model, painWeights: { ...model.painWeights, [metric]: value } });
    setNotice(null);
  }
  async function save() {
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveSettings(transport, model, baseline);
      setBaseline(saved);
      setDraft(null);
      setNotice("Сохранено");
    } catch (error) {
      setSaveError(actionErrorText(error));
    } finally {
      setSaving(false);
    }
  }
  function cancel() {
    setDraft(null);
    setNotice(null);
    setSaveError(null);
  }
  return /* @__PURE__ */ import_react7.default.createElement(import_react7.default.Fragment, null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-block-title" }, "Веса боли"), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-weights" }, PAIN_METRICS.map((metric) => /* @__PURE__ */ import_react7.default.createElement(
    NumberField,
    {
      key: metric,
      id: "exp-w-" + metric,
      label: PAIN_METRIC_LABELS[metric],
      value: model.painWeights[metric],
      error: errors["painWeights." + metric],
      min: 0,
      step: 0.1,
      onChange: (raw) => patchWeight(metric, raw)
    }
  ))), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-block-title" }, "Параметры"), /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-fields" }, /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-concurrent", label: "maxConcurrent", value: model.maxConcurrent, error: errors.maxConcurrent, min: 1, max: 10, onChange: (raw) => patchNumber("maxConcurrent", raw) }), /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-stop-cards", label: "nStop карточек", value: model.nStopCards, error: errors.nStopCards, min: 1, onChange: (raw) => patchNumber("nStopCards", raw) }), /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-stop-events", label: "nStop событий", value: model.nStopEvents, error: errors.nStopEvents, min: 1, onChange: (raw) => patchNumber("nStopEvents", raw) }), /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-kill", label: "kill-критерий", value: model.killCriterionPct, error: errors.killCriterionPct, unit: "%", min: 0, max: 100, onChange: (raw) => patchNumber("killCriterionPct", raw) }), /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-calibration", label: "окно калибровки (0 — вся история)", value: model.calibrationWindowCards, error: errors.calibrationWindowCards, unit: "карточек", min: 0, onChange: (raw) => patchNumber("calibrationWindowCards", raw) }), /* @__PURE__ */ import_react7.default.createElement(NumberField, { id: "exp-budget", label: "порог бюджета ошибок", value: model.errorBudgetThresholdPct, error: errors.errorBudgetThresholdPct, unit: "%", min: 0, max: 100, onChange: (raw) => patchNumber("errorBudgetThresholdPct", raw) })), saveError ? /* @__PURE__ */ import_react7.default.createElement("div", { className: "calib-error exp-save-error", role: "alert", style: { display: "flex" } }, /* @__PURE__ */ import_react7.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react7.default.createElement("div", { className: "calib-error-copy" }, /* @__PURE__ */ import_react7.default.createElement("strong", null, "Не сохранено"), /* @__PURE__ */ import_react7.default.createElement("p", null, saveError))) : null, /* @__PURE__ */ import_react7.default.createElement("div", { className: "exp-settings-actions" }, /* @__PURE__ */ import_react7.default.createElement("span", { className: "modal-hint", role: "status" }, notice ?? (hasSettingsErrors(errors) ? "Есть ошибки - Save заблокирован" : dirty ? "Есть несохранённые изменения" : "Изменений нет")), dirty ? /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: cancel }, "Отмена") : null, /* @__PURE__ */ import_react7.default.createElement("button", { className: "btn btn-primary", type: "button", onClick: save, disabled: !canSave }, "Сохранить")));
}
function ExperimentsSettingsScreen({ transport: provided } = {}) {
  const transport = (0, import_react8.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useQuery(() => loadSettings(transport), [transport]);
  return /* @__PURE__ */ import_react7.default.createElement("section", { className: "exp-settings orch-experiments", "aria-label": "Эксперименты" }, /* @__PURE__ */ import_react7.default.createElement("style", null, experiments_css_default), /* @__PURE__ */ import_react7.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react7.default.createElement("div", { className: "set-head" }, /* @__PURE__ */ import_react7.default.createElement("h2", null, "Эксперименты"), /* @__PURE__ */ import_react7.default.createElement("p", null, "Веса боли, параметры запуска и журнал экспериментов.")), /* @__PURE__ */ import_react7.default.createElement("div", { className: "orch-states exp-states" }, /* @__PURE__ */ import_react7.default.createElement(
    StateView,
    {
      state,
      onRetry: reload,
      skeleton: "list",
      empty: { title: "Настроек нет", text: "Сервер вернул пустой ответ - повтори запрос." }
    },
    (initial) => /* @__PURE__ */ import_react7.default.createElement(SettingsForm, { initial, transport })
  )));
}
var path = "/metrics/experiments";
var label = "Эксперименты";
var Component2 = ExperimentsScreen;
var settingsPath = "/settings/experiments";
var settingsLabel = "Эксперименты";
var settingsComponent = ExperimentsSettingsScreen;
var routes = Object.freeze([
  Object.freeze({ path, label, Component: Component2 }),
  Object.freeze({ path: settingsPath, label: settingsLabel, Component: settingsComponent })
]);

// client-src/screens/metrics.jsx
var PERIOD_DAYS = Object.freeze([7, 30, 90]);
var DAY_MS = 864e5;
var NOT_CONNECTED2 = "не подключено";
var COMPLEXITIES = Object.freeze([1, 2, 3, 4, 5]);
function kpiCards(data) {
  const pairs = data.calibration.pairs;
  const medCode = median(data.iterations.map((row) => finiteOrNull(row.tCode)));
  const medReview = median(data.iterations.map((row) => finiteOrNull(row.tReview)));
  const errors = pairs.map((pair) => finiteOrNull(pair.errorPct)).filter((value) => value !== null).map(Math.abs);
  const errorMedian = median(errors);
  const k = data.calibration.global;
  const lags = data.startLag.map((sample) => finiteOrNull(sample.startLagMin)).filter((value) => value !== null);
  const works = data.startLag.map((sample) => finiteOrNull(sample.workMin)).filter((value) => value !== null);
  const workSum = works.reduce((sum, value) => sum + value, 0);
  const lagSum = lags.reduce((sum, value) => sum + value, 0);
  const days = windowDays(data.window);
  const throughput = days > 0 && data.iterations.length ? data.iterations.length / days : null;
  const missing = (what) => NOT_CONNECTED2 + ": " + what;
  const noIterations = (what) => (data.hasIterations ? "нет данных: " : NOT_CONNECTED2 + ": ") + what;
  return [
    { label: "t_code, медиана", unit: "мин", value: formatNumber(medCode), foot: medCode === null ? noIterations("нет длительностей этапов") : "n=" + data.iterations.length },
    { label: "t_review, медиана", unit: "мин", value: formatNumber(medReview), foot: medReview === null ? noIterations("нет длительностей этапов") : "n=" + data.iterations.length },
    { label: "Ошибка прогноза", unit: errorMedian === null ? void 0 : "%", value: formatNumber(errorMedian), foot: errorMedian === null ? missing("нет оценок и факта") : "n=" + pairs.length },
    { label: "k, калибровка", value: formatNumber(k), foot: k === null ? missing("нет калибровки в /metrics") : "глобальный k" },
    {
      label: "Flow efficiency",
      unit: workSum + lagSum > 0 ? "%" : void 0,
      value: formatNumber(workSum + lagSum > 0 ? Math.round(workSum / (workSum + lagSum) * 100) : null),
      foot: workSum + lagSum > 0 ? "работа / работа + старт" : missing("нет разбивки работы и ожидания")
    },
    { label: "Throughput", unit: "/день", value: formatNumber(throughput), foot: throughput === null ? noIterations("нет завершённых итераций") : "итераций за окно" }
  ];
}
function periodWindow(days, now = Date.now()) {
  return {
    from: new Date(now - days * DAY_MS).toISOString(),
    to: new Date(now).toISOString()
  };
}
function distributionEntries(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).filter(([key, count]) => key !== "" && typeof count === "number" && Number.isFinite(count) && count > 0);
}
function distributionTotal(entries) {
  return entries.reduce((sum, [, count]) => sum + count, 0);
}
function numberOrNull2(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function textOrNull(value) {
  return typeof value === "string" && value !== "" ? value : null;
}
function finiteOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function durationOf(row) {
  const code = finiteOrNull(row.tCode);
  const review = finiteOrNull(row.tReview);
  return code === null && review === null ? null : (code ?? 0) + (review ?? 0);
}
function objectRows(value, name) {
  if (value === void 0 || value === null) return [];
  if (!Array.isArray(value)) throw new ToolError("MALFORMED", name + " - не массив");
  return value.filter((row) => row !== null && typeof row === "object" && !Array.isArray(row));
}
function median(values) {
  const sorted = values.filter((value2) => typeof value2 === "number" && Number.isFinite(value2)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(value * 10) / 10;
}
function windowDays({ from, to }) {
  const start = Date.parse(from ?? "");
  const end = Date.parse(to ?? "");
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? (end - start) / DAY_MS : 0;
}
function parseMetrics(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ToolError("MALFORMED", "Ответ метрик - не объект");
  }
  const metrics = value.metrics;
  if (metrics === null || typeof metrics !== "object" || Array.isArray(metrics)) {
    throw new ToolError("MALFORMED", "В ответе метрик нет объекта metrics");
  }
  const window2 = value.window;
  const measurements = metrics.measurements;
  const calibration = value.calibration;
  return {
    window: { from: textOrNull(window2?.from), to: textOrNull(window2?.to) },
    cardsByColumn: distributionEntries(metrics.cards?.byColumn),
    cardsByStatus: distributionEntries(metrics.cards?.byStatus),
    eventsByKind: distributionEntries(metrics.events?.byKind),
    measurements: {
      count: numberOrNull2(measurements?.count),
      totalMin: numberOrNull2(measurements?.totalMin)
    },
    hasIterations: value.iterations !== void 0 && value.iterations !== null,
    iterations: objectRows(value.iterations, "iterations"),
    calibration: {
      global: numberOrNull2(calibration?.global),
      n: numberOrNull2(calibration?.n) ?? 0,
      period: textOrNull(calibration?.period),
      pairs: objectRows(calibration?.pairs, "calibration.pairs"),
      groups: objectRows(calibration?.groups, "calibration.groups"),
      quality: calibration?.quality && typeof calibration.quality === "object" && !Array.isArray(calibration.quality) ? {
        n: numberOrNull2(calibration.quality.n) ?? 0,
        totalPairs: numberOrNull2(calibration.quality.totalPairs),
        period: textOrNull(calibration.quality.period),
        medApe: numberOrNull2(calibration.quality.medApe),
        shareWithin30: numberOrNull2(calibration.quality.shareWithin30),
        biasMedian: finiteOrNull(calibration.quality.biasMedian),
        coverage80: numberOrNull2(calibration.quality.coverage80),
        coverageP80: numberOrNull2(calibration.quality.coverageP80)
      } : null,
      active: objectRows(calibration?.active, "calibration.active")
    },
    startLag: objectRows(value.startLag, "startLag")
  };
}
var EMPTY_DATA = Object.freeze(parseMetrics({ metrics: {} }));
function isEmptyMetrics(data) {
  const distributions = data.cardsByColumn.length + data.cardsByStatus.length + data.eventsByKind.length;
  const measured = (data.measurements.count ?? 0) + (data.measurements.totalMin ?? 0);
  return distributions === 0 && measured === 0 && data.iterations.length === 0 && data.calibration.pairs.length === 0;
}
function averageMeasurement({ count, totalMin }) {
  if (!count || totalMin === null) return null;
  return Math.round(totalMin / count * 10) / 10;
}
function formatNumber(value) {
  if (value === null || value === void 0) return "—";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}
function isoMinute(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return String(iso);
  return new Date(time).toISOString().slice(0, 16).replace("T", " ");
}
function formatWindow({ from, to }) {
  if (!from || !to) return "окно не указано";
  return isoMinute(from) + " – " + isoMinute(to) + " UTC";
}
function describeError4(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return { message, hint: "У инструмента metrics нет роута панели: проверьте, что плагин оркестратора загружен." };
  }
  if (cause?.code === "MALFORMED") {
    return { message, hint: "Ответ metric_show не совпал с контрактом: обновите панель и плагин." };
  }
  return { message };
}
function useMetrics(transport, days) {
  const [state, setState] = (0, import_react10.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react10.useState)(0);
  const reload = (0, import_react10.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react10.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.metrics(periodWindow(days)).then((value) => {
      if (!alive) return;
      const data = parseMetrics(value);
      setState(isEmptyMetrics(data) ? { status: "empty", data } : { status: "ready", data });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError4(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, days, attempt]);
  return [state, reload];
}
function useExperiments(transport) {
  const [state, setState] = (0, import_react10.useState)({ status: "loading" });
  (0, import_react10.useEffect)(() => {
    if (typeof transport.experimentList !== "function") {
      setState({ status: "not-connected" });
      return void 0;
    }
    let alive = true;
    transport.experimentList().then((value) => {
      if (alive) setState({ status: "ready", data: parseOverview(value) });
    }).catch((cause) => {
      if (!alive) return;
      setState(isNotConnected(cause) ? { status: "not-connected" } : { status: "error", error: describeError4(cause) });
    });
    return () => {
      alive = false;
    };
  }, [transport]);
  return state;
}
function MetricHead({ title, sub }) {
  return /* @__PURE__ */ import_react9.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react9.default.createElement("h3", null, title), sub ? /* @__PURE__ */ import_react9.default.createElement("span", { className: "metric-sub" }, sub) : null);
}
function NotConnected2({ what, empty = false }) {
  return /* @__PURE__ */ import_react9.default.createElement("p", { className: "feed-hint", role: "status" }, (empty ? "нет данных" : NOT_CONNECTED2) + ": " + what);
}
function Kpi({ label: label3, value, unit, foot }) {
  return /* @__PURE__ */ import_react9.default.createElement("article", { className: "kpi" }, /* @__PURE__ */ import_react9.default.createElement("span", { className: "kpi-label" }, label3), /* @__PURE__ */ import_react9.default.createElement("span", { className: "kpi-value" }, value, " ", unit ? /* @__PURE__ */ import_react9.default.createElement("span", { className: "unit" }, unit) : null), /* @__PURE__ */ import_react9.default.createElement("span", { className: "kpi-foot" }, foot));
}
function DistributionTable({ title, entries }) {
  return /* @__PURE__ */ import_react9.default.createElement("div", { className: "table-scroll live-table-scroll" }, /* @__PURE__ */ import_react9.default.createElement("table", { className: "iter-table live-table", "aria-label": title }, /* @__PURE__ */ import_react9.default.createElement("thead", null, /* @__PURE__ */ import_react9.default.createElement("tr", null, /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col" }, title), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col", className: "ta-r" }, "шт"))), /* @__PURE__ */ import_react9.default.createElement("tbody", null, entries.length ? entries.map(([key, count]) => /* @__PURE__ */ import_react9.default.createElement("tr", { key }, /* @__PURE__ */ import_react9.default.createElement("td", { className: "model" }, key), /* @__PURE__ */ import_react9.default.createElement("td", { className: "ta-r" }, count))) : /* @__PURE__ */ import_react9.default.createElement("tr", { className: "is-empty" }, /* @__PURE__ */ import_react9.default.createElement("td", { colSpan: 2 }, "нет данных")))));
}
function LiveBody({ data }) {
  return /* @__PURE__ */ import_react9.default.createElement(import_react9.default.Fragment, null, /* @__PURE__ */ import_react9.default.createElement("div", { className: "kpi-grid live-kpi", role: "group", "aria-label": "Агрегаты окна" }, /* @__PURE__ */ import_react9.default.createElement(Kpi, { label: "замеров", value: formatNumber(data.measurements.count), foot: "measurements.count" }), /* @__PURE__ */ import_react9.default.createElement(Kpi, { label: "минут замеров", value: formatNumber(data.measurements.totalMin), unit: "мин", foot: "measurements.totalMin" }), /* @__PURE__ */ import_react9.default.createElement(Kpi, { label: "средний замер", value: formatNumber(averageMeasurement(data.measurements)), unit: "мин", foot: "totalMin / count" }), /* @__PURE__ */ import_react9.default.createElement(Kpi, { label: "карточек", value: distributionTotal(data.cardsByColumn), foot: "cards.byColumn" }), /* @__PURE__ */ import_react9.default.createElement(Kpi, { label: "событий", value: distributionTotal(data.eventsByKind), foot: "events.byKind" })), /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "Окно: ", formatWindow(data.window)), /* @__PURE__ */ import_react9.default.createElement("div", { className: "live-tables" }, /* @__PURE__ */ import_react9.default.createElement(DistributionTable, { title: "Карточки по колонкам", entries: data.cardsByColumn }), /* @__PURE__ */ import_react9.default.createElement(DistributionTable, { title: "Карточки по статусам", entries: data.cardsByStatus }), /* @__PURE__ */ import_react9.default.createElement(DistributionTable, { title: "События по видам", entries: data.eventsByKind })), /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "Строки итераций, калибровка и start_lag приходят тем же ответом /metrics; эксперименты - GET /experiments."));
}
function LiveReport({ state, onReload }) {
  return /* @__PURE__ */ import_react9.default.createElement("section", { className: "metric-card live-metrics", "aria-label": "Живой отчёт metrics-report" }, /* @__PURE__ */ import_react9.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react9.default.createElement("h3", null, "Живой отчёт metrics-report"), /* @__PURE__ */ import_react9.default.createElement("span", { className: "metric-sub" }, "GET /metrics · агрегаты metric_show"), /* @__PURE__ */ import_react9.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: onReload,
      disabled: state.status === "loading"
    },
    /* @__PURE__ */ import_react9.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }),
    "Обновить"
  )), /* @__PURE__ */ import_react9.default.createElement("div", { className: "orch-states metrics-state" }, /* @__PURE__ */ import_react9.default.createElement(
    StateView,
    {
      state,
      skeleton: "table",
      onRetry: onReload,
      empty: {
        title: "Данных за окно нет",
        text: "metric_show вернул пустые агрегаты: карточек, событий и замеров за период нет."
      }
    },
    (data) => /* @__PURE__ */ import_react9.default.createElement(LiveBody, { data })
  )));
}
function Spark({ values, label: label3 }) {
  const max = Math.max(...values, 1);
  const series = values.length === 1 ? [values[0], values[0]] : values;
  const points = series.map((value, index) => {
    const x = index / (series.length - 1) * 100;
    const y = 40 - value / max * 38;
    return Math.round(x * 10) / 10 + "," + Math.round(y * 10) / 10;
  }).join(" ");
  return /* @__PURE__ */ import_react9.default.createElement("svg", { viewBox: "0 0 100 40", preserveAspectRatio: "none", role: "img", "aria-label": label3, style: { width: "100%", height: 72 } }, /* @__PURE__ */ import_react9.default.createElement("polyline", { points, fill: "none", stroke: "currentColor", strokeWidth: "1.5", vectorEffect: "non-scaling-stroke" }));
}
function CycleTimeBody({ rows }) {
  const values = rows.map(durationOf).filter((value) => value !== null);
  if (!values.length) return /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { empty: true, what: "нет строк итераций для графика" });
  return /* @__PURE__ */ import_react9.default.createElement(import_react9.default.Fragment, null, /* @__PURE__ */ import_react9.default.createElement(Spark, { values, label: "Цикл-тайм итераций, мин: " + values.join(", ") }), /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "медиана ", formatNumber(median(values)), " мин · последняя ", formatNumber(values.at(-1)), " мин"));
}
function ErrorBody({ pairs }) {
  const items = COMPLEXITIES.map((complexity) => {
    const errors = pairs.filter((pair) => finiteOrNull(pair.complexity) === complexity).map((pair) => Math.abs(finiteOrNull(pair.errorPct) ?? NaN)).filter((value) => Number.isFinite(value));
    return { complexity, n: errors.length, value: median(errors) };
  }).filter((item) => item.n > 0);
  if (!items.length) return /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { empty: true, what: "нет пар оценка→факт по C" });
  return /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, items.map((item) => "C" + item.complexity + " " + formatNumber(item.value) + "% (n=" + item.n + ")").join(" · "));
}
function IterationTable({ rows, pairs }) {
  const pairByCard = new Map(pairs.map((pair) => [pair.card, pair]));
  const last = rows.slice(-20).reverse();
  if (!last.length) return /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { empty: true, what: "журнал итераций store пуст: строк нет" });
  return /* @__PURE__ */ import_react9.default.createElement("div", { className: "table-scroll live-table-scroll" }, /* @__PURE__ */ import_react9.default.createElement("table", { className: "iter-table live-table", "aria-label": "Последние 20 итераций" }, /* @__PURE__ */ import_react9.default.createElement("thead", null, /* @__PURE__ */ import_react9.default.createElement("tr", null, /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col" }, "id"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col" }, "C"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col", className: "ta-r" }, "оценка"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col", className: "ta-r" }, "факт"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col", className: "ta-r" }, "Δ%"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col", className: "ta-r" }, "объём"), /* @__PURE__ */ import_react9.default.createElement("th", { scope: "col" }, "модель"))), /* @__PURE__ */ import_react9.default.createElement("tbody", null, last.map((row) => {
    const pair = pairByCard.get(row.card);
    const errorPct = finiteOrNull(pair?.errorPct);
    return /* @__PURE__ */ import_react9.default.createElement("tr", { key: row.card + ":" + (row.iteration ?? row.date) }, /* @__PURE__ */ import_react9.default.createElement("td", { className: "model" }, row.card), /* @__PURE__ */ import_react9.default.createElement("td", null, finiteOrNull(pair?.complexity) === null ? "—" : "C" + pair.complexity), /* @__PURE__ */ import_react9.default.createElement("td", { className: "ta-r" }, formatNumber(finiteOrNull(pair?.estimate))), /* @__PURE__ */ import_react9.default.createElement("td", { className: "ta-r" }, formatNumber(finiteOrNull(pair?.fact))), /* @__PURE__ */ import_react9.default.createElement("td", { className: "ta-r" }, errorPct === null ? "—" : (errorPct > 0 ? "+" : "") + formatNumber(errorPct) + "%"), /* @__PURE__ */ import_react9.default.createElement("td", { className: "ta-r" }, formatNumber(finiteOrNull(row.files)), "/", formatNumber(finiteOrNull(row.lines))), /* @__PURE__ */ import_react9.default.createElement("td", { className: "model" }, row.model ?? "—"));
  }))));
}
function StartLagBody({ samples }) {
  const lags = samples.map((sample) => finiteOrNull(sample.startLagMin)).filter((value) => value !== null);
  const works = samples.map((sample) => finiteOrNull(sample.workMin)).filter((value) => value !== null);
  if (!samples.length) return /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { empty: true, what: "нет карточек с входом в работу и замером" });
  return /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "start_lag ", formatNumber(median(lags)), " · работа ", formatNumber(median(works)), " · n=", samples.length);
}
function CalibrationBody({ calibration }) {
  const groups = calibration.groups.slice(0, 6);
  const quality = calibration.quality;
  const active = calibration.active ?? [];
  return /* @__PURE__ */ import_react9.default.createElement(import_react9.default.Fragment, null, groups.length ? groups.map((group) => /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note", key: group.key ?? group.model + group.complexity }, group.model ?? "модель не указана", " · ", finiteOrNull(group.complexity) === null ? "C?" : "C" + group.complexity, " · n=", formatNumber(finiteOrNull(group.n)), " · k=", formatNumber(finiteOrNull(group.k)), " · P80=", formatNumber(finiteOrNull(group.q80)), " · доверие: ", textOrNull(group.trust) ?? "—")) : /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { empty: true, what: calibration.n > 0 ? "нет групп с C" : "нет пар оценка→факт" }), /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "глобальный k ", formatNumber(calibration.global), " · пар ", calibration.n, calibration.period ? " · " + calibration.period : ""), quality && quality.n > 0 ? /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "бэктест n=", quality.n, ": MedAPE ", formatNumber(quality.medApe), "% · ±30% ", formatNumber(quality.shareWithin30), "% · bias ", formatNumber(quality.biasMedian), "% · [P10;P90] ", formatNumber(quality.coverage80), "% · P80 ", formatNumber(quality.coverageP80), "%") : /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note" }, "бэктест: нет данных (нужно ≥11 пар)"), active.map((card) => /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note", key: "active-" + card.card }, card.card, " C", formatNumber(card.complexity), ": P50 ", formatNumber(finiteOrNull(card.p50)), " · P80 ", formatNumber(finiteOrNull(card.p80)), " · [", formatNumber(finiteOrNull(card.p10)), ";", formatNumber(finiteOrNull(card.p90)), "] · ", textOrNull(card.trust) ?? "нет данных", " (n=", formatNumber(finiteOrNull(card.n)), ")")));
}
function ExperimentsSection({ transport }) {
  const state = useExperiments(transport);
  const running = state.data?.experiments.filter((experiment) => experiment.status === "running") ?? [];
  const decisions = (state.data?.history ?? []).filter((entry) => entry.kind === "stop" || entry.kind === "decision").slice(-4).reverse();
  const count = state.status === "ready" ? running.length + " идут" : state.status === "not-connected" ? NOT_CONNECTED2 : "загрузка";
  return /* @__PURE__ */ import_react9.default.createElement("section", { className: "exp-section", "aria-label": "Эксперименты" }, /* @__PURE__ */ import_react9.default.createElement("div", { className: "exp-head" }, /* @__PURE__ */ import_react9.default.createElement("div", null, /* @__PURE__ */ import_react9.default.createElement("h2", null, "Эксперименты"), /* @__PURE__ */ import_react9.default.createElement("p", { className: "exp-sub" }, "Идущие, последние решения и бюджет ошибок")), /* @__PURE__ */ import_react9.default.createElement("span", { className: "exp-count" }, count)), state.status === "not-connected" ? /* @__PURE__ */ import_react9.default.createElement(NotConnected2, { what: "у панели нет роута экспериментов" }) : null, state.status === "error" ? /* @__PURE__ */ import_react9.default.createElement("p", { className: "feed-hint", role: "alert" }, state.error.message) : null, state.status === "ready" && !running.length && !decisions.length ? /* @__PURE__ */ import_react9.default.createElement("p", { className: "feed-hint", role: "status" }, "Экспериментов нет: журнал петли пуст.") : null, running.map((experiment) => /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note", key: experiment.id }, experiment.ruleId, " · ", STATUS_LABELS3[experiment.status], " · с ", isoMinute(experiment.startedAt))), decisions.map((entry) => /* @__PURE__ */ import_react9.default.createElement("p", { className: "live-note", key: entry.id }, entry.text)));
}
function MetricsScreen({ transport }) {
  const api = (0, import_react10.useMemo)(() => transport ?? createTransport(), [transport]);
  const [days, setDays] = (0, import_react10.useState)(PERIOD_DAYS[0]);
  const [state, reload] = useMetrics(api, days);
  const data = state.data ?? state.lastData ?? EMPTY_DATA;
  return /* @__PURE__ */ import_react9.default.createElement("section", { className: "surface-panel orch-metrics", "aria-label": "Метрики проекта" }, /* @__PURE__ */ import_react9.default.createElement("style", null, metrics_css_default), /* @__PURE__ */ import_react9.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react9.default.createElement("div", { className: "dash" }, /* @__PURE__ */ import_react9.default.createElement("div", { className: "dash-head" }, /* @__PURE__ */ import_react9.default.createElement("div", null, /* @__PURE__ */ import_react9.default.createElement("h1", null, "Метрики"), /* @__PURE__ */ import_react9.default.createElement("p", { className: "dash-sub" }, "meal-provisioning · окно ", days, " дней · агрегаты metric_show")), /* @__PURE__ */ import_react9.default.createElement("div", { className: "seg", role: "group", "aria-label": "Период метрик" }, PERIOD_DAYS.map((value) => /* @__PURE__ */ import_react9.default.createElement(
    "button",
    {
      key: value,
      type: "button",
      className: days === value ? "is-active" : void 0,
      "aria-pressed": days === value,
      onClick: () => setDays(value)
    },
    value,
    " дней"
  )))), /* @__PURE__ */ import_react9.default.createElement("div", { className: "kpi-grid", "aria-label": "Ключевые метрики" }, kpiCards(data).map((card) => /* @__PURE__ */ import_react9.default.createElement(Kpi, { key: card.label, label: card.label, value: card.value, unit: card.unit, foot: card.foot }))), /* @__PURE__ */ import_react9.default.createElement(LiveReport, { state, onReload: reload }), /* @__PURE__ */ import_react9.default.createElement("div", { className: "charts-row" }, /* @__PURE__ */ import_react9.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react9.default.createElement(MetricHead, { title: "Цикл-тайм по итерациям", sub: "мин · цель 30" }), /* @__PURE__ */ import_react9.default.createElement(CycleTimeBody, { rows: data.iterations })), /* @__PURE__ */ import_react9.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react9.default.createElement(MetricHead, { title: "Ошибка по C", sub: "ошибка, %" }), /* @__PURE__ */ import_react9.default.createElement(ErrorBody, { pairs: data.calibration.pairs }))), /* @__PURE__ */ import_react9.default.createElement("div", { className: "bottom-row" }, /* @__PURE__ */ import_react9.default.createElement("article", { className: "metric-card table-card" }, /* @__PURE__ */ import_react9.default.createElement(MetricHead, { title: "Последние 20 итераций", sub: "store · " + data.iterations.length + " строк в окне" }), /* @__PURE__ */ import_react9.default.createElement(IterationTable, { rows: data.iterations, pairs: data.calibration.pairs })), /* @__PURE__ */ import_react9.default.createElement("div", { className: "bottom-side" }, /* @__PURE__ */ import_react9.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react9.default.createElement(MetricHead, { title: "start_lag vs работа", sub: "медиана, мин" }), /* @__PURE__ */ import_react9.default.createElement(StartLagBody, { samples: data.startLag })), /* @__PURE__ */ import_react9.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react9.default.createElement(MetricHead, { title: "Калибровка", sub: "k по модели × C" }), /* @__PURE__ */ import_react9.default.createElement(CalibrationBody, { calibration: data.calibration })))), /* @__PURE__ */ import_react9.default.createElement(ExperimentsSection, { transport: api })));
}

// client-src/screens/journal.jsx
var import_react11 = __toESM(require("react"), 1);
var import_react12 = require("react");

// client-src/styles/journal-css.js
var journal_css_default = `/* S5 · Журнал событий - стили страницы 05-journal макета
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
  .j-types-field { flex: 1 1 320px; width: auto; }
  .j-types { flex-wrap: wrap; height: auto; min-height: 32px; }
  .j-types-empty { color: var(--text-muted); font-size: var(--fs-small); }

  @media (max-width: 1100px) {
    .journal-filters .field { width: 140px; }
    .j-row { grid-template-columns: 28px minmax(0, 1fr) 68px 58px 84px 40px; gap: 8px; }
  }
}`;

// client-src/screens/journal.jsx
var JOURNAL_PAGE_SIZE = 50;
var MAX_PAGES = 100;
var WINDOW_SIZE = 20;
var POLL_INTERVAL_MS = 5e3;
var ALL = "all";
var EMPTY_FILTERS2 = Object.freeze({ types: [], card: ALL, actor: ALL, from: "", to: "", search: "" });
function isObject2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseJournalEvent(value) {
  if (!isObject2(value)) throw new ToolError("MALFORMED", "Событие журнала - не объект");
  const { id, ts, kind, agent, actor, arm, cardId, payload } = value;
  if (typeof id !== "number" || !Number.isFinite(id)) throw new ToolError("MALFORMED", "У события журнала нет числового id");
  if (typeof ts !== "string" || !ts) throw new ToolError("MALFORMED", "У события " + id + " нет времени ts");
  if (typeof kind !== "string" || !kind) throw new ToolError("MALFORMED", "У события " + id + " нет типа kind");
  return {
    id,
    ts,
    type: kind,
    actor: typeof agent === "string" && agent ? agent : typeof actor === "string" && actor ? actor : "system",
    arm: arm === 0 || arm === 1 ? arm : null,
    cardId: typeof cardId === "string" && cardId ? cardId : null,
    payload: isObject2(payload) ? payload : {}
  };
}
function sortNewestFirst(events) {
  return [...events].sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id);
}
function dedupeById2(events) {
  const seen = /* @__PURE__ */ new Set();
  return events.filter((event) => seen.has(event.id) ? false : seen.add(event.id));
}
var JOURNAL_TYPES = Object.freeze([
  Object.freeze({ id: "transition", label: "Переход", icon: "i-arrow-right", tone: "is-accent" }),
  Object.freeze({ id: "measure", label: "Замер", icon: "i-clock", tone: "" }),
  Object.freeze({ id: "commit", label: "Коммит", icon: "i-commit", tone: "is-accent" }),
  Object.freeze({ id: "ci", label: "CI", icon: "i-check", tone: "is-success" }),
  Object.freeze({ id: "comment", label: "Комментарий", icon: "i-message", tone: "is-warning" }),
  Object.freeze({ id: "create", label: "Создание", icon: "i-plus", tone: "is-accent" })
]);
var FALLBACK_TYPE = Object.freeze({ label: "Событие", icon: "i-arrow-right", tone: "" });
function typeInfo(type) {
  return JOURNAL_TYPES.find((info) => info.id === type) ?? { id: type, ...FALLBACK_TYPE, label: type };
}
function eventTitle(event) {
  const text = event.payload.text ?? event.payload.message;
  if (typeof text === "string" && text.trim()) return text;
  const info = typeInfo(event.type);
  const details = Object.entries(event.payload).map(([key, value]) => key + ": " + (typeof value === "string" ? value : JSON.stringify(value))).join(", ");
  return details ? info.label + " · " + details : info.label;
}
var MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
function dayKey(ts) {
  return ts.slice(0, 10);
}
function localDayKey(date = /* @__PURE__ */ new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}
function dayLabel(day, today) {
  const date = /* @__PURE__ */ new Date(day + "T00:00:00Z");
  const now = /* @__PURE__ */ new Date(today + "T00:00:00Z");
  const diff = Math.round((now.getTime() - date.getTime()) / 864e5);
  if (diff === 0) return "Сегодня";
  if (diff === 1) return "Вчера";
  return date.getUTCDate() + " " + MONTHS[date.getUTCMonth()];
}
function timeLabel(ts) {
  return ts.slice(11, 16);
}
function groupByDay(events) {
  const groups = /* @__PURE__ */ new Map();
  for (const event of sortNewestFirst(events)) {
    const key = dayKey(event.ts);
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, events: list }));
}
function filterJournalEvents(events, filters) {
  const search = filters.search.trim().toLowerCase();
  return events.filter((event) => {
    if (filters.types.length && !filters.types.includes(event.type)) return false;
    if (filters.card !== ALL && event.cardId !== filters.card) return false;
    if (filters.actor !== ALL && event.actor !== filters.actor) return false;
    const day = dayKey(event.ts);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (!search) return true;
    const haystack = [event.type, event.actor, event.cardId ?? "", JSON.stringify(event.payload)].join(" ").toLowerCase();
    return haystack.includes(search);
  });
}
function hasJournalFilters(filters) {
  return filters.types.length > 0 || filters.card !== ALL || filters.actor !== ALL || filters.from !== "" || filters.to !== "" || filters.search.trim() !== "";
}
function pageByCursor(events, cursor, limit) {
  const size = Math.max(1, Math.floor(limit));
  const index = cursor === null ? -1 : events.findIndex((event) => event.id === cursor);
  const shownBefore = index + 1;
  const end = Math.min(events.length, Math.max(size, shownBefore + size));
  const shown = events.slice(0, end);
  return {
    events: shown,
    nextCursor: end < events.length ? shown[shown.length - 1]?.id ?? null : null,
    total: events.length
  };
}
async function loadJournalEvents(transport, options = {}) {
  const pageSize = Math.max(1, Math.floor(options.pageSize ?? JOURNAL_PAGE_SIZE));
  const maxPages = Math.max(1, Math.floor(options.maxPages ?? MAX_PAGES));
  const events = [];
  let since;
  let cursor = 0;
  for (let page = 0; page < maxPages; page += 1) {
    const response = await transport.journal({ ...since === void 0 ? {} : { since }, limit: pageSize });
    if (!Array.isArray(response?.events)) throw new ToolError("MALFORMED", "Ответ журнала без списка events");
    const batch = response.events.map(parseJournalEvent);
    events.push(...batch);
    if (typeof response.cursor === "number") cursor = response.cursor;
    if (batch.length < pageSize) return { events, cursor, complete: true };
    const last = batch[batch.length - 1];
    if (since !== void 0 && last.id <= since) throw new ToolError("MALFORMED", "Журнал не двигает курсор since");
    since = last.id;
    cursor = last.id;
  }
  return { events, cursor, complete: false };
}
async function readJournalTail(transport, since) {
  const response = await transport.journal({ since, limit: JOURNAL_PAGE_SIZE });
  if (!Array.isArray(response?.events)) throw new ToolError("MALFORMED", "Ответ журнала без списка events");
  return response.events.map(parseJournalEvent);
}
function describeError5(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Журнал не подключён",
      message,
      hint: "У инструмента journal нет роута панели: проверьте, что плагин оркестратора загружен."
    };
  }
  return { title: "Не удалось загрузить журнал", message };
}
function useJournalFeed(transport) {
  const [state, setState] = (0, import_react12.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react12.useState)(0);
  const reload = (0, import_react12.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react12.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    loadJournalEvents(transport).then((feed) => {
      if (!alive) return;
      setState(feed.events.length ? { status: "ready", data: feed } : { status: "empty", data: feed });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError5(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function TypeFilter({ options, selected, onToggle }) {
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "field j-types-field" }, /* @__PURE__ */ import_react11.default.createElement("span", { className: "field-label" }, "Типы событий"), /* @__PURE__ */ import_react11.default.createElement("div", { className: "seg j-types", role: "group", "aria-label": "Типы событий" }, options.length === 0 ? /* @__PURE__ */ import_react11.default.createElement("span", { className: "j-types-empty" }, "нет событий") : null, options.map((type) => {
    const info = typeInfo(type);
    const on = selected.includes(type);
    return /* @__PURE__ */ import_react11.default.createElement("button", { key: type, type: "button", className: on ? "is-active" : void 0, "aria-pressed": on, onClick: () => onToggle(type) }, info.label);
  })));
}
function SelectFilter({ id, label: label3, allLabel, value, options, onChange }) {
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react11.default.createElement("label", { className: "field-label", htmlFor: id }, label3), /* @__PURE__ */ import_react11.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react11.default.createElement("select", { className: "select", id, value, onChange: (event) => onChange(event.target.value) }, /* @__PURE__ */ import_react11.default.createElement("option", { value: ALL }, allLabel), options.map((option) => /* @__PURE__ */ import_react11.default.createElement("option", { key: option, value: option }, option))), /* @__PURE__ */ import_react11.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })));
}
function DateFilter({ id, label: label3, value, onChange }) {
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react11.default.createElement("label", { className: "field-label", htmlFor: id }, label3), /* @__PURE__ */ import_react11.default.createElement("input", { className: "input", type: "date", id, value, onChange: (event) => onChange(event.target.value) }));
}
function SearchFilter({ value, onChange }) {
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "field field-search" }, /* @__PURE__ */ import_react11.default.createElement("label", { className: "field-label", htmlFor: "j-search" }, "Поиск"), /* @__PURE__ */ import_react11.default.createElement("div", { className: "search" }, /* @__PURE__ */ import_react11.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react11.default.createElement(
    "input",
    {
      className: "input",
      type: "search",
      id: "j-search",
      placeholder: "Поиск по типу, агенту, тексту…",
      value,
      onChange: (event) => onChange(event.target.value)
    }
  ), value ? /* @__PURE__ */ import_react11.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => onChange("") }, /* @__PURE__ */ import_react11.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null));
}
function Filters({ model }) {
  const { filters, typeOptions, actorOptions, cardOptions, onPatch, onToggleType } = model;
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "journal-filters" }, /* @__PURE__ */ import_react11.default.createElement(TypeFilter, { options: typeOptions, selected: filters.types, onToggle: onToggleType }), /* @__PURE__ */ import_react11.default.createElement(SelectFilter, { id: "j-card", label: "Карточка", allLabel: "Все карточки", value: filters.card, options: cardOptions, onChange: (value) => onPatch("card", value) }), /* @__PURE__ */ import_react11.default.createElement(SelectFilter, { id: "j-actor", label: "Агент", allLabel: "Все агенты", value: filters.actor, options: actorOptions, onChange: (value) => onPatch("actor", value) }), /* @__PURE__ */ import_react11.default.createElement(DateFilter, { id: "j-from", label: "С даты", value: filters.from, onChange: (value) => onPatch("from", value) }), /* @__PURE__ */ import_react11.default.createElement(DateFilter, { id: "j-to", label: "По дату", value: filters.to, onChange: (value) => onPatch("to", value) }), /* @__PURE__ */ import_react11.default.createElement(SearchFilter, { value: filters.search, onChange: (value) => onPatch("search", value) }));
}
function LiveBar({ model }) {
  const { live, pending, error, onToggle, onFlush } = model;
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "journal-live" + (live ? "" : " is-paused") + (error ? " is-down" : ""), "aria-label": "Живая лента" }, /* @__PURE__ */ import_react11.default.createElement("span", { className: "live-status", title: error ?? void 0 }, /* @__PURE__ */ import_react11.default.createElement("span", { className: "live-dot", "aria-hidden": "true" }), error ? "нет связи" : live ? "live" : "пауза"), /* @__PURE__ */ import_react11.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", "aria-pressed": !live, onClick: onToggle }, /* @__PURE__ */ import_react11.default.createElement("i", { className: "i " + (live ? "i-pause" : "i-play"), "aria-hidden": "true" }), live ? "Пауза" : "Продолжить"), pending.length ? /* @__PURE__ */ import_react11.default.createElement("button", { className: "btn btn-ghost btn-sm j-new", type: "button", onClick: onFlush }, "+", pending.length, " новых") : null);
}
function JournalRow({ event, onOpenCard }) {
  const info = typeInfo(event.type);
  return /* @__PURE__ */ import_react11.default.createElement("li", { className: "j-row" }, /* @__PURE__ */ import_react11.default.createElement("span", { className: "j-icon" + (info.tone ? " " + info.tone : ""), "aria-hidden": "true" }, /* @__PURE__ */ import_react11.default.createElement("i", { className: "i " + info.icon })), /* @__PURE__ */ import_react11.default.createElement("p", { className: "j-text" }, eventTitle(event)), event.cardId ? /* @__PURE__ */ import_react11.default.createElement("button", { className: "j-card", type: "button", onClick: () => onOpenCard(event.cardId) }, event.cardId) : /* @__PURE__ */ import_react11.default.createElement("span", { className: "j-card j-card-none" }, "-"), /* @__PURE__ */ import_react11.default.createElement("span", { className: "j-actor" }, event.actor), /* @__PURE__ */ import_react11.default.createElement("span", { className: "j-agent" }, info.label, event.arm === null ? "" : " · arm " + event.arm), /* @__PURE__ */ import_react11.default.createElement("time", { className: "j-time", dateTime: event.ts }, timeLabel(event.ts)));
}
function JournalFeed({ model }) {
  const { state, page, groups, filtered, filters, today, incomplete, onRetry, onReset, onLoadOlder, onOpenCard, scrollRef, onScroll } = model;
  return /* @__PURE__ */ import_react11.default.createElement("div", { className: "journal-scroll", "aria-label": "Лента событий", ref: scrollRef, onScroll }, /* @__PURE__ */ import_react11.default.createElement("div", { className: "orch-states" }, /* @__PURE__ */ import_react11.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react11.default.createElement(
    StateView,
    {
      state,
      onRetry,
      skeleton: "list",
      empty: { title: "Журнал пуст", text: "Плагин ещё не записал ни одного события." }
    },
    () => filtered.length ? /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, groups.map((group) => /* @__PURE__ */ import_react11.default.createElement("div", { key: group.day }, /* @__PURE__ */ import_react11.default.createElement("div", { className: "day-head" }, /* @__PURE__ */ import_react11.default.createElement("h2", null, dayLabel(group.day, today)), /* @__PURE__ */ import_react11.default.createElement("span", null, group.events.length, " событий")), /* @__PURE__ */ import_react11.default.createElement("ol", null, group.events.map((event) => /* @__PURE__ */ import_react11.default.createElement(JournalRow, { key: event.id, event, onOpenCard }))))), /* @__PURE__ */ import_react11.default.createElement("div", { className: "feed-more" }, /* @__PURE__ */ import_react11.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: onLoadOlder, disabled: page.nextCursor === null }, page.nextCursor === null ? "Старых событий нет" : "Показать ещё"), /* @__PURE__ */ import_react11.default.createElement("span", { className: "feed-count" }, "Показано ", page.events.length, " из ", page.total, incomplete ? " · загружено не всё" : ""))) : /* @__PURE__ */ import_react11.default.createElement("div", { className: "empty-found" }, /* @__PURE__ */ import_react11.default.createElement("p", { className: "feed-hint" }, "Нет событий по фильтру."), hasJournalFilters(filters) ? /* @__PURE__ */ import_react11.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onReset }, "Сбросить фильтры") : null)
  )));
}
function JournalView({
  transport: provided,
  today = localDayKey(),
  windowSize = WINDOW_SIZE,
  pollIntervalMs = POLL_INTERVAL_MS
}) {
  const transport = (0, import_react12.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useJournalFeed(transport);
  const [filters, setFilters] = (0, import_react12.useState)(EMPTY_FILTERS2);
  const [liveEvents, setLiveEvents] = (0, import_react12.useState)([]);
  const [pending, setPending] = (0, import_react12.useState)([]);
  const [live, setLive] = (0, import_react12.useState)(true);
  const [liveError, setLiveError] = (0, import_react12.useState)(null);
  const [shownCursor, setShownCursor] = (0, import_react12.useState)(null);
  const [openCardId, setOpenCardId] = (0, import_react12.useState)(null);
  const scrollRef = (0, import_react12.useRef)(null);
  const loaded = state.data?.events ?? state.lastData?.events ?? [];
  const incomplete = state.data?.complete === false || state.lastData?.complete === false;
  const events = (0, import_react12.useMemo)(() => sortNewestFirst(dedupeById2([...liveEvents, ...loaded])), [liveEvents, loaded]);
  const typeOptions = (0, import_react12.useMemo)(() => {
    const present = new Set(events.map((event) => event.type));
    const known2 = JOURNAL_TYPES.map((info) => info.id).filter((id) => present.has(id));
    const rest = [...present].filter((id) => !known2.includes(id)).sort();
    const selected = filters.types.filter((id) => !present.has(id));
    return [...known2, ...rest, ...selected];
  }, [events, filters.types]);
  const actorOptions = (0, import_react12.useMemo)(() => {
    const options = new Set(events.map((event) => event.actor));
    if (filters.actor !== ALL) options.add(filters.actor);
    return [...options].sort();
  }, [events, filters.actor]);
  const cardOptions = (0, import_react12.useMemo)(() => {
    const options = new Set(events.map((event) => event.cardId).filter((id) => id !== null));
    if (filters.card !== ALL) options.add(filters.card);
    return [...options].sort();
  }, [events, filters.card]);
  const filtered = (0, import_react12.useMemo)(() => filterJournalEvents(events, filters), [events, filters]);
  const page = (0, import_react12.useMemo)(() => pageByCursor(filtered, shownCursor, windowSize), [filtered, shownCursor, windowSize]);
  const groups = (0, import_react12.useMemo)(() => groupByDay(page.events), [page.events]);
  (0, import_react12.useEffect)(() => {
    setShownCursor(null);
  }, [filters]);
  const lastIdRef = (0, import_react12.useRef)(0);
  const knownMax = [...events, ...pending].reduce((max, event) => Math.max(max, event.id), 0);
  lastIdRef.current = Math.max(lastIdRef.current, knownMax);
  const liveRef = (0, import_react12.useRef)(live);
  liveRef.current = live;
  const pollBusy = (0, import_react12.useRef)(false);
  const pollable = state.status === "ready" || state.status === "empty";
  (0, import_react12.useEffect)(() => {
    if (!pollable) return void 0;
    const timer = setInterval(async () => {
      if (pollBusy.current) return;
      pollBusy.current = true;
      try {
        const fresh = await readJournalTail(transport, lastIdRef.current);
        setLiveError(null);
        if (!fresh.length) return;
        lastIdRef.current = Math.max(lastIdRef.current, ...fresh.map((event) => event.id));
        if (liveRef.current) setLiveEvents((prev) => [...fresh, ...prev]);
        else setPending((prev) => [...fresh, ...prev]);
      } catch (cause) {
        setLiveError(cause?.message ?? String(cause));
      } finally {
        pollBusy.current = false;
      }
    }, pollIntervalMs);
    return () => clearInterval(timer);
  }, [transport, pollIntervalMs, pollable]);
  const patchFilter = (0, import_react12.useCallback)((key, value) => setFilters((prev) => ({ ...prev, [key]: value })), []);
  const toggleType = (0, import_react12.useCallback)((type) => setFilters((prev) => ({
    ...prev,
    types: prev.types.includes(type) ? prev.types.filter((item) => item !== type) : [...prev.types, type]
  })), []);
  const resetFilters = (0, import_react12.useCallback)(() => setFilters(EMPTY_FILTERS2), []);
  const flushPending = (0, import_react12.useCallback)(() => {
    setLiveEvents((prev) => [...pending, ...prev]);
    setPending([]);
  }, [pending]);
  const toggleLive = (0, import_react12.useCallback)(() => {
    if (!live) flushPending();
    setLive((value) => !value);
  }, [live, flushPending]);
  const loadOlder = (0, import_react12.useCallback)(() => {
    if (page.nextCursor !== null) setShownCursor(page.nextCursor);
  }, [page.nextCursor]);
  const onScroll = (0, import_react12.useCallback)(() => {
    const element = scrollRef.current;
    if (element && element.scrollTop <= 8 && page.nextCursor !== null) setShownCursor(page.nextCursor);
  }, [page.nextCursor]);
  const feedState = state.status === "empty" && events.length ? { status: "ready" } : state;
  return /* @__PURE__ */ import_react11.default.createElement(import_react11.default.Fragment, null, /* @__PURE__ */ import_react11.default.createElement("section", { className: "surface-panel journal orch-journal", "aria-label": "Журнал событий оркестратора" }, /* @__PURE__ */ import_react11.default.createElement("style", null, journal_css_default), /* @__PURE__ */ import_react11.default.createElement(Filters, { model: { filters, typeOptions, actorOptions, cardOptions, onPatch: patchFilter, onToggleType: toggleType } }), /* @__PURE__ */ import_react11.default.createElement(LiveBar, { model: { live, pending, error: liveError, onToggle: toggleLive, onFlush: flushPending } }), /* @__PURE__ */ import_react11.default.createElement(JournalFeed, { model: {
    state: feedState,
    incomplete,
    page,
    groups,
    filtered,
    filters,
    today,
    onRetry: reload,
    onReset: resetFilters,
    onLoadOlder: loadOlder,
    onOpenCard: setOpenCardId,
    scrollRef,
    onScroll
  } })), openCardId ? /* @__PURE__ */ import_react11.default.createElement(CardDrawer, { cardId: openCardId, transport, onClose: () => setOpenCardId(null), onOpenCard: setOpenCardId }) : null);
}
var Component3 = JournalView;

// client-src/screens/sidebar.jsx
var import_react13 = __toESM(require("react"), 1);
var import_react14 = require("react");

// client-src/styles/sidebar-css.js
var sidebar_css_default = `@scope (.orch-sb) {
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
@keyframes sb-blocked-glow { 0%, 100% { box-shadow: 0 0 8px color-mix(in srgb, var(--danger) 8%, transparent); } 50% { box-shadow: 0 0 15px color-mix(in srgb, var(--danger) 18%, transparent); } }`;

// client-src/screens/sidebar.jsx
var TRIAGE_TITLE = "triage";
var FINISHED_TITLES = Object.freeze(["done", "archive"]);
var NOT_CONNECTED_TITLE2 = "Не подключено: у панели нет роута для этого действия";
var ICON_PATHS = {
  expand: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4" }),
  chevRight: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M6 3l5 5-5 5" }),
  chevLeft: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M10 3L5 8l5 5" }),
  plus: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M8 2v12M2 8h12" }),
  x: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M3 3l10 10M13 3L3 13" }),
  board: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("rect", { x: "2", y: "3", width: "12", height: "10", rx: "1.5" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M2 6h12M6 6v7M10 6v7" })),
  inbox: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("path", { d: "M2 9h3l1 2h4l1-2h3" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M3 3h10l1 6v4H2V9l1-6z" })),
  user: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("circle", { cx: "8", cy: "5.5", r: "2.5" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M3 13c0-2.5 2.2-4 5-4s5 1.5 5 4" })),
  stop: /* @__PURE__ */ import_react13.default.createElement("rect", { x: "4", y: "4", width: "8", height: "8", rx: "1.5" }),
  refresh: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.61-3.89" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M13.5 2.5V5H11" })),
  pause: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M6 4v8M10 4v8" }),
  lock: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("rect", { x: "3.5", y: "7", width: "9", height: "6.5", rx: "1.5" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M5.5 7V5a2.5 2.5 0 0 1 5 0v2" })),
  clock: /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("circle", { cx: "8", cy: "8", r: "5.5" }), /* @__PURE__ */ import_react13.default.createElement("path", { d: "M8 5v3.3l2 1.3" })),
  check: /* @__PURE__ */ import_react13.default.createElement("path", { d: "M3.5 8.5l3 3 6-7" })
};
var STATUS_ICONS = Object.freeze({ running: "refresh", suspended: "pause", blocked: "lock", waiting: "clock", done: "check", failed: "x" });
function Icon2({ name }) {
  return /* @__PURE__ */ import_react13.default.createElement("svg", { className: "sb-icon", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" }, ICON_PATHS[name]);
}
function columnByTitle(columns, title) {
  return columns.find((column) => String(column.title).trim().toLowerCase() === title) ?? null;
}
function modelKey(value) {
  return String(value ?? "").toLowerCase().split("/").pop().replace(/[^a-z0-9]+/g, "");
}
function shortModelName(value) {
  const base = String(value ?? "").split("/").pop();
  const words = base.split("-").filter((part) => part && !/^v?\d+(\.\d+)*$/.test(part));
  return words.at(-1) ?? base;
}
function poolOf(settings, cards) {
  const models = Array.isArray(settings?.pool?.models) ? settings.pool.models : [];
  const running = cards.filter((card) => card.status === "running" && card.model);
  const groups = models.map((entry) => {
    const count = Math.max(1, Number(entry.count) || 1);
    const key = modelKey(entry.model);
    const busy = Math.min(count, running.filter((card) => modelKey(card.model) === key).length);
    return { model: String(entry.model ?? ""), name: shortModelName(entry.model), count, busy };
  });
  return {
    groups,
    total: groups.reduce((sum, group) => sum + group.count, 0),
    busy: groups.reduce((sum, group) => sum + group.busy, 0)
  };
}
function activeRelease2(columns, cards) {
  const closed = new Set(FINISHED_TITLES.map((title) => columnByTitle(columns, title)?.id).filter(Boolean));
  const counts = /* @__PURE__ */ new Map();
  for (const card of cards) {
    if (!card.release || closed.has(card.columnId)) continue;
    counts.set(card.release, (counts.get(card.release) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null;
}
function PoolRow({ pool }) {
  return /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-pool", "aria-label": pool.total ? "Пул: занято " + pool.busy + " из " + pool.total : "Пул: нет данных" }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-pool-label" }, pool.total ? "Пул " + pool.busy + "/" + pool.total : "Пул: нет данных"), pool.groups.map((group) => /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-pool-group tip", "data-tip": group.model + " — занято " + group.busy + " из " + group.count, key: group.model }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-pool-name" }, group.name), /* @__PURE__ */ import_react13.default.createElement("span", { className: "pdots", "aria-hidden": "true" }, Array.from({ length: group.count }, (_, index) => /* @__PURE__ */ import_react13.default.createElement("i", { className: "pd" + (index < group.busy ? " on" : ""), key: index }))))));
}
function CardRow({ card }) {
  const status = card.status ?? "waiting";
  return /* @__PURE__ */ import_react13.default.createElement("article", { className: "sb-card", "data-type": card.type ?? "feat", "data-priority": card.priority ?? "P2", "data-status": status, "aria-label": card.id + ": " + card.title }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-top" }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-id" }, card.id), card.priority ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-priority" }, /* @__PURE__ */ import_react13.default.createElement("i", { className: "sb-crit-dot", "aria-hidden": "true" }), card.priority) : null, card.complexity ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-c" }, "C", card.complexity) : null), /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-title" }, card.title), /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-meta" }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-status", "data-status": status, "aria-hidden": "true" }, /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: STATUS_ICONS[status] ?? "clock" })), card.agent ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-agent" }, card.agent) : null, card.tags?.length ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-card-tags" }, card.tags.join(" · ")) : null));
}
function Group({ column, cards }) {
  return /* @__PURE__ */ import_react13.default.createElement("section", { className: "sb-group", "aria-label": column.title }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-group-head" }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-group-name" }, column.title), /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-count" }, cards.length), column.wipLimit != null ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-group-wip" + (cards.length > column.wipLimit ? " is-over" : "") }, cards.length, " / ", column.wipLimit) : null, /* @__PURE__ */ import_react13.default.createElement("button", { className: "sb-icon-btn tip", type: "button", disabled: true, "data-tip": NOT_CONNECTED_TITLE2, "aria-label": "Добавить карточку в " + column.title }, /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: "plus" }))), /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-cards" }, cards.map((card) => /* @__PURE__ */ import_react13.default.createElement(CardRow, { key: card.id, card })), !cards.length ? /* @__PURE__ */ import_react13.default.createElement("p", { className: "sb-empty" }, "Карточек нет") : null));
}
function Strip({ title, count, side, onOpen }) {
  return /* @__PURE__ */ import_react13.default.createElement(
    "button",
    {
      className: "sb-strip" + (side === "left" ? " sb-strip-left" : "") + " tip",
      type: "button",
      "data-strip": String(title).toLowerCase(),
      "data-tip": "Открыть " + title + " — " + count + " карточек",
      "aria-label": "Открыть " + title + ", " + count + " карточек",
      onClick: onOpen
    },
    /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-strip-n" }, count),
    /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-strip-label" }, title),
    /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: side === "left" ? "chevRight" : "chevLeft" })
  );
}
function Flyout({ side, title, count, onClose, children }) {
  return /* @__PURE__ */ import_react13.default.createElement("aside", { className: "sb-flyout sb-flyout-" + side, "aria-label": title }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-head" }, /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-flyout-title" }, title, count != null ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-count" }, count) : null), /* @__PURE__ */ import_react13.default.createElement("button", { className: "sb-icon-btn tip", type: "button", "data-tip": "Свернуть", "aria-label": "Свернуть " + title, onClick: onClose }, /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: "x" }))), children, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-foot" }, /* @__PURE__ */ import_react13.default.createElement("button", { className: "sb-flyout-collapse", type: "button", onClick: onClose }, /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: side === "left" ? "chevLeft" : "chevRight" }), "Свернуть")));
}
function Levers({ settings, onToggle, pending }) {
  const board = settings?.board ?? {};
  const flow = settings?.flow ?? {};
  const items = [
    { id: "mode", icon: "board", title: "Режим", key: "board.mode", value: board.mode === "release" ? "kanban" : "release", on: board.mode !== "release", label: "Режим: " + (board.mode === "release" ? "Релизы" : "Канбан") },
    { id: "intake", icon: "inbox", title: "Приём из Triage", key: "board.intakeOpen", value: !board.intakeOpen, on: Boolean(board.intakeOpen), label: "Приём из Triage: " + (board.intakeOpen ? "открыт" : "закрыт") },
    { id: "manual", icon: "user", title: "Ручной режим", key: "flow.manualMode", value: !flow.manualMode, on: Boolean(flow.manualMode), label: "Ручной режим: " + (flow.manualMode ? "включён" : "выключен") },
    { id: "stop", icon: "stop", title: "Стоп", danger: true, key: "board.stop", value: !board.stop, on: Boolean(board.stop), label: board.stop ? "Стоп: этапы не берут новые карточки" : "Стоп выключен: этапы берут карточки" }
  ];
  return /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-levers", role: "group", "aria-label": "Быстрые рычаги" }, items.map((item) => /* @__PURE__ */ import_react13.default.createElement(
    "button",
    {
      key: item.id,
      className: "sb-icon-btn tip " + (item.danger ? "is-danger" : item.on ? "is-on" : "is-off"),
      type: "button",
      "data-lever": item.id,
      "data-tip": item.label,
      "aria-label": item.label,
      "aria-pressed": item.on,
      disabled: pending != null,
      onClick: () => onToggle(item)
    },
    /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: item.icon })
  )));
}
function SidebarBoard({ board, settings, transport, onReload }) {
  const columns = board.columns;
  const cards = board.cards;
  const triage = columnByTitle(columns, TRIAGE_TITLE);
  const finished = FINISHED_TITLES.map((title) => columnByTitle(columns, title)).filter(Boolean);
  const stack = columns.filter((column) => ![...FINISHED_TITLES, TRIAGE_TITLE].includes(String(column.title).trim().toLowerCase()));
  const [open, setOpen] = (0, import_react14.useState)(null);
  const [tab, setTab] = (0, import_react14.useState)(null);
  const [pending, setPending] = (0, import_react14.useState)(null);
  const [leverError, setLeverError] = (0, import_react14.useState)("");
  const toggleLever = (0, import_react14.useCallback)(async (lever) => {
    setPending(lever.id);
    setLeverError("");
    try {
      await transport.settingsChange({ key: lever.key, value: lever.value, ownerInstruction: null });
      onReload();
    } catch (cause) {
      setLeverError("Не удалось переключить «" + lever.title + "»: " + (cause?.message ?? String(cause)));
    } finally {
      setPending(null);
    }
  }, [transport, onReload]);
  const pool = poolOf(settings, cards);
  const release = activeRelease2(columns, cards);
  const cardsOf = (id) => cards.filter((card) => card.columnId === id);
  const activeFinished = finished.find((column) => column.id === tab) ?? finished[0] ?? null;
  (0, import_react14.useEffect)(() => {
    if (!open) return void 0;
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return /* @__PURE__ */ import_react13.default.createElement(import_react13.default.Fragment, null, /* @__PURE__ */ import_react13.default.createElement("header", { className: "sb-head" }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-head-left" }, /* @__PURE__ */ import_react13.default.createElement(PoolRow, { pool }), /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-release tip", "data-tip": release ? "Активный релиз: " + release : "Активного релиза нет" }, release ?? "без релиза")), /* @__PURE__ */ import_react13.default.createElement("a", { className: "sb-open", href: "#/board" }, /* @__PURE__ */ import_react13.default.createElement(Icon2, { name: "expand" }), "Открыть полную")), /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-main" + (open ? " is-flyout" : "") }, triage ? /* @__PURE__ */ import_react13.default.createElement(Strip, { title: triage.title, count: cardsOf(triage.id).length, side: "left", onOpen: () => setOpen("triage") }) : null, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-board", "aria-label": "Центральные колонки доски" }, stack.map((column) => /* @__PURE__ */ import_react13.default.createElement(Group, { key: column.id, column, cards: cardsOf(column.id) })), !stack.length ? /* @__PURE__ */ import_react13.default.createElement("p", { className: "sb-empty" }, "Центральных колонок нет.") : null), finished.length ? /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-strips-right" }, finished.map((column) => /* @__PURE__ */ import_react13.default.createElement(Strip, { key: column.id, title: column.title, count: cardsOf(column.id).length, side: "right", onOpen: () => {
    setTab(column.id);
    setOpen("finished");
  } }))) : null, open ? /* @__PURE__ */ import_react13.default.createElement("button", { className: "sb-scrim", type: "button", tabIndex: -1, "aria-label": "Закрыть выезжающую панель", onClick: () => setOpen(null) }) : null, open === "triage" && triage ? /* @__PURE__ */ import_react13.default.createElement(Flyout, { side: "left", title: triage.title, count: cardsOf(triage.id).length, onClose: () => setOpen(null) }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-body" }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-list" }, cardsOf(triage.id).map((card) => /* @__PURE__ */ import_react13.default.createElement(CardRow, { key: card.id, card }))))) : null, open === "finished" && activeFinished ? /* @__PURE__ */ import_react13.default.createElement(Flyout, { side: "right", title: "Done / Archive", onClose: () => setOpen(null) }, /* @__PURE__ */ import_react13.default.createElement("nav", { className: "sb-flyout-tabs", role: "tablist", "aria-label": "Готовые и архив" }, finished.map((column) => /* @__PURE__ */ import_react13.default.createElement(
    "button",
    {
      key: column.id,
      className: "sb-flyout-tab" + (column.id === activeFinished.id ? " is-active" : ""),
      type: "button",
      role: "tab",
      "aria-selected": column.id === activeFinished.id,
      "data-tab": column.id,
      onClick: () => setTab(column.id)
    },
    column.title,
    /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-count" }, cardsOf(column.id).length)
  ))), /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-body" }, /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-flyout-list" }, cardsOf(activeFinished.id).map((card) => /* @__PURE__ */ import_react13.default.createElement(CardRow, { key: card.id, card }))))) : null), /* @__PURE__ */ import_react13.default.createElement("footer", { className: "sb-foot" }, /* @__PURE__ */ import_react13.default.createElement(Levers, { settings, onToggle: toggleLever, pending }), leverError ? /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-lever-error", role: "alert" }, leverError) : null));
}
function describeError6(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Боковая панель не подключена",
      message,
      hint: "У board или settings нет роута панели: проверьте, что плагин оркестратора загружен."
    };
  }
  return { title: "Не удалось загрузить боковую панель", message };
}
function useSidebarData(transport) {
  const [state, setState] = (0, import_react14.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react14.useState)(0);
  const reload = (0, import_react14.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react14.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    Promise.all([transport.board(), transport.settings()]).then(([board, settings]) => {
      if (!alive) return;
      const safe = {
        columns: Array.isArray(board?.columns) ? board.columns : [],
        cards: Array.isArray(board?.cards) ? board.cards : []
      };
      const data = { board: safe, settings: settings?.settings ?? {} };
      setState(safe.columns.length ? { status: "ready", data } : { status: "empty", data });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError6(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function SidebarSnapshot({ board }) {
  return /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-snapshot" }, board.columns.map((column) => /* @__PURE__ */ import_react13.default.createElement("div", { className: "sb-snapshot-row", key: column.id }, /* @__PURE__ */ import_react13.default.createElement("span", null, column.title), /* @__PURE__ */ import_react13.default.createElement("span", { className: "sb-count" }, column.cards))));
}
function SidebarScreen({ transport: provided }) {
  const transport = (0, import_react14.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useSidebarData(transport);
  const data = state.data ?? state.lastData;
  return /* @__PURE__ */ import_react13.default.createElement("aside", { className: "orch-sb", "aria-label": "Боковая панель оркестратора" }, /* @__PURE__ */ import_react13.default.createElement("style", null, sidebar_css_default), state.status === "ready" ? /* @__PURE__ */ import_react13.default.createElement(SidebarBoard, { board: data.board, settings: data.settings, transport, onReload: reload }) : /* @__PURE__ */ import_react13.default.createElement("div", { className: "orch-states sb-state" }, /* @__PURE__ */ import_react13.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react13.default.createElement(
    StateView,
    {
      state,
      skeleton: "list",
      onRetry: reload,
      empty: { title: "Доска пуста", text: "В store нет ни одной колонки: боковая панель появится, когда появится доска." }
    },
    (last) => /* @__PURE__ */ import_react13.default.createElement(SidebarSnapshot, { board: last.board })
  )));
}
var Component4 = SidebarScreen;

// client-src/screens/settings.jsx
var import_react16 = __toESM(require("react"), 1);
var import_react17 = require("react");

// client-src/styles/settings-css.js
var settings_css_default = `@scope (.orch-settings) {
  :scope {
    /* иконки app.css макета: в shell.jsx объявлена только часть */
    --ic-cpu: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='7' y='7' width='10' height='10' rx='2'/%3E%3Cpath d='M4 9h3M4 15h3M17 9h3M17 15h3M9 4v3M15 4v3M9 17v3M15 17v3'/%3E%3C/svg%3E");
    --ic-key: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='15' r='4'/%3E%3Cpath d='M11 12l9-9M17 4l3 3M14 7l2 2'/%3E%3C/svg%3E");
    --ic-board: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Cpath d='M9 4v16M15 4v16'/%3E%3C/svg%3E");
    --ic-layers: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E");
    --ic-flag: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4M5 4h11l-2 4 2 4H5'/%3E%3C/svg%3E");
    --ic-bolt: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M13 2L4 14h7l-1 8 9-12h-7l1-8z'/%3E%3C/svg%3E");
    --ic-activity: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12h4l2.5-7 5 14 2.5-7h4'/%3E%3C/svg%3E");
    --ic-database: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cellipse cx='12' cy='5' rx='8' ry='3'/%3E%3Cpath d='M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'/%3E%3C/svg%3E");
    --ic-user: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='4'/%3E%3Cpath d='M4 21c0-4 3.5-6 8-6s8 2 8 6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-trash: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-arrow-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 5v14M6 13l6 6 6-6'/%3E%3C/svg%3E");
    --ic-arrow-left: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12H5M11 18l-6-6 6-6'/%3E%3C/svg%3E");
    --ic-arrow-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E");
    --ic-upload: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 16V4M7 9l5-5 5 5M4 20h16'/%3E%3C/svg%3E");
    --ic-eye: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E");
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-copy: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='9' y='9' width='12' height='12' rx='2'/%3E%3Cpath d='M5 15V5a2 2 0 0 1 2-2h10'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");
    --ic-journal: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M8 6h12M8 12h12M8 18h12'/%3E%3Ccircle cx='4' cy='6' r='1'/%3E%3Ccircle cx='4' cy='12' r='1'/%3E%3Ccircle cx='4' cy='18' r='1'/%3E%3C/svg%3E");
    --ic-shield: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-sans);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
  }

  .i-cpu { --icon: var(--ic-cpu); }
  .i-key { --icon: var(--ic-key); }
  .i-board { --icon: var(--ic-board); }
  .i-layers { --icon: var(--ic-layers); }
  .i-flag { --icon: var(--ic-flag); }
  .i-bolt { --icon: var(--ic-bolt); }
  .i-activity { --icon: var(--ic-activity); }
  .i-database { --icon: var(--ic-database); }
  .i-user { --icon: var(--ic-user); }
  .i-check { --icon: var(--ic-check); }
  .i-plus { --icon: var(--ic-plus); }
  .i-trash { --icon: var(--ic-trash); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }
  .i-arrow-down { --icon: var(--ic-arrow-down); }
  .i-arrow-left { --icon: var(--ic-arrow-left); }
  .i-arrow-right { --icon: var(--ic-arrow-right); }
  .i-upload { --icon: var(--ic-upload); }
  .i-eye { --icon: var(--ic-eye); }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-copy { --icon: var(--ic-copy); }
  .i-clock { --icon: var(--ic-clock); }
  .i-play { --icon: var(--ic-play); }
  .i-journal { --icon: var(--ic-journal); }
  .i-shield { --icon: var(--ic-shield); }
  .i-x, .i-close { --icon: var(--ic-x); }
/* Кнопки */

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

.btn .i {
  --sz: 16px;
}

.btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
}

.btn:active {
  transform: scale(0.98);
}

.btn-primary {
  background: var(--accent-fill);
  border-color: var(--accent-fill);
  color: var(--accent-contrast);
}

.btn-primary:hover {
  background: var(--accent-fill-hover);
  border-color: var(--accent-fill-hover);
}

.btn-secondary {
  background: var(--surface);
  border-color: var(--border);
  color: var(--text);
}

.btn-secondary:hover {
  background: var(--surface-2);
  border-color: var(--border-strong);
}

.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--text-muted);
}

.btn-ghost:hover {
  background: var(--surface-2);
  border-color: transparent;
  color: var(--text);
}

.btn-ghost-danger {
  border-color: transparent;
  background: transparent;
  color: var(--danger-ink);
}

.btn-ghost-danger:hover {
  border-color: transparent;
  background: var(--danger-soft);
  color: var(--danger-ink);
}

.btn-danger {
  background: var(--danger-fill);
  border-color: var(--danger-fill);
  color: var(--danger-contrast);
}

.btn-danger:hover {
  background: var(--danger-fill-hover);
  border-color: var(--danger-fill-hover);
}

.btn-sm {
  height: 28px;
  padding: 0 10px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
}

.btn-sm .i {
  --sz: 14px;
}

.btn[disabled],
.is-disabled {
  opacity: 0.4;
  pointer-events: none;
  cursor: not-allowed;
}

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
  transition:
    background var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.btn-icon .i {
  --sz: 16px;
}

.btn-icon:hover {
  background: var(--surface-2);
  color: var(--text);
}

.btn-icon:active {
  transform: scale(0.92);
}

/* Поля и поиск */

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 500;
  color: var(--text-dim);
}

.input,
.select,
.textarea {
  width: 100%;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  color: var(--text);
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.input,
.select {
  height: 32px;
  padding: 0 10px;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}

.textarea {
  min-height: 72px;
  padding: 8px 10px;
  resize: vertical;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}

.input::placeholder,
.textarea::placeholder {
  color: var(--text-muted);
  opacity: 1;
}

.input:hover,
.select:hover,
.textarea:hover {
  border-color: var(--border-strong);
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}

.input[readonly] {
  background: var(--bg);
  color: var(--text-dim);
}

.input-sm {
  height: 28px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  padding: 0 8px;
}

.select-wrap {
  position: relative;
  min-width: 0;
}

.select-wrap .i {
  position: absolute;
  top: 50%;
  right: 9px;
  --sz: 14px;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
}

.select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 28px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  cursor: pointer;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.search > .i-search {
  position: absolute;
  left: 9px;
  --sz: 14px;
  color: var(--text-muted);
  pointer-events: none;
}

.search .input {
  padding-left: 29px;
  padding-right: 8px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
}

.search .input:not(:placeholder-shown) {
  padding-right: 28px;
}

.search .input::-webkit-search-cancel-button {
  display: none;
}

.search-clear {
  position: absolute;
  right: 2px;
  display: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--r-icon);
  color: var(--text-muted);
}

.search-clear:hover {
  background: var(--surface-2);
  color: var(--text);
}

.search .input:not(:placeholder-shown) + .search-clear {
  display: grid;
}

/* Переключатели, чекбоксы */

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

.switch > input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  margin: 0;
}

.switch-track {
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  border: 1px solid var(--border);
  border-radius: var(--r-pill);
  background: var(--surface-2);
  transition:
    background var(--dur-switch) var(--ease-out),
    border-color var(--dur-switch) var(--ease-out);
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

.switch > input:checked + .switch-track {
  border-color: var(--accent);
  background: var(--accent);
}

.switch > input:checked + .switch-track::after {
  transform: translateX(16px);
}

.switch > input:focus-visible + .switch-track {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.switch > input:disabled + .switch-track {
  opacity: 0.4;
}

.cb {
  display: inline-grid;
  place-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  margin: 0;
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background-color: var(--surface);
  cursor: pointer;
  transition:
    background-color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
}

.cb:checked {
  border-color: var(--accent-fill);
  background-color: var(--accent-fill);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
  background-position: center;
  background-repeat: no-repeat;
  background-size: 12px 12px;
}

.cb:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Чипы, бейджи */

.count-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--r-chip);
  background: var(--surface-2);
  color: var(--text-dim);
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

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

.crit-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--crit-p3);
}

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

.av--accent {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.av-ring {
  display: inline-grid;
  place-items: center;
  width: var(--av, 28px);
  height: var(--av, 28px);
  flex: none;
  border-radius: 50%;
  background: conic-gradient(var(--accent) 0 70%, var(--surface-2) 70% 100%);
}

.av-ring > .av {
  width: calc(var(--av, 28px) - 4px);
  height: calc(var(--av, 28px) - 4px);
}

.av-ring.is-running {
  animation: st-pulse var(--dur-pulse) ease-in-out infinite;
}

/* Уведомления, тултипы */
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

.seg button:hover {
  color: var(--text);
}

.seg button.is-active {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-sm);
}

.md-editor {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  background: var(--surface);
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.md-editor:focus-within {
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}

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

.md-btn .i {
  --sz: 14px;
}

.md-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.md-hint {
  margin-left: auto;
  padding-right: 6px;
  color: var(--text-muted);
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
}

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

.md-reset:hover {
  background: var(--surface-2);
  color: var(--text);
}

.md-reset .i {
  --sz: 13px;
}

.md-save {
  margin-left: 6px;
  height: 28px;
  padding: 0 9px;
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
}

.md-save .i {
  --sz: 12px;
}

.md-area {
  display: block;
  width: 100%;
  height: 200px;
  padding: 10px 12px;
  border: 0;
  outline: 0;
  resize: none;
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--fs-mono);
  line-height: 20px;
}
.modal-head-left {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .modal-sub {
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .settings-nav {
      flex: none;
      width: 216px;
      overflow-y: auto;
      padding: 12px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .set-nav {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .set-nav-item {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding: 0 10px;
      border-radius: var(--r-icon);
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      white-space: nowrap;
      transition:
        background var(--dur-fast) var(--ease-out),
        color var(--dur-fast) var(--ease-out);
    }

    .set-nav-item .i {
      --sz: 16px;
      color: var(--text-muted);
    }

    .set-nav-item:hover {
      background: var(--surface-2);
    }

    [data-state="models"] .set-nav-item[data-nav="models"],
    [data-state="access"] .set-nav-item[data-nav="access"],
    [data-state="board"] .set-nav-item[data-nav="board"],
    [data-state="flow"] .set-nav-item[data-nav="flow"],
    [data-state="release"] .set-nav-item[data-nav="release"],
    [data-state="automation"] .set-nav-item[data-nav="automation"],
    [data-state="notifications"] .set-nav-item[data-nav="notifications"],
    [data-state="experiments"] .set-nav-item[data-nav="experiments"],
    [data-state="data"] .set-nav-item[data-nav="data"] {
      background: var(--accent-soft);
      color: var(--accent-ink);
      font-weight: 500;
    }

    [data-state="models"] .set-nav-item[data-nav="models"] .i,
    [data-state="access"] .set-nav-item[data-nav="access"] .i,
    [data-state="board"] .set-nav-item[data-nav="board"] .i,
    [data-state="flow"] .set-nav-item[data-nav="flow"] .i,
    [data-state="release"] .set-nav-item[data-nav="release"] .i,
    [data-state="automation"] .set-nav-item[data-nav="automation"] .i,
    [data-state="notifications"] .set-nav-item[data-nav="notifications"] .i,
    [data-state="experiments"] .set-nav-item[data-nav="experiments"] .i,
    [data-state="data"] .set-nav-item[data-nav="data"] .i {
      color: currentColor;
    }

    .settings-content {
      flex: 1;
      min-width: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 20px 24px 24px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .set-pane {
      display: none;
    }

    [data-state="models"] .set-pane[data-pane="models"],
    [data-state="access"] .set-pane[data-pane="access"],
    [data-state="board"] .set-pane[data-pane="board"],
    [data-state="flow"] .set-pane[data-pane="flow"],
    [data-state="release"] .set-pane[data-pane="release"],
    [data-state="automation"] .set-pane[data-pane="automation"],
    [data-state="notifications"] .set-pane[data-pane="notifications"],
    [data-state="experiments"] .set-pane[data-pane="experiments"],
    [data-state="data"] .set-pane[data-pane="data"] {
      display: block;
    }

    .set-head {
      margin-bottom: 16px;
    }

    .set-head h2 {
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .set-head p {
      margin-top: 4px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .model-head,
    .model-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 56px 64px 80px 28px;
      gap: 8px;
      align-items: center;
    }

    .model-head {
      padding-bottom: 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .model-head span:nth-child(2),
    .model-head span:nth-child(3),
    .model-head span:nth-child(4) {
      text-align: center;
    }

    .model-row {
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }

    .model-row .switch {
      justify-self: center;
    }

    .model-count-input {
      padding: 0 4px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }

    .model-chip {
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      height: 28px;
      padding: 0 8px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--r-chip);
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .bool {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      justify-self: center;
    }

    .bool .i {
      --sz: 14px;
    }

    .bool.is-on {
      border-radius: 50%;
      background: var(--success-soft);
      color: var(--success);
    }

    .bool.is-off {
      color: var(--text-muted);
    }

    .model-count {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      text-align: center;
    }

    .model-delete {
      justify-self: end;
    }
    .models-actions {
      margin-top: 12px;
    }

    .models-summary {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .models-summary-label {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .models-summary-value {
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .models-summary-note {
      margin-left: auto;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .dsh-catalog {
      max-width: 560px;
      margin-top: 18px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .dsh-catalog-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .dsh-provider {
      margin-top: 10px;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .dsh-model {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 5px 0;
      border-top: 1px solid var(--border);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .dsh-model-name {
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .dsh-model-flag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .dsh-model-flag.is-in {
      color: var(--success-ink);
    }

    .dsh-model-flag .i {
      --sz: 12px;
    }

    .dsh-catalog .field-hint {
      margin-top: 8px;
    }

    .models-warning {
      margin-top: 10px;
    }

    .form-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
    }

    .field-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .unit-input {
      position: relative;
    }

    .unit-input .input {
      padding-right: 32px;
      font-variant-numeric: tabular-nums;
    }

    .unit-input > span {
      position: absolute;
      top: 50%;
      right: 9px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      pointer-events: none;
      transform: translateY(-50%);
    }

    .password-field {
      position: relative;
    }

    .password-field .input {
      padding-right: 40px;
    }

    .password-eye {
      position: absolute;
      top: 50%;
      right: 2px;
      transform: translateY(-50%);
    }

    .access-field {
      max-width: 520px;
    }

    .access-encrypt {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      max-width: 520px;
      margin-top: 16px;
    }

    .access-check {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 16px;
    }

    .access-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--success-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .access-card {
      max-width: 560px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
    }

    .access-card + .access-card {
      margin-top: 12px;
    }

    .access-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .access-card-head .option-desc {
      margin-top: 2px;
    }

    .access-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 12px;
      margin-top: 12px;
    }

    .access-flag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 24px;
      color: var(--success-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-variant-numeric: tabular-nums;
    }

    .access-storage {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 34px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .access-token-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      max-width: 360px;
      margin-top: 12px;
    }

    .access-token-field {
      max-width: 460px;
      margin-top: 12px;
    }

    .access-token-row .field-label {
      margin: 0;
    }

    .access-card .access-check {
      margin-top: 12px;
    }

    .access-card .field-hint {
      margin-top: 8px;
    }

    .hint-lock {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 8px;
    }

    .hint-lock .i {
      --sz: 12px;
      flex: none;
    }

    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--success);
    }

    .theme-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
      margin-top: 16px;
    }

    .theme-row .field {
      gap: 6px;
    }

    .theme-row .seg {
      justify-self: start;
    }

    .checks-head,
    .check-row {
      display: grid;
      grid-template-columns: 36px 104px minmax(0, 1fr) 78px 104px 28px;
      gap: 8px;
      align-items: center;
    }

    .checks-head {
      padding-bottom: 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .check-row {
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }

    .check-row .switch {
      min-height: 28px;
    }

    .check-row .btn-icon {
      justify-self: end;
    }

    .dense {
      height: 32px;
      padding: 0 8px;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .cmd-input {
      font-family: var(--font-mono);
      font-size: var(--fs-small);
    }

    .checks-add {
      margin-top: 12px;
    }

    .release-provider {
      max-width: 360px;
      margin-top: 16px;
    }

    .release-extra {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 190px;
      gap: 16px;
      align-items: start;
      margin-top: 16px;
    }

    .option-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 0;
      border-bottom: 1px solid var(--border);
    }

    .option-row.no-line {
      padding-top: 0;
      border-bottom: 0;
    }

    .option-row.align-center {
      align-items: center;
    }

    .option-row .switch {
      margin-top: 1px;
    }

    .option-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 500;
    }

    .option-desc {
      margin-top: 2px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .automation-list .option-row:first-child {
      padding-top: 0;
    }

    .session-field {
      max-width: 220px;
      margin-top: 16px;
    }

    .matrix {
      width: 100%;
      table-layout: auto;
    }

    .matrix th {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 500;
      text-align: left;
    }

    .matrix thead th {
      padding: 0 0 6px;
    }

    .matrix thead th:not(:first-child) {
      width: 64px;
      text-align: center;
    }

    .matrix tbody th {
      padding: 8px 8px 8px 0;
      border-top: 1px solid var(--border);
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 400;
    }

    .matrix td {
      padding: 4px 0;
      border-top: 1px solid var(--border);
      text-align: center;
    }

    .matrix-label {
      position: relative;
      display: grid;
      place-items: center;
      width: 44px;
      height: 36px;
      margin: 0 auto;
      border-radius: var(--r-icon);
      cursor: pointer;
    }

    .matrix-label:hover {
      background: var(--bg);
    }

    .matrix-input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    .matrix-box {
      display: grid;
      place-items: center;
      width: 16px;
      height: 16px;
      flex: none;
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      background-color: var(--surface);
      pointer-events: none;
      transition:
        background-color var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .matrix-input:checked + .matrix-box {
      border-color: var(--accent-fill);
      background-color: var(--accent-fill);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
      background-position: center;
      background-repeat: no-repeat;
      background-size: 12px 12px;
    }

    .matrix-input:focus-visible + .matrix-box {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .sound-row {
      display: flex;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
    }

    .sound-row .seg {
      justify-self: start;
    }

    .sound-listen {
      height: 28px;
    }

    .matrix-hint {
      margin-top: 10px;
    }

    .db-path {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 560px;
    }

    .db-path .input {
      flex: 1;
      font-family: var(--font-mono);
      font-size: var(--fs-small);
    }

    .storage {
      max-width: 560px;
      margin-top: 18px;
    }

    .storage-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 6px;
    }

    .storage-size {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .storage-bar {
      height: 8px;
      overflow: hidden;
      border-radius: var(--r-pill);
      background: var(--surface-2);
    }

    .storage-bar > i {
      display: block;
      width: 83%;
      height: 100%;
      border-radius: inherit;
      background: var(--warning);
    }

    .retention-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      max-width: 560px;
      margin-top: 16px;
    }

    .storage-hint {
      margin-top: 6px;
    }

    .col-settings {
      max-width: 560px;
      margin-top: 18px;
    }

    .col-settings-head,
    .col-settings-row {
      display: grid;
      grid-template-columns: 150px 150px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
    }

    .col-settings-head {
      padding-bottom: 5px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .col-settings-row {
      padding: 5px 0;
      border-top: 1px solid var(--border);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .col-settings-row .col-id {
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
    }

    .col-settings-row .input {
      height: 28px;
      font-size: var(--fs-small);
    }

    .sandbox-field {
      max-width: 460px;
      margin-top: 16px;
    }

    .automation-row {
      margin-top: 16px;
    }

    .data-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 20px;
    }

    .data-note {
      max-width: 560px;
      margin-top: 12px;
    }

    .modal-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .modal-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .flow-presets {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 16px;
      align-items: start;
    }

    .flow-preset {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .flow-preset-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .flow-preset-title {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .flow-preset .tag {
      height: 18px;
      padding: 0 5px;
      font-size: var(--fs-micro);
      line-height: 18px;
    }

    .flow-stages {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .flow-stage {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      color: var(--text);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .flow-stage strong {
      font-weight: 600;
    }

    .flow-stage-arrow {
      color: var(--text-muted);
    }

    .flow-stage-meta {
      color: var(--text-muted);
    }

    .flow-subhead {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin: 4px 0 6px;
    }

    .flow-subhead h3 {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .flow-subhead span {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .type-head,
    .type-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 52px 124px 64px 72px 28px;
      gap: 8px;
      align-items: center;
    }

    .type-head {
      padding-bottom: 5px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .type-head span:nth-child(2),
    .type-head span:nth-child(4),
    .type-head span:nth-child(5) {
      text-align: center;
    }

    .type-row {
      padding: 6px 0;
      border-top: 1px solid var(--border);
    }

    .type-row .input,
    .type-row .select {
      height: 28px;
      font-size: var(--fs-small);
    }

    .type-color {
      width: 32px;
      height: 28px;
      padding: 2px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      cursor: pointer;
    }

    .type-row .switch {
      justify-self: center;
    }

    .flow-actions {
      margin-top: 12px;
    }

    .exp-weights,
    .exp-fields {
      display: grid;
      gap: 12px;
    }

    .exp-weights {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .exp-fields {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      margin-top: 14px;
    }

    .exp-block-title {
      margin-top: 16px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .exp-table-wrap {
      margin-top: 8px;
      overflow-x: auto;
    }

    .exp-table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .exp-table th {
      padding: 0 6px 6px 0;
      border-bottom: 1px solid var(--border);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 500;
      text-align: left;
      white-space: nowrap;
    }

    .exp-table td {
      padding: 7px 6px 7px 0;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }

    .exp-table td.exp-id,
    .exp-table td.exp-lever {
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      color: var(--text-muted);
    }

    .exp-table td.exp-dates {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      white-space: nowrap;
    }

    .exp-state {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 6px;
      border-radius: var(--r-chip);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      white-space: nowrap;
    }

    .exp-state.is-running {
      background: var(--accent-soft);
      color: var(--accent-ink);
    }

    .exp-state.is-adopted {
      background: var(--success-soft);
      color: var(--success-ink);
    }

    .exp-state.is-reverted {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .exp-ci {
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .exp-prereg {
      margin-top: 10px;
    }

    .exp-prereg summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 36px;
      padding: 0 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      cursor: pointer;
      list-style: none;
    }

    .exp-prereg summary::-webkit-details-marker {
      display: none;
    }

    .exp-prereg-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 400;
    }

    .exp-prereg-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 16px;
      margin: 0;
      padding: 12px;
      border: 1px solid var(--border);
      border-top: 0;
      border-radius: 0 0 var(--r-card) var(--r-card);
      background: var(--bg);
    }

    .exp-prereg-grid > div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .exp-prereg-grid dt {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .exp-prereg-grid dd {
      margin: 0;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      overflow-wrap: anywhere;
    }

    .exp-prereg-grid code {
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
.rs-head-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .rs-back {
      height: 28px;
      padding: 0 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .rs-back:hover {
      color: var(--text);
    }

    .rs-body {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }

    .rs-cols {
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr) 272px;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    .rs-roles {
      min-width: 0;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 12px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .rs-roles-head {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }

    .rs-kicker {
      color: var(--text-dim);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .rs-role-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .role-item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      width: 100%;
      padding: 8px;
      border: 1px solid transparent;
      border-radius: var(--r-card);
      background: transparent;
      color: var(--text);
      text-align: left;
      cursor: pointer;
      transition:
        background var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .role-item:hover {
      background: var(--surface-2);
    }

    [data-state="default"] .role-item[data-role="coder"],
    [data-state="empty"] .role-item[data-role="tester"] {
      border-color: var(--accent-soft);
      background: var(--accent-soft);
    }

    .role-top {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .role-icon {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      flex: none;
      border-radius: var(--r-icon);
      background: var(--surface-2);
      color: var(--text-muted);
      transition:
        background var(--dur-fast) var(--ease-out),
        color var(--dur-fast) var(--ease-out);
    }

    .role-icon .i {
      --sz: 14px;
    }

    [data-state="default"] .role-item[data-role="coder"] .role-icon,
    [data-state="empty"] .role-item[data-role="tester"] .role-icon {
      background: var(--surface);
      color: var(--accent-ink);
    }

    .role-name {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      white-space: nowrap;
    }

    .role-badges {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .role-badge {
      display: inline-flex;
      align-items: center;
      height: 18px;
      padding: 0 5px;
      border: 1px solid var(--border);
      border-radius: var(--r-chip);
      background: var(--surface);
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .role-badge.is-empty {
      border-color: transparent;
      background: var(--warning-soft);
      color: var(--warning-ink);
    }

    .role-count {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .rs-main {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 16px;
      background: var(--surface);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .rs-main-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 8px;
      flex: none;
    }

    .rs-role-title {
      margin-top: 2px;
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .role-name-empty {
      display: none;
    }

    [data-state="empty"] .role-name-default {
      display: none;
    }

    [data-state="empty"] .role-name-empty {
      display: inline;
    }

    .rs-editor {
      display: flex;
      flex-direction: column;
      height: 320px;
      flex: none;
    }

    .rs-editor .md-area {
      flex: 1;
      height: auto;
      min-height: 0;
      line-height: 20px;
    }

    .soul-empty {
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 320px;
      flex: none;
      padding: 24px;
      border: 1px dashed var(--border-strong);
      border-radius: var(--r-card);
      background: var(--bg);
      text-align: center;
    }

    [data-state="empty"] .rs-editor-wrap {
      display: none;
    }

    [data-state="empty"] .soul-empty {
      display: flex;
    }

    .soul-empty-icon {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--surface-2);
      color: var(--text-muted);
    }

    .soul-empty-icon .i {
      --sz: 20px;
    }

    .soul-empty-text {
      max-width: 32ch;
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 500;
    }

    .rs-main-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .rs-feed {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      padding: 12px;
      border-left: 1px solid var(--border);
      background: var(--surface);
    }

    .rs-feed-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: none;
    }

    .rs-feed-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      white-space: nowrap;
    }

    .feed-count-empty {
      display: none;
    }

    [data-state="empty"] .feed-count-default {
      display: none;
    }

    [data-state="empty"] .feed-count-empty {
      display: inline-flex;
    }

    .insert-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding-right: 2px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .insert-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .insert-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .insert-author {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      white-space: nowrap;
    }

    .insert-time {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
    }

    .insert-remove {
      margin-left: auto;
      height: 24px;
      padding: 0 4px;
      border-radius: var(--r-chip);
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .insert-remove:hover {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .insert-text {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      overflow-wrap: anywhere;
    }

    .insert-text .code {
      font-size: var(--fs-small);
    }

    .insert-empty {
      display: none;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 16px;
      border: 1px dashed var(--border-strong);
      border-radius: var(--r-card);
      background: var(--bg);
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-align: center;
    }

    .insert-empty .i {
      --sz: 20px;
    }

    [data-state="empty"] .insert-list {
      display: none;
    }

    [data-state="empty"] .insert-empty {
      display: flex;
    }

    .insert-add {
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex: none;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .rs-field-label {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 500;
    }

    .insert-input {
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

    .insert-input::placeholder {
      color: var(--text-muted);
    }

    .insert-input:focus {
      border-color: var(--accent);
      box-shadow: var(--focus-ring);
    }

    .insert-add-row {
      display: flex;
      justify-content: flex-end;
    }

    .brief-preview {
      flex: none;
      border-top: 1px solid var(--border);
      background: var(--bg);
    }

    .brief-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 40px;
      padding: 0 16px;
      list-style: none;
      cursor: pointer;
      user-select: none;
    }

    .brief-summary::-webkit-details-marker {
      display: none;
    }

    .brief-summary:hover {
      background: var(--surface-2);
    }

    .brief-summary-main {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .brief-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
    }

    .brief-meta {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
    }

    .brief-meta-empty {
      display: none;
    }

    [data-state="empty"] .brief-meta-default {
      display: none;
    }

    [data-state="empty"] .brief-meta-empty {
      display: inline;
    }

    .brief-chevron {
      --sz: 16px;
      color: var(--text-muted);
      transition: transform var(--dur-switch) var(--ease-out);
    }

    .brief-preview[open] .brief-chevron {
      transform: rotate(180deg);
    }

    .brief-body {
      padding: 0 16px 12px;
    }

    .brief-flow {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
      gap: 8px;
      align-items: stretch;
    }

    .brief-flow-empty {
      display: none;
    }

    [data-state="empty"] .brief-flow-default {
      display: none;
    }

    [data-state="empty"] .brief-flow-empty {
      display: grid;
    }

    .brief-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
    }

    .brief-label {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .brief-text {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .brief-arrow {
      align-self: center;
      color: var(--text-muted);
    }

    .brief-arrow .i {
      --sz: 16px;
    }

    .rs-history {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      cursor: pointer;
      list-style: none;
    }

    .rs-history::-webkit-details-marker {
      display: none;
    }

    .rs-history .i {
      --sz: 14px;
    }

    .rs-history-drop {
      position: relative;
    }

    .rs-history-drop:not([open]) .rs-history-pop {
      display: none;
    }

    .rs-history-pop {
      position: absolute;
      left: 0;
      bottom: calc(100% + 8px);
      z-index: 60;
      width: 380px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      box-shadow: var(--shadow-lg);
    }

    .rs-history-pop-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .rs-history-pop-head .link {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      font-weight: 500;
    }

    .rs-snapshot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 0;
      border-bottom: 1px solid var(--border);
    }

    .rs-snapshot:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }

    .rs-snapshot-main {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .rs-snapshot-ver {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .rs-snapshot-meta {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .rs-snapshot .btn {
      flex: none;
      height: 24px;
      padding: 0 7px;
      font-size: var(--fs-micro);
    }
.hist-head-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .hist-back {
      height: 28px;
      padding: 0 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .hist-back:hover {
      color: var(--text);
    }

    .hist-body {
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      flex: 1;
      min-height: 0;
    }

    .hist-list {
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      padding: 16px 16px 16px 24px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .hist-kicker {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .hist-list-head {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .hist-role {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
    }

    .hist-list-hint {
      margin-top: 6px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-items {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 12px;
    }

    .hist-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      color: var(--text);
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition:
        background var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .hist-item:hover {
      border-color: var(--border-strong);
    }

    .hist-item.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .hist-version {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .hist-meta {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .hist-summary {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-item.is-selected .hist-meta,
    .hist-item.is-selected .hist-summary {
      color: var(--text-dim);
    }

    .hist-detail {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      padding: 20px 24px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .hist-detail-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .hist-title {
      margin-top: 4px;
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .hist-sub {
      margin-top: 4px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .hist-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .hist-section-title {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .hist-diff {
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: 20px;
    }

    .hist-line {
      display: flex;
      gap: 8px;
      padding: 1px 10px;
      color: var(--text);
      white-space: pre-wrap;
    }

    .hist-line.is-del {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .hist-line.is-add {
      background: var(--success-soft);
      color: var(--success-ink);
    }

    .hist-sign {
      flex: none;
      width: 10px;
      color: inherit;
      font-weight: 600;
      user-select: none;
    }

    .hist-line code {
      font: inherit;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .hist-same {
      padding: 10px 12px;
      border: 1px dashed var(--border);
      border-radius: var(--r-card);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-detail-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: auto;
      padding-top: 4px;
    }

    .hist-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-foot-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

  /* ---------- страница настроек вместо модалки макета ---------- */
  .settings-layout {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    background: var(--surface);
  }

  .settings-nav {
    flex: none;
    min-height: 0;
  }

  .settings-content {
    display: flex;
    flex-direction: column;
  }

  .settings-content.is-route {
    padding: 0;
    overflow: hidden;
  }

  .settings-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    padding: 8px 16px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }

  .settings-foot .modal-hint {
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  [data-state="all"] .set-nav-item[data-nav="all"],
  [data-state="soul"] .set-nav-item[data-nav="soul"],
  [data-state="soul-history"] .set-nav-item[data-nav="soul"] {
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-weight: 500;
  }

  [data-state="all"] .set-nav-item[data-nav="all"] .i,
  [data-state="soul"] .set-nav-item[data-nav="soul"] .i,
  [data-state="soul-history"] .set-nav-item[data-nav="soul"] .i {
    color: currentColor;
  }

  [data-state="all"] .set-pane[data-pane="all"] {
    display: block;
  }

  .settings-route-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .settings-route-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .settings-route-title {
    color: var(--text);
    font-size: var(--fs-h2);
    line-height: var(--lh-h2);
    font-weight: 600;
  }

  .settings-route-sub {
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  /* ---------- реестр «Все настройки» (Settings.tsx макета) ---------- */
  .setall { display: flex; flex-direction: column; gap: var(--s3); min-width: 0; }
  .setall-head h2 { margin: 0; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .setall-head p { margin: 4px 0 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .setall-toolbar { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .setall-search { flex: 1; min-width: 180px; }
  .setall-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .setall-group { border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
  .setall-group-title { display: flex; align-items: center; gap: var(--s2); margin: 0; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .setall-group-title .count-chip { margin-left: auto; }
  .setall-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--border); }
  .setall-row:first-of-type { border-top: 0; }
  .setall-row.has-error { box-shadow: inset 3px 0 0 var(--danger); }
  .setall-row-head { display: flex; align-items: baseline; gap: var(--s2); justify-content: space-between; }
  .setall-key { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); font-weight: 600; overflow-wrap: anywhere; }
  .setall-kind { flex: none; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-desc { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .setall-control { display: flex; align-items: center; gap: var(--s2); min-width: 0; }
  .setall-control .input, .setall-control .select { flex: 1; min-width: 0; }
  .setall-unit { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
  .setall-unit .input { flex: 1; min-width: 0; }
  .setall-unit span { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .setall-default { margin: 0; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-default code { font-family: var(--font-mono); }
  .setall-actions { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .setall-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-secret { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; flex: 1; min-width: 0; }
  .setall-secret-value { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); }
  .setall-secret-value.is-empty { color: var(--text-muted); }
  .setall-secret .input { flex: 1 1 220px; min-width: 0; }
  .setall-state { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; margin: 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); }
  .setall-state.is-error { border-color: var(--danger); color: var(--danger-ink); }
  .setall-empty { margin: 0; padding: 16px 12px; border: 1px dashed var(--border); border-radius: var(--r-card); color: var(--text-muted); font-size: var(--fs-small); text-align: center; }
  .setall-notice { margin: 0; color: var(--success-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- общие куски формы S6 ---------- */
  .set-dirty { color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .set-error-text { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .set-json { width: 100%; min-height: 88px; padding: 8px 10px; resize: vertical; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .set-json:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .set-json[aria-invalid="true"] { border-color: var(--danger); }
  .set-value { margin: 0; padding: 8px 10px; overflow: auto; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 16px; max-height: 160px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .set-row-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .set-models { display: flex; flex-direction: column; gap: 4px; }
  .set-model-row { display: grid; grid-template-columns: minmax(120px, 1fr) 96px 88px 88px 28px; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid var(--border); }
  .set-model-head { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); border-top: 0; }
  .set-model-name { font-family: var(--font-mono); font-size: var(--fs-small); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .set-inline-switch { justify-self: center; }
  .set-pane-note { margin-top: 10px; }
  .set-seg-field { justify-self: start; }
  .set-mono { font-family: var(--font-mono); }
  .set-muted { color: var(--text-muted); }
  .set-warn { color: var(--warning-ink); }

  /* ---------- тост и подтверждение ---------- */
  .set-toast { position: fixed; right: 20px; bottom: 20px; z-index: 300; display: inline-flex; align-items: center; gap: 8px; max-width: min(460px, calc(100vw - 40px)); padding: 10px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-lg); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .set-toast.is-success { border-color: var(--success); color: var(--success-ink); }
  .set-toast.is-error { border-color: var(--danger); color: var(--danger-ink); }
  .set-toast .i { --sz: 14px; flex: none; }

  .set-confirm-backdrop { position: fixed; inset: 0; z-index: 310; background: var(--overlay); }
  .set-confirm { position: fixed; top: 50%; left: 50%; z-index: 320; display: flex; flex-direction: column; gap: 10px; width: min(440px, calc(100vw - 32px)); padding: 16px; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .set-confirm h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .set-confirm p { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .set-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }

  /* ---------- экран настроек в панели: состояния и мелочи ---------- */
  .settings-content .orch-states { height: auto; flex: 1; min-height: 0; overflow: visible; padding: 0; gap: 8px; background: transparent; }
  .settings-state-view { display: flex; flex-direction: column; }
  .set-group { margin-top: 16px; }
  .set-group:first-of-type { margin-top: 12px; }
  .setall-compact { max-width: 420px; }
  .settings-content.is-sidebar { padding: 12px; }
  .rs-body > .brief-preview { margin-top: 8px; }
  .hist-detail .hist-back { align-self: flex-start; }

}
`;

// client-src/screens/access.jsx
var import_react15 = __toESM(require("react"), 1);

// client-src/styles/access-css.js
var access_css_default = `@scope (.orch-panel-root) {
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }

  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }

  .nc-modal { width: 640px; }

  .nc-modal.confirm-modal { width: 460px; height: auto; max-height: 80vh; }

  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }

  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }

  .nc-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
}
`;

// client-src/screens/access.jsx
var DATA_TOKEN_HEADER = "X-Orchestrator-Token";
var DATA_AUTH_SETTING = "access.dataAuth";
var EMPTY_STATUS = { tokenSet: false, dataAuth: false };
function errorText(error) {
  return error instanceof Error && error.message ? error.message : "Не удалось выполнить действие";
}
function statusLine(loaded, tokenSet, error) {
  if (loaded) return "Data-интерфейс: " + (tokenSet ? "токен задан" : "токен не задан");
  if (error) return "Data-интерфейс: статус не загружен";
  return "Data-интерфейс: проверяю токен…";
}
async function copyText(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  return false;
}
function accessStatusOf(tree) {
  if (!tree || typeof tree !== "object" || Array.isArray(tree)) {
    throw new ToolError("MALFORMED", "Ответ настроек - не дерево ключей");
  }
  const access = tree.access;
  if (!access || typeof access !== "object" || Array.isArray(access)) {
    throw new ToolError("MALFORMED", "В ответе настроек нет группы access");
  }
  const mark = access.tokenHash;
  const tokenSet = typeof mark === "boolean" ? mark : mark !== null && typeof mark === "object" && mark.set === true;
  if (typeof access.dataAuth !== "boolean") {
    throw new ToolError("MALFORMED", "В настройках нет флага " + DATA_AUTH_SETTING);
  }
  return { tokenSet, dataAuth: access.dataAuth };
}
function createAccessTools(transport) {
  const status = async () => accessStatusOf((await transport.settings())?.settings);
  return Object.freeze({
    status,
    async showTokenOnce() {
      const envelope = await transport.call("accessTokenShow");
      if (envelope?.token === null) return null;
      if (typeof envelope?.token !== "string" || !envelope.token) {
        throw new ToolError("MALFORMED", "Ответ показа токена без токена");
      }
      return envelope.token;
    },
    async reissueToken() {
      const envelope = await transport.call("accessTokenReissue");
      if (typeof envelope?.token !== "string" || !envelope.token) {
        throw new ToolError("MALFORMED", "Перевыпуск не вернул токен");
      }
      return envelope.token;
    },
    async setDataAuth(enabled) {
      await transport.call("settingsChange", { key: DATA_AUTH_SETTING, value: enabled });
      return status();
    }
  });
}
function SettingsAccess({ tools }) {
  const access = (0, import_react15.useMemo)(() => tools ?? createAccessTools(createTransport()), [tools]);
  const [status, setStatus] = (0, import_react15.useState)(EMPTY_STATUS);
  const [loaded, setLoaded] = (0, import_react15.useState)(false);
  const [reloadNo, setReloadNo] = (0, import_react15.useState)(0);
  const [token, setToken] = (0, import_react15.useState)(null);
  const [confirmOpen, setConfirmOpen] = (0, import_react15.useState)(false);
  const [busy, setBusy] = (0, import_react15.useState)(false);
  const [notice, setNotice] = (0, import_react15.useState)(null);
  const [error, setError] = (0, import_react15.useState)(null);
  const [copied, setCopied] = (0, import_react15.useState)(false);
  (0, import_react15.useEffect)(() => {
    let cancelled = false;
    setLoaded(false);
    access.status().then(
      (next) => {
        if (cancelled) return;
        setStatus(next);
        setError(null);
        setLoaded(true);
      },
      (failure) => {
        if (cancelled) return;
        setError(errorText(failure));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [access, reloadNo]);
  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  const showOnce = () => run(async () => {
    setNotice(null);
    const shown = await access.showTokenOnce();
    if (!shown) {
      setNotice("Токен уже задан: значение не восстанавливается - только перевыпуск.");
      return;
    }
    setToken(shown);
    setCopied(false);
    setStatus((prev) => ({ ...prev, tokenSet: true }));
    setNotice("Токен покажется один раз: сохрани его - после закрытия поля его не вернуть.");
  });
  const reissue = () => run(async () => {
    setConfirmOpen(false);
    setNotice(null);
    const shown = await access.reissueToken();
    setToken(shown);
    setCopied(false);
    setStatus((prev) => ({ ...prev, tokenSet: true }));
    setNotice("Старый токен больше не работает. Новый покажется один раз.");
  });
  const hideToken = () => {
    setToken(null);
    setCopied(false);
    setNotice("Токен скрыт: снова его покажет только перевыпуск.");
  };
  const toggleDataAuth = (enabled) => run(async () => {
    setNotice(null);
    const next = await access.setDataAuth(enabled);
    setStatus(next);
    setNotice(enabled ? "access.dataAuth включён: токен обязателен и с loopback." : "access.dataAuth выключен: loopback ходит без токена.");
  });
  const copy = async () => {
    if (!token) return;
    const done = await copyText(token);
    setCopied(done);
    if (!done) setError("Не удалось скопировать: выдели токен в поле и скопируй вручную.");
  };
  return /* @__PURE__ */ import_react15.default.createElement("section", { className: "set-pane", "data-pane": "access", "aria-label": "Доступ" }, /* @__PURE__ */ import_react15.default.createElement("style", null, access_css_default), /* @__PURE__ */ import_react15.default.createElement("div", { className: "set-head" }, /* @__PURE__ */ import_react15.default.createElement("h2", null, "Доступ"), /* @__PURE__ */ import_react15.default.createElement("p", null, "Токен data-интерфейса и тумблер access.dataAuth. Значение показывается один раз, на сервере хранится только его хэш.")), /* @__PURE__ */ import_react15.default.createElement("div", { className: "access-card" }, /* @__PURE__ */ import_react15.default.createElement("div", { className: "access-card-head" }, /* @__PURE__ */ import_react15.default.createElement("div", null, /* @__PURE__ */ import_react15.default.createElement("div", { className: "option-title" }, "Data-интерфейс"), /* @__PURE__ */ import_react15.default.createElement("p", { className: "option-desc" }, "Доступ к данным оркестратора по заголовку ", DATA_TOKEN_HEADER, "."))), /* @__PURE__ */ import_react15.default.createElement("p", { className: "access-status" }, statusLine(loaded, status.tokenSet, error)), token ? /* @__PURE__ */ import_react15.default.createElement("div", { className: "field access-token-field" }, /* @__PURE__ */ import_react15.default.createElement("label", { className: "field-label", htmlFor: "data-token" }, "Токен (показывается один раз)"), /* @__PURE__ */ import_react15.default.createElement("div", { className: "password-field" }, /* @__PURE__ */ import_react15.default.createElement(
    "input",
    {
      id: "data-token",
      className: "input",
      type: "password",
      value: token,
      readOnly: true,
      autoComplete: "off",
      spellCheck: false
    }
  ), /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn-icon password-eye", type: "button", onClick: hideToken, "aria-label": "Скрыть токен" }, /* @__PURE__ */ import_react15.default.createElement("i", { className: "i i-close", "aria-hidden": "true" }))), /* @__PURE__ */ import_react15.default.createElement("span", { className: "field-hint" }, "Закрой поле - и значение не вернуть: на сервере только хэш.")) : /* @__PURE__ */ import_react15.default.createElement("p", { className: "field-hint" }, status.tokenSet ? "Токен задан: значение не показывается, сервер хранит его хэшем." : "Токен ещё не создан."), /* @__PURE__ */ import_react15.default.createElement("div", { className: "access-check" }, /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: showOnce, disabled: busy || !loaded || status.tokenSet }, /* @__PURE__ */ import_react15.default.createElement("i", { className: "i i-eye", "aria-hidden": "true" }), "Показать один раз"), /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: () => setConfirmOpen(true), disabled: busy || !loaded }, /* @__PURE__ */ import_react15.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Перевыпустить"), /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: copy, disabled: !token || busy }, /* @__PURE__ */ import_react15.default.createElement("i", { className: "i i-copy", "aria-hidden": "true" }), copied ? "Скопировано" : "Скопировать")), status.tokenSet && !token && /* @__PURE__ */ import_react15.default.createElement("p", { className: "field-hint" }, "Токен уже задан: показ погаснет - значение не восстанавливается, только перевыпуск."), notice && /* @__PURE__ */ import_react15.default.createElement("p", { className: "field-hint", role: "status" }, notice), error && /* @__PURE__ */ import_react15.default.createElement("p", { className: "field-hint", role: "alert" }, error, !loaded && /* @__PURE__ */ import_react15.default.createElement(
    "button",
    {
      className: "btn btn-secondary",
      type: "button",
      onClick: () => {
        setError(null);
        setReloadNo((n) => n + 1);
      }
    },
    "Повторить"
  ))), /* @__PURE__ */ import_react15.default.createElement("div", { className: "access-card" }, /* @__PURE__ */ import_react15.default.createElement("div", { className: "access-card-head" }, /* @__PURE__ */ import_react15.default.createElement("div", null, /* @__PURE__ */ import_react15.default.createElement("div", { className: "option-title" }, "Требовать токен"), /* @__PURE__ */ import_react15.default.createElement("p", { className: "option-desc" }, "Тумблер access.dataAuth: токен обязателен даже с loopback-адреса. Выключен - loopback ходит без токена.")), /* @__PURE__ */ import_react15.default.createElement("label", { className: "switch" }, /* @__PURE__ */ import_react15.default.createElement(
    "input",
    {
      type: "checkbox",
      checked: status.dataAuth,
      disabled: busy || !loaded || !status.tokenSet,
      onChange: (event) => toggleDataAuth(event.target.checked),
      "aria-label": "access.dataAuth: требовать токен для data-интерфейса"
    }
  ), /* @__PURE__ */ import_react15.default.createElement("span", { className: "switch-track" }))), !status.tokenSet && /* @__PURE__ */ import_react15.default.createElement("p", { className: "field-hint" }, "Сначала задай токен: включённый тумблер без токена закроет доступ даже с loopback.")), confirmOpen && /* @__PURE__ */ import_react15.default.createElement(import_react15.default.Fragment, null, /* @__PURE__ */ import_react15.default.createElement("div", { className: "modal-backdrop", "aria-hidden": "true", onClick: () => setConfirmOpen(false) }), /* @__PURE__ */ import_react15.default.createElement(
    "div",
    {
      className: "modal nc-modal confirm-modal",
      role: "alertdialog",
      "aria-modal": "true",
      "aria-labelledby": "reissue-token-title",
      "aria-describedby": "reissue-token-text"
    },
    /* @__PURE__ */ import_react15.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react15.default.createElement("h1", { className: "modal-title", id: "reissue-token-title" }, "Перевыпустить токен?")),
    /* @__PURE__ */ import_react15.default.createElement("div", { className: "nc-body" }, /* @__PURE__ */ import_react15.default.createElement("p", { id: "reissue-token-text" }, "Старый токен перестанет работать: клиенты с ним получат 401."), /* @__PURE__ */ import_react15.default.createElement("p", { className: "muted" }, "Новый токен покажется один раз - сохрани его сразу.")),
    /* @__PURE__ */ import_react15.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react15.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: () => setConfirmOpen(false) }, "Отмена"), /* @__PURE__ */ import_react15.default.createElement("button", { className: "btn btn-primary", type: "button", onClick: reissue, disabled: busy }, "Перевыпустить")))
  )));
}
var Component5 = SettingsAccess;

// client-src/screens/settings.jsx
var ROLES = Object.freeze([
  Object.freeze({ id: "coder", name: "Кодер", icon: "i-cpu" }),
  Object.freeze({ id: "reviewer", name: "Ревьюер", icon: "i-eye" }),
  Object.freeze({ id: "tester", name: "Тестировщик", icon: "i-shield" }),
  Object.freeze({ id: "orchestrator", name: "Оркестратор", icon: "i-user" })
]);
var SECTIONS = Object.freeze([
  Object.freeze({ id: "models", nav: "Модели и лимиты", icon: "i-cpu", title: "Модели и лимиты", description: "Пул воркеров: модели, число слотов и лимиты агентов. Значения можно править." }),
  Object.freeze({ id: "access", nav: "Доступ", icon: "i-key", title: "Доступ", description: "Git-токен и доступ к данным. В UI показываются только флаги и источник секрета." }),
  Object.freeze({ id: "board", nav: "Доска", icon: "i-board", title: "Доска", description: "Что показывать на доске и как выглядит интерфейс." }),
  Object.freeze({ id: "flow", nav: "Флоу и типы", icon: "i-layers", title: "Флоу и типы", description: "Пресеты этапов и редактор типов карточек." }),
  Object.freeze({ id: "release", nav: "Релиз и проверки", icon: "i-flag", title: "Релиз и проверки", description: "Проверки, которые должны пройти до перехода карточки в Pre-release." }),
  Object.freeze({ id: "automation", nav: "Автоматизация", icon: "i-bolt", title: "Автоматизация", description: "Что оркестратор делает без участия человека." }),
  Object.freeze({ id: "notifications", nav: "Уведомления", icon: "i-bell", title: "Уведомления", description: "Какие события и по каким каналам приходят. Строка - событие, столбец - канал." }),
  Object.freeze({ id: "experiments", nav: "Эксперименты", icon: "i-activity", title: "Эксперименты", description: "Веса боли, параметры запуска и журнал экспериментов." }),
  Object.freeze({ id: "data", nav: "Данные", icon: "i-database", title: "Данные", description: "Где лежит база оркестратора и сколько места она занимает." }),
  Object.freeze({ id: "all", nav: "Все настройки", icon: "i-sliders", title: "Все настройки", description: "Реестр §6.6: значение, тип и описание каждого ключа. Секреты показываются флагом." }),
  Object.freeze({ id: "soul", nav: "Роли и Соул", icon: "i-user", title: "Роли и Соул", description: "Соул владельца, вставки оркестратора и история версий." })
]);
var PATH_BY_SECTION = Object.freeze(Object.fromEntries(SECTIONS.map((section) => [
  section.id,
  section.id === "models" ? "/settings/models" : "/settings/" + section.id
])));
var SUBROUTES = Object.freeze([
  ...SECTIONS.map((section) => Object.freeze({ path: PATH_BY_SECTION[section.id], label: section.nav })),
  Object.freeze({ path: "/settings/soul/history", label: "История версий" }),
  Object.freeze({ path: "/sidebar", label: "Все настройки в боковой панели" })
]);
var bool = (label3, hint) => ({ kind: "boolean", label: label3, hint });
var int2 = (label3, hint, min, max) => ({ kind: "number", label: label3, hint, min, max, integer: true });
var dec = (label3, hint, min, max) => ({ kind: "number", label: label3, hint, min, max });
var str = (label3, hint, extra = {}) => ({ kind: "string", label: label3, hint, ...extra });
var sel = (label3, hint, options, labels) => ({ kind: "select", label: label3, hint, options, labels });
var secret = (label3, hint) => ({ kind: "secret", label: label3, hint });
var json = (label3, hint, valueType) => ({ kind: "json", label: label3, hint, valueType });
var readonly = (label3, hint) => ({ kind: "readonly", label: label3, hint });
function registryOf(section, specs) {
  return Object.entries(specs).map(([key, spec]) => [key, { section, ...spec }]);
}
var REGISTRY = new Map([
  ...registryOf("models", {
    "pool.models": json("Модели пула", "Имя модели, слоты, maxWorkers и поддержка картинок.", "array"),
    "pool.branch": str("Ветка цикла среза", "Сюда интегрируются принятые срезы."),
    "pool.slotSemantics": sel("Слот пула", "exclusive - один кодер, pair - кодер и ревьюер одной модели.", ["exclusive", "pair"], { exclusive: "Один кодер", pair: "Кодер + ревьюер" }),
    "review.wipLimit": int2("Лимит Review", "Сколько карточек в Review, пока новые старты кодеров запрещены.", 1, 10),
    "agents.maxSessionMinutes": int2("Максимальная сессия", "Минут жизни агента до пересоздания по TTL.", 1, 1440),
    "agents.maxContextTokens": int2("Контекст агента", "Порог контекста, после которого сессия сворачивается.", 0, Number.MAX_SAFE_INTEGER),
    "agents.maxWorkersWarn": int2("Порог воркеров", "Предупреждение о числе кодеров на модель.", 1, 64),
    "agents.stalePingMin": int2("Порог зависания", "Минут без контакта с агентом до пометки «завис».", 1, 120),
    "agents.stallMin": int2("Порог перехвата", "Минут без действий, файлов и отчёта до признака «завис» и штатного перехвата.", 1, 1440)
  }),
  ...registryOf("access", {
    "git.token": secret("Git-токен", "Чтение и запись репозитория. Текущее значение не показывается."),
    "access.dataAuth": bool("Требовать data-токен", "Токен обязателен даже с loopback-адреса."),
    "access.tokenHash": readonly("Хэш data-токена", "Значение не отдаётся: только флаг «задан»."),
    "secretKeySource": sel("Источник ключа секретов", "Откуда берётся ключ шифрования секретов.", ["env", ".dsh/.secret"])
  }),
  ...registryOf("board", {
    "board.mode": sel("Режим доски", "kanban - обычный, release - по релизам.", ["kanban", "release"]),
    "board.intakeOpen": bool("Принимать из Triage", "Открыт ли вход новым карточкам."),
    "board.stop": bool("Стоп-кран доски", "Останавливает работу оркестратора до выключения."),
    "board.doneLimit": int2("Лимит Done", "Сколько завершённых карточек держать на доске.", 0, 1e3),
    "board.archiveAfterDays": int2("Архив: порог, дней", "После порога карточка уходит в архив.", 0, 3650),
    "board.theme": sel("Тема", "Тема панели.", ["system", "light", "dark"], { system: "Системная", light: "Светлая", dark: "Тёмная" }),
    "board.density": sel("Плотность", "Плотность интерфейса.", ["comfortable", "compact"], { comfortable: "Комфортная", compact: "Компактная" })
  }),
  ...registryOf("flow", {
    "flow.presets": json("Пресеты флоу", "Этапы и переходы пресетов.", "array"),
    "flow.types": json("Типы карточек", "Цвет, пресет, Testing и картинки каждого типа.", "array"),
    "flow.manualMode": bool("Ручной режим флоу", "Останавливать переходы до решения оркестратора.")
  }),
  ...registryOf("release", {
    "release.sourceBranch": str("Исходная ветка", "Интеграционная ветка, откуда берётся релиз."),
    "release.branchPattern": str("Шаблон релизной ветки", "Имя релизной ветки по шаблону."),
    "release.targetBranch": str("Целевая ветка", "Куда мержится релиз."),
    "release.checks": json("Проверки релиза", "Команда, обязательность, таймаут и when каждой проверки.", "array"),
    "release.ciTimeoutMin": int2("Таймаут CI", "Сколько минут ждать CI релиза.", 1, 240),
    "release.pushBy": sel("Кто пушит релиз", "Владелец, оркестратор или автоматически.", ["owner", "orchestrator", "auto"]),
    "release.gitProvider": sel("Провайдер", "auto - GitHub при токене, иначе manual.", ["auto", "github", "manual"], { auto: "Авто", github: "GitHub", manual: "manual" }),
    "release.autoPush": bool("Авто-пуш", "Пушить срез после зелёных проверок."),
    "release.autoMergePr": bool("Авто-мерж ПР", "Мержить ПР после зелёного CI и approve."),
    "release.blockRemindMin": int2("Напоминание блокировки", "Как часто напоминать о заблокированных мержах.", 0, 1440),
    "integrate.preCheck": bool("Проверки перед интеграцией", "Гонять проверки перед мержем среза.")
  }),
  ...registryOf("automation", {
    "automation.autoRetry": bool("Авто-ретраи", "Повторять упавшие проверки до двух раз."),
    "automation.failoverModels": bool("Failover моделей", "Переводить карточку на резервную модель при сбое провайдера."),
    "automation.sandboxWrite": sel("Режим записи", "Права песочницы: full, confirm или readonly.", ["full", "confirm", "readonly"], { full: "Полный доступ", confirm: "С подтверждением", readonly: "Только чтение" }),
    "automation.agentCannotChangeSettings": bool("Агент не меняет настройки", "Воркеры могут только предложить изменение."),
    "automation.leadCanChangeSettings": bool("Оркестратор меняет по команде", "Только по явной команде владельца из чата."),
    "automation.errorBudgetWindowCards": int2("Окно бюджета ошибок", "Сколько карточек смотреть для доли красных.", 5, 200),
    "automation.errorBudgetMaxRedPct": int2("Бюджет ошибок, %", "Порог красных в окне бюджета.", 1, 100),
    "tick.intervalSec": int2("Интервал тика", "Период тика оркестратора, секунд.", 1, 3600),
    "suspended.remindMin": int2("Напоминание suspended", "Как часто напоминать о suspended-карточках.", 0, 1440),
    "prev.waitRemindMin": int2("Ожидание prev", "Сколько минут ждать prev-карточку перед напоминанием.", 1, 10080),
    "orchestration.singleOrchestrator": bool("Один оркестратор", "Один оркестратор на проект."),
    "stages.required": bool("Требовать замеры этапов", "Агент обязан писать stage-замеры."),
    "slice.maxFiles": int2("Файлов в срезе", "Сколько файлов может менять один срез.", 1, 20),
    "retry.backoff": sel("Паузы повторов", "Интервалы повторов в секундах.", ["10/30/60", "30/60/120"]),
    "brief.injectLimit": sel("Что в брифе", "Только id (ids) или полные тексты (full).", ["ids", "full"], { ids: "Только id", full: "Полные тексты" }),
    "worktree.syncBeforeCommit": bool("Синхронизация worktree", "Синхронизировать с веткой перед коммитом."),
    "agent.reuse": bool("Переиспользовать агентов", "Живой агент вместо нового на каждую карточку."),
    "agentCannotChangeSettings": readonly("Легаси-алиас", "Устаревший ключ: читается только для старых БД.")
  }),
  ...registryOf("notifications", {
    "notifications.events": json("Матрица уведомлений", "Событие × канал (чат, тост, звук).", "object"),
    "notifications.sound": sel("Звук уведомления", "Щелчок, уву или без звука.", ["click", "uwu", "none"], { click: "Щелчок", uwu: "Уву", none: "Без" }),
    "notifications.volume": dec("Громкость", "Громкость звука уведомлений, 0..1.", 0, 1)
  }),
  ...registryOf("experiments", {
    "experiments.painWeights": json("Веса боли", "Вес каждой метрики в функции боли.", "object"),
    "experiments.maxConcurrent": int2("maxConcurrent", "Сколько экспериментов идёт одновременно.", 1, 16),
    "experiments.nStopCards": int2("nStop карточек", "Сколько карточек на руку до остановки.", 1, 1e3),
    "experiments.nStopEvents": int2("nStop событий", "Сколько событий на руку до остановки.", 1, 1e4),
    "experiments.killCriterion": dec("kill-критерий", "Доля ухудшения, при которой эксперимент останавливается (0..1).", 0, 1),
    "experiments.calibrationWindow": int2("Окно калибровки", "Окно калибровки k, карточек; 0 — вся история.", 0, 180)
  }),
  ...registryOf("data", {
    "storage.maxDbBytes": int2("Предел базы", "Предел размера базы, байт.", 256 * 1024 * 1024, 1024 * 1024 * 1024),
    "storage.backupKeep": int2("Хранить backup", "Сколько backup-копий держать.", 1, 100),
    "storage.eventsDays": int2("События, дней", "Сколько дней хранить события.", 1, 3650),
    "storage.measurementDays": int2("Замеры, дней", "Сколько дней хранить замеры.", 1, 3650),
    "storage.retentionDays": int2("Ретенция журнала", "Общая ретенция событий, дней; 0 - хранить всё.", 0, Number.MAX_SAFE_INTEGER),
    "storage.pruneToMb": int2("Prune до", "До какого размера чистить базу, МБ; 0 - не чистить.", 0, Number.MAX_SAFE_INTEGER)
  }),
  ...registryOf("data", {
    "migration.complete": readonly("Миграция завершена", "Маркер полноты переноса доски в store."),
    "migration.at": readonly("Миграция: время", "Когда маркер записан."),
    "migration.counts": readonly("Миграция: числа", "Карточки, комментарии и замеры на момент переноса.")
  })
]);
var KEY_PATTERNS = Object.freeze([
  { pattern: /^role\.soul\./, spec: { section: "soul", kind: "readonly", label: "Соул роли", hint: "Правится в разделе «Роли и Соул»." } },
  { pattern: /^role\.insertions\./, spec: { section: "soul", kind: "readonly", label: "Вставки роли", hint: "Правятся в разделе «Роли и Соул»." } },
  { pattern: /^secret\./, spec: { section: "access", kind: "secret", label: "Секрет", hint: "Значение не отдаётся: только флаг «задан»." } }
]);
function kindOfType(type, editable) {
  if (editable === false) return "readonly";
  switch (type) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "select":
      return "select";
    case "secret":
      return "secret";
    case "json":
      return "json";
    default:
      return "string";
  }
}
function settingMeta(key, value, entry) {
  const known2 = REGISTRY.get(key);
  if (known2) return known2;
  const pattern = KEY_PATTERNS.find((rule) => rule.pattern.test(key));
  if (pattern) return pattern.spec;
  if (entry?.section || entry?.type) {
    return {
      section: SECTIONS.some((item) => item.id === entry.section) ? entry.section : "all",
      kind: kindOfType(entry.type, entry.editable),
      label: String(key).replace(/^process\./, ""),
      hint: entry.description || (entry.source && entry.source !== "store" ? "Настройка процесса: значение из " + entry.source + "." : void 0)
    };
  }
  const section = SECTIONS.some((item) => item.id === key.split(".")[0]) ? key.split(".")[0] : "all";
  return { section, kind: inferKind(value), label: key, hint: "Ключа нет в клиентском реестре: тип выведен из значения.", unknown: true };
}
function inferKind(value) {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (typeof value === "string") return "string";
  if (value !== null && typeof value === "object" && !Array.isArray(value) && typeof value.set === "boolean") return "secret";
  return "json";
}
function isPlainObject2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isSecretMark(value) {
  return isPlainObject2(value) && Object.keys(value).length === 1 && typeof value.set === "boolean";
}
function flattenSettings(tree, prefix = "") {
  if (!isPlainObject2(tree)) throw new ToolError("MALFORMED", "Дерево настроек - не объект");
  const entries = [];
  for (const [name, value] of Object.entries(tree)) {
    const key = prefix ? prefix + "." + name : name;
    const leaf = REGISTRY.has(key) || isSecretMark(value) || !isPlainObject2(value) || Object.keys(value).length === 0;
    if (leaf) entries.push({ key, value, secret: isSecretMark(value) });
    else entries.push(...flattenSettings(value, key));
  }
  return entries.sort((left, right) => left.key.localeCompare(right.key));
}
function registryEntryOf(raw) {
  if (!isPlainObject2(raw) || typeof raw.key !== "string" || !raw.key) return null;
  return {
    key: raw.key,
    value: raw.value,
    secret: isSecretMark(raw.value),
    source: typeof raw.source === "string" ? raw.source : "store",
    type: typeof raw.type === "string" ? raw.type : null,
    section: typeof raw.section === "string" ? raw.section : null,
    editable: raw.editable !== false,
    description: typeof raw.description === "string" ? raw.description : ""
  };
}
function parseSettings2(value) {
  if (!isPlainObject2(value)) throw new ToolError("MALFORMED", "Ответ настроек - не объект");
  const registry = Array.isArray(value.registry) ? value.registry.map(registryEntryOf).filter(Boolean) : null;
  if (registry === null && !isPlainObject2(value.settings)) throw new ToolError("MALFORMED", "В ответе нет дерева settings");
  const entries = /* @__PURE__ */ new Map();
  for (const entry of registry ?? []) entries.set(entry.key, entry);
  if (isPlainObject2(value.settings)) {
    for (const entry of flattenSettings(value.settings)) if (!entries.has(entry.key)) entries.set(entry.key, entry);
  }
  if (registry !== null) {
    for (const key of REGISTRY.keys()) {
      if (!entries.has(key)) entries.set(key, { key, value: void 0, missing: true, source: "store", editable: false });
    }
  }
  return [...entries.values()].sort((left, right) => left.key.localeCompare(right.key));
}
async function loadSettings2(transport) {
  return parseSettings2(await transport.settings());
}
function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (isPlainObject2(value)) {
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}
function initialDraft(meta, entry) {
  if (meta.kind === "secret") return "";
  if (meta.kind === "json") return JSON.stringify(entry.value, null, 2);
  if (meta.kind === "readonly") return "";
  return entry.value;
}
function fieldView(entry, drafts) {
  const meta = settingMeta(entry.key, entry.value, entry);
  const edited = Object.prototype.hasOwnProperty.call(drafts, entry.key);
  const draft = edited ? drafts[entry.key] : initialDraft(meta, entry);
  return { entry, meta, draft, edited, dirty: edited && isDirty(entry, meta, draft) };
}
function isDirty(entry, meta, draft) {
  if (meta.kind === "readonly") return false;
  if (meta.kind === "secret") return typeof draft === "string" && draft !== "";
  try {
    return stableJson(toValue(meta, draft)) !== stableJson(entry.value);
  } catch {
    return true;
  }
}
function toValue(meta, draft) {
  if (meta.kind === "number") {
    if (typeof draft === "string" && draft.trim() === "") return Number.NaN;
    return Number(draft);
  }
  if (meta.kind === "json") return typeof draft === "string" ? JSON.parse(draft) : draft;
  return draft;
}
function validateDraft(meta, draft) {
  switch (meta.kind) {
    case "readonly":
      return "Ключ только для чтения";
    case "boolean":
      return typeof draft === "boolean" ? null : "Включи или выключи";
    case "number": {
      if (draft === "" || draft === null || draft === void 0) return "Введи число";
      const value = Number(draft);
      if (!Number.isFinite(value)) return "Введи число";
      if (meta.integer && !Number.isInteger(value)) return "Нужно целое число";
      if (meta.min !== void 0 && value < meta.min) return "Не меньше " + meta.min;
      if (meta.max !== void 0 && value > meta.max) return "Не больше " + meta.max;
      return null;
    }
    case "select":
      return (meta.options ?? []).includes(String(draft)) ? null : "Выбери значение из списка";
    case "string":
      return typeof draft === "string" && draft.trim() ? null : "Строка не может быть пустой";
    case "secret":
      return typeof draft === "string" && draft ? null : "Введи новый секрет";
    case "json": {
      let parsed;
      try {
        parsed = typeof draft === "string" ? JSON.parse(draft) : draft;
      } catch {
        return "Невалидный JSON";
      }
      if (meta.valueType === "array" && !Array.isArray(parsed)) return "Ожидается JSON-массив";
      if (meta.valueType === "object" && !isPlainObject2(parsed)) return "Ожидается JSON-объект";
      return null;
    }
    default:
      return null;
  }
}
function formatSettingValue(value) {
  if (value === void 0) return "не задано";
  if (isSecretMark(value)) return value.set ? "задан" : "не задан";
  if (value === "") return "не задан";
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return String(value);
}
function unitOf(key) {
  if (/(Minutes|Min)$/.test(key)) return "мин";
  if (/Sec$/.test(key)) return "сек";
  if (/Tokens$/.test(key)) return "токенов";
  if (/Days$/.test(key)) return "дней";
  if (/Pct$/.test(key)) return "%";
  if (/Bytes$/.test(key)) return "байт";
  if (/Mb$/.test(key)) return "МБ";
  if (key === "notifications.volume" || key === "experiments.killCriterion") return "доля";
  return "";
}
function kindLabel(kind) {
  switch (kind) {
    case "boolean":
      return "переключатель";
    case "number":
      return "число";
    case "select":
      return "выбор";
    case "string":
      return "строка";
    case "secret":
      return "секрет";
    case "json":
      return "JSON";
    default:
      return "только чтение";
  }
}
function groupSettings(entries) {
  const groups = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const dot = entry.key.indexOf(".");
    const prefix = dot > 0 ? entry.key.slice(0, dot) : "общие";
    const list = groups.get(prefix) ?? [];
    list.push(entry);
    groups.set(prefix, list);
  }
  return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([prefix, list]) => ({ prefix, entries: list }));
}
function describeError7(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return { message, hint: "У инструмента нет роута панели: проверьте, что плагин оркестратора загружен." };
  }
  if (cause?.code === "MALFORMED") {
    return { message, hint: "Ответ не совпал с контрактом: обновите панель и плагин." };
  }
  return { message };
}
async function changeSetting(transport, key, value, ownerInstruction) {
  if (typeof transport?.call !== "function") throw notConnected("settingsChange");
  const args = { key, value };
  if (typeof ownerInstruction === "string" && ownerInstruction.trim()) args.ownerInstruction = ownerInstruction.trim();
  return transport.call("settingsChange", args);
}
async function callTool2(transport, name, args) {
  if (typeof transport?.call !== "function") throw notConnected(name);
  return transport.call(name, args);
}
function readPath() {
  const hash = String(globalThis.location?.hash ?? "").replace(/^#/, "");
  return hash.startsWith("/") ? hash : "/settings";
}
function useRoutePath(initial) {
  const [current, setCurrent] = (0, import_react17.useState)(() => initial ?? readPath());
  (0, import_react17.useEffect)(() => {
    const onChange = () => setCurrent(readPath());
    globalThis.addEventListener?.("hashchange", onChange);
    return () => globalThis.removeEventListener?.("hashchange", onChange);
  }, []);
  const navigate = (0, import_react17.useCallback)((next) => {
    setCurrent(next);
    if (!initial && globalThis.location) globalThis.location.hash = next;
  }, [initial]);
  return [current, navigate];
}
function sectionOfPath(path2) {
  const clean = String(path2 ?? "").replace(/\/+$/, "") || "/settings";
  if (clean === "/sidebar") return "sidebar";
  const match = /^\/settings(?:\/(.*))?$/.exec(clean);
  if (!match) return "models";
  const rest = match[1] ?? "";
  if (!rest) return "models";
  if (rest === "soul") return "soul";
  if (rest === "soul/history") return "soul-history";
  return SECTIONS.some((section) => section.id === rest) ? rest : "models";
}
function pathOfSection(id) {
  if (id === "sidebar") return "/sidebar";
  if (id === "soul-history") return "/settings/soul/history";
  return PATH_BY_SECTION[id] ?? "/settings";
}
function useSettings(transport) {
  const [state, setState] = (0, import_react17.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react17.useState)(0);
  const [drafts, setDrafts] = (0, import_react17.useState)({});
  const [errors, setErrors] = (0, import_react17.useState)({});
  const [saving, setSaving] = (0, import_react17.useState)(false);
  const [toast, setToast] = (0, import_react17.useState)(null);
  const [instructions, setInstructions] = (0, import_react17.useState)({});
  const [needsInstruction, setNeedsInstruction] = (0, import_react17.useState)({});
  const reload = (0, import_react17.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react17.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.entries ? prev : { status: "loading" });
    loadSettings2(transport).then(
      (entries2) => {
        if (alive) setState({ status: entries2.length ? "ready" : "empty", entries: entries2 });
      },
      (cause) => {
        if (!alive) return;
        setState((prev) => ({
          status: cause?.code === "OFFLINE" ? "offline" : "error",
          error: describeError7(cause),
          lastEntries: prev.entries ?? prev.lastEntries
        }));
      }
    );
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  (0, import_react17.useEffect)(() => {
    if (!toast) return void 0;
    const timer = setTimeout(() => setToast(null), 4e3);
    return () => clearTimeout(timer);
  }, [toast]);
  const entries = state.entries ?? state.lastEntries ?? [];
  const views = (0, import_react17.useMemo)(() => new Map(entries.map((entry) => [entry.key, fieldView(entry, drafts)])), [entries, drafts]);
  const dirtyKeys = (0, import_react17.useMemo)(
    () => [...views.values()].filter((view) => view.dirty).map((view) => view.entry.key).sort(),
    [views]
  );
  const setDraft = (0, import_react17.useCallback)((key, value) => {
    setDrafts((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setToast(null);
  }, []);
  const resetDraft = (0, import_react17.useCallback)((key) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  const discard = (0, import_react17.useCallback)(() => {
    setDrafts({});
    setErrors({});
    setInstructions({});
    setNeedsInstruction({});
  }, []);
  const setInstruction = (0, import_react17.useCallback)((key, text) => {
    setInstructions((prev) => ({ ...prev, [key]: text }));
  }, []);
  const clearInstruction = (0, import_react17.useCallback)((key) => {
    setInstructions((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setNeedsInstruction((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  const save = (0, import_react17.useCallback)(async (only) => {
    const keys = (only ?? dirtyKeys).filter((key) => views.get(key)?.dirty);
    if (!keys.length) return true;
    const problems = {};
    for (const key of keys) {
      const problem = validateDraft(views.get(key).meta, views.get(key).draft);
      if (problem) problems[key] = problem;
    }
    if (Object.keys(problems).length) {
      setErrors((prev) => ({ ...prev, ...problems }));
      setToast({ tone: "error", text: "Есть ошибки: исправь поля с красной отметкой" });
      return false;
    }
    setSaving(true);
    let saved = 0;
    let failed = false;
    for (const key of keys) {
      const view = views.get(key);
      try {
        await changeSetting(transport, key, toValue(view.meta, view.draft), instructions[key]);
        saved += 1;
        resetDraft(key);
        clearInstruction(key);
      } catch (cause) {
        failed = true;
        const message = cause?.message ?? String(cause);
        setErrors((prev) => ({ ...prev, [key]: message }));
        if (cause?.code === "NEEDS_OWNER_INSTRUCTION") setNeedsInstruction((prev) => ({ ...prev, [key]: true }));
        setToast({ tone: "error", text: message });
        break;
      }
    }
    setSaving(false);
    if (saved) {
      setToast({ tone: "success", text: "Сохранено настроек: " + saved });
      reload();
    }
    return !failed;
  }, [clearInstruction, dirtyKeys, instructions, reload, resetDraft, transport, views]);
  return {
    state,
    entries,
    views,
    dirtyKeys,
    errors,
    saving,
    toast,
    instructions,
    needsInstruction,
    setToast,
    setDraft,
    resetDraft,
    setInstruction,
    discard,
    save,
    reload
  };
}
function parseSoul(value) {
  if (!isPlainObject2(value)) throw new ToolError("MALFORMED", "Ответ Соула - не объект");
  return {
    role: typeof value.role === "string" ? value.role : "",
    soul: typeof value.soul === "string" ? value.soul : "",
    insertions: Array.isArray(value.insertions) ? value.insertions : [],
    versions: Array.isArray(value.versions) ? value.versions : []
  };
}
function useSoul(transport, role) {
  const [state, setState] = (0, import_react17.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react17.useState)(0);
  const reload = (0, import_react17.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react17.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data ? prev : { status: "loading" });
    if (typeof transport?.soul !== "function") {
      setState({ status: "error", error: { message: "Транспорт не умеет читать Соул: нет метода soul" } });
      return void 0;
    }
    transport.soul(role).then(
      (value) => {
        if (alive) setState({ status: "ready", data: parseSoul(value) });
      },
      (cause) => {
        if (!alive) return;
        setState((prev) => ({
          status: cause?.code === "OFFLINE" ? "offline" : "error",
          error: describeError7(cause),
          lastData: prev.data ?? prev.lastData
        }));
      }
    );
    return () => {
      alive = false;
    };
  }, [transport, role, attempt]);
  return [state, reload];
}
function NotConnected3({ what }) {
  return /* @__PURE__ */ import_react16.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "не подключено: ", what);
}
function Switch({ checked, onChange, label: label3, disabled }) {
  return /* @__PURE__ */ import_react16.default.createElement("label", { className: "switch" }, /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      type: "checkbox",
      checked: checked === true,
      disabled,
      "aria-label": label3,
      onChange: (event) => onChange(event.target.checked)
    }
  ), /* @__PURE__ */ import_react16.default.createElement("span", { className: "switch-track" }));
}
function Seg({ label: label3, value, options, labels, onChange, disabled }) {
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "seg", role: "group", "aria-label": label3 }, options.map((option) => /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      key: option,
      type: "button",
      className: option === value ? "is-active" : void 0,
      "aria-pressed": option === value,
      disabled,
      onClick: () => onChange(option)
    },
    labels?.[option] ?? option
  )));
}
function NumberControl({ id, meta, draft, invalid, onChange }) {
  const input = /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      id,
      className: "input",
      type: "number",
      min: meta.min,
      max: meta.max,
      step: meta.integer ? 1 : "any",
      value: draft,
      "aria-invalid": invalid,
      onChange: (event) => onChange(event.target.value)
    }
  );
  const unit = meta.unit ?? "";
  return unit ? /* @__PURE__ */ import_react16.default.createElement("div", { className: "unit-input" }, input, /* @__PURE__ */ import_react16.default.createElement("span", null, unit)) : input;
}
function SelectControl({ id, meta, draft, invalid, onChange }) {
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react16.default.createElement("select", { id, className: "select", value: String(draft), "aria-invalid": invalid, onChange: (event) => onChange(event.target.value) }, (meta.options ?? []).map((option) => /* @__PURE__ */ import_react16.default.createElement("option", { key: option, value: option }, meta.labels?.[option] ?? option))), /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }));
}
function TextControl({ id, draft, invalid, onChange }) {
  return /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      id,
      className: "input",
      type: "text",
      value: String(draft ?? ""),
      "aria-invalid": invalid,
      onChange: (event) => onChange(event.target.value)
    }
  );
}
function JsonControl({ id, meta, draft, invalid, onChange }) {
  return /* @__PURE__ */ import_react16.default.createElement(
    "textarea",
    {
      id,
      className: "set-json",
      "aria-label": meta.label,
      "aria-invalid": invalid,
      spellCheck: false,
      value: String(draft ?? ""),
      onChange: (event) => onChange(event.target.value)
    }
  );
}
function SecretControl({ id, entry, draft, invalid, onChange }) {
  const set = isSecretMark(entry.value) && entry.value.set === true;
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-secret" }, /* @__PURE__ */ import_react16.default.createElement("code", { className: "setall-secret-value" + (set ? "" : " is-empty") }, set ? "задан" : "не задан"), /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      id,
      className: "input",
      type: "password",
      autoComplete: "off",
      spellCheck: false,
      placeholder: "Новое значение",
      "aria-invalid": invalid,
      value: typeof draft === "string" ? draft : "",
      onChange: (event) => onChange(event.target.value)
    }
  ));
}
var LIST_SPECS = Object.freeze({
  "pool.models": {
    addLabel: "Добавить модель",
    empty: { model: "", count: 1, maxWorkers: 1, supportsImages: false },
    columns: [
      { key: "model", label: "Модель", type: "text" },
      { key: "supportsImages", label: "Картинки", type: "switch" },
      { key: "count", label: "Слотов", type: "number", min: 1, max: 32 },
      { key: "maxWorkers", label: "maxWorkers", type: "number", min: 1, max: 64 }
    ]
  },
  "release.checks": {
    addLabel: "Добавить проверку",
    empty: { name: "", command: "", required: true, timeoutMin: 5, when: "pre-push" },
    columns: [
      { key: "required", label: "Обяз.", type: "switch" },
      { key: "name", label: "Проверка", type: "text" },
      { key: "command", label: "Команда", type: "text" },
      { key: "timeoutMin", label: "Таймаут", type: "number", min: 1, max: 120 },
      { key: "when", label: "when", type: "select", options: ["pre-push", "post-merge"] }
    ]
  },
  "flow.types": {
    addLabel: "Добавить тип",
    empty: { name: "", color: "#93C5FD", preset: "standard", testing: false, needsImages: false },
    columns: [
      { key: "name", label: "Тип", type: "text" },
      { key: "color", label: "Цвет", type: "color" },
      { key: "preset", label: "Пресет", type: "text" },
      { key: "testing", label: "Testing", type: "switch" },
      { key: "needsImages", label: "Картинки", type: "switch" }
    ]
  }
});
function ListCell({ column, value, label: label3, onChange }) {
  if (column.type === "switch") return /* @__PURE__ */ import_react16.default.createElement(Switch, { checked: value === true, label: label3, onChange });
  if (column.type === "number") {
    return /* @__PURE__ */ import_react16.default.createElement("input", { className: "input input-sm", type: "number", min: column.min, max: column.max, value, "aria-label": label3, onChange: (event) => onChange(Number(event.target.value)) });
  }
  if (column.type === "select") {
    return /* @__PURE__ */ import_react16.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react16.default.createElement("select", { className: "select dense", value: String(value ?? ""), "aria-label": label3, onChange: (event) => onChange(event.target.value) }, (column.options ?? []).map((option) => /* @__PURE__ */ import_react16.default.createElement("option", { key: option, value: option }, option))), /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }));
  }
  if (column.type === "color") {
    return /* @__PURE__ */ import_react16.default.createElement("input", { className: "type-color", type: "color", value: String(value ?? "#000000"), "aria-label": label3, onChange: (event) => onChange(event.target.value) });
  }
  return /* @__PURE__ */ import_react16.default.createElement("input", { className: "input input-sm", type: "text", value: String(value ?? ""), "aria-label": label3, onChange: (event) => onChange(event.target.value) });
}
function ListEditor({ keyName, spec, value, onChange }) {
  const rows = Array.isArray(value) ? value : [];
  const patch = (index, column, next) => onChange(rows.map((row, i) => i === index ? { ...row, [column]: next } : row));
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-models" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-model-row set-model-head" }, spec.columns.map((column) => /* @__PURE__ */ import_react16.default.createElement("span", { key: column.key }, column.label)), /* @__PURE__ */ import_react16.default.createElement("span", null)), rows.length === 0 ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "field-hint" }, "Список пуст.") : null, rows.map((row, index) => /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-model-row", key: index, "data-row": index }, spec.columns.map((column) => /* @__PURE__ */ import_react16.default.createElement(
    ListCell,
    {
      key: column.key,
      column,
      value: row?.[column.key],
      label: keyName + "[" + index + "]." + column.key,
      onChange: (next) => patch(index, column.key, next)
    }
  )), /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn-icon", type: "button", "aria-label": "Удалить строку " + (index + 1), onClick: () => onChange(rows.filter((_, i) => i !== index)) }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-trash", "aria-hidden": "true" })))), /* @__PURE__ */ import_react16.default.createElement("div", null, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => onChange([...rows, { ...spec.empty }]) }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }), spec.addLabel)));
}
var SOURCE_LABELS = Object.freeze({ store: "store", "process-config": "process-config", pool: "pool" });
function SettingBlock({ view, error, onChange, onReset, onSave, saving, needsInstruction, instruction, onInstruction }) {
  const { entry, meta, draft, dirty } = view;
  const id = "set-" + entry.key.replace(/[^a-z0-9]+/gi, "-");
  const invalid = Boolean(error);
  let control;
  if (entry.missing) {
    return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-row", "data-setting": entry.key }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-row-head" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "setall-key" }, meta.label ?? entry.key), /* @__PURE__ */ import_react16.default.createElement("span", { className: "setall-kind" }, kindLabel(meta.kind))), meta.hint ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-desc" }, meta.hint) : null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-control" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "не задано")));
  }
  switch (meta.kind) {
    case "boolean":
      control = /* @__PURE__ */ import_react16.default.createElement(Switch, { checked: draft === true, label: meta.label, onChange });
      break;
    case "number":
      control = /* @__PURE__ */ import_react16.default.createElement(NumberControl, { id, meta: { ...meta, unit: meta.unit ?? unitOf(entry.key) }, draft, invalid, onChange });
      break;
    case "select":
      control = (meta.options ?? []).length <= 3 ? /* @__PURE__ */ import_react16.default.createElement(Seg, { label: meta.label, value: String(draft), options: meta.options ?? [], labels: meta.labels, onChange }) : /* @__PURE__ */ import_react16.default.createElement(SelectControl, { id, meta, draft, invalid, onChange });
      break;
    case "secret":
      control = /* @__PURE__ */ import_react16.default.createElement(SecretControl, { id, entry, draft, invalid, onChange });
      break;
    case "readonly":
      control = /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, formatSettingValue(entry.value));
      break;
    case "json":
      control = LIST_SPECS[entry.key] && Array.isArray(entry.value) ? /* @__PURE__ */ import_react16.default.createElement(ListEditor, { keyName: entry.key, spec: LIST_SPECS[entry.key], value: draft, onChange }) : /* @__PURE__ */ import_react16.default.createElement(JsonControl, { id, meta, draft, invalid, onChange });
      break;
    default:
      control = /* @__PURE__ */ import_react16.default.createElement(TextControl, { id, draft, invalid, onChange });
  }
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-row" + (error ? " has-error" : ""), "data-setting": entry.key }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-row-head" }, /* @__PURE__ */ import_react16.default.createElement("label", { className: "setall-key", id: id + "-label", htmlFor: id }, meta.label ?? entry.key), /* @__PURE__ */ import_react16.default.createElement("span", { className: "setall-kind" }, kindLabel(meta.kind), meta.unknown ? " · вне реестра" : "", entry.source && entry.source !== "store" ? " · " + (SOURCE_LABELS[entry.source] ?? entry.source) : "")), meta.label && meta.label !== entry.key ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-desc set-mono" }, entry.key) : null, meta.hint ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-desc" }, meta.hint) : null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-control" }, control), error ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-error", role: "alert" }, error) : null, needsInstruction ? /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-actions" }, /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      className: "input",
      type: "text",
      "aria-label": "Команда владельца для " + entry.key,
      placeholder: "Команда владельца: цитата или пересказ",
      value: instruction ?? "",
      onChange: (event) => onInstruction(event.target.value)
    }
  ), /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: saving || !String(instruction ?? "").trim(), onClick: onSave }, "Повторить с командой")) : null, dirty ? /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-actions" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: saving, onClick: onSave }, "Сохранить"), /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", disabled: saving, onClick: onReset }, "Сбросить")) : null);
}
var GROUPS = Object.freeze({
  models: [
    { title: "Пул воркеров", keys: ["pool.models", "pool.branch", "pool.slotSemantics"] },
    { title: "Лимиты", keys: ["review.wipLimit", "agents.maxSessionMinutes", "agents.maxContextTokens", "agents.maxWorkersWarn", "agents.stalePingMin", "agents.stallMin", "agent.reuse"] }
  ],
  access: [
    { title: "Секреты", keys: ["git.token", "secretKeySource"] },
    { title: "Data-интерфейс", keys: ["access.dataAuth", "access.tokenHash"] }
  ],
  board: [
    { title: "Поведение доски", keys: ["board.mode", "board.intakeOpen", "board.stop", "board.doneLimit", "board.archiveAfterDays"] },
    { title: "Вид", keys: ["board.theme", "board.density"] }
  ],
  flow: [
    { title: "Флоу", keys: ["flow.manualMode", "flow.presets"] },
    { title: "Типы карточек", keys: ["flow.types"] }
  ],
  release: [
    { title: "Ветки", keys: ["release.sourceBranch", "release.branchPattern", "release.targetBranch"] },
    { title: "Проверки", keys: ["release.checks", "release.ciTimeoutMin", "integrate.preCheck"] },
    { title: "Пуш и мерж", keys: ["release.pushBy", "release.gitProvider", "release.autoPush", "release.autoMergePr", "release.blockRemindMin"] }
  ],
  automation: [
    { title: "Что делает оркестратор", keys: ["automation.autoRetry", "automation.failoverModels", "automation.sandboxWrite", "automation.agentCannotChangeSettings", "automation.leadCanChangeSettings", "automation.errorBudgetWindowCards", "automation.errorBudgetMaxRedPct"] },
    { title: "Тик и ожидания", keys: ["tick.intervalSec", "suspended.remindMin", "prev.waitRemindMin", "orchestration.singleOrchestrator"] },
    { title: "Срезы и брифы", keys: ["stages.required", "slice.maxFiles", "retry.backoff", "brief.injectLimit", "worktree.syncBeforeCommit", "agentCannotChangeSettings"] }
  ],
  notifications: [
    { title: "Каналы", keys: ["notifications.events", "notifications.sound", "notifications.volume"] }
  ],
  experiments: [
    { title: "Параметры", keys: ["experiments.maxConcurrent", "experiments.nStopCards", "experiments.nStopEvents", "experiments.killCriterion", "experiments.calibrationWindow", "experiments.painWeights"] }
  ],
  data: [
    { title: "Хранилище", keys: ["storage.maxDbBytes", "storage.backupKeep", "storage.eventsDays", "storage.measurementDays", "storage.retentionDays", "storage.pruneToMb"] },
    { title: "Миграция доски в store", keys: ["migration.complete", "migration.at", "migration.counts"] }
  ]
});
function groupsOf(sectionId, entries) {
  const present = new Set(entries.map((entry) => entry.key));
  const explicit = GROUPS[sectionId] ?? [];
  const used = new Set(explicit.flatMap((group) => group.keys));
  const groups = explicit.map((group) => ({ title: group.title, entries: group.keys.filter((key) => present.has(key)).map((key) => entries.find((entry) => entry.key === key)) })).filter((group) => group.entries.length > 0);
  const rest = entries.filter((entry) => !used.has(entry.key) && settingMeta(entry.key, entry.value, entry).section === sectionId).sort((left, right) => left.key.localeCompare(right.key));
  if (rest.length) groups.push({ title: "Прочее", entries: rest });
  return groups;
}
function matchesSettingQuery(entry, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const meta = settingMeta(entry.key, entry.value, entry);
  return [entry.key, meta.label ?? "", meta.hint ?? "", (meta.options ?? []).join(" "), entry.source ?? ""].join(" ").toLowerCase().includes(q);
}
function SettingRows({ entries, model }) {
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-group" }, entries.map((entry) => /* @__PURE__ */ import_react16.default.createElement(
    SettingBlock,
    {
      key: entry.key,
      view: model.views.get(entry.key),
      error: model.errors[entry.key],
      saving: model.saving,
      needsInstruction: Boolean(model.needsInstruction[entry.key]),
      instruction: model.instructions[entry.key] ?? "",
      onInstruction: (value) => model.setInstruction(entry.key, value),
      onChange: (value) => model.setDraft(entry.key, value),
      onReset: () => model.resetDraft(entry.key),
      onSave: () => void model.save([entry.key])
    }
  )));
}
function Pane({ section, model, extra }) {
  const groups = groupsOf(section.id, model.entries);
  return /* @__PURE__ */ import_react16.default.createElement("section", { className: "set-pane", "data-pane": section.id, "aria-label": section.title }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-head" }, /* @__PURE__ */ import_react16.default.createElement("h2", null, section.title), /* @__PURE__ */ import_react16.default.createElement("p", null, section.description)), groups.map((group) => /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-group", key: group.title }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "flow-subhead" }, /* @__PURE__ */ import_react16.default.createElement("h3", null, group.title), /* @__PURE__ */ import_react16.default.createElement("span", null, group.entries.length)), /* @__PURE__ */ import_react16.default.createElement(SettingRows, { entries: group.entries, model }))), groups.length === 0 ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-empty" }, "В этом разделе нет настроек: реестр не отдал ни одного ключа.") : null, extra);
}
function ModelsExtra({ model }) {
  const view = model.views.get("pool.models");
  const rows = Array.isArray(view?.draft) ? view.draft : [];
  const slots = rows.reduce((sum, row) => sum + (Number(row?.count) || 0), 0);
  const processWip = model.views.get("process.processWipLimit")?.entry.value;
  const wip = typeof processWip === "number" ? processWip : slots;
  return /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "models-summary" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "models-summary-label" }, "Слотов в пуле"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "models-summary-value" }, slots), /* @__PURE__ */ import_react16.default.createElement("span", { className: "models-summary-note" }, "порог WIP ", wip)), /* @__PURE__ */ import_react16.default.createElement("div", { className: "dsh-catalog" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "dsh-catalog-head" }, /* @__PURE__ */ import_react16.default.createElement("span", null, "Доступно в профиле DSH"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "read-only")), /* @__PURE__ */ import_react16.default.createElement(NotConnected3, { what: "каталог моделей профиля DSH: панель не читает файл профиля" })));
}
function BoardExtra({ model }) {
  const columns = model.views.get("board.columns")?.entry.value;
  const rows = Array.isArray(columns) ? columns : [];
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "col-settings" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "col-settings-head", "aria-hidden": "true" }, /* @__PURE__ */ import_react16.default.createElement("span", null, "Колонка"), /* @__PURE__ */ import_react16.default.createElement("span", null, "id"), /* @__PURE__ */ import_react16.default.createElement("span", null, "WIP-лимит")), rows.length === 0 ? /* @__PURE__ */ import_react16.default.createElement(NotConnected3, { what: "WIP-лимиты колонок: колонки не пришли в реестре" }) : rows.map((column) => /* @__PURE__ */ import_react16.default.createElement("div", { className: "col-settings-row", key: column.id }, /* @__PURE__ */ import_react16.default.createElement("span", null, column.title ?? column.id), /* @__PURE__ */ import_react16.default.createElement("span", { className: "col-id" }, column.id), /* @__PURE__ */ import_react16.default.createElement("input", { className: "input", type: "number", value: column.wipLimit ?? 0, readOnly: true, "aria-label": "WIP-лимит колонки " + column.id }))));
}
function FlowExtra({ model }) {
  const view = model.views.get("flow.presets");
  const presets = Array.isArray(view?.draft) ? view.draft : [];
  if (presets.length === 0) return null;
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "flow-presets" }, presets.map((preset, index) => /* @__PURE__ */ import_react16.default.createElement("article", { className: "flow-preset", key: String(preset?.name ?? index) }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "flow-preset-head" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "flow-preset-title" }, String(preset?.name ?? "пресет " + (index + 1))), /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "read-only")), /* @__PURE__ */ import_react16.default.createElement("div", { className: "flow-stages" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "flow-stage" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "flow-stage-meta" }, "этапов: ", Array.isArray(preset?.stages) ? preset.stages.length : 0))))));
}
function ExperimentsExtra() {
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-group" }, /* @__PURE__ */ import_react16.default.createElement("h3", { className: "setall-group-title" }, "Журнал экспериментов", /* @__PURE__ */ import_react16.default.createElement("span", { className: "count-chip" }, "не подключено")), /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-row" }, /* @__PURE__ */ import_react16.default.createElement(NotConnected3, { what: "журнал экспериментов: у панели нет роута experiments" })));
}
function DataExtra() {
  return /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "field-label" }, "База и обслуживание"), /* @__PURE__ */ import_react16.default.createElement(NotConnected3, { what: "путь и размер базы, экспорт, prune, backup и восстановление" })), /* @__PURE__ */ import_react16.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "Backup, prune и восстановление - только владелец."));
}
function extraOf(sectionId, model) {
  switch (sectionId) {
    case "models":
      return /* @__PURE__ */ import_react16.default.createElement(ModelsExtra, { model });
    case "access":
      return /* @__PURE__ */ import_react16.default.createElement(Component5, null);
    case "board":
      return /* @__PURE__ */ import_react16.default.createElement(BoardExtra, { model });
    case "flow":
      return /* @__PURE__ */ import_react16.default.createElement(FlowExtra, { model });
    case "experiments":
      return /* @__PURE__ */ import_react16.default.createElement(ExperimentsExtra, null);
    case "data":
      return /* @__PURE__ */ import_react16.default.createElement(DataExtra, null);
    default:
      return null;
  }
}
function AllRegistry({ model, compact = false }) {
  const [query, setQuery] = (0, import_react17.useState)("");
  const visible = (0, import_react17.useMemo)(() => model.entries.filter((entry) => matchesSettingQuery(entry, query)), [model.entries, query]);
  const groups = (0, import_react17.useMemo)(() => groupSettings(visible), [visible]);
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall" + (compact ? " setall-compact" : ""), "aria-label": "Все настройки" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-head" }, /* @__PURE__ */ import_react16.default.createElement("h2", null, "Все настройки"), /* @__PURE__ */ import_react16.default.createElement("p", null, "Реестр §6.6: значение, тип и описание каждого ключа. Секреты показываются флагом.")), /* @__PURE__ */ import_react16.default.createElement("div", { className: "setall-toolbar" }, /* @__PURE__ */ import_react16.default.createElement(
    "input",
    {
      className: "input setall-search",
      type: "search",
      placeholder: "Поиск по ключу или описанию",
      "aria-label": "Поиск по настройкам",
      value: query,
      onChange: (event) => setQuery(event.target.value)
    }
  ), /* @__PURE__ */ import_react16.default.createElement("span", { className: "setall-count", role: "status" }, model.entries.length ? visible.length + " из " + model.entries.length : "…")), /* @__PURE__ */ import_react16.default.createElement(NotConnected3, { what: "health-check реестра и перенос настроек файлом: у панели нет этих роутов" }), groups.length === 0 ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-empty" }, "Ничего не найдено", query.trim() ? " по «" + query.trim() + "»" : "", ".") : groups.map((group) => /* @__PURE__ */ import_react16.default.createElement("section", { className: "setall-group", "aria-label": "Группа " + group.prefix, key: group.prefix }, /* @__PURE__ */ import_react16.default.createElement("h3", { className: "setall-group-title" }, group.prefix, /* @__PURE__ */ import_react16.default.createElement("span", { className: "count-chip" }, group.entries.length)), group.entries.map((entry) => /* @__PURE__ */ import_react16.default.createElement(
    SettingBlock,
    {
      key: entry.key,
      view: model.views.get(entry.key),
      error: model.errors[entry.key],
      saving: model.saving,
      needsInstruction: Boolean(model.needsInstruction[entry.key]),
      instruction: model.instructions[entry.key] ?? "",
      onInstruction: (value) => model.setInstruction(entry.key, value),
      onChange: (value) => model.setDraft(entry.key, value),
      onReset: () => model.resetDraft(entry.key),
      onSave: () => void model.save([entry.key])
    }
  )))));
}
function roleName(role) {
  return ROLES.find((item) => item.id === role)?.name ?? role;
}
function formatStamp(value) {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (number) => String(number).padStart(2, "0");
  return pad(date.getDate()) + "." + pad(date.getMonth() + 1) + "." + date.getFullYear() + ", " + pad(date.getHours()) + ":" + pad(date.getMinutes());
}
function insertionOf(value) {
  if (typeof value === "string") return { text: value, author: "", at: null };
  if (isPlainObject2(value)) {
    return {
      text: typeof value.text === "string" ? value.text : JSON.stringify(value),
      author: typeof value.author === "string" ? value.author : "",
      at: typeof value.at === "string" ? value.at : null
    };
  }
  return { text: JSON.stringify(value), author: "", at: null };
}
function actionError(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") return "не подключено: " + message;
  return message;
}
function SoulScreen({ transport, onNavigate }) {
  const [role, setRole] = (0, import_react17.useState)(ROLES[0].id);
  const [state, reload] = useSoul(transport, role);
  const [draft, setDraft] = (0, import_react17.useState)(null);
  const [insertText, setInsertText] = (0, import_react17.useState)("");
  const [busy, setBusy] = (0, import_react17.useState)(false);
  const [notice, setNotice] = (0, import_react17.useState)(null);
  const [error, setError] = (0, import_react17.useState)(null);
  const areaRef = (0, import_react17.useRef)(null);
  const data = state.data ?? state.lastData;
  (0, import_react17.useEffect)(() => {
    setDraft(null);
    setInsertText("");
    setNotice(null);
    setError(null);
  }, [role]);
  (0, import_react17.useEffect)(() => {
    setDraft(null);
  }, [data?.soul]);
  const run = async (action) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await action();
      if (message) setNotice(message);
      reload();
    } catch (cause) {
      setError(actionError(cause));
    } finally {
      setBusy(false);
    }
  };
  const soulText = draft ?? data?.soul ?? "";
  const insertions = data?.insertions ?? [];
  const versions = data?.versions ?? [];
  const surround = (before, after = before) => {
    const area = areaRef.current;
    const start = area?.selectionStart ?? soulText.length;
    const end = area?.selectionEnd ?? soulText.length;
    setDraft(soulText.slice(0, start) + before + soulText.slice(start, end) + after + soulText.slice(end));
    area?.focus();
  };
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-body", "aria-label": "Роли и Соул" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-cols" }, /* @__PURE__ */ import_react16.default.createElement("aside", { className: "rs-roles", "aria-label": "Роли" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-roles-head" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "rs-kicker" }, "Роли"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "count-chip" }, ROLES.length)), /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-role-list" }, ROLES.map((item) => /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      key: item.id,
      className: "role-item",
      type: "button",
      "data-role": item.id,
      "aria-pressed": item.id === role,
      onClick: () => setRole(item.id)
    },
    /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-top" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-icon", "aria-hidden": "true" }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i " + item.icon })), /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-name" }, item.name)),
    /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-badges" }, item.id === role ? /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-badge" }, "Открыта") : null, item.id === role ? /* @__PURE__ */ import_react16.default.createElement("span", { className: "role-count" }, insertions.length, " вставок") : null)
  )))), /* @__PURE__ */ import_react16.default.createElement("section", { className: "rs-main", "aria-label": "Соул роли " + roleName(role) }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-main-head" }, /* @__PURE__ */ import_react16.default.createElement("div", null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-kicker" }, "Соул владельца"), /* @__PURE__ */ import_react16.default.createElement("h2", { className: "rs-role-title" }, roleName(role))), /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "Markdown")), data ? /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-editor-wrap" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "md-editor rs-editor" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "md-toolbar", role: "toolbar", "aria-label": "Форматирование Соула" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Жирный", onClick: () => surround("**") }, "B"), /* @__PURE__ */ import_react16.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Список", onClick: () => setDraft((soulText ? soulText + "\n" : "") + "- ") }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-journal", "aria-hidden": "true" })), /* @__PURE__ */ import_react16.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Код", onClick: () => surround("`") }, "</>")), /* @__PURE__ */ import_react16.default.createElement(
    "textarea",
    {
      ref: areaRef,
      className: "md-area",
      "aria-label": "Соул владельца - " + roleName(role),
      spellCheck: false,
      value: soulText,
      onChange: (event) => setDraft(event.target.value)
    }
  ))), /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-row-actions" }, /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      className: "btn btn-primary btn-sm",
      type: "button",
      disabled: busy || draft === null || draft === data.soul,
      onClick: () => void run(async () => {
        await callTool2(transport, "soulSet", { role, text: soulText });
        setDraft(null);
        return "Соул сохранён: новая версия в истории.";
      })
    },
    /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }),
    "Сохранить Соул"
  ), draft !== null ? /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => setDraft(null) }, "Отмена") : null)) : /* @__PURE__ */ import_react16.default.createElement("div", { className: "orch-states" }, /* @__PURE__ */ import_react16.default.createElement(StateView, { state, onRetry: reload, skeleton: "list" })), /* @__PURE__ */ import_react16.default.createElement("p", { className: "rs-main-hint" }, "Порядок в итоговом брифе: Соул → вставки → инжект → задание.")), /* @__PURE__ */ import_react16.default.createElement("aside", { className: "rs-feed", "aria-label": "Вставки оркестратора" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-feed-head" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "rs-feed-title" }, "Вставки оркестратора"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "count-chip" }, insertions.length)), insertions.length ? /* @__PURE__ */ import_react16.default.createElement("div", { className: "insert-list" }, insertions.map((value, index) => {
    const insertion = insertionOf(value);
    return /* @__PURE__ */ import_react16.default.createElement("article", { className: "insert-card", key: index }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "insert-meta" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "insert-author" }, insertion.author || "оркестратор"), insertion.at ? /* @__PURE__ */ import_react16.default.createElement("span", { className: "insert-time" }, formatStamp(insertion.at)) : null, /* @__PURE__ */ import_react16.default.createElement("button", { className: "insert-remove", type: "button", disabled: true, title: "не подключено: у панели нет роута удаления вставки" }, "убрать")), /* @__PURE__ */ import_react16.default.createElement("p", { className: "insert-text" }, insertion.text));
  })) : /* @__PURE__ */ import_react16.default.createElement("div", { className: "insert-empty", role: "status" }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-layers", "aria-hidden": "true" }), /* @__PURE__ */ import_react16.default.createElement("span", null, "Вставок пока нет - добавьте первую.")), /* @__PURE__ */ import_react16.default.createElement("div", { className: "insert-add" }, /* @__PURE__ */ import_react16.default.createElement("label", { className: "rs-field-label", htmlFor: "insert-text" }, "Добавить вставку"), /* @__PURE__ */ import_react16.default.createElement(
    "textarea",
    {
      className: "insert-input",
      id: "insert-text",
      placeholder: "Короткое правило для роли…",
      spellCheck: false,
      value: insertText,
      onChange: (event) => setInsertText(event.target.value)
    }
  ), /* @__PURE__ */ import_react16.default.createElement("div", { className: "insert-add-row" }, /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      disabled: busy || !insertText.trim(),
      onClick: () => void run(async () => {
        await callTool2(transport, "soulInsert", { role, text: insertText });
        setInsertText("");
        return "Вставка добавлена.";
      })
    },
    /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }),
    "Добавить"
  ))))), notice ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-notice", role: "status" }, notice) : null, error ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-error", role: "alert" }, error) : null, /* @__PURE__ */ import_react16.default.createElement("details", { className: "brief-preview", open: true }, /* @__PURE__ */ import_react16.default.createElement("summary", { className: "brief-summary" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "brief-summary-main" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "brief-title" }, "История версий"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "brief-meta" }, versions.length, " версий")), /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-chev-down brief-chevron", "aria-hidden": "true" })), /* @__PURE__ */ import_react16.default.createElement("div", { className: "brief-body" }, versions.length === 0 ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "field-hint" }, "Версий нет.") : versions.slice(0, 6).map((version) => /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-snapshot", key: version.version }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "rs-snapshot-main" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "rs-snapshot-ver" }, "v", version.version), /* @__PURE__ */ import_react16.default.createElement("span", { className: "rs-snapshot-meta" }, formatStamp(version.changedAt), " · ", version.changedBy ?? "владелец")), /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      className: "btn btn-secondary",
      type: "button",
      disabled: busy,
      onClick: () => void run(async () => {
        await callTool2(transport, "soulRestore", { role, version: version.version });
        return "Восстановлено из v" + version.version + ": создана новая версия.";
      })
    },
    "Восстановить"
  ))), /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => onNavigate("/settings/soul/history") }, "Открыть историю полностью"))));
}
function SoulHistoryScreen({ transport, onNavigate }) {
  const [role, setRole] = (0, import_react17.useState)(ROLES[0].id);
  const [state, reload] = useSoul(transport, role);
  const [selected, setSelected] = (0, import_react17.useState)(null);
  const [busy, setBusy] = (0, import_react17.useState)(false);
  const [notice, setNotice] = (0, import_react17.useState)(null);
  const [error, setError] = (0, import_react17.useState)(null);
  const data = state.data ?? state.lastData;
  const versions = data?.versions ?? [];
  (0, import_react17.useEffect)(() => {
    setSelected(null);
    setNotice(null);
    setError(null);
  }, [role]);
  const current = versions.find((version) => version.version === selected) ?? versions[0] ?? null;
  const restore = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await callTool2(transport, "soulRestore", { role, version: current.version });
      setNotice("Восстановлено из v" + current.version + ": создана новая версия, текущая не пропала.");
      reload();
    } catch (cause) {
      setError(actionError(cause));
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-body", "aria-label": "История версий Соула" }, /* @__PURE__ */ import_react16.default.createElement("aside", { className: "hist-list", "aria-label": "Версии роли " + roleName(role) }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-list-head" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "hist-kicker" }, "Роль"), /* @__PURE__ */ import_react16.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react16.default.createElement("select", { className: "select", "aria-label": "Роль истории", value: role, onChange: (event) => setRole(event.target.value) }, ROLES.map((item) => /* @__PURE__ */ import_react16.default.createElement("option", { key: item.id, value: item.id }, item.name))), /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })), /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, versions.length, " версий")), /* @__PURE__ */ import_react16.default.createElement("p", { className: "hist-list-hint" }, "Выберите версию, чтобы посмотреть метаданные."), /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-items" }, versions.map((version, index) => /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      key: version.version,
      className: "hist-item" + (current?.version === version.version ? " is-selected" : ""),
      type: "button",
      "aria-current": current?.version === version.version ? "true" : void 0,
      onClick: () => setSelected(version.version)
    },
    /* @__PURE__ */ import_react16.default.createElement("span", { className: "hist-version" }, "v", version.version, index === 0 ? /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "текущая") : null),
    /* @__PURE__ */ import_react16.default.createElement("span", { className: "hist-meta" }, formatStamp(version.changedAt), " · ", version.changedBy ?? "владелец")
  )), versions.length === 0 ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "field-hint" }, "Версий нет.") : null)), /* @__PURE__ */ import_react16.default.createElement("section", { className: "hist-detail", "aria-label": current ? "Версия v" + current.version : "Версия не выбрана" }, current ? /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-detail-head" }, /* @__PURE__ */ import_react16.default.createElement("div", null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-kicker" }, "Версия v", current.version), /* @__PURE__ */ import_react16.default.createElement("h2", { className: "hist-title" }, roleName(role)), /* @__PURE__ */ import_react16.default.createElement("p", { className: "hist-sub" }, formatStamp(current.changedAt), " · ", current.changedBy ?? "владелец")), /* @__PURE__ */ import_react16.default.createElement("span", { className: "tag" }, "Соул и вставки")), /* @__PURE__ */ import_react16.default.createElement("section", { className: "hist-section", "aria-label": "Изменения Соула" }, /* @__PURE__ */ import_react16.default.createElement("h3", { className: "hist-section-title" }, "Соул"), /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-same" }, "Текст снапшота роут /soul не отдаёт: версия приходит номером, автором и временем. Восстановление соберёт новую версию из текста этой.")), /* @__PURE__ */ import_react16.default.createElement("section", { className: "hist-section", "aria-label": "Изменения вставок" }, /* @__PURE__ */ import_react16.default.createElement("h3", { className: "hist-section-title" }, "Вставки"), /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-same" }, "Текущих вставок: ", data?.insertions?.length ?? 0, ". История вставок по версиям не отдаётся.")), /* @__PURE__ */ import_react16.default.createElement("div", { className: "hist-detail-foot" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "hist-hint" }, "Восстановление создаст новую версию - текущая не пропадёт."), /* @__PURE__ */ import_react16.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: busy, onClick: () => void restore() }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Восстановить")))) : /* @__PURE__ */ import_react16.default.createElement("div", { className: "orch-states" }, /* @__PURE__ */ import_react16.default.createElement(StateView, { state, onRetry: reload, skeleton: "list", empty: { title: "Версий нет", text: "Соул этой роли ещё не сохранялся." } })), notice ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-notice", role: "status" }, notice) : null, error ? /* @__PURE__ */ import_react16.default.createElement("p", { className: "setall-error", role: "alert" }, error) : null, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-ghost btn-sm hist-back", type: "button", onClick: () => onNavigate("/settings/soul") }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-arrow-left", "aria-hidden": "true" }), "Роли и Соул")));
}
function SettingsNav({ section, onNavigate }) {
  return /* @__PURE__ */ import_react16.default.createElement("nav", { className: "settings-nav", "aria-label": "Разделы настроек" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-nav" }, SECTIONS.map((item) => /* @__PURE__ */ import_react16.default.createElement(
    "a",
    {
      key: item.id,
      className: "set-nav-item",
      "data-nav": item.id,
      href: "#" + pathOfSection(item.id),
      "aria-current": section === item.id ? "page" : void 0,
      onClick: (event) => {
        event.preventDefault();
        onNavigate(pathOfSection(item.id));
      }
    },
    /* @__PURE__ */ import_react16.default.createElement("i", { className: "i " + item.icon, "aria-hidden": "true" }),
    item.nav
  ))));
}
function SettingsFooter({ model }) {
  const dirty = model.dirtyKeys.length;
  return /* @__PURE__ */ import_react16.default.createElement("div", { className: "settings-foot" }, /* @__PURE__ */ import_react16.default.createElement("span", { className: "modal-hint", role: "status" }, dirty ? "Несохранённых изменений: " + dirty : "Изменения применяются после сохранения"), /* @__PURE__ */ import_react16.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-secondary", type: "button", disabled: !dirty || model.saving, onClick: model.discard }, "Отмена"), /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-primary", type: "button", disabled: !dirty || model.saving, onClick: () => void model.save() }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), model.saving ? "Сохраняю…" : "Сохранить")));
}
function SettingsApp({ transport: provided, route }) {
  const transport = (0, import_react17.useMemo)(() => provided ?? createTransport(), [provided]);
  const model = useSettings(transport);
  const [current, navigate] = useRoutePath(route);
  const [pending, setPending] = (0, import_react17.useState)(null);
  const section = sectionOfPath(current);
  const isSoulRoute = section === "soul" || section === "soul-history";
  const activeSection = SECTIONS.find((item) => item.id === section);
  const dirty = model.dirtyKeys.length;
  const go = (0, import_react17.useCallback)((next) => {
    if (next === current) return;
    if (dirty) setPending(next);
    else navigate(next);
  }, [current, dirty, navigate]);
  (0, import_react17.useEffect)(() => {
    if (!dirty) return void 0;
    const onLeave = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    globalThis.addEventListener?.("beforeunload", onLeave);
    return () => globalThis.removeEventListener?.("beforeunload", onLeave);
  }, [dirty]);
  const stateForView = { ...model.state, data: model.entries, lastData: model.state.lastEntries };
  return /* @__PURE__ */ import_react16.default.createElement("section", { className: "orch-settings", "data-state": section, "aria-label": "Настройки оркестратора" }, /* @__PURE__ */ import_react16.default.createElement("style", null, settings_css_default), /* @__PURE__ */ import_react16.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react16.default.createElement("div", { className: "settings-layout", "data-state": section }, section === "sidebar" ? null : /* @__PURE__ */ import_react16.default.createElement(SettingsNav, { section, onNavigate: go }), /* @__PURE__ */ import_react16.default.createElement("div", { className: "settings-content" + (isSoulRoute ? " is-route" : "") + (section === "sidebar" ? " is-sidebar" : "") }, isSoulRoute ? /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "settings-route-head" }, /* @__PURE__ */ import_react16.default.createElement("div", { className: "settings-route-head-left" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => go(section === "soul-history" ? "/settings/soul" : "/settings") }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i i-arrow-left", "aria-hidden": "true" }), section === "soul-history" ? "Роли и Соул" : "Настройки"), /* @__PURE__ */ import_react16.default.createElement("span", { className: "settings-route-title" }, section === "soul-history" ? "История версий" : "Роли и Соул")), /* @__PURE__ */ import_react16.default.createElement("span", { className: "settings-route-sub" }, section === "soul-history" ? "версии Соула" : "GET /soul")), section === "soul-history" ? /* @__PURE__ */ import_react16.default.createElement(SoulHistoryScreen, { transport, onNavigate: go }) : /* @__PURE__ */ import_react16.default.createElement(SoulScreen, { transport, onNavigate: go })) : /* @__PURE__ */ import_react16.default.createElement("div", { className: "orch-states settings-state-view" }, /* @__PURE__ */ import_react16.default.createElement(
    StateView,
    {
      state: stateForView,
      onRetry: model.reload,
      skeleton: "list",
      empty: { title: "Настроек нет", text: "Store вернул пустой реестр настроек." }
    },
    () => section === "all" || section === "sidebar" ? /* @__PURE__ */ import_react16.default.createElement(AllRegistry, { model, compact: section === "sidebar" }) : /* @__PURE__ */ import_react16.default.createElement(Pane, { section: activeSection ?? SECTIONS[0], model, extra: extraOf(section, model) })
  )))), isSoulRoute ? null : /* @__PURE__ */ import_react16.default.createElement(SettingsFooter, { model }), model.toast ? /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-toast is-" + model.toast.tone, role: "status" }, /* @__PURE__ */ import_react16.default.createElement("i", { className: "i " + (model.toast.tone === "error" ? "i-alert" : "i-check"), "aria-hidden": "true" }), model.toast.text) : null, pending ? /* @__PURE__ */ import_react16.default.createElement(import_react16.default.Fragment, null, /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-confirm-backdrop", "aria-hidden": "true", onClick: () => setPending(null) }), /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-confirm", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "set-confirm-title" }, /* @__PURE__ */ import_react16.default.createElement("h2", { id: "set-confirm-title" }, "Уйти без сохранения?"), /* @__PURE__ */ import_react16.default.createElement("p", null, "Несохранённых изменений: ", dirty, ". Они пропадут."), /* @__PURE__ */ import_react16.default.createElement("div", { className: "set-confirm-actions" }, /* @__PURE__ */ import_react16.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: () => setPending(null) }, "Остаться"), /* @__PURE__ */ import_react16.default.createElement(
    "button",
    {
      className: "btn btn-primary",
      type: "button",
      onClick: () => {
        const next = pending;
        setPending(null);
        model.discard();
        navigate(next);
      }
    },
    "Уйти"
  )))) : null);
}
var Component6 = SettingsApp;

// client-src/screens/soul.jsx
var import_react18 = __toESM(require("react"), 1);
var import_react19 = require("react");

// client-src/styles/soul-css.js
var SOUL_CSS = `@scope (.orch-soul) {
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
`;
var soul_css_default = SOUL_CSS;

// client-src/screens/soul.jsx
var SOUL_PATH = "/settings/soul";
var HISTORY_PATH = "/settings/soul/history";
var ROLES2 = Object.freeze([
  Object.freeze({ id: "coder", name: "Кодер", icon: "cpu" }),
  Object.freeze({ id: "reviewer", name: "Ревьюер", icon: "eye" }),
  Object.freeze({ id: "tester", name: "Тестировщик", icon: "shield" }),
  Object.freeze({ id: "orchestrator", name: "Оркестратор", icon: "user" })
]);
var ROLE_IDS = Object.freeze(ROLES2.map((role) => role.id));
var ROLE_BY_ID = new Map(ROLES2.map((role) => [role.id, role]));
var INSERTION_FORMS = Object.freeze(["вставка", "вставки", "вставок"]);
var PART_FORMS = Object.freeze(["часть", "части", "частей"]);
var ICON_PATHS2 = {
  cpu: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("rect", { x: "5", y: "5", width: "6", height: "6", rx: "1" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M6.5 2v3M9.5 2v3M6.5 11v3M9.5 11v3M2 6.5h3M2 9.5h3M11 6.5h3M11 9.5h3" })),
  eye: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("path", { d: "M1.5 8s2.5-4 6.5-4 6.5 4 6.5 4-2.5 4-6.5 4S1.5 8 1.5 8z" }), /* @__PURE__ */ import_react18.default.createElement("circle", { cx: "8", cy: "8", r: "2" })),
  shield: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M8 2l5 2v4c0 3-2.2 5-5 6-2.8-1-5-3-5-6V4z" }),
  user: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("circle", { cx: "8", cy: "5.5", r: "2.5" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4" })),
  list: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M3 4h10M3 8h10M3 12h10" }),
  plus: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M8 3v10M3 8h10" }),
  clock: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("circle", { cx: "8", cy: "8", r: "6" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M8 4.5V8l2.5 1.5" })),
  layers: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("path", { d: "M8 2l6 3-6 3-6-3z" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M2 8l6 3 6-3M2 11l6 3 6-3" })),
  arrowLeft: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M13 8H3M7 4L3 8l4 4" }),
  arrowRight: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M3 8h10M9 4l4 4-4 4" }),
  chevDown: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M4 6l4 4 4-4" }),
  check: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M3 8.5l3 3 7-7" }),
  copy: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("rect", { x: "5", y: "5", width: "8", height: "8", rx: "1.5" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" })),
  refresh: /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("path", { d: "M13 8a5 5 0 1 1-1.5-3.5" }), /* @__PURE__ */ import_react18.default.createElement("path", { d: "M13 2.5V5h-2.5" })),
  x: /* @__PURE__ */ import_react18.default.createElement("path", { d: "M4 4l8 8M12 4l-8 8" })
};
function Icon3({ name, className }) {
  return /* @__PURE__ */ import_react18.default.createElement("i", { className: "i" + (className ? " " + className : ""), "aria-hidden": "true" }, /* @__PURE__ */ import_react18.default.createElement("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", focusable: "false" }, ICON_PATHS2[name] ?? ICON_PATHS2.user));
}
var isObject3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function plural(count, forms) {
  const n = Math.abs(Number(count) || 0) % 100;
  const one = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (one === 1) return forms[0];
  if (one >= 2 && one <= 4) return forms[1];
  return forms[2];
}
function insertionCountLabel(count) {
  return count + " " + plural(count, INSERTION_FORMS);
}
function roleInfo(id) {
  return ROLE_BY_ID.get(id) ?? { id, name: String(id), icon: "user" };
}
function actorLabel(actor) {
  switch (String(actor ?? "")) {
    case "user":
      return "владелец";
    case "lead":
      return "оркестратор";
    case "agent":
      return "агент";
    case "system":
      return "система";
    default:
      return String(actor || "неизвестный автор");
  }
}
function formatStamp2(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ""));
  if (!match) return String(iso ?? "") || "—";
  const [, year, month, day, hours, minutes] = match;
  return day + "." + month + "." + year + ", " + hours + ":" + minutes;
}
function relativeTime(iso, now = Date.now()) {
  const time = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(time)) return "";
  const minutes = Math.floor(Math.max(0, now - time) / 6e4);
  if (minutes < 1) return "только что";
  if (minutes < 60) return minutes + " мин назад";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " ч назад";
  const days = Math.floor(hours / 24);
  if (days === 1) return "вчера";
  if (days < 30) return days + " дн назад";
  return formatStamp2(iso);
}
function parseSoulRoute(hash = "") {
  const raw = String(hash).replace(/^#/, "");
  const [pathPart, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const requested = params.get("role");
  const role = ROLE_IDS.includes(requested) ? requested : "coder";
  const versionRaw = params.get("version");
  const version = versionRaw !== null && /^\d+$/.test(versionRaw) ? Number(versionRaw) : null;
  return pathPart === HISTORY_PATH ? { name: "history", role, version } : { name: "soul", role, version: null };
}
function soulApi(transport) {
  if (!transport || typeof transport.call !== "function") {
    throw new TypeError("soulApi.transport: нужен транспорт панели с call");
  }
  return Object.freeze({
    show: (role) => transport.call("soul", { role }),
    insert: (role, text) => transport.call("soulInsert", { role, text }),
    remove: (role, index) => transport.call("soulRemove", { role, index }),
    save: (role, text) => transport.call("soulSet", { role, text }),
    restore: (role, version) => transport.call("soulRestore", { role, version })
  });
}
function parseInsertion(item, index) {
  if (!isObject3(item) || typeof item.text !== "string") {
    throw new ToolError("MALFORMED", "Вставка " + (index + 1) + " без текста");
  }
  return {
    author: typeof item.author === "string" && item.author.trim() ? item.author.trim() : "неизвестный автор",
    text: item.text,
    ts: typeof item.ts === "string" ? item.ts : ""
  };
}
function parseVersion(item, index) {
  if (!isObject3(item) || !Number.isInteger(item.version)) {
    throw new ToolError("MALFORMED", "У версии " + (index + 1) + " нет номера");
  }
  return {
    version: item.version,
    changedBy: typeof item.changedBy === "string" ? item.changedBy : "system",
    changedAt: typeof item.changedAt === "string" ? item.changedAt : ""
  };
}
function parseRoleView(value, role) {
  if (!isObject3(value)) throw new ToolError("MALFORMED", "Ответ Соула - не объект");
  if (typeof value.soul !== "string") throw new ToolError("MALFORMED", "У ответа Соула нет строки soul");
  if (!Array.isArray(value.insertions)) throw new ToolError("MALFORMED", "У ответа Соула нет списка insertions");
  if (!Array.isArray(value.versions)) throw new ToolError("MALFORMED", "У ответа Соула нет списка versions");
  return {
    role: typeof value.role === "string" && value.role ? value.role : role,
    soul: value.soul,
    insertions: value.insertions.map(parseInsertion),
    versions: value.versions.map(parseVersion)
  };
}
var INLINE_PATTERN = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
function inlineTokens(text) {
  const source = String(text ?? "");
  const tokens = [];
  let last = 0;
  for (const match of source.matchAll(INLINE_PATTERN)) {
    if (match.index > last) tokens.push({ type: "text", text: source.slice(last, match.index) });
    const raw = match[0];
    if (raw.startsWith("**")) tokens.push({ type: "strong", text: raw.slice(2, -2) });
    else if (raw.startsWith("`")) tokens.push({ type: "code", text: raw.slice(1, -1) });
    else tokens.push({ type: "em", text: raw.slice(1, -1) });
    last = match.index + raw.length;
  }
  if (last < source.length) tokens.push({ type: "text", text: source.slice(last) });
  return tokens;
}
function parseMarkdown(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let paragraph = [];
  let list = null;
  let fence = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    blocks.push(list);
    list = null;
  };
  const flushFence = () => {
    if (!fence) return;
    blocks.push({ type: "code", text: fence.join("\n") });
    fence = null;
  };
  for (const line of lines) {
    if (fence) {
      if (line.trim().startsWith("```")) flushFence();
      else fence.push(line);
      continue;
    }
    if (line.trim().startsWith("```")) {
      flushParagraph();
      flushList();
      fence = [];
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      continue;
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      list = list ?? { type: "list", items: [] };
      list.items.push(item[1]);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  flushFence();
  return blocks;
}
function Inline({ text }) {
  return inlineTokens(text).map((token, index) => {
    if (token.type === "strong") return /* @__PURE__ */ import_react18.default.createElement("strong", { key: index }, token.text);
    if (token.type === "code") return /* @__PURE__ */ import_react18.default.createElement("code", { className: "code", key: index }, token.text);
    if (token.type === "em") return /* @__PURE__ */ import_react18.default.createElement("em", { key: index }, token.text);
    return /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, { key: index }, token.text);
  });
}
function MarkdownBlocks({ text }) {
  return parseMarkdown(text).map((block, index) => {
    const key = block.type + "-" + index;
    if (block.type === "heading") {
      const Tag = "h" + Math.min(6, block.level + 1);
      return /* @__PURE__ */ import_react18.default.createElement(Tag, { key }, /* @__PURE__ */ import_react18.default.createElement(Inline, { text: block.text }));
    }
    if (block.type === "code") return /* @__PURE__ */ import_react18.default.createElement("pre", { key }, /* @__PURE__ */ import_react18.default.createElement("code", null, block.text));
    if (block.type === "list") {
      return /* @__PURE__ */ import_react18.default.createElement("ul", { key }, block.items.map((item, itemIndex) => /* @__PURE__ */ import_react18.default.createElement("li", { key: itemIndex }, /* @__PURE__ */ import_react18.default.createElement(Inline, { text: item }))));
    }
    return /* @__PURE__ */ import_react18.default.createElement("p", { key }, /* @__PURE__ */ import_react18.default.createElement(Inline, { text: block.text }));
  });
}
function applyToolbar(action, value, start, end) {
  const text = String(value ?? "");
  const from = Math.min(start ?? 0, end ?? 0);
  const to = Math.max(start ?? 0, end ?? 0);
  const selected = text.slice(from, to);
  const wrap = (left, right, inner) => ({
    value: text.slice(0, from) + left + inner + right + text.slice(to),
    start: from + left.length,
    end: from + left.length + inner.length
  });
  if (action === "bold") return wrap("**", "**", selected || "жирный текст");
  if (action === "code") {
    if (selected.includes("\n")) return wrap("```\n", "\n```", selected);
    return wrap("`", "`", selected || "код");
  }
  if (action === "list") {
    const lineStart = text.lastIndexOf("\n", from - 1) + 1;
    const lineEnd = text.indexOf("\n", to);
    const stop = lineEnd === -1 ? text.length : lineEnd;
    const block = text.slice(lineStart, stop);
    const prefixed = block.split("\n").map((line) => line.startsWith("- ") ? line.slice(2) : "- " + line).join("\n");
    return { value: text.slice(0, lineStart) + prefixed + text.slice(stop), start: lineStart + prefixed.length, end: lineStart + prefixed.length };
  }
  return { value: text, start: from, end: to };
}
function describeError8(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Соул не подключён",
      message,
      hint: "У инструмента нет роута панели: проверьте, что плагин оркестратора загружен и роут добавлен в транспорт."
    };
  }
  return { title: "Не удалось загрузить Соул", message };
}
function useSoulData(transport, roleIds) {
  const api = (0, import_react19.useMemo)(() => soulApi(transport), [transport]);
  const [state, setState] = (0, import_react19.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react19.useState)(0);
  const reload = (0, import_react19.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react19.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    Promise.all(roleIds.map((role) => api.show(role))).then((views) => {
      if (!alive) return;
      const data = {};
      views.forEach((view, index) => {
        data[roleIds[index]] = parseRoleView(view, roleIds[index]);
      });
      setState({ status: "ready", data });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError8(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [api, roleIds, attempt]);
  const patchRole = (0, import_react19.useCallback)((role, view) => {
    setState((prev) => {
      const base = prev.data ?? prev.lastData;
      if (!base) return prev;
      return { status: "ready", data: { ...base, [role]: view } };
    });
  }, []);
  const refreshRole = (0, import_react19.useCallback)(async (role) => {
    const view = parseRoleView(await api.show(role), role);
    patchRole(role, view);
    return view;
  }, [api, patchRole]);
  const reportError = (0, import_react19.useCallback)((cause) => {
    setState((prev) => ({
      status: cause?.code === "OFFLINE" ? "offline" : "error",
      error: describeError8(cause),
      lastData: prev.data ?? prev.lastData
    }));
  }, []);
  return { state, api, reload, refreshRole, reportError };
}
function useSoulAction(onError) {
  const [busy, setBusy] = (0, import_react19.useState)(false);
  const run = (0, import_react19.useCallback)(async (task) => {
    setBusy(true);
    try {
      return await task();
    } catch (cause) {
      onError(cause);
      return void 0;
    } finally {
      setBusy(false);
    }
  }, [onError]);
  return [busy, run];
}
function SoulHeader({ title, back, close }) {
  return /* @__PURE__ */ import_react18.default.createElement("header", { className: "soul-head" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-head-left" }, back ? /* @__PURE__ */ import_react18.default.createElement("a", { className: "btn btn-ghost btn-sm rs-back", href: "#" + back.to }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "arrowLeft" }), back.label) : null, /* @__PURE__ */ import_react18.default.createElement("h1", { className: "soul-title" }, title)), close ? /* @__PURE__ */ import_react18.default.createElement("a", { className: "btn-icon", href: "#" + close.to, "aria-label": close.label }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "x" })) : null);
}
function SoulState({ state, onRetry, empty, children }) {
  return /* @__PURE__ */ import_react18.default.createElement("div", { className: "orch-states rs-state" }, /* @__PURE__ */ import_react18.default.createElement(StateView, { state, onRetry, skeleton: "list", empty }, () => children));
}
function RoleList({ selected, views, onSelect }) {
  return /* @__PURE__ */ import_react18.default.createElement("aside", { className: "rs-roles", "aria-label": "Роли" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-roles-head" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "rs-kicker" }, "Роли"), /* @__PURE__ */ import_react18.default.createElement("span", { className: "count-chip" }, ROLES2.length)), /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-role-list" }, ROLES2.map((role) => {
    const view = views[role.id];
    const filled = Boolean(view?.soul.trim());
    return /* @__PURE__ */ import_react18.default.createElement(
      "button",
      {
        key: role.id,
        className: "role-item" + (selected === role.id ? " is-active" : ""),
        type: "button",
        "data-role": role.id,
        "aria-pressed": selected === role.id,
        onClick: () => onSelect(role.id)
      },
      /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-top" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-icon" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: role.icon })), /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-name" }, role.name)),
      /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-badges" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-badge" + (filled ? "" : " is-empty") }, filled ? "Соул владельца" : "Соул пуст"), /* @__PURE__ */ import_react18.default.createElement("span", { className: "role-count" }, insertionCountLabel(view?.insertions.length ?? 0)))
    );
  })));
}
function SoulEmpty({ onWrite }) {
  return /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-empty", role: "status" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "soul-empty-icon", "aria-hidden": "true" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "user" })), /* @__PURE__ */ import_react18.default.createElement("p", { className: "soul-empty-text" }, "Соул роли пуст — агент получит только инжект"), /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onWrite }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "plus" }), "Написать Соул"));
}
function MarkdownEditor({ value, onChange, label: label3 }) {
  const areaRef = (0, import_react19.useRef)(null);
  const pending = (0, import_react19.useRef)(null);
  const [preview, setPreview] = (0, import_react19.useState)(false);
  (0, import_react19.useLayoutEffect)(() => {
    const next = pending.current;
    if (!next || !areaRef.current) return;
    pending.current = null;
    areaRef.current.focus();
    areaRef.current.setSelectionRange(next.start, next.end);
  }, [value]);
  const apply = (action) => {
    const area = areaRef.current;
    if (!area) return;
    const result = applyToolbar(action, value, area.selectionStart, area.selectionEnd);
    pending.current = { start: result.start, end: result.end };
    onChange(result.value);
  };
  const keepFocus = (event) => event.preventDefault();
  return /* @__PURE__ */ import_react18.default.createElement("div", { className: "md-editor rs-editor" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "md-toolbar", role: "toolbar", "aria-label": "Форматирование Соула" }, /* @__PURE__ */ import_react18.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Жирный", onMouseDown: keepFocus, onClick: () => apply("bold") }, "B"), /* @__PURE__ */ import_react18.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Список", onMouseDown: keepFocus, onClick: () => apply("list") }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "list" })), /* @__PURE__ */ import_react18.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Код", onMouseDown: keepFocus, onClick: () => apply("code") }, "</>"), /* @__PURE__ */ import_react18.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Предпросмотр", "aria-pressed": preview, onClick: () => setPreview((on) => !on) }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "eye" }))), preview ? /* @__PURE__ */ import_react18.default.createElement("div", { className: "md-preview", "aria-label": "Предпросмотр: " + label3 }, /* @__PURE__ */ import_react18.default.createElement(MarkdownBlocks, { text: value })) : /* @__PURE__ */ import_react18.default.createElement(
    "textarea",
    {
      ref: areaRef,
      className: "md-area",
      "aria-label": label3,
      spellCheck: "false",
      value,
      onChange: (event) => onChange(event.target.value)
    }
  ));
}
function InsertionFeed({ insertions, text, onTextChange, onAdd, onRemove, busy }) {
  return /* @__PURE__ */ import_react18.default.createElement("aside", { className: "rs-feed", "aria-label": "Вставки оркестратора" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-feed-head" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "rs-feed-title" }, "Вставки оркестратора"), /* @__PURE__ */ import_react18.default.createElement("span", { className: "count-chip" }, insertions.length)), insertions.length ? /* @__PURE__ */ import_react18.default.createElement("div", { className: "insert-list" }, insertions.map((item, index) => /* @__PURE__ */ import_react18.default.createElement("article", { className: "insert-card", key: (item.ts || "ts") + "-" + index }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "insert-meta" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "insert-author" }, item.author), /* @__PURE__ */ import_react18.default.createElement("span", { className: "insert-time" }, relativeTime(item.ts)), /* @__PURE__ */ import_react18.default.createElement(
    "button",
    {
      className: "insert-remove",
      type: "button",
      "aria-label": "Убрать вставку " + (index + 1),
      disabled: busy,
      onClick: () => onRemove(index)
    },
    "убрать"
  )), /* @__PURE__ */ import_react18.default.createElement("p", { className: "insert-text" }, /* @__PURE__ */ import_react18.default.createElement(Inline, { text: item.text }))))) : /* @__PURE__ */ import_react18.default.createElement("div", { className: "insert-empty", role: "status" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "layers" }), /* @__PURE__ */ import_react18.default.createElement("span", null, "Вставок пока нет — добавьте первую.")), /* @__PURE__ */ import_react18.default.createElement("div", { className: "insert-add" }, /* @__PURE__ */ import_react18.default.createElement("label", { className: "rs-field-label", htmlFor: "insert-text" }, "Добавить вставку"), /* @__PURE__ */ import_react18.default.createElement(
    "textarea",
    {
      className: "insert-input",
      id: "insert-text",
      placeholder: "Короткое правило для роли…",
      spellCheck: "false",
      value: text,
      onChange: (event) => onTextChange(event.target.value)
    }
  ), /* @__PURE__ */ import_react18.default.createElement("div", { className: "insert-add-row" }, /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onAdd, disabled: busy || !text.trim() }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "plus" }), "Добавить"))));
}
function briefBlocks(soul, insertions) {
  const text = String(soul ?? "").trim();
  const insertionText = insertions.length ? insertionCountLabel(insertions.length) + ": " + insertions.map((item) => item.text.trim()).join("; ") : "0 вставок";
  return [
    { id: "soul", label: "Соул", text: text || "не задан" },
    { id: "insertions", label: "Вставки", text: insertionText },
    { id: "inject", label: "Инжект", text: "Добавляется оркестратором при запуске: правила проекта и карточки." },
    { id: "task", label: "Задание", text: "Добавляется оркестратором при запуске из карточки." }
  ];
}
function BriefPreview({ soul, insertions }) {
  const blocks = briefBlocks(soul, insertions);
  const chars = blocks.reduce((sum, block) => sum + block.text.length, 0);
  return /* @__PURE__ */ import_react18.default.createElement("details", { className: "brief-preview", open: true }, /* @__PURE__ */ import_react18.default.createElement("summary", { className: "brief-summary" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "brief-summary-main" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "brief-title" }, "Предпросмотр итогового брифа"), /* @__PURE__ */ import_react18.default.createElement("span", { className: "brief-meta" }, blocks.length, " ", plural(blocks.length, PART_FORMS), " · ", chars, " знаков")), /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "chevDown", className: "brief-chevron" })), /* @__PURE__ */ import_react18.default.createElement("div", { className: "brief-body" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "brief-flow" }, blocks.map((block, index) => /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, { key: block.id }, index ? /* @__PURE__ */ import_react18.default.createElement("span", { className: "brief-arrow", "aria-hidden": "true" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "arrowRight" })) : null, /* @__PURE__ */ import_react18.default.createElement("section", { className: "brief-block" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "brief-label" }, block.label), /* @__PURE__ */ import_react18.default.createElement("p", { className: "brief-text" }, block.text)))))));
}
function Snapshots({ versions, busy, onRestore }) {
  if (!versions.length) return /* @__PURE__ */ import_react18.default.createElement("p", { className: "rs-snapshot-empty" }, "Версий пока нет.");
  return versions.slice(0, 4).map((snapshot, index) => /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-snapshot", key: snapshot.version }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-snapshot-main" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "rs-snapshot-ver" }, "v", snapshot.version, " ", index === 0 ? /* @__PURE__ */ import_react18.default.createElement("span", { className: "tag" }, "текущая") : null), /* @__PURE__ */ import_react18.default.createElement("span", { className: "rs-snapshot-meta" }, actorLabel(snapshot.changedBy), " · ", formatStamp2(snapshot.changedAt))), index === 0 ? null : /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: busy, onClick: () => onRestore(snapshot.version) }, "Восстановить")));
}
function HistoryDrop({ role, versions, busy, onRestore }) {
  return /* @__PURE__ */ import_react18.default.createElement("details", { className: "rs-history-drop" }, /* @__PURE__ */ import_react18.default.createElement("summary", { className: "link rs-history" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "clock" }), "История версий"), /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-history-pop" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-history-pop-head" }, /* @__PURE__ */ import_react18.default.createElement("span", null, "Снапшоты"), /* @__PURE__ */ import_react18.default.createElement("a", { className: "link", href: "#" + HISTORY_PATH + "?role=" + role }, "Открыть полностью")), /* @__PURE__ */ import_react18.default.createElement(Snapshots, { versions, busy, onRestore })));
}
function SoulView({ transport: provided, role: roleProp }) {
  const transport = (0, import_react19.useMemo)(() => provided ?? createTransport(), [provided]);
  const route = parseSoulRoute(globalThis.location?.hash ?? "");
  const [selected, setSelected] = (0, import_react19.useState)(roleProp ?? route.role);
  const [drafts, setDrafts] = (0, import_react19.useState)({});
  const [writingRole, setWritingRole] = (0, import_react19.useState)(null);
  const [insertText, setInsertText] = (0, import_react19.useState)("");
  const [notice, setNotice] = (0, import_react19.useState)("");
  const { state, api, reload, refreshRole, reportError } = useSoulData(transport, ROLE_IDS);
  const [busy, run] = useSoulAction(reportError);
  const data = state.data ?? state.lastData;
  const current = data?.[selected];
  const savedSoul = current?.soul ?? "";
  const draft = drafts[selected] ?? savedSoul;
  const dirty = draft !== savedSoul;
  const writing = writingRole === selected;
  const selectRole = (0, import_react19.useCallback)((role) => {
    setSelected(role);
    setNotice("");
  }, []);
  const editDraft = (0, import_react19.useCallback)((text) => {
    setDrafts((prev) => ({ ...prev, [selected]: text }));
    setNotice("");
  }, [selected]);
  const clearDraft = (0, import_react19.useCallback)(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[selected];
      return next;
    });
    setWritingRole(null);
    setNotice("");
  }, [selected]);
  const save = () => run(async () => {
    const result = await api.save(selected, draft);
    await refreshRole(selected);
    clearDraft();
    setNotice("Сохранено · v" + result.version);
  });
  const addInsertion = () => run(async () => {
    const text = insertText.trim();
    if (!text) return;
    await api.insert(selected, text);
    await refreshRole(selected);
    setInsertText("");
    setNotice("Вставка добавлена");
  });
  const removeInsertion = (index) => run(async () => {
    await api.remove(selected, index);
    await refreshRole(selected);
    setNotice("Вставка убрана");
  });
  const restoreVersion = (version) => run(async () => {
    const result = await api.restore(selected, version);
    await refreshRole(selected);
    setNotice("Восстановлено из v" + version + " как v" + result.version + " · история дописана");
  });
  return /* @__PURE__ */ import_react18.default.createElement("section", { className: "orch-soul", "aria-label": "Роли и Соул" }, /* @__PURE__ */ import_react18.default.createElement("style", null, soul_css_default), /* @__PURE__ */ import_react18.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-frame" }, /* @__PURE__ */ import_react18.default.createElement(
    SoulHeader,
    {
      title: "Роли и Соул",
      back: { to: "/settings", label: "Настройки" },
      close: { to: "/board", label: "Закрыть настройки" }
    }
  ), /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-body" }, /* @__PURE__ */ import_react18.default.createElement(SoulState, { state, onRetry: reload }, data ? /* @__PURE__ */ import_react18.default.createElement(import_react18.default.Fragment, null, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-cols" }, /* @__PURE__ */ import_react18.default.createElement(RoleList, { selected, views: data, onSelect: selectRole }), /* @__PURE__ */ import_react18.default.createElement("section", { className: "rs-main", "aria-label": "Соул владельца" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-main-head" }, /* @__PURE__ */ import_react18.default.createElement("div", null, /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-kicker" }, "Соул владельца"), /* @__PURE__ */ import_react18.default.createElement("h2", { className: "rs-role-title" }, roleInfo(selected).name)), /* @__PURE__ */ import_react18.default.createElement("span", { className: "tag" }, "Markdown")), current?.soul.trim() === "" && !writing ? /* @__PURE__ */ import_react18.default.createElement(SoulEmpty, { onWrite: () => setWritingRole(selected) }) : /* @__PURE__ */ import_react18.default.createElement("div", { className: "rs-editor-wrap" }, /* @__PURE__ */ import_react18.default.createElement(MarkdownEditor, { value: draft, onChange: editDraft, label: "Соул владельца — " + roleInfo(selected).name })), /* @__PURE__ */ import_react18.default.createElement("p", { className: "rs-main-hint" }, "Порядок в итоговом брифе: Соул → вставки → инжект → задание."), notice ? /* @__PURE__ */ import_react18.default.createElement("p", { className: "rs-status", role: "status" }, notice) : null), /* @__PURE__ */ import_react18.default.createElement(
    InsertionFeed,
    {
      insertions: current?.insertions ?? [],
      text: insertText,
      onTextChange: setInsertText,
      onAdd: addInsertion,
      onRemove: removeInsertion,
      busy
    }
  )), /* @__PURE__ */ import_react18.default.createElement(BriefPreview, { soul: draft, insertions: current?.insertions ?? [] })) : null)), /* @__PURE__ */ import_react18.default.createElement("footer", { className: "soul-foot" }, current ? /* @__PURE__ */ import_react18.default.createElement(HistoryDrop, { role: selected, versions: current.versions, busy, onRestore: restoreVersion }) : /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-foot-hint" }, "История появится после загрузки ролей"), /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-actions" }, /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: clearDraft, disabled: !dirty && !writing || busy }, "Отмена"), /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-primary", type: "button", onClick: save, disabled: !dirty || busy }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "check" }), "Сохранить")))));
}
function HistoryList2({ role, insertionCount, versions, activeVersion, onSelect }) {
  return /* @__PURE__ */ import_react18.default.createElement("aside", { className: "hist-list", "aria-label": "Версии роли " + roleInfo(role).name }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-list-head" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-kicker" }, "Роль"), /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-role" }, roleInfo(role).name), /* @__PURE__ */ import_react18.default.createElement("span", { className: "tag" }, insertionCountLabel(insertionCount))), /* @__PURE__ */ import_react18.default.createElement("p", { className: "hist-list-hint" }, "Выберите версию, чтобы посмотреть изменения."), /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-items" }, versions.map((snapshot, index) => /* @__PURE__ */ import_react18.default.createElement(
    "button",
    {
      key: snapshot.version,
      className: "hist-item" + (snapshot.version === activeVersion ? " is-selected" : ""),
      type: "button",
      "aria-current": snapshot.version === activeVersion ? "true" : void 0,
      onClick: () => onSelect(snapshot.version)
    },
    /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-version" }, "v", snapshot.version, " ", index === 0 ? /* @__PURE__ */ import_react18.default.createElement("span", { className: "tag" }, "текущая") : null),
    /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-meta" }, formatStamp2(snapshot.changedAt), " · ", actorLabel(snapshot.changedBy))
  ))));
}
function HistoryDetail({ snapshot, isCurrent, currentSoul, busy, notice, onRestore }) {
  return /* @__PURE__ */ import_react18.default.createElement("section", { className: "hist-detail", "aria-label": snapshot ? "Версия v" + snapshot.version : "Версия не выбрана" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-detail-head" }, /* @__PURE__ */ import_react18.default.createElement("div", null, /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-kicker" }, snapshot ? "Версия v" + snapshot.version : "Версия"), /* @__PURE__ */ import_react18.default.createElement("h2", { className: "hist-title" }, snapshot ? isCurrent ? "Текущая версия" : "Снапшот v" + snapshot.version : "Версия не выбрана"), snapshot ? /* @__PURE__ */ import_react18.default.createElement("p", { className: "hist-sub" }, formatStamp2(snapshot.changedAt), " · ", actorLabel(snapshot.changedBy)) : null), /* @__PURE__ */ import_react18.default.createElement("span", { className: "tag" }, "Соул")), notice ? /* @__PURE__ */ import_react18.default.createElement("p", { className: "hist-notice", role: "status" }, notice) : null, /* @__PURE__ */ import_react18.default.createElement("section", { className: "hist-section", "aria-label": "Соул сейчас" }, /* @__PURE__ */ import_react18.default.createElement("h3", { className: "hist-section-title" }, "Соул сейчас"), /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-diff", role: "group", "aria-label": "Текущий текст Соула" }, /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-line" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-sign" }), /* @__PURE__ */ import_react18.default.createElement("code", null, currentSoul || "не задан")))), /* @__PURE__ */ import_react18.default.createElement("section", { className: "hist-section", "aria-label": "Содержимое версии" }, /* @__PURE__ */ import_react18.default.createElement("h3", { className: "hist-section-title" }, "Что изменилось"), /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-same" }, "Текст снапшота панель не получает: роут soul отдаёт версии без текста. Восстановление вернёт снапшот как новую версию.")), /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-detail-foot" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-hint" }, "Восстановление создаст новую версию — текущая не пропадёт."), /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-actions" }, /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: true, title: "Текст снапшота не приходит: сравнивать нечего" }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "copy" }), "Сравнить с текущей"), /* @__PURE__ */ import_react18.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: !snapshot || busy, onClick: () => onRestore(snapshot.version) }, /* @__PURE__ */ import_react18.default.createElement(Icon3, { name: "refresh" }), "Восстановить"))));
}
function SoulHistoryView({ transport: provided, role: roleProp, version: versionProp }) {
  const transport = (0, import_react19.useMemo)(() => provided ?? createTransport(), [provided]);
  const route = parseSoulRoute(globalThis.location?.hash ?? "");
  const role = roleProp ?? route.role;
  const roleIds = (0, import_react19.useMemo)(() => [role], [role]);
  const [selectedVersion, setSelectedVersion] = (0, import_react19.useState)(versionProp ?? route.version);
  const [notice, setNotice] = (0, import_react19.useState)("");
  const { state, api, reload, refreshRole, reportError } = useSoulData(transport, roleIds);
  const [busy, run] = useSoulAction(reportError);
  const view = (state.data ?? state.lastData)?.[role];
  const versions = view?.versions ?? [];
  const activeVersion = selectedVersion ?? versions[0]?.version ?? null;
  const snapshot = versions.find((item) => item.version === activeVersion) ?? null;
  const isCurrent = versions[0]?.version === activeVersion;
  const viewState = state.status === "ready" && view && versions.length === 0 ? { status: "empty" } : state;
  const restore = (version) => run(async () => {
    const result = await api.restore(role, version);
    await refreshRole(role);
    setNotice("Восстановлено из v" + version + " как v" + result.version + " · история дописана");
  });
  const empty = {
    title: "Истории версий нет",
    text: "Соул роли «" + roleInfo(role).name + "» ещё не сохранялся: первый снапшот появится после сохранения.",
    action: /* @__PURE__ */ import_react18.default.createElement("a", { className: "btn btn-secondary", href: "#" + SOUL_PATH }, "К ролям")
  };
  return /* @__PURE__ */ import_react18.default.createElement("section", { className: "orch-soul", "aria-label": "История версий Соула" }, /* @__PURE__ */ import_react18.default.createElement("style", null, soul_css_default), /* @__PURE__ */ import_react18.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-frame" }, /* @__PURE__ */ import_react18.default.createElement(
    SoulHeader,
    {
      title: "История версий",
      back: { to: SOUL_PATH, label: "Роли и Соул" },
      close: { to: SOUL_PATH, label: "Закрыть историю версий" }
    }
  ), /* @__PURE__ */ import_react18.default.createElement(SoulState, { state: viewState, onRetry: reload, empty }, view ? /* @__PURE__ */ import_react18.default.createElement("div", { className: "hist-body" }, /* @__PURE__ */ import_react18.default.createElement(
    HistoryList2,
    {
      role,
      insertionCount: view.insertions.length,
      versions,
      activeVersion,
      onSelect: setSelectedVersion
    }
  ), /* @__PURE__ */ import_react18.default.createElement(
    HistoryDetail,
    {
      snapshot,
      isCurrent,
      currentSoul: view.soul,
      busy,
      notice,
      onRestore: restore
    }
  )) : null), /* @__PURE__ */ import_react18.default.createElement("footer", { className: "soul-foot" }, /* @__PURE__ */ import_react18.default.createElement("span", { className: "hist-foot-hint" }, "Восстановление пишет новую версию · история не переписывается"), /* @__PURE__ */ import_react18.default.createElement("div", { className: "soul-actions" }, /* @__PURE__ */ import_react18.default.createElement("a", { className: "btn btn-secondary", href: "#" + SOUL_PATH }, "Закрыть")))));
}
var label2 = "Роли и Соул";
var Component7 = SoulView;
var historyLabel = "История версий";
var historyComponent = SoulHistoryView;
var routes2 = Object.freeze([
  Object.freeze({ path: SOUL_PATH, label: label2, Component: Component7 }),
  Object.freeze({ path: HISTORY_PATH, label: historyLabel, Component: historyComponent })
]);

// client-src/screens/notifications.jsx
var import_react20 = __toESM(require("react"), 1);
var import_react21 = require("react");

// client-src/styles/notifications-css.js
var notifications_css_default = `/* S8 · Уведомления - стили страницы 08-notifications макета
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
`;

// client-src/screens/notifications.jsx
var NOTIFICATION_ROUTES = Object.freeze({
  list: "notifications",
  read: "notificationAck",
  readAll: "notificationsAck"
});
var KINDS = Object.freeze(["danger", "warning", "success", "accent"]);
var SEVERITY_KIND = Object.freeze({ danger: "danger", warning: "warning", success: "success", action: "warning", info: "accent" });
var KIND_ICON = Object.freeze({ danger: "i-alert", warning: "i-alert", success: "i-check", accent: "i-activity" });
var MINUTE = 6e4;
function timeAgo(iso, now = Date.now()) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return "";
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return "сейчас";
  if (diff < 60 * MINUTE) return Math.floor(diff / MINUTE) + " мин назад";
  if (diff < 24 * 60 * MINUTE) return Math.floor(diff / (60 * MINUTE)) + " ч назад";
  return Math.floor(diff / (24 * 60 * MINUTE)) + " дн назад";
}
function isObject4(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseNotification(raw, now = Date.now()) {
  if (!isObject4(raw)) throw new ToolError("MALFORMED", "Уведомление - не объект");
  const id = typeof raw.id === "string" ? raw.id : typeof raw.id === "number" ? String(raw.id) : "";
  if (!id) throw new ToolError("MALFORMED", "У уведомления нет id");
  const text = [raw.text, raw.title].find((value) => typeof value === "string" && value.trim());
  if (!text) throw new ToolError("MALFORMED", "У уведомления " + id + " нет текста");
  const kind = KINDS.includes(raw.kind) ? raw.kind : SEVERITY_KIND[raw.severity] ?? "accent";
  const time = typeof raw.time === "string" && raw.time ? raw.time : typeof raw.createdAt === "string" ? timeAgo(raw.createdAt, now) : "";
  return {
    id,
    kind,
    text: text.trim(),
    time,
    read: raw.read === true,
    cardId: typeof raw.cardId === "string" && raw.cardId ? raw.cardId : null
  };
}
function parseNotifications(response, now = Date.now()) {
  if (!isObject4(response) || !Array.isArray(response.notifications)) {
    throw new ToolError("MALFORMED", "Ответ уведомлений без списка notifications");
  }
  return response.notifications.map((raw) => parseNotification(raw, now));
}
async function loadNotifications(transport, now = Date.now()) {
  return parseNotifications(await transport.call(NOTIFICATION_ROUTES.list), now);
}
async function markNotificationRead(transport, id) {
  await transport.call(NOTIFICATION_ROUTES.read, { id });
}
async function markAllNotificationsRead(transport) {
  await transport.call(NOTIFICATION_ROUTES.readAll);
}
function describeNotificationsError(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Уведомления не подключены",
      message,
      hint: "Роуты уведомлений появятся после среза хранилища уведомлений - экран не выдумывает данные."
    };
  }
  return { title: "Не удалось загрузить уведомления", message };
}
function actionErrorText2(cause) {
  return describeNotificationsError(cause).title + ": " + (cause?.message ?? cause);
}
function useNotifications(transport) {
  const [state, setState] = (0, import_react21.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react21.useState)(0);
  const [actionError2, setActionError] = (0, import_react21.useState)(null);
  const [busy, setBusy] = (0, import_react21.useState)(null);
  const reload = (0, import_react21.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react21.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    loadNotifications(transport).then((list) => {
      if (alive) setState(list.length ? { status: "ready", data: list } : { status: "empty", data: list });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeNotificationsError(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  const markRead = (0, import_react21.useCallback)(async (id) => {
    setBusy(id);
    setActionError(null);
    try {
      await markNotificationRead(transport, id);
      setState((prev) => ({
        ...prev,
        data: (prev.data ?? []).map((item) => item.id === id ? { ...item, read: true } : item)
      }));
    } catch (cause) {
      setActionError(actionErrorText2(cause));
    } finally {
      setBusy(null);
    }
  }, [transport]);
  const readAll = (0, import_react21.useCallback)(async () => {
    setBusy("all");
    setActionError(null);
    try {
      await markAllNotificationsRead(transport);
      setState((prev) => ({ ...prev, data: (prev.data ?? []).map((item) => ({ ...item, read: true })) }));
    } catch (cause) {
      setActionError(actionErrorText2(cause));
    } finally {
      setBusy(null);
    }
  }, [transport]);
  return { state, list: state.data ?? state.lastData ?? [], reload, markRead, readAll, busy, actionError: actionError2 };
}
var TOAST_HIDE_MS = 6e3;
var TOAST_DEDUPE_MS = 10 * 6e4;
var TOAST_LIMIT = 4;
function toastKey(toast) {
  return toast.kind + "|" + toast.title + "|" + (toast.text ?? "");
}
function dedupeToasts(toasts, now = Date.now(), windowMs = TOAST_DEDUPE_MS) {
  const groups = [];
  for (const toast of toasts) {
    const key = toastKey(toast);
    const group = groups.find((item) => item.key === key && now - item.firstSeen < windowMs);
    if (group) {
      group.toast = toast;
      group.ids.push(toast.id);
      group.count += 1;
      continue;
    }
    groups.push({ key, toast, ids: [toast.id], count: 1, firstSeen: toast.at ?? now });
  }
  return groups;
}
function useToastQueue(limit = TOAST_LIMIT) {
  const [toasts, setToasts] = (0, import_react21.useState)([]);
  const nextId = (0, import_react21.useRef)(1);
  const push = (0, import_react21.useCallback)((toast) => {
    const item = { ...toast, id: nextId.current, at: Date.now() };
    nextId.current += 1;
    setToasts((prev) => [...prev, item].slice(-limit));
  }, [limit]);
  const dismiss = (0, import_react21.useCallback)((id) => setToasts((prev) => prev.filter((toast) => toast.id !== id)), []);
  return { toasts, push, dismiss };
}
function ToastActionButton({ action, onDismiss, onOpenCard }) {
  if (action.href) {
    return /* @__PURE__ */ import_react20.default.createElement("a", { className: "btn btn-ghost btn-accent", href: action.href }, action.label);
  }
  return /* @__PURE__ */ import_react20.default.createElement(
    "button",
    {
      className: "btn btn-ghost" + (action.cardId ? " btn-accent" : ""),
      type: "button",
      onClick: () => {
        if (action.cardId) onOpenCard?.(action.cardId);
        else onDismiss();
      }
    },
    action.label
  );
}
function ToastItem({ group, hideMs, onDismiss, onOpenCard }) {
  const { toast, count } = group;
  const dismissRef = (0, import_react21.useRef)(onDismiss);
  dismissRef.current = onDismiss;
  (0, import_react21.useEffect)(() => {
    const timer = window.setTimeout(() => dismissRef.current(), hideMs);
    return () => window.clearTimeout(timer);
  }, [toast.id, hideMs]);
  const actions = toast.actions?.length ? toast.actions.slice(0, 2) : [...toast.cardId ? [{ label: "Открыть", cardId: toast.cardId }] : [], { label: "Скрыть" }].slice(0, 2);
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "toast toast--" + toast.kind, role: "status" }, /* @__PURE__ */ import_react20.default.createElement("button", { className: "toast-close", type: "button", "aria-label": "Закрыть уведомление", onClick: onDismiss }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })), /* @__PURE__ */ import_react20.default.createElement("div", { className: "toast-head" }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i toast-icon " + KIND_ICON[toast.kind], "aria-hidden": "true" }), /* @__PURE__ */ import_react20.default.createElement("span", { className: "toast-title" }, toast.title, count > 1 ? /* @__PURE__ */ import_react20.default.createElement("span", { className: "toast-count" }, "×", count) : null)), toast.text || actions.length ? /* @__PURE__ */ import_react20.default.createElement("div", { className: "toast-row" }, toast.text ? /* @__PURE__ */ import_react20.default.createElement("span", { className: "toast-text" }, toast.text) : null, actions.length ? /* @__PURE__ */ import_react20.default.createElement("span", { className: "toast-actions" }, actions.map((action) => /* @__PURE__ */ import_react20.default.createElement(ToastActionButton, { key: action.label, action, onDismiss, onOpenCard }))) : null) : null);
}
function ToastStack({ toasts, onDismiss, onOpenCard, hideMs = TOAST_HIDE_MS }) {
  const groups = dedupeToasts(toasts);
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "toast-stack", "aria-live": "polite", "aria-label": "Уведомления" }, groups.map((group) => /* @__PURE__ */ import_react20.default.createElement(
    ToastItem,
    {
      key: group.toast.id,
      group,
      hideMs,
      onDismiss: () => group.ids.forEach(onDismiss),
      onOpenCard
    }
  )));
}
function ChatLine({ kind = "accent", text }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "chat-line is-" + kind }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i " + KIND_ICON[kind], "aria-hidden": "true" }), /* @__PURE__ */ import_react20.default.createElement("span", null, text));
}
function unreadOf(list) {
  return list.filter((item) => !item.read).length;
}
function NotifHead({ unread, busy, onReadAll }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-head" }, /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-title" }, "Уведомления"), /* @__PURE__ */ import_react20.default.createElement("button", { className: "notif-readall", type: "button", onClick: onReadAll, disabled: !unread || busy }, "Прочитать все"));
}
function NotificationList({ notifications, onOpen, busyId = null }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-list" }, notifications.map((item) => /* @__PURE__ */ import_react20.default.createElement(
    "button",
    {
      key: item.id,
      className: "notif-item",
      type: "button",
      disabled: busyId === item.id,
      onClick: () => onOpen(item)
    },
    /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-icon is-" + item.kind, "aria-hidden": "true" }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i " + KIND_ICON[item.kind] })),
    /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-body" }, /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-text" }, item.text), /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-time" }, item.time)),
    item.read ? null : /* @__PURE__ */ import_react20.default.createElement("span", { className: "notif-dot", "aria-label": "Непрочитанное" })
  )));
}
function NotificationCenterPanel({ model, onOpen }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-center" }, /* @__PURE__ */ import_react20.default.createElement(NotifHead, { unread: unreadOf(model.list), busy: model.busy !== null, onReadAll: model.readAll }), /* @__PURE__ */ import_react20.default.createElement("div", { className: "orch-states notif-state" }, /* @__PURE__ */ import_react20.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react20.default.createElement(
    StateView,
    {
      state: model.state,
      onRetry: model.reload,
      empty: { title: "Уведомлений нет", text: "Панель ещё не записала ни одного события." }
    },
    (list) => /* @__PURE__ */ import_react20.default.createElement(NotificationList, { notifications: list, onOpen, busyId: model.busy })
  )), model.actionError ? /* @__PURE__ */ import_react20.default.createElement("p", { className: "notif-hint is-error", role: "alert" }, model.actionError) : null);
}
var NOTIF_EVENTS = Object.freeze([
  Object.freeze({ id: "decision_needed", label: "Нужно решение оркестратора", example: "нужно решение · Pre-release", tone: "warning" }),
  Object.freeze({ id: "ci_red", label: "CI красный (PR / ветка)", example: "CI на ПР красный", tone: "danger" }),
  Object.freeze({ id: "release_ready", label: "Релиз готов к пушу", example: "Релиз готов к пушу: проверки зелёные", tone: "success" }),
  Object.freeze({ id: "provider_error", label: "Сбой провайдера / поток встал", example: "Провайдер исчерпал повторы: поток встал", tone: "danger" }),
  Object.freeze({ id: "agent_fail", label: "Пересоздание агента не удалось", example: "Пересоздание агента не удалось", tone: "danger" }),
  Object.freeze({ id: "gate_failed", label: "Релизная проверка упала", example: "Релизная проверка упала: tests", tone: "warning" }),
  Object.freeze({ id: "card_done", label: "Карточка завершена / переход стадии", example: "карточка завершена · 43 мин", tone: "success" }),
  Object.freeze({ id: "integrate_refusal", label: "Отказ интеграции / guard", example: "Отказ интеграции: скоуп не закреплён", tone: "accent" })
]);
var NOTIF_EVENT_BY_ID = Object.freeze(Object.fromEntries(NOTIF_EVENTS.map((event) => [event.id, event])));
var CHANNELS = Object.freeze([
  Object.freeze({ id: "chat", label: "чат" }),
  Object.freeze({ id: "toast", label: "тост" }),
  Object.freeze({ id: "sound", label: "звук" })
]);
function frozenMatrix(matrix) {
  for (const channels of Object.values(matrix)) Object.freeze(channels);
  return Object.freeze(matrix);
}
var DEFAULT_MATRIX = frozenMatrix({
  decision_needed: { chat: true, toast: true, sound: true },
  ci_red: { chat: true, toast: true, sound: true },
  release_ready: { chat: true, toast: true, sound: true },
  provider_error: { chat: true, toast: true, sound: false },
  agent_fail: { chat: true, toast: true, sound: false },
  gate_failed: { chat: true, toast: true, sound: false },
  card_done: { chat: false, toast: false, sound: false },
  integrate_refusal: { chat: false, toast: false, sound: false }
});
var SOUND_OPTIONS = Object.freeze([
  Object.freeze({ id: "click", label: "Щелчок" }),
  Object.freeze({ id: "uwu", label: "Уву" }),
  Object.freeze({ id: "none", label: "Без звука" })
]);
var SOUND_IDS = SOUND_OPTIONS.map((option) => option.id);
var DEFAULT_PREFS = Object.freeze({ matrix: DEFAULT_MATRIX, sound: "click", volume: 0.6 });
var NOTIF_STORAGE_KEY = "panel.notifications";
function defaultStorage2() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function cloneMatrix(matrix) {
  return Object.fromEntries(Object.keys(matrix).map((key) => [key, { ...matrix[key] }]));
}
function defaultPrefs() {
  return { ...DEFAULT_PREFS, matrix: cloneMatrix(DEFAULT_MATRIX) };
}
function readPrefs(storage = defaultStorage2()) {
  try {
    const raw = storage?.getItem(NOTIF_STORAGE_KEY);
    if (!raw) return defaultPrefs();
    const parsed = JSON.parse(raw);
    const matrix = cloneMatrix(DEFAULT_MATRIX);
    for (const key of Object.keys(matrix)) {
      const saved = parsed.matrix?.[key];
      if (saved) matrix[key] = { ...matrix[key], ...saved };
    }
    return {
      matrix,
      sound: SOUND_IDS.includes(parsed.sound) ? parsed.sound : DEFAULT_PREFS.sound,
      volume: typeof parsed.volume === "number" ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULT_PREFS.volume
    };
  } catch {
    return defaultPrefs();
  }
}
function writePrefs(prefs, storage = defaultStorage2()) {
  try {
    storage?.setItem(NOTIF_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
  }
}
var audioContext = null;
function audio() {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}
function playNotificationSound(sound, volume) {
  if (sound === "none") return false;
  const ctx = audio();
  if (!ctx || ctx.state === "suspended") return false;
  const gain = ctx.createGain();
  gain.gain.value = Math.min(1, Math.max(0, volume)) * 0.2;
  gain.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.connect(gain);
  if (sound === "click") {
    osc.type = "square";
    osc.frequency.value = 880;
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  } else {
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(920, ctx.currentTime + 0.12);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  }
  return true;
}
function shouldPlaySound(unlocked, channels, sound) {
  return unlocked && channels.sound && sound !== "none";
}
function useAudioUnlock() {
  const [unlocked, setUnlocked] = (0, import_react21.useState)(false);
  (0, import_react21.useEffect)(() => {
    if (unlocked) return void 0;
    const onGesture = () => setUnlocked(true);
    document.addEventListener("pointerdown", onGesture, { once: true });
    document.addEventListener("keydown", onGesture, { once: true });
    return () => {
      document.removeEventListener("pointerdown", onGesture);
      document.removeEventListener("keydown", onGesture);
    };
  }, [unlocked]);
  return { unlocked, unlock: () => setUnlocked(true) };
}
function deliverNotification(eventId, prefs, deps) {
  const info = NOTIF_EVENT_BY_ID[eventId];
  if (!info) throw new Error("deliverNotification: неизвестное событие «" + eventId + "»");
  const channels = prefs.matrix[eventId];
  if (channels.chat) deps.notify({ kind: info.tone, text: info.example });
  if (channels.toast) {
    deps.toast(info.tone, info.label, info.example, { actions: [{ label: "Скрыть" }] });
  }
  const sound = shouldPlaySound(deps.unlocked, channels, prefs.sound);
  if (sound) deps.play(prefs.sound, prefs.volume);
  return { chat: channels.chat, toast: channels.toast, sound };
}
function emptyChatText(status, error) {
  if (status === "loading") return "загрузка…";
  if (status === "error" || status === "offline") return error?.title ?? "уведомления не подключены";
  return "уведомлений нет";
}
function ChatSurface({ lines, status, error }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "chat-surface" }, lines.length ? lines.map((line) => /* @__PURE__ */ import_react20.default.createElement(ChatLine, { key: line.key, kind: line.kind, text: line.text })) : /* @__PURE__ */ import_react20.default.createElement("div", { className: "chat-line" }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i i-bell", "aria-hidden": "true" }), /* @__PURE__ */ import_react20.default.createElement("span", null, emptyChatText(status, error))));
}
function MatrixTable({ prefs, onToggle, onShow }) {
  return /* @__PURE__ */ import_react20.default.createElement("table", { className: "notif-matrix" }, /* @__PURE__ */ import_react20.default.createElement("thead", null, /* @__PURE__ */ import_react20.default.createElement("tr", null, /* @__PURE__ */ import_react20.default.createElement("th", { scope: "col" }, "событие"), CHANNELS.map((channel) => /* @__PURE__ */ import_react20.default.createElement("th", { key: channel.id, scope: "col" }, channel.label)), /* @__PURE__ */ import_react20.default.createElement("th", { scope: "col" }, /* @__PURE__ */ import_react20.default.createElement("span", { className: "orch-visually-hidden" }, "действие")))), /* @__PURE__ */ import_react20.default.createElement("tbody", null, NOTIF_EVENTS.map((event) => /* @__PURE__ */ import_react20.default.createElement("tr", { key: event.id }, /* @__PURE__ */ import_react20.default.createElement("td", null, event.label), CHANNELS.map((channel) => /* @__PURE__ */ import_react20.default.createElement("td", { key: channel.id }, /* @__PURE__ */ import_react20.default.createElement(
    "input",
    {
      type: "checkbox",
      "aria-label": event.label + ": " + channel.label,
      checked: prefs.matrix[event.id][channel.id],
      onChange: () => onToggle(event.id, channel.id)
    }
  ))), /* @__PURE__ */ import_react20.default.createElement("td", { className: "notif-matrix-action" }, /* @__PURE__ */ import_react20.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: () => onShow(event.id) }, "Показать"))))));
}
function deliveryText(result) {
  if (!result) return "нажми «Показать» - каналы возьмутся из матрицы";
  return "последняя доставка: чат " + (result.chat ? "да" : "нет") + " · тост " + (result.toast ? "да" : "нет") + " · звук " + (result.sound ? "да" : "нет");
}
function SoundControls({ prefs, onChange, onPlay }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-sound" }, /* @__PURE__ */ import_react20.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react20.default.createElement("label", { className: "field-label", htmlFor: "sound-id" }, "Сигнал"), /* @__PURE__ */ import_react20.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react20.default.createElement("select", { className: "select", id: "sound-id", value: prefs.sound, onChange: (event) => onChange({ ...prefs, sound: event.target.value }) }, SOUND_OPTIONS.map((option) => /* @__PURE__ */ import_react20.default.createElement("option", { key: option.id, value: option.id }, option.label))), /* @__PURE__ */ import_react20.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))), /* @__PURE__ */ import_react20.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react20.default.createElement("label", { className: "field-label", htmlFor: "sound-volume" }, "Громкость ", Math.round(prefs.volume * 100), "%"), /* @__PURE__ */ import_react20.default.createElement(
    "input",
    {
      id: "sound-volume",
      type: "range",
      min: "0",
      max: "1",
      step: "0.1",
      value: prefs.volume,
      onChange: (event) => onChange({ ...prefs, volume: Number(event.target.value) })
    }
  )), /* @__PURE__ */ import_react20.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onPlay }, /* @__PURE__ */ import_react20.default.createElement("i", { className: "i i-play", "aria-hidden": "true" }), "Прослушать"));
}
function ChannelsSection({ model }) {
  const { lines, status, error, prefs, lastDelivery, unlocked, onToggle, onShow, onChange, onPlay } = model;
  return /* @__PURE__ */ import_react20.default.createElement("section", { className: "spec-col", "aria-label": "Чат-строки, каналы и звук" }, /* @__PURE__ */ import_react20.default.createElement("div", { className: "spec-label" }, "Чат-строки"), /* @__PURE__ */ import_react20.default.createElement(ChatSurface, { lines, status, error }), /* @__PURE__ */ import_react20.default.createElement("div", { className: "spec-label" }, "Матрица «событие × канал»"), /* @__PURE__ */ import_react20.default.createElement(MatrixTable, { prefs, onToggle, onShow }), /* @__PURE__ */ import_react20.default.createElement("p", { className: "notif-hint" }, deliveryText(lastDelivery)), /* @__PURE__ */ import_react20.default.createElement("div", { className: "spec-label" }, "Звук"), /* @__PURE__ */ import_react20.default.createElement(SoundControls, { prefs, onChange, onPlay }), /* @__PURE__ */ import_react20.default.createElement("p", { className: "notif-hint" }, unlocked ? "жест был: звук разрешён" : "звук молчит до первого клика - это ограничение браузера"));
}
function CenterColumn({ model, toasts, onOpen, onOpenCard, onDismiss }) {
  return /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-col" }, /* @__PURE__ */ import_react20.default.createElement("section", { "aria-label": "Центр уведомлений" }, /* @__PURE__ */ import_react20.default.createElement("div", { className: "spec-label" }, "Центр уведомлений"), /* @__PURE__ */ import_react20.default.createElement(NotificationCenterPanel, { model, onOpen })), /* @__PURE__ */ import_react20.default.createElement("section", { "aria-label": "Тост" }, /* @__PURE__ */ import_react20.default.createElement("div", { className: "spec-label" }, "Тост"), /* @__PURE__ */ import_react20.default.createElement(ToastStack, { toasts, onDismiss, onOpenCard }), toasts.length ? null : /* @__PURE__ */ import_react20.default.createElement("p", { className: "notif-hint" }, "Тостов нет: включи событие в матрице и нажми «Показать» - тост появится здесь и скроется через 6 с.")));
}
function NotificationsPage({ transport: provided }) {
  const transport = (0, import_react21.useMemo)(() => provided ?? createTransport(), [provided]);
  const model = useNotifications(transport);
  const [openCardId, setOpenCardId] = (0, import_react21.useState)(null);
  const [prefs, setPrefs] = (0, import_react21.useState)(readPrefs);
  const { unlocked, unlock } = useAudioUnlock();
  const { toasts, push, dismiss } = useToastQueue();
  const [lines, setLines] = (0, import_react21.useState)([]);
  const [lastDelivery, setLastDelivery] = (0, import_react21.useState)(null);
  const lineSeq = (0, import_react21.useRef)(0);
  function update(next) {
    setPrefs(next);
    writePrefs(next);
  }
  function toggleChannel(eventId, channel) {
    update({
      ...prefs,
      matrix: { ...prefs.matrix, [eventId]: { ...prefs.matrix[eventId], [channel]: !prefs.matrix[eventId][channel] } }
    });
  }
  function showEvent(eventId) {
    setLastDelivery(deliverNotification(eventId, prefs, {
      notify: (item) => setLines((prev) => [{ key: "demo-" + lineSeq.current++, ...item }, ...prev].slice(0, 5)),
      toast: (kind, title, text, extra) => push({ kind, title, text, ...extra }),
      play: playNotificationSound,
      unlocked
    }));
  }
  function openNotification(item) {
    if (item.cardId) setOpenCardId(item.cardId);
    void model.markRead(item.id);
  }
  const chatLines = [
    ...lines,
    ...model.list.slice(0, 3).map((item) => ({ key: item.id, kind: item.kind, text: item.text }))
  ];
  return /* @__PURE__ */ import_react20.default.createElement("main", { className: "orch-notif-ui notif-page" }, /* @__PURE__ */ import_react20.default.createElement("style", null, notifications_css_default), /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-wrap" }, /* @__PURE__ */ import_react20.default.createElement("header", { className: "notif-page-head" }, /* @__PURE__ */ import_react20.default.createElement("span", { className: "eyebrow" }, "S8 · уведомления"), /* @__PURE__ */ import_react20.default.createElement("h1", null, "Уведомления"), /* @__PURE__ */ import_react20.default.createElement("p", null, "Тост, чат-строка и центр уведомлений.")), /* @__PURE__ */ import_react20.default.createElement("div", { className: "notif-grid" }, /* @__PURE__ */ import_react20.default.createElement(
    ChannelsSection,
    {
      model: {
        lines: chatLines,
        status: model.state.status,
        error: model.state.error,
        prefs,
        lastDelivery,
        unlocked,
        onToggle: toggleChannel,
        onShow: showEvent,
        onChange: update,
        onPlay: () => {
          unlock();
          playNotificationSound(prefs.sound, prefs.volume);
        }
      }
    }
  ), /* @__PURE__ */ import_react20.default.createElement(
    CenterColumn,
    {
      model,
      toasts,
      onOpen: openNotification,
      onOpenCard: setOpenCardId,
      onDismiss: dismiss
    }
  ))), openCardId ? /* @__PURE__ */ import_react20.default.createElement(CardDrawer, { cardId: openCardId, transport, onClose: () => setOpenCardId(null) }) : null);
}
var Component8 = NotificationsPage;

// client-src/screens/review-queue.jsx
var import_react22 = __toESM(require("react"), 1);
var import_react23 = require("react");

// client-src/styles/review-queue-css.js
var review_queue_css_default = `
@scope (.orch-review) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, h4, p, figure { margin: 0; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  select { font: inherit; color: inherit; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i-refresh { --icon: var(--ic-refresh); }
  .i-check { --icon: var(--ic-check); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover:not([disabled]) { border-color: var(--border-strong); background: var(--surface-2); }
  .btn:active:not([disabled]) { transform: scale(0.98); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover:not([disabled]) { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover:not([disabled]) { background: var(--surface-2); border-color: var(--border-strong); }
  .btn-ghost-danger { border-color: transparent; background: transparent; color: var(--danger-ink); }
  .btn-ghost-danger:hover:not([disabled]) { border-color: transparent; background: var(--danger-soft); color: var(--danger-ink); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  .btn-icon { display: inline-grid; place-items: center; width: 28px; height: 28px; flex: none; border: 1px solid transparent; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); cursor: pointer; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .btn-icon .i { --sz: 16px; }
  .btn-icon:hover { background: var(--surface-2); color: var(--text); }

  /* ---------- сегменты: app.css ---------- */
  .seg { display: inline-flex; align-items: center; height: 32px; padding: 2px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface-2); }
  .seg button { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border: 1px solid transparent; border-radius: var(--r-icon); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .seg button:hover { color: var(--text); }
  .seg button.is-active { border-color: var(--border); background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }

  .metric-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .metric-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-height: 20px; }
  .metric-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .table-scroll { overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  /* ---------- спектр сложности C1-C5 ---------- */
  .review-spectrum { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
  .review-spectrum-item { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); text-align: left; transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out); }
  .review-spectrum-item:hover { border-color: var(--border-strong); }
  .review-spectrum-item.is-active { border-color: var(--accent); background: var(--accent-soft); }
  .review-spectrum-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; }
  .review-spectrum-name { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .review-spectrum-item.is-active .review-spectrum-name { color: var(--accent-ink); }
  .review-spectrum-bar { display: block; height: 4px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
  .review-spectrum-bar i { display: block; height: 100%; width: var(--w, 0%); border-radius: inherit; background: var(--accent); transition: width var(--dur-card) var(--ease-out); }
  .review-spectrum-foot { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- панель инструментов: REVIEW_CSS макета ---------- */
  .review-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .review-toolbar .seg { flex-wrap: wrap; height: auto; min-height: 32px; }
  .review-search { flex: 1 1 220px; min-width: 220px; }
  .review-sort { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-sort select { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
  .review-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }

  /* ---------- раскладка: таблица и очередь ревьюера ---------- */
  .review-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 12px; align-items: start; }
  .review-main { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .review-rail { min-width: 0; }
  .review-rail-list { display: flex; flex-direction: column; gap: 2px; max-height: 440px; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .review-rail-item { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; width: 100%; padding: 7px 8px; border-radius: var(--r-icon); text-align: left; transition: background var(--dur-fast) var(--ease-out); }
  .review-rail-item:hover { background: var(--surface-2); }
  .review-rail-title { overflow: hidden; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); text-overflow: ellipsis; white-space: nowrap; }
  .review-rail-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; font-variant-numeric: tabular-nums; }

  /* ---------- таблица кандидатов ---------- */
  .review-scroll { max-height: 440px; }
  .review-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .review-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .review-table tbody tr:last-child td { border-bottom: 0; }
  .review-table tbody tr:hover { background: var(--surface-2); }
  .review-card-link { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .review-card-link:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
  .review-card-link:hover .review-card-title { text-decoration: underline; text-underline-offset: 2px; }
  .review-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
  .review-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .review-c { display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .review-p { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .review-klass { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .review-klass.is-approved { background: var(--success-soft); color: var(--success-ink); }
  .review-klass.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }
  .review-klass.is-pending { background: var(--accent-soft); color: var(--accent-ink); }
  .review-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }

  /* ---------- drawer карточки: app.css ---------- */
  .backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 50; display: flex; flex-direction: column; width: 720px; max-width: 100vw; overflow: hidden; background: var(--surface); border-radius: var(--r-drawer) 0 0 var(--r-drawer); box-shadow: var(--shadow-drawer); }
  .drawer-head { position: relative; flex: none; padding: 16px 20px 0 24px; }
  .drawer-close { position: absolute; top: 14px; right: 14px; }
  .drawer-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 28px; padding-right: 34px; }
  .drawer-id { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }
  .drawer-title { max-width: 64ch; margin-top: 10px; font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; text-wrap: balance; }
  .drawer-body { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; padding: 16px 24px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .review-drawer { width: 480px; }
  .drawer-loading { display: flex; align-items: center; gap: 8px; padding: 4px 0 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .drawer-loading .i { animation: review-spin 1.4s linear infinite; }
  @keyframes review-spin { to { transform: rotate(360deg); } }

  /* ---------- гейты, вердикт: REVIEW_CSS макета ---------- */
  .review-gates { display: grid; gap: 6px; margin: 0 0 14px; padding: 0; list-style: none; }
  .review-gate { display: flex; align-items: center; gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-gate.is-ok { color: var(--success-ink); }
  .review-gate.is-missing { color: var(--danger-ink); }
  .review-gate.is-unknown { color: var(--text-muted); }
  .review-gate-label { min-width: 96px; color: var(--text); font-weight: 500; }
  .review-drawer-row { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-verdict { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .review-verdict-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .review-verdict-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .review-verdict-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .review-notice { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .review-notice.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .review-notice .i { --sz: 14px; }
  .review-notice span { flex: 1 1 160px; min-width: 0; }
  .review-notice .btn { flex: none; }

  .field-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .field-hint.is-danger { color: var(--danger-ink); }
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }

  /* S10 внутри страницы: снимаем собственную рамку и отступы контейнера состояний. */
  .orch-states.review-state { flex: none; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .review-state .state-body { padding: 12px 0; }

  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .review-layout { grid-template-columns: minmax(0, 1fr); }
    .review-rail-list { max-height: 260px; }
  }

  @media (max-width: 640px) {
    .kpi-grid { grid-template-columns: minmax(0, 1fr); }
    .review-drawer { width: 100%; }
  }
}
`;

// client-src/screens/review-queue.jsx
var REVIEW_COLUMN = "review";
var VERDICT_KIND = "review_verdict";
var VERDICT_PAGE = 500;
var PRIORITIES = Object.freeze(["P0", "P1", "P2", "P3"]);
var COMPLEXITIES2 = Object.freeze(["C1", "C2", "C3", "C4", "C5"]);
var REVIEW_STATES = Object.freeze(["approved", "blocked", "pending"]);
var REVIEW_STATE_LABELS = Object.freeze({
  approved: "approve",
  blocked: "block",
  pending: "без вердикта"
});
var REVIEW_SORTS = Object.freeze([
  { id: "queue", label: "очередь: приоритет" },
  { id: "complexity", label: "сложность C1-C5" },
  { id: "card", label: "номер карточки" }
]);
function complexityOf(value) {
  const text = typeof value === "number" ? "C" + value : String(value ?? "").trim().toUpperCase();
  return COMPLEXITIES2.includes(text) ? text : null;
}
function reviewColumnOf(board) {
  const columns = Array.isArray(board?.columns) ? board.columns : [];
  return columns.find((column) => column?.id === REVIEW_COLUMN) ?? columns.find((column) => String(column?.title ?? "").trim().toLowerCase() === REVIEW_COLUMN) ?? null;
}
function verdictsByCard(events) {
  const verdicts = /* @__PURE__ */ new Map();
  for (const event of Array.isArray(events) ? events : []) {
    if (event?.kind !== VERDICT_KIND || typeof event.cardId !== "string") continue;
    const raw = event.payload?.verdict;
    const state = raw === "approve" ? "approved" : raw === "reject" || raw === "block" ? "blocked" : null;
    if (!state) continue;
    verdicts.set(event.cardId, {
      state,
      at: typeof event.ts === "string" ? event.ts : null,
      notes: typeof event.payload?.notes === "string" ? event.payload.notes : "",
      commitRef: typeof event.payload?.commitRef === "string" ? event.payload.commitRef : "",
      reviewer: typeof event.agent === "string" ? event.agent : null
    });
  }
  return verdicts;
}
function reviewCandidate(card, verdict = null) {
  return {
    id: String(card.id),
    title: typeof card.title === "string" ? card.title : "",
    complexity: complexityOf(card.complexity),
    priority: typeof card.priority === "string" ? card.priority : null,
    agent: typeof card.agent === "string" ? card.agent : null,
    type: typeof card.type === "string" ? card.type : null,
    state: verdict?.state ?? "pending",
    verdictAt: verdict?.at ?? null,
    verdictNotes: verdict?.notes ?? "",
    commitRef: verdict?.commitRef ?? "",
    reviewer: verdict?.reviewer ?? null
  };
}
function reviewCandidates(board, verdicts = /* @__PURE__ */ new Map()) {
  const column = reviewColumnOf(board);
  if (!column) return [];
  return (Array.isArray(board?.cards) ? board.cards : []).filter((card) => card?.columnId === column.id).map((card) => reviewCandidate(card, verdicts.get(card.id)));
}
function summarizeReviewQueue(cards) {
  const summary = { total: cards.length, approved: 0, blocked: 0, pending: 0 };
  for (const card of cards) {
    if (card.state === "approved") summary.approved += 1;
    else if (card.state === "blocked") summary.blocked += 1;
    else summary.pending += 1;
  }
  return summary;
}
function complexityCounts(cards) {
  return COMPLEXITIES2.map((complexity) => ({
    complexity,
    count: cards.filter((card) => card.complexity === complexity).length
  }));
}
function priorityRank(priority) {
  const index = PRIORITIES.indexOf(priority);
  return index === -1 ? PRIORITIES.length : index;
}
function sortReviewCards(cards, sort = "queue") {
  const byCard = (a, b) => a.id.localeCompare(b.id, "en", { numeric: true });
  const list = [...cards];
  if (sort === "card") return list.sort(byCard);
  if (sort === "complexity") {
    const rank = (card) => card.complexity ? COMPLEXITIES2.indexOf(card.complexity) : COMPLEXITIES2.length;
    return list.sort((a, b) => rank(a) - rank(b) || byCard(a, b));
  }
  return list.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || byCard(a, b));
}
function matchesReviewQuery(card, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return card.id.toLowerCase().includes(needle) || card.title.toLowerCase().includes(needle);
}
function reviewerQueue(cards) {
  return sortReviewCards(cards.filter((card) => card.state !== "approved"), "queue");
}
async function loadVerdictEvents(transport) {
  const events = [];
  let since = 0;
  for (; ; ) {
    const page = await transport.journal({ kind: VERDICT_KIND, since, limit: VERDICT_PAGE });
    const batch = Array.isArray(page?.events) ? page.events : [];
    events.push(...batch);
    if (batch.length < VERDICT_PAGE) return events;
    if (!Number.isInteger(page?.cursor) || page.cursor <= since) return events;
    since = page.cursor;
  }
}
async function loadReviewQueue(transport) {
  const [board, events] = await Promise.all([transport.board(), loadVerdictEvents(transport)]);
  return reviewCandidates(board, verdictsByCard(events));
}
function describeError9(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return { message, hint: "У инструмента нет роута панели: проверьте, что плагин оркестратора загружен." };
  }
  if (cause?.code === "MALFORMED") {
    return { message, hint: "Ответ панели не совпал с контрактом: обновите панель и плагин." };
  }
  return { message };
}
function useReviewQueue(transport) {
  const [state, setState] = (0, import_react23.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react23.useState)(0);
  const reload = (0, import_react23.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react23.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    loadReviewQueue(transport).then((cards) => {
      if (!alive) return;
      setState(cards.length ? { status: "ready", data: cards } : { status: "empty", data: cards });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError9(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function useCardDetail(cardId, transport) {
  const [state, setState] = (0, import_react23.useState)({ status: "loading", card: null, error: null });
  const request = (0, import_react23.useRef)(0);
  const reload = (0, import_react23.useCallback)(async () => {
    const token = ++request.current;
    setState((prev) => ({ status: prev.card ? "ready" : "loading", card: prev.card, error: null }));
    try {
      const card = await transport.card(cardId);
      if (token === request.current) setState({ status: "ready", card, error: null });
    } catch (error) {
      if (token === request.current) setState((prev) => ({ status: prev.card ? "ready" : "error", card: prev.card, error }));
    }
  }, [cardId, transport]);
  (0, import_react23.useEffect)(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);
  return { ...state, reload };
}
function useVerdict(cardId, transport, onChanged) {
  const [state, setState] = (0, import_react23.useState)({ pending: false, notice: null, error: null });
  const send = (0, import_react23.useCallback)(async (event, decision) => {
    setState({ pending: true, notice: null, error: null });
    try {
      const result = await transport.flowEvent({ card: cardId, event, decision });
      if (result?.error) {
        throw Object.assign(new Error(result.error.message ?? "Переход отклонён"), { code: result.error.code });
      }
      const label3 = event === "approve" ? "approve" : "block";
      setState({
        pending: false,
        notice: label3 + " записан: " + (result?.from ?? "review") + " → " + (result?.to ?? "?"),
        error: null
      });
      onChanged?.();
    } catch (error) {
      setState({ pending: false, notice: null, error });
    }
  }, [cardId, transport, onChanged]);
  return { ...state, send };
}
function ReviewChip({ state }) {
  return /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-klass is-" + state }, REVIEW_STATE_LABELS[state]);
}
function ReviewKpi({ summary }) {
  const items = [
    { label: "в Review", value: summary.total, foot: "карточек в колонке" },
    { label: "approve", value: summary.approved, foot: "вердикт в журнале" },
    { label: "block", value: summary.blocked, foot: "последний вердикт - block" },
    { label: "без вердикта", value: summary.pending, foot: "ждут ревьюера" }
  ];
  return /* @__PURE__ */ import_react22.default.createElement("div", { className: "kpi-grid", role: "group", "aria-label": "Сводка очереди Review" }, items.map((item) => /* @__PURE__ */ import_react22.default.createElement("article", { className: "kpi", key: item.label }, /* @__PURE__ */ import_react22.default.createElement("span", { className: "kpi-label" }, item.label), /* @__PURE__ */ import_react22.default.createElement("span", { className: "kpi-value" }, item.value), /* @__PURE__ */ import_react22.default.createElement("span", { className: "kpi-foot" }, item.foot))));
}
function ComplexitySpectrum({ cards, active, onPick }) {
  const counts = complexityCounts(cards);
  const max = Math.max(1, ...counts.map((item) => item.count));
  const unrated = cards.filter((card) => card.complexity === null).length;
  return /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-spectrum", role: "group", "aria-label": "Спектр сложности C1-C5" }, counts.map(({ complexity, count }) => /* @__PURE__ */ import_react22.default.createElement(
    "button",
    {
      key: complexity,
      className: "review-spectrum-item" + (active === complexity ? " is-active" : ""),
      type: "button",
      "aria-pressed": active === complexity,
      "aria-label": complexity + ": " + count,
      onClick: () => onPick(active === complexity ? "all" : complexity)
    },
    /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-spectrum-head" }, /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-spectrum-name" }, complexity), /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-count" }, count)),
    /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-spectrum-bar", "aria-hidden": "true" }, /* @__PURE__ */ import_react22.default.createElement("i", { style: { "--w": Math.round(count / max * 100) + "%" } }))
  )), unrated ? /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-spectrum-foot" }, "без оценки: ", unrated) : null);
}
function CandidateTable({ cards, onOpen }) {
  return /* @__PURE__ */ import_react22.default.createElement("div", { className: "table-scroll review-scroll" }, /* @__PURE__ */ import_react22.default.createElement("table", { className: "review-table", "aria-label": "Очередь Review" }, /* @__PURE__ */ import_react22.default.createElement("thead", null, /* @__PURE__ */ import_react22.default.createElement("tr", null, /* @__PURE__ */ import_react22.default.createElement("th", { scope: "col" }, "сложность"), /* @__PURE__ */ import_react22.default.createElement("th", { scope: "col" }, "карточка"), /* @__PURE__ */ import_react22.default.createElement("th", { scope: "col" }, "ревью"))), /* @__PURE__ */ import_react22.default.createElement("tbody", null, cards.map((card) => /* @__PURE__ */ import_react22.default.createElement("tr", { key: card.id }, /* @__PURE__ */ import_react22.default.createElement("td", null, /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-c" }, card.complexity ?? "—")), /* @__PURE__ */ import_react22.default.createElement("td", null, /* @__PURE__ */ import_react22.default.createElement("button", { className: "review-card-link", type: "button", onClick: () => onOpen(card) }, /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-card-id mono" }, card.id), /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-card-title" }, card.title || "Без названия"))), /* @__PURE__ */ import_react22.default.createElement("td", null, /* @__PURE__ */ import_react22.default.createElement(ReviewChip, { state: card.state })))))));
}
function ReviewerQueue({ cards, onOpen }) {
  const queue = reviewerQueue(cards);
  return /* @__PURE__ */ import_react22.default.createElement("section", { className: "metric-card review-rail", "aria-label": "Очередь ревьюера" }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react22.default.createElement("h3", null, "Очередь ревьюера"), /* @__PURE__ */ import_react22.default.createElement("span", { className: "metric-sub" }, queue.length, " ждут")), queue.length ? /* @__PURE__ */ import_react22.default.createElement("ol", { className: "review-rail-list" }, queue.map((card) => /* @__PURE__ */ import_react22.default.createElement("li", { key: card.id }, /* @__PURE__ */ import_react22.default.createElement("button", { className: "review-rail-item", type: "button", onClick: () => onOpen(card) }, /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-c" }, card.complexity ?? "—"), /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-rail-title" }, card.title || "Без названия"), /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-rail-meta" }, card.priority ?? "без P", " · ", card.id))))) : /* @__PURE__ */ import_react22.default.createElement("p", { className: "feed-hint" }, "Очередь пуста: у всех карточек Review есть approve."));
}
var GATE_ICON = Object.freeze({ ok: "i-check", missing: "i-x", unknown: "i-lock" });
function gateRows(candidate, card, status) {
  const comments = Array.isArray(card?.comments) ? card.comments.length : null;
  return [
    {
      key: "code",
      label: "код",
      tone: candidate.commitRef ? "ok" : "unknown",
      text: candidate.commitRef ? "вердикт ссылается на коммит " + candidate.commitRef : "не подключено: роут карточки не отдаёт коммит"
    },
    {
      key: "review",
      label: "ревью",
      tone: candidate.state === "approved" ? "ok" : "missing",
      text: candidate.state === "approved" ? "approve в журнале" + (candidate.reviewer ? " · " + candidate.reviewer : "") : candidate.state === "blocked" ? "block в журнале" : "нет вердикта"
    },
    {
      key: "iteration",
      label: "итерация",
      tone: "unknown",
      text: "не подключено: у панели нет роута итераций"
    },
    {
      key: "comment",
      label: "комментарий",
      tone: comments === null ? "unknown" : comments ? "ok" : "missing",
      text: comments === null ? status === "error" ? "карточка не загрузилась" : "читаю карточку…" : comments ? "комментариев: " + comments : "нет комментария"
    }
  ];
}
function VerdictPanel({ candidate, transitions, ready, pending, notice, error, onVerdict }) {
  const canApprove = transitions.includes("approve");
  const canBlock = transitions.includes("return");
  const reason = (allowed, event) => {
    if (!ready) return "Карточка ещё не загружена";
    return allowed ? "Записать " + event : "На этапе карточки нет перехода " + event;
  };
  return /* @__PURE__ */ import_react22.default.createElement("section", { className: "review-verdict", "aria-label": "Вердикт ревью" }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-verdict-head" }, /* @__PURE__ */ import_react22.default.createElement("h3", null, "Вердикт"), /* @__PURE__ */ import_react22.default.createElement(ReviewChip, { state: candidate.state })), /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-verdict-actions" }, /* @__PURE__ */ import_react22.default.createElement(
    "button",
    {
      className: "btn btn-primary btn-sm",
      type: "button",
      disabled: pending || !canApprove,
      title: reason(canApprove, "approve"),
      onClick: () => onVerdict("approve", true)
    },
    /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }),
    "approve"
  ), /* @__PURE__ */ import_react22.default.createElement(
    "button",
    {
      className: "btn btn-ghost-danger btn-sm",
      type: "button",
      disabled: pending || !canBlock,
      title: reason(canBlock, "return"),
      onClick: () => onVerdict("return", false)
    },
    /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-x", "aria-hidden": "true" }),
    "block"
  )), /* @__PURE__ */ import_react22.default.createElement("p", { className: "field-hint" }, "Панель пишет переход этапа approve/return; запись review_verdict делает оркестратор."), notice ? /* @__PURE__ */ import_react22.default.createElement("p", { className: "field-hint", role: "status" }, notice) : null, error ? /* @__PURE__ */ import_react22.default.createElement("p", { className: "field-hint is-danger", role: "alert" }, error.message ?? String(error)) : null);
}
function ReviewDrawer({ candidate, transport, onClose, onChanged }) {
  const { status, card, error, reload } = useCardDetail(candidate.id, transport);
  const verdict = useVerdict(candidate.id, transport, onChanged);
  const transitions = Array.isArray(card?.flow?.transitions) ? card.flow.transitions : [];
  const gates = gateRows(candidate, card, status);
  (0, import_react23.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return /* @__PURE__ */ import_react22.default.createElement(import_react22.default.Fragment, null, /* @__PURE__ */ import_react22.default.createElement("div", { className: "backdrop", "aria-hidden": "true", onClick: onClose }), /* @__PURE__ */ import_react22.default.createElement("aside", { className: "drawer review-drawer", role: "dialog", "aria-modal": "true", "aria-label": "Карточка " + candidate.id }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "drawer-head" }, /* @__PURE__ */ import_react22.default.createElement("button", { className: "btn-icon drawer-close", type: "button", "aria-label": "Закрыть", onClick: onClose, autoFocus: true }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })), /* @__PURE__ */ import_react22.default.createElement("div", { className: "drawer-top" }, /* @__PURE__ */ import_react22.default.createElement("span", { className: "drawer-id" }, candidate.id), /* @__PURE__ */ import_react22.default.createElement(ReviewChip, { state: candidate.state }), candidate.complexity ? /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-c" }, candidate.complexity) : null, candidate.priority ? /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-p" }, candidate.priority) : null), /* @__PURE__ */ import_react22.default.createElement("h2", { className: "drawer-title" }, candidate.title || "Без названия")), /* @__PURE__ */ import_react22.default.createElement("div", { className: "drawer-body" }, status === "loading" ? /* @__PURE__ */ import_react22.default.createElement("p", { className: "drawer-loading", role: "status" }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загрузка карточки…") : null, error ? /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-notice" + (isNotConnected(error) ? "" : " is-danger"), role: "alert" }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i " + (isNotConnected(error) ? "i-lock" : "i-alert"), "aria-hidden": "true" }), /* @__PURE__ */ import_react22.default.createElement("span", null, error.message), isNotConnected(error) ? null : /* @__PURE__ */ import_react22.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: reload }, "Повторить")) : null, /* @__PURE__ */ import_react22.default.createElement("ul", { className: "review-gates", "aria-label": "Гейты карточки" }, gates.map((gate) => /* @__PURE__ */ import_react22.default.createElement("li", { className: "review-gate is-" + gate.tone, key: gate.key }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i " + GATE_ICON[gate.tone], "aria-hidden": "true" }), /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-gate-label" }, gate.label), /* @__PURE__ */ import_react22.default.createElement("span", null, gate.text)))), card ? /* @__PURE__ */ import_react22.default.createElement("p", { className: "review-drawer-row" }, /* @__PURE__ */ import_react22.default.createElement("strong", null, "Этап:"), " ", card.flow?.stage ?? "не отдаётся", transitions.length ? " · переходы: " + transitions.join(", ") : "") : null, /* @__PURE__ */ import_react22.default.createElement(
    VerdictPanel,
    {
      candidate,
      transitions,
      ready: status === "ready",
      pending: verdict.pending,
      notice: verdict.notice,
      error: verdict.error,
      onVerdict: verdict.send
    }
  ))));
}
function ReviewQueueScreen({ transport }) {
  const api = (0, import_react23.useMemo)(() => transport ?? createTransport(), [transport]);
  const [state, reload] = useReviewQueue(api);
  const [stateFilter, setStateFilter] = (0, import_react23.useState)("all");
  const [complexity, setComplexity] = (0, import_react23.useState)("all");
  const [query, setQuery] = (0, import_react23.useState)("");
  const [sort, setSort] = (0, import_react23.useState)("queue");
  const [selected, setSelected] = (0, import_react23.useState)(null);
  const resetFilters = () => {
    setStateFilter("all");
    setComplexity("all");
    setQuery("");
  };
  return /* @__PURE__ */ import_react22.default.createElement("section", { className: "surface-panel orch-review", "aria-label": "Очередь Review" }, /* @__PURE__ */ import_react22.default.createElement("style", null, review_queue_css_default), /* @__PURE__ */ import_react22.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react22.default.createElement("div", { className: "dash" }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "dash-head" }, /* @__PURE__ */ import_react22.default.createElement("div", null, /* @__PURE__ */ import_react22.default.createElement("h1", null, "Очередь Review"), /* @__PURE__ */ import_react22.default.createElement("p", { className: "dash-sub" }, "разгрузка Review · кандидаты, вердикты и гейты")), /* @__PURE__ */ import_react22.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: reload }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Обновить")), /* @__PURE__ */ import_react22.default.createElement("div", { className: "orch-states review-state" }, /* @__PURE__ */ import_react22.default.createElement(
    StateView,
    {
      state,
      onRetry: reload,
      skeleton: "table",
      empty: { title: "Очередь Review пуста", text: "В Review нет карточек - закрывать нечего." }
    },
    (cards) => {
      const summary = summarizeReviewQueue(cards);
      const visible = sortReviewCards(
        cards.filter((card) => stateFilter === "all" || card.state === stateFilter).filter((card) => complexity === "all" || card.complexity === complexity).filter((card) => matchesReviewQuery(card, query)),
        sort
      );
      const filterParts = [];
      if (stateFilter !== "all") filterParts.push("вердикт «" + REVIEW_STATE_LABELS[stateFilter] + "»");
      if (complexity !== "all") filterParts.push("сложность " + complexity);
      if (query.trim()) filterParts.push("запрос «" + query.trim() + "»");
      return /* @__PURE__ */ import_react22.default.createElement(import_react22.default.Fragment, null, /* @__PURE__ */ import_react22.default.createElement(ReviewKpi, { summary }), /* @__PURE__ */ import_react22.default.createElement(ComplexitySpectrum, { cards, active: complexity, onPick: setComplexity }), /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-toolbar" }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "seg", role: "group", "aria-label": "Фильтр по вердикту" }, /* @__PURE__ */ import_react22.default.createElement(
        "button",
        {
          type: "button",
          className: stateFilter === "all" ? "is-active" : void 0,
          "aria-pressed": stateFilter === "all",
          onClick: () => setStateFilter("all")
        },
        "все ",
        /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-count" }, cards.length)
      ), REVIEW_STATES.map((value) => /* @__PURE__ */ import_react22.default.createElement(
        "button",
        {
          key: value,
          type: "button",
          className: stateFilter === value ? "is-active" : void 0,
          "aria-pressed": stateFilter === value,
          onClick: () => setStateFilter(value)
        },
        REVIEW_STATE_LABELS[value],
        " ",
        /* @__PURE__ */ import_react22.default.createElement("span", { className: "review-count" }, summary[value])
      ))), /* @__PURE__ */ import_react22.default.createElement("div", { className: "search review-search" }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react22.default.createElement(
        "input",
        {
          className: "input",
          type: "search",
          placeholder: "Поиск: k-номер или название",
          "aria-label": "Поиск по карточкам",
          value: query,
          onChange: (event) => setQuery(event.target.value)
        }
      ), query ? /* @__PURE__ */ import_react22.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => setQuery("") }, /* @__PURE__ */ import_react22.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null), /* @__PURE__ */ import_react22.default.createElement("label", { className: "review-sort" }, "Сортировка", /* @__PURE__ */ import_react22.default.createElement("select", { value: sort, "aria-label": "Сортировка", onChange: (event) => setSort(event.target.value) }, REVIEW_SORTS.map((option) => /* @__PURE__ */ import_react22.default.createElement("option", { key: option.id, value: option.id }, option.label))))), /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-layout" }, /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-main" }, visible.length ? /* @__PURE__ */ import_react22.default.createElement(CandidateTable, { cards: visible, onOpen: setSelected }) : /* @__PURE__ */ import_react22.default.createElement("div", { className: "review-filter-empty", role: "status" }, /* @__PURE__ */ import_react22.default.createElement("p", { className: "feed-hint" }, "Ничего не найдено", filterParts.length ? ": " + filterParts.join(", ") : "", "."), /* @__PURE__ */ import_react22.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: resetFilters }, "Сбросить фильтр"))), /* @__PURE__ */ import_react22.default.createElement(ReviewerQueue, { cards, onOpen: setSelected })));
    }
  ))), selected ? /* @__PURE__ */ import_react22.default.createElement(
    ReviewDrawer,
    {
      key: selected.id,
      candidate: selected,
      transport: api,
      onClose: () => setSelected(null),
      onChanged: reload
    }
  ) : null);
}
var Component9 = ReviewQueueScreen;

// client-src/screens/releases.jsx
var import_react24 = __toESM(require("react"), 1);

// client-src/styles/releases-css.js
var releases_css_default = `
@scope (.orch-releases) {
  :scope {
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-arrow-up: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 20V5M5 12l7-7 7 7'/%3E%3C/svg%3E");
    --ic-flag: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4m0 0h11l-2 4 2 4H5'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--bg);
    color: var(--text);
    font: var(--fs-body)/var(--lh-body) var(--font-sans);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, p { margin: 0; }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  button { border: 0; padding: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
  table { width: 100%; border-collapse: collapse; }

  /* ---------- иконки: маски app.css ---------- */
  .i { --sz: 16px; display: inline-block; width: var(--sz); height: var(--sz); flex: none; background-color: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-check { --icon: var(--ic-check); }
  .i-x { --icon: var(--ic-x); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }
  .i-plus { --icon: var(--ic-plus); }
  .i-arrow-up { --icon: var(--ic-arrow-up); }
  .i-flag { --icon: var(--ic-flag); }

  /* ---------- кнопки: app.css ---------- */
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
  .btn .i { --sz: 16px; }
  .btn:hover:not([disabled]) { border-color: var(--border-strong); background: var(--surface-2); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover:not([disabled]) { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-ghost-danger { border-color: transparent; background: transparent; color: var(--danger-ink); }
  .btn-ghost-danger:hover:not([disabled]) { border-color: transparent; background: var(--danger-soft); color: var(--danger-ink); }
  .btn-sm { height: 28px; padding: 0 10px; font-size: var(--fs-small); line-height: var(--lh-small); }
  .btn-sm .i { --sz: 14px; }
  .btn[disabled] { opacity: 0.4; pointer-events: none; cursor: not-allowed; }

  /* ---------- поля и подсказки ---------- */
  .input { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
  .input:focus-visible { outline: none; box-shadow: var(--focus-ring); }
  .field-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .field-hint.is-danger { color: var(--danger-ink); }
  .hint-lock { display: flex; align-items: center; gap: 6px; }
  .feed-hint { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .mono { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); }

  /* ---------- страница: 04-metrics.css ---------- */
  .dash { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow-x: hidden; overflow-y: auto; padding: 16px 20px 20px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .dash-head h1 { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; letter-spacing: -0.01em; }
  .dash-sub { margin-top: 2px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .release-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .kpi { display: flex; flex-direction: column; gap: 2px; min-height: 92px; padding: 10px 12px; border-radius: var(--r-card); background: var(--bg); }
  .kpi-label { color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .kpi-value { display: flex; align-items: baseline; gap: 4px; color: var(--text); font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; font-variant-numeric: tabular-nums; }
  .kpi-foot { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin-top: auto; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; }
  .metric-sub { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); white-space: nowrap; }
  .table-scroll { overflow-x: hidden; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--r-icon); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  /* ---------- S10 внутри страницы ---------- */
  .orch-states.releases-state { flex: none; height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; gap: 8px; }
  .releases-state .state-body { padding: 12px 0; }

  /* ---------- список релизов: RELEASES_CSS макета ---------- */
  .release-layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  .release-scroll { max-height: 520px; }
  .release-table { font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .release-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; white-space: nowrap; }
  .release-table tbody tr:last-child td { border-bottom: 0; }
  .release-table tbody tr { cursor: pointer; }
  .release-table tbody tr:hover td { background: var(--surface-2); }
  .release-table tbody tr.is-selected td { background: var(--accent-soft); }
  .release-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .release-row { display: flex; align-items: baseline; gap: 8px; max-width: 280px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .release-row:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
  .release-version { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
  .release-id { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
  .release-branch-cell { max-width: 210px; overflow: hidden; text-overflow: ellipsis; }
  .release-active { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: 1; font-weight: 600; white-space: nowrap; }
  .release-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .release-status.is-preparing { background: var(--surface-2); color: var(--text-muted); }
  .release-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
  .release-status.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }
  .release-status.is-pushing { background: var(--warning-soft); color: var(--warning-ink); }
  .release-status.is-done { background: var(--success-soft); color: var(--success-ink); }
  .release-status.is-cancelled { background: var(--surface-2); color: var(--text-dim); }

  /* ---------- карточка релиза ---------- */
  .release-panel { display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
  .release-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .release-panel-head h2 { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
  .release-panel-chips { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .release-panel-sub { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); overflow-wrap: anywhere; }
  .release-panel-sub a { color: var(--accent-ink); }
  .release-loading { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-loading .i { animation: release-spin 1.4s linear infinite; }
  @keyframes release-spin { to { transform: rotate(360deg); } }

  .release-branches { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
  .release-branches div { display: grid; gap: 1px; min-width: 0; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--bg); }
  .release-branches dt { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .release-branches dd { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .release-warnings { display: grid; gap: 6px; }
  .release-warning { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: var(--r-chip); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-warning .i { --sz: 14px; margin-top: 1px; }
  .release-warning.is-danger { background: var(--danger-soft); color: var(--danger-ink); }
  .release-warning.is-warning { background: var(--warning-soft); color: var(--warning-ink); }
  .release-warning.is-info { background: var(--accent-soft); color: var(--accent-ink); }

  /* ---------- секции карточки ---------- */
  .release-section { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--border); }
  .release-section-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 24px; }
  .release-section-head h3 { margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
  .release-section-head .btn { margin-left: auto; }
  .release-flag { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
  .release-flag .i { --sz: 12px; }
  .release-flag.is-locked { background: var(--success-soft); color: var(--success-ink); }
  .release-flag.is-blocked { background: var(--danger-soft); color: var(--danger-ink); }

  .release-cards-scroll { max-height: 260px; }
  .release-cards-table { font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-cards-table th { padding: 6px 8px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .release-cards-table td { padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
  .release-cards-table tbody tr:last-child td { border-bottom: 0; }
  .release-card-id { color: var(--accent-ink); white-space: nowrap; }
  .release-card-title { overflow-wrap: anywhere; }
  .release-column { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }

  /* ---------- набор карточек в скоуп ---------- */
  .release-picker { display: grid; gap: 6px; padding: 8px; border: 1px dashed var(--border-strong); border-radius: var(--r-chip); }
  .release-candidates { display: grid; gap: 2px; max-height: 220px; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .release-candidate { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: var(--r-chip); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }
  .release-candidate:hover { background: var(--surface-2); }
  .release-candidate input { flex: none; }
  .release-candidate-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .release-picker-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }

  /* ---------- проверки ---------- */
  .release-checks { display: grid; gap: 4px; }
  .release-check { display: grid; grid-template-columns: auto minmax(80px, 1fr) minmax(0, 2fr) auto; align-items: center; gap: 8px; padding: 5px 8px; border-radius: var(--r-chip); background: var(--surface-2); font-size: var(--fs-small); line-height: var(--lh-small); }
  .release-check.is-ok { color: var(--success-ink); }
  .release-check.is-fail { background: var(--danger-soft); color: var(--danger-ink); }
  .release-check-name { font-weight: 600; overflow-wrap: anywhere; }
  .release-check-num { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); overflow-wrap: anywhere; }
  .release-check-meta { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .release-check.is-fail .release-check-num,
  .release-check.is-fail .release-check-meta { color: inherit; }

  /* ---------- блокировка и действия ---------- */
  .release-block-form { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .release-block-form .input { flex: 1 1 220px; }
  .release-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 12px; border-top: 1px solid var(--border); }

  /* ---------- уведомления ---------- */
  .notice { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: var(--r-card); background: var(--surface-2); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .notice .i { --sz: 16px; flex: none; }
  .notice > span { flex: 1; min-width: 0; }
  .notice--warning { background: var(--warning-soft); color: var(--warning-ink); }
  .notice--danger { background: var(--danger-soft); color: var(--danger-ink); }
  .notice--success { background: var(--success-soft); color: var(--success-ink); }
  .notice--info { background: var(--accent-soft); color: var(--accent-ink); }
  .notice .btn { flex: none; }

  /* ---------- подтверждение: app.css modal ---------- */
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .release-confirm { width: 520px; }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; min-height: 52px; padding: 10px 20px; border-bottom: 1px solid var(--border); }
  .modal-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .modal-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 20px; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; min-height: 60px; padding: 10px 20px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .release-confirm-body { display: grid; gap: 10px; }
  .release-confirm-text { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }

  /* ---------- адаптив ---------- */
  @media (max-width: 1200px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .release-layout { grid-template-columns: minmax(0, 1fr); }
  }

  @media (max-width: 640px) {
    .kpi-grid, .release-kpi { grid-template-columns: minmax(0, 1fr); }
    .release-branches { grid-template-columns: minmax(0, 1fr); }
    .release-confirm { width: calc(100vw - 24px); }
    .modal-foot { align-items: flex-start; flex-direction: column; }
    .release-check { grid-template-columns: auto minmax(0, 1fr); }
    .release-check-num, .release-check-meta { grid-column: 2; }
  }
}
`;

// client-src/screens/releases.jsx
var RELEASE_TOOLS = Object.freeze({
  list: "releaseList",
  show: "releaseShow",
  scope: "releaseScope",
  checks: "releaseChecks",
  push: "releasePush",
  block: "releaseBlock",
  cancel: "releaseCancel"
});
var RELEASE_STATUSES = Object.freeze(["preparing", "running", "blocked", "pushing", "done", "cancelled"]);
var RELEASE_STATUS_LABELS = Object.freeze({
  preparing: "готовится",
  running: "в работе",
  blocked: "заблокирован",
  pushing: "пуш и ПР",
  done: "завершён",
  cancelled: "отменён"
});
var TERMINAL_RELEASE_STATUSES = Object.freeze(["done", "cancelled"]);
var ACTIVE_RELEASE_STATUSES = Object.freeze(["pushing"]);
var COLUMN_LABELS = Object.freeze({
  triage: "Triage",
  todo: "Todo",
  in_progress: "In Progress",
  review: "Review",
  testing: "Testing",
  pre_release: "Pre-release",
  done: "Done",
  archive: "Archive"
});
var SCOPE_COLUMNS = Object.freeze(["triage", "todo"]);
var ReleaseDataError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ReleaseDataError";
    this.code = "MALFORMED";
  }
};
var malformed2 = (message) => {
  throw new ReleaseDataError(message);
};
var isObject5 = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var textOf = (value) => typeof value === "string" && value.trim() ? value.trim() : null;
function optionalText(value, what) {
  if (value === null || value === void 0) return null;
  if (typeof value !== "string") malformed2(what + ": строка или null");
  return value;
}
function optionalArray(value, what) {
  if (value === null || value === void 0) return null;
  if (!Array.isArray(value)) malformed2(what + ": массив обязателен");
  return value;
}
function isReleaseStatus(value) {
  return typeof value === "string" && RELEASE_STATUSES.includes(value);
}
var statusLabel = (status) => RELEASE_STATUS_LABELS[status] ?? status;
var isTerminal = (release) => Boolean(release) && TERMINAL_RELEASE_STATUSES.includes(release.status);
var isActiveRelease = (release) => Boolean(release) && ACTIVE_RELEASE_STATUSES.includes(release.status) && !release.blocked;
var columnLabel = (column) => COLUMN_LABELS[column] ?? column;
function plural2(count, forms) {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}
function formatReleaseDate(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return day + "." + month + "." + date.getFullYear();
}
function parseRelease(value) {
  if (!isObject5(value)) malformed2("Релиз - не объект");
  const id = textOf(value.id);
  if (!id) malformed2("У релиза нет id");
  const what = "У релиза " + id;
  if (!isReleaseStatus(value.status)) malformed2(what + " неизвестный статус: " + String(value.status));
  if (value.blocked !== void 0 && typeof value.blocked !== "boolean") malformed2(what + ": blocked - не boolean");
  return {
    id,
    name: textOf(value.name) ?? id,
    sourceBranch: optionalText(value.sourceBranch, what + ": sourceBranch"),
    releaseBranch: optionalText(value.releaseBranch, what + ": releaseBranch"),
    targetBranch: optionalText(value.targetBranch, what + ": targetBranch"),
    status: value.status,
    blocked: value.blocked === true,
    blockReason: optionalText(value.blockReason, what + ": blockReason"),
    scopeLockedAt: optionalText(value.scopeLockedAt, what + ": scopeLockedAt"),
    prUrl: optionalText(value.prUrl, what + ": prUrl"),
    createdAt: optionalText(value.createdAt, what + ": createdAt"),
    pushedAt: optionalText(value.pushedAt, what + ": pushedAt")
  };
}
function parseReleaseList(payload) {
  const list = Array.isArray(payload) ? payload : payload?.releases;
  if (!Array.isArray(list)) malformed2("Ответ releaseList без списка релизов");
  const releases = list.map(parseRelease);
  const seen = /* @__PURE__ */ new Set();
  for (const release of releases) {
    if (seen.has(release.id)) malformed2("Релиз " + release.id + " повторяется в ответе");
    seen.add(release.id);
  }
  return releases;
}
function parseReleaseCard(value) {
  if (!isObject5(value)) malformed2("Карточка релиза - не объект");
  const id = textOf(value.id) ?? textOf(value.cardId);
  if (!id) malformed2("У карточки релиза нет id");
  return {
    id,
    title: typeof value.title === "string" ? value.title : "",
    column: textOf(value.columnId) ?? textOf(value.column) ?? "",
    status: textOf(value.status)
  };
}
function parseCheckRun(value) {
  if (!isObject5(value)) malformed2("Прогон проверки - не объект");
  const name = textOf(value.name);
  if (!name) malformed2("У прогона проверки нет имени");
  if (typeof value.ok !== "boolean") malformed2("Проверка " + name + ": ok - не boolean");
  return {
    id: value.id ?? null,
    name,
    ok: value.ok,
    numbers: isObject5(value.numbers) ? value.numbers : {},
    durationSec: Number.isInteger(value.durationSec) ? value.durationSec : null,
    ts: optionalText(value.ts, "Проверка " + name + ": ts")
  };
}
function cardListOf(value) {
  const list = optionalArray(value, "releaseShow.cards");
  if (list === null) return null;
  const cards = list.map(parseReleaseCard);
  const seen = /* @__PURE__ */ new Set();
  for (const card of cards) {
    if (seen.has(card.id)) malformed2("Карточка " + card.id + " повторяется в релизе");
    seen.add(card.id);
  }
  return cards;
}
function parseReleaseDetail(payload) {
  if (!isObject5(payload)) malformed2("Ответ releaseShow - не объект");
  const source = isObject5(payload.release) ? { ...payload, ...payload.release } : payload;
  const release = parseRelease(source);
  const checks = optionalArray(source.checks, "releaseShow.checks");
  return {
    release,
    cards: cardListOf(source.cards),
    checks: checks === null ? null : checks.map(parseCheckRun),
    scopeLocked: typeof source.scopeLocked === "boolean" ? source.scopeLocked : null,
    scopeReason: optionalText(source.scopeReason, "releaseShow.scopeReason"),
    active: typeof source.active === "boolean" ? source.active : null,
    failedRequired: Array.isArray(source.failedRequired) ? source.failedRequired.filter((item) => typeof item === "string") : null
  };
}
var idsOf = (list) => list.map((item) => typeof item === "string" ? item : textOf(item?.id)).filter(Boolean);
function parseScopeResult(payload) {
  if (!isObject5(payload)) malformed2("Ответ releaseScope - не объект");
  const added = optionalArray(payload.added, "releaseScope.added");
  if (added === null) malformed2("releaseScope.added: массив обязателен");
  const skipped = optionalArray(payload.skipped, "releaseScope.skipped") ?? [];
  return {
    added: idsOf(added),
    skipped: idsOf(skipped),
    release: isObject5(payload.release) ? parseRelease(payload.release) : null
  };
}
function parseChecksResult(payload) {
  if (!isObject5(payload)) malformed2("Ответ releaseChecks - не объект");
  const checks = optionalArray(payload.checks, "releaseChecks.checks") ?? [];
  return {
    ok: payload.ok === true,
    release: isObject5(payload.release) ? parseRelease(payload.release) : null,
    checks: checks.map(parseCheckRun),
    passed: Number.isInteger(payload.passed) ? payload.passed : null,
    failed: Number.isInteger(payload.failed) ? payload.failed : null,
    failedRequired: Array.isArray(payload.failedRequired) ? payload.failedRequired.filter((item) => typeof item === "string") : null
  };
}
function parsePushResult(payload) {
  if (!isObject5(payload)) malformed2("Ответ releasePush - не объект");
  const release = isObject5(payload.release) ? parseRelease(payload.release) : null;
  if (payload.ok === false) {
    return {
      ok: false,
      code: textOf(payload.code) ?? "ERROR",
      message: textOf(payload.message) ?? "Пуш отклонён",
      ci: isObject5(payload.ci) ? payload.ci : null,
      release
    };
  }
  return {
    ok: true,
    pushed: payload.pushed === true,
    prUrl: optionalText(payload.prUrl, "releasePush.prUrl"),
    merged: payload.merged === true,
    message: optionalText(payload.message, "releasePush.message"),
    release
  };
}
function parseReleaseResult(payload) {
  const source = isObject5(payload) && isObject5(payload.release) ? payload.release : payload;
  return parseRelease(source);
}
function activeRelease3(releases = []) {
  const rows = releases.filter(isActiveRelease);
  return rows.length ? rows[rows.length - 1] : null;
}
function selectedRelease(releases = [], selectedId = null) {
  if (!releases.length) return null;
  return releases.find((release) => release.id === selectedId) ?? activeRelease3(releases) ?? releases[0];
}
function releaseKpi(releases = [], detail = null) {
  const active = activeRelease3(releases);
  const cards = Array.isArray(detail?.cards) ? detail.cards.length : null;
  return {
    total: releases.length,
    active: active ? 1 : 0,
    activeId: active?.id ?? null,
    cards,
    cardsFoot: cards === null ? detail ? "не подключено: роут не отдаёт карточки" : "релиз не выбран" : detail.release.name + " · " + detail.release.id
  };
}
function checksSummary(checks) {
  const list = Array.isArray(checks) ? checks : [];
  return {
    total: list.length,
    passed: list.filter((check) => check.ok).length,
    failed: list.filter((check) => !check.ok).length
  };
}
function releaseWarnings(release, evidence = {}) {
  if (!release) return [];
  const warnings = [];
  const { checks = [], scopeLocked = null, scopeReason = null, activeOther = null, failedRequired = [] } = evidence;
  if (release.blocked) {
    warnings.push({ tone: "danger", text: "Мержи заблокированы" + (release.blockReason ? ": " + release.blockReason : "") });
  }
  if (isTerminal(release)) {
    warnings.push({ tone: "info", text: "Релиз " + statusLabel(release.status) + ": пуш и отмена недоступны" });
  }
  if (!isTerminal(release) && scopeLocked === false) {
    warnings.push({ tone: "warning", text: "Скоуп не закреплён" + (scopeReason ? ": " + scopeReason : "") });
  }
  if (failedRequired.length) {
    warnings.push({ tone: "danger", text: "Не пройдены обязательные проверки: " + failedRequired.join(", ") });
  } else {
    const failed = checks.filter((check) => !check.ok).map((check) => check.name);
    if (failed.length) warnings.push({ tone: "warning", text: "Упали проверки: " + failed.join(", ") });
  }
  if (activeOther) {
    warnings.push({ tone: "warning", text: "Активен другой релиз " + activeOther.id + ": пуш этого будет заблокирован" });
  }
  if (release.prUrl) warnings.push({ tone: "info", text: "ПР релиза уже создан: " + release.prUrl });
  return warnings;
}
function scopeCandidates(board) {
  const cards = Array.isArray(board?.cards) ? board.cards : [];
  const columns = new Map((Array.isArray(board?.columns) ? board.columns : []).map((column) => [column.id, column.title]));
  const releaseOfCard = (card) => typeof card.release === "string" ? card.release : card.releaseId ?? null;
  return cards.filter((card) => card && SCOPE_COLUMNS.includes(card.columnId) && !releaseOfCard(card)).map((card) => ({
    id: String(card.id),
    title: typeof card.title === "string" ? card.title : "",
    column: card.columnId,
    columnLabel: columns.get(card.columnId) ?? columnLabel(card.columnId)
  }));
}
function scopeNotice(result) {
  return {
    tone: "success",
    title: "Скоуп пополнен",
    text: "добавлено " + result.added.length + ", пропущено " + result.skipped.length + (result.skipped.length ? ": " + result.skipped.join(", ") : "")
  };
}
function checksNotice(result) {
  const failed = result.failedRequired ?? [];
  if (failed.length) {
    return { tone: "danger", title: "Проверки не зелёные", text: "не пройдены обязательные: " + failed.join(", ") };
  }
  if (result.failed) return { tone: "warning", title: "Проверки с замечаниями", text: "упало: " + result.failed };
  return { tone: "success", title: "Проверки пройдены", text: result.passed === null ? "все проверки ok" : "успешных: " + result.passed };
}
function pushNotice(result) {
  if (!result.ok) {
    const ci = result.ci?.status ? " · CI: " + result.ci.status : "";
    const tone = result.code === "CI_RED" || result.code === "PR_CI_RED" ? "danger" : "warning";
    return { tone, title: "Пуш не выполнен: " + result.code, text: result.message + ci };
  }
  const parts = [
    result.prUrl ? "ПР: " + result.prUrl : null,
    result.merged ? "ПР смержен" : result.prUrl ? "ПР создан, мерж - владелец или release.autoMergePr" : null
  ];
  return { tone: "success", title: "Релиз залит", text: [result.message, ...parts].filter(Boolean).join(" · ") };
}
function blockNotice(release) {
  return { tone: "warning", title: "Мержи заблокированы", text: release.blockReason ?? "причина не указана" };
}
function cancelNotice(release) {
  return { tone: "info", title: "Релиз отменён", text: release.name + " · " + release.id };
}
async function callTool3(transport, tool, args) {
  if (typeof transport?.call !== "function") throw notConnected(tool);
  return transport.call(tool, args);
}
async function loadReleaseList(transport) {
  return parseReleaseList(await callTool3(transport, RELEASE_TOOLS.list, {}));
}
async function loadReleaseDetail(transport, releaseId) {
  return parseReleaseDetail(await callTool3(transport, RELEASE_TOOLS.show, { release: releaseId }));
}
function describeError10(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code === "NOT_CONNECTED") {
    return {
      title: "Релизы не подключены",
      message,
      hint: "У release-инструмента нет роута панели: экран заполнится, когда оркестратор подключит release-роуты.",
      notConnected: true
    };
  }
  if (cause?.code === "MALFORMED") {
    return { title: "Ответ релизов не по контракту", message, hint: "Обновите панель и плагин оркестратора." };
  }
  return { message };
}
function useReleaseList(transport) {
  const [state, setState] = (0, import_react24.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react24.useState)(0);
  const reload = (0, import_react24.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react24.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    loadReleaseList(transport).then((releases) => {
      if (!alive) return;
      setState(releases.length ? { status: "ready", data: releases } : { status: "empty", data: releases });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError10(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function useReleaseDetail(transport, releaseId) {
  const [state, setState] = (0, import_react24.useState)({ status: "idle", detail: null, error: null });
  const request = (0, import_react24.useRef)(0);
  const reload = (0, import_react24.useCallback)(async () => {
    if (!releaseId) {
      setState({ status: "idle", detail: null, error: null });
      return;
    }
    const token = ++request.current;
    setState((prev) => ({ status: prev.detail ? "ready" : "loading", detail: prev.detail, error: null }));
    try {
      const detail = await loadReleaseDetail(transport, releaseId);
      if (token === request.current) setState({ status: "ready", detail, error: null });
    } catch (cause) {
      if (token !== request.current) return;
      setState((prev) => ({
        status: isNotConnected(cause) ? "not-connected" : "error",
        detail: prev.detail,
        error: isNotConnected(cause) ? { message: cause.message } : describeError10(cause)
      }));
    }
  }, [transport, releaseId]);
  (0, import_react24.useEffect)(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);
  return { ...state, reload };
}
function useReleaseAction(transport) {
  const [state, setState] = (0, import_react24.useState)({ pending: false, notice: null });
  const run = (0, import_react24.useCallback)(async (tool, args, interpret) => {
    setState({ pending: true, notice: null });
    try {
      const payload = await callTool3(transport, tool, args);
      const notice = interpret(payload);
      setState({ pending: false, notice });
      return { ok: true, payload };
    } catch (cause) {
      const notice = isNotConnected(cause) ? { tone: "lock", title: "Не подключено", text: cause.message } : { tone: "danger", title: "Действие не выполнено", text: cause?.message ?? String(cause) };
      setState({ pending: false, notice });
      return { ok: false, error: cause };
    }
  }, [transport]);
  const reset = (0, import_react24.useCallback)(() => setState({ pending: false, notice: null }), []);
  return { ...state, run, reset };
}
function ReleaseStatusChip({ status }) {
  return /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-status is-" + status }, statusLabel(status));
}
function ReleaseKpi({ kpi }) {
  const items = [
    { label: "всего релизов", value: kpi.total, foot: "в списке" },
    { label: "активный релиз", value: kpi.active, foot: kpi.activeId ?? "нет активного" },
    { label: "карточек в текущем", value: kpi.cards ?? "—", foot: kpi.cardsFoot }
  ];
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "kpi-grid release-kpi", role: "group", "aria-label": "Сводка релизов" }, items.map((item) => /* @__PURE__ */ import_react24.default.createElement("article", { className: "kpi", key: item.label }, /* @__PURE__ */ import_react24.default.createElement("span", { className: "kpi-label" }, item.label), /* @__PURE__ */ import_react24.default.createElement("span", { className: "kpi-value" }, item.value), /* @__PURE__ */ import_react24.default.createElement("span", { className: "kpi-foot" }, item.foot))));
}
function ReleaseTable({ releases, selectedId, activeId, onSelect }) {
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "table-scroll release-scroll" }, /* @__PURE__ */ import_react24.default.createElement("table", { className: "release-table", "aria-label": "Релизы" }, /* @__PURE__ */ import_react24.default.createElement("thead", null, /* @__PURE__ */ import_react24.default.createElement("tr", null, /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "релиз"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "статус"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "ветка"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "создан"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "запушен"))), /* @__PURE__ */ import_react24.default.createElement("tbody", null, releases.map((release) => /* @__PURE__ */ import_react24.default.createElement(
    "tr",
    {
      key: release.id,
      className: release.id === selectedId ? "is-selected" : void 0,
      onClick: () => onSelect(release.id)
    },
    /* @__PURE__ */ import_react24.default.createElement("td", null, /* @__PURE__ */ import_react24.default.createElement(
      "button",
      {
        className: "release-row",
        type: "button",
        "aria-pressed": release.id === selectedId,
        onClick: (event) => {
          event.stopPropagation();
          onSelect(release.id);
        }
      },
      /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-version mono" }, release.name),
      /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-id" }, release.id),
      release.id === activeId ? /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-active" }, "активный") : null
    )),
    /* @__PURE__ */ import_react24.default.createElement("td", null, /* @__PURE__ */ import_react24.default.createElement(ReleaseStatusChip, { status: release.status })),
    /* @__PURE__ */ import_react24.default.createElement("td", { className: "mono release-branch-cell" }, release.releaseBranch ?? "—"),
    /* @__PURE__ */ import_react24.default.createElement("td", null, /* @__PURE__ */ import_react24.default.createElement("time", { dateTime: release.createdAt ?? void 0 }, formatReleaseDate(release.createdAt))),
    /* @__PURE__ */ import_react24.default.createElement("td", null, /* @__PURE__ */ import_react24.default.createElement("time", { dateTime: release.pushedAt ?? void 0 }, formatReleaseDate(release.pushedAt)))
  )))));
}
function ReleaseBranches({ release }) {
  const rows = [
    { key: "source", label: "база", value: release.sourceBranch },
    { key: "release", label: "релизная", value: release.releaseBranch },
    { key: "target", label: "цель", value: release.targetBranch }
  ];
  return /* @__PURE__ */ import_react24.default.createElement("dl", { className: "release-branches", "aria-label": "Ветки релиза" }, rows.map((row) => /* @__PURE__ */ import_react24.default.createElement("div", { key: row.key }, /* @__PURE__ */ import_react24.default.createElement("dt", null, row.label), /* @__PURE__ */ import_react24.default.createElement("dd", { className: "mono" }, row.value ?? "—"))));
}
function ReleaseWarnings({ warnings }) {
  if (!warnings.length) return null;
  return /* @__PURE__ */ import_react24.default.createElement("ul", { className: "release-warnings", "aria-label": "Предупреждения релиза" }, warnings.map((warning, index) => /* @__PURE__ */ import_react24.default.createElement("li", { className: "release-warning is-" + warning.tone, key: warning.tone + "-" + index }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i " + (warning.tone === "danger" ? "i-alert" : warning.tone === "warning" ? "i-lock" : "i-flag"), "aria-hidden": "true" }), /* @__PURE__ */ import_react24.default.createElement("span", null, warning.text))));
}
function ScopeCards({ cards, loading }) {
  if (loading) return /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-loading", role: "status" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загружаю карточки релиза…");
  if (cards === null) return /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "не подключено: роут не отдаёт карточки релиза");
  if (!cards.length) return /* @__PURE__ */ import_react24.default.createElement("p", { className: "feed-hint" }, "В релизе нет карточек.");
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "table-scroll release-cards-scroll" }, /* @__PURE__ */ import_react24.default.createElement("table", { className: "release-cards-table", "aria-label": "Карточки релиза" }, /* @__PURE__ */ import_react24.default.createElement("thead", null, /* @__PURE__ */ import_react24.default.createElement("tr", null, /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "карточка"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "название"), /* @__PURE__ */ import_react24.default.createElement("th", { scope: "col" }, "колонка"))), /* @__PURE__ */ import_react24.default.createElement("tbody", null, cards.map((card) => /* @__PURE__ */ import_react24.default.createElement("tr", { key: card.id }, /* @__PURE__ */ import_react24.default.createElement("td", { className: "mono release-card-id" }, card.id), /* @__PURE__ */ import_react24.default.createElement("td", { className: "release-card-title" }, card.title || "Без названия"), /* @__PURE__ */ import_react24.default.createElement("td", null, /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-column" }, columnLabel(card.column))))))));
}
function ScopePicker({ transport, pending, onAdd }) {
  const [state, setState] = (0, import_react24.useState)({ status: "loading" });
  const [picked, setPicked] = (0, import_react24.useState)([]);
  (0, import_react24.useEffect)(() => {
    let alive = true;
    setState({ status: "loading" });
    transport.board().then((board) => {
      if (alive) setState({ status: "ready", candidates: scopeCandidates(board) });
    }).catch((cause) => {
      if (!alive) return;
      setState(isNotConnected(cause) ? { status: "not-connected", message: cause.message } : { status: "error", message: cause?.message ?? String(cause) });
    });
    return () => {
      alive = false;
    };
  }, [transport]);
  const toggle = (id) => setPicked((list) => list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  if (state.status === "loading") return /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-loading", role: "status" }, "Загружаю карточки доски…");
  if (state.status === "not-connected") return /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "не подключено: ", state.message);
  if (state.status === "error") return /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint is-danger", role: "alert" }, state.message);
  if (!state.candidates.length) {
    return /* @__PURE__ */ import_react24.default.createElement("p", { className: "feed-hint" }, "Нет карточек для добавления: в Triage и Todo нет карточек без релиза.");
  }
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-picker" }, /* @__PURE__ */ import_react24.default.createElement("ul", { className: "release-candidates", "aria-label": "Кандидаты в релиз" }, state.candidates.map((card) => /* @__PURE__ */ import_react24.default.createElement("li", { key: card.id }, /* @__PURE__ */ import_react24.default.createElement("label", { className: "release-candidate" }, /* @__PURE__ */ import_react24.default.createElement("input", { type: "checkbox", checked: picked.includes(card.id), onChange: () => toggle(card.id) }), /* @__PURE__ */ import_react24.default.createElement("span", { className: "mono release-card-id" }, card.id), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-candidate-title" }, card.title || "Без названия"), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-column" }, card.columnLabel))))), /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-picker-foot" }, /* @__PURE__ */ import_react24.default.createElement("span", { className: "field-hint" }, "выбрано: ", picked.length), /* @__PURE__ */ import_react24.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      disabled: pending || !picked.length,
      onClick: () => onAdd(picked)
    },
    /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }),
    "Добавить в релиз"
  )));
}
function ReleaseScope({ release, detailState, transport, pending, onAdd }) {
  const [open, setOpen] = (0, import_react24.useState)(false);
  const detail = detailState.detail;
  const locked = detail?.scopeLocked ?? null;
  const loading = detailState.status === "loading";
  const terminal = isTerminal(release);
  const add = async (cards) => {
    const ok = await onAdd(cards);
    if (ok) setOpen(false);
  };
  return /* @__PURE__ */ import_react24.default.createElement("section", { className: "release-section", "aria-label": "Скоуп релиза" }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-section-head" }, /* @__PURE__ */ import_react24.default.createElement("h3", null, "Скоуп карточек"), locked === null ? /* @__PURE__ */ import_react24.default.createElement("span", { className: "metric-sub" }, loading ? "…" : "не подключено") : /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-flag" + (locked ? " is-locked" : "") }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i " + (locked ? "i-lock" : "i-alert"), "aria-hidden": "true" }), locked ? "закреплён" : "не закреплён"), /* @__PURE__ */ import_react24.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      disabled: terminal || pending,
      onClick: () => setOpen((value) => !value),
      "aria-expanded": open
    },
    /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }),
    "Добавить карточки"
  )), locked === false && detail?.scopeReason ? /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint" }, detail.scopeReason) : null, /* @__PURE__ */ import_react24.default.createElement(ScopeCards, { cards: detail?.cards ?? null, loading }), open ? /* @__PURE__ */ import_react24.default.createElement(ScopePicker, { transport, pending, onAdd: add }) : null);
}
function ReleaseChecks({ detailState, pending, onRun }) {
  const checks = detailState.detail?.checks ?? null;
  const loading = detailState.status === "loading";
  const summary = checksSummary(checks);
  return /* @__PURE__ */ import_react24.default.createElement("section", { className: "release-section", "aria-label": "Проверки релиза" }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-section-head" }, /* @__PURE__ */ import_react24.default.createElement("h3", null, "Проверки"), /* @__PURE__ */ import_react24.default.createElement("span", { className: "metric-sub" }, checks === null ? loading ? "…" : "не подключено" : summary.total ? summary.passed + " ok · " + summary.failed + " упало" : "не запускались"), /* @__PURE__ */ import_react24.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onRun, disabled: pending }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), "Прогнать")), checks === null ? loading ? /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-loading", role: "status" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загружаю проверки…") : /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "не подключено: роут не отдаёт проверки") : checks.length ? /* @__PURE__ */ import_react24.default.createElement("ul", { className: "release-checks" }, checks.map((check) => /* @__PURE__ */ import_react24.default.createElement("li", { className: "release-check " + (check.ok ? "is-ok" : "is-fail"), key: check.id ?? check.name }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i " + (check.ok ? "i-check" : "i-x"), "aria-hidden": "true" }), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-check-name" }, check.name), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-check-num" }, Object.entries(check.numbers).map(([key, value]) => key + ": " + value).join(" · ")), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-check-meta" }, check.durationSec === null ? null : check.durationSec + " с", check.ts ? " · " + formatReleaseDate(check.ts) : null)))) : /* @__PURE__ */ import_react24.default.createElement("p", { className: "feed-hint" }, "Проверки не запускались."));
}
function ReleaseBlock({ release, reason, onReason, onBlock, pending }) {
  return /* @__PURE__ */ import_react24.default.createElement("section", { className: "release-section", "aria-label": "Блокировка мержей" }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-section-head" }, /* @__PURE__ */ import_react24.default.createElement("h3", null, "Блокировка мержей"), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-flag" + (release.blocked ? " is-blocked" : "") }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i " + (release.blocked ? "i-lock" : "i-check"), "aria-hidden": "true" }), release.blocked ? "заблокированы" : "открыты")), release.blocked ? /* @__PURE__ */ import_react24.default.createElement("div", { className: "notice notice--warning" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), /* @__PURE__ */ import_react24.default.createElement("span", null, "Мержи заблокированы", release.blockReason ? ": " + release.blockReason : "", ". Разблокировка - только владелец: у панели нет роута release_unblock.")) : /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-block-form" }, /* @__PURE__ */ import_react24.default.createElement(
    "input",
    {
      className: "input",
      type: "text",
      value: reason,
      placeholder: "Причина блокировки (необязательно)",
      "aria-label": "Причина блокировки",
      onChange: (event) => onReason(event.target.value)
    }
  ), /* @__PURE__ */ import_react24.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onBlock, disabled: pending }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "Заблокировать мержи")));
}
function ReleaseActions({ release, pending, onPush, onCancel }) {
  const disabled = isTerminal(release);
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-actions" }, /* @__PURE__ */ import_react24.default.createElement(
    "button",
    {
      className: "btn btn-primary",
      type: "button",
      onClick: onPush,
      disabled: pending || disabled,
      title: disabled ? "Релиз уже " + statusLabel(release.status) : void 0
    },
    /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-arrow-up", "aria-hidden": "true" }),
    "Залить релиз"
  ), /* @__PURE__ */ import_react24.default.createElement(
    "button",
    {
      className: "btn btn-ghost-danger",
      type: "button",
      onClick: onCancel,
      disabled: pending || disabled,
      title: disabled ? "Релиз уже " + statusLabel(release.status) : void 0
    },
    /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-x", "aria-hidden": "true" }),
    "Отменить релиз"
  ));
}
function ActionNotice2({ notice }) {
  if (!notice) return null;
  const tone = notice.tone === "success" ? "notice--success" : notice.tone === "warning" ? "notice--warning" : notice.tone === "danger" ? "notice--danger" : notice.tone === "info" ? "notice--info" : "";
  return /* @__PURE__ */ import_react24.default.createElement("div", { className: "notice " + tone, role: "status" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i " + (notice.tone === "success" ? "i-check" : notice.tone === "lock" ? "i-lock" : "i-alert"), "aria-hidden": "true" }), /* @__PURE__ */ import_react24.default.createElement("span", null, /* @__PURE__ */ import_react24.default.createElement("strong", null, notice.title, "."), " ", notice.text));
}
function DetailStatus({ detailState, onRetry }) {
  if (detailState.status === "loading") {
    return /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-loading", role: "status" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Загружаю карточку релиза…");
  }
  if (detailState.status === "not-connected") {
    return /* @__PURE__ */ import_react24.default.createElement("p", { className: "field-hint hint-lock" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "не подключено: ", detailState.error?.message);
  }
  if (detailState.status === "error") {
    return /* @__PURE__ */ import_react24.default.createElement("div", { className: "notice notice--danger", role: "alert" }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react24.default.createElement("span", null, detailState.error?.message), /* @__PURE__ */ import_react24.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onRetry }, "Повторить"));
  }
  return null;
}
function ReleasePanel({ release, detailState, transport, handlers }) {
  const detail = detailState.detail;
  const shown = detail?.release ?? release;
  const active = detail?.active === true || isActiveRelease(shown);
  return /* @__PURE__ */ import_react24.default.createElement("aside", { className: "release-panel", "aria-label": "Карточка релиза" }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-panel-head" }, /* @__PURE__ */ import_react24.default.createElement("h2", null, "Релиз ", shown.name), /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-panel-chips" }, active ? /* @__PURE__ */ import_react24.default.createElement("span", { className: "release-active" }, "активный") : null, /* @__PURE__ */ import_react24.default.createElement(ReleaseStatusChip, { status: shown.status }))), /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-panel-sub" }, /* @__PURE__ */ import_react24.default.createElement("span", { className: "mono" }, shown.id), " · создан " + formatReleaseDate(shown.createdAt), " · запушен " + formatReleaseDate(shown.pushedAt), shown.prUrl ? /* @__PURE__ */ import_react24.default.createElement(import_react24.default.Fragment, null, " · ", /* @__PURE__ */ import_react24.default.createElement("a", { href: shown.prUrl, target: "_blank", rel: "noreferrer" }, "ПР")) : null), /* @__PURE__ */ import_react24.default.createElement(DetailStatus, { detailState, onRetry: handlers.retry }), /* @__PURE__ */ import_react24.default.createElement(ReleaseBranches, { release: shown }), /* @__PURE__ */ import_react24.default.createElement(ReleaseWarnings, { warnings: handlers.warnings }), /* @__PURE__ */ import_react24.default.createElement(
    ReleaseScope,
    {
      release: shown,
      detailState,
      transport,
      pending: handlers.pending,
      onAdd: handlers.addScope
    }
  ), /* @__PURE__ */ import_react24.default.createElement(ReleaseChecks, { detailState, pending: handlers.pending, onRun: handlers.runChecks }), /* @__PURE__ */ import_react24.default.createElement(
    ReleaseBlock,
    {
      release: shown,
      reason: handlers.blockReason,
      onReason: handlers.setBlockReason,
      onBlock: handlers.block,
      pending: handlers.pending
    }
  ), /* @__PURE__ */ import_react24.default.createElement(ReleaseActions, { release: shown, pending: handlers.pending, onPush: handlers.push, onCancel: handlers.cancel }), /* @__PURE__ */ import_react24.default.createElement(ActionNotice2, { notice: handlers.notice }));
}
function ReleaseConfirm({ request, warnings, action, onConfirm, onClose }) {
  const cancel = request.kind === "cancel";
  const titleId = "release-confirm-title";
  (0, import_react24.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !action.pending) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [action.pending, onClose]);
  return /* @__PURE__ */ import_react24.default.createElement(import_react24.default.Fragment, null, /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal-backdrop", "aria-hidden": "true", onClick: action.pending ? void 0 : onClose }), /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal release-confirm", role: "dialog", "aria-modal": "true", "aria-labelledby": titleId }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react24.default.createElement("h2", { className: "modal-title", id: titleId }, cancel ? "Отменить релиз " : "Залить релиз ", request.release.name, "?")), /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal-body release-confirm-body" }, /* @__PURE__ */ import_react24.default.createElement("p", { className: "release-confirm-text" }, cancel ? "Релиз перейдёт в статус cancelled: карточки останутся на доске, ветку и worktree удаляет только владелец." : "Релизная ветка будет отправлена в origin, затем создастся ПР в целевую ветку. Мерж - по release.autoMergePr или владельцем."), !cancel ? /* @__PURE__ */ import_react24.default.createElement(ReleaseWarnings, { warnings }) : null, /* @__PURE__ */ import_react24.default.createElement(ActionNotice2, { notice: action.notice })), /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react24.default.createElement("span", { className: "field-hint" }, cancel ? "Действие меняет статус релиза." : "Пуш и ПР меняют внешнее состояние."), /* @__PURE__ */ import_react24.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react24.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: onClose, disabled: action.pending, autoFocus: cancel }, "Закрыть"), /* @__PURE__ */ import_react24.default.createElement(
    "button",
    {
      className: "btn " + (cancel ? "btn-ghost-danger" : "btn-primary"),
      type: "button",
      onClick: onConfirm,
      disabled: action.pending,
      autoFocus: !cancel
    },
    action.pending ? "Выполняю…" : cancel ? "Отменить релиз" : "Залить"
  )))));
}
async function submitScope(run, current, cards) {
  if (!current || !cards.length) return false;
  const result = await run(
    RELEASE_TOOLS.scope,
    { release: current.id, cards },
    (payload) => scopeNotice(parseScopeResult(payload))
  );
  return !result.error;
}
function submitChecks(run, current) {
  if (!current) return;
  void run(
    RELEASE_TOOLS.checks,
    { release: current.id },
    (payload) => checksNotice(parseChecksResult(payload))
  );
}
async function submitBlock(run, current, reason, onDone) {
  if (!current) return;
  const result = await run(
    RELEASE_TOOLS.block,
    { release: current.id, reason: reason.trim() || null },
    (payload) => blockNotice(parseReleaseResult(payload))
  );
  if (!result.error) onDone();
}
async function submitConfirm(run, current, confirm) {
  if (!current || !confirm) return false;
  const result = confirm.kind === "push" ? await run(RELEASE_TOOLS.push, { release: current.id, confirm: true }, (payload) => pushNotice(parsePushResult(payload))) : await run(RELEASE_TOOLS.cancel, { release: current.id, confirm: true }, (payload) => cancelNotice(parseReleaseResult(payload)));
  return !result.error;
}
function useReleaseCommands({ transport, current, refresh }) {
  const action = useReleaseAction(transport);
  const [confirm, setConfirm] = (0, import_react24.useState)(null);
  const [blockReason, setBlockReason] = (0, import_react24.useState)("");
  const run = (0, import_react24.useCallback)(async (tool, args, interpret) => {
    const result = await action.run(tool, args, interpret);
    if (!result.error) refresh();
    return result;
  }, [action.run, refresh]);
  const open = (kind) => {
    if (!current) return;
    action.reset();
    setConfirm({ kind, release: current });
  };
  return {
    action,
    confirm,
    blockReason,
    setBlockReason,
    addScope: (cards) => submitScope(run, current, cards),
    runChecks: () => submitChecks(run, current),
    block: () => submitBlock(run, current, blockReason, () => setBlockReason("")),
    confirmAction: async () => {
      const ok = await submitConfirm(run, current, confirm);
      if (ok) setConfirm(null);
      return ok;
    },
    openPush: () => open("push"),
    openCancel: () => open("cancel"),
    closeConfirm: () => setConfirm(null)
  };
}
function ReleasesScreen({ transport }) {
  const api = (0, import_react24.useMemo)(() => transport ?? createTransport(), [transport]);
  const [listState, reloadList] = useReleaseList(api);
  const releases = listState.data ?? listState.lastData ?? [];
  const [selectedId, setSelectedId] = (0, import_react24.useState)(null);
  const current = selectedRelease(releases, selectedId);
  const detailState = useReleaseDetail(api, current?.id ?? null);
  const active = activeRelease3(releases);
  const detail = detailState.detail?.release.id === current?.id ? detailState.detail : null;
  const shown = detail?.release ?? current;
  const warnings = releaseWarnings(shown, {
    checks: detail?.checks ?? [],
    scopeLocked: detail?.scopeLocked ?? null,
    scopeReason: detail?.scopeReason ?? null,
    activeOther: active && active.id !== shown?.id ? active : null,
    failedRequired: detail?.failedRequired ?? []
  });
  const refresh = (0, import_react24.useCallback)(() => {
    reloadList();
    void detailState.reload();
  }, [reloadList, detailState.reload]);
  const commands = useReleaseCommands({ transport: api, current: shown, refresh });
  const countLabel = releases.length ? releases.length + " " + plural2(releases.length, ["релиз", "релиза", "релизов"]) : listState.status === "empty" ? "0 релизов" : listState.error?.notConnected ? "не подключено" : "…";
  const kpi = releaseKpi(releases, detail);
  const handlers = {
    warnings,
    pending: commands.action.pending,
    notice: commands.action.notice,
    blockReason: commands.blockReason,
    setBlockReason: commands.setBlockReason,
    retry: detailState.reload,
    addScope: commands.addScope,
    runChecks: commands.runChecks,
    block: commands.block,
    push: commands.openPush,
    cancel: commands.openCancel
  };
  return /* @__PURE__ */ import_react24.default.createElement("section", { className: "surface-panel orch-releases", "aria-label": "Релизы" }, /* @__PURE__ */ import_react24.default.createElement("style", null, releases_css_default), /* @__PURE__ */ import_react24.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react24.default.createElement("div", { className: "dash" }, /* @__PURE__ */ import_react24.default.createElement("div", { className: "dash-head" }, /* @__PURE__ */ import_react24.default.createElement("div", null, /* @__PURE__ */ import_react24.default.createElement("h1", null, "Релизы"), /* @__PURE__ */ import_react24.default.createElement("p", { className: "dash-sub" }, "список релизов и карточка релиза · ", countLabel)), /* @__PURE__ */ import_react24.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: reloadList }, /* @__PURE__ */ import_react24.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Обновить")), /* @__PURE__ */ import_react24.default.createElement("div", { className: "orch-states releases-state" }, /* @__PURE__ */ import_react24.default.createElement(
    StateView,
    {
      state: listState,
      onRetry: reloadList,
      skeleton: "table",
      empty: { title: "Релизов нет", text: "Релиз появится, когда оркестратор его создаст." }
    },
    (list) => /* @__PURE__ */ import_react24.default.createElement(import_react24.default.Fragment, null, /* @__PURE__ */ import_react24.default.createElement(ReleaseKpi, { kpi }), /* @__PURE__ */ import_react24.default.createElement("div", { className: "release-layout" }, /* @__PURE__ */ import_react24.default.createElement(
      ReleaseTable,
      {
        releases: list,
        selectedId: shown?.id ?? null,
        activeId: active?.id ?? null,
        onSelect: setSelectedId
      }
    ), shown ? /* @__PURE__ */ import_react24.default.createElement(ReleasePanel, { release: shown, detailState: { ...detailState, detail }, transport: api, handlers }) : null))
  ))), commands.confirm && shown ? /* @__PURE__ */ import_react24.default.createElement(
    ReleaseConfirm,
    {
      request: commands.confirm,
      warnings,
      action: commands.action,
      onConfirm: commands.confirmAction,
      onClose: commands.closeConfirm
    }
  ) : null);
}
var Component10 = ReleasesScreen;

// client-src/screens/agents.jsx
var import_react25 = __toESM(require("react"), 1);
var import_react26 = require("react");

// client-src/styles/agents-css.js
var agents_css_default = `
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
}
`;

// client-src/screens/agents.jsx
var AGENT_REFRESH_MS = 5e3;
var AGENT_STATUSES = Object.freeze(["running", "idle", "stale", "dead", "retired"]);
var AGENT_STATUS_LABELS = Object.freeze({
  running: "идёт",
  idle: "ждёт",
  stale: "висит",
  dead: "упал",
  retired: "выведен"
});
var AGENT_TOOLS = Object.freeze({
  list: "agentStatus",
  ping: "agentPing",
  stop: "agentStop",
  handover: "agentHandover",
  retire: "agentRetire"
});
var AgentDataError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "AgentDataError";
    this.code = "MALFORMED";
  }
};
var malformed3 = (message) => {
  throw new AgentDataError(message);
};
var isObject6 = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var textOf2 = (value) => typeof value === "string" && value.trim() ? value.trim() : null;
var isAgentStatus = (value) => typeof value === "string" && AGENT_STATUSES.includes(value);
function parseAgent(value) {
  if (!isObject6(value)) malformed3("Агент - не объект");
  const id = textOf2(value.id) ?? textOf2(value.name);
  if (!id) malformed3("У агента нет id");
  if (!isAgentStatus(value.status)) malformed3("У агента " + id + " неизвестный статус");
  const arm = value.arm;
  const stalled = value.stalled === true ? {
    stalled: true,
    stallMinutes: typeof value.stallMinutes === "number" && Number.isFinite(value.stallMinutes) ? value.stallMinutes : null
  } : {};
  const owner = textOf2(value.owner);
  const ownerLabel = textOf2(value.ownerLabel) ?? owner;
  const sessionId = textOf2(value.sessionId);
  const ownership = {
    ...owner ? { owner } : {},
    ...ownerLabel ? { ownerLabel } : {},
    ...sessionId ? { sessionId } : {},
    ...value.remote === true ? { remote: true } : {},
    ...value.live === false ? { live: false } : {},
    ...value.heartbeatStale === true ? { heartbeatStale: true } : {}
  };
  return {
    id,
    status: value.status,
    cardId: textOf2(value.cardId),
    model: textOf2(value.model),
    lastContactAt: textOf2(value.lastContactAt) ?? textOf2(value.lastSeenAt) ?? textOf2(value.lastActionAt),
    arm: arm === 0 || arm === 1 ? arm : null,
    ...ownership,
    ...stalled
  };
}
function parseAgentsPage(payload) {
  if (!isObject6(payload)) malformed3("Ответ agentStatus - не объект");
  if (!Array.isArray(payload.agents)) malformed3("Ответ agentStatus без списка агентов");
  const cursor = typeof payload.cursor === "number" && Number.isFinite(payload.cursor) ? payload.cursor : null;
  return { agents: payload.agents.map(parseAgent), cursor };
}
function dedupeById3(items) {
  const byId = /* @__PURE__ */ new Map();
  for (const item of items) byId.set(item.id, item);
  return [...byId.values()];
}
function formatContact(iso, now = Date.now()) {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const ageMin = Math.floor((now - ms) / 6e4);
  if (ageMin < 1) return "только что";
  if (ageMin < 60) return ageMin + " мин назад";
  const hours = Math.floor(ageMin / 60);
  if (hours < 24) return hours + " ч назад";
  return Math.floor(hours / 24) + " дн назад";
}
function statusCounts(agents) {
  const counts = { running: 0, idle: 0, stale: 0, dead: 0, retired: 0 };
  for (const agent of agents) counts[agent.status] += 1;
  return counts;
}
async function loadAgents(transport, cursor = null) {
  const payload = await transport.call(AGENT_TOOLS.list, cursor === null ? {} : { cursor });
  return parseAgentsPage(payload);
}
function describeError11(cause) {
  const message = cause?.message ?? String(cause);
  if (isNotConnected(cause)) {
    return {
      title: "Агенты не подключены",
      message,
      hint: "У агентских инструментов нет роутов панели: экран заполнится, когда оркестратор подключит agentStatus/agentPing.",
      notConnected: true
    };
  }
  if (cause?.code === "MALFORMED") {
    return { title: "Ответ агентов не по контракту", message, hint: "Обновите панель и плагин оркестратора." };
  }
  return { message };
}
function dataOf2(state) {
  return state.status === "ready" ? state.data : state.lastData;
}
function toToolError(error) {
  if (error instanceof ToolError) return error;
  return new ToolError(error?.code ?? "ERROR", error?.message ?? String(error));
}
function replaceAgent(state, next) {
  if (state.status !== "ready") return state;
  return { ...state, data: state.data.map((agent) => agent.id === next.id ? next : agent) };
}
function useAgentsFeed(transport, refreshMs) {
  const [state, setState] = (0, import_react26.useState)({ status: "loading" });
  const [cursor, setCursor] = (0, import_react26.useState)(null);
  const [refreshing, setRefreshing] = (0, import_react26.useState)(false);
  const [pending, setPending] = (0, import_react26.useState)({});
  const [actionError2, setActionError] = (0, import_react26.useState)(null);
  const cursorRef = (0, import_react26.useRef)(null);
  const aliveRef = (0, import_react26.useRef)(true);
  const inFlightRef = (0, import_react26.useRef)(false);
  const pendingRef = (0, import_react26.useRef)({});
  const load = (0, import_react26.useCallback)(async (silent) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (silent) setRefreshing(true);
    else setState((prev) => ({ status: "loading", lastData: dataOf2(prev) }));
    try {
      const page = await loadAgents(transport, cursorRef.current);
      if (!aliveRef.current) return;
      cursorRef.current = page.cursor;
      setCursor(page.cursor);
      if (Object.keys(pendingRef.current).length) return;
      const agents = dedupeById3(page.agents);
      setState(agents.length ? { status: "ready", data: agents } : { status: "empty" });
    } catch (cause) {
      if (!aliveRef.current) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError11(cause),
        lastData: dataOf2(prev)
      }));
    } finally {
      inFlightRef.current = false;
      if (aliveRef.current) setRefreshing(false);
    }
  }, [transport]);
  const setPendingFor = (0, import_react26.useCallback)((id, action) => {
    const next = { ...pendingRef.current };
    if (action) next[id] = action;
    else delete next[id];
    pendingRef.current = next;
    setPending(next);
  }, []);
  const applyAgent = (0, import_react26.useCallback)((agent) => {
    setState((prev) => replaceAgent(prev, agent));
  }, []);
  const runAgentAction = (0, import_react26.useCallback)(async (agent, action, run) => {
    if (pendingRef.current[agent.id]) return null;
    setActionError(null);
    setPendingFor(agent.id, action);
    if (action === "retire") applyAgent({ ...agent, status: "retired", cardId: null });
    let failure = null;
    try {
      await run();
    } catch (error) {
      failure = toToolError(error);
    } finally {
      setPendingFor(agent.id, null);
    }
    if (failure) {
      if (action === "retire") applyAgent(agent);
      return failure;
    }
    await load(true);
    return null;
  }, [applyAgent, load, setPendingFor]);
  const ping = (0, import_react26.useCallback)(async (agent) => {
    const failure = await runAgentAction(agent, "ping", () => transport.call(AGENT_TOOLS.ping, { agent: agent.id }));
    if (failure) setActionError(failure.message);
  }, [runAgentAction, transport]);
  const retire = (0, import_react26.useCallback)(
    (agent, reason) => runAgentAction(agent, "retire", () => transport.call(AGENT_TOOLS.retire, { agent: agent.id, reason })),
    [runAgentAction, transport]
  );
  const stop = (0, import_react26.useCallback)(
    (agent) => runAgentAction(agent, "stop", () => transport.call(AGENT_TOOLS.stop, { agent: agent.id })),
    [runAgentAction, transport]
  );
  const handover = (0, import_react26.useCallback)(async (agent, { reason, nextAgent }) => {
    if (pendingRef.current[agent.id]) return null;
    setActionError(null);
    setPendingFor(agent.id, "handover");
    let failure = null;
    try {
      await transport.call(AGENT_TOOLS.handover, {
        card: agent.cardId,
        reason,
        ...nextAgent ? { agent: nextAgent } : {}
      });
    } catch (error) {
      failure = toToolError(error);
    } finally {
      setPendingFor(agent.id, null);
    }
    if (failure) return failure;
    await load(true);
    return null;
  }, [load, setPendingFor, transport]);
  (0, import_react26.useEffect)(() => {
    aliveRef.current = true;
    void load(false);
    return () => {
      aliveRef.current = false;
    };
  }, [load]);
  const pendingCount = Object.keys(pending).length;
  (0, import_react26.useEffect)(() => {
    if (refreshMs <= 0 || pendingCount > 0) return void 0;
    const timer = window.setInterval(() => {
      void load(true);
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [load, refreshMs, pendingCount]);
  const reload = (0, import_react26.useCallback)(() => {
    void load(false);
  }, [load]);
  const dismissActionError = (0, import_react26.useCallback)(() => setActionError(null), []);
  return { state, cursor, refreshing, reload, pending, actionError: actionError2, dismissActionError, ping, stop, handover, retire };
}
var CHANNEL_BADGE2 = Object.freeze({
  label: "канал выкл",
  title: "Realtime-канал не подключён",
  style: Object.freeze({
    display: "inline-flex",
    alignItems: "center",
    height: 20,
    padding: "0 6px",
    borderRadius: "var(--r-chip)",
    fontSize: "var(--fs-micro)",
    lineHeight: "var(--lh-micro)",
    fontWeight: 600,
    whiteSpace: "nowrap",
    background: "var(--surface-2)",
    color: "var(--text-muted)"
  })
});
function AgentStatusCell({ agent, pending }) {
  return /* @__PURE__ */ import_react25.default.createElement(import_react25.default.Fragment, null, /* @__PURE__ */ import_react25.default.createElement("span", { className: "agent-status is-" + agent.status }, AGENT_STATUS_LABELS[agent.status]), agent.stalled ? /* @__PURE__ */ import_react25.default.createElement("span", { className: "agent-stall", title: "Нет действий, файлов и отчёта дольше порога agents.stallMin" }, "завис ", agent.stallMinutes ?? "?", " мин") : null, pending === "ping" ? /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-pending", "aria-live": "polite" }, "пинг…") : null, pending === "stop" ? /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-pending", "aria-live": "polite" }, "стоп…") : null, pending === "handover" ? /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-pending", "aria-live": "polite" }, "перехват…") : null);
}
function AgentTable({ agents, pending, onPing, onStop, onHandover, onRetire }) {
  return /* @__PURE__ */ import_react25.default.createElement("div", { className: "table-scroll agents-scroll" }, /* @__PURE__ */ import_react25.default.createElement("table", { className: "agents-table", "aria-label": "Агенты" }, /* @__PURE__ */ import_react25.default.createElement("thead", null, /* @__PURE__ */ import_react25.default.createElement("tr", null, /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "агент"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "статус"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "сессия / лид"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "карточка"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "модель"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "последний контакт"), /* @__PURE__ */ import_react25.default.createElement("th", { scope: "col" }, "действия"))), /* @__PURE__ */ import_react25.default.createElement("tbody", null, agents.map((agent) => /* @__PURE__ */ import_react25.default.createElement("tr", { key: agent.id }, /* @__PURE__ */ import_react25.default.createElement("td", { className: "mono agents-name" }, agent.id, agent.arm === null ? null : /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-arm" }, "arm ", agent.arm)), /* @__PURE__ */ import_react25.default.createElement("td", null, /* @__PURE__ */ import_react25.default.createElement(AgentStatusCell, { agent, pending: pending[agent.id] })), /* @__PURE__ */ import_react25.default.createElement("td", { className: "mono agents-owner", title: agent.owner || agent.sessionId || "сессия не указана" }, agent.ownerLabel ?? agent.owner ?? agent.sessionId ?? "—", agent.remote ? /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-remote" }, "другая сессия") : null), /* @__PURE__ */ import_react25.default.createElement("td", { className: "mono" }, agent.cardId ?? "—"), /* @__PURE__ */ import_react25.default.createElement("td", { className: "agents-model" }, agent.model ?? "—"), /* @__PURE__ */ import_react25.default.createElement("td", null, /* @__PURE__ */ import_react25.default.createElement("time", { dateTime: agent.lastContactAt ?? void 0, title: agent.lastContactAt ?? "контакта не было" }, formatContact(agent.lastContactAt))), /* @__PURE__ */ import_react25.default.createElement("td", { className: "agents-actions" }, agent.status === "retired" ? null : /* @__PURE__ */ import_react25.default.createElement(import_react25.default.Fragment, null, /* @__PURE__ */ import_react25.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: () => onPing(agent),
      disabled: Boolean(pending[agent.id]),
      "aria-busy": pending[agent.id] === "ping"
    },
    pending[agent.id] === "ping" ? "Пинг…" : "Пинг"
  ), /* @__PURE__ */ import_react25.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: () => onStop(agent),
      disabled: Boolean(pending[agent.id])
    },
    pending[agent.id] === "stop" ? "Стоп…" : "Стоп"
  ), agent.cardId ? /* @__PURE__ */ import_react25.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: () => onHandover(agent),
      disabled: Boolean(pending[agent.id])
    },
    "Перехват"
  ) : null, /* @__PURE__ */ import_react25.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: () => onRetire(agent),
      disabled: Boolean(pending[agent.id])
    },
    "Ретайр"
  ))))))));
}
function RetireDialog({ agent, onClose, onSubmit }) {
  const [reason, setReason] = (0, import_react26.useState)("");
  const [error, setError] = (0, import_react26.useState)(null);
  const [busy, setBusy] = (0, import_react26.useState)(false);
  (0, import_react26.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  async function submit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Причина обязательна: без неё агент не выводится");
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit(trimmed);
    setBusy(false);
    if (failure) setError(failure.message);
    else onClose();
  }
  return /* @__PURE__ */ import_react25.default.createElement(import_react25.default.Fragment, null, /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-backdrop", "aria-hidden": "true", onClick: () => {
    if (!busy) onClose();
  } }), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal agents-modal", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "agents-retire-title" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react25.default.createElement("h1", { className: "modal-title", id: "agents-retire-title" }, "Вывести агента")), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-body" }, /* @__PURE__ */ import_react25.default.createElement("p", null, "Агент ", /* @__PURE__ */ import_react25.default.createElement("span", { className: "mono" }, agent.id), " получит статус «выведен»: строка останется в пуле, а действия станут недоступны."), /* @__PURE__ */ import_react25.default.createElement("div", null, /* @__PURE__ */ import_react25.default.createElement("label", { className: "field-label", htmlFor: "agents-retire-reason" }, "Причина"), /* @__PURE__ */ import_react25.default.createElement(
    "textarea",
    {
      className: "input agents-retire-reason",
      id: "agents-retire-reason",
      value: reason,
      placeholder: "Например: слот освобождён, модель больше не в пуле",
      onChange: (event) => {
        setReason(event.target.value);
        if (error) setError(null);
      },
      disabled: busy,
      autoFocus: true
    }
  )), error ? /* @__PURE__ */ import_react25.default.createElement("p", { className: "agents-retire-error", role: "alert" }, error) : null), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-modal-actions" }, /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: onClose, disabled: busy }, "Отмена"), /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-danger", type: "button", onClick: () => {
    void submit();
  }, disabled: busy, "aria-busy": busy }, busy ? "Ретайр…" : "Ретайр")))));
}
function HandoverDialog({ agent, onClose, onSubmit }) {
  const [reason, setReason] = (0, import_react26.useState)("");
  const [nextAgent, setNextAgent] = (0, import_react26.useState)("");
  const [error, setError] = (0, import_react26.useState)(null);
  const [busy, setBusy] = (0, import_react26.useState)(false);
  (0, import_react26.useEffect)(() => {
    const onKey = (event) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  async function submit() {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Причина обязательна: без неё перехват не выполняется");
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onSubmit({ reason: trimmed, nextAgent: nextAgent.trim() });
    setBusy(false);
    if (failure) setError(failure.message);
    else onClose();
  }
  return /* @__PURE__ */ import_react25.default.createElement(import_react25.default.Fragment, null, /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-backdrop", "aria-hidden": "true", onClick: () => {
    if (!busy) onClose();
  } }), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal agents-modal", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "agents-handover-title" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react25.default.createElement("h1", { className: "modal-title", id: "agents-handover-title" }, "Перехват потока")), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-body" }, /* @__PURE__ */ import_react25.default.createElement("p", null, "Карточка ", /* @__PURE__ */ import_react25.default.createElement("span", { className: "mono" }, agent.cardId), " перейдёт к новому агенту в том же worktree: правки и lease сохраняются, замеры старого агента закрываются, его сессия останавливается."), /* @__PURE__ */ import_react25.default.createElement("div", null, /* @__PURE__ */ import_react25.default.createElement("label", { className: "field-label", htmlFor: "agents-handover-reason" }, "Причина"), /* @__PURE__ */ import_react25.default.createElement(
    "textarea",
    {
      className: "input agents-retire-reason",
      id: "agents-handover-reason",
      value: reason,
      placeholder: "Например: нет действий и файлов дольше 20 минут",
      onChange: (event) => {
        setReason(event.target.value);
        if (error) setError(null);
      },
      disabled: busy,
      autoFocus: true
    }
  )), /* @__PURE__ */ import_react25.default.createElement("div", null, /* @__PURE__ */ import_react25.default.createElement("label", { className: "field-label", htmlFor: "agents-handover-name" }, "Новый агент (необязательно)"), /* @__PURE__ */ import_react25.default.createElement(
    "input",
    {
      className: "input",
      id: "agents-handover-name",
      value: nextAgent,
      placeholder: "пусто - следующий суффикс",
      onChange: (event) => setNextAgent(event.target.value),
      disabled: busy
    }
  )), error ? /* @__PURE__ */ import_react25.default.createElement("p", { className: "agents-retire-error", role: "alert" }, error) : null), /* @__PURE__ */ import_react25.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-modal-actions" }, /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: onClose, disabled: busy }, "Отмена"), /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-primary", type: "button", onClick: () => {
    void submit();
  }, disabled: busy, "aria-busy": busy }, busy ? "Перехват…" : "Перехватить")))));
}
function AgentsScreen({ transport, refreshMs = AGENT_REFRESH_MS } = {}) {
  const api = (0, import_react26.useMemo)(() => transport ?? createTransport(), [transport]);
  const { state, cursor, refreshing, reload, pending, actionError: actionError2, dismissActionError, ping, stop, handover, retire } = useAgentsFeed(api, refreshMs);
  const [status, setStatus] = (0, import_react26.useState)(() => readUiPrefs().agentsStatus);
  const changeStatus = (0, import_react26.useCallback)((value) => {
    setStatus(value);
    updateUiPrefs((prefs) => ({ ...prefs, agentsStatus: value }));
  }, []);
  const [retireTarget, setRetireTarget] = (0, import_react26.useState)(null);
  const [handoverTarget, setHandoverTarget] = (0, import_react26.useState)(null);
  const countLabel = state.status === "ready" ? state.data.length + " агентов" : state.status === "empty" ? "0 агентов" : state.error?.notConnected ? "не подключено" : "…";
  const refreshLabel = refreshMs > 0 ? "каждые " + Math.round(refreshMs / 1e3) + " с" : "вручную";
  return /* @__PURE__ */ import_react25.default.createElement("section", { className: "surface-panel orch-agents", "aria-label": "Агенты" }, /* @__PURE__ */ import_react25.default.createElement("style", null, agents_css_default), /* @__PURE__ */ import_react25.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react25.default.createElement("div", { className: "dash" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "dash-head" }, /* @__PURE__ */ import_react25.default.createElement("div", null, /* @__PURE__ */ import_react25.default.createElement("h1", null, "Агенты"), /* @__PURE__ */ import_react25.default.createElement("p", { className: "dash-sub" }, "live-статус пула · ", countLabel, " · обновление ", refreshLabel, cursor === null ? "" : " · курсор " + cursor)), /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-toolbar", style: { margin: 0 } }, /* @__PURE__ */ import_react25.default.createElement("span", { role: "status", "aria-live": "polite", title: CHANNEL_BADGE2.title, style: CHANNEL_BADGE2.style }, CHANNEL_BADGE2.label), /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: reload, disabled: refreshing, "aria-busy": refreshing }, /* @__PURE__ */ import_react25.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Обновить"))), /* @__PURE__ */ import_react25.default.createElement("div", { className: "orch-states agents-state" }, /* @__PURE__ */ import_react25.default.createElement(
    StateView,
    {
      state,
      onRetry: reload,
      skeleton: "table",
      empty: { title: "Агентов нет", text: "Пул пуст - агент появится после старта спавна." }
    },
    (data) => {
      const counts = statusCounts(data);
      const visible = status === "all" ? data : data.filter((agent) => agent.status === status);
      return /* @__PURE__ */ import_react25.default.createElement(import_react25.default.Fragment, null, /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-toolbar" }, /* @__PURE__ */ import_react25.default.createElement("div", { className: "seg", role: "group", "aria-label": "Фильтр по статусу" }, /* @__PURE__ */ import_react25.default.createElement("button", { type: "button", className: status === "all" ? "is-active" : void 0, "aria-pressed": status === "all", onClick: () => changeStatus("all") }, "все ", /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-count" }, data.length)), AGENT_STATUSES.map((value) => /* @__PURE__ */ import_react25.default.createElement(
        "button",
        {
          key: value,
          type: "button",
          className: status === value ? "is-active" : void 0,
          "aria-pressed": status === value,
          onClick: () => changeStatus(value)
        },
        AGENT_STATUS_LABELS[value],
        " ",
        /* @__PURE__ */ import_react25.default.createElement("span", { className: "agents-count" }, counts[value])
      )))), actionError2 ? /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-action-error", role: "alert" }, /* @__PURE__ */ import_react25.default.createElement("span", null, actionError2), /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: dismissActionError }, "Понятно")) : null, visible.length ? /* @__PURE__ */ import_react25.default.createElement(
        AgentTable,
        {
          agents: visible,
          pending,
          onPing: (agent) => {
            void ping(agent);
          },
          onStop: (agent) => {
            void stop(agent);
          },
          onHandover: setHandoverTarget,
          onRetire: setRetireTarget
        }
      ) : /* @__PURE__ */ import_react25.default.createElement("div", { className: "agents-filter-empty", role: "status" }, /* @__PURE__ */ import_react25.default.createElement("p", { className: "feed-hint" }, status === "all" ? "Агентов нет" : "Нет агентов со статусом «" + AGENT_STATUS_LABELS[status] + "»"), /* @__PURE__ */ import_react25.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: () => changeStatus("all") }, "Сбросить фильтр")));
    }
  ))), retireTarget ? /* @__PURE__ */ import_react25.default.createElement(
    RetireDialog,
    {
      agent: retireTarget,
      onClose: () => setRetireTarget(null),
      onSubmit: (reason) => retire(retireTarget, reason)
    }
  ) : null, handoverTarget ? /* @__PURE__ */ import_react25.default.createElement(
    HandoverDialog,
    {
      agent: handoverTarget,
      onClose: () => setHandoverTarget(null),
      onSubmit: (options) => handover(handoverTarget, options)
    }
  ) : null);
}
var Component11 = AgentsScreen;

// client-src/screens/new-card.jsx
var import_react27 = __toESM(require("react"), 1);
var import_react28 = require("react");

// client-src/styles/new-card-css.js
var new_card_css_default = `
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
`;

// client-src/screens/new-card.jsx
var TYPES = Object.freeze(["feat", "bug", "process", "ci", "docs", "tech"]);
var PRIORITIES2 = Object.freeze(["P0", "P1", "P2", "P3"]);
var SIZES = Object.freeze(["C1", "C2", "C3", "C4", "C5"]);
var NOT_CONNECTED_TITLE3 = "Не подключено: у панели нет роута для этого действия";
var NOT_CONNECTED_OPTIONS = Object.freeze([{ value: "", label: "Не подключено" }]);
var MARKS = Object.freeze({ bold: ["**", "**", "текст"], list: ["- ", "", "пункт"], code: ["`", "`", "код"] });
var INITIAL_FORM = Object.freeze({ title: "", type: "feat", priority: "P2", size: "C2", column: "", model: "", epic: "", order: "", release: "", tags: "", description: "" });
var defaultColumnId = (columns) => (columns.find((column) => String(column.title).trim().toLowerCase() === "triage") ?? columns[0])?.id ?? "";
function epicOptions(cards) {
  const parents = new Set(cards.map((card) => card.parent).filter(Boolean));
  return cards.filter((card) => parents.has(card.id)).map((card) => ({ value: card.id, label: card.id + " · " + card.title }));
}
var modelOptions = (settings) => (Array.isArray(settings?.pool?.models) ? settings.pool.models : []).map((entry) => String(entry.model)).filter(Boolean).map((model) => ({ value: model, label: model }));
function describeError12(cause) {
  const message = cause?.message ?? String(cause);
  if (cause?.code !== "NOT_CONNECTED") return { title: "Не удалось загрузить форму", message };
  return { title: "Форма не подключена", message, hint: "У board или settings нет роута панели: проверьте, что плагин оркестратора загружен." };
}
function useNewCardData(transport) {
  const [state, setState] = (0, import_react28.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react28.useState)(0);
  const reload = (0, import_react28.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react28.useEffect)(() => {
    let alive = true;
    setState((prev) => ({ status: "loading", lastData: prev.data ?? prev.lastData }));
    Promise.all([transport.board(), transport.settings()]).then(([board, settings]) => {
      if (!alive) return;
      const list = (value) => Array.isArray(value) ? value : [];
      const data = { columns: list(board?.columns), cards: list(board?.cards), settings: settings?.settings ?? {} };
      setState(data.columns.length ? { status: "ready", data } : { status: "empty", data });
    }).catch((cause) => alive && setState((prev) => ({ status: cause?.code === "OFFLINE" ? "offline" : "error", error: describeError12(cause), lastData: prev.data ?? prev.lastData })));
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
function SelectField({ id, label: label3, value, onChange, options, disabled = false, hint }) {
  const change = onChange && ((event) => onChange(event.target.value));
  return /* @__PURE__ */ import_react27.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react27.default.createElement("label", { className: "field-label", htmlFor: id }, label3), /* @__PURE__ */ import_react27.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react27.default.createElement("select", { className: "select", id, value, disabled, title: hint, onChange: change }, options.map((option) => /* @__PURE__ */ import_react27.default.createElement("option", { key: option.value, value: option.value }, option.label))), /* @__PURE__ */ import_react27.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })));
}
function TextField({ id, label: label3, value, onChange, ...rest }) {
  return /* @__PURE__ */ import_react27.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react27.default.createElement("label", { className: "field-label", htmlFor: id }, label3), /* @__PURE__ */ import_react27.default.createElement("input", { className: "input", id, value, onChange: (event) => onChange(event.target.value), ...rest }));
}
function ChipPicker({ id, label: label3, name, values, value, onChange, kind, dot = false }) {
  return /* @__PURE__ */ import_react27.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react27.default.createElement("span", { className: "field-label", id: id + "-label" }, label3), /* @__PURE__ */ import_react27.default.createElement("div", { className: kind + "-picker", role: "radiogroup", "aria-labelledby": id + "-label" }, values.map((item) => /* @__PURE__ */ import_react27.default.createElement("label", { className: kind + "-option", key: item }, /* @__PURE__ */ import_react27.default.createElement("input", { type: "radio", name, value: item, checked: value === item, onChange: () => onChange(item) }), /* @__PURE__ */ import_react27.default.createElement("span", { className: kind + "-chip", "data-type": kind === "type" ? item : void 0 }, dot ? /* @__PURE__ */ import_react27.default.createElement("i", { className: "crit-dot", "data-priority": item, "aria-hidden": "true" }) : null, item)))));
}
function MarkdownEditor2({ value, onChange }) {
  const areaRef = (0, import_react28.useRef)(null);
  const [preview, setPreview] = (0, import_react28.useState)(false);
  const insert = (kind) => {
    const area = areaRef.current;
    if (!area) return;
    const [before, after, placeholder] = MARKS[kind];
    const start = area.selectionStart;
    const end = area.selectionEnd;
    area.setRangeText(before + (area.value.slice(start, end) || placeholder) + after, start, end, "end");
    onChange(area.value);
    area.focus();
  };
  const button = (kind, label3, content) => /* @__PURE__ */ import_react27.default.createElement("button", { className: "md-btn", type: "button", "aria-label": label3, onClick: () => insert(kind) }, content);
  return /* @__PURE__ */ import_react27.default.createElement("div", { className: "md-editor nc-editor" }, /* @__PURE__ */ import_react27.default.createElement("div", { className: "md-toolbar", role: "toolbar", "aria-label": "Форматирование описания" }, button("bold", "Жирный", "B"), button("list", "Список", /* @__PURE__ */ import_react27.default.createElement("i", { className: "i i-journal", "aria-hidden": "true" })), button("code", "Код", /* @__PURE__ */ import_react27.default.createElement(import_react27.default.Fragment, null, "</>")), /* @__PURE__ */ import_react27.default.createElement("button", { className: "md-btn", type: "button", "aria-label": "Предпросмотр", "aria-pressed": preview, onClick: () => setPreview((on) => !on) }, /* @__PURE__ */ import_react27.default.createElement("i", { className: "i i-eye", "aria-hidden": "true" }))), preview ? /* @__PURE__ */ import_react27.default.createElement("pre", { className: "md-area", role: "document" }, value || "Пусто") : /* @__PURE__ */ import_react27.default.createElement("textarea", { ref: areaRef, className: "md-area", id: "new-card-desc", "aria-label": "Описание карточки", spellCheck: false, value, onChange: (event) => onChange(event.target.value) }));
}
function NewCardDialog({ columns, cards, settings }) {
  const [form, setForm] = (0, import_react28.useState)(INITIAL_FORM);
  const update = (patch) => setForm((current) => ({ ...current, ...patch }));
  const epics = epicOptions(cards);
  const models = modelOptions(settings);
  return /* @__PURE__ */ import_react27.default.createElement("div", { className: "modal nc-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "nc-modal-title" }, /* @__PURE__ */ import_react27.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react27.default.createElement("h1", { className: "modal-title", id: "nc-modal-title" }, "Новая карточка"), /* @__PURE__ */ import_react27.default.createElement("a", { className: "btn-icon", href: "#/board", "aria-label": "Закрыть форму" }, /* @__PURE__ */ import_react27.default.createElement("i", { className: "i i-x", "aria-hidden": "true" }))), /* @__PURE__ */ import_react27.default.createElement("div", { className: "nc-body" }, /* @__PURE__ */ import_react27.default.createElement("form", { className: "nc-form", id: "new-card-form", onSubmit: (event) => event.preventDefault() }, /* @__PURE__ */ import_react27.default.createElement(TextField, { id: "new-card-title", label: "Заголовок", type: "text", value: form.title, onChange: (title) => update({ title }), required: true }), /* @__PURE__ */ import_react27.default.createElement(ChipPicker, { id: "new-card-type", label: "Тип", name: "new-card-type", values: TYPES, value: form.type, onChange: (type) => update({ type }), kind: "type" }), /* @__PURE__ */ import_react27.default.createElement("div", { className: "nc-grid nc-grid--2" }, /* @__PURE__ */ import_react27.default.createElement(ChipPicker, { id: "new-card-prio", label: "Критичность", name: "new-card-prio", values: PRIORITIES2, value: form.priority, onChange: (priority) => update({ priority }), kind: "prio", dot: true }), /* @__PURE__ */ import_react27.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react27.default.createElement("span", { className: "field-label", id: "new-card-size-label" }, "Сложность"), /* @__PURE__ */ import_react27.default.createElement("div", { className: "seg", role: "group", "aria-labelledby": "new-card-size-label" }, SIZES.map((size) => /* @__PURE__ */ import_react27.default.createElement("button", { key: size, type: "button", className: form.size === size ? "is-active" : "", "aria-pressed": form.size === size, onClick: () => update({ size }) }, size))))), /* @__PURE__ */ import_react27.default.createElement("div", { className: "nc-grid nc-grid--3" }, /* @__PURE__ */ import_react27.default.createElement(SelectField, { id: "new-card-column", label: "Колонка", value: form.column || defaultColumnId(columns), onChange: (value) => update({ column: value }), options: columns.map((item) => ({ value: item.id, label: item.title })) }), /* @__PURE__ */ import_react27.default.createElement(SelectField, { id: "new-card-agent", label: "Агент", value: "", options: NOT_CONNECTED_OPTIONS, disabled: true, hint: NOT_CONNECTED_TITLE3 }), /* @__PURE__ */ import_react27.default.createElement(SelectField, { id: "new-card-model", label: "Модель", value: form.model || models[0]?.value || "", onChange: (value) => update({ model: value }), options: models.length ? models : NOT_CONNECTED_OPTIONS, disabled: !models.length, hint: models.length ? void 0 : NOT_CONNECTED_TITLE3 })), /* @__PURE__ */ import_react27.default.createElement("div", { className: "nc-grid nc-grid--epic" }, /* @__PURE__ */ import_react27.default.createElement(SelectField, { id: "new-card-epic", label: "Эпик", value: form.epic, onChange: (epic) => update({ epic }), options: [{ value: "", label: "Без эпика" }, ...epics] }), /* @__PURE__ */ import_react27.default.createElement(TextField, { id: "new-card-order", label: "№ в эпике", type: "number", min: "1", placeholder: "—", value: form.order, onChange: (order) => update({ order }) }), /* @__PURE__ */ import_react27.default.createElement(TextField, { id: "new-card-release", label: "Релиз", type: "text", placeholder: "Без релиза", value: form.release, onChange: (release) => update({ release }) })), /* @__PURE__ */ import_react27.default.createElement(TextField, { id: "new-card-tags", label: "Теги", type: "text", placeholder: "через запятую", value: form.tags, onChange: (tags) => update({ tags }) }), /* @__PURE__ */ import_react27.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react27.default.createElement("label", { className: "field-label", htmlFor: "new-card-desc" }, "Описание"), /* @__PURE__ */ import_react27.default.createElement(MarkdownEditor2, { value: form.description, onChange: (description) => update({ description }) })))), /* @__PURE__ */ import_react27.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react27.default.createElement("span", { className: "nc-foot-hint" }, "Не подключено: создание карточки появится с роутом панели."), /* @__PURE__ */ import_react27.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react27.default.createElement("a", { className: "btn btn-secondary", href: "#/board" }, "Отмена"), /* @__PURE__ */ import_react27.default.createElement("button", { className: "btn btn-primary", type: "button", disabled: true, title: NOT_CONNECTED_TITLE3 }, /* @__PURE__ */ import_react27.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" }), "Создать карточку"))));
}
function NewCardScreen({ transport: provided }) {
  const transport = (0, import_react28.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useNewCardData(transport);
  const renderForm = (data) => /* @__PURE__ */ import_react27.default.createElement(NewCardDialog, { columns: data.columns, cards: data.cards, settings: data.settings });
  return /* @__PURE__ */ import_react27.default.createElement("section", { className: "orch-nc", "aria-label": "Новая карточка" }, /* @__PURE__ */ import_react27.default.createElement("style", null, new_card_css_default), state.status === "ready" ? renderForm(state.data) : /* @__PURE__ */ import_react27.default.createElement("div", { className: "orch-states nc-state" }, /* @__PURE__ */ import_react27.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react27.default.createElement(StateView, { state, skeleton: "list", onRetry: reload, empty: { title: "Нет колонок", text: "Доска пуста: форме некуда положить карточку." } }, renderForm)));
}
var Component12 = NewCardScreen;

// client-src/screens/tick-report.jsx
var import_react29 = __toESM(require("react"), 1);
var import_react30 = require("react");

// client-src/styles/tick-report-css.js
var tick_report_css_default = `
@scope (.orch-tick-report) {
  .i-shield { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z'/%3E%3C/svg%3E"); }
  .i-layers { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E"); }
  .i-check { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E"); }
  .i-arrow-right { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E"); }
  .i-flag { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4M5 4h11l-2 4 2 4H5'/%3E%3C/svg%3E"); }
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }
  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }
  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }
  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
  .modal-actions { display: flex; align-items: center; gap: 8px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--r-card); font-family: var(--font-sans); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 500; white-space: nowrap; cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out); }
  .btn:hover { border-color: var(--border-strong); background: var(--surface-2); }
  .btn-primary { background: var(--accent-fill); border-color: var(--accent-fill); color: var(--accent-contrast); }
  .btn-primary:hover { background: var(--accent-fill-hover); border-color: var(--accent-fill-hover); }
  .btn-secondary { background: var(--surface); border-color: var(--border); color: var(--text); }
  .btn-secondary:hover { background: var(--surface-2); border-color: var(--border-strong); }
  .tr-modal { width: 660px; }
  .tr-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
  .tr-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
  .tr-fact { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tr-kicker { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .tr-fact strong { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
  .tr-fact:last-child strong { font-size: var(--fs-body); line-height: var(--lh-h2); }
  .tr-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .tr-chip { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tr-chip .i { --sz: 13px; }
  .tr-chip.is-ok { border-color: transparent; background: var(--success-soft); color: var(--success-ink); }
  .tr-section { margin-top: 18px; }
  .tr-section-title { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .tr-events { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; border-top: 1px solid var(--border); }
  .tr-event { display: flex; gap: 10px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--border); }
  .tr-event-icon { display: grid; place-items: center; width: 24px; height: 24px; flex: none; border-radius: var(--r-icon); background: var(--accent-soft); color: var(--accent-ink); }
  .tr-event-icon .i { --sz: 13px; }
  .tr-event-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tr-event-main { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-event-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .tr-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; }
  .tr-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
  .tr-check { display: flex; align-items: center; gap: 6px; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-check .i { --sz: 14px; color: var(--success); }
  .tr-check.is-bad .i { color: var(--danger); }
  .tr-next { margin-top: 8px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .tr-foot-hint { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .orch-states.tr-state { height: auto; min-height: 0; padding: 0; overflow: visible; background: transparent; }
  .tr-state .state-body { padding: 16px 0; }
}
`;

// client-src/screens/tick-report.jsx
var numberOrNull3 = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
var textOrNull2 = (value) => typeof value === "string" && value !== "" ? value : null;
var clockMs = (ms) => Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : null;
function formatDuration(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const total = Math.round(ms / 1e3);
  if (!total) return ms > 0 ? "<1 с" : "0 с";
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes ? minutes + " мин" + (rest ? " " + rest + " с" : "") : rest + " с";
}
function timeRange(at, durationMs) {
  const start = Date.parse(at);
  const from = clockMs(start);
  if (!from || durationMs === null) return from;
  const to = clockMs(start + durationMs);
  return to ? from + "–" + to : from;
}
function parseTickReport(value) {
  const tick = value?.tick ?? value;
  if (tick === null || typeof tick !== "object" || Array.isArray(tick)) {
    throw new ToolError("MALFORMED", "Ответ отчёта тика - не объект");
  }
  return {
    at: textOrNull2(tick.at),
    durationMs: numberOrNull3(tick.durationMs),
    pool: { busy: numberOrNull3(tick.pool?.busy), total: numberOrNull3(tick.pool?.total) },
    spawnDecisions: numberOrNull3(tick.spawnDecisions),
    guardOk: typeof tick.guardOk === "boolean" ? tick.guardOk : null,
    errors: Array.isArray(tick.errors) ? tick.errors.filter((item) => typeof item === "string") : null,
    checks: (Array.isArray(tick.checks) ? tick.checks : []).filter((item) => item && typeof item.id === "string").map((item) => ({ id: item.id, ok: item.ok === true, note: textOrNull2(item.note) }))
  };
}
function isEmptyTickReport(data) {
  return !data.at && data.durationMs === null && data.guardOk === null && data.pool.total === null && data.errors === null && data.checks.length === 0;
}
function describeError13(cause) {
  const code = cause?.code ?? "ERROR";
  const message = cause?.message ?? String(cause);
  if (code !== "MALFORMED") return { code, message };
  return { code, message, hint: "Ответ tick_report не совпал с контрактом: обновите панель и плагин." };
}
function useTickReport(transport) {
  const [state, setState] = (0, import_react30.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react30.useState)(0);
  const reload = (0, import_react30.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react30.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.call("tick_report", {}).then((value) => {
      if (!alive) return;
      const data = parseTickReport(value);
      setState(isEmptyTickReport(data) ? { status: "empty", data } : { status: "ready", data });
    }).catch((cause) => {
      if (alive) setState((prev) => ({ status: cause?.code === "OFFLINE" ? "offline" : "error", error: describeError13(cause), lastData: prev.data ?? prev.lastData }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
var Icon4 = ({ name }) => /* @__PURE__ */ import_react29.default.createElement("i", { className: "i i-" + name, "aria-hidden": "true" });
var Fact = ({ kicker, children }) => /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-fact" }, /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-kicker" }, kicker), /* @__PURE__ */ import_react29.default.createElement("strong", null, children));
function TickReportBody({ data }) {
  const at = data?.at ?? null;
  const guard = data?.guardOk ?? null;
  const errors = data?.errors ?? null;
  const meta = "тик" + (at ? " · " + (clockMs(Date.parse(at)) ?? "") : "");
  const events = [];
  if (data?.spawnDecisions !== null && data?.spawnDecisions !== void 0) events.push({ icon: "arrow-right", main: "решений о спавне: " + data.spawnDecisions });
  for (const error of errors ?? []) events.push({ icon: "flag", main: error });
  return /* @__PURE__ */ import_react29.default.createElement(import_react29.default.Fragment, null, /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-summary" }, /* @__PURE__ */ import_react29.default.createElement(Fact, { kicker: "Тик" }, at ? at.slice(0, 10) : "—"), /* @__PURE__ */ import_react29.default.createElement(Fact, { kicker: "Время" }, at ? timeRange(at, data.durationMs) ?? "—" : "—"), /* @__PURE__ */ import_react29.default.createElement(Fact, { kicker: "Длительность" }, formatDuration(data?.durationMs) ?? "—")), /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-chips" }, /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-chip" + (guard === true ? " is-ok" : "") }, /* @__PURE__ */ import_react29.default.createElement(Icon4, { name: "shield" }), "guard ", guard === null ? "—" : guard ? "ok" : "ошибка"), /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-chip" }, /* @__PURE__ */ import_react29.default.createElement(Icon4, { name: "layers" }), "пул ", data?.pool.busy ?? "—", "/", data?.pool.total ?? "—"), /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-chip" }, /* @__PURE__ */ import_react29.default.createElement(Icon4, { name: "check" }), "ошибок ", errors ? errors.length : "—")), /* @__PURE__ */ import_react29.default.createElement("section", { className: "tr-section", "aria-label": "Что сделано за тик" }, /* @__PURE__ */ import_react29.default.createElement("h2", { className: "tr-section-title" }, "Что сделано"), /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-events" }, events.length ? events.map((event, index) => /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-event", key: index }, /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-event-icon", "aria-hidden": "true" }, /* @__PURE__ */ import_react29.default.createElement(Icon4, { name: event.icon })), /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-event-text" }, /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-event-main" }, event.main), /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-event-meta" }, meta)))) : /* @__PURE__ */ import_react29.default.createElement("p", { className: "tr-event-meta" }, "не подключено: списка событий нет в отчёте тика"))), /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-cols" }, /* @__PURE__ */ import_react29.default.createElement("section", { className: "tr-section", "aria-label": "Проверки тика" }, /* @__PURE__ */ import_react29.default.createElement("h2", { className: "tr-section-title" }, "Проверки"), /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-list" }, data?.checks.length ? data.checks.map((check) => /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-check" + (check.ok ? "" : " is-bad"), key: check.id }, /* @__PURE__ */ import_react29.default.createElement(Icon4, { name: check.ok ? "check" : "x" }), check.id, check.note ? " · " + check.note : "")) : /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-check" }, data ? "проверок нет" : "не подключено"))), /* @__PURE__ */ import_react29.default.createElement("section", { className: "tr-section", "aria-label": "Следующие шаги" }, /* @__PURE__ */ import_react29.default.createElement("h2", { className: "tr-section-title" }, "Дальше"), /* @__PURE__ */ import_react29.default.createElement("p", { className: "tr-next" }, "не подключено: следующего шага нет в отчёте тика"))));
}
function TickReportScreen({ transport: provided }) {
  const transport = (0, import_react30.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useTickReport(transport);
  const disconnected = state.error?.code === "NOT_CONNECTED";
  return /* @__PURE__ */ import_react29.default.createElement("section", { className: "orch-tick-report", "aria-label": "Отчёт тика" }, /* @__PURE__ */ import_react29.default.createElement("style", null, tick_report_css_default), /* @__PURE__ */ import_react29.default.createElement("div", { className: "modal-backdrop", "aria-hidden": "true" }), /* @__PURE__ */ import_react29.default.createElement("div", { className: "modal tr-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "tr-title" }, /* @__PURE__ */ import_react29.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react29.default.createElement("h1", { className: "modal-title", id: "tr-title" }, "Отчёт тика"), /* @__PURE__ */ import_react29.default.createElement("a", { className: "btn-icon", href: "#/board", "aria-label": "Закрыть отчёт тика" }, /* @__PURE__ */ import_react29.default.createElement("i", { className: "i i-x", "aria-hidden": "true" }))), /* @__PURE__ */ import_react29.default.createElement("div", { className: "tr-body" }, disconnected ? /* @__PURE__ */ import_react29.default.createElement(TickReportBody, { data: null }) : /* @__PURE__ */ import_react29.default.createElement("div", { className: "orch-states tr-state" }, /* @__PURE__ */ import_react29.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react29.default.createElement(StateView, { state, skeleton: "list", onRetry: reload, empty: { title: "Отчёт пуст", text: "У тика нет данных для отчёта." } }, (data) => /* @__PURE__ */ import_react29.default.createElement(TickReportBody, { data })))), /* @__PURE__ */ import_react29.default.createElement("div", { className: "modal-foot" }, /* @__PURE__ */ import_react29.default.createElement("span", { className: "tr-foot-hint" }, disconnected ? state.error.message : "Отчёт собран по событиям журнала за тик."), /* @__PURE__ */ import_react29.default.createElement("div", { className: "modal-actions" }, /* @__PURE__ */ import_react29.default.createElement("a", { className: "btn btn-secondary", href: "#/board" }, "Закрыть"), /* @__PURE__ */ import_react29.default.createElement("a", { className: "btn btn-primary", href: "#/journal" }, "Открыть журнал")))));
}
var Component13 = TickReportScreen;

// client-src/screens/model-wizard.jsx
var import_react31 = __toESM(require("react"), 1);
var import_react32 = require("react");

// client-src/styles/model-wizard-css.js
var model_wizard_css_default = `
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
`;

// client-src/screens/model-wizard.jsx
var STEPS = Object.freeze([
  Object.freeze({ id: "model", label: "Модель" }),
  Object.freeze({ id: "check", label: "Проверка" }),
  Object.freeze({ id: "slots", label: "Слоты" })
]);
var NOT_CONNECTED_LABEL = "Не подключено";
var NOT_CONNECTED_TAG = "не подключено";
var NOT_CONNECTED_TITLE4 = "Не подключено: у панели нет роута для каталога моделей и профиля DSH";
var NOT_CONNECTED_OPTIONS2 = Object.freeze([Object.freeze({ value: "", label: NOT_CONNECTED_LABEL })]);
var POOL_MODEL_PREFIX = "process.pool.models:";
var POOL_UNIT = /^×(\d+)(?: · maxWorkers (\d+))?(?: · (?:без картинок|картинки))?$/;
var isObject7 = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var numberOrNull4 = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
var known = (value) => value !== null && value !== void 0;
var dash = (value) => known(value) ? String(value) : "—";
function parsePoolUnit(value) {
  const match = POOL_UNIT.exec(typeof value === "string" ? value : "");
  if (!match) return null;
  const count = Number(match[1]);
  return { count, maxWorkers: match[2] ? Number(match[2]) : count };
}
function poolSummary(value) {
  const registry = Array.isArray(value?.registry) ? value.registry.filter(isObject7) : [];
  const rowValue = (key) => registry.find((entry) => entry.key === key)?.value;
  const models = registry.filter((entry) => typeof entry.key === "string" && entry.key.startsWith(POOL_MODEL_PREFIX)).map((entry) => {
    const unit = parsePoolUnit(entry.value);
    return { model: entry.key.slice(POOL_MODEL_PREFIX.length), count: unit?.count ?? null, maxWorkers: unit?.maxWorkers ?? null };
  });
  const sum = (field) => models.length && models.every((item) => item[field] !== null) ? models.reduce((total, item) => total + item[field], 0) : null;
  return { models, size: numberOrNull4(rowValue("process.pool.size")), slots: sum("count"), sumWip: sum("maxWorkers") };
}
function describeError14(cause) {
  const message = cause?.message ?? String(cause);
  if (isNotConnected(cause)) return { message, hint: "У настроек панели нет роута: проверьте, что плагин оркестратора загружен." };
  return { message };
}
function usePool(transport) {
  const [state, setState] = (0, import_react32.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react32.useState)(0);
  const reload = (0, import_react32.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react32.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.settings().then((value) => {
      if (alive) setState({ status: "ready", data: poolSummary(value) });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError14(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, attempt]);
  return [state, reload];
}
var Icon5 = ({ name }) => /* @__PURE__ */ import_react31.default.createElement("i", { className: "i i-" + name, "aria-hidden": "true" });
function NotConnectedField({ id, label: label3 }) {
  return /* @__PURE__ */ import_react31.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react31.default.createElement("label", { className: "field-label", htmlFor: id }, label3), /* @__PURE__ */ import_react31.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react31.default.createElement("select", { className: "select", id, defaultValue: "", disabled: true, title: NOT_CONNECTED_TITLE4 }, NOT_CONNECTED_OPTIONS2.map((option) => /* @__PURE__ */ import_react31.default.createElement("option", { key: option.value, value: option.value }, option.label))), /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "chev-down" })));
}
function StepNav({ step, onStep }) {
  return /* @__PURE__ */ import_react31.default.createElement("nav", { className: "mzw-steps", "aria-label": "Шаги мастера" }, STEPS.map((item, index) => /* @__PURE__ */ import_react31.default.createElement(
    "button",
    {
      key: item.id,
      className: "mzw-step",
      type: "button",
      "data-step": item.id,
      "aria-current": step === item.id ? "step" : void 0,
      onClick: () => onStep(item.id)
    },
    /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-num", "aria-hidden": "true" }, index + 1),
    item.label
  )));
}
function ModelStep() {
  return /* @__PURE__ */ import_react31.default.createElement("section", { className: "mzw-content", "data-step": "model", "aria-label": "Шаг 1. Модель" }, /* @__PURE__ */ import_react31.default.createElement("p", { className: "mzw-lead" }, "Выбери провайдера из профиля DSH и модель из его каталога. Если каталог не отдан runtime, можно ввести ", /* @__PURE__ */ import_react31.default.createElement("span", { className: "mono" }, "provider/model-id"), " вручную."), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-grid" }, /* @__PURE__ */ import_react31.default.createElement(NotConnectedField, { id: "mzw-provider", label: "Провайдер" }), /* @__PURE__ */ import_react31.default.createElement(NotConnectedField, { id: "mzw-model", label: "id модели" })), /* @__PURE__ */ import_react31.default.createElement("label", { className: "mzw-check" }, /* @__PURE__ */ import_react31.default.createElement("input", { type: "checkbox", disabled: true, "aria-label": "Модель понимает картинки", title: NOT_CONNECTED_TITLE4 }), /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-check-box", "aria-hidden": "true" }), /* @__PURE__ */ import_react31.default.createElement("span", null, "понимает картинки")), /* @__PURE__ */ import_react31.default.createElement("p", { className: "field-hint" }, "Если модель уже в ", /* @__PURE__ */ import_react31.default.createElement("span", { className: "mono" }, "allowedModels"), " профиля, мастер после проверки сразу перейдёт к шагу «Слоты»."));
}
function CheckStep() {
  return /* @__PURE__ */ import_react31.default.createElement("section", { className: "mzw-content", "data-step": "check", "aria-label": "Шаг 2. Проверка профиля DSH" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-summary" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-summary-main" }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-summary-label" }, "Выбранная модель"), /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-summary-model" }, "Не выбрана")), /* @__PURE__ */ import_react31.default.createElement("span", { className: "tag" }, NOT_CONNECTED_TAG)), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-banner" }, /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "alert" }), /* @__PURE__ */ import_react31.default.createElement("div", null, /* @__PURE__ */ import_react31.default.createElement("strong", null, "Каталог моделей и профиль DSH не подключены к панели."), "Выбор модели и проверка allowedModels появятся с роутом панели. Плагин сам файл профиля не правит.")), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-code-card" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-code-head" }, /* @__PURE__ */ import_react31.default.createElement("span", null, "cordis.patch.yml"), /* @__PURE__ */ import_react31.default.createElement("span", null, "сниппет")), /* @__PURE__ */ import_react31.default.createElement("pre", { className: "mzw-code" }, "не подключено: сниппет собирается по выбранной модели")), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-code-actions" }, /* @__PURE__ */ import_react31.default.createElement("button", { className: "btn btn-secondary", type: "button", disabled: true, title: NOT_CONNECTED_TITLE4 }, /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "copy" }), "Скопировать сниппет"), /* @__PURE__ */ import_react31.default.createElement("button", { className: "btn btn-ghost", type: "button", disabled: true, title: NOT_CONNECTED_TITLE4 }, /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "expand" }), "Открыть файл профиля")), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-status" }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "field-label" }, "Статус в пуле"), /* @__PURE__ */ import_react31.default.createElement("span", { className: "tag" }, NOT_CONNECTED_TAG)), /* @__PURE__ */ import_react31.default.createElement("p", { className: "field-hint" }, "Можно добавить в пул сразу — статус unregistered. Тик раз в минуту перепроверит каталог после правки конфига и перезапуска DSH; когда модель появится, она станет active без повторных действий."));
}
function noticeText(pool, over) {
  if (!known(pool?.sumWip) || !known(pool?.size)) return "Не подключено: состав пула и порог WIP не пришли от панели.";
  if (over) return "Сумма WIP " + pool.sumWip + " выше порога " + pool.size + " — оркестратор будет предупреждать, но не блокировать работу.";
  return "Сумма WIP " + pool.sumWip + " в пределах порога " + pool.size + ".";
}
function SlotsStep({ pool }) {
  const models = pool?.models ?? [];
  const over = known(pool?.sumWip) && known(pool?.size) && pool.sumWip > pool.size;
  return /* @__PURE__ */ import_react31.default.createElement("section", { className: "mzw-content", "data-step": "slots", "aria-label": "Шаг 3. Слоты" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-summary" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-summary-main" }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-summary-label" }, "Модель"), /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-summary-model" }, "Не выбрана")), /* @__PURE__ */ import_react31.default.createElement("span", { className: "tag" }, NOT_CONNECTED_TAG)), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-grid" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react31.default.createElement("label", { className: "field-label", htmlFor: "mzw-count" }, "count"), /* @__PURE__ */ import_react31.default.createElement("input", { className: "input", id: "mzw-count", type: "number", min: "1", max: "8", placeholder: "—", disabled: true, title: NOT_CONNECTED_TITLE4 })), /* @__PURE__ */ import_react31.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react31.default.createElement("label", { className: "field-label", htmlFor: "mzw-maxworkers" }, "maxWorkers"), /* @__PURE__ */ import_react31.default.createElement("input", { className: "input", id: "mzw-maxworkers", type: "number", min: "1", max: "8", placeholder: "—", disabled: true, title: NOT_CONNECTED_TITLE4 }))), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-preview" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-preview-head" }, /* @__PURE__ */ import_react31.default.createElement("span", null, "Итоговый пул"), /* @__PURE__ */ import_react31.default.createElement("span", null, "WIP")), models.length ? models.map((item) => /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-preview-row", key: item.model }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "mono" }, item.model), /* @__PURE__ */ import_react31.default.createElement("span", { className: "count" }, "× " + dash(item.count) + " · " + dash(item.maxWorkers)))) : /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-preview-row" }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "mono" }, NOT_CONNECTED_TAG), /* @__PURE__ */ import_react31.default.createElement("span", { className: "count" }, "—")), /* @__PURE__ */ import_react31.default.createElement("div", { className: "mzw-preview-total" }, /* @__PURE__ */ import_react31.default.createElement("span", null, "Слотов ", dash(pool?.slots), " · сумма WIP ", dash(pool?.sumWip)), /* @__PURE__ */ import_react31.default.createElement("span", null, "порог ", dash(pool?.size)))), /* @__PURE__ */ import_react31.default.createElement("div", { className: over ? "notice notice--warning" : "notice" }, /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "alert" }), /* @__PURE__ */ import_react31.default.createElement("div", null, noticeText(pool, over))), /* @__PURE__ */ import_react31.default.createElement("p", { className: "field-hint" }, "Модель добавится как unregistered; удаление из пула модель из профиля DSH не удаляет."));
}
var FOOTERS = Object.freeze([
  Object.freeze({ id: "model", hint: "Шаг 1 из 3 · профиль DSH", back: null, next: "check", nextLabel: "Проверить" }),
  Object.freeze({ id: "check", hint: "Шаг 2 из 3 · проверка каталога", back: "model", next: "slots", nextLabel: "Далее" }),
  Object.freeze({ id: "slots", hint: "Шаг 3 из 3 · слоты", back: "check", next: null, nextLabel: "Добавить в пул" })
]);
function Footer({ onStep }) {
  return FOOTERS.map((foot) => /* @__PURE__ */ import_react31.default.createElement("div", { className: "modal-foot mzw-foot", "data-foot": foot.id, key: foot.id }, /* @__PURE__ */ import_react31.default.createElement("span", { className: "mzw-foot-hint" }, foot.hint), /* @__PURE__ */ import_react31.default.createElement("div", { className: "modal-actions" }, foot.back ? /* @__PURE__ */ import_react31.default.createElement("button", { className: "btn btn-secondary", type: "button", onClick: () => onStep(foot.back) }, "Назад") : /* @__PURE__ */ import_react31.default.createElement("a", { className: "btn btn-secondary", href: "#/settings" }, "Отмена"), /* @__PURE__ */ import_react31.default.createElement("button", { className: "btn btn-primary", type: "button", disabled: !foot.next, title: foot.next ? void 0 : NOT_CONNECTED_TITLE4, onClick: foot.next ? () => onStep(foot.next) : void 0 }, foot.nextLabel))));
}
function WizardBody({ step, onStep, pool }) {
  return /* @__PURE__ */ import_react31.default.createElement(import_react31.default.Fragment, null, /* @__PURE__ */ import_react31.default.createElement(StepNav, { step, onStep }), /* @__PURE__ */ import_react31.default.createElement(ModelStep, null), /* @__PURE__ */ import_react31.default.createElement(CheckStep, null), /* @__PURE__ */ import_react31.default.createElement(SlotsStep, { pool }));
}
function ModelWizardScreen({ transport: provided }) {
  const transport = (0, import_react32.useMemo)(() => provided ?? createTransport(), [provided]);
  const [step, setStep] = (0, import_react32.useState)("model");
  const [state, reload] = usePool(transport);
  const pool = state.status === "ready" ? state.data : state.lastData ?? null;
  return /* @__PURE__ */ import_react31.default.createElement("section", { className: "orch-mzw", "data-state": step, "aria-label": "Мастер добавления модели" }, /* @__PURE__ */ import_react31.default.createElement("style", null, model_wizard_css_default), /* @__PURE__ */ import_react31.default.createElement("div", { className: "modal mzw-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "mzw-title" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "modal-head" }, /* @__PURE__ */ import_react31.default.createElement("h1", { className: "modal-title", id: "mzw-title" }, "Добавить модель в пул"), /* @__PURE__ */ import_react31.default.createElement("a", { className: "btn-icon", href: "#/settings", "aria-label": "Закрыть мастер" }, /* @__PURE__ */ import_react31.default.createElement(Icon5, { name: "x" }))), /* @__PURE__ */ import_react31.default.createElement("div", { className: "modal-body mzw-body" }, /* @__PURE__ */ import_react31.default.createElement("div", { className: "orch-states mzw-state" }, /* @__PURE__ */ import_react31.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react31.default.createElement(StateView, { state, skeleton: "list", onRetry: reload }, () => /* @__PURE__ */ import_react31.default.createElement(WizardBody, { step, onStep: setStep, pool })))), /* @__PURE__ */ import_react31.default.createElement(Footer, { onStep: setStep })));
}
var Component14 = ModelWizardScreen;

// client-src/screens/search.jsx
var import_react33 = __toESM(require("react"), 1);

// client-src/styles/search-css.js
var search_css_default = `@scope (.orch-gsearch) {
  /* Контрол: app.css .search + wrapStyle макета (место в левой колонке шапки). */
  :scope { position: relative; display: flex; align-items: center; flex: 0 1 200px; min-width: 0; }

  :scope > .i-search { position: absolute; left: 9px; --sz: 14px; color: var(--text-muted); pointer-events: none; }
  :scope .input { padding-left: 29px; padding-right: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
  :scope .input:not(:placeholder-shown) { padding-right: 28px; }
  :scope .input::-webkit-search-cancel-button { display: none; }
  .search-clear { position: absolute; right: 2px; display: none; place-items: center; width: 26px; height: 26px; border: 0; border-radius: var(--r-icon); background: transparent; color: var(--text-muted); cursor: pointer; }
  .search-clear:hover { background: var(--surface-2); color: var(--text); }
  :scope .input:not(:placeholder-shown) + .search-clear { display: grid; }

  /* Выпадающий список: инлайн-стили listStyle / hintStyle / markStyle / itemStyle / metaStyle. */
  .gs-list { position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 100; min-width: 280px; padding: 4px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-md); }
  .gs-hint { margin: 0; padding: 8px 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .gs-mark { padding: 0 1px; border-radius: 3px; background: var(--accent-soft); color: var(--accent-ink); }
  .gs-item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; padding: 6px 10px; border: 0; border-radius: var(--r-chip); background: transparent; color: var(--text); font: inherit; font-size: var(--fs-small); line-height: var(--lh-small); text-align: left; cursor: pointer; }
  .gs-item[aria-selected="true"] { background: var(--surface-2); }
  .gs-meta { color: var(--text-muted); font-size: var(--fs-micro); }
}
`;

// client-src/screens/search.jsx
var SEARCH_DEBOUNCE_MS = 200;
var SEARCH_MAX_RESULTS = 8;
var COLUMN_LABELS2 = Object.freeze({ triage: "Triage", todo: "Todo", in_progress: "In Progress", review: "Review", testing: "Testing", pre_release: "Pre-release", done: "Done", archive: "Archive" });
function matchParts(text, query) {
  const needle = query.trim();
  const index = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (index < 0) return { before: text, match: "", after: "" };
  return { before: text.slice(0, index), match: text.slice(index, index + needle.length), after: text.slice(index + needle.length) };
}
function abortError() {
  const error = new Error("Поиск отменён");
  error.name = "AbortError";
  return error;
}
function isAbortError(value) {
  return typeof value === "object" && value !== null && value.name === "AbortError";
}
function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}
function parseHit(value) {
  const { cardId, title, column, matchType } = value ?? {};
  if (typeof cardId !== "string" || !cardId) throw new ToolError("MALFORMED", "У результата поиска нет cardId");
  if (typeof title !== "string") throw new ToolError("MALFORMED", "У результата поиска " + cardId + " нет title");
  if (typeof column !== "string" || !column) throw new ToolError("MALFORMED", "У результата поиска " + cardId + " нет колонки");
  if (matchType !== "id" && matchType !== "title") throw new ToolError("MALFORMED", "У результата поиска " + cardId + " неизвестный matchType");
  return { cardId, title, column, matchType };
}
function createSearchApi(transport) {
  return {
    async search(request) {
      const { query, signal } = typeof request === "string" ? { query: request } : request;
      throwIfAborted(signal);
      const envelope = await transport.call("search", { query });
      throwIfAborted(signal);
      if (!Array.isArray(envelope?.cards)) throw new ToolError("MALFORMED", "Ответ card_search без списка карточек");
      return envelope.cards.map(parseHit).slice(0, SEARCH_MAX_RESULTS);
    }
  };
}
function problemOf(error) {
  if (isNotConnected(error)) return "не подключено: search";
  if (error instanceof ToolError && error.code === "OFFLINE") return "нет связи с панелью";
  return "поиск недоступен";
}
function useCardSearch(api, query, debounceMs) {
  const [hits, setHits] = (0, import_react33.useState)([]);
  const [status, setStatus] = (0, import_react33.useState)("idle");
  const [problem, setProblem] = (0, import_react33.useState)(null);
  (0, import_react33.useEffect)(() => {
    const text = query.trim();
    if (!text) {
      setHits([]);
      setStatus("idle");
      setProblem(null);
      return;
    }
    const controller = new AbortController();
    setHits([]);
    setStatus("loading");
    setProblem(null);
    const timer = setTimeout(() => {
      api.search({ query: text, signal: controller.signal }).then(
        (found) => {
          if (controller.signal.aborted) return;
          setHits(found.slice(0, SEARCH_MAX_RESULTS));
          setStatus("ready");
        },
        (error) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setHits([]);
          setStatus("error");
          setProblem(problemOf(error));
        }
      );
    }, debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, query, debounceMs]);
  return { hits, status, problem };
}
function hintOf(status, hits, problem) {
  if (problem) return problem;
  if (status === "loading" && hits.length === 0) return "поиск…";
  if (status === "ready" && hits.length === 0) return "ничего не найдено";
  return null;
}
function Highlight({ text, query }) {
  const parts = matchParts(text, query);
  if (!parts.match) return text;
  return /* @__PURE__ */ import_react33.default.createElement(import_react33.default.Fragment, null, parts.before, /* @__PURE__ */ import_react33.default.createElement("mark", { className: "gs-mark" }, parts.match), parts.after);
}
var optionId = (listId, index) => listId + "-option-" + index;
function GlobalSearch({ transport, navigate, onSearch, debounceMs = SEARCH_DEBOUNCE_MS }) {
  const [api] = (0, import_react33.useState)(() => createSearchApi(transport ?? createTransport()));
  const [query, setQuery] = (0, import_react33.useState)("");
  const [open, setOpen] = (0, import_react33.useState)(false);
  const [active, setActive] = (0, import_react33.useState)(0);
  const wrapRef = (0, import_react33.useRef)(null);
  const inputRef = (0, import_react33.useRef)(null);
  const listId = "global-search-" + (0, import_react33.useId)().replace(/:/g, "");
  const { hits, status, problem } = useCardSearch(api, query, debounceMs);
  const showList = open && query.trim().length > 0;
  const hint = hintOf(status, hits, problem);
  (0, import_react33.useEffect)(() => {
    setActive(0);
  }, [hits]);
  (0, import_react33.useEffect)(() => {
    if (!open) return;
    const onDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);
  (0, import_react33.useEffect)(() => {
    const onShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onShortcut);
    return () => document.removeEventListener("keydown", onShortcut);
  }, []);
  function pick(hit) {
    onSearch?.(hit.cardId);
    navigate?.("/card/" + hit.cardId);
    setQuery("");
    setOpen(false);
  }
  function onKeyDown(event) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!showList || hits.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => (index + 1) % hits.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => (index - 1 + hits.length) % hits.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const hit = hits[active];
      if (hit) pick(hit);
    }
  }
  return /* @__PURE__ */ import_react33.default.createElement("div", { className: "search orch-gsearch", ref: wrapRef }, /* @__PURE__ */ import_react33.default.createElement("style", null, search_css_default), /* @__PURE__ */ import_react33.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react33.default.createElement(
    "input",
    {
      ref: inputRef,
      className: "input",
      type: "text",
      role: "combobox",
      "aria-label": "Глобальный поиск карточек",
      "aria-expanded": showList,
      "aria-controls": listId,
      "aria-autocomplete": "list",
      "aria-activedescendant": showList && hits[active] ? optionId(listId, active) : void 0,
      placeholder: "Поиск: k-id или текст",
      value: query,
      onChange: (event) => {
        setQuery(event.target.value);
        setOpen(true);
      },
      onFocus: () => {
        if (query.trim()) setOpen(true);
      },
      onKeyDown
    }
  ), query ? /* @__PURE__ */ import_react33.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => {
    setQuery("");
    setOpen(false);
  } }, /* @__PURE__ */ import_react33.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null, showList ? /* @__PURE__ */ import_react33.default.createElement("div", { id: listId, role: "listbox", "aria-label": "Результаты поиска", className: "gs-list" }, hint ? /* @__PURE__ */ import_react33.default.createElement("p", { className: "gs-hint" }, hint) : null, hits.map((hit, index) => /* @__PURE__ */ import_react33.default.createElement(
    "button",
    {
      key: hit.cardId,
      id: optionId(listId, index),
      type: "button",
      role: "option",
      className: "gs-item",
      "aria-selected": index === active,
      "data-card-id": hit.cardId,
      onMouseEnter: () => setActive(index),
      onClick: () => pick(hit)
    },
    /* @__PURE__ */ import_react33.default.createElement("span", null, /* @__PURE__ */ import_react33.default.createElement(Highlight, { text: hit.matchType === "id" ? hit.cardId : hit.title, query })),
    /* @__PURE__ */ import_react33.default.createElement("span", { className: "gs-meta" }, hit.matchType === "id" ? "id" : "текст", " · ", COLUMN_LABELS2[hit.column] ?? hit.column)
  ))) : null);
}

// client-src/shell.jsx
var PANEL_ID = "@local/dsh-orchestrator";
var PROJECT_NAME = "meal-provisioning";
var THEME_KEY = "panel.theme";
var TABS = Object.freeze([
  { id: "board", path: "/board", label: "Доска" },
  { id: "agents", path: "/agents", label: "Агенты" },
  { id: "releases", path: "/releases", label: "Релизы" },
  { id: "metrics", path: "/metrics", label: "Метрики" },
  { id: "journal", path: "/journal", label: "Журнал" },
  { id: "settings", path: "/settings", label: "Настройки" }
]);
var PANEL_CSS = `
@scope (.orch-panel-root) {
  :scope {
    --orch-bg: #F7F8FA;
    --orch-surface: #FFFFFF;
    --orch-surface-2: #F1F3F6;
    --orch-surface-3: #E8EBEF;
    --orch-text: #1B1F24;
    --orch-muted: #6B7280;
    --orch-dim: #5E6672;
    --orch-border: #E5E7EB;
    --orch-border-strong: #D2D7DE;
    --orch-accent: #2F6FED;
    --orch-accent-soft: #E8F0FF;
    --orch-accent-ink: #1D4FBF;
    --orch-success: #16A34A;
    --orch-warning: #D97706;
    --orch-danger: #DC2626;
    --orch-overlay: rgba(16, 24, 40, .35);
    --orch-shadow: 0 1px 2px rgba(16, 24, 40, .05), 0 4px 12px rgba(16, 24, 40, .08);
    --orch-radius: var(--dsw-radius-lg, 14px);
    --orch-radius-md: var(--dsw-radius-md, 10px);
    --orch-radius-sm: var(--dsw-radius-xs, 6px);
    --orch-focus: var(--dsw-focus-ring-color, rgba(47, 111, 237, .55));
    --orch-font: system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --orch-mono: var(--dsw-font-mono, ui-monospace, "Cascadia Code", Consolas, monospace);
    --orch-type-feat: #15803D;
    --orch-type-bug: #B91C1C;
    --orch-type-process: #1D4ED8;
    --orch-type-ci: #C2410C;
    --orch-type-docs: #4B5563;
    --orch-type-tech: #6D28D9;

    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--orch-bg);
    color: var(--orch-text);
    font: 14px/20px var(--orch-font);
    color-scheme: light;
  }

  :scope[data-theme="dark"] {
    --orch-bg: #0B0D10;
    --orch-surface: #14171C;
    --orch-surface-2: #1B1F26;
    --orch-surface-3: #232830;
    --orch-text: #E6E8EB;
    --orch-muted: #9AA3AE;
    --orch-dim: #AAB2BD;
    --orch-border: #232830;
    --orch-border-strong: #343C47;
    --orch-accent: #4C8DFF;
    --orch-accent-soft: #16233B;
    --orch-accent-ink: #8FB6FF;
    --orch-success: #4ADE80;
    --orch-warning: #FBBF24;
    --orch-danger: #F87171;
    --orch-overlay: rgba(0, 0, 0, .45);
    --orch-shadow: 0 1px 2px rgba(0, 0, 0, .28), 0 4px 12px rgba(0, 0, 0, .35);
    --orch-type-feat: #4ADE80;
    --orch-type-bug: #F87171;
    --orch-type-process: #93C5FD;
    --orch-type-ci: #FDBA74;
    --orch-type-docs: #D1D5DB;
    --orch-type-tech: #C4B5FD;
    color-scheme: dark;
  }

  *, *::before, *::after { box-sizing: border-box; }
  :focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 1px; }
  button, input, select, textarea { font: inherit; color: inherit; }

  /* ---------- шапка ---------- */
  .orch-header { flex: none; display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; background: var(--orch-surface); border-bottom: 1px solid var(--orch-border); }
  .orch-brand { display: inline-flex; align-items: center; gap: 8px; color: var(--orch-text); text-decoration: none; font-weight: 600; white-space: nowrap; }
  .orch-brand-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: var(--orch-accent-soft); color: var(--orch-accent); }
  .orch-search { display: flex; align-items: center; gap: 6px; width: 230px; min-width: 140px; height: 32px; padding: 0 8px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-bg); color: var(--orch-muted); }
  .orch-search input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--orch-text); font-size: 13px; outline: none; }
  .orch-search-clear { border: 0; background: transparent; color: var(--orch-muted); cursor: pointer; font-size: 15px; line-height: 1; padding: 0 2px; }
  .orch-tabs { display: flex; align-items: center; gap: 2px; margin: 0 auto; }
  .orch-tab { display: inline-flex; align-items: center; height: 32px; padding: 0 10px; border-radius: 8px; color: var(--orch-muted); text-decoration: none; font-size: 13px; font-weight: 500; white-space: nowrap; }
  .orch-tab:hover { background: var(--orch-surface-2); color: var(--orch-text); }
  .orch-tab[aria-current="page"] { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-header-right { display: flex; align-items: center; gap: 4px; }
  .orch-project { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 8px; border-radius: 8px; color: var(--orch-muted); font-size: 12px; white-space: nowrap; }
  .orch-icon-btn { display: inline-grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--orch-muted); cursor: pointer; font-size: 16px; }
  .orch-icon-btn:hover { background: var(--orch-surface-2); color: var(--orch-text); }
  .orch-avatar { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--orch-accent); color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; list-style: none; }
  .orch-pop { position: relative; }
  .orch-pop > summary { list-style: none; }
  .orch-pop > summary::-webkit-details-marker { display: none; }
  .orch-pop-menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 30; width: 260px; padding: 12px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-surface); box-shadow: var(--orch-shadow); display: grid; gap: 6px; }
  .orch-pop-title { margin: 0; font-weight: 600; font-size: 13px; }
  .orch-menu-item { text-align: left; border: 0; background: transparent; padding: 6px 8px; border-radius: 6px; color: var(--orch-text); font-size: 13px; cursor: pointer; }
  .orch-menu-item:hover { background: var(--orch-surface-2); }

  /* ---------- контент ---------- */
  .orch-content { flex: 1; min-height: 0; display: flex; padding: 16px; overflow: hidden; }
  .orch-content > * { flex: 1; min-width: 0; min-height: 0; }
  .orch-surface { display: flex; flex-direction: column; min-height: 0; overflow: hidden; background: var(--orch-surface); border: 1px solid var(--orch-border); border-radius: var(--orch-radius); }
  .orch-scroll { overflow: auto; padding: 16px; display: grid; gap: 12px; align-content: start; }
  .orch-surface-head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--orch-border); }
  .orch-h1 { margin: 0; font-size: 16px; line-height: 22px; }
  .orch-muted { color: var(--orch-muted); }
  .orch-mono { font-family: var(--orch-mono); font-size: 12px; }
  .orch-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

  /* ---------- состояния ---------- */
  .orch-state { display: grid; justify-items: center; gap: 6px; padding: 32px 16px; text-align: center; margin: auto; }
  .orch-state-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--orch-surface-2); color: var(--orch-muted); font-weight: 700; }
  .orch-state--error .orch-state-mark { background: color-mix(in srgb, var(--orch-danger) 14%, transparent); color: var(--orch-danger); }
  .orch-state-title { margin: 0; font-weight: 600; }
  .orch-state-text { margin: 0; color: var(--orch-muted); max-width: 560px; overflow-wrap: anywhere; font-size: 13px; }

  /* ---------- кнопки, поля ---------- */
  .orch-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-surface); color: var(--orch-text); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; text-decoration: none; }
  .orch-btn:hover:not(:disabled) { border-color: var(--orch-border-strong); background: var(--orch-surface-2); }
  .orch-btn:disabled { opacity: .55; cursor: not-allowed; }
  .orch-btn--primary { background: var(--orch-accent); border-color: var(--orch-accent); color: #fff; }
  .orch-btn--primary:hover:not(:disabled) { background: color-mix(in srgb, var(--orch-accent) 86%, #000); border-color: transparent; }
  .orch-btn--ghost { background: transparent; }
  .orch-btn--danger { color: var(--orch-danger); }
  .orch-btn--small { height: 26px; padding: 0 8px; font-size: 12px; }
  .orch-field { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--orch-muted); }
  .orch-field-label { white-space: nowrap; }
  .orch-select { height: 30px; padding: 0 8px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-surface); color: var(--orch-text); font-size: 13px; }

  /* ---------- доска ---------- */
  .orch-toolbar { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--orch-border); }
  .orch-toolbar-group { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .orch-toolbar-count { font-size: 12px; color: var(--orch-muted); font-variant-numeric: tabular-nums; }
  .orch-filter-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 12px 0; }
  .orch-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 999px; background: var(--orch-accent-soft); color: var(--orch-accent-ink); font-size: 12px; }
  .orch-chip--button { border: 0; cursor: pointer; font-family: var(--orch-font); }
  .orch-chip-x { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 13px; line-height: 1; padding: 0; }
  .orch-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .orch-board-viewport { flex: 1; min-height: 0; overflow: auto; display: flex; align-items: flex-start; gap: 12px; padding: 12px; }
  .orch-column { flex: 0 0 280px; display: flex; flex-direction: column; max-height: 100%; min-height: 120px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-column-head { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--orch-border); }
  .orch-column-title { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .02em; text-transform: uppercase; color: var(--orch-muted); }
  .orch-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 11px; font-weight: 600; }
  .orch-wip { margin-left: auto; font-size: 11px; color: var(--orch-muted); font-variant-numeric: tabular-nums; }
  .orch-wip.is-over { color: var(--orch-danger); font-weight: 600; }
  .orch-column-id { font-family: var(--orch-mono); font-size: 11px; color: var(--orch-dim); opacity: .7; }
  .orch-column-body { display: flex; flex-direction: column; gap: 8px; padding: 8px; overflow: auto; min-height: 60px; }
  .orch-column-empty { margin: 0; padding: 12px 4px; color: var(--orch-dim); font-size: 12px; text-align: center; }

  /* ---------- карточка ---------- */
  .orch-card { position: relative; display: grid; gap: 6px; width: 100%; padding: 9px 10px 9px 13px; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-surface); color: var(--orch-text); text-align: left; cursor: pointer; overflow: hidden; }
  .orch-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--orch-type-color, var(--orch-border-strong)); }
  .orch-card:hover { border-color: var(--orch-border-strong); box-shadow: var(--orch-shadow); }
  .orch-card-top { display: flex; align-items: center; gap: 6px; }
  .orch-card-id { font-family: var(--orch-mono); font-size: 11px; color: var(--orch-muted); }
  .orch-card-title { font-size: 13px; line-height: 17px; font-weight: 500; overflow-wrap: anywhere; }
  .orch-card-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--orch-muted); }
  .orch-badge { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: 5px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 10.5px; font-weight: 600; white-space: nowrap; }
  .orch-badge--priority { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-badge--ok { background: color-mix(in srgb, var(--orch-success) 14%, transparent); color: var(--orch-success); }
  .orch-badge--flow { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-status-dot { width: 8px; height: 8px; border-radius: 50%; margin-left: auto; flex: none; background: var(--orch-muted); }
  .orch-status-dot[data-status="running"], .orch-status-dot[data-status="done"] { background: var(--orch-success); }
  .orch-status-dot[data-status="blocked"] { background: var(--orch-warning); }
  .orch-status-dot[data-status="failed"] { background: var(--orch-danger); }
  .orch-type { padding: 0 5px; border-radius: 5px; background: color-mix(in srgb, var(--orch-type-color, var(--orch-muted)) 14%, transparent); color: var(--orch-type-color, var(--orch-muted)); font-weight: 600; }
  .orch-agent { font-family: var(--orch-mono); }
  .orch-tags { color: var(--orch-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .orch-tags--drawer { margin: 0; white-space: normal; }
  [data-type="feat"] { --orch-type-color: var(--orch-type-feat); }
  [data-type="bug"] { --orch-type-color: var(--orch-type-bug); }
  [data-type="process"] { --orch-type-color: var(--orch-type-process); }
  [data-type="ci"] { --orch-type-color: var(--orch-type-ci); }
  [data-type="docs"] { --orch-type-color: var(--orch-type-docs); }
  [data-type="tech"] { --orch-type-color: var(--orch-type-tech); }

  /* ---------- drawer ---------- */
  .orch-drawer-layer { position: absolute; inset: 0; z-index: 40; display: flex; justify-content: flex-end; background: var(--orch-overlay); }
  .orch-drawer { display: flex; flex-direction: column; width: min(560px, 94%); height: 100%; background: var(--orch-surface); border-left: 1px solid var(--orch-border); box-shadow: -12px 0 40px rgba(16, 24, 40, .18); animation: orch-slide-in 220ms cubic-bezier(.22, .61, .36, 1); }
  :scope[data-theme="dark"] .orch-drawer { box-shadow: -16px 0 48px rgba(0, 0, 0, .5); }
  @keyframes orch-slide-in { from { transform: translateX(24px); opacity: .6; } to { transform: none; opacity: 1; } }
  .orch-drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--orch-border); }
  .orch-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 14px; display: grid; gap: 16px; align-content: start; }
  .orch-drawer-title-row { display: flex; align-items: flex-start; gap: 8px; }
  .orch-drawer-title { flex: 1; margin: 0; font-size: 17px; line-height: 24px; overflow-wrap: anywhere; }
  .orch-drawer-title:focus { outline: none; }
  .orch-status { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
  .orch-status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .orch-status[data-status="running"], .orch-status[data-status="done"] { color: var(--orch-success); }
  .orch-status[data-status="blocked"] { color: var(--orch-warning); }
  .orch-status[data-status="failed"] { color: var(--orch-danger); }

  /* ---------- секции карточки ---------- */
  .orch-section { display: grid; gap: 8px; }
  .orch-section-title { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--orch-muted); }
  .orch-meta { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px 12px; margin: 0; }
  .orch-meta div { display: grid; gap: 1px; min-width: 0; }
  .orch-meta dt { font-size: 11px; color: var(--orch-dim); }
  .orch-meta dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
  .orch-note { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .orch-move { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 8px; }
  .orch-check { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--orch-muted); }
  .orch-alert { margin: 0; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--orch-danger) 12%, transparent); color: var(--orch-danger); font-size: 12px; }
  .orch-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .orch-flow-line { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 12px; }
  .orch-flow-group { display: inline-flex; gap: 4px; }
  .orch-comments { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .orch-comment { display: grid; gap: 4px; padding: 8px 10px; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-bg); }
  .orch-comment-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 11px; }
  .orch-comment-author { font-weight: 600; }
  .orch-comment-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
  .orch-composer { display: grid; gap: 6px; margin-top: 8px; }
  .orch-textarea { width: 100%; min-height: 64px; padding: 8px 10px; resize: vertical; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-surface); color: var(--orch-text); font: 13px/18px var(--orch-font); }
  .orch-composer-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .orch-attachments { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .orch-attachment { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 10px; border: 1px solid var(--orch-border); border-radius: 8px; font-size: 12px; }
  .orch-attachment-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orch-accent); }
  .orch-attach-label { justify-self: start; }
  .orch-events { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; max-height: 220px; overflow: auto; font-size: 12px; }
  .orch-event { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; padding: 2px 0; border-bottom: 1px dashed var(--orch-border); }

  /* ---------- метрики ---------- */
  .orch-kpi-row { display: flex; flex-wrap: wrap; gap: 12px; padding: 16px; }
  .orch-metric { display: grid; gap: 2px; min-width: 140px; padding: 10px 14px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-metric-value { font-size: 22px; line-height: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .orch-metric-label { font-size: 11px; color: var(--orch-muted); text-transform: uppercase; letter-spacing: .04em; }
  .orch-metric-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; padding: 0 16px 16px; }
  .orch-metric-block { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-bars { display: grid; gap: 5px; margin: 0; }
  .orch-bar-row { display: grid; grid-template-columns: minmax(80px, 140px) 1fr 32px; gap: 8px; align-items: center; }
  .orch-bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--orch-mono); font-size: 11px; color: var(--orch-muted); }
  .orch-bar-track { height: 6px; border-radius: 999px; background: var(--orch-surface-2); overflow: hidden; }
  .orch-bar-fill { display: block; height: 100%; width: var(--orch-bar, 0%); border-radius: inherit; background: var(--orch-accent); }
  .orch-bar-value { text-align: right; font-size: 11px; font-variant-numeric: tabular-nums; }

  /* ---------- журнал ---------- */
  .orch-filter-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--orch-border); }
  .orch-journal { display: grid; }
  .orch-journal-row { display: grid; grid-template-columns: 110px 130px 80px 1fr; gap: 8px; align-items: baseline; padding: 6px 16px; border-bottom: 1px solid var(--orch-border); font-size: 12px; }
  .orch-journal-row:nth-child(even) { background: var(--orch-bg); }
  .orch-journal-head { color: var(--orch-muted); font-weight: 600; }

  /* ---------- настройки и Соул ---------- */
  .orch-split { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; min-height: 0; }
  .orch-settings-list { display: grid; gap: 2px; margin: 0; }
  .orch-setting { display: grid; grid-template-columns: minmax(160px, 1fr) minmax(0, 1fr); gap: 8px; padding: 4px 0; border-bottom: 1px dashed var(--orch-border); }
  .orch-setting dt { color: var(--orch-muted); overflow-wrap: anywhere; }
  .orch-setting dd { margin: 0; overflow-wrap: anywhere; }
  .orch-soul { margin: 0; padding: 10px; max-height: 240px; overflow: auto; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-bg); font: 12px/17px var(--orch-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
  .orch-list { margin: 0; padding-left: 18px; display: grid; gap: 4px; font-size: 13px; }

  /* ---------- адаптив ---------- */
  @media (max-width: 1100px) { .orch-project-name { display: none; } }
  @media (max-width: 900px) {
    .orch-search { width: 160px; }
    .orch-brand-name { display: none; }
    .orch-split { grid-template-columns: 1fr; }
    .orch-journal-row { grid-template-columns: 90px 1fr; }
    .orch-journal-row > :nth-child(3) { display: none; }
  }
}

/* ============================================================
   S1 · каркас и шапка 1:1 из provisions/orchestrator-panel-app
   (tokens.css, база app.css, components.css, panel.css)
   ============================================================ */
@scope (.orch-panel-root) {
/* ---------- токены: styles/tokens.css ---------- */
:scope {
  color-scheme: light;

  /* Поверхности и текст */
  --bg: #F7F8FA;
  --surface: #FFFFFF;
  --surface-2: #F1F3F6;
  --text: #1B1F24;
  --text-muted: #6B7280;
  --text-dim: #5E6672;
  --border: #E5E7EB;
  --border-strong: #D2D7DE;

  /* Акцент */
  --accent: #2F6FED;
  --accent-soft: #E8F0FF;
  --accent-ink: #1D4FBF;
  --accent-fill: #2F6FED;
  --accent-fill-hover: #2A63D4;
  --accent-contrast: #FFFFFF;

  /* Семантика */
  --success: #16A34A;
  --warning: #D97706;
  --danger: #DC2626;
  --success-soft: #DCFCE7;
  --warning-soft: #FEF3C7;
  --danger-soft: #FEE2E2;
  --success-ink: #166534;
  --warning-ink: #92400E;
  --danger-ink: #991B1B;
  --danger-fill: #DC2626;
  --danger-fill-hover: #B91C1C;
  --danger-contrast: #FFFFFF;

  /* Статусы (иконка, не фон) */
  --st-running: var(--success);
  --st-suspended: var(--text-muted);
  --st-blocked: var(--warning);
  --st-waiting: var(--text-muted);
  --st-done: var(--success);
  --st-failed: var(--danger);

  /* Типы карточек: полоска, фон чипа, текст чипа */
  --type-feat-strip: #86EFAC;
  --type-feat-bg: #DCFCE7;
  --type-feat-ink: #166534;
  --type-bug-strip: #FCA5A5;
  --type-bug-bg: #FEE2E2;
  --type-bug-ink: #991B1B;
  --type-process-strip: #93C5FD;
  --type-process-bg: #DBEAFE;
  --type-process-ink: #1E40AF;
  --type-ci-strip: #FDBA74;
  --type-ci-bg: #FFEDD5;
  --type-ci-ink: #9A3412;
  --type-docs-strip: #D1D5DB;
  --type-docs-bg: #F3F4F6;
  --type-docs-ink: #374151;
  --type-tech-strip: #C4B5FD;
  --type-tech-bg: #EDE9FE;
  --type-tech-ink: #5B21B6;

  /* Критичность */
  --crit-p0: #DC2626;
  --crit-p1: #D97706;
  --crit-p2: #EAB308;
  --crit-p3: #9CA3AF;

  /* Обводка эпика (2 px, alpha .8) */
  --epic-mint: rgba(167, 243, 208, 0.8);
  --epic-blue: rgba(191, 219, 254, 0.8);
  --epic-yellow: rgba(253, 230, 138, 0.8);
  --epic-pink: rgba(251, 207, 232, 0.8);
  --epic-violet: rgba(221, 214, 254, 0.8);
  --epic-orange: rgba(254, 215, 170, 0.8);

  /* Слои и тени */
  --col-bg: var(--bg);
  --overlay: rgba(0, 0, 0, 0.35);
  --tooltip-bg: #111827;
  --tooltip-fg: #F9FAFB;
  --switch-knob: #FFFFFF;
  --shadow-sm: 0 1px 2px rgba(16, 24, 40, 0.05);
  --shadow-md: 0 4px 12px rgba(16, 24, 40, 0.08);
  --shadow-lg: 0 12px 32px rgba(16, 24, 40, 0.16);
  --shadow-toast: 0 8px 24px rgba(0, 0, 0, 0.18);
  --shadow-drawer: -12px 0 40px rgba(16, 24, 40, 0.18);
  --shadow-modal: 0 24px 64px rgba(16, 24, 40, 0.24);
  --focus-ring: 0 0 0 3px rgba(47, 111, 237, 0.22);

  /* Типографика */
  --font-sans: system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --font-mono: ui-monospace, "Cascadia Code", "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --fs-h1: 20px;
  --lh-h1: 28px;
  --fs-h2: 16px;
  --lh-h2: 24px;
  --fs-body: 14px;
  --lh-body: 20px;
  --fs-small: 12px;
  --lh-small: 16px;
  --fs-micro: 12px;
  --lh-micro: 16px;
  --fs-mono: 13px;
  --lh-mono: 18px;

  /* Сетка и радиусы */
  --s1: 4px;
  --s2: 8px;
  --s3: 12px;
  --s4: 16px;
  --s5: 24px;
  --s6: 32px;
  --r-icon: 8px;
  --r-chip: 6px;
  --r-card: 10px;
  --r-panel: 14px;
  --r-drawer: 20px;
  --r-pill: 999px;

  /* Движение */
  --dur-fast: 120ms;
  --dur-switch: 200ms;
  --dur-card: 220ms;
  --dur-stack: 260ms;
  --dur-drawer: 260ms;
  --dur-backdrop: 180ms;
  --dur-toast: 200ms;
  --ease-out: cubic-bezier(0.22, 0.61, 0.36, 1);
  --ease-drawer: cubic-bezier(0.2, 0.9, 0.3, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --dur-pulse: 1.6s;
  --dur-breathe: 2s;
  --dur-sway: 1.2s;
}

:scope[data-theme="dark"] {
  color-scheme: dark;

  --bg: #0B0D10;
  --surface: #14171C;
  --surface-2: #1B1F26;
  --text: #E6E8EB;
  --text-muted: #9AA3AE;
  --text-dim: #AAB2BD;
  --border: #232830;
  --border-strong: #343C47;

  --accent: #4C8DFF;
  --accent-soft: #16233B;
  --accent-ink: #8FB6FF;
  --accent-fill: #2F6FED;
  --accent-fill-hover: #2A63D4;
  --accent-contrast: #FFFFFF;

  --success: #4ADE80;
  --warning: #FBBF24;
  --danger: #F87171;
  --success-soft: rgba(74, 222, 128, 0.12);
  --warning-soft: rgba(251, 191, 36, 0.12);
  --danger-soft: rgba(248, 113, 113, 0.12);
  --success-ink: #86EFAC;
  --warning-ink: #FCD34D;
  --danger-ink: #FCA5A5;
  --danger-fill: #DC2626;
  --danger-fill-hover: #B91C1C;
  --danger-contrast: #FFFFFF;

  --st-running: var(--success);
  --st-suspended: var(--text-muted);
  --st-blocked: var(--warning);
  --st-waiting: var(--text-muted);
  --st-done: var(--success);
  --st-failed: var(--danger);

  --type-feat-strip: rgba(134, 239, 172, 0.35);
  --type-feat-bg: rgba(134, 239, 172, 0.14);
  --type-feat-ink: #86EFAC;
  --type-bug-strip: rgba(252, 165, 165, 0.35);
  --type-bug-bg: rgba(252, 165, 165, 0.12);
  --type-bug-ink: #FCA5A5;
  --type-process-strip: rgba(147, 197, 253, 0.35);
  --type-process-bg: rgba(147, 197, 253, 0.14);
  --type-process-ink: #93C5FD;
  --type-ci-strip: rgba(253, 186, 116, 0.35);
  --type-ci-bg: rgba(253, 186, 116, 0.14);
  --type-ci-ink: #FDBA74;
  --type-docs-strip: rgba(209, 213, 219, 0.35);
  --type-docs-bg: rgba(209, 213, 219, 0.12);
  --type-docs-ink: #D1D5DB;
  --type-tech-strip: rgba(196, 181, 253, 0.35);
  --type-tech-bg: rgba(196, 181, 253, 0.14);
  --type-tech-ink: #C4B5FD;

  --col-bg: var(--bg);
  --overlay: rgba(0, 0, 0, 0.45);
  --tooltip-bg: #111827;
  --tooltip-fg: #F9FAFB;
  --switch-knob: #F4F6F9;
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.28);
  --shadow-md: 0 4px 12px rgba(0, 0, 0, 0.35);
  --shadow-lg: 0 12px 32px rgba(0, 0, 0, 0.55);
  --shadow-toast: 0 8px 24px rgba(0, 0, 0, 0.45);
  --shadow-drawer: -16px 0 48px rgba(0, 0, 0, 0.5);
  --shadow-modal: 0 24px 64px rgba(0, 0, 0, 0.6);
  --focus-ring: 0 0 0 3px rgba(76, 141, 255, 0.28);
}

/* ---------- база: app.css (reset, типографика, ссылки) ---------- */
:scope {
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--text);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

h1,
h2,
h3,
h4,
p,
figure {
  margin: 0;
}

ol,
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

a {
  color: inherit;
  text-decoration: none;
}

button {
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

input,
select,
textarea {
  font: inherit;
  color: inherit;
}

img,
svg {
  display: block;
}

table {
  width: 100%;
  border-collapse: collapse;
}

::selection {
  background: var(--accent-soft);
  color: var(--text);
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.sr-only {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.mono {
  font-family: var(--font-mono);
  font-size: var(--fs-mono);
  line-height: var(--lh-mono);
}

.num {
  font-variant-numeric: tabular-nums;
}

.muted {
  color: var(--text-muted);
}

.eyebrow {
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-dim);
}

.link {
  color: var(--accent-ink);
  font-weight: 500;
  text-decoration: none;
}

.link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

/* ---------- каркас: app.css (.panel-full, .content-wrap, .surface-panel) ---------- */
/* Каркас и поверхности */

.panel-full {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100vh;
  min-width: 1024px;
  min-height: 720px;
  overflow: hidden;
  background: var(--bg);
}

.content-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: var(--s4);
}

.surface-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-panel);
}

/* Слот вкладки занимает всю контентную область каркаса. */
.shell-main > * {
  flex: 1;
  min-height: 0;
}

/* ---------- иконки: маски app.css ---------- */
:scope {
  --ic-search: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M20 20l-3.2-3.2'/%3E%3C/svg%3E");
  --ic-bell: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 8a6 6 0 0 0-12 0c0 6-2.5 6.5-2.5 8.5h17C20.5 14.5 18 14 18 8z'/%3E%3Cpath d='M10 20a2 2 0 0 0 4 0'/%3E%3C/svg%3E");
  --ic-chev-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");
  --ic-sliders: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 7h9M17 7h3M4 17h3M11 17h9'/%3E%3Ccircle cx='15' cy='7' r='2'/%3E%3Ccircle cx='7' cy='17' r='2'/%3E%3C/svg%3E");
  --ic-folder: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z'/%3E%3C/svg%3E");
  --ic-panel-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Cpath d='M15 4v16'/%3E%3C/svg%3E");

}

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

.i-search { --icon: var(--ic-search); }
.i-bell { --icon: var(--ic-bell); }
.i-chev-down { --icon: var(--ic-chev-down); }
.i-x { --icon: var(--ic-x); }
.i-sliders { --icon: var(--ic-sliders); }
.i-folder { --icon: var(--ic-folder); }
.i-panel-right { --icon: var(--ic-panel-right); }


/* ---------- контролы: app.css (.btn-icon, .input, .search, .tip) ---------- */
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
  transition:
    background var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.btn-icon .i {
  --sz: 16px;
}

.btn-icon:hover {
  background: var(--surface-2);
  color: var(--text);
}

.btn-icon:active {
  transform: scale(0.92);
}

.input {
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  color: var(--text);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.input::placeholder {
  color: var(--text-muted);
  opacity: 1;
}

.input:hover {
  border-color: var(--border-strong);
}

.input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.search > .i-search {
  position: absolute;
  left: 9px;
  --sz: 14px;
  color: var(--text-muted);
  pointer-events: none;
}

.search .input {
  padding-left: 29px;
  padding-right: 8px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
}

.search .input:not(:placeholder-shown) {
  padding-right: 28px;
}

.search .input::-webkit-search-cancel-button {
  display: none;
}

.search-clear {
  position: absolute;
  right: 2px;
  display: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--r-icon);
  color: var(--text-muted);
}

.search-clear:hover {
  background: var(--surface-2);
  color: var(--text);
}

.search .input:not(:placeholder-shown) + .search-clear {
  display: grid;
}

/* Уведомления, тултипы */

.tip {
  position: relative;
}

.tip::after {
  content: attr(data-tip);
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  z-index: 80;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--tooltip-bg);
  color: var(--tooltip-fg);
  font-size: var(--fs-small);
  line-height: 16px;
  font-weight: 400;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, 2px);
  transition:
    opacity var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.tip::before {
  content: "";
  position: absolute;
  left: 50%;
  bottom: calc(100% + 4px);
  z-index: 81;
  width: 0;
  height: 0;
  border: 4px solid transparent;
  border-top-color: var(--tooltip-bg);
  opacity: 0;
  pointer-events: none;
  transform: translateX(-50%);
  transition: opacity var(--dur-fast) var(--ease-out);
}

.tip:hover::after,
.tip:hover::before,
.tip:focus-visible::after,
.tip:focus-visible::before {
  opacity: 1;
  transform: translate(-50%, 0);
}

/* ---------- шапка: components.css (.app-header) ---------- */
/* app-header.html */

  .app-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 16px;
    flex: none;
    height: 56px;
    padding: 0 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }
  .app-header .app-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    justify-self: start;
    min-width: 0;
    border-radius: 8px;
  }
  .app-header .app-brand-mark {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  .app-header .app-brand-mark svg {
    width: 18px;
    height: 18px;
  }
  .app-header .app-brand-name {
    color: var(--text);
    font-size: var(--fs-h2);
    line-height: var(--lh-h2);
    font-weight: 600;
    white-space: nowrap;
  }
  .app-header .app-tabs {
    display: flex;
    align-items: stretch;
    align-self: stretch;
    gap: 4px;
    height: 56px;
  }
  .app-header .app-tab {
    display: inline-flex;
    align-items: center;
    height: 56px;
    margin-bottom: -1px;
    padding: 0 12px;
    border-bottom: 2px solid transparent;
    color: var(--text-muted);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
    white-space: nowrap;
    transition:
    color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
  }
  .app-header .app-tab:hover {
    color: var(--text);
  }
  .app-header .app-tabs[data-active="board"] .t-board,
  .app-header .app-tabs[data-active="agents"] .t-agents,
  .app-header .app-tabs[data-active="releases"] .t-releases,
  .app-header .app-tabs[data-active="metrics"] .t-metrics,
  .app-header .app-tabs[data-active="journal"] .t-journal,
  .app-header .app-tabs[data-active="settings"] .t-settings {
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }
  .app-header .app-header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    justify-self: end;
    min-width: 0;
  }
  .app-header .app-project {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    max-width: 220px;
    min-width: 0;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--surface);
    color: var(--text);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    transition:
    background var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
  }
  .app-header .app-project:hover {
    border-color: var(--border-strong);
    background: var(--surface-2);
  }
  .app-header .app-project .i-folder {
    --sz: 14px;
    color: var(--text-muted);
  }
  .app-header .app-project .i-chev-down {
    --sz: 12px;
    color: var(--text-muted);
  }
  .app-header .app-project-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 500;
  }
  .app-header .app-bell {
    position: relative;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: var(--r-icon);
    color: var(--text-muted);
    transition:
    background var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out);
  }
  .app-header .app-bell:hover {
    background: var(--surface-2);
    color: var(--text);
  }
  .app-header .app-bell .i-bell {
    --sz: 18px;
  }
  .app-header .app-bell-count {
    position: absolute;
    top: -4px;
    right: -4px;
    display: grid;
    place-items: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border: 2px solid var(--surface);
    border-radius: var(--r-pill);
    background: var(--accent-fill);
    color: var(--accent-contrast);
    font-size: var(--fs-micro);
    line-height: 1;
    font-weight: 600;
  }
  .app-header .app-avatar {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    flex: none;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-size: var(--fs-micro);
    line-height: 1;
    font-weight: 600;
  }
  .app-header .app-avatar:hover {
    border-color: var(--border-strong);
  }
  .app-header .app-profile {
    position: relative;
  }
  .app-header .app-profile > summary {
    list-style: none;
    cursor: pointer;
  }
  .app-header .app-profile > summary::-webkit-details-marker {
    display: none;
  }
  .app-header .app-profile[open] > summary {
    border-color: var(--border-strong);
    box-shadow: var(--focus-ring);
  }
  .app-header .app-profile-menu {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 60;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 248px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }
  .app-header .app-profile:not([open]) .app-profile-menu {
    display: none;
  }
  .app-header .app-profile-id {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;
    padding: 2px 4px 10px;
    border-bottom: 1px solid var(--border);
  }
  .app-header .app-profile-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .app-header .app-profile-meta strong {
    color: var(--text);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    font-weight: 600;
  }
  .app-header .app-profile-meta span {
    overflow: hidden;
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .app-header .app-profile-link {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 0 8px;
    border-radius: var(--r-icon);
    color: var(--text);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
  .app-header .app-profile-link:hover {
    background: var(--surface-2);
  }
  .app-header .app-profile-link .i {
    --sz: 16px;
    color: var(--text-muted);
  }
  .app-header .app-profile-foot {
    margin-top: 4px;
    padding: 8px 8px 2px;
    border-top: 1px solid var(--border);
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
  }

/* ---------- кнопки шапки: app.css ---------- */


/* ---------- уведомления: app.css (.notif-center) ---------- */
/* Лента уведомлений (центр) */

.notif-center {
  width: 360px;
  max-width: 100%;
  overflow: hidden;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-panel);
  box-shadow: var(--shadow-toast);
}

.notif-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 44px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--border);
}

.notif-title {
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  font-weight: 600;
}

.notif-readall {
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 8px;
  border-radius: var(--r-icon);
  color: var(--accent-ink);
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  transition: background var(--dur-fast) var(--ease-out);
}

.notif-readall:hover {
  background: var(--accent-soft);
}

.notif-list {
  display: flex;
  flex-direction: column;
  padding: 4px;
}

.notif-item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--r-card);
  transition: background var(--dur-fast) var(--ease-out);
}

.notif-item:hover {
  background: var(--bg);
}

.notif-icon {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--text-muted);
}

.notif-icon .i {
  --sz: 14px;
}

.notif-icon.is-danger { background: var(--danger-soft); color: var(--danger); }
.notif-icon.is-warning { background: var(--warning-soft); color: var(--warning); }
.notif-icon.is-success { background: var(--success-soft); color: var(--success); }
.notif-icon.is-accent { background: var(--accent-soft); color: var(--accent-ink); }

.notif-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding-right: 12px;
}

.notif-text {
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  color: var(--text);
}

.notif-time {
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  color: var(--text-muted);
}

.notif-dot {
  position: absolute;
  top: 14px;
  right: 10px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}
}
`;
function installPanelStyles(doc = globalThis.document) {
  if (!doc?.head) return () => {
  };
  const existing = doc.querySelector('style[data-dsh-plugin="' + PANEL_ID + '"]');
  if (existing) return () => {
  };
  const style = doc.createElement("style");
  style.setAttribute("data-dsh-plugin", PANEL_ID);
  style.textContent = PANEL_CSS;
  doc.head.appendChild(style);
  return () => style.remove();
}
function currentPath(location = globalThis.location) {
  const path2 = String(location?.hash ?? "").replace(/^#/, "");
  return path2.startsWith("/") ? path2 : "/board";
}
function useRoute() {
  const [path2, setPath] = (0, import_react35.useState)(() => currentPath());
  (0, import_react35.useEffect)(() => {
    const onChange = () => setPath(currentPath());
    globalThis.addEventListener?.("hashchange", onChange);
    return () => globalThis.removeEventListener?.("hashchange", onChange);
  }, []);
  const navigate = (0, import_react35.useCallback)((next) => {
    if (globalThis.location) globalThis.location.hash = next;
    setPath(next);
  }, []);
  return [path2, navigate];
}
function cardIdFromPath(path2) {
  const match = /^\/card\/([^/]+)$/.exec(path2);
  return match ? match[1] : null;
}
function storedThemeChoice() {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
  }
  return "light";
}
function systemTheme() {
  return globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function usePanelTheme() {
  const [choice, setChoice] = (0, import_react35.useState)(storedThemeChoice);
  const [system, setSystem] = (0, import_react35.useState)(systemTheme);
  (0, import_react35.useEffect)(() => {
    const media = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const onChange = () => setSystem(media.matches ? "dark" : "light");
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);
  (0, import_react35.useEffect)(() => {
    try {
      globalThis.localStorage?.setItem(THEME_KEY, choice);
    } catch {
    }
  }, [choice]);
  const cycle = (0, import_react35.useCallback)(() => {
    setChoice((current) => current === "light" ? "dark" : current === "dark" ? "system" : "light");
  }, []);
  return { choice, resolved: choice === "system" ? system : choice, cycle };
}
function activeTab(path2) {
  if (path2.startsWith("/agents")) return "agents";
  if (path2.startsWith("/releases")) return "releases";
  if (path2.startsWith("/metrics")) return "metrics";
  if (path2.startsWith("/journal")) return "journal";
  if (path2.startsWith("/settings")) return "settings";
  return "board";
}
function PanelLink({ to, navigate, children, ...rest }) {
  return /* @__PURE__ */ import_react34.default.createElement("a", { href: "#" + to, ...rest, onClick: (event) => {
    event.preventDefault();
    navigate(to);
  } }, children);
}
function BrandMark() {
  return /* @__PURE__ */ import_react34.default.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react34.default.createElement("circle", { cx: "12", cy: "12", r: "2.4" }), /* @__PURE__ */ import_react34.default.createElement("circle", { cx: "5", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react34.default.createElement("circle", { cx: "19", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react34.default.createElement("circle", { cx: "5", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react34.default.createElement("circle", { cx: "19", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react34.default.createElement("path", { d: "M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" }));
}
var HINT_STYLE = { margin: 0, padding: "8px 14px", color: "var(--text-muted)", fontSize: "var(--fs-small)", lineHeight: "var(--lh-small)" };
function NotificationCenter() {
  const [open, setOpen] = (0, import_react35.useState)(false);
  const wrapRef = (0, import_react35.useRef)(null);
  (0, import_react35.useEffect)(() => {
    if (!open) return;
    const onDown = (event) => {
      if (!wrapRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return /* @__PURE__ */ import_react34.default.createElement("div", { ref: wrapRef, style: { position: "relative" } }, /* @__PURE__ */ import_react34.default.createElement(
    "button",
    {
      className: "app-bell",
      type: "button",
      "aria-label": "Уведомления, 0 непрочитанных",
      "aria-expanded": open,
      onClick: () => setOpen((value) => !value)
    },
    /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-bell", "aria-hidden": "true" })
  ), open ? /* @__PURE__ */ import_react34.default.createElement("div", { className: "notif-center", style: { position: "absolute", top: "calc(100% + 8px)", right: 0, zIndex: 100 } }, /* @__PURE__ */ import_react34.default.createElement("div", { className: "notif-head" }, /* @__PURE__ */ import_react34.default.createElement("span", { className: "notif-title" }, "Уведомления"), /* @__PURE__ */ import_react34.default.createElement("button", { className: "notif-readall", type: "button", disabled: true }, "Прочитать все")), /* @__PURE__ */ import_react34.default.createElement("div", { className: "notif-list" }, /* @__PURE__ */ import_react34.default.createElement("p", { style: HINT_STYLE }, "Уведомлений нет"))) : null);
}
function ShellHeader({ path: path2, navigate, theme, transport, onSearch }) {
  const active = activeTab(path2);
  const themeLabel = theme.choice === "system" ? "системная" : theme.choice === "light" ? "светлая" : "тёмная";
  return /* @__PURE__ */ import_react34.default.createElement("header", { className: "app-header" }, /* @__PURE__ */ import_react34.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 12, minWidth: 0 } }, /* @__PURE__ */ import_react34.default.createElement(PanelLink, { className: "app-brand", to: "/board", navigate, "aria-label": "Оркестратор — доска" }, /* @__PURE__ */ import_react34.default.createElement("span", { className: "app-brand-mark", "aria-hidden": "true" }, /* @__PURE__ */ import_react34.default.createElement(BrandMark, null)), /* @__PURE__ */ import_react34.default.createElement("span", { className: "app-brand-name" }, "Оркестратор")), /* @__PURE__ */ import_react34.default.createElement(GlobalSearch, { transport, navigate, onSearch })), /* @__PURE__ */ import_react34.default.createElement("nav", { className: "app-tabs", "data-active": active, "aria-label": "Разделы оркестратора" }, TABS.map((tab) => /* @__PURE__ */ import_react34.default.createElement(PanelLink, { key: tab.id, className: "app-tab t-" + tab.id, to: tab.path, navigate }, tab.label))), /* @__PURE__ */ import_react34.default.createElement("div", { className: "app-header-right" }, /* @__PURE__ */ import_react34.default.createElement("button", { className: "app-project", type: "button", "aria-label": "Проект: " + PROJECT_NAME }, /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-folder", "aria-hidden": "true" }), /* @__PURE__ */ import_react34.default.createElement("span", { className: "app-project-name" }, PROJECT_NAME), /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })), /* @__PURE__ */ import_react34.default.createElement(
    "button",
    {
      className: "btn-icon tip",
      type: "button",
      "data-tip": "Тема: " + themeLabel,
      "aria-label": "Переключить тему (сейчас " + themeLabel + ")",
      onClick: theme.cycle
    },
    /* @__PURE__ */ import_react34.default.createElement("i", { className: "i " + (theme.resolved === "dark" ? "i-moon" : "i-sun"), "aria-hidden": "true" })
  ), /* @__PURE__ */ import_react34.default.createElement(PanelLink, { className: "btn-icon tip", to: "/sidebar", navigate, "data-tip": "Боковая панель S7", "aria-label": "Боковая панель" }, /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-panel-right", "aria-hidden": "true" })), /* @__PURE__ */ import_react34.default.createElement(NotificationCenter, null), /* @__PURE__ */ import_react34.default.createElement("details", { className: "app-profile" }, /* @__PURE__ */ import_react34.default.createElement("summary", { className: "app-avatar", "aria-label": "Профиль — DD" }, "DD"), /* @__PURE__ */ import_react34.default.createElement("div", { className: "app-profile-menu" }, /* @__PURE__ */ import_react34.default.createElement("div", { className: "app-profile-id" }, /* @__PURE__ */ import_react34.default.createElement("span", { className: "app-avatar", "aria-hidden": "true" }, "DD"), /* @__PURE__ */ import_react34.default.createElement("span", { className: "app-profile-meta" }, /* @__PURE__ */ import_react34.default.createElement("strong", null, "Владелец"), /* @__PURE__ */ import_react34.default.createElement("span", null, "DD · ", PROJECT_NAME))), /* @__PURE__ */ import_react34.default.createElement(PanelLink, { className: "app-profile-link", to: "/settings", navigate }, /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-sliders", "aria-hidden": "true" }), "Настройки оркестратора"), /* @__PURE__ */ import_react34.default.createElement(PanelLink, { className: "app-profile-link", to: "/notifications", navigate }, /* @__PURE__ */ import_react34.default.createElement("i", { className: "i i-bell", "aria-hidden": "true" }), "Уведомления"), /* @__PURE__ */ import_react34.default.createElement("p", { className: "app-profile-foot" }, "Версия 1.0 · локальный режим")))));
}
function PendingView({ tab }) {
  return /* @__PURE__ */ import_react34.default.createElement("section", { className: "surface-panel", "aria-label": tab.label }, /* @__PURE__ */ import_react34.default.createElement(
    StateView2,
    {
      kind: "empty",
      title: "Раздел «" + tab.label + "» ещё не перенесён",
      text: "Экран переносится отдельной карточкой из макета provisions/orchestrator-panel-app."
    }
  ));
}
function RouteContent({ path: path2, transport, search, onSearch }) {
  if (cardIdFromPath(path2) || path2 === "/board" || path2.startsWith("/board/")) {
    return /* @__PURE__ */ import_react34.default.createElement(BoardView, { transport, search, onSearch });
  }
  if (path2 === "/metrics/experiments") {
    return /* @__PURE__ */ import_react34.default.createElement(Component2, { transport });
  }
  if (path2 === "/agents" || path2.startsWith("/agents/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component11, { transport });
  }
  if (path2 === "/new-card" || path2.startsWith("/new-card/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component12, { transport });
  }
  if (path2 === "/tick-report" || path2.startsWith("/tick-report/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component13, { transport });
  }
  if (path2 === "/model-wizard" || path2.startsWith("/model-wizard/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component14, { transport });
  }
  if (path2 === "/settings/experiments") {
    return /* @__PURE__ */ import_react34.default.createElement(settingsComponent, { transport });
  }
  if (path2 === "/metrics" || path2.startsWith("/metrics/")) {
    return /* @__PURE__ */ import_react34.default.createElement(MetricsScreen, { transport });
  }
  if (path2 === "/journal" || path2.startsWith("/journal/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component3, { transport });
  }
  if (path2 === "/sidebar" || path2.startsWith("/sidebar/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component4, { transport });
  }
  if (path2 === "/notifications" || path2.startsWith("/notifications/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component8, { transport });
  }
  if (path2 === "/epic" || path2.startsWith("/epic/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component, { transport });
  }
  if (path2 === "/review-queue" || path2.startsWith("/review-queue/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component9, { transport });
  }
  if (path2 === "/releases" || path2.startsWith("/releases/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component10, { transport });
  }
  if (path2 === "/settings/soul/history") {
    return /* @__PURE__ */ import_react34.default.createElement(historyComponent, { transport });
  }
  if (path2 === "/settings/soul") {
    return /* @__PURE__ */ import_react34.default.createElement(Component7, { transport });
  }
  if (path2 === "/settings" || path2.startsWith("/settings/")) {
    return /* @__PURE__ */ import_react34.default.createElement(Component6, { transport, route: path2 });
  }
  const tab = TABS.find((item) => path2 === item.path || path2.startsWith(item.path + "/"));
  return /* @__PURE__ */ import_react34.default.createElement(PendingView, { tab: tab ?? TABS[0] });
}
function SidebarView({ size = 16 }) {
  return /* @__PURE__ */ import_react34.default.createElement("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" }, /* @__PURE__ */ import_react34.default.createElement("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.5" }), /* @__PURE__ */ import_react34.default.createElement("path", { d: "M2 6h12M6 6v7.5M10 6v7.5" }));
}
function AppShell({ transport: provided, initialSearch = "" }) {
  const transport = (0, import_react35.useMemo)(() => provided ?? createTransport(), [provided]);
  const [path2, navigate] = useRoute();
  const [search, setSearchState] = (0, import_react35.useState)(() => initialSearch || readUiPrefs().boardSearch);
  const setSearch = (0, import_react35.useCallback)((value) => {
    setSearchState(value);
    updateUiPrefs((prefs) => ({ ...prefs, boardSearch: typeof value === "string" ? value : "" }));
  }, []);
  const theme = usePanelTheme();
  const cardId = cardIdFromPath(path2);
  return /* @__PURE__ */ import_react34.default.createElement("div", { className: "orch-panel-root", "data-dsh-panel": "orchestrator", "data-theme": theme.resolved }, /* @__PURE__ */ import_react34.default.createElement("div", { className: "panel-full app-shell" }, /* @__PURE__ */ import_react34.default.createElement(ShellHeader, { path: path2, navigate, theme, transport, onSearch: setSearch }), /* @__PURE__ */ import_react34.default.createElement("main", { className: "content-wrap shell-main" }, /* @__PURE__ */ import_react34.default.createElement(RouteContent, { path: path2, transport, search, onSearch: setSearch })), cardId ? /* @__PURE__ */ import_react34.default.createElement(
    CardDrawer,
    {
      cardId,
      transport,
      onClose: () => navigate("/board"),
      onOpenCard: (id) => navigate("/card/" + id)
    }
  ) : null));
}

// client-src/entry.jsx
var plugin = {
  inject: ["slots"],
  apply(ctx) {
    ctx.effect(() => installPanelStyles(), "orchestrator: panel styles");
    const mount = (slot, register) => ctx.effect(() => {
      try {
        return ctx.slots.inject(slot, register);
      } catch (error) {
        console.warn("[orchestrator] слот " + slot + " недоступен: " + (error?.message ?? error));
        return () => {
        };
      }
    }, "orchestrator: " + slot);
    mount("main", () => ctx.slots.register({ name: "main", key: "orchestrator" }, AppShell));
    mount("sidebar.panellist", () => ctx.slots.register(
      { name: "sidebar.panellist", id: "orchestrator", order: 31, label: () => "Оркестратор" },
      SidebarView
    ));
    if (typeof ctx.plugin === "function") {
      ctx.plugin({
        inject: ["betterSidebar"],
        apply(sidebarCtx) {
          sidebarCtx.effect(() => sidebarCtx.betterSidebar.registerTab({
            id: "dsh-orchestrator:orchestrator",
            title: () => "Оркестратор",
            description: () => "Доска, пул и настройки оркестратора",
            icon: (size) => /* @__PURE__ */ import_react36.default.createElement(SidebarView, { size }),
            order: 31,
            single: true,
            component: () => /* @__PURE__ */ import_react36.default.createElement(Component4, null)
          }));
        }
      });
    }
  }
};
var entry_default = plugin;
return module.exports.default ?? module.exports;}});
