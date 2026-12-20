/**
 * S2 · Доска, перенесённая 1:1 из макета provisions/orchestrator-panel-app:
 * BoardView, BoardColumn, BoardToolbar, FilterBar, карточка и CSS доски.
 *
 * Данные - только реальный транспорт client-src/transport.js: GET /board отдаёт
 * колонки и краткие карточки store, move - перенос карточки. Моков и INITIAL_CARDS нет.
 * Состояния loading/empty/error/offline - уже перенесённый S10 (screens/states.jsx).
 *
 * CSS доски живёт строкой в этом файле: сборка клиента - esbuild без CSS-загрузчика,
 * поэтому отдельный styles/board.css не попал бы в бандл (так же устроен STATES_CSS).
 */
import React from 'react'
import { CardDrawer } from './drawer.jsx'
import { columnFlags, epicIndex, lockOf, progressOf } from './epic.jsx'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import EPIC_CSS from '../styles/epic-css.js'
import EPIC_FRAME_CSS from '../styles/epic-frame-css.js'
import { cardTimeView, columnTimeView } from './board-time.js'
import { countInProgress, visibleColumnCards } from '../board-data.js'
import { epicTone } from './epic-color.js'
import { StateView, STATES_CSS } from './states.jsx'
import { StatusMark, statusConfirmText, statusPatch } from './status-toggle.jsx'
import { STATUS_TOGGLE_CSS } from '../styles/components-css.js'
import { isDeprecatedSetting } from '../../lib/store/settings-audit.mjs'
import { createTransport } from '../transport.js'
import { readUiPrefs, toggledFlag, updateUiPrefs } from '../ui-prefs.js'
import { useBoardSource } from '../board-source.js'

/** Ключ колонки, перенос в которую требует подтверждения (как DONE_TITLE в card tools). */
const DONE_TITLE = 'done'

/** Пустые фильтры: '' значит «условие не задано». */
const EMPTY_FILTERS = Object.freeze({
  column: '', status: '', type: '', priority: '', complexity: '', agent: '', tag: '',
})

/** Порядок полей панели фильтров и их подписи (данные, которые реально есть у карточки). */
const FILTER_KEYS = Object.freeze(['column', 'status', 'type', 'priority', 'complexity', 'agent', 'tag'])
const FILTER_LABELS = Object.freeze({
  column: 'Колонка', status: 'Статус', type: 'Тип', priority: 'Приоритет',
  complexity: 'Сложность', agent: 'Агент', tag: 'Тег',
})

/** Шаг прокрутки стрелками доски: ширина стандартной колонки. */
const ARROW_STEP = 288

/** Подпись отключённого контрола: действие без роута панели не притворяется живым. */
const NOT_CONNECTED_TITLE = 'Не подключено: у панели нет роута для этого действия'

/** Рычаги авто-режима тулбара: подпись макета -> ключ реестра настроек store (§O.6). */
const AUTO_LEVERS = Object.freeze([
  Object.freeze({ label: 'Авто-пуш', key: 'release.autoPush', tip: 'Автоматически пушить релизную ветку после зелёных проверок' }),
  Object.freeze({ label: 'Авто-мерж ПР', key: 'release.autoMergePr', tip: 'Автоматически мержить PR релиза после зелёного CI' }),
  Object.freeze({ label: 'Авто-ретраи', key: 'automation.autoRetry', tip: 'Автоматически повторять упавший шаг агента' }),
  Object.freeze({ label: 'Failover модели', key: 'automation.failoverModels', tip: 'Переключаться на резервную модель, если основная недоступна' }),
].filter((lever) => !isDeprecatedSetting(lever.key)))

/** Переключатели тулбара: подпись -> ключ реестра настроек store. */
const SWITCH_LEVERS = Object.freeze([
  Object.freeze({ title: 'Приём из Triage', key: 'board.intakeOpen', aria: 'Приём из Triage открыт', tip: 'Брать новые карточки из Triage в работу' }),
  Object.freeze({ title: 'Ручной режим', key: 'flow.manualMode', aria: 'Ручной режим', tip: 'Этапы не берут карточки сами: карточку запускает оркестратор' }),
].filter((lever) => !isDeprecatedSetting(lever.key)))

/** Колонка с действиями релиза (Pre-release) - по заголовку, как Done в card tools. */
const PRE_RELEASE_TITLE = 'pre-release'

export const BOARD_CSS = `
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
  ${EPIC_FRAME_CSS}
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
  ${STATUS_TOGGLE_CSS}

  /* ---------- полосы ошибки и подтверждения ---------- */
  .board-alert, .board-confirm, .board-note, .board-release { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid var(--danger); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
  .board-alert .i, .board-confirm .i, .board-note .i, .board-release .i { --sz: 14px; }
  .board-alert .btn, .board-confirm .btn, .board-note .btn, .board-release .btn { margin-left: auto; }
  .board-confirm, .board-release { border-bottom-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  .board-note { border-bottom-color: var(--success); background: color-mix(in srgb, var(--success) 10%, var(--surface)); color: var(--text); }
  .board-release .input { flex: 1 1 200px; min-width: 160px; height: 28px; }

  /* ---------- футер ---------- */
  .panel-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 40px; padding: 0 12px; border-top: 1px solid var(--border); background: var(--surface); }
/* Занятость тихого повтора: старые данные на экране, иконка обновления крутится. */
.btn .i.is-spinning { animation: board-spin 1.4s linear infinite; transform-origin: center; }
  .footer-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
  .footer-meta .sep { color: var(--text-muted); }

  /* ---------- состояния S10 внутри доски ---------- */
  .board-state { flex: 1; min-height: 0; background: var(--surface); }
  .board-state .state-body, .board-state .state-stack { flex: 1; }

  /* ---------- стек эпика: S9 (epic.jsx) внутри колонки ---------- */
  .board-epic .epic-foot .btn { width: 100%; justify-content: center; }
}
`

/** Уникальные непустые значения поля карточек (или тегов) по алфавиту. */
function uniqueValues(cards, pick) {
  const values = new Set()
  for (const card of cards) for (const value of pick(card)) if (value) values.add(value)
  // Поля карточек бывают числами (complexity, orderNo): сравниваем строковые представления.
  return [...values].sort((a, b) => String(a).localeCompare(String(b)))
}

/** Варианты значений для селектов панели фильтров из реального ответа доски. */
function filterOptions(data) {
  const plain = (values) => values.map((value) => ({ value, label: value }))
  return {
    column: data.columns.map((column) => ({ value: column.id, label: column.title })),
    status: plain(uniqueValues(data.cards, (card) => [card.status])),
    type: plain(uniqueValues(data.cards, (card) => [card.type])),
    priority: plain(uniqueValues(data.cards, (card) => [card.priority])),
    complexity: plain(uniqueValues(data.cards, (card) => [card.complexity])),
    agent: plain(uniqueValues(data.cards, (card) => [card.agent])),
    tag: plain(uniqueValues(data.cards, (card) => card.tags ?? [])),
  }
}

/** Карточка проходит все условия сразу: поиск по id/тексту/агенту/тегам и каждый фильтр. */
function cardMatches(card, filters, search) {
  const query = search.trim().toLowerCase()
  if (query) {
    const haystack = [card.id, card.title, card.agent, ...(card.tags ?? [])].join(' ').toLowerCase()
    if (!haystack.includes(query)) return false
  }
  if (filters.column && card.columnId !== filters.column) return false
  if (filters.status && card.status !== filters.status) return false
  if (filters.type && card.type !== filters.type) return false
  if (filters.priority && card.priority !== filters.priority) return false
  if (filters.complexity && card.complexity !== filters.complexity) return false
  if (filters.agent && card.agent !== filters.agent) return false
  if (filters.tag && !(card.tags ?? []).includes(filters.tag)) return false
  return true
}

/** Активные условия строкой чипов: значение фильтра берётся из вариантов, а не из сырого id. */
function activeFilterItems(filters, search, options) {
  const items = FILTER_KEYS
    .filter((key) => filters[key])
    .map((key) => {
      const match = options[key].find((option) => option.value === filters[key])
      return { key, label: FILTER_LABELS[key] + ': ' + (match?.label ?? filters[key]) }
    })
  if (search.trim()) items.push({ key: 'search', label: 'Поиск: ' + search.trim() })
  return items
}

/** Значение настройки из дерева GET /settings: 'board.mode' -> settings.board.mode. */
function settingValue(settings, key, fallback) {
  let node = settings
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return fallback
    node = node[part]
  }
  return node === undefined || node === null ? fallback : node
}

/** Активный релиз store: тот, что уже в пуше/ПР; иначе релиз выбирается вручную. */
function activeRelease(releases) {
  return releases.find((release) => release.status === 'pushing' && !release.blocked) ?? null
}

/** Текст исхода действия релиза: итог проверок, пуша или блокировки мержей. */
function releaseMessage(tool, result) {
  if (tool === 'releaseChecks') {
    const failed = Array.isArray(result?.failedRequired) && result.failedRequired.length
      ? ' (обязательные: ' + result.failedRequired.join(', ') + ')'
      : ''
    return 'Проверки: пройдено ' + (result?.passed ?? 0) + ', упало ' + (result?.failed ?? 0) + failed
  }
  if (tool === 'releasePush') {
    if (result?.ok === false) return 'Пуш остановлен: ' + (result?.message ?? result?.code ?? 'причина не указана')
    if (result?.merged) return 'Релиз отправлен: ПР смержен'
    if (result?.prUrl) return 'Релиз отправлен, ПР создан: ' + result.prUrl
    return result?.message ?? 'Релиз отправлен'
  }
  if (tool === 'releaseBlock') {
    return 'Мержи в релиз ' + (result?.id ?? '') + ' заблокированы' + (result?.blockReason ? ': ' + result.blockReason : '')
  }
  return 'Готово'
}

/** Строка режима в сводке доски: канбан или релизы; без данных - честно «не подключено». */
function modeTitle(settings) {
  if (settings === null) return 'режим не подключён'
  return settingValue(settings, 'board.mode', 'kanban') === 'release' ? 'Режим: релизы' : 'Режим: канбан'
}

/** Строка релиза в сводке: id и статус выбранного релиза, иначе «не выбран». */
function releaseLine(release) {
  if (!release) return 'релиз не выбран'
  return 'релиз ' + release.id + ' · ' + (release.status ?? 'без статуса')
}

/**
 * Рычаги тулбара и действия релиза: состояние - GET /settings и GET /releases,
 * мутации - settingsChange и release-инструменты. После каждой мутации состояние
 * перечитывается из store, поэтому кнопки показывают сохранённое, а не догадку.
 */
function useLevers(transport) {
  const supported = useMemo(() => ({
    settings: typeof transport?.settings === 'function',
    change: typeof transport?.settingsChange === 'function',
    releases: typeof transport?.releases === 'function',
    checks: typeof transport?.releaseChecks === 'function',
    push: typeof transport?.releasePush === 'function',
    block: typeof transport?.releaseBlock === 'function',
  }), [transport])
  const [loaded, setLoaded] = useState({ settings: null, releases: [] })
  const [pending, setPending] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)
  const [selected, setSelected] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const refresh = useCallback(async () => {
    if (!supported.settings && !supported.releases) return
    const [settingsAnswer, releasesAnswer] = await Promise.all([
      supported.settings ? transport.settings() : Promise.resolve(null),
      supported.releases ? transport.releases() : Promise.resolve(null),
    ])
    setLoaded({
      settings: supported.settings ? (settingsAnswer?.settings ?? {}) : null,
      releases: supported.releases && Array.isArray(releasesAnswer?.releases) ? releasesAnswer.releases : [],
    })
  }, [transport, supported])

  useEffect(() => {
    let alive = true
    refresh().catch((cause) => {
      if (alive) setError('Не удалось загрузить рычаги и релизы: ' + (cause?.message ?? cause))
    })
    return () => { alive = false }
  }, [refresh])

  const currentRelease = useMemo(() => {
    const id = selected ?? activeRelease(loaded.releases)?.id ?? ''
    return loaded.releases.find((release) => release.id === id) ?? null
  }, [loaded.releases, selected])

  const change = useCallback(async (key, value) => {
    if (!supported.change) {
      setError(NOT_CONNECTED_TITLE)
      return false
    }
    setPending(key)
    setError(null)
    setNotice(null)
    try {
      await transport.settingsChange({ key, value, ownerInstruction: null })
      await refresh()
      return true
    } catch (cause) {
      setError('Не удалось сохранить «' + key + '»: ' + (cause?.message ?? cause))
      return false
    } finally {
      setPending(null)
    }
  }, [transport, supported.change, refresh])

  const runRelease = useCallback(async (tool, args) => {
    if (typeof transport?.[tool] !== 'function') {
      setError(NOT_CONNECTED_TITLE)
      return false
    }
    setPending(tool)
    setError(null)
    setNotice(null)
    try {
      const result = await transport[tool](args)
      if (result?.ok === false) setError(releaseMessage(tool, result))
      else setNotice(releaseMessage(tool, result))
      await refresh()
      return result?.ok !== false
    } catch (cause) {
      setError('Не удалось выполнить «' + tool + '»: ' + (cause?.message ?? cause))
      return false
    } finally {
      setPending(null)
    }
  }, [transport, refresh])

  const request = useCallback((kind) => {
    if (currentRelease) setConfirm({ kind, release: currentRelease, reason: '' })
  }, [currentRelease])

  const confirmAction = useCallback(async () => {
    if (!confirm) return
    const ok = confirm.kind === 'push'
      ? await runRelease('releasePush', { release: confirm.release.id, confirm: true })
      : await runRelease('releaseBlock', { release: confirm.release.id, reason: confirm.reason.trim() || null })
    if (ok) setConfirm(null)
  }, [confirm, runRelease])

  return {
    ready: loaded.settings !== null,
    settings: loaded.settings,
    releases: loaded.releases,
    currentRelease,
    selectedReleaseId: currentRelease?.id ?? '',
    selectRelease: setSelected,
    pending,
    busy: pending !== null,
    error,
    notice,
    confirm,
    setConfirmReason: (reason) => setConfirm((prev) => (prev ? { ...prev, reason } : prev)),
    dismiss: () => { setError(null); setNotice(null) },
    change,
    runRelease,
    request,
    confirmAction,
    cancelConfirm: () => setConfirm(null),
    supported,
  }
}

/** Карточка доски: id, приоритет, сложность, заголовок, статус, агент, теги. */
function BoardCard({ card, dnd, column, onStatus }) {
  const dragging = dnd.dragId === card.id
  // Ребёнок эпика (parent из store) получает пунктирную обводку тона эпика (k5936).
  const epicRole = card.parent ? 'child' : undefined
  // Время - из полей сервера: неначатая «~60 мин», в работе «осталось ~25 мин», перерасход акцентом.
  const time = cardTimeView(card, column)
  return (
    <article
      className={'task-card' + (dragging ? ' is-dragging' : '')}
      draggable
      onClick={() => dnd.onOpen?.(card.id)}
      data-type={card.type ?? 'feat'}
      data-priority={card.priority ?? 'P2'}
      data-status={card.status ?? 'waiting'}
      data-epic={epicRole ? epicTone(card.parent) : undefined}
      data-epic-role={epicRole}
      aria-label={card.id + ': ' + card.title}
      onDragStart={(event) => {
        event.dataTransfer?.setData('text/plain', card.id)
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
        dnd.onDragStart(card.id)
      }}
      onDragEnd={dnd.onDragEnd}
    >
      <span className="task-card__surface">
        <span className="tc-top">
          <span className="tc-id">{card.id}</span>
          {card.priority ? <span className="tc-crit"><i className="tc-crit-dot" aria-hidden="true" />{card.priority}</span> : null}
          {card.complexity ? <span className="tc-c">{card.complexity}</span> : null}
        </span>
        <span className="tc-title">{card.title}</span>
        <span className="tc-meta">
          <StatusMark
            status={card.status ?? 'waiting'}
            statusReason={card.statusReason}
            iconClass="tc-status"
            onToggle={onStatus ? (next) => onStatus(card.id, next) : undefined}
          />
          {card.agent ? <span className="tc-agent">{card.agent}</span> : null}
          {card.tags?.length ? <span className="tc-tags">{card.tags.join(' · ')}</span> : null}
          {time ? <span className={'tc-time' + (time.overrun ? ' is-overrun' : '')} title={time.title}>{time.text}</span> : null}
        </span>
      </span>
    </article>
  )
}

/** Прогресс стека: готово N из M и полоса - разметка S9 из epic.jsx. */
function EpicProgress({ progress }) {
  return (
    <div className="epic-progress">
      <span className="epic-progress-text">готово {progress.done} из {progress.total}</span>
      <span className="epic-progress-percent">{progress.percent}%</span>
      <span
        className="epic-progress-bar"
        role="progressbar"
        aria-label="Прогресс эпика"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
      >
        <span className="epic-progress-fill" style={{ width: progress.percent + '%' }} />
      </span>
    </div>
  )
}

/** Ребёнок эпика в стеке доски: ордер, статус, колонка, заголовок; недоступный - с замком. */
function EpicChildRow({ child, order, lock, onOpen, dnd, epicId }) {
  const current = child.status === 'running'
  const dragging = dnd?.dragId === child.id
  return (
    <div className={'d1-epic-child' + (lock.locked ? ' is-locked' : '') + (current ? ' is-current' : '') + (dragging ? ' is-dragging' : '')}>
      <span className={'d1-order' + (lock.locked ? ' is-locked' : '')} aria-hidden="true">
        {lock.locked ? <i className="i i-lock" /> : order}
      </span>
      <div
        className="d1-epic-child-card"
        data-epic={epicTone(epicId ?? child.parent ?? '')}
        data-epic-role="child"
        role="button"
        tabIndex={0}
        draggable
        aria-label={'Открыть карточку ' + child.id + ': ' + child.title}
        onClick={onOpen}
        onDragStart={(event) => {
          event.dataTransfer?.setData('text/plain', child.id)
          if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
          dnd?.onDragStart?.(child.id)
        }}
        onDragEnd={dnd?.onDragEnd}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onOpen()
          }
        }}
      >
        <div className="d1-child-top">
          <span className="tc-id">{child.id}</span>
          <i
            className="i status-i"
            data-status={child.status ?? 'waiting'}
            role="img"
            aria-label={'Статус: ' + (child.status ?? 'waiting')}
            title={child.statusReason || undefined}
          />
          <span className="d1-child-col">{child.column ?? child.columnId ?? ''}</span>
        </div>
        <span className="d1-child-title">{child.title}</span>
        {current ? <span className="d1-current">в работе</span> : null}
        {lock.locked ? <span className="d1-lock" title={lock.reason}><i className="i i-lock" /></span> : null}
      </div>
    </div>
  )
}

/**
 * Эпик на доске: S9-стек (epic.jsx) - карточка-стопка с числом детей,
 * раскрытие вниз в детей по orderNo с прогрессом и замками. Дети и прогресс -
 * из GET /board, без моков.
 */
function EpicStack({ epic, stack, flags, onOpenCard, dnd }) {
  const [open, setOpen] = useState(() => Boolean(readUiPrefs().openEpics[epic.id]))
  const toggle = useCallback(() => {
    setOpen((value) => !value)
    updateUiPrefs((prefs) => ({ ...prefs, openEpics: toggledFlag(prefs.openEpics, epic.id) }))
  }, [epic.id])
  const progress = progressOf(stack, flags.done)

  return (
    <div className={'orch-epic board-epic d1-epic' + (open ? ' is-open is-opening' : '')}>
      <button data-tip={(open ? 'Свернуть' : 'Развернуть') + ' эпик ' + epic.id + ': ' + epic.title}
        className="task-card d1-stack-card"
        type="button"
        aria-expanded={open}
        aria-label={epic.id + ': ' + epic.title}
        data-type={epic.type ?? 'feat'}
        data-priority={epic.priority ?? 'P2'}
        data-status={epic.status ?? 'waiting'}
        data-epic={epicTone(epic.id)}
        onClick={toggle}
      >
        <span className="tc-layers" aria-hidden="true"><i className="tc-layer l2" /><i className="tc-layer l1" /></span>
        <span className="task-card__surface">
          <span className="tc-top">
            <span className="tc-id">{epic.id}</span>
            <span className="tc-crit"><i className="tc-crit-dot" aria-hidden="true" />{epic.priority ?? 'P2'}</span>
            {epic.complexity ? <span className="tc-c">{epic.complexity}</span> : null}
          </span>
          <span className="tc-title">{epic.title}</span>
          <span className="tc-meta">
            <i
              className="i status-i tc-status"
              data-status={epic.status ?? 'waiting'}
              role="img"
              aria-label={'Статус: ' + (epic.status ?? 'waiting')}
              title={epic.statusReason || undefined}
            />
            {epic.agent ? <span className="tc-agent">{epic.agent}</span> : null}
            <span className="tc-done">готово {progress.done}/{progress.total}</span>
            <i className="i i-chev-down tc-chevron" aria-hidden="true" />
          </span>
        </span>
        <span className="tc-stack" aria-hidden="true">
          <i className="tc-stack-layer a" /><i className="tc-stack-layer b" /><i className="tc-stack-layer c" />
          <span className="tc-stack-n">{stack.length}</span>
        </span>
      </button>
      {open ? (
        <div className="d1-epic-children">
          <div className="d1-epic-children-inner">
            <EpicProgress progress={progress} />
            {stack.map((child, index) => (
              <EpicChildRow
                key={child.id}
                child={child}
                order={index + 1}
                lock={lockOf(stack, index, flags.free)}
                onOpen={() => onOpenCard?.(child.id)}
                dnd={dnd}
                epicId={epic.id}
              />
            ))}
            <div className="epic-foot">
              <button data-tip="Открыть карточку эпика в drawer" className="btn btn-secondary btn-sm epic-add" type="button" onClick={() => onOpenCard?.(epic.id)}>
                <i className="i i-chev-right" aria-hidden="true" />
                Открыть карточку эпика
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Колонка доски: счётчик, WIP, сворачивание, карточки и приём переноса. */
function BoardColumn({ model, column, cards, epics }) {
  const { collapsed, toggleColumn, dnd } = model
  if (collapsed[column.id]) {
    return (
      <button data-tip={'Развернуть колонку «' + column.title + '»: карточек ' + cards.length}
        className="col-collapsed"
        type="button"
        data-col={column.id}
        title={'Развернуть колонку ' + column.title}
        aria-label={'Развернуть ' + column.title + ', карточек ' + cards.length}
        onClick={() => toggleColumn(column.id)}
      >
        <span className="col-collapsed-n">{cards.length}</span>
        <span className="col-collapsed-label">{column.title}</span>
        <i className="i i-chev-right col-collapsed-chevron" aria-hidden="true" />
      </button>
    )
  }

  const isDrop = dnd.dropColumn === column.id
  // Дети эпика из этой же колонки живут в его стеке, а не отдельными карточками (S9).
  const visibleCards = visibleColumnCards(cards, epics.children)
  const isPreRelease = column.title.trim().toLowerCase() === PRE_RELEASE_TITLE
  // Сумма колонки - поля сервера; Done/Archive приходят с sumKind null и суммы не имеют.
  const time = columnTimeView(column)
  const levers = model.levers
  const release = levers.currentRelease
  // Кнопка релиза отключена только без данных: нет релиза, нет роута или идёт запрос.
  const releaseTitle = (supported) => (
    !supported ? NOT_CONNECTED_TITLE : (release ? undefined : 'Выберите релиз в тулбаре')
  )
  return (
    <section
      className={'column ' + (column.id === 'triage' ? 'col-triage' : 'col-standard')}
      data-col={column.id}
      aria-label={column.title}
    >
      <div className="col-head">
        <span className="col-name">{column.title}</span>
        <span className="count-chip">{cards.length}</span>
        {time ? <span className={'col-time' + (time.overrun ? ' is-overrun' : '')} title={time.title}>{time.text}</span> : null}
        {column.wipLimit != null ? (
          <span className={'col-wip' + (cards.length > column.wipLimit ? ' is-over' : '')}>
            {cards.length} / {column.wipLimit}
          </span>
        ) : null}
        <button data-tip={NOT_CONNECTED_TITLE}
          className="col-add"
          type="button"
          disabled
          title={NOT_CONNECTED_TITLE}
          aria-label={'Добавить карточку в ' + column.title}
        >
          <i className="i i-plus" aria-hidden="true" />
        </button>
        <button data-tip={'Свернуть колонку «' + column.title + '» в узкую полосу'}
          className="col-fold"
          type="button"
          title={'Свернуть колонку ' + column.title}
          aria-label={'Свернуть колонку ' + column.title}
          onClick={() => toggleColumn(column.id)}
        >
          <i className="i i-chev-left" aria-hidden="true" />
        </button>
      </div>
      {isPreRelease ? (
        <div className="pre-actions" role="group" aria-label="Действия релиза в Pre-release">
          <button data-tip="Прогнать проверки релиза: тесты, сборка и гейты CI"
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={levers.busy || !release || !levers.supported.checks}
            title={releaseTitle(levers.supported.checks)}
            onClick={() => { if (release) levers.runRelease('releaseChecks', { release: release.id }) }}
          >
            <i className="i i-check" aria-hidden="true" />Проверить
          </button>
          <button data-tip="Отправить ветку релиза в origin и открыть PR"
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={levers.busy || !release || !levers.supported.push}
            title={releaseTitle(levers.supported.push)}
            onClick={() => levers.request('push')}
          >
            <i className="i i-arrow-up" aria-hidden="true" />Залить
          </button>
          <button data-tip="Запретить мерж новых срезов в релиз"
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={levers.busy || !release || !levers.supported.block}
            title={releaseTitle(levers.supported.block)}
            onClick={() => levers.request('block')}
          >
            <i className="i i-lock" aria-hidden="true" />Заблокировать мержи
          </button>
        </div>
      ) : null}
      <div
        className={'col-body' + (isDrop ? ' is-drop' : '')}
        onDragOver={(event) => {
          event.preventDefault()
          dnd.onDragOver(column.id)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) dnd.onDragLeave(column.id)
        }}
        onDrop={(event) => {
          event.preventDefault()
          dnd.onDrop(column.id)
        }}
      >
        {visibleCards.map((card) => {
          const stack = epics.children.get(card.id)
          return stack?.length
            ? <EpicStack key={card.id} epic={card} stack={stack} flags={epics.flags} onOpenCard={dnd.onOpen} dnd={dnd} />
            : <BoardCard key={card.id} card={card} dnd={dnd} column={column} onStatus={model.requestStatus} />
        })}
        {visibleCards.length === 0 ? <p className="col-empty">Карточек нет</p> : null}
      </div>
    </section>
  )
}

/**
 * Тулбар доски: рычаги процесса из store (режим, приём, ручной режим, стоп, авто-рычаги),
 * выбор релиза, поиск и выпадающая панель фильтров. Кнопки отключены только пока нет
 * данных настроек/релиза или идёт запрос - сохранённое состояние читается из GET /settings.
 */
function BoardToolbar({ model }) {
  const { data, filters, levers } = model
  const options = useMemo(() => filterOptions(data), [data])
  const filtersRef = useRef(null)
  const activeCount = FILTER_KEYS.filter((key) => filters[key]).length
  const settings = levers.settings
  const ready = levers.ready && levers.supported.change
  const disabled = !ready || levers.busy
  const disabledTitle = ready ? undefined : NOT_CONNECTED_TITLE
  const mode = settingValue(settings, 'board.mode', 'kanban') === 'release' ? 'release' : 'kanban'
  const stopped = settingValue(settings, 'board.stop', false) === true

  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <label className="lever release-lever">
          <span className="lever-label">Релиз</span>
          <span className="select-wrap">
            <select data-tip="Активный релиз: «Канбан» - без релиза, иначе действия идут в выбранный релиз"
              className="select"
              aria-label="Активный релиз"
              value={levers.selectedReleaseId}
              disabled={!levers.supported.releases || levers.busy}
              title={levers.supported.releases ? undefined : NOT_CONNECTED_TITLE}
              onChange={(event) => levers.selectRelease(event.target.value)}
            >
              <option value="">Канбан</option>
              {levers.releases.map((release) => (
                <option key={release.id} value={release.id}>
                  {release.id} · {release.name}{release.blocked ? ' (мержи заблокированы)' : ''}
                </option>
              ))}
            </select>
            <i className="i i-chev-down" aria-hidden="true" />
          </span>
        </label>
        <div className="lever">
          <span className="lever-label">Режим</span>
          <div className="seg" role="group" aria-label="Режим работы">
            <button data-tip="Показать доску канбаном: колонки и карточки"
              type="button"
              className={mode === 'kanban' ? 'is-active' : undefined}
              aria-pressed={mode === 'kanban'}
              disabled={disabled}
              title={disabledTitle}
              onClick={() => levers.change('board.mode', 'kanban')}
            >
              Канбан
            </button>
            <button data-tip="Показать доску релизами: версии, статусы и карточки релиза"
              type="button"
              className={mode === 'release' ? 'is-active' : undefined}
              aria-pressed={mode === 'release'}
              disabled={disabled}
              title={disabledTitle}
              onClick={() => levers.change('board.mode', 'release')}
            >
              Релиз
            </button>
          </div>
        </div>
        {SWITCH_LEVERS.map((lever) => {
          const on = settingValue(settings, lever.key, false) === true
          return (
            <label className="switch" data-tip={lever.tip} key={lever.key} title={disabledTitle}>
              <input
                type="checkbox"
                checked={on}
                disabled={disabled}
                aria-label={lever.aria}
                onChange={() => levers.change(lever.key, !on)}
              />
              <span className="switch-track" />
              <span>{lever.title}</span>
            </label>
          )
        })}
        <button data-tip={stopped ? 'Снять стоп: этапы снова берут новые карточки' : 'Стоп: этапы не берут новые карточки, текущие дорабатываются'}
          className="btn btn-secondary btn-sm stop-btn"
          type="button"
          aria-pressed={stopped}
          disabled={disabled}
          title={disabledTitle}
          onClick={() => levers.change('board.stop', !stopped)}
        >
          <i className="i i-stop" aria-hidden="true" />
          Стоп
        </button>
      </div>
      <div className="toolbar-right">
        {AUTO_LEVERS.map((lever) => {
          const on = settingValue(settings, lever.key, false) === true
          return (
            <button data-tip={lever.tip}
              className={'tool-chip' + (on ? ' is-on' : '')}
              key={lever.key}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              title={disabledTitle}
              onClick={() => levers.change(lever.key, !on)}
            >
              <span className="dot" aria-hidden="true" />
              {lever.label}
            </button>
          )
        })}
        <div className="search toolbar-search">
          <i className="i i-search" aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Поиск по id, тексту, агенту…"
            aria-label="Поиск по карточкам"
            value={model.search}
            onChange={(event) => model.onSearch?.(event.target.value)}
          />
          {model.search ? (
            <button data-tip="Очистить поиск по доске" className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => model.onSearch?.('')}>
              <i className="i i-x" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <details className="filter-pop" ref={filtersRef}>
          <summary data-tip="Фильтры доски: условия по полям, применяются сразу" className="btn btn-secondary filter-btn">
            <i className="i i-filter" aria-hidden="true" />
            Фильтры
            {activeCount ? <span className="filter-count">{activeCount}</span> : null}
          </summary>
          <div className="filter-panel" role="group" aria-label="Фильтры доски">
            <div className="filter-panel-head">
              <h2 className="filter-panel-title">Фильтры</h2>
              <span className="filter-panel-note">Активно: {activeCount}</span>
            </div>
            <p className="filter-panel-hint">Показываются карточки, подходящие под все условия.</p>
            <div className="filter-grid">
              {FILTER_KEYS.map((key) => (
                <div className="field" key={key}>
                  <label className="field-label" htmlFor={'board-filter-' + key}>{FILTER_LABELS[key]}</label>
                  <div className="select-wrap">
                    <select data-tip={'Фильтр по полю «' + FILTER_LABELS[key] + '»: показываются карточки, подходящие под все условия'}
                      className="select"
                      id={'board-filter-' + key}
                      value={filters[key]}
                      onChange={(event) => model.setFilter(key, event.target.value)}
                    >
                      <option value="">Все</option>
                      {options[key].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <i className="i i-chev-down" aria-hidden="true" />
                  </div>
                </div>
              ))}
            </div>
            <div className="filter-panel-actions">
              <button data-tip="Сбросить все фильтры доски" className="btn btn-secondary btn-sm" type="button" onClick={model.resetFilters}>Сбросить всё</button>
              <button data-tip="Закрыть панель фильтров: условия применяются сразу"
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() => { if (filtersRef.current) filtersRef.current.open = false }}
              >
                Применить
              </button>
            </div>
          </div>
        </details>
      </div>
    </div>
  )
}

/** Строка активных фильтров: чип на каждое условие и общий сброс. */
function FilterBar({ model }) {
  const options = useMemo(() => filterOptions(model.data), [model.data])
  const items = activeFilterItems(model.filters, model.search, options)
  if (!items.length) return null

  const clear = (key) => (key === 'search' ? model.onSearch?.('') : model.setFilter(key, ''))
  return (
    <div className="filters-bar" aria-label="Активные фильтры">
      {items.map((item) => (
        <span className="filter-chip" key={item.key}>
          {item.label}
          <button data-tip={'Убрать условие «' + item.label + '» из фильтра'} type="button" aria-label={'Убрать фильтр «' + item.label + '»'} onClick={() => clear(item.key)}>
            <i className="i i-x" aria-hidden="true" />
          </button>
        </span>
      ))}
      <button data-tip="Сбросить фильтры и поиск"
        className="filter-reset"
        type="button"
        onClick={() => { model.resetFilters(); model.onSearch?.('') }}
      >
        Сброс
      </button>
    </div>
  )
}

/** Снимок доски под полосой offline/error: колонки и число карточек из последнего ответа. */
function BoardSnapshot({ data }) {
  return (
    <div className="offline-wrap">
      <div className="offline-snapshot" aria-hidden="true">
        {data.columns.map((column) => (
          <div className="offline-col" key={column.id}>
            <span className="offline-col-title">{column.title}</span>
            {Array.from({ length: Math.min(column.cards, 6) }, (_, index) => <span className="offline-card" key={index} />)}
          </div>
        ))}
      </div>
      <p className="offline-note">Доска остаётся по последнему снимку; изменения недоступны до восстановления связи.</p>
    </div>
  )
}

/** Готовый экран доски: тулбар, сводка, фильтры, колонки и футер. */
function BoardContent({ model }) {
  const { data } = model
  const scrollRef = useRef(null)
  const [scroll, setScroll] = useState({ left: 0, max: 0 })

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const update = () => setScroll({ left: element.scrollLeft, max: element.scrollWidth - element.clientWidth })
    update()
    globalThis.addEventListener?.('resize', update)
    return () => globalThis.removeEventListener?.('resize', update)
  }, [data.columns.length, model.collapsed])

  const filtered = data.cards.filter((card) => cardMatches(card, model.filters, model.search))
  const byColumn = new Map(data.columns.map((column) => [column.id, []]))
  for (const card of filtered) byColumn.get(card.columnId)?.push(card)
  const inProgress = countInProgress(data)
  // Эпики - из того же ответа /board: родитель с детьми (parent=id), дети по orderNo.
  const epics = useMemo(
    () => ({ ...epicIndex(data.cards, data.columns), flags: columnFlags(data.columns) }),
    [data],
  )

  return (
    <div className="board-content">
      <BoardToolbar model={model} />
      <div className="scope-line" aria-label="Сводка доски">
        <span className="scope-dot" aria-hidden="true" />
        <span>{modeTitle(model.levers.settings)}</span>
        <span className="sep">·</span>
        <span>{releaseLine(model.levers.currentRelease)}</span>
        {model.levers.currentRelease?.blocked ? <><span className="sep">·</span><span>мержи заблокированы</span></> : null}
        {filtered.length !== data.cards.length ? <><span className="sep">·</span><span>показано {filtered.length}</span></> : null}
      </div>
      {model.actionError ? (
        <div className="board-alert" role="alert">
          <i className="i i-alert" aria-hidden="true" />
          <span>{model.actionError}</span>
          <button data-tip="Убрать сообщение об ошибке" className="btn btn-secondary btn-sm" type="button" onClick={model.dismissError}>Скрыть</button>
        </div>
      ) : null}
      {model.pending ? (
        <div className="board-confirm" role="alertdialog" aria-label="Подтверждение переноса">
          <i className="i i-alert" aria-hidden="true" />
          <span>Перенести {model.pending.cardId} в «{model.pending.columnTitle}»?</span>
          <button data-tip="Перенести карточку в выбранную колонку" className="btn btn-primary btn-sm" type="button" disabled={model.busy} onClick={model.confirmPending}>Подтвердить</button>
          <button data-tip="Отменить перенос: карточка остаётся на месте" className="btn btn-secondary btn-sm" type="button" onClick={model.cancelPending}>Отмена</button>
        </div>
      ) : null}
      {model.statusPending ? (
        <div className="board-confirm" role="alertdialog" aria-label="Подтверждение смены статуса">
          <i className="i i-alert" aria-hidden="true" />
          <span>{statusConfirmText(model.statusPending.cardId, model.statusPending.to)}</span>
          <button data-tip="Применить смену статуса карточки" className="btn btn-primary btn-sm" type="button" disabled={model.busy} onClick={model.confirmStatus}>Подтвердить</button>
          <button data-tip="Отменить смену статуса" className="btn btn-secondary btn-sm" type="button" onClick={model.cancelStatus}>Отмена</button>
        </div>
      ) : null}
      {model.levers.error ? (
        <div className="board-alert" role="alert">
          <i className="i i-alert" aria-hidden="true" />
          <span>{model.levers.error}</span>
          <button data-tip="Убрать сообщение о действии с релизом" className="btn btn-secondary btn-sm" type="button" onClick={model.levers.dismiss}>Скрыть</button>
        </div>
      ) : null}
      {model.levers.notice ? (
        <div className="board-note" role="status">
          <i className="i i-check" aria-hidden="true" />
          <span>{model.levers.notice}</span>
          <button data-tip="Убрать подтверждение" className="btn btn-secondary btn-sm" type="button" onClick={model.levers.dismiss}>Скрыть</button>
        </div>
      ) : null}
      {model.levers.confirm ? (
        <div className="board-release" role="alertdialog" aria-label="Подтверждение действия релиза">
          <i className="i i-alert" aria-hidden="true" />
          <span>{model.levers.confirm.kind === 'push'
            ? 'Залить релиз ' + model.levers.confirm.release.id + '? Ветка уйдёт в origin, затем создастся ПР.'
            : 'Заблокировать мержи в релиз ' + model.levers.confirm.release.id + '?'}</span>
          {model.levers.confirm.kind === 'block' ? (
            <input
              className="input"
              type="text"
              aria-label="Причина блокировки"
              placeholder="Причина (необязательно)"
              value={model.levers.confirm.reason}
              onChange={(event) => model.levers.setConfirmReason(event.target.value)}
            />
          ) : null}
          <button data-tip={model.levers.confirm.kind === 'push' ? 'Отправить ветку релиза и открыть PR' : 'Заблокировать мержи в релиз'} className="btn btn-primary btn-sm" type="button" disabled={model.levers.busy} onClick={model.levers.confirmAction}>
            {model.levers.busy ? 'Выполняю…' : 'Подтвердить'}
          </button>
          <button data-tip="Отменить действие с релизом" className="btn btn-secondary btn-sm" type="button" onClick={model.levers.cancelConfirm}>Отмена</button>
        </div>
      ) : null}
      <FilterBar model={model} />
      <div className="board-viewport">
        <div
          className="board-scroll"
          ref={scrollRef}
          aria-label="Колонки доски, прокрутка по горизонтали"
          onScroll={(event) => setScroll({
            left: event.currentTarget.scrollLeft,
            max: event.currentTarget.scrollWidth - event.currentTarget.clientWidth,
          })}
        >
          <div className="columns">
            {data.columns.map((column) => (
              <BoardColumn key={column.id} model={model} column={column} cards={byColumn.get(column.id) ?? []} epics={epics} />
            ))}
          </div>
        </div>
        <button data-tip="Прокрутить доску влево"
          className="board-arrow board-arrow--prev"
          type="button"
          aria-label="Прокрутить доску влево"
          title="Влево"
          hidden={scroll.max <= 2}
          disabled={scroll.left <= 1}
          onClick={() => scrollRef.current?.scrollBy({ left: -ARROW_STEP, behavior: 'smooth' })}
        >
          <i className="i i-chev-left" aria-hidden="true" />
        </button>
        <button data-tip="Прокрутить доску вправо"
          className="board-arrow board-arrow--next"
          type="button"
          aria-label="Прокрутить доску вправо"
          title="Вправо"
          hidden={scroll.max <= 2}
          disabled={scroll.left >= scroll.max - 1}
          onClick={() => scrollRef.current?.scrollBy({ left: ARROW_STEP, behavior: 'smooth' })}
        >
          <i className="i i-chev-right" aria-hidden="true" />
        </button>
      </div>
      <footer className="panel-footer">
        <div className="footer-meta">
          <span>карточек {data.cards.length}</span>
          <span className="sep">·</span>
          <span>в работе {inProgress}</span>
          <span className="sep">·</span>
          <span>колонок {data.columns.length}</span>
          {model.busy ? <><span className="sep">·</span><span>перенос…</span></> : null}
        </div>
        <button data-tip="Перезапросить доску и настройки у сервера"
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={model.refresh}
          disabled={model.busy || model.refreshing}
          aria-busy={model.refreshing}
        >
          <i className={'i i-refresh' + (model.refreshing ? ' is-spinning' : '')} aria-hidden="true" />
          {model.refreshing ? 'Обновление…' : 'Обновить'}
        </button>
      </footer>
    </div>
  )
}

/**
 * Экран S2 «Доска»: GET /board через транспорт, перенос карточки (move),
 * фильтры и состояния S10. onSearch приходит из шапки панели, чтобы поиск был общим.
 */
export function BoardView({ transport, search = '', onSearch }) {
  const api = useMemo(() => transport ?? createTransport(), [transport])
  const rootRef = useRef(null)
  const [state, refresh] = useBoardSource(api, { rootRef })
  const levers = useLevers(api)
  // Поиск контролируемый, когда его держит шапка панели; без onSearch - свой state.
  const [ownSearch, setOwnSearch] = useState(() => readUiPrefs().boardSearch)
  const activeSearch = onSearch ? search : ownSearch
  const changeSearch = useCallback((value) => {
    if (onSearch) onSearch(value)
    else setOwnSearch(value)
    updateUiPrefs((prefs) => ({ ...prefs, boardSearch: value }))
  }, [onSearch])
  const [filters, setFilters] = useState(() => readUiPrefs().boardFilters)
  const [collapsed, setCollapsed] = useState(() => readUiPrefs().collapsedColumns)
  const [dragId, setDragId] = useState(null)
  const [dropColumn, setDropColumn] = useState(null)
  const [pending, setPending] = useState(null)
  const [statusPending, setStatusPending] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [openCardId, setOpenCardId] = useState(null)

  const data = state.data
  const setFilter = useCallback((key, value) => {
    const next = { ...filters, [key]: value }
    setFilters(next)
    updateUiPrefs((prefs) => ({ ...prefs, boardFilters: next }))
  }, [filters])
  const resetFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS)
    updateUiPrefs((prefs) => ({ ...prefs, boardFilters: EMPTY_FILTERS }))
  }, [])
  const toggleColumn = useCallback((id) => {
    setCollapsed((prev) => toggledFlag(prev, id))
    updateUiPrefs((prefs) => ({ ...prefs, collapsedColumns: toggledFlag(prefs.collapsedColumns, id) }))
  }, [])

  const moveCard = useCallback(async (cardId, columnId, confirm = false) => {
    setBusy(true)
    setActionError(null)
    setPending(null)
    try {
      await api.move({ id: cardId, columnId, reason: 'panel', ...(confirm ? { confirm: true } : {}) })
      // Мутация меняет доску у всех подписчиков источника, а не только у этого экрана.
      await refresh()
    } catch (cause) {
      setActionError(cause?.message ?? String(cause))
    } finally {
      setBusy(false)
    }
  }, [api, refresh])

  const requestMove = useCallback((cardId, columnId) => {
    if (!data) return
    const card = data.cards.find((item) => item.id === cardId)
    const column = data.columns.find((item) => item.id === columnId)
    if (!card || !column || card.columnId === columnId) return
    if (column.title.trim().toLowerCase() === DONE_TITLE) {
      setPending({ cardId, columnId, columnTitle: column.title })
      return
    }
    moveCard(cardId, columnId)
  }, [data, moveCard])

  /** k6006: смена статуса идёт тем же card_change, что правка полей, - одним роутом change. */
  const changeStatus = useCallback(async () => {
    if (!statusPending) return
    if (typeof api.call !== 'function') {
      setActionError(NOT_CONNECTED_TITLE)
      setStatusPending(null)
      return
    }
    setBusy(true)
    setActionError(null)
    try {
      await api.call('change', { id: statusPending.cardId, patch: statusPatch(statusPending.to) })
      setStatusPending(null)
      await refresh()
    } catch (cause) {
      setActionError(cause?.message ?? String(cause))
    } finally {
      setBusy(false)
    }
  }, [api, refresh, statusPending])

  const requestStatus = useCallback((cardId, next) => {
    setActionError(null)
    setStatusPending({ cardId, to: next })
  }, [])

  const dnd = useMemo(() => ({
    dragId,
    dropColumn,
    onDragStart: setDragId,
    onDragEnd: () => { setDragId(null); setDropColumn(null) },
    onDragOver: setDropColumn,
    onDragLeave: (columnId) => setDropColumn((prev) => (prev === columnId ? null : prev)),
    onDrop: (columnId) => {
      const cardId = dragId
      setDragId(null)
      setDropColumn(null)
      if (cardId) requestMove(cardId, columnId)
    },
    onOpen: setOpenCardId,
  }), [dragId, dropColumn, requestMove])

  return (
    <section className="surface-panel orch-board" aria-label="Доска оркестратора" ref={rootRef}>
      <style>{BOARD_CSS}</style>
      <style>{EPIC_CSS}</style>
      {state.status === 'ready' ? (
        <BoardContent
          model={{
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
            statusPending,
            requestStatus,
            confirmStatus: changeStatus,
            cancelStatus: () => setStatusPending(null),
            refresh,
            refreshing: Boolean(state.refreshing),
            levers,
          }}
        />
      ) : (
        <div className="orch-states board-state">
          <style>{STATES_CSS}</style>
          <StateView
            state={state}
            skeleton="board"
            onRetry={refresh}
            empty={{
              title: 'Доска пуста',
              text: 'В store нет ни одной колонки: создайте колонки и карточки, и доска появится здесь.',
            }}
          >
            {(lastData) => <BoardSnapshot data={lastData} />}
          </StateView>
        </div>
      )}
      {openCardId ? (
        <CardDrawer
          cardId={openCardId}
          transport={api}
          onClose={() => { setOpenCardId(null); refresh() }}
          onOpenCard={setOpenCardId}
        />
      ) : null}
    </section>
  )
}

export default BoardView
