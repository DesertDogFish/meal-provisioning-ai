/* Оптимистичное действие с откатом (Приложение J): клик -> патч сразу ->
   вызов инструмента -> ok: сверка с ответом; err: прежний снимок возвращается,
   причина уходит в тост. */

import type { ToolError } from './errors';

export interface OptimisticAction<S, R> {
  /** id действия из Приложения J - для тоста и журнала. */
  id: string;
  /** Немедленное изменение состояния до ответа инструмента. */
  patch: (state: S) => S;
  /** Мутация через инструмент. */
  run: () => Promise<R>;
  /** Ответ инструмента применяется к уже пропатченному состоянию. */
  reconcile?: (state: S, result: R) => S;
}

export interface OptimisticPorts<S> {
  get(): S;
  set(next: S): void;
  /** Отказ до старта: офлайн/запрет мутаций. */
  canRun?(): ToolError | null;
  onError?(error: unknown, restored: S): void;
}

/**
 * Патч -> инструмент -> сверка; при ошибке состояние откатывается к снимку до патча.
 * Действия применяются по одному на состояние: откат не должен затирать чужую правку.
 */
export async function runOptimistic<S, R>(action: OptimisticAction<S, R>, ports: OptimisticPorts<S>): Promise<R> {
  const refusal = ports.canRun?.() ?? null;
  if (refusal) throw refusal;

  const before = ports.get();
  const optimistic = action.patch(before);
  ports.set(optimistic);
  try {
    const result = await action.run();
    if (action.reconcile) ports.set(action.reconcile(ports.get(), result));
    return result;
  } catch (error) {
    ports.set(before);
    ports.onError?.(error, before);
    throw error;
  }
}
