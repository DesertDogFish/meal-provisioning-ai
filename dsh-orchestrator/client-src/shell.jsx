/**
 * S1 · каркас панели: шапка (бренд, поиск, табы, проект, тема, уведомления, профиль)
 * и контентная область вкладки. Стили живут в этом же файле строкой и вставляются
 * внутрь @scope (.orch-panel-root): панель не красит чужой DSH UI.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  BoardView, Distribution, formatTime, StateView, useResource, describeError,
} from './board.jsx'
import { createTransport, notConnected } from './transport.js'

/** id клиента: им же помечается <style>, чтобы хост знал владельца. */
export const PANEL_ID = '@local/dsh-orchestrator'
export const PROJECT_NAME = 'meal-provisioning'
const THEME_KEY = 'dsh-orchestrator:theme'
const SOUL_ROLES = Object.freeze(['orchestrator', 'coder', 'reviewer', 'tester'])

export const TABS = Object.freeze([
  { id: 'board', path: '/board', label: 'Доска' },
  { id: 'agents', path: '/agents', label: 'Агенты' },
  { id: 'releases', path: '/releases', label: 'Релизы' },
  { id: 'metrics', path: '/metrics', label: 'Метрики' },
  { id: 'journal', path: '/journal', label: 'Журнал' },
  { id: 'settings', path: '/settings', label: 'Настройки' },
])

/** Стили панели: все селекторы скоупятся контейнером панели. */
export const PANEL_CSS = `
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
`

/** Вставить стили панели один раз: повторный apply после reload не плодит <style>. */
export function installPanelStyles(doc = globalThis.document) {
  if (!doc?.head) return () => {}
  const existing = doc.querySelector('style[data-dsh-plugin="' + PANEL_ID + '"]')
  if (existing) return () => {}
  const style = doc.createElement('style')
  style.setAttribute('data-dsh-plugin', PANEL_ID)
  style.textContent = PANEL_CSS
  doc.head.appendChild(style)
  return () => style.remove()
}

/** Путь из hash: панель живёт в iframe, поэтому маршрут - #/board, #/metrics и т. д. */
function currentPath(location = globalThis.location) {
  const path = String(location?.hash ?? '').replace(/^#/, '')
  return path.startsWith('/') ? path : '/board'
}

/** Hash-роутинг без внешнего роутера: DSH даёт только react, не react-router. */
function useRoute() {
  const [path, setPath] = useState(() => currentPath())
  useEffect(() => {
    const onChange = () => setPath(currentPath())
    globalThis.addEventListener?.('hashchange', onChange)
    return () => globalThis.removeEventListener?.('hashchange', onChange)
  }, [])
  const navigate = useCallback((next) => {
    if (globalThis.location) globalThis.location.hash = next
    setPath(next)
  }, [])
  return [path, navigate]
}

/** Тема: сохранённая, иначе тема хоста или системная. */
function initialTheme() {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch { /* хранилище недоступно - тема по умолчанию */ }
  const host = globalThis.document?.documentElement?.dataset?.theme
  if (host === 'dark' || host === 'light') return host
  try {
    if (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark'
  } catch { /* нет matchMedia */ }
  return 'light'
}

/** Пункт меню закрывает свой popover: details не закрывается сам. */
function closeDetails(event) {
  const details = event.currentTarget.closest('details')
  if (details) details.open = false
}

function BrandMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="2.4" />
      <circle cx="5" cy="6" r="1.8" />
      <circle cx="19" cy="6" r="1.8" />
      <circle cx="5" cy="18" r="1.8" />
      <circle cx="19" cy="18" r="1.8" />
      <path d="M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  )
}

function FolderIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 4.5A1.5 1.5 0 0 1 3 3h3l1.5 2H13a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5z" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.5a4 4 0 0 1 8 0c0 2.2.6 3.4 1.2 4.1.3.4 0 .9-.5.9H3.3c-.5 0-.8-.5-.5-.9.6-.7 1.2-1.9 1.2-4.1z" />
      <path d="M6.4 13.2a1.7 1.7 0 0 0 3.2 0" />
    </svg>
  )
}

/** Компактная запись панели в списке боковой панели DSH: только иконка доски. */
export function SidebarView({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <path d="M2 6h12M6 6v7.5M10 6v7.5" />
    </svg>
  )
}

/** Окно метрик одной строкой. */
function formatWindow(window) {
  if (!window?.from || !window?.to) return ''
  return formatTime(window.from) + ' - ' + formatTime(window.to)
}

/** Дерево настроек в плоские строки: секреты приходят как {set} и не раскрываются. */
export function flattenSettings(tree, prefix = '') {
  const rows = []
  for (const [key, value] of Object.entries(tree ?? {})) {
    const path = prefix ? prefix + '.' + key : key
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).join(',') === 'set') {
      rows.push([path, value.set ? '<задан>' : '<не задан>'])
    } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      rows.push(...flattenSettings(value, path))
    } else {
      rows.push([path, value])
    }
  }
  return rows
}

/** Значение настройки для человека: массивы и объекты - JSON, пустое - прочерк. */
function settingText(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'да' : 'нет'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Метрики окна: KPI замеров и распределения по колонкам, статусам и видам событий. */
function MetricsView({ transport }) {
  const metrics = useResource(() => transport.metrics({}), [transport])
  const data = metrics.data
  return (
    <section className="orch-surface orch-scroll" aria-label="Метрики">
      <header className="orch-surface-head">
        <h1 className="orch-h1">Метрики</h1>
        <span className="orch-muted">{formatWindow(data?.window)}</span>
        <button className="orch-btn orch-btn--small" type="button" onClick={metrics.reload} disabled={metrics.status === 'loading'}>Обновить</button>
      </header>
      {metrics.status === 'loading' && !data ? <StateView kind="loading" title="Считаем метрики…" /> : null}
      {metrics.status === 'error' ? (
        <StateView kind="error" {...describeError(metrics.error)} action={<button className="orch-btn" type="button" onClick={metrics.reload}>Повторить</button>} />
      ) : null}
      {data ? (
        <>
          <div className="orch-kpi-row">
            <div className="orch-metric"><span className="orch-metric-value">{data.metrics?.measurements?.count ?? 0}</span><span className="orch-metric-label">Замеров</span></div>
            <div className="orch-metric"><span className="orch-metric-value">{data.metrics?.measurements?.totalMin ?? 0}</span><span className="orch-metric-label">Минут замеров</span></div>
          </div>
          <div className="orch-metric-grid">
            <Distribution title="Карточки по колонкам" values={data.metrics?.cards?.byColumn} />
            <Distribution title="Карточки по статусам" values={data.metrics?.cards?.byStatus} />
            <Distribution title="События по видам" values={data.metrics?.events?.byKind} />
          </div>
        </>
      ) : null}
    </section>
  )
}

/** Краткий текст события журнала: payload.text/reason, иначе усечённый JSON. */
function eventSummary(event) {
  const payload = event.payload ?? {}
  const text = payload.text ?? payload.reason ?? payload.message
  if (typeof text === 'string' && text.trim()) return text
  const json = JSON.stringify(payload)
  if (!json || json === '{}') return ''
  return json.length > 120 ? json.slice(0, 119) + '…' : json
}

/** Журнал store: фильтры kind/card, хвост через роут /journal. */
function JournalView({ transport }) {
  const [draft, setDraft] = useState({ kind: '', card: '' })
  const [applied, setApplied] = useState({ kind: '', card: '' })
  const journal = useResource(() => transport.journal({
    limit: 100,
    ...(applied.kind ? { kind: applied.kind } : {}),
    ...(applied.card ? { card: applied.card } : {}),
  }), [transport, applied.kind, applied.card])
  const events = useMemo(() => [...(journal.data?.events ?? [])].reverse(), [journal.data])

  return (
    <section className="orch-surface orch-board" aria-label="Журнал событий">
      <header className="orch-surface-head">
        <h1 className="orch-h1">Журнал</h1>
        <span className="orch-muted">{events.length} событий</span>
        <button className="orch-btn orch-btn--small" type="button" onClick={journal.reload} disabled={journal.status === 'loading'}>Обновить</button>
      </header>
      <form className="orch-filter-form" onSubmit={(event) => { event.preventDefault(); setApplied({ kind: draft.kind.trim(), card: draft.card.trim() }) }}>
        <label className="orch-field"><span className="orch-field-label">Вид</span>
          <input className="orch-select" value={draft.kind} onChange={(event) => setDraft((prev) => ({ ...prev, kind: event.target.value }))} placeholder="card_moved" aria-label="Фильтр по виду события" />
        </label>
        <label className="orch-field"><span className="orch-field-label">Карточка</span>
          <input className="orch-select" value={draft.card} onChange={(event) => setDraft((prev) => ({ ...prev, card: event.target.value }))} placeholder="k5770" aria-label="Фильтр по карточке" />
        </label>
        <button className="orch-btn orch-btn--primary" type="submit">Показать</button>
        <button className="orch-btn orch-btn--ghost" type="button" onClick={() => { setDraft({ kind: '', card: '' }); setApplied({ kind: '', card: '' }) }}>Сбросить</button>
      </form>
      {journal.status === 'loading' && !journal.data ? <StateView kind="loading" title="Читаем журнал…" /> : null}
      {journal.status === 'error' ? (
        <StateView kind="error" {...describeError(journal.error)} action={<button className="orch-btn" type="button" onClick={journal.reload}>Повторить</button>} />
      ) : null}
      {journal.data ? (events.length ? (
        <div className="orch-journal" role="table" aria-label="События журнала">
          <div className="orch-journal-row orch-journal-head" role="row"><span role="columnheader">Время</span><span role="columnheader">Вид</span><span role="columnheader">Карточка</span><span role="columnheader">Кто · что</span></div>
          {events.map((event) => (
            <div className="orch-journal-row" role="row" key={event.id}>
              <span className="orch-mono" role="cell">{formatTime(event.ts)}</span>
              <span role="cell">{event.kind}</span>
              <span className="orch-mono" role="cell">{event.cardId ?? '—'}</span>
              <span role="cell">{event.agent ?? event.actor ?? 'система'}{eventSummary(event) ? ' · ' + eventSummary(event) : ''}</span>
            </div>
          ))}
        </div>
      ) : <StateView kind="empty" title="Событий нет" text="Фильтры ничего не нашли - сбросьте их или обновите журнал." />) : null}
    </section>
  )
}

/** Настройки store и Соул выбранной роли: только чтение через роуты /settings и /soul. */
function SettingsView({ transport }) {
  const settings = useResource(() => transport.settings(), [transport])
  const [role, setRole] = useState(SOUL_ROLES[0])
  const soul = useResource(() => transport.soul(role), [transport, role])
  const rows = useMemo(() => flattenSettings(settings.data?.settings), [settings.data])

  return (
    <div className="orch-split">
      <section className="orch-surface orch-scroll" aria-label="Настройки оркестратора">
        <header className="orch-surface-head">
          <h1 className="orch-h1">Настройки</h1>
          <button className="orch-btn orch-btn--small" type="button" onClick={settings.reload} disabled={settings.status === 'loading'}>Обновить</button>
        </header>
        {settings.status === 'loading' && !settings.data ? <StateView kind="loading" title="Читаем настройки…" /> : null}
        {settings.status === 'error' ? (
          <StateView kind="error" {...describeError(settings.error)} action={<button className="orch-btn" type="button" onClick={settings.reload}>Повторить</button>} />
        ) : null}
        {rows.length ? (
          <dl className="orch-settings-list">
            {rows.map(([key, value]) => (
              <div className="orch-setting" key={key}><dt className="orch-mono">{key}</dt><dd>{settingText(value)}</dd></div>
            ))}
          </dl>
        ) : (settings.data ? <StateView kind="empty" title="Настроек нет" text="Store отвечает пустым деревом настроек." /> : null)}
      </section>

      <section className="orch-surface orch-scroll" aria-label="Соул роли">
        <header className="orch-surface-head">
          <h1 className="orch-h1">Соул</h1>
          <label className="orch-field">
            <span className="orch-field-label">Роль</span>
            <select className="orch-select" value={role} onChange={(event) => setRole(event.target.value)}>
              {SOUL_ROLES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </header>
        {soul.status === 'loading' && !soul.data ? <StateView kind="loading" title="Читаем Соул…" /> : null}
        {soul.status === 'error' ? (
          <StateView kind="error" {...describeError(soul.error)} action={<button className="orch-btn" type="button" onClick={soul.reload}>Повторить</button>} />
        ) : null}
        {soul.data ? (
          <>
            <h2 className="orch-section-title">Текст Соула</h2>
            <pre className="orch-soul">{soul.data.soul || 'Соул пуст'}</pre>
            <h2 className="orch-section-title">Вставки оркестратора <span className="orch-count">{soul.data.insertions?.length ?? 0}</span></h2>
            {soul.data.insertions?.length ? (
              <ul className="orch-list">
                {soul.data.insertions.map((insertion, index) => <li key={index}><strong>{insertion.author}</strong> · {formatTime(insertion.ts)}<br />{insertion.text}</li>)}
              </ul>
            ) : <p className="orch-muted">Вставок нет</p>}
            <h2 className="orch-section-title">История версий <span className="orch-count">{soul.data.versions?.length ?? 0}</span></h2>
            {soul.data.versions?.length ? (
              <ol className="orch-list">
                {soul.data.versions.map((version) => <li key={version.version}>v{version.version} · {version.changedBy} · {formatTime(version.changedAt)}</li>)}
              </ol>
            ) : <p className="orch-muted">Версий нет</p>}
          </>
        ) : null}
      </section>
    </div>
  )
}

/** Раздел, у которого нет роута панели: честное «не подключён» вместо выдуманных данных. */
function NotConnectedView({ tab }) {
  return (
    <section className="orch-surface" aria-label={tab.label}>
      <StateView kind="empty" title={'«' + tab.label + '» не подключён'} text={notConnected(tab.id).message} />
    </section>
  )
}

/**
 * Каркас панели: шапка и активная вкладка.
 * @param {{transport?: object, initialSearch?: string}} props transport подменяется в тестах.
 */
export function AppShell({ transport: provided, initialSearch = '' }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [path, navigate] = useRoute()
  const [theme, setTheme] = useState(initialTheme)
  const [search, setSearch] = useState(initialSearch)
  const active = TABS.find((tab) => path === tab.path || path.startsWith(tab.path + '/')) ?? TABS[0]

  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark'
      try { globalThis.localStorage?.setItem(THEME_KEY, next) } catch { /* хранилище недоступно */ }
      return next
    })
  }

  const renderTab = () => {
    switch (active.id) {
      case 'board': return <BoardView transport={transport} search={search} onSearch={setSearch} />
      case 'metrics': return <MetricsView transport={transport} />
      case 'journal': return <JournalView transport={transport} />
      case 'settings': return <SettingsView transport={transport} />
      default: return <NotConnectedView tab={active} />
    }
  }

  return (
    <div className="orch-panel-root" data-theme={theme}>
      <header className="orch-header">
        <a className="orch-brand" href="#/board" onClick={(event) => { event.preventDefault(); navigate('/board') }}>
          <span className="orch-brand-mark" aria-hidden="true"><BrandMark /></span>
          <span className="orch-brand-name">Оркестратор</span>
        </a>
        <div className="orch-search" role="search">
          <SearchIcon />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') navigate('/board') }}
            placeholder="Поиск по доске"
            aria-label="Поиск по карточкам доски"
          />
          {search ? <button className="orch-search-clear" type="button" onClick={() => setSearch('')} aria-label="Очистить поиск">×</button> : null}
        </div>
        <nav className="orch-tabs" aria-label="Разделы оркестратора">
          {TABS.map((tab) => (
            <a
              key={tab.id}
              className="orch-tab"
              href={'#' + tab.path}
              aria-current={active.id === tab.id ? 'page' : undefined}
              onClick={(event) => { event.preventDefault(); navigate(tab.path) }}
            >
              {tab.label}
            </a>
          ))}
        </nav>
        <div className="orch-header-right">
          <span className="orch-project" title="Проект"><FolderIcon /><span className="orch-project-name">{PROJECT_NAME}</span></span>
          <button
            className="orch-icon-btn"
            type="button"
            onClick={toggleTheme}
            aria-label={'Переключить тему (сейчас ' + (theme === 'dark' ? 'тёмная' : 'светлая') + ')'}
            title={'Тема: ' + (theme === 'dark' ? 'тёмная' : 'светлая')}
          >
            {theme === 'dark' ? <MoonIcon /> : <SunIcon />}
          </button>
          <details className="orch-pop">
            <summary className="orch-icon-btn" aria-label="Уведомления" title="Уведомления"><BellIcon /></summary>
            <div className="orch-pop-menu">
              <p className="orch-pop-title">Уведомления</p>
              <p className="orch-muted">Новых уведомлений нет.</p>
              <button className="orch-menu-item" type="button" onClick={(event) => { closeDetails(event); navigate('/journal') }}>Открыть журнал</button>
            </div>
          </details>
          <details className="orch-pop">
            <summary className="orch-avatar" aria-label="Профиль">DD</summary>
            <div className="orch-pop-menu">
              <p className="orch-pop-title">Владелец</p>
              <p className="orch-muted">DD · локальный режим</p>
              <button className="orch-menu-item" type="button" onClick={(event) => { closeDetails(event); navigate('/settings') }}>Настройки оркестратора</button>
              <button className="orch-menu-item" type="button" onClick={(event) => { closeDetails(event); navigate('/journal') }}>Журнал событий</button>
            </div>
          </details>
        </div>
      </header>
      <main className="orch-content">{renderTab()}</main>
    </div>
  )
}
