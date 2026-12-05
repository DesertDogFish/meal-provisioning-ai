import React, { Component, ErrorInfo, ReactNode } from 'react';
import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, RefreshCw } from 'lucide-react';

import { ProblemDetail } from '../types/errors';
import { globalExceptionHandler } from '../utils/errorHandler';

interface Props {
  children: ReactNode;
  fallback?: ReactNode | ((error: ProblemDetail, reset: () => void) => ReactNode);
  /** k201: смена значения (маршрут) снимает фолбэк — один экран не запирает всё */
  resetKey?: string;
  /** k201: дополнительное действие «Попробовать снова» (перезагрузка экрана) */
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  error: ProblemDetail | null;
}

/**
 * ErrorBoundary - React компонент для перехвата ошибок рендеринга
 * Аналог @ExceptionHandler в Spring Boot
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(_error: Error): State {
    return { hasError: true, error: null };
  }

  /**
   * k201: падение react-router на ОДНОМ экране не должно уносить всё приложение.
   * Граница внутри Layout сбрасывается при смене маршрута (resetKey) и сама
   * поднимается из ошибок уровня окна (необработанный промис/таймер), поэтому
   * «нажал кнопку — и приложение перестало открываться» больше не воспроизводится:
   * другой экран и `?stage=` открываются заново.
   */
  componentDidMount(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', this.handleWindowError);
    window.addEventListener('unhandledrejection', this.handleWindowError);
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && this.props.resetKey !== prevProps.resetKey) {
      this.reset();
    }
  }

  componentWillUnmount(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('error', this.handleWindowError);
    window.removeEventListener('unhandledrejection', this.handleWindowError);
  }

  /** Ошибка вне рендера (обработчик/промис) — показываем фолбэк, а не белый экран. */
  private handleWindowError = (event: Event): void => {
    const reason = (event as PromiseRejectionEvent)?.reason ?? (event as ErrorEvent)?.error ?? event;
    const problemDetail = globalExceptionHandler.handle(reason);
    this.setState({ hasError: true, error: problemDetail });
  };

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Handle error through GlobalExceptionHandler
    const problemDetail = globalExceptionHandler.handle(error);
    
    // Add component stack info
    problemDetail.instance = errorInfo.componentStack || undefined;
    
    this.setState({ error: problemDetail });
  }

  reset = (): void => {
    this.setState({ hasError: false, error: null });
  };

  /** «Попробовать снова»: снимаем фолбэк и уходим на чистое состояние экрана. */
  handleRetry = (): void => {
    this.reset();
    this.props.onRetry?.();
  };

  /** k201: путь назад с упавшего экрана — в список походов (полная перезагрузка). */
  handleHome = (): void => {
    if (typeof window !== 'undefined') window.location.assign('/trips');
  };

  render(): ReactNode {
    // k201: фолбэк рисуем по одному флагу. Раньше условие было `hasError && error`,
    // а `error` заполняется только в componentDidCatch (момент ПОСЛЕ первого
    // рендера): между ними граница возвращала пустой вывод — «белый экран» без
    // объяснения. Теперь до прибытия деталей показываем заголовок по умолчанию.
    if (this.state.hasError) {
      const problem = this.state.error ?? {
        type: 'about:blank',
        title: 'Что-то пошло не так',
        status: 500,
        detail: 'Экран не смог отрисоваться. Попробуйте снова.',
      } as ProblemDetail;
      // Custom fallback
      if (this.props.fallback) {
        if (typeof this.props.fallback === 'function') {
          return this.props.fallback(problem, this.reset);
        }
        return this.props.fallback;
      }

      // Default fallback UI
      return (
        <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
          <div className="rounded-2xl shadow-lg p-8 max-w-md w-full" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <div className="flex items-center justify-center w-16 h-16 rounded-full mx-auto mb-4" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)' }}>
              <AlertTriangle size={32} style={{ color: 'var(--danger)' }} />
            </div>
            <h2 className="text-xl font-bold text-center mb-2" style={{ color: 'var(--text)' }}>
              Что-то пошло не так
            </h2>
            <p className="text-center mb-6" style={{ color: 'var(--muted)' }}>
              {problem.detail || problem.title}
            </p>
            
            <details className="mb-6">
              <summary className="text-sm cursor-pointer" style={{ color: 'var(--muted)' }}>
                Технические детали
              </summary>
              <div className="mt-2 p-3 rounded-lg text-xs overflow-x-auto" style={{ background: 'var(--elev)', color: 'var(--muted)' }}>
                <pre>{JSON.stringify(problem, null, 2)}</pre>
              </div>
            </details>

            {/* Fix-8 (п.1): у кнопки потерялись фон/обводка (пустой style) —
                возвращаем фирменный вид токенами, текст центрирован. */}
            <button
              onClick={this.handleRetry}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-full transition-colors"
              style={{ background: 'var(--grad-brand)', color: 'var(--on-fire)', border: '1px solid transparent', boxShadow: 'var(--shadow-glow)' }}
            >
              <RefreshCw size={18} />
              Попробовать снова
            </button>

            {/* k201: «экран сломался» не должен запирать приложение — есть путь
                в список походов (раньше была только перезагрузка того же экрана). */}
            <button
              type="button"
              onClick={this.handleHome}
              className="mt-3 w-full text-sm py-2 rounded-full"
              style={{ color: 'var(--muted)' }}
            >
              ← К списку походов
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * k201: граница, знающая о маршруте (Layout). Смена маршрута снимает фолбэк,
 * «Попробовать снова» перезагружает текущий экран. Без Router (тесты, изоляция)
 * работает обычная ErrorBoundary — поведение без изменений.
 */
export const RouteErrorBoundary: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Хуки вызываются ВСЕГДА (вне Router useLocation/useNavigate читают пустой
  // статический контекст react-router и не бросают) — порядок хуков стабилен.
  const pathname = useLocation().pathname;
  const navigate = useNavigate();
  const retry = useCallback(() => navigate(0), [navigate]);
  return (
    <ErrorBoundary resetKey={pathname} onRetry={retry}>
      {children}
    </ErrorBoundary>
  );
};
