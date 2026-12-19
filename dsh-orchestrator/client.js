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
var import_react12 = __toESM(require("react"), 1);

// client-src/shell.jsx
var import_react10 = __toESM(require("react"), 1);
var import_react11 = require("react");

// client-src/screens/board.jsx
var import_react3 = __toESM(require("react"), 1);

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

@scope (.orch-panel-root) {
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
  [data-state="history"] .pane-history,
  [data-state="attachments"] .pane-attachments,
  [data-state="attachments-empty"] .pane-attachments,
  [data-state="measures"] .pane-measures { display: block; }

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
  change: Object.freeze({ method: "POST", path: "/card/change" }),
  move: Object.freeze({ method: "POST", path: "/card/move" }),
  comment: Object.freeze({ method: "POST", path: "/card/comment" }),
  ack: Object.freeze({ method: "POST", path: "/card/ack" }),
  attach: Object.freeze({ method: "POST", path: "/card/attach" }),
  detach: Object.freeze({ method: "POST", path: "/card/detach" }),
  flowEvent: Object.freeze({ method: "POST", path: "/flow/event" }),
  metrics: Object.freeze({ method: "GET", path: "/metrics" }),
  journal: Object.freeze({ method: "GET", path: "/journal" }),
  settings: Object.freeze({ method: "GET", path: "/settings" }),
  soul: Object.freeze({ method: "GET", path: "/soul" })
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
    move: (params) => call("move", params),
    comment: (id, content) => call("comment", { id, content }),
    ack: (id, commentId) => call("ack", { id, commentId }),
    attach: (params) => call("attach", params),
    detach: (id, attachmentId) => call("detach", { id, attachmentId }),
    flowEvent: (params) => call("flowEvent", params),
    metrics: (params = {}) => call("metrics", params),
    journal: (params = {}) => call("journal", params),
    settings: () => call("settings"),
    soul: (role) => call("soul", { role })
  });
}

// client-src/screens/drawer.jsx
var CARD_TABS = Object.freeze([
  { id: "description", label: "Описание" },
  { id: "comments", label: "Комментарии" },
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
function MetaItem({ label, value }) {
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "meta-item" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-label" }, label), /* @__PURE__ */ import_react.default.createElement("span", { className: "meta-value" }, value));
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
function DescriptionPane({ draft, dirty, pending, error, onDraft, onSave, onReset }) {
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
    /* @__PURE__ */ import_react.default.createElement(ActionNotice, { error })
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
function MeasuresPane() {
  return /* @__PURE__ */ import_react.default.createElement(
    "section",
    {
      className: "drawer-pane pane-measures",
      id: "drawer-pane-measures",
      role: "tabpanel",
      "aria-labelledby": "drawer-tab-measures",
      "aria-label": "Замеры"
    },
    /* @__PURE__ */ import_react.default.createElement("div", { className: "pane-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "pane-title" }, "Замеры")),
    /* @__PURE__ */ import_react.default.createElement(NotConnected, { tool: "measures" })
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
function CardDrawer({ cardId, transport: provided, onClose, onOpenCard }) {
  const transport = (0, import_react.useMemo)(() => provided ?? createTransport(), [provided]);
  const { status, card, error, reload } = useCard(cardId, transport);
  const [tab, setTab] = (0, import_react.useState)("description");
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
        onReset: () => setDraft(savedNote)
      }
    ), /* @__PURE__ */ import_react.default.createElement(CommentsPane, { card, transport, onReload: reload }), /* @__PURE__ */ import_react.default.createElement(HistoryPane, { card }), /* @__PURE__ */ import_react.default.createElement(AttachmentsPane, { card, transport, onReload: reload }), /* @__PURE__ */ import_react.default.createElement(MeasuresPane, null)) : null),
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

// client-src/screens/board.jsx
var import_react4 = require("react");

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
var AUTO_LEVERS = Object.freeze(["Авто-пуш", "Авто-мерж ПР", "Авто-ретраи", "Failover модели"]);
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
  .task-card:hover { transform: translateY(-1px); }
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

  /* ---------- статусные иконки: app.css ---------- */
  .status-i { --sz: 14px; }
  .status-i[data-status="running"] { --icon: var(--ic-refresh); color: var(--st-running); animation: board-spin 1.4s linear infinite; transform-origin: center; }
  .status-i[data-status="suspended"] { --icon: var(--ic-pause); color: var(--st-suspended); }
  .status-i[data-status="blocked"] { --icon: var(--ic-lock); color: var(--st-blocked); animation: board-sway var(--dur-sway) ease-in-out infinite; }
  .status-i[data-status="waiting"] { --icon: var(--ic-clock); color: var(--st-waiting); animation: board-breathe var(--dur-breathe) ease-in-out infinite; }
  .status-i[data-status="done"] { --icon: var(--ic-check); color: var(--st-done); }
  .status-i[data-status="failed"] { --icon: var(--ic-x); color: var(--st-failed); }

  /* ---------- полосы ошибки и подтверждения ---------- */
  .board-alert, .board-confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--danger); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .board-alert .i, .board-confirm .i { --sz: 14px; }
  .board-alert .btn, .board-confirm .btn { margin-left: auto; }
  .board-confirm { border-bottom-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }

  /* ---------- футер ---------- */
  .panel-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 40px; padding: 0 12px; border-top: 1px solid var(--border); background: var(--surface); }
  .footer-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .footer-meta .sep { color: var(--text-muted); }

  /* ---------- состояния S10 внутри доски ---------- */
  .board-state { flex: 1; min-height: 0; background: var(--surface); }
  .board-state .state-body, .board-state .state-stack { flex: 1; }
}
`;
function describeError(cause) {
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
  const [state, setState] = (0, import_react4.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react4.useState)(0);
  const reload = (0, import_react4.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react4.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    transport.board().then((data) => {
      if (!alive) return;
      setState(data.columns.length ? { status: "ready", data } : { status: "empty", data });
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
function BoardCard({ card, dnd }) {
  const dragging = dnd.dragId === card.id;
  return /* @__PURE__ */ import_react3.default.createElement(
    "article",
    {
      className: "task-card" + (dragging ? " is-dragging" : ""),
      draggable: true,
      onClick: () => dnd.onOpen?.(card.id),
      "data-type": card.type ?? "feat",
      "data-priority": card.priority ?? "P2",
      "data-status": card.status ?? "waiting",
      "aria-label": card.id + ": " + card.title,
      onDragStart: (event) => {
        event.dataTransfer?.setData("text/plain", card.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
        dnd.onDragStart(card.id);
      },
      onDragEnd: dnd.onDragEnd
    },
    /* @__PURE__ */ import_react3.default.createElement("span", { className: "task-card__surface" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-top" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-id" }, card.id), card.priority ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-crit" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "tc-crit-dot", "aria-hidden": "true" }), card.priority) : null, card.complexity ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-c" }, card.complexity) : null), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-title" }, card.title), /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-meta" }, card.status ? /* @__PURE__ */ import_react3.default.createElement(
      "i",
      {
        className: "i status-i tc-status",
        "data-status": card.status,
        role: "img",
        "aria-label": "Статус: " + card.status,
        title: card.statusReason || void 0
      }
    ) : null, card.agent ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-agent" }, card.agent) : null, card.tags?.length ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "tc-tags" }, card.tags.join(" · ")) : null))
  );
}
function BoardColumn({ model, column, cards }) {
  const { collapsed, toggleColumn, dnd } = model;
  if (collapsed[column.id]) {
    return /* @__PURE__ */ import_react3.default.createElement(
      "button",
      {
        className: "col-collapsed",
        type: "button",
        "data-col": column.id,
        title: "Развернуть колонку " + column.title,
        "aria-label": "Развернуть " + column.title + ", карточек " + cards.length,
        onClick: () => toggleColumn(column.id)
      },
      /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-collapsed-n" }, cards.length),
      /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-collapsed-label" }, column.title),
      /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-right col-collapsed-chevron", "aria-hidden": "true" })
    );
  }
  const isDrop = dnd.dropColumn === column.id;
  return /* @__PURE__ */ import_react3.default.createElement(
    "section",
    {
      className: "column " + (column.id === "triage" ? "col-triage" : "col-standard"),
      "data-col": column.id,
      "aria-label": column.title
    },
    /* @__PURE__ */ import_react3.default.createElement("div", { className: "col-head" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-name" }, column.title), /* @__PURE__ */ import_react3.default.createElement("span", { className: "count-chip" }, cards.length), column.wipLimit != null ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "col-wip" + (cards.length > column.wipLimit ? " is-over" : "") }, cards.length, " / ", column.wipLimit) : null, /* @__PURE__ */ import_react3.default.createElement(
      "button",
      {
        className: "col-add",
        type: "button",
        disabled: true,
        title: NOT_CONNECTED_TITLE,
        "aria-label": "Добавить карточку в " + column.title
      },
      /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-plus", "aria-hidden": "true" })
    ), /* @__PURE__ */ import_react3.default.createElement(
      "button",
      {
        className: "col-fold",
        type: "button",
        title: "Свернуть колонку " + column.title,
        "aria-label": "Свернуть колонку " + column.title,
        onClick: () => toggleColumn(column.id)
      },
      /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-left", "aria-hidden": "true" })
    )),
    column.title.trim().toLowerCase() === PRE_RELEASE_TITLE ? /* @__PURE__ */ import_react3.default.createElement("div", { className: "pre-actions", role: "group", "aria-label": "Действия релиза в Pre-release" }, /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-check", "aria-hidden": "true" }), "Проверить"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-arrow-up", "aria-hidden": "true" }), "Залить"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-lock", "aria-hidden": "true" }), "Заблокировать мержи")) : null,
    /* @__PURE__ */ import_react3.default.createElement(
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
      cards.map((card) => /* @__PURE__ */ import_react3.default.createElement(BoardCard, { key: card.id, card, dnd })),
      cards.length === 0 ? /* @__PURE__ */ import_react3.default.createElement("p", { className: "col-empty" }, "Карточек нет") : null
    )
  );
}
function BoardToolbar({ model }) {
  const { data, filters } = model;
  const options = (0, import_react4.useMemo)(() => filterOptions(data), [data]);
  const filtersRef = (0, import_react4.useRef)(null);
  const activeCount = FILTER_KEYS.filter((key) => filters[key]).length;
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "toolbar" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "toolbar-left" }, /* @__PURE__ */ import_react3.default.createElement("label", { className: "lever release-lever" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "lever-label" }, "Релиз"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "select-wrap" }, /* @__PURE__ */ import_react3.default.createElement("select", { className: "select", "aria-label": "Активный релиз", defaultValue: "", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("option", { value: "" }, "Канбан")), /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))), /* @__PURE__ */ import_react3.default.createElement("div", { className: "lever" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "lever-label" }, "Режим"), /* @__PURE__ */ import_react3.default.createElement("div", { className: "seg", role: "group", "aria-label": "Режим работы" }, /* @__PURE__ */ import_react3.default.createElement("button", { type: "button", className: "is-active", "aria-pressed": "true", disabled: true, title: NOT_CONNECTED_TITLE }, "Канбан"), /* @__PURE__ */ import_react3.default.createElement("button", { type: "button", "aria-pressed": "false", disabled: true, title: NOT_CONNECTED_TITLE }, "Релиз"))), /* @__PURE__ */ import_react3.default.createElement("label", { className: "switch", title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("input", { type: "checkbox", checked: false, readOnly: true, disabled: true, "aria-label": "Приём из Triage открыт" }), /* @__PURE__ */ import_react3.default.createElement("span", { className: "switch-track" }), /* @__PURE__ */ import_react3.default.createElement("span", null, "Приём из Triage")), /* @__PURE__ */ import_react3.default.createElement("label", { className: "switch", title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("input", { type: "checkbox", checked: false, readOnly: true, disabled: true, "aria-label": "Ручной режим" }), /* @__PURE__ */ import_react3.default.createElement("span", { className: "switch-track" }), /* @__PURE__ */ import_react3.default.createElement("span", null, "Ручной режим")), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm stop-btn", type: "button", "aria-pressed": "false", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-stop", "aria-hidden": "true" }), "Стоп")), /* @__PURE__ */ import_react3.default.createElement("div", { className: "toolbar-right" }, AUTO_LEVERS.map((label) => /* @__PURE__ */ import_react3.default.createElement("button", { className: "tool-chip", key: label, type: "button", "aria-pressed": "false", disabled: true, title: NOT_CONNECTED_TITLE }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "dot", "aria-hidden": "true" }), label)), /* @__PURE__ */ import_react3.default.createElement("div", { className: "search toolbar-search" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      className: "input",
      type: "search",
      placeholder: "Поиск по id, тексту, агенту…",
      "aria-label": "Поиск по карточкам",
      value: model.search,
      onChange: (event) => model.onSearch?.(event.target.value)
    }
  ), model.search ? /* @__PURE__ */ import_react3.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => model.onSearch?.("") }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null), /* @__PURE__ */ import_react3.default.createElement("details", { className: "filter-pop", ref: filtersRef }, /* @__PURE__ */ import_react3.default.createElement("summary", { className: "btn btn-secondary filter-btn" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-filter", "aria-hidden": "true" }), "Фильтры", activeCount ? /* @__PURE__ */ import_react3.default.createElement("span", { className: "filter-count" }, activeCount) : null), /* @__PURE__ */ import_react3.default.createElement("div", { className: "filter-panel", role: "group", "aria-label": "Фильтры доски" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "filter-panel-head" }, /* @__PURE__ */ import_react3.default.createElement("h2", { className: "filter-panel-title" }, "Фильтры"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "filter-panel-note" }, "Активно: ", activeCount)), /* @__PURE__ */ import_react3.default.createElement("p", { className: "filter-panel-hint" }, "Показываются карточки, подходящие под все условия."), /* @__PURE__ */ import_react3.default.createElement("div", { className: "filter-grid" }, FILTER_KEYS.map((key) => /* @__PURE__ */ import_react3.default.createElement("div", { className: "field", key }, /* @__PURE__ */ import_react3.default.createElement("label", { className: "field-label", htmlFor: "board-filter-" + key }, FILTER_LABELS[key]), /* @__PURE__ */ import_react3.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react3.default.createElement(
    "select",
    {
      className: "select",
      id: "board-filter-" + key,
      value: filters[key],
      onChange: (event) => model.setFilter(key, event.target.value)
    },
    /* @__PURE__ */ import_react3.default.createElement("option", { value: "" }, "Все"),
    options[key].map((option) => /* @__PURE__ */ import_react3.default.createElement("option", { key: option.value, value: option.value }, option.label))
  ), /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" }))))), /* @__PURE__ */ import_react3.default.createElement("div", { className: "filter-panel-actions" }, /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.resetFilters }, "Сбросить всё"), /* @__PURE__ */ import_react3.default.createElement(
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
  const options = (0, import_react4.useMemo)(() => filterOptions(model.data), [model.data]);
  const items = activeFilterItems(model.filters, model.search, options);
  if (!items.length) return null;
  const clear = (key) => key === "search" ? model.onSearch?.("") : model.setFilter(key, "");
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "filters-bar", "aria-label": "Активные фильтры" }, items.map((item) => /* @__PURE__ */ import_react3.default.createElement("span", { className: "filter-chip", key: item.key }, item.label, /* @__PURE__ */ import_react3.default.createElement("button", { type: "button", "aria-label": "Убрать фильтр «" + item.label + "»", onClick: () => clear(item.key) }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })))), /* @__PURE__ */ import_react3.default.createElement(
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
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-wrap" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-snapshot", "aria-hidden": "true" }, data.columns.map((column) => /* @__PURE__ */ import_react3.default.createElement("div", { className: "offline-col", key: column.id }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "offline-col-title" }, column.title), Array.from({ length: Math.min(column.cards, 6) }, (_, index) => /* @__PURE__ */ import_react3.default.createElement("span", { className: "offline-card", key: index }))))), /* @__PURE__ */ import_react3.default.createElement("p", { className: "offline-note" }, "Доска остаётся по последнему снимку; изменения недоступны до восстановления связи."));
}
function BoardContent({ model }) {
  const { data } = model;
  const scrollRef = (0, import_react4.useRef)(null);
  const [scroll, setScroll] = (0, import_react4.useState)({ left: 0, max: 0 });
  (0, import_react4.useEffect)(() => {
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
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "board-content" }, /* @__PURE__ */ import_react3.default.createElement(BoardToolbar, { model }), /* @__PURE__ */ import_react3.default.createElement("div", { className: "scope-line", "aria-label": "Сводка доски" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "scope-dot", "aria-hidden": "true" }), /* @__PURE__ */ import_react3.default.createElement("span", null, "Канбан"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "релизы не подключены"), /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "проверки не подключены"), filtered.length !== data.cards.length ? /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "показано ", filtered.length)) : null), model.actionError ? /* @__PURE__ */ import_react3.default.createElement("div", { className: "board-alert", role: "alert" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react3.default.createElement("span", null, model.actionError), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.dismissError }, "Скрыть")) : null, model.pending ? /* @__PURE__ */ import_react3.default.createElement("div", { className: "board-confirm", role: "alertdialog", "aria-label": "Подтверждение переноса" }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-alert", "aria-hidden": "true" }), /* @__PURE__ */ import_react3.default.createElement("span", null, "Перенести ", model.pending.cardId, " в «", model.pending.columnTitle, "»?"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-primary btn-sm", type: "button", disabled: model.busy, onClick: model.confirmPending }, "Подтвердить"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.cancelPending }, "Отмена")) : null, /* @__PURE__ */ import_react3.default.createElement(FilterBar, { model }), /* @__PURE__ */ import_react3.default.createElement("div", { className: "board-viewport" }, /* @__PURE__ */ import_react3.default.createElement(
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
    /* @__PURE__ */ import_react3.default.createElement("div", { className: "columns" }, data.columns.map((column) => /* @__PURE__ */ import_react3.default.createElement(BoardColumn, { key: column.id, model, column, cards: byColumn.get(column.id) ?? [] })))
  ), /* @__PURE__ */ import_react3.default.createElement(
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
    /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-left", "aria-hidden": "true" })
  ), /* @__PURE__ */ import_react3.default.createElement(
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
    /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-chev-right", "aria-hidden": "true" })
  )), /* @__PURE__ */ import_react3.default.createElement("footer", { className: "panel-footer" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "footer-meta" }, /* @__PURE__ */ import_react3.default.createElement("span", null, "карточек ", data.cards.length), /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "в работе ", inProgress), /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "колонок ", data.columns.length), model.busy ? /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement("span", { className: "sep" }, "·"), /* @__PURE__ */ import_react3.default.createElement("span", null, "перенос…")) : null), /* @__PURE__ */ import_react3.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: model.refresh, disabled: model.busy }, /* @__PURE__ */ import_react3.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }), "Обновить")));
}
function BoardView({ transport, search = "", onSearch }) {
  const api = (0, import_react4.useMemo)(() => transport ?? createTransport(), [transport]);
  const [state, reload] = useBoard(api);
  const [ownSearch, setOwnSearch] = (0, import_react4.useState)("");
  const activeSearch = onSearch ? search : ownSearch;
  const changeSearch = onSearch ?? setOwnSearch;
  const [filters, setFilters] = (0, import_react4.useState)(EMPTY_FILTERS);
  const [collapsed, setCollapsed] = (0, import_react4.useState)({});
  const [dragId, setDragId] = (0, import_react4.useState)(null);
  const [dropColumn, setDropColumn] = (0, import_react4.useState)(null);
  const [pending, setPending] = (0, import_react4.useState)(null);
  const [actionError, setActionError] = (0, import_react4.useState)(null);
  const [busy, setBusy] = (0, import_react4.useState)(false);
  const [openCardId, setOpenCardId] = (0, import_react4.useState)(null);
  const data = state.data ?? state.lastData;
  const setFilter = (0, import_react4.useCallback)((key, value) => setFilters((prev) => ({ ...prev, [key]: value })), []);
  const resetFilters = (0, import_react4.useCallback)(() => setFilters(EMPTY_FILTERS), []);
  const toggleColumn = (0, import_react4.useCallback)((id) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] })), []);
  const moveCard = (0, import_react4.useCallback)(async (cardId, columnId, confirm = false) => {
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
  const requestMove = (0, import_react4.useCallback)((cardId, columnId) => {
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
  const dnd = (0, import_react4.useMemo)(() => ({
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
  return /* @__PURE__ */ import_react3.default.createElement("section", { className: "surface-panel board orch-board", "aria-label": "Доска оркестратора" }, /* @__PURE__ */ import_react3.default.createElement("style", null, BOARD_CSS), state.status === "ready" ? /* @__PURE__ */ import_react3.default.createElement(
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
        actionError,
        dismissError: () => setActionError(null),
        pending,
        cancelPending: () => setPending(null),
        confirmPending: () => pending && moveCard(pending.cardId, pending.columnId, true),
        refresh: reload
      }
    }
  ) : /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-states board-state" }, /* @__PURE__ */ import_react3.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react3.default.createElement(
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
    (lastData) => /* @__PURE__ */ import_react3.default.createElement(BoardSnapshot, { data: lastData })
  )), openCardId ? /* @__PURE__ */ import_react3.default.createElement(CardDrawer, { cardId: openCardId, transport: api, onClose: () => setOpenCardId(null), onOpenCard: setOpenCardId }) : null);
}

// client-src/screens/placeholder.jsx
var import_react5 = __toESM(require("react"), 1);
function StateView2({ kind = "empty", title, text }) {
  return /* @__PURE__ */ import_react5.default.createElement("section", { className: "state-view state-" + kind, "data-state": kind, role: "status" }, /* @__PURE__ */ import_react5.default.createElement("h2", { className: "state-title" }, title), text ? /* @__PURE__ */ import_react5.default.createElement("p", { className: "state-text" }, text) : null);
}

// client-src/screens/metrics.jsx
var import_react6 = __toESM(require("react"), 1);
var import_react7 = require("react");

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

// client-src/screens/metrics.jsx
var PERIOD_DAYS = Object.freeze([7, 30, 90]);
var DAY_MS = 864e5;
var NOT_CONNECTED2 = "не подключено";
var KPI_CARDS = Object.freeze([
  { label: "t_code, медиана", unit: "мин", missing: "нет длительностей этапов" },
  { label: "t_review, медиана", unit: "мин", missing: "нет длительностей этапов" },
  { label: "Ошибка прогноза", missing: "нет оценок и факта" },
  { label: "k, калибровка", missing: "нет калибровки в /metrics" },
  { label: "Flow efficiency", missing: "нет разбивки работы и ожидания" },
  { label: "Throughput", unit: "/день", missing: "нет завершённых итераций" }
]);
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
function numberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function textOrNull(value) {
  return typeof value === "string" && value !== "" ? value : null;
}
function parseMetrics(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ToolError("MALFORMED", "Ответ метрик - не объект");
  }
  const metrics = value.metrics;
  if (metrics === null || typeof metrics !== "object" || Array.isArray(metrics)) {
    throw new ToolError("MALFORMED", "В ответе метрик нет объекта metrics");
  }
  const window = value.window;
  const measurements = metrics.measurements;
  return {
    window: { from: textOrNull(window?.from), to: textOrNull(window?.to) },
    cardsByColumn: distributionEntries(metrics.cards?.byColumn),
    cardsByStatus: distributionEntries(metrics.cards?.byStatus),
    eventsByKind: distributionEntries(metrics.events?.byKind),
    measurements: {
      count: numberOrNull(measurements?.count),
      totalMin: numberOrNull(measurements?.totalMin)
    }
  };
}
function isEmptyMetrics(data) {
  const distributions = data.cardsByColumn.length + data.cardsByStatus.length + data.eventsByKind.length;
  const measured = (data.measurements.count ?? 0) + (data.measurements.totalMin ?? 0);
  return distributions === 0 && measured === 0;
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
function describeError2(cause) {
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
  const [state, setState] = (0, import_react7.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react7.useState)(0);
  const reload = (0, import_react7.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react7.useEffect)(() => {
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
        error: describeError2(cause),
        lastData: prev.data ?? prev.lastData
      }));
    });
    return () => {
      alive = false;
    };
  }, [transport, days, attempt]);
  return [state, reload];
}
function MetricHead({ title, sub }) {
  return /* @__PURE__ */ import_react6.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react6.default.createElement("h3", null, title), sub ? /* @__PURE__ */ import_react6.default.createElement("span", { className: "metric-sub" }, sub) : null);
}
function NotConnected2({ what }) {
  return /* @__PURE__ */ import_react6.default.createElement("p", { className: "feed-hint", role: "status" }, NOT_CONNECTED2, ": ", what);
}
function Kpi({ label, value, unit, foot }) {
  return /* @__PURE__ */ import_react6.default.createElement("article", { className: "kpi" }, /* @__PURE__ */ import_react6.default.createElement("span", { className: "kpi-label" }, label), /* @__PURE__ */ import_react6.default.createElement("span", { className: "kpi-value" }, value, " ", unit ? /* @__PURE__ */ import_react6.default.createElement("span", { className: "unit" }, unit) : null), /* @__PURE__ */ import_react6.default.createElement("span", { className: "kpi-foot" }, foot));
}
function DistributionTable({ title, entries }) {
  return /* @__PURE__ */ import_react6.default.createElement("div", { className: "table-scroll live-table-scroll" }, /* @__PURE__ */ import_react6.default.createElement("table", { className: "iter-table live-table", "aria-label": title }, /* @__PURE__ */ import_react6.default.createElement("thead", null, /* @__PURE__ */ import_react6.default.createElement("tr", null, /* @__PURE__ */ import_react6.default.createElement("th", { scope: "col" }, title), /* @__PURE__ */ import_react6.default.createElement("th", { scope: "col", className: "ta-r" }, "шт"))), /* @__PURE__ */ import_react6.default.createElement("tbody", null, entries.length ? entries.map(([key, count]) => /* @__PURE__ */ import_react6.default.createElement("tr", { key }, /* @__PURE__ */ import_react6.default.createElement("td", { className: "model" }, key), /* @__PURE__ */ import_react6.default.createElement("td", { className: "ta-r" }, count))) : /* @__PURE__ */ import_react6.default.createElement("tr", { className: "is-empty" }, /* @__PURE__ */ import_react6.default.createElement("td", { colSpan: 2 }, "нет данных")))));
}
function LiveBody({ data }) {
  return /* @__PURE__ */ import_react6.default.createElement(import_react6.default.Fragment, null, /* @__PURE__ */ import_react6.default.createElement("div", { className: "kpi-grid live-kpi", role: "group", "aria-label": "Агрегаты окна" }, /* @__PURE__ */ import_react6.default.createElement(Kpi, { label: "замеров", value: formatNumber(data.measurements.count), foot: "measurements.count" }), /* @__PURE__ */ import_react6.default.createElement(Kpi, { label: "минут замеров", value: formatNumber(data.measurements.totalMin), unit: "мин", foot: "measurements.totalMin" }), /* @__PURE__ */ import_react6.default.createElement(Kpi, { label: "средний замер", value: formatNumber(averageMeasurement(data.measurements)), unit: "мин", foot: "totalMin / count" }), /* @__PURE__ */ import_react6.default.createElement(Kpi, { label: "карточек", value: distributionTotal(data.cardsByColumn), foot: "cards.byColumn" }), /* @__PURE__ */ import_react6.default.createElement(Kpi, { label: "событий", value: distributionTotal(data.eventsByKind), foot: "events.byKind" })), /* @__PURE__ */ import_react6.default.createElement("p", { className: "live-note" }, "Окно: ", formatWindow(data.window)), /* @__PURE__ */ import_react6.default.createElement("div", { className: "live-tables" }, /* @__PURE__ */ import_react6.default.createElement(DistributionTable, { title: "Карточки по колонкам", entries: data.cardsByColumn }), /* @__PURE__ */ import_react6.default.createElement(DistributionTable, { title: "Карточки по статусам", entries: data.cardsByStatus }), /* @__PURE__ */ import_react6.default.createElement(DistributionTable, { title: "События по видам", entries: data.eventsByKind })), /* @__PURE__ */ import_react6.default.createElement("p", { className: "live-note" }, "metrics-report (строки итераций, k, калибровка, эксперименты) не подключён: /metrics отдаёт только агрегаты окна."));
}
function LiveReport({ state, onReload }) {
  return /* @__PURE__ */ import_react6.default.createElement("section", { className: "metric-card live-metrics", "aria-label": "Живой отчёт metrics-report" }, /* @__PURE__ */ import_react6.default.createElement("div", { className: "metric-head" }, /* @__PURE__ */ import_react6.default.createElement("h3", null, "Живой отчёт metrics-report"), /* @__PURE__ */ import_react6.default.createElement("span", { className: "metric-sub" }, "GET /metrics · агрегаты metric_show"), /* @__PURE__ */ import_react6.default.createElement(
    "button",
    {
      className: "btn btn-secondary btn-sm",
      type: "button",
      onClick: onReload,
      disabled: state.status === "loading"
    },
    /* @__PURE__ */ import_react6.default.createElement("i", { className: "i i-refresh", "aria-hidden": "true" }),
    "Обновить"
  )), /* @__PURE__ */ import_react6.default.createElement("div", { className: "orch-states metrics-state" }, /* @__PURE__ */ import_react6.default.createElement(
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
    (data) => /* @__PURE__ */ import_react6.default.createElement(LiveBody, { data })
  )));
}
function MetricsScreen({ transport }) {
  const api = (0, import_react7.useMemo)(() => transport ?? createTransport(), [transport]);
  const [days, setDays] = (0, import_react7.useState)(PERIOD_DAYS[0]);
  const [state, reload] = useMetrics(api, days);
  return /* @__PURE__ */ import_react6.default.createElement("section", { className: "surface-panel metrics orch-metrics", "aria-label": "Метрики проекта" }, /* @__PURE__ */ import_react6.default.createElement("style", null, metrics_css_default), /* @__PURE__ */ import_react6.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react6.default.createElement("div", { className: "dash" }, /* @__PURE__ */ import_react6.default.createElement("div", { className: "dash-head" }, /* @__PURE__ */ import_react6.default.createElement("div", null, /* @__PURE__ */ import_react6.default.createElement("h1", null, "Метрики"), /* @__PURE__ */ import_react6.default.createElement("p", { className: "dash-sub" }, "meal-provisioning · окно ", days, " дней · агрегаты metric_show")), /* @__PURE__ */ import_react6.default.createElement("div", { className: "seg", role: "group", "aria-label": "Период метрик" }, PERIOD_DAYS.map((value) => /* @__PURE__ */ import_react6.default.createElement(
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
  )))), /* @__PURE__ */ import_react6.default.createElement("div", { className: "kpi-grid", "aria-label": "Ключевые метрики" }, KPI_CARDS.map((card) => /* @__PURE__ */ import_react6.default.createElement(
    Kpi,
    {
      key: card.label,
      label: card.label,
      value: "—",
      unit: card.unit,
      foot: NOT_CONNECTED2 + ": " + card.missing
    }
  ))), /* @__PURE__ */ import_react6.default.createElement(LiveReport, { state, onReload: reload }), /* @__PURE__ */ import_react6.default.createElement("div", { className: "charts-row" }, /* @__PURE__ */ import_react6.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react6.default.createElement(MetricHead, { title: "Цикл-тайм по итерациям", sub: "мин · цель 30" }), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "нет строк итераций для графика" })), /* @__PURE__ */ import_react6.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react6.default.createElement(MetricHead, { title: "Ошибка по C", sub: "ошибка, %" }), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "нет пар оценка→факт по C" }))), /* @__PURE__ */ import_react6.default.createElement("div", { className: "bottom-row" }, /* @__PURE__ */ import_react6.default.createElement("article", { className: "metric-card table-card" }, /* @__PURE__ */ import_react6.default.createElement(MetricHead, { title: "Последние 20 итераций", sub: "metrics-report не подключён" }), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "нет строк итераций" })), /* @__PURE__ */ import_react6.default.createElement("div", { className: "bottom-side" }, /* @__PURE__ */ import_react6.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react6.default.createElement(MetricHead, { title: "start_lag vs работа", sub: "медиана, мин" }), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "нет строк итераций" })), /* @__PURE__ */ import_react6.default.createElement("article", { className: "metric-card" }, /* @__PURE__ */ import_react6.default.createElement(MetricHead, { title: "Калибровка", sub: "k по модели × C" }), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "/metrics не отдаёт калибровку" })))), /* @__PURE__ */ import_react6.default.createElement("section", { className: "exp-section", "aria-label": "Эксперименты" }, /* @__PURE__ */ import_react6.default.createElement("div", { className: "exp-head" }, /* @__PURE__ */ import_react6.default.createElement("div", null, /* @__PURE__ */ import_react6.default.createElement("h2", null, "Эксперименты"), /* @__PURE__ */ import_react6.default.createElement("p", { className: "exp-sub" }, "Идущие, последние решения и бюджет ошибок")), /* @__PURE__ */ import_react6.default.createElement("span", { className: "exp-count" }, NOT_CONNECTED2)), /* @__PURE__ */ import_react6.default.createElement(NotConnected2, { what: "у панели нет роута экспериментов" }))));
}

// client-src/screens/journal.jsx
var import_react8 = __toESM(require("react"), 1);
var import_react9 = require("react");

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
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseJournalEvent(value) {
  if (!isObject(value)) throw new ToolError("MALFORMED", "Событие журнала - не объект");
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
    payload: isObject(payload) ? payload : {}
  };
}
function sortNewestFirst(events) {
  return [...events].sort((a, b) => b.ts.localeCompare(a.ts) || b.id - a.id);
}
function dedupeById(events) {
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
function describeError3(cause) {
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
  const [state, setState] = (0, import_react9.useState)({ status: "loading" });
  const [attempt, setAttempt] = (0, import_react9.useState)(0);
  const reload = (0, import_react9.useCallback)(() => setAttempt((value) => value + 1), []);
  (0, import_react9.useEffect)(() => {
    let alive = true;
    setState((prev) => prev.data || prev.lastData ? prev : { status: "loading" });
    loadJournalEvents(transport).then((feed) => {
      if (!alive) return;
      setState(feed.events.length ? { status: "ready", data: feed } : { status: "empty", data: feed });
    }).catch((cause) => {
      if (!alive) return;
      setState((prev) => ({
        status: cause?.code === "OFFLINE" ? "offline" : "error",
        error: describeError3(cause),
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
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "field j-types-field" }, /* @__PURE__ */ import_react8.default.createElement("span", { className: "field-label" }, "Типы событий"), /* @__PURE__ */ import_react8.default.createElement("div", { className: "seg j-types", role: "group", "aria-label": "Типы событий" }, options.length === 0 ? /* @__PURE__ */ import_react8.default.createElement("span", { className: "j-types-empty" }, "нет событий") : null, options.map((type) => {
    const info = typeInfo(type);
    const on = selected.includes(type);
    return /* @__PURE__ */ import_react8.default.createElement("button", { key: type, type: "button", className: on ? "is-active" : void 0, "aria-pressed": on, onClick: () => onToggle(type) }, info.label);
  })));
}
function SelectFilter({ id, label, allLabel, value, options, onChange }) {
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react8.default.createElement("label", { className: "field-label", htmlFor: id }, label), /* @__PURE__ */ import_react8.default.createElement("div", { className: "select-wrap" }, /* @__PURE__ */ import_react8.default.createElement("select", { className: "select", id, value, onChange: (event) => onChange(event.target.value) }, /* @__PURE__ */ import_react8.default.createElement("option", { value: ALL }, allLabel), options.map((option) => /* @__PURE__ */ import_react8.default.createElement("option", { key: option, value: option }, option))), /* @__PURE__ */ import_react8.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })));
}
function DateFilter({ id, label, value, onChange }) {
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "field" }, /* @__PURE__ */ import_react8.default.createElement("label", { className: "field-label", htmlFor: id }, label), /* @__PURE__ */ import_react8.default.createElement("input", { className: "input", type: "date", id, value, onChange: (event) => onChange(event.target.value) }));
}
function SearchFilter({ value, onChange }) {
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "field field-search" }, /* @__PURE__ */ import_react8.default.createElement("label", { className: "field-label", htmlFor: "j-search" }, "Поиск"), /* @__PURE__ */ import_react8.default.createElement("div", { className: "search" }, /* @__PURE__ */ import_react8.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react8.default.createElement(
    "input",
    {
      className: "input",
      type: "search",
      id: "j-search",
      placeholder: "Поиск по типу, агенту, тексту…",
      value,
      onChange: (event) => onChange(event.target.value)
    }
  ), value ? /* @__PURE__ */ import_react8.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => onChange("") }, /* @__PURE__ */ import_react8.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null));
}
function Filters({ model }) {
  const { filters, typeOptions, actorOptions, cardOptions, onPatch, onToggleType } = model;
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "journal-filters" }, /* @__PURE__ */ import_react8.default.createElement(TypeFilter, { options: typeOptions, selected: filters.types, onToggle: onToggleType }), /* @__PURE__ */ import_react8.default.createElement(SelectFilter, { id: "j-card", label: "Карточка", allLabel: "Все карточки", value: filters.card, options: cardOptions, onChange: (value) => onPatch("card", value) }), /* @__PURE__ */ import_react8.default.createElement(SelectFilter, { id: "j-actor", label: "Агент", allLabel: "Все агенты", value: filters.actor, options: actorOptions, onChange: (value) => onPatch("actor", value) }), /* @__PURE__ */ import_react8.default.createElement(DateFilter, { id: "j-from", label: "С даты", value: filters.from, onChange: (value) => onPatch("from", value) }), /* @__PURE__ */ import_react8.default.createElement(DateFilter, { id: "j-to", label: "По дату", value: filters.to, onChange: (value) => onPatch("to", value) }), /* @__PURE__ */ import_react8.default.createElement(SearchFilter, { value: filters.search, onChange: (value) => onPatch("search", value) }));
}
function LiveBar({ model }) {
  const { live, pending, error, onToggle, onFlush } = model;
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "journal-live" + (live ? "" : " is-paused") + (error ? " is-down" : ""), "aria-label": "Живая лента" }, /* @__PURE__ */ import_react8.default.createElement("span", { className: "live-status", title: error ?? void 0 }, /* @__PURE__ */ import_react8.default.createElement("span", { className: "live-dot", "aria-hidden": "true" }), error ? "нет связи" : live ? "live" : "пауза"), /* @__PURE__ */ import_react8.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", "aria-pressed": !live, onClick: onToggle }, /* @__PURE__ */ import_react8.default.createElement("i", { className: "i " + (live ? "i-pause" : "i-play"), "aria-hidden": "true" }), live ? "Пауза" : "Продолжить"), pending.length ? /* @__PURE__ */ import_react8.default.createElement("button", { className: "btn btn-ghost btn-sm j-new", type: "button", onClick: onFlush }, "+", pending.length, " новых") : null);
}
function JournalRow({ event, onOpenCard }) {
  const info = typeInfo(event.type);
  return /* @__PURE__ */ import_react8.default.createElement("li", { className: "j-row" }, /* @__PURE__ */ import_react8.default.createElement("span", { className: "j-icon" + (info.tone ? " " + info.tone : ""), "aria-hidden": "true" }, /* @__PURE__ */ import_react8.default.createElement("i", { className: "i " + info.icon })), /* @__PURE__ */ import_react8.default.createElement("p", { className: "j-text" }, eventTitle(event)), event.cardId ? /* @__PURE__ */ import_react8.default.createElement("button", { className: "j-card", type: "button", onClick: () => onOpenCard(event.cardId) }, event.cardId) : /* @__PURE__ */ import_react8.default.createElement("span", { className: "j-card j-card-none" }, "-"), /* @__PURE__ */ import_react8.default.createElement("span", { className: "j-actor" }, event.actor), /* @__PURE__ */ import_react8.default.createElement("span", { className: "j-agent" }, info.label, event.arm === null ? "" : " · arm " + event.arm), /* @__PURE__ */ import_react8.default.createElement("time", { className: "j-time", dateTime: event.ts }, timeLabel(event.ts)));
}
function JournalFeed({ model }) {
  const { state, page, groups, filtered, filters, today, incomplete, onRetry, onReset, onLoadOlder, onOpenCard, scrollRef, onScroll } = model;
  return /* @__PURE__ */ import_react8.default.createElement("div", { className: "journal-scroll", "aria-label": "Лента событий", ref: scrollRef, onScroll }, /* @__PURE__ */ import_react8.default.createElement("div", { className: "orch-states journal-state" }, /* @__PURE__ */ import_react8.default.createElement("style", null, STATES_CSS), /* @__PURE__ */ import_react8.default.createElement(
    StateView,
    {
      state,
      onRetry,
      skeleton: "list",
      empty: { title: "Журнал пуст", text: "Плагин ещё не записал ни одного события." }
    },
    () => filtered.length ? /* @__PURE__ */ import_react8.default.createElement(import_react8.default.Fragment, null, groups.map((group) => /* @__PURE__ */ import_react8.default.createElement("div", { key: group.day }, /* @__PURE__ */ import_react8.default.createElement("div", { className: "day-head" }, /* @__PURE__ */ import_react8.default.createElement("h2", null, dayLabel(group.day, today)), /* @__PURE__ */ import_react8.default.createElement("span", null, group.events.length, " событий")), /* @__PURE__ */ import_react8.default.createElement("ol", { className: "journal-list" }, group.events.map((event) => /* @__PURE__ */ import_react8.default.createElement(JournalRow, { key: event.id, event, onOpenCard }))))), /* @__PURE__ */ import_react8.default.createElement("div", { className: "feed-more" }, /* @__PURE__ */ import_react8.default.createElement("button", { className: "btn btn-ghost btn-sm", type: "button", onClick: onLoadOlder, disabled: page.nextCursor === null }, page.nextCursor === null ? "Старых событий нет" : "Показать ещё"), /* @__PURE__ */ import_react8.default.createElement("span", { className: "feed-count" }, "Показано ", page.events.length, " из ", page.total, incomplete ? " · загружено не всё" : ""))) : /* @__PURE__ */ import_react8.default.createElement("div", { className: "empty-found" }, /* @__PURE__ */ import_react8.default.createElement("p", { className: "feed-hint" }, "Нет событий по фильтру."), hasJournalFilters(filters) ? /* @__PURE__ */ import_react8.default.createElement("button", { className: "btn btn-secondary btn-sm", type: "button", onClick: onReset }, "Сбросить фильтры") : null)
  )));
}
function JournalView({
  transport: provided,
  today = localDayKey(),
  windowSize = WINDOW_SIZE,
  pollIntervalMs = POLL_INTERVAL_MS
}) {
  const transport = (0, import_react9.useMemo)(() => provided ?? createTransport(), [provided]);
  const [state, reload] = useJournalFeed(transport);
  const [filters, setFilters] = (0, import_react9.useState)(EMPTY_FILTERS2);
  const [liveEvents, setLiveEvents] = (0, import_react9.useState)([]);
  const [pending, setPending] = (0, import_react9.useState)([]);
  const [live, setLive] = (0, import_react9.useState)(true);
  const [liveError, setLiveError] = (0, import_react9.useState)(null);
  const [shownCursor, setShownCursor] = (0, import_react9.useState)(null);
  const [openCardId, setOpenCardId] = (0, import_react9.useState)(null);
  const scrollRef = (0, import_react9.useRef)(null);
  const loaded = state.data?.events ?? state.lastData?.events ?? [];
  const incomplete = state.data?.complete === false || state.lastData?.complete === false;
  const events = (0, import_react9.useMemo)(() => sortNewestFirst(dedupeById([...liveEvents, ...loaded])), [liveEvents, loaded]);
  const typeOptions = (0, import_react9.useMemo)(() => {
    const present = new Set(events.map((event) => event.type));
    const known = JOURNAL_TYPES.map((info) => info.id).filter((id) => present.has(id));
    const rest = [...present].filter((id) => !known.includes(id)).sort();
    const selected = filters.types.filter((id) => !present.has(id));
    return [...known, ...rest, ...selected];
  }, [events, filters.types]);
  const actorOptions = (0, import_react9.useMemo)(() => {
    const options = new Set(events.map((event) => event.actor));
    if (filters.actor !== ALL) options.add(filters.actor);
    return [...options].sort();
  }, [events, filters.actor]);
  const cardOptions = (0, import_react9.useMemo)(() => {
    const options = new Set(events.map((event) => event.cardId).filter((id) => id !== null));
    if (filters.card !== ALL) options.add(filters.card);
    return [...options].sort();
  }, [events, filters.card]);
  const filtered = (0, import_react9.useMemo)(() => filterJournalEvents(events, filters), [events, filters]);
  const page = (0, import_react9.useMemo)(() => pageByCursor(filtered, shownCursor, windowSize), [filtered, shownCursor, windowSize]);
  const groups = (0, import_react9.useMemo)(() => groupByDay(page.events), [page.events]);
  (0, import_react9.useEffect)(() => {
    setShownCursor(null);
  }, [filters]);
  const lastIdRef = (0, import_react9.useRef)(0);
  const knownMax = [...events, ...pending].reduce((max, event) => Math.max(max, event.id), 0);
  lastIdRef.current = Math.max(lastIdRef.current, knownMax);
  const liveRef = (0, import_react9.useRef)(live);
  liveRef.current = live;
  const pollBusy = (0, import_react9.useRef)(false);
  const pollable = state.status === "ready" || state.status === "empty";
  (0, import_react9.useEffect)(() => {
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
  const patchFilter = (0, import_react9.useCallback)((key, value) => setFilters((prev) => ({ ...prev, [key]: value })), []);
  const toggleType = (0, import_react9.useCallback)((type) => setFilters((prev) => ({
    ...prev,
    types: prev.types.includes(type) ? prev.types.filter((item) => item !== type) : [...prev.types, type]
  })), []);
  const resetFilters = (0, import_react9.useCallback)(() => setFilters(EMPTY_FILTERS2), []);
  const flushPending = (0, import_react9.useCallback)(() => {
    setLiveEvents((prev) => [...pending, ...prev]);
    setPending([]);
  }, [pending]);
  const toggleLive = (0, import_react9.useCallback)(() => {
    if (!live) flushPending();
    setLive((value) => !value);
  }, [live, flushPending]);
  const loadOlder = (0, import_react9.useCallback)(() => {
    if (page.nextCursor !== null) setShownCursor(page.nextCursor);
  }, [page.nextCursor]);
  const onScroll = (0, import_react9.useCallback)(() => {
    const element = scrollRef.current;
    if (element && element.scrollTop <= 8 && page.nextCursor !== null) setShownCursor(page.nextCursor);
  }, [page.nextCursor]);
  const feedState = state.status === "empty" && events.length ? { status: "ready" } : state;
  return /* @__PURE__ */ import_react8.default.createElement(import_react8.default.Fragment, null, /* @__PURE__ */ import_react8.default.createElement("section", { className: "surface-panel journal orch-journal", "aria-label": "Журнал событий оркестратора" }, /* @__PURE__ */ import_react8.default.createElement("style", null, journal_css_default), /* @__PURE__ */ import_react8.default.createElement(Filters, { model: { filters, typeOptions, actorOptions, cardOptions, onPatch: patchFilter, onToggleType: toggleType } }), /* @__PURE__ */ import_react8.default.createElement(LiveBar, { model: { live, pending, error: liveError, onToggle: toggleLive, onFlush: flushPending } }), /* @__PURE__ */ import_react8.default.createElement(JournalFeed, { model: {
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
  } })), openCardId ? /* @__PURE__ */ import_react8.default.createElement(CardDrawer, { cardId: openCardId, transport, onClose: () => setOpenCardId(null), onOpenCard: setOpenCardId }) : null);
}
var Component = JournalView;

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
  const path = String(location?.hash ?? "").replace(/^#/, "");
  return path.startsWith("/") ? path : "/board";
}
function useRoute() {
  const [path, setPath] = (0, import_react11.useState)(() => currentPath());
  (0, import_react11.useEffect)(() => {
    const onChange = () => setPath(currentPath());
    globalThis.addEventListener?.("hashchange", onChange);
    return () => globalThis.removeEventListener?.("hashchange", onChange);
  }, []);
  const navigate = (0, import_react11.useCallback)((next) => {
    if (globalThis.location) globalThis.location.hash = next;
    setPath(next);
  }, []);
  return [path, navigate];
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
  const [choice, setChoice] = (0, import_react11.useState)(storedThemeChoice);
  const [system, setSystem] = (0, import_react11.useState)(systemTheme);
  (0, import_react11.useEffect)(() => {
    const media = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const onChange = () => setSystem(media.matches ? "dark" : "light");
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);
  (0, import_react11.useEffect)(() => {
    try {
      globalThis.localStorage?.setItem(THEME_KEY, choice);
    } catch {
    }
  }, [choice]);
  const cycle = (0, import_react11.useCallback)(() => {
    setChoice((current) => current === "light" ? "dark" : current === "dark" ? "system" : "light");
  }, []);
  return { choice, resolved: choice === "system" ? system : choice, cycle };
}
function activeTab(path) {
  if (path.startsWith("/agents")) return "agents";
  if (path.startsWith("/releases")) return "releases";
  if (path.startsWith("/metrics")) return "metrics";
  if (path.startsWith("/journal")) return "journal";
  if (path.startsWith("/settings")) return "settings";
  return "board";
}
function PanelLink({ to, navigate, children, ...rest }) {
  return /* @__PURE__ */ import_react10.default.createElement("a", { href: "#" + to, ...rest, onClick: (event) => {
    event.preventDefault();
    navigate(to);
  } }, children);
}
function BrandMark() {
  return /* @__PURE__ */ import_react10.default.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "12", cy: "12", r: "2.4" }), /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "5", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "19", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "5", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react10.default.createElement("circle", { cx: "19", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react10.default.createElement("path", { d: "M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" }));
}
var SEARCH_WRAP_STYLE = { position: "relative", flex: "0 1 200px", minWidth: 0 };
function GlobalSearch({ search, onSearch }) {
  return /* @__PURE__ */ import_react10.default.createElement("div", { className: "search", style: SEARCH_WRAP_STYLE }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-search", "aria-hidden": "true" }), /* @__PURE__ */ import_react10.default.createElement(
    "input",
    {
      className: "input",
      type: "text",
      "aria-label": "Глобальный поиск карточек",
      placeholder: "Поиск: k-id или текст",
      value: search,
      onChange: (event) => onSearch(event.target.value)
    }
  ), search ? /* @__PURE__ */ import_react10.default.createElement("button", { className: "search-clear", type: "button", "aria-label": "Очистить поиск", onClick: () => onSearch("") }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-x", "aria-hidden": "true" })) : null);
}
var HINT_STYLE = { margin: 0, padding: "8px 14px", color: "var(--text-muted)", fontSize: "var(--fs-small)", lineHeight: "var(--lh-small)" };
function NotificationCenter() {
  const [open, setOpen] = (0, import_react11.useState)(false);
  const wrapRef = (0, import_react11.useRef)(null);
  (0, import_react11.useEffect)(() => {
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
  return /* @__PURE__ */ import_react10.default.createElement("div", { ref: wrapRef, style: { position: "relative" } }, /* @__PURE__ */ import_react10.default.createElement(
    "button",
    {
      className: "app-bell",
      type: "button",
      "aria-label": "Уведомления, 0 непрочитанных",
      "aria-expanded": open,
      onClick: () => setOpen((value) => !value)
    },
    /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-bell", "aria-hidden": "true" })
  ), open ? /* @__PURE__ */ import_react10.default.createElement("div", { className: "notif-center", style: { position: "absolute", top: "calc(100% + 8px)", right: 0, zIndex: 100 } }, /* @__PURE__ */ import_react10.default.createElement("div", { className: "notif-head" }, /* @__PURE__ */ import_react10.default.createElement("span", { className: "notif-title" }, "Уведомления"), /* @__PURE__ */ import_react10.default.createElement("button", { className: "notif-readall", type: "button", disabled: true }, "Прочитать все")), /* @__PURE__ */ import_react10.default.createElement("div", { className: "notif-list" }, /* @__PURE__ */ import_react10.default.createElement("p", { style: HINT_STYLE }, "Уведомлений нет"))) : null);
}
function ShellHeader({ path, navigate, theme, search, onSearch }) {
  const active = activeTab(path);
  const themeLabel = theme.choice === "system" ? "системная" : theme.choice === "light" ? "светлая" : "тёмная";
  return /* @__PURE__ */ import_react10.default.createElement("header", { className: "app-header" }, /* @__PURE__ */ import_react10.default.createElement("div", { style: { display: "flex", alignItems: "center", gap: 12, minWidth: 0 } }, /* @__PURE__ */ import_react10.default.createElement(PanelLink, { className: "app-brand", to: "/board", navigate, "aria-label": "Оркестратор — доска" }, /* @__PURE__ */ import_react10.default.createElement("span", { className: "app-brand-mark", "aria-hidden": "true" }, /* @__PURE__ */ import_react10.default.createElement(BrandMark, null)), /* @__PURE__ */ import_react10.default.createElement("span", { className: "app-brand-name" }, "Оркестратор")), /* @__PURE__ */ import_react10.default.createElement(GlobalSearch, { search, onSearch })), /* @__PURE__ */ import_react10.default.createElement("nav", { className: "app-tabs", "data-active": active, "aria-label": "Разделы оркестратора" }, TABS.map((tab) => /* @__PURE__ */ import_react10.default.createElement(PanelLink, { key: tab.id, className: "app-tab t-" + tab.id, to: tab.path, navigate }, tab.label))), /* @__PURE__ */ import_react10.default.createElement("div", { className: "app-header-right" }, /* @__PURE__ */ import_react10.default.createElement("button", { className: "app-project", type: "button", "aria-label": "Проект: " + PROJECT_NAME }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-folder", "aria-hidden": "true" }), /* @__PURE__ */ import_react10.default.createElement("span", { className: "app-project-name" }, PROJECT_NAME), /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-chev-down", "aria-hidden": "true" })), /* @__PURE__ */ import_react10.default.createElement(
    "button",
    {
      className: "btn-icon tip",
      type: "button",
      "data-tip": "Тема: " + themeLabel,
      "aria-label": "Переключить тему (сейчас " + themeLabel + ")",
      onClick: theme.cycle
    },
    /* @__PURE__ */ import_react10.default.createElement("i", { className: "i " + (theme.resolved === "dark" ? "i-moon" : "i-sun"), "aria-hidden": "true" })
  ), /* @__PURE__ */ import_react10.default.createElement(PanelLink, { className: "btn-icon tip", to: "/sidebar", navigate, "data-tip": "Боковая панель S7", "aria-label": "Боковая панель" }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-panel-right", "aria-hidden": "true" })), /* @__PURE__ */ import_react10.default.createElement(NotificationCenter, null), /* @__PURE__ */ import_react10.default.createElement("details", { className: "app-profile" }, /* @__PURE__ */ import_react10.default.createElement("summary", { className: "app-avatar", "aria-label": "Профиль — DD" }, "DD"), /* @__PURE__ */ import_react10.default.createElement("div", { className: "app-profile-menu" }, /* @__PURE__ */ import_react10.default.createElement("div", { className: "app-profile-id" }, /* @__PURE__ */ import_react10.default.createElement("span", { className: "app-avatar", "aria-hidden": "true" }, "DD"), /* @__PURE__ */ import_react10.default.createElement("span", { className: "app-profile-meta" }, /* @__PURE__ */ import_react10.default.createElement("strong", null, "Владелец"), /* @__PURE__ */ import_react10.default.createElement("span", null, "DD · ", PROJECT_NAME))), /* @__PURE__ */ import_react10.default.createElement(PanelLink, { className: "app-profile-link", to: "/settings", navigate }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-sliders", "aria-hidden": "true" }), "Настройки оркестратора"), /* @__PURE__ */ import_react10.default.createElement(PanelLink, { className: "app-profile-link", to: "/notifications", navigate }, /* @__PURE__ */ import_react10.default.createElement("i", { className: "i i-bell", "aria-hidden": "true" }), "Уведомления"), /* @__PURE__ */ import_react10.default.createElement("p", { className: "app-profile-foot" }, "Версия 1.0 · локальный режим")))));
}
function PendingView({ tab }) {
  return /* @__PURE__ */ import_react10.default.createElement("section", { className: "surface-panel", "aria-label": tab.label }, /* @__PURE__ */ import_react10.default.createElement(
    StateView2,
    {
      kind: "empty",
      title: "Раздел «" + tab.label + "» ещё не перенесён",
      text: "Экран переносится отдельной карточкой из макета provisions/orchestrator-panel-app."
    }
  ));
}
function RouteContent({ path, transport, search, onSearch }) {
  if (path === "/board" || path.startsWith("/board/")) {
    return /* @__PURE__ */ import_react10.default.createElement(BoardView, { transport, search, onSearch });
  }
  if (path === "/metrics" || path.startsWith("/metrics/")) {
    return /* @__PURE__ */ import_react10.default.createElement(MetricsScreen, { transport });
  }
  if (path === "/journal" || path.startsWith("/journal/")) {
    return /* @__PURE__ */ import_react10.default.createElement(Component, { transport });
  }
  const tab = TABS.find((item) => path === item.path || path.startsWith(item.path + "/"));
  return /* @__PURE__ */ import_react10.default.createElement(PendingView, { tab: tab ?? TABS[0] });
}
function SidebarView({ size = 16 }) {
  return /* @__PURE__ */ import_react10.default.createElement("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" }, /* @__PURE__ */ import_react10.default.createElement("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.5" }), /* @__PURE__ */ import_react10.default.createElement("path", { d: "M2 6h12M6 6v7.5M10 6v7.5" }));
}
function AppShell({ transport: provided, initialSearch = "" }) {
  const transport = (0, import_react11.useMemo)(() => provided ?? createTransport(), [provided]);
  const [path, navigate] = useRoute();
  const [search, setSearch] = (0, import_react11.useState)(initialSearch);
  const theme = usePanelTheme();
  return /* @__PURE__ */ import_react10.default.createElement("div", { className: "orch-panel-root", "data-dsh-panel": "orchestrator", "data-theme": theme.resolved }, /* @__PURE__ */ import_react10.default.createElement("div", { className: "panel-full app-shell" }, /* @__PURE__ */ import_react10.default.createElement(ShellHeader, { path, navigate, theme, search, onSearch: setSearch }), /* @__PURE__ */ import_react10.default.createElement("main", { className: "content-wrap shell-main" }, /* @__PURE__ */ import_react10.default.createElement(RouteContent, { path, transport, search, onSearch: setSearch }))));
}

// client-src/entry.jsx
var plugin = {
  inject: ["slots"],
  apply(ctx) {
    ctx.effect(() => installPanelStyles(), "orchestrator: panel styles");
    ctx.effect(() => ctx.slots.inject("main", () => ctx.slots.register(
      { name: "main", key: "orchestrator" },
      AppShell
    )), "orchestrator: main panel");
    ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register(
      { name: "sidebar.panellist", id: "orchestrator", order: 31, label: () => "Оркестратор" },
      SidebarView
    )), "orchestrator: sidebar entry");
  }
};
var entry_default = plugin;
return module.exports.default ?? module.exports;}});
