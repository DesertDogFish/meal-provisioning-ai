/* D4 · S8 Тосты: дедуп повторов в окне 10 мин, счётчик, авто-скрытие 6 с, до 2 действий. */
import { useEffect, useRef } from 'react';
import { usePanel, type Toast, type ToastAction } from './panelStore';

export const TOAST_DEDUPE_MS = 10 * 60_000;
export const TOAST_HIDE_MS = 6000;

export interface ToastGroup {
  key: string;
  /** последний тост группы: он и показывается */
  toast: Toast;
  /** все id группы - скрытие гасит их разом */
  ids: number[];
  count: number;
  firstSeen: number;
}

function toastKey(toast: Toast): string {
  return toast.kind + '|' + toast.title + '|' + (toast.text ?? '');
}

/**
 * Схлопывает повторы одного события: пока с первого показа не прошло окно дедупа,
 * повтор обновляет существующий тост (счётчик растёт), а не плодит новый.
 * firstSeen - когда каждый id впервые появился в очереди.
 */
export function dedupeToasts(
  toasts: readonly Toast[],
  firstSeen: ReadonlyMap<number, number>,
  now: number,
  windowMs = TOAST_DEDUPE_MS,
): ToastGroup[] {
  const groups: ToastGroup[] = [];
  for (const toast of toasts) {
    const key = toastKey(toast);
    const group = groups.find((item) => item.key === key && now - item.firstSeen < windowMs);
    if (group) {
      group.toast = toast;
      group.ids.push(toast.id);
      group.count += 1;
      continue;
    }
    groups.push({ key, toast, ids: [toast.id], count: 1, firstSeen: firstSeen.get(toast.id) ?? now });
  }
  return groups;
}

const ICON: Record<Toast['kind'], string> = {
  accent: 'i-activity',
  success: 'i-check',
  warning: 'i-alert',
  danger: 'i-alert',
};

interface ToastItemProps {
  group: ToastGroup;
  onDismiss: () => void;
  onOpenCard: (id: string) => void;
}

function ToastItem({ group, onDismiss, onOpenCard }: ToastItemProps) {
  const { toast, count } = group;
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    const timer = window.setTimeout(() => dismissRef.current(), TOAST_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id]);

  const actions: ToastAction[] = toast.actions?.length
    ? toast.actions.slice(0, 2)
    : [
        ...(toast.cardId ? [{ label: 'Открыть', cardId: toast.cardId }] : []),
        { label: 'Скрыть' },
      ].slice(0, 2);

  return (
    <div className={'toast toast--' + toast.kind} role="status">
      <button className="toast-close" type="button" aria-label="Закрыть уведомление" onClick={onDismiss}>
        <i className="i i-x" aria-hidden="true" />
      </button>
      <div className="toast-head">
        <i className={'i toast-icon ' + ICON[toast.kind]} aria-hidden="true" />
        <span className="toast-title">
          {toast.title}
          {count > 1 ? (
            <span style={{ marginLeft: 6, color: 'var(--text-muted)', fontSize: 'var(--fs-micro)', fontWeight: 500 }}>×{count}</span>
          ) : null}
        </span>
      </div>
      {toast.text || actions.length ? (
        <div className="toast-row">
          {toast.text ? <span className="toast-text">{toast.text}</span> : null}
          {actions.length ? (
            <span className="toast-actions">
              {actions.map((action) =>
                action.href ? (
                  <a key={action.label} className="btn btn-ghost btn-accent" href={action.href}>{action.label}</a>
                ) : (
                  <button
                    key={action.label}
                    className={'btn btn-ghost' + (action.cardId ? ' btn-accent' : '')}
                    type="button"
                    onClick={() => {
                      if (action.cardId) onOpenCard(action.cardId);
                      else onDismiss();
                    }}
                  >
                    {action.label}
                  </button>
                ),
              )}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function Toasts() {
  const { state, dismissToast, openCard } = usePanel();
  const seenRef = useRef(new Map<number, number>());
  const now = Date.now();

  for (const toast of state.toasts) {
    if (!seenRef.current.has(toast.id)) seenRef.current.set(toast.id, now);
  }
  for (const id of [...seenRef.current.keys()]) {
    if (!state.toasts.some((toast) => toast.id === id)) seenRef.current.delete(id);
  }

  const groups = dedupeToasts(state.toasts, seenRef.current, now);

  return (
    <div className="toast-stack" aria-live="polite" aria-label="Уведомления">
      {groups.map((group) => (
        <ToastItem
          key={group.toast.id}
          group={group}
          onDismiss={() => group.ids.forEach(dismissToast)}
          onOpenCard={openCard}
        />
      ))}
    </div>
  );
}
