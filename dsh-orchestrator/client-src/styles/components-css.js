// Общие компоненты панели: стили слоя .orch-ui- (см. screens/components.jsx).
// Префикс свой, поэтому @scope не нужен: вне панели этих классов нет.
// Токены (--surface, --accent-ink, ...) приходят от .orch-panel-root.
/**
 * Подсказки панели: один пузырь на слой (screens/components.jsx → TooltipLayer).
 * position: fixed - пузырь не режется overflow-контейнерами; координаты считает слой.
 */
export const TOOLTIP_CSS = `
.orch-ui-tooltip { position: fixed; z-index: 120; max-width: min(320px, calc(100vw - 16px)); padding: 6px 10px; border-radius: 8px; background: var(--tooltip-bg, #111827); color: var(--tooltip-fg, #F9FAFB); font-size: 12px; line-height: 16px; font-weight: 400; text-align: left; white-space: normal; overflow-wrap: anywhere; box-shadow: 0 4px 14px rgba(16, 24, 40, .18); pointer-events: none; animation: orch-ui-tip-in 120ms var(--ease-out, ease-out) both; }
/* Экранные стили гасят pointer-events у disabled; с подсказкой элемент снова ловит наведение - специфичность выше .btn[disabled]. */
button[disabled][data-tip], input[disabled][data-tip], select[disabled][data-tip] { pointer-events: auto; }
@keyframes orch-ui-tip-in { from { opacity: 0; } to { opacity: 1; } }
`

/**
 * Кликабельная метка статуса (k6006): кнопка вокруг иконки статуса. Экранные CSS
 * подключают её в свой scope (доска, drawer), чтобы у кнопки не было браузерной рамки.
 */
export const STATUS_TOGGLE_CSS = `
.status-toggle { display: inline-grid; place-items: center; padding: 0; border: 0; border-radius: 4px; background: none; color: inherit; font: inherit; cursor: pointer; }
.status-toggle:hover { background: var(--surface-2, #F1F3F6); }
.status-toggle:focus-visible { outline: 2px solid var(--accent, #2563EB); outline-offset: 1px; }
`

export default `
@keyframes orch-ui-in { from { transform: translateX(24px); opacity: .6; } to { transform: none; opacity: 1; } }
@keyframes orch-ui-in-left { from { transform: translateX(-24px); opacity: .6; } to { transform: none; opacity: 1; } }

.orch-ui-drawer-layer { position: fixed; inset: 0; z-index: 40; display: flex; justify-content: flex-end; }
.orch-ui-drawer-layer.is-left { justify-content: flex-start; }
.orch-ui-backdrop { position: absolute; inset: 0; background: var(--overlay, rgba(16, 24, 40, .35)); }
.orch-ui-drawer { position: relative; z-index: 1; display: flex; flex-direction: column; width: min(560px, 94%); height: 100%; overflow: hidden; background: var(--surface, #fff); border-left: 1px solid var(--border, #E5E7EB); box-shadow: var(--shadow-drawer, -12px 0 40px rgba(16, 24, 40, .18)); animation: orch-ui-in var(--dur-drawer, 260ms) var(--ease-drawer, cubic-bezier(.2, .9, .3, 1)); }
.orch-ui-drawer-layer.is-left .orch-ui-drawer { border-right: 1px solid var(--border, #E5E7EB); border-left: 0; animation-name: orch-ui-in-left; }
.orch-ui-triage { width: min(460px, 94%); }
.orch-ui-release { width: min(520px, 94%); }
.orch-ui-drawer:focus { outline: none; }
.orch-ui-drawer-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: none; min-height: 48px; padding: 10px 14px; border-bottom: 1px solid var(--border, #E5E7EB); }
.orch-ui-drawer-title { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 16px; line-height: 22px; font-weight: 600; }
.orch-ui-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 14px; display: grid; gap: 12px; align-content: start; }
.orch-ui-drawer-foot { flex: none; padding: 8px 14px; border-top: 1px solid var(--border, #E5E7EB); }
.orch-ui-close { display: inline-grid; place-items: center; width: 28px; height: 28px; margin-left: auto; flex: none; border: 0; border-radius: 8px; background: transparent; color: var(--text-muted, #6B7280); cursor: pointer; }
.orch-ui-close:hover { background: var(--surface-2, #F1F3F6); color: var(--text, #1B1F24); }
.orch-ui-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--surface-2, #F1F3F6); color: var(--text-muted, #6B7280); font-size: 11px; font-weight: 600; }
.orch-ui-status { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: var(--accent-soft, #E8F0FF); color: var(--accent-ink, #1D4FBF); font-size: 11px; font-weight: 600; white-space: nowrap; }
.orch-ui-status[data-status="blocked"] { background: var(--warning-soft, rgba(217, 119, 6, .12)); color: var(--warning, #D97706); } .orch-ui-status[data-status="done"] { background: var(--success-soft, rgba(22, 163, 74, .12)); color: var(--success, #16A34A); }
.orch-ui-meta { display: grid; gap: 6px; margin: 0; }
.orch-ui-meta > div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; font-size: 12px; line-height: 16px; }
.orch-ui-meta dt { color: var(--text-muted, #6B7280); }
.orch-ui-meta dd { margin: 0; overflow-wrap: anywhere; }
.orch-ui-subtitle { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600; }
.orch-ui-card-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.orch-ui-card { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; border: 1px solid var(--border, #E5E7EB); border-radius: 6px; background: var(--bg, #F7F8FA); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.orch-ui-card:hover { border-color: var(--border-strong, #D2D7DE); background: var(--surface-2, #F1F3F6); }
.orch-ui-card-id { color: var(--accent-ink, #1D4FBF); font-weight: 600; white-space: nowrap; }
.orch-ui-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.orch-ui-card-meta { margin-left: auto; color: var(--text-muted, #6B7280); font-size: 12px; white-space: nowrap; }
.orch-ui-empty { margin: 0; color: var(--text-muted, #6B7280); font-size: 12px; }
.orch-ui-event-link { display: inline-flex; align-items: center; min-height: 24px; padding: 0 6px; border: 0; border-radius: 6px; background: var(--surface-2, #F1F3F6); color: var(--accent-ink, #1D4FBF); font-family: var(--font-mono, ui-monospace, Consolas, monospace); font-size: 12px; line-height: 16px; font-weight: 500; white-space: nowrap; cursor: pointer; }
.orch-ui-event-link:hover { background: var(--accent-soft, #E8F0FF); }
${TOOLTIP_CSS}
`;