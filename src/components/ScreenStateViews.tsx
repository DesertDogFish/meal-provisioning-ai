import type { ReactNode } from 'react';
import { AlertTriangle, WifiOff } from 'lucide-react';

import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { resolveScreenState, type ScreenStateInput } from './ScreenState';

/**
 * k1699: четыре состояния экрана (загрузка / пусто / ошибка / офлайн) поверх
 * контракта k1997 (`resolveScreenState`). Компоненты общие для веба и мобила:
 * экран передаёт входные флаги, а не рисует свои ветки.
 *
 * Требования карточки: скелетоны без спиннера на весь экран (шапку рисует экран),
 * ошибка с «Повторить» и сохранением уже загруженного, пусто с основным действием,
 * офлайн-баннер сверху без остановки экрана.
 */

/** Скелетоны строк: aria-hidden, чтобы скринридер не читал пустые блоки. */
export function Skeleton({ rows = 3, testId = 'screen-skeleton' }: { rows?: number; testId?: string }) {
  return (
    <div className="screen-skeleton" data-testid={testId} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="screen-skeleton__row"
             style={{ height: 44, borderRadius: 'var(--r-input, 10px)', background: 'var(--bg-2)', marginBottom: 8 }} />
      ))}
    </div>
  );
}

/** Ошибка: что не получилось + «Повторить». Дети рисуются ниже — уже загруженное не прячем. */
export function ErrorState({
  message, onRetry, children, testId = 'screen-error',
}: { message?: string; onRetry?: () => void; children?: ReactNode; testId?: string }) {
  return (
    <div className="screen-state screen-state--error" role="alert" data-testid={testId}>
      <AlertTriangle size={18} aria-hidden />
      <p style={{ margin: 0 }}>{message ?? 'Не удалось загрузить данные'}</p>
      {onRetry && (
        <Button variant="soft" size="sm" onClick={onRetry}>Повторить</Button>
      )}
      {children}
    </div>
  );
}

/** Офлайн-баннер сверху: экран продолжает работать, правки сохраняются локально. */
export function OfflineBanner({
  text = 'Нет связи · изменения сохранены локально', testId = 'screen-offline',
}: { text?: string; testId?: string }) {
  return (
    <div className="screen-state screen-state--offline" role="status" data-testid={testId}>
      <WifiOff size={16} aria-hidden />
      <span>{text}</span>
    </div>
  );
}

export interface ScreenStateViewProps extends ScreenStateInput {
  children?: ReactNode;
  /** сколько строк скелетона при загрузке */
  skeletonRows?: number;
  /** текст ошибки */
  errorText?: string;
  onRetry?: () => void;
  /** пустое состояние экрана: должно содержать основное действие (ux-rules 2.4) */
  emptyNode?: ReactNode;
  /** готовая разметка ошибки экрана (сохраняет прежний DOM при подключении) */
  errorNode?: ReactNode;
  testId?: string;
}

/**
 * Один компонент на контракт: приоритет решает `resolveScreenState` (ошибка →
 * офлайн → загрузка → пусто → готово), экран не собирает свои if.
 */
export function ScreenStateView({
  loading, error, offline, empty, children, skeletonRows, errorText, onRetry, emptyNode, errorNode, testId,
}: ScreenStateViewProps) {
  const state = resolveScreenState({ loading, error, offline, empty });
  if (state === 'error') {
    if (errorNode) return <>{errorNode}{children}</>;
    return (
      <ErrorState message={errorText} onRetry={onRetry} testId={testId ? testId + '-error' : undefined}>
        {children}
      </ErrorState>
    );
  }
  // Офлайн не останавливает экран: баннер сверху, контент/скелетон под ним.
  if (state === 'offline') {
    return (
      <>
        <OfflineBanner testId={testId ? testId + '-offline' : undefined} />
        {children}
      </>
    );
  }
  if (state === 'loading') return <Skeleton rows={skeletonRows} testId={testId ? testId + '-skeleton' : undefined} />;
  if (state === 'empty') {
    return <>{emptyNode ?? <EmptyState title="Пока пусто" hint="Добавьте первую запись" {...(onRetry ? { ctaLabel: 'Добавить', onCta: onRetry } : {})} />}</>;
  }
  return <>{children}</>;
}
