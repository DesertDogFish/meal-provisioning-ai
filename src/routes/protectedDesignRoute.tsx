import type { ReactNode } from 'react';

import ProtectedRoute from '../components/ProtectedRoute';

/**
 * Маршрут /design-system — внутренняя страница дизайн-системы, только ADMIN.
 *
 * 05.12.2026: страница была открыта всем. Защита — ТОТ ЖЕ механизм, что у
 * /products, /integrations, /resolution: ProtectedRoute adminOnly (не-админ
 * уходит на /trips). Своего guard-а страница не изобретает.
 * В основное меню ссылки нет.
 *
 * Вынесено из App.tsx в отдельный модуль ради тестов: маршрут должен быть
 * описан в ОДНОМ месте, которое рендерит и приложение, и тест границы доступа.
 * Иначе тест проверяет свою копию guard-а и остаётся зелёным, даже если снять
 * защиту с настоящего маршрута (проверено 05.12.2026).
 */
export function protectedDesignRoute(page: ReactNode): ReactNode {
  return <ProtectedRoute adminOnly>{page}</ProtectedRoute>;
}
