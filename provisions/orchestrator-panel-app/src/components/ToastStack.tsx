/* D3 · стек тостов: живёт поверх любого экрана, авто-скрытие 6 с. */
import { useEffect } from 'react';
import { usePanel, type Toast } from './panelStore';

const ICON: Record<Toast['kind'], string> = {
  accent: 'i-activity',
  success: 'i-check',
  warning: 'i-alert',
  danger: 'i-alert',
};

function ToastItem({ toast }: { toast: Toast }) {
  const { dismissToast } = usePanel();

  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(toast.id), 6000);
    return () => window.clearTimeout(timer);
  }, [toast.id, dismissToast]);

  return (
    <div className={'toast toast--' + toast.kind} role="status">
      <button className="toast-close" type="button" aria-label="Закрыть уведомление" onClick={() => dismissToast(toast.id)}>
        <i className="i i-x" aria-hidden="true" />
      </button>
      <div className="toast-head">
        <i className={'i toast-icon ' + ICON[toast.kind]} aria-hidden="true" />
        <span className="toast-title">{toast.title}</span>
      </div>
      {toast.text ? (
        <div className="toast-row">
          <span className="toast-text">{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}

export function ToastStack() {
  const { state } = usePanel();
  return (
    <div className="toast-stack" aria-live="polite" aria-label="Уведомления">
      {state.toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
