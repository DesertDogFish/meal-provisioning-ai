/**
 * S10 · служебные состояния панели: загрузка со скелетонами, пусто с
 * иллюстрацией и действием, ошибка с причиной и повтором, нет связи с
 * последним снимком. Порт StateView и страницы 10-states макета
 * provisions/orchestrator-panel-app; стили живут в этом же файле.
 *
 * Модуль самодостаточен: единственный импорт - React. Экран отдаёт
 * дескриптор маршрута { path, label, Component } для интеграции в shell.
 */
import React from 'react'

/** Стили S10: скоупятся корнем экрана, чужой UI панели не красят. */
export const STATES_CSS = `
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
`

const SKELETON_LINES = {
  list: ['sk-w80', 'sk-w60', 'sk-w70', 'sk-w40'],
  table: ['sk-w80', 'sk-w70', 'sk-w80', 'sk-w60', 'sk-w70', 'sk-w40'],
}

const ICONS = {
  alert: (
    <>
      <path d="M6.9 2.6 1.9 11.1A1.2 1.2 0 0 0 3 12.9h10a1.2 1.2 0 0 0 1-1.8L9.1 2.6a1.27 1.27 0 0 0-2.2 0z" />
      <path d="M8 6v3.2M8 11.8v.2" />
    </>
  ),
  refresh: (
    <>
      <path d="M13 8a5 5 0 1 1-1.5-3.5" />
      <path d="M13 2.5V5h-2.5" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
}

function Icon({ name }) {
  return (
    <i className={'i i-' + name} aria-hidden="true">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        {ICONS[name]}
      </svg>
    </i>
  )
}

/** Скелетон загрузки: доска из трёх колонок или строки списка/таблицы. */
export function StateSkeleton({ variant = 'list' }) {
  if (variant === 'board') {
    return (
      <div className="state-skeleton is-board" role="status" aria-busy="true" aria-label="Загрузка доски">
        {[0, 1, 2].map((column) => (
          <div className="sk-col" key={column} aria-hidden="true">
            <div className="sk-col-head">
              <span className="sk sk-id" />
              <span className="sk sk-pill" />
              <span className="sk sk-w30" />
            </div>
            {[0, 1].map((card) => (
              <div className="sk-card" key={card}>
                <div className="sk-top">
                  <span className="sk sk-id" />
                  <span className="sk sk-chip" />
                  <span className="sk sk-pill" />
                </div>
                <span className="sk sk-title" />
                <span className="sk sk-title short" />
                <div className="sk-meta">
                  <span className="sk sk-av" />
                  <span className="sk sk-w30" />
                  <span className="sk sk-w20" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="state-skeleton is-lines" role="status" aria-busy="true" aria-label="Загрузка">
      {SKELETON_LINES[variant].map((width, index) => (
        <span className={'sk sk-line ' + width} key={width + '-' + index} aria-hidden="true" />
      ))}
    </div>
  )
}

/** Иллюстрация пустого состояния: лоток с карточками из макета S10. */
function EmptyArt() {
  return (
    <svg className="empty-art" viewBox="0 0 160 112" role="img" aria-label="Пустой лоток с карточками">
      <ellipse cx="80" cy="99" rx="52" ry="6" fill="var(--st-surface-2)" />
      <g transform="rotate(-7 58 54)">
        <rect x="44" y="24" width="36" height="46" rx="7" fill="var(--st-type-feat-bg)" stroke="var(--st-type-feat)" />
        <rect x="50" y="32" width="16" height="4" rx="2" fill="var(--st-surface)" />
        <rect x="50" y="40" width="22" height="4" rx="2" fill="var(--st-surface)" opacity=".85" />
        <rect x="50" y="48" width="18" height="4" rx="2" fill="var(--st-surface)" opacity=".7" />
      </g>
      <g transform="rotate(7 104 54)">
        <rect x="84" y="22" width="36" height="46" rx="7" fill="var(--st-type-ci-bg)" stroke="var(--st-type-ci)" />
        <rect x="90" y="30" width="18" height="4" rx="2" fill="var(--st-surface)" />
        <rect x="90" y="38" width="22" height="4" rx="2" fill="var(--st-surface)" opacity=".85" />
        <rect x="90" y="46" width="14" height="4" rx="2" fill="var(--st-surface)" opacity=".7" />
      </g>
      <rect x="60" y="30" width="42" height="48" rx="8" fill="var(--st-accent-soft)" stroke="var(--st-accent-soft)" />
      <rect x="67" y="39" width="20" height="4" rx="2" fill="var(--st-surface)" />
      <rect x="67" y="47" width="28" height="4" rx="2" fill="var(--st-surface)" opacity=".85" />
      <rect x="67" y="55" width="16" height="4" rx="2" fill="var(--st-surface)" opacity=".7" />
      <path d="M30 64 H64 L72 76 H88 L96 64 H130 V88 A10 10 0 0 1 120 98 H40 A10 10 0 0 1 30 88 Z" fill="var(--st-surface)" stroke="var(--st-border-strong)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M30 64 H64 L72 76 H88 L96 64 H130" fill="none" stroke="var(--st-border)" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function RetryButton({ onRetry }) {
  return (
    <button data-tip="Повторить загрузку" className="btn btn-secondary btn-sm" type="button" onClick={onRetry}>
      <Icon name="refresh" />
      Повторить
    </button>
  )
}

function EmptyPanel({ copy, reason }) {
  return (
    <div className="state-body is-center">
      <EmptyArt />
      <h2 className="state-title">{copy?.title ?? 'Здесь пока пусто'}</h2>
      {copy?.text ? <p className="state-text">{copy.text}</p> : null}
      {reason ? <p className="state-text state-hint">{reason}</p> : null}
      {copy?.action ?? null}
    </div>
  )
}

function ErrorPanel({ error, onRetry, onShowLog }) {
  return (
    <div className="state-body is-center">
      <span className="error-icon" aria-hidden="true"><Icon name="alert" /></span>
      <h2 className="state-title">{error?.title ?? 'Не удалось загрузить данные'}</h2>
      <p className="state-text">{error?.message}</p>
      {error?.hint ? <p className="state-text state-hint">{error.hint}</p> : null}
      <div className="error-actions">
        {onRetry ? (
          <button data-tip="Повторить загрузку" className="btn btn-primary" type="button" onClick={onRetry}>
            <Icon name="refresh" />
            Повторить
          </button>
        ) : null}
        {onShowLog ? <button data-tip="Показать лог ошибки" className="btn btn-secondary" type="button" onClick={onShowLog}>Показать лог</button> : null}
      </div>
    </div>
  )
}

function ErrorBar({ error, onRetry, onShowLog }) {
  return (
    <div className="offline-bar is-error" role="alert">
      <Icon name="alert" />
      <span>Не удалось обновить: {error?.message}</span>
      {onRetry ? <RetryButton onRetry={onRetry} /> : null}
      {onShowLog ? <button data-tip="Показать лог ошибки" className="btn btn-secondary btn-sm" type="button" onClick={onShowLog}>Лог</button> : null}
    </div>
  )
}

function OfflineBar({ onRetry }) {
  return (
    <div className="offline-bar" role="status">
      <Icon name="alert" />
      <span>Нет связи с плагином - данные могли устареть, изменения недоступны</span>
      {onRetry ? <RetryButton onRetry={onRetry} /> : null}
    </div>
  )
}

/**
 * Состояние экрана: loading | ready | empty | error | offline.
 * state = { status, data?, lastData?, error?, reason? }; error = { title?, message, hint? }.
 * При ошибке и офлайне последний снимок остаётся на экране через children(lastData).
 */
export function StateView({ state, onRetry, onShowLog, empty, skeleton = 'list', children = () => null }) {
  switch (state.status) {
    case 'ready':
      return <>{children(state.data)}</>
    case 'loading':
      // stale-while-revalidate: пока идёт повторная загрузка, на экране остаётся прошлый
      // снимок; скелетон - только когда показывать ещё нечего.
      return state.lastData === undefined
        ? <StateSkeleton variant={skeleton} />
        : <>{children(state.lastData)}</>
    case 'empty':
      return <EmptyPanel copy={empty} reason={state.reason} />
    case 'offline':
      return (
        <div className="state-stack">
          <OfflineBar onRetry={onRetry} />
          {state.lastData === undefined
            ? <p className="state-note">Данные не загружены - покажу их, как только появится связь.</p>
            : children(state.lastData)}
        </div>
      )
    case 'error':
      if (state.lastData === undefined) return <ErrorPanel error={state.error} onRetry={onRetry} onShowLog={onShowLog} />
      return (
        <div className="state-stack">
          <ErrorBar error={state.error} onRetry={onRetry} onShowLog={onShowLog} />
          {children(state.lastData)}
        </div>
      )
    default:
      return null
  }
}

const noop = () => {}

const DEMO_ERROR = {
  title: 'Не удалось загрузить доску',
  message: 'Сервис оркестратора не отвечает. Карточки не потеряны — проверьте соединение и повторите попытку.',
}

const DEMO_SNAPSHOT = {
  columns: [
    { title: 'In Progress', cards: 2 },
    { title: 'Review', cards: 1 },
  ],
}

function OfflineSnapshot({ snapshot }) {
  return (
    <div className="offline-wrap">
      <div className="offline-snapshot" aria-hidden="true">
        {snapshot.columns.map((column) => (
          <div className="offline-col" key={column.title}>
            <span className="offline-col-title">{column.title}</span>
            {Array.from({ length: column.cards }, (_, index) => <span className="offline-card" key={index} />)}
          </div>
        ))}
      </div>
      <p className="offline-note">Доска остаётся по последнему снимку; изменения недоступны до восстановления связи.</p>
    </div>
  )
}

/** Экран S10: четыре служебных состояния в сетке панелей. */
export function StatesScreen() {
  return (
    <div className="orch-states">
      <style>{STATES_CSS}</style>
      <header className="states-head">
        <span className="eyebrow">S10 · служебные состояния</span>
        <h1>Служебные состояния</h1>
        <p>Загрузка, пусто, ошибка и нет связи с плагином для доски, Triage и метрик.</p>
      </header>
      <div className="states-grid">
        <section className="state-panel" aria-label="Загрузка">
          <div className="state-label">Загрузка</div>
          <StateView state={{ status: 'loading' }} skeleton="board" />
        </section>
        <section className="state-panel" aria-label="Пусто">
          <div className="state-label">Пусто</div>
          <StateView
            state={{ status: 'empty' }}
            empty={{
              title: 'Разбирать нечего',
              text: 'В Triage нет новых карточек. Приём из Triage открыт — как только появится задача, она окажется здесь.',
              action: (
                <button data-tip="Создать карточку (не подключено: нет роута)" className="btn btn-primary" type="button">
                  <Icon name="plus" />
                  Создать карточку
                </button>
              ),
            }}
          />
        </section>
        <section className="state-panel" aria-label="Ошибка">
          <div className="state-label">Ошибка</div>
          <StateView state={{ status: 'error', error: DEMO_ERROR }} onRetry={noop} onShowLog={noop} />
        </section>
        <section className="state-panel" aria-label="Нет связи">
          <div className="state-label">Нет связи</div>
          <StateView state={{ status: 'offline', lastData: DEMO_SNAPSHOT }} onRetry={noop}>
            {(snapshot) => <OfflineSnapshot snapshot={snapshot} />}
          </StateView>
        </section>
      </div>
    </div>
  )
}

export const path = '/states'
export const label = 'Состояния'
export const Component = StatesScreen

export default { path, label, Component }
