/* Состояния экрана S10 (UI-DATA-MODEL §6): скелетоны загрузки, пусто, ошибка
   с причиной и повтором, офлайн-полоса с запретом мутаций. Данные последнего
   снимка остаются на экране при ошибке и офлайне - их показывает children. */

import type { ReactNode } from 'react';
import type { ToolError } from './errors';
import type { ScreenState } from './screenState';
import './states.css';

export interface EmptyCopy {
  title: string;
  text?: string;
  action?: ReactNode;
}

export type SkeletonVariant = 'board' | 'list' | 'table';

export interface StateViewProps<T> {
  state: ScreenState<T>;
  onRetry?: () => void;
  onShowLog?: () => void;
  empty?: EmptyCopy;
  skeleton?: SkeletonVariant;
  children: (data: T) => ReactNode;
}

const SKELETON_LINES: Record<'list' | 'table', string[]> = {
  list: ['sk-w80', 'sk-w60', 'sk-w70', 'sk-w40'],
  table: ['sk-w80', 'sk-w70', 'sk-w80', 'sk-w60', 'sk-w70', 'sk-w40'],
};

function RetryButton({ onRetry }: { onRetry: () => void }) {
  return (
    <button className="btn btn-secondary btn-sm" type="button" onClick={onRetry}>
      <i className="i i-refresh" aria-hidden="true" />
      Повторить
    </button>
  );
}

export function StateSkeleton({ variant = 'list' }: { variant?: SkeletonVariant }) {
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
    );
  }
  return (
    <div className="state-skeleton is-lines" role="status" aria-busy="true" aria-label="Загрузка">
      {SKELETON_LINES[variant].map((width, index) => (
        <span className={'sk sk-line ' + width} key={width + '-' + index} aria-hidden="true" />
      ))}
    </div>
  );
}

function ErrorPanel({ error, onRetry, onShowLog }: { error: ToolError; onRetry?: () => void; onShowLog?: () => void }) {
  return (
    <div className="state-body is-center">
      <span className="error-icon" aria-hidden="true">
        <i className="i i-alert" />
      </span>
      <h2 className="state-title">Не удалось загрузить данные</h2>
      <p className="state-text">{error.message}</p>
      {error.hint ? <p className="state-text state-hint">{error.hint}</p> : null}
      <div className="error-actions">
        {onRetry ? (
          <button className="btn btn-primary" type="button" onClick={onRetry}>
            <i className="i i-refresh" aria-hidden="true" />
            Повторить
          </button>
        ) : null}
        {onShowLog ? (
          <button className="btn btn-secondary" type="button" onClick={onShowLog}>
            Показать лог
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ErrorBar({ error, onRetry, onShowLog }: { error: ToolError; onRetry?: () => void; onShowLog?: () => void }) {
  return (
    <div className="offline-bar is-error" role="alert">
      <i className="i i-alert" aria-hidden="true" />
      <span>Не удалось обновить: {error.message}</span>
      {onRetry ? <RetryButton onRetry={onRetry} /> : null}
      {onShowLog ? (
        <button className="btn btn-secondary btn-sm" type="button" onClick={onShowLog}>
          Лог
        </button>
      ) : null}
    </div>
  );
}

function OfflineBar({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="offline-bar" role="status">
      <i className="i i-alert" aria-hidden="true" />
      <span>Нет связи с плагином - данные могли устареть, изменения недоступны</span>
      {onRetry ? <RetryButton onRetry={onRetry} /> : null}
    </div>
  );
}

function EmptyPanel({ copy, reason }: { copy?: EmptyCopy; reason?: string }) {
  return (
    <div className="state-body is-center">
      <span className="error-icon is-empty" aria-hidden="true">
        <i className="i i-inbox" />
      </span>
      <h2 className="state-title">{copy?.title ?? 'Здесь пока пусто'}</h2>
      {copy?.text ? <p className="state-text">{copy.text}</p> : null}
      {reason ? <p className="state-text state-hint">{reason}</p> : null}
      {copy?.action}
    </div>
  );
}

export function StateView<T>({ state, onRetry, onShowLog, empty, skeleton = 'list', children }: StateViewProps<T>) {
  switch (state.status) {
    case 'ready':
      return <>{children(state.data)}</>;
    case 'loading':
      return <StateSkeleton variant={skeleton} />;
    case 'empty':
      return <EmptyPanel copy={empty} reason={state.reason} />;
    case 'offline':
      return (
        <div className="state-stack">
          <OfflineBar onRetry={onRetry} />
          {state.lastData === undefined ? (
            <p className="state-note">Данные не загружены - покажу их, как только появится связь.</p>
          ) : (
            children(state.lastData)
          )}
        </div>
      );
    case 'error':
      if (state.lastData === undefined) return <ErrorPanel error={state.error} onRetry={onRetry} onShowLog={onShowLog} />;
      return (
        <div className="state-stack">
          <ErrorBar error={state.error} onRetry={onRetry} onShowLog={onShowLog} />
          {children(state.lastData)}
        </div>
      );
  }
}
