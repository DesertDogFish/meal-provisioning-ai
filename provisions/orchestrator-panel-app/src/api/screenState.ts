/* Состояния экранов S10 (UI-DATA-MODEL §6): loading / empty / error / offline.
   Одно состояние на блок: ошибка журнала не гасит доску, у каждого блока свой повтор. */

import { toToolError, type ToolError } from './errors';

export type ScreenState<T> =
  | { status: 'loading'; lastData?: T }
  | { status: 'ready'; data: T }
  | { status: 'empty'; reason?: string }
  | { status: 'error'; error: ToolError; lastData?: T }
  | { status: 'offline'; lastData?: T; since?: string };

export type QueryAction<T> =
  | { type: 'start' }
  | { type: 'success'; data: T }
  | { type: 'empty'; reason?: string }
  | { type: 'error'; error: unknown };

export function loading<T>(lastData?: T): ScreenState<T> {
  return lastData === undefined ? { status: 'loading' } : { status: 'loading', lastData };
}

export function ready<T>(data: T): ScreenState<T> {
  return { status: 'ready', data };
}

export function empty<T>(reason?: string): ScreenState<T> {
  return reason ? { status: 'empty', reason } : { status: 'empty' };
}

export function errorState<T>(error: unknown, lastData?: T): ScreenState<T> {
  const state: ScreenState<T> = { status: 'error', error: toToolError(error) };
  if (lastData !== undefined) state.lastData = lastData;
  return state;
}

export function offlineState<T>(options: { lastData?: T; since?: string } = {}): ScreenState<T> {
  return {
    status: 'offline',
    ...(options.lastData === undefined ? {} : { lastData: options.lastData }),
    ...(options.since === undefined ? {} : { since: options.since }),
  };
}

/** Последний снимок данных: остаётся на экране при ошибке и офлайне. */
export function dataOf<T>(state: ScreenState<T>): T | undefined {
  if (state.status === 'ready') return state.data;
  if (state.status === 'empty') return undefined;
  return state.lastData;
}

export function errorOf<T>(state: ScreenState<T>): ToolError | undefined {
  return state.status === 'error' ? state.error : undefined;
}

/** Данные показаны, но они устарели (последний снимок при ошибке/офлайне). */
export function isStale<T>(state: ScreenState<T>): boolean {
  if (state.status === 'error' || state.status === 'offline') return state.lastData !== undefined;
  return false;
}

/**
 * Почему мутации запрещены; null - можно.
 * Офлайн и незагруженные данные запрещают изменения, пустой экран - нет (создание карточки).
 */
export function mutationBanReason<T>(state: ScreenState<T>, online: boolean): string | null {
  if (!online || state.status === 'offline') return 'Нет связи с плагином';
  if (state.status === 'loading') return 'Данные ещё загружаются';
  if (state.status === 'error') return 'Данные не загружены - повтори запрос';
  return null;
}

export function canMutate<T>(state: ScreenState<T>, online: boolean): boolean {
  return mutationBanReason(state, online) === null;
}

export function queryReducer<T>(state: ScreenState<T>, action: QueryAction<T>): ScreenState<T> {
  switch (action.type) {
    case 'start':
      return loading(dataOf(state));
    case 'success':
      return ready(action.data);
    case 'empty':
      return empty(action.reason);
    case 'error':
      return errorState(action.error, dataOf(state));
  }
}