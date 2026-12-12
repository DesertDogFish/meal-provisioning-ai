/**
 * k1997: единый контракт состояний экрана.
 *
 * Состояния живут в разных местах (свои ветки, делегирование родителю, дочерние
 * компоненты), поэтому аудит «есть ли loading/empty/error/offline» был вероятностным.
 * Теперь у экранов одно правило приоритета: экран спрашивает `resolveScreenState`,
 * а не собирает набор локальных if.
 */
export type ScreenStateKind = 'error' | 'offline' | 'loading' | 'empty' | 'ready';

export interface ScreenStateInput {
  loading?: boolean;
  /** любое значение ошибки (строка, Error, ProblemDetail) — важно только наличие */
  error?: unknown;
  offline?: boolean;
  empty?: boolean;
}

/**
 * Приоритет (первое сработавшее):
 *  1. error   — ошибку показываем, даже если идёт загрузка или список пуст;
 *  2. offline — объясняет, почему данных нет, раньше спиннера и пустоты;
 *  3. loading — данных нет, но и причины нет;
 *  4. empty   — загружено, но список пуст;
 *  5. ready.
 */
export function resolveScreenState({ loading = false, error, offline = false, empty = false }: ScreenStateInput): ScreenStateKind {
  if (error) return 'error';
  if (offline) return 'offline';
  if (loading) return 'loading';
  if (empty) return 'empty';
  return 'ready';
}
