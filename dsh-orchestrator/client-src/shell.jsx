/**
 * S1 · каркас панели и шапка, перенесённые 1:1 из макета
 * provisions/orchestrator-panel-app: ShellLayout, ShellHeader, ThemeProvider,
 * GlobalSearch и NotificationCenter вместе с токенами и стилями.
 *
 * Стили живут строкой в этом файле и вставляются внутрь @scope (.orch-panel-root):
 * панель не красит чужой DSH UI. Стили S2 (доска) - в screens/board.jsx, рядом с её разметкой.
 */
import React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { BoardView } from './screens/board.jsx'
import { CardDrawer } from './screens/drawer.jsx'
import { StateView } from './screens/placeholder.jsx'
import { MetricsScreen } from './screens/metrics.jsx'
import { Component as JournalScreen } from './screens/journal.jsx'
import { Component as SidebarScreen } from './screens/sidebar.jsx'
import { Component as SettingsScreen } from './screens/settings.jsx'
import { Component as SoulView, historyComponent as SoulHistoryView } from './screens/soul.jsx'
import { Component as NotificationsScreen } from './screens/notifications.jsx'
import { Component as EpicScreen } from './screens/epic.jsx'
import { Component as ReviewQueueScreen } from './screens/review-queue.jsx'
import { Component as ReleasesScreen } from './screens/releases.jsx'
import { Component as ExperimentsScreen, settingsComponent as ExperimentsSettingsScreen } from './screens/experiments.jsx'
import { Component as AgentsScreen } from './screens/agents.jsx'
import { Component as NewCardScreen } from './screens/new-card.jsx'
import { Component as TickReportScreen } from './screens/tick-report.jsx'
import { Component as ModelWizardScreen } from './screens/model-wizard.jsx'
import { Component as ImprovementsScreen } from './screens/improvements.jsx'
import { GlobalSearch } from './screens/search.jsx'
import { createTransport } from './transport.js'
import { readUiPrefs, updateUiPrefs } from './ui-prefs.js'
import { runWhenActive } from './polling.js'
import { resourceOfPath, warmFeeds } from './warmup.js'

/** id клиента: им же помечается <style>, чтобы хост знал владельца. */
export const PANEL_ID = '@local/dsh-orchestrator'
export const PROJECT_NAME = 'meal-provisioning'
const THEME_KEY = 'panel.theme'

/** Табы шапки: порядок и подписи - ShellHeader макета. */
export const TABS = Object.freeze([
  { id: 'board', path: '/board', label: 'Доска' },
  { id: 'agents', path: '/agents', label: 'Агенты' },
  { id: 'releases', path: '/releases', label: 'Релизы' },
  { id: 'metrics', path: '/metrics', label: 'Метрики' },
  { id: 'journal', path: '/journal', label: 'Журнал' },
  { id: 'settings', path: '/settings', label: 'Настройки' },
])

/**
 * Стили панели: все селекторы скоупятся контейнером панели.
 * Порядок важен: CSS S1 идёт после S2, поэтому токены дизайна
 * (color-scheme, шрифт) побеждают старый набор доски.
 */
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

/** id карточки из hash-маршрута #/card/<id>: маршрут открывает drawer поверх доски. */
function cardIdFromPath(path) {
  const match = /^\/card\/([^/]+)$/.exec(path)
  return match ? match[1] : null
}

/** Тема панели как в ThemeProvider макета: светлая / тёмная / системная. */
function storedThemeChoice() {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch { /* приватный режим без localStorage */ }
  return 'light'
}

function systemTheme() {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function usePanelTheme() {
  const [choice, setChoice] = useState(storedThemeChoice)
  const [system, setSystem] = useState(systemTheme)
  useEffect(() => {
    const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)')
    if (!media) return
    const onChange = () => setSystem(media.matches ? 'dark' : 'light')
    media.addEventListener?.('change', onChange)
    return () => media.removeEventListener?.('change', onChange)
  }, [])
  useEffect(() => {
    try { globalThis.localStorage?.setItem(THEME_KEY, choice) } catch { /* приватный режим */ }
  }, [choice])
  const cycle = useCallback(() => {
    setChoice((current) => (current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light'))
  }, [])
  return { choice, resolved: choice === 'system' ? system : choice, cycle }
}

/** Активный таб по пути: та же карта, что activeTab у ShellHeader. */
function activeTab(path) {
  if (path.startsWith('/agents')) return 'agents'
  if (path.startsWith('/releases')) return 'releases'
  if (path.startsWith('/metrics') || path.startsWith('/improvements')) return 'metrics'
  if (path.startsWith('/journal')) return 'journal'
  if (path.startsWith('/settings')) return 'settings'
  return 'board'
}

/** Ссылка панели: hash-роутинг вместо react-router. */
function PanelLink({ to, navigate, children, ...rest }) {
  return (
    <a href={'#' + to} {...rest} onClick={(event) => { event.preventDefault(); navigate(to) }}>
      {children}
    </a>
  )
}

/** Знак бренда: тот же SVG, что у ShellHeader макета. */
function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="2.4" />
      <circle cx="5" cy="6" r="1.8" />
      <circle cx="19" cy="6" r="1.8" />
      <circle cx="5" cy="18" r="1.8" />
      <circle cx="19" cy="18" r="1.8" />
      <path d="M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" />
    </svg>
  )
}

const HINT_STYLE = { margin: 0, padding: '8px 14px', color: 'var(--text-muted)', fontSize: 'var(--fs-small)', lineHeight: 'var(--lh-small)' }

/** Колокол шапки: поповер уведомлений, как NotificationCenter макета (список пока пуст). */
function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event) => { if (!wrapRef.current?.contains(event.target)) setOpen(false) }
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        className="app-bell"
        type="button"
        aria-label="Уведомления, 0 непрочитанных"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <i className="i i-bell" aria-hidden="true" />
      </button>
      {open ? (
        <div className="notif-center" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 100 }}>
          <div className="notif-head">
            <span className="notif-title">Уведомления</span>
            <button className="notif-readall" type="button" disabled>Прочитать все</button>
          </div>
          <div className="notif-list">
            <p style={HINT_STYLE}>Уведомлений нет</p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Шапка панели: бренд, поиск, табы, проект, тема, боковая панель, уведомления, профиль. */
function ShellHeader({ path, navigate, theme, transport, onSearch }) {
  const active = activeTab(path)
  const themeLabel = theme.choice === 'system' ? 'системная' : theme.choice === 'light' ? 'светлая' : 'тёмная'

  return (
    <header className="app-header">
      {/* поиск живёт в левой колонке шапки: правая уже занята проектом и иконками */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <PanelLink className="app-brand" to="/board" navigate={navigate} aria-label="Оркестратор — доска">
          <span className="app-brand-mark" aria-hidden="true"><BrandMark /></span>
          <span className="app-brand-name">Оркестратор</span>
        </PanelLink>
        <GlobalSearch transport={transport} navigate={navigate} onSearch={onSearch} />
      </div>

      <nav className="app-tabs" data-active={active} aria-label="Разделы оркестратора">
        {TABS.map((tab) => (
          <PanelLink key={tab.id} className={'app-tab t-' + tab.id} to={tab.path} navigate={navigate}>{tab.label}</PanelLink>
        ))}
      </nav>

      <div className="app-header-right">
        <button className="app-project" type="button" aria-label={'Проект: ' + PROJECT_NAME}>
          <i className="i i-folder" aria-hidden="true" />
          <span className="app-project-name">{PROJECT_NAME}</span>
          <i className="i i-chev-down" aria-hidden="true" />
        </button>
        <button
          className="btn-icon tip"
          type="button"
          data-tip={'Тема: ' + themeLabel}
          aria-label={'Переключить тему (сейчас ' + themeLabel + ')'}
          onClick={theme.cycle}
        >
          <i className={'i ' + (theme.resolved === 'dark' ? 'i-moon' : 'i-sun')} aria-hidden="true" />
        </button>
        <NotificationCenter />
        <details className="app-profile">
          <summary className="app-avatar" aria-label="Профиль — DD">DD</summary>
          <div className="app-profile-menu">
            <div className="app-profile-id">
              <span className="app-avatar" aria-hidden="true">DD</span>
              <span className="app-profile-meta">
                <strong>Владелец</strong>
                <span>DD · {PROJECT_NAME}</span>
              </span>
            </div>
            <PanelLink className="app-profile-link" to="/settings" navigate={navigate}>
              <i className="i i-sliders" aria-hidden="true" />Настройки оркестратора
            </PanelLink>
            <PanelLink className="app-profile-link" to="/notifications" navigate={navigate}>
              <i className="i i-bell" aria-hidden="true" />Уведомления
            </PanelLink>
            <p className="app-profile-foot">Версия 1.0 · локальный режим</p>
          </div>
        </details>
      </div>
    </header>
  )
}

/** Раздел, который ещё не перенесён: честная заглушка вместо пустого экрана. */
function PendingView({ tab }) {
  return (
    <section className="surface-panel" aria-label={tab.label}>
      <StateView
        kind="empty"
        title={'Раздел «' + tab.label + '» ещё не перенесён'}
        text="Экран переносится отдельной карточкой из макета provisions/orchestrator-panel-app."
      />
    </section>
  )
}

/** Содержимое активного маршрута: доска готова, остальные разделы ждут переноса. */
function RouteContent({ path, transport, search, onSearch }) {
  // #/card/<id> - доска под drawer'ом: drawer рисует AppShell, потому что он оверлей.
  if (cardIdFromPath(path) || path === '/board' || path.startsWith('/board/')) {
    return <BoardView transport={transport} search={search} onSearch={onSearch} />
  }
  if (path === '/metrics/experiments') {
    return <ExperimentsScreen transport={transport} />
  }
  if (path === '/agents' || path.startsWith('/agents/')) {
    return <AgentsScreen transport={transport} />
  }
  if (path === '/new-card' || path.startsWith('/new-card/')) {
    return <NewCardScreen transport={transport} />
  }
  if (path === '/tick-report' || path.startsWith('/tick-report/')) {
    return <TickReportScreen transport={transport} />
  }
  if (path === '/model-wizard' || path.startsWith('/model-wizard/')) {
    return <ModelWizardScreen transport={transport} />
  }
  if (path === '/settings/experiments') {
    return <ExperimentsSettingsScreen transport={transport} />
  }
  if (path === '/improvements' || path.startsWith('/improvements/')) {
    return <ImprovementsScreen transport={transport} />
  }
  if (path === '/metrics' || path.startsWith('/metrics/')) {
    return <MetricsScreen transport={transport} />
  }
  if (path === '/journal' || path.startsWith('/journal/')) {
    return <JournalScreen transport={transport} />
  }
  if (path === '/sidebar' || path.startsWith('/sidebar/')) {
    return <SidebarScreen transport={transport} />
  }
  if (path === '/notifications' || path.startsWith('/notifications/')) {
    return <NotificationsScreen transport={transport} />
  }
  if (path === '/epic' || path.startsWith('/epic/')) {
    return <EpicScreen transport={transport} />
  }
  if (path === '/review-queue' || path.startsWith('/review-queue/')) {
    return <ReviewQueueScreen transport={transport} />
  }
  if (path === '/releases' || path.startsWith('/releases/')) {
    return <ReleasesScreen transport={transport} />
  }
  if (path === '/settings/soul/history') {
    return <SoulHistoryView transport={transport} />
  }
  if (path === '/settings/soul') {
    return <SoulView transport={transport} />
  }
  if (path === '/settings' || path.startsWith('/settings/')) {
    return <SettingsScreen transport={transport} route={path} />
  }
  const tab = TABS.find((item) => path === item.path || path.startsWith(item.path + '/'))
  return <PendingView tab={tab ?? TABS[0]} />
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

/** Каркас панели (S1): корень темы, шапка и контент активной вкладки. */
export function AppShell({ transport: provided, initialSearch = '' }) {
  const transport = useMemo(() => provided ?? createTransport(), [provided])
  const [path, navigate] = useRoute()
  // Поиск доски переживает перемонтирование панели; явный initialSearch важнее сохранённого.
  const [search, setSearchState] = useState(() => initialSearch || readUiPrefs().boardSearch)
  const setSearch = useCallback((value) => {
    setSearchState(value)
    updateUiPrefs((prefs) => ({ ...prefs, boardSearch: typeof value === 'string' ? value : '' }))
  }, [])
  const theme = usePanelTheme()
  const cardId = cardIdFromPath(path)
  const warmedRef = useRef(false)
  // Маршрут на момент открытия панели: прогрев не зависит от переключений вкладок.
  const initialPathRef = useRef(path)

  // Прогрев всех лент - один раз при открытии панели и только когда её видно:
  // в скрытой вкладке или окне без фокуса ничего не запрашиваем.
  useEffect(() => {
    if (warmedRef.current) return undefined
    const skip = resourceOfPath(initialPathRef.current)
    return runWhenActive(() => {
      warmedRef.current = true
      void warmFeeds(transport, { skip })
    })
  }, [transport])

  return (
    <div className="orch-panel-root" data-dsh-panel="orchestrator" data-theme={theme.resolved}>
      <div className="panel-full app-shell">
        <ShellHeader path={path} navigate={navigate} theme={theme} transport={transport} onSearch={setSearch} />
        <main className="content-wrap shell-main">
          <RouteContent path={path} transport={transport} search={search} onSearch={setSearch} />
        </main>
        {cardId ? (
          <CardDrawer
            cardId={cardId}
            transport={transport}
            onClose={() => navigate('/board')}
            onOpenCard={(id) => navigate('/card/' + id)}
          />
        ) : null}
      </div>
    </div>
  )
}