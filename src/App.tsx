import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ToastProvider';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import ReportRedirect from './components/ReportRedirect'; // redesign п.5
import PageLoader from './components/PageLoader';
import { AuthProvider, useAuth } from './components/AuthProvider'; // cleanup-п.7: один /auth/me на сессию
import NetworkStatus from './components/NetworkStatus';
import AppVeil from './components/AppVeil';
import OfflineReadinessBanner from './components/OfflineReadinessBanner';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import { syncManager } from './sync/SyncManager';
import { getSyncState, syncCatalog } from './offline/catalogSync';
import { installEnterBlur } from './ui/enterBlur';
import { protectedDesignRoute } from './routes/protectedDesignRoute';
import { requestPersistentStorage } from './offline/storagePersist';

/**
 * Fix-10 (п.4): тяжёлые страницы — ленивые чанки (React.lazy). Первый пейнт
 * на деплое (Vercel) больше не тащит весь_bundle разом: TripDetailPage и
 * другие страницы/модалки доезжают только к своему роуту, а на время
 * дозагрузки показывается брендовый PageLoader (Suspense-фолбэк).
 * LoginPage/Layout/ProtectedRoute остаются в базовом чанке — это первый экран.
 * (Правка 02.11.2026, подзадача 9.3: прежний перечень «recharts, datepicker,
 * framer-motion» устарел — библиотеки удалены по BL-43/BL-47, чанки остались.)
 */
const TripsPage = lazy(() => import('./pages/TripsPage'));
const TripDetailPage = lazy(() => import('./pages/TripDetailPage'));
const TripPrintPage = lazy(() => import('./pages/TripPrintPage'));
const RecipesPage = lazy(() => import('./pages/RecipesPage'));
// V41 (recipe-instructions-ui, п.8): экран «Готовим» — крупный текст рецепта.
const RecipeCookPage = lazy(() => import('./pages/RecipeCookPage'));
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'));
const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const DesignSystemPage = lazy(() => import('./pages/DesignSystemPage'));
// 05.12.2026: «Разобрать» — сведение незнакомых названий ингредиентов к продуктам.
const ResolutionPage = lazy(() => import('./pages/ResolutionPage'));
// k864: экран «Настройки» — профиль, тема, единицы, офлайн.
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// k1614: мобильная «Синхронизация» — очередь офлайн-правок (m-sync.html).
const SyncPage = lazy(() => import('./pages/SyncPage'));
// k870: мобильный экран «Ещё» — сервис и аккаунт.
const MorePage = lazy(() => import('./pages/MorePage'));

/**
 * Фикс 04.12.2026 (карточка «каталог не синхронизируется»): первичная загрузка
 * каталога в Dexie запускалась на монтировании App — ДО аутентификации, ловила
 * 401 на /catalog/version, а `.catch(() => {})` глушил ошибку. IndexedDB оставался
 * пустым, баннер вечно висел в «Каталог загружается…», офлайн не работал.
 *
 * Теперь синк живёт ВНУТРИ AuthProvider (там доступен `useAuth`) и ждёт появления
 * пользователя — к этому моменту токен уже есть.
 *
 * k316 (гарантия «после входа»):
 *  - ждём `loading === false` — до конца проверки сессии user ещё null, и
 *    ранний запуск снова упёрся бы в 401;
 *  - зависимость — `user?.id`, а не объект user: verifySessionInBackground
 *    подменяет user равным по id объектом, и синк не должен перезапускаться;
 *  - сбой синка больше не глушится: syncCatalog() сам складывает причину в
 *    состояние (status 'error'), а кэш в Dexie не чистится;
 *  - повтор без участия человека — только если кэш ПУСТ: по событию `online`
 *    и на монтировании баннера с непустым кэшем не нужен (его дёргает «Повторить»).
 */
function CatalogSync() {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (loading || userId === null) return;
    void syncCatalog();
  }, [loading, userId]);

  // Кэш пуст после сбоя (сеть упала во время первой загрузки) — как только сеть
  // вернулась, пробуем ещё раз сами: иначе офлайн-режим навсегда без каталога.
  useEffect(() => {
    if (loading || userId === null) return;
    let cancelled = false;
    // Одна проверка на сессию (или после неудачного синка): лишние чтения
    // IndexedDB на каждый чих браузера не нужны. После успеха — повтор не нужен.
    let cacheEmpty: boolean | null = null;
    const retryIfEmpty = async () => {
      if (cancelled) return;
      if (cacheEmpty === null) {
        const state = await getSyncState();
        if (cancelled) return;
        cacheEmpty = state.recipes === 0 && state.products === 0;
      }
      if (!cacheEmpty) return;
      void syncCatalog();
    };
    window.addEventListener('online', retryIfEmpty);
    return () => {
      cancelled = true;
      window.removeEventListener('online', retryIfEmpty);
    };
  }, [loading, userId]);

  return null;
}

function App() {
  // п.14 (07.11.2026): автосинхронизация офлайн-очереди стартует на старте приложения,
  // а не только когда открыто меню. Интервал берётся из настроек (по умолчанию 5 минут).
  useEffect(() => {
    syncManager.startAutoSync();
    // k1681 п.7: просим браузер не вытеснять IndexedDB с неотправленными правками.
    void requestPersistentStorage();
  }, []);
  // Синк каталога — в <CatalogSync /> внутри AuthProvider (см. выше): нужен токен.
  // «Готово» на экранной клавиатуре закрывает её (числовые поля).
  useEffect(() => installEnterBlur(), []);

  return (
    <ErrorBoundary>
      <ToastProvider>
          <BrowserRouter>
            <AuthProvider>
            <CatalogSync />
            <AppVeil />
            <NetworkStatus />
            <OfflineReadinessBanner />
            <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {/* 05.12.2026: внутренняя страница дизайн-системы — только ADMIN,
                  тем же механизмом, что /products,/integrations,/resolution
                  (ProtectedRoute adminOnly → не-админ уходит на /trips).
                  В основное меню ссылки нет. */}
              <Route path="/design-system" element={protectedDesignRoute(<DesignSystemPage />)} />
              {/* План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.1) +
                  plans/done/2026-10-31-ux-audit-navigation.md (п.8, решение владельца —
                  вариант A): канон списка походов — /trips («Походы» = /trips,
                  URL совпадает со смыслом пункта сайдбара). /dashboard — легаси
                  точка входа после логина, редирект. Мёртвый DashboardPage.tsx
                  (не рендерился с 25.10) удалён; возврат страницы-дашборда со
                  статистикой — из git-истории, см. Backlog плана cleanup. */}
              <Route path="/trips" element={
                <ProtectedRoute>
                  <Layout><TripsPage /></Layout>
                </ProtectedRoute>
              } />
              <Route path="/dashboard" element={<Navigate to="/trips" replace />} />
              {/* Fix-4 (п.6): печатная версия похода (меню по дням + закупка +
                  итоги «кто сколько должен») — без Layout, открывается в новой
                  вкладке и сохраняется в PDF через диалог печати.
                  Fix-10 (п.4): на Vercel прямой заход/новая вкладка работали как
                  404 — SPA-фолбэк добавлен в vercel.json (rewrites → index.html). */}
              <Route path="/trips/:id/print" element={
                <ProtectedRoute>
                  <TripPrintPage />
                </ProtectedRoute>
              } />
              {/* redesign п.5: отчёт — этап ⑤ «Поход готов» внутри похода;
                  старый роут сохранён РЕДИРЕКТОМ на ?stage=ready (шаринг-ссылки). */}
              <Route path="/trips/:id/report" element={
                <ProtectedRoute>
                  <ReportRedirect />
                </ProtectedRoute>
              } />
              <Route path="/trips/:id" element={
                <ProtectedRoute>
                  <Layout><TripDetailPage /></Layout>
                </ProtectedRoute>
              } />
              <Route path="/recipes" element={
                <ProtectedRoute>
                  <Layout><RecipesPage /></Layout>
                </ProtectedRoute>
              } />
              {/* V41 (recipe-instructions-ui): «открыть рецепт полностью» —
                  крупный текст, автонумерация, Wake Lock. Отдельный маршрут,
                  а не модалка: на кухне нужен весь экран. */}
              <Route path="/recipes/:id/cook" element={
                <ProtectedRoute>
                  <Layout><RecipeCookPage /></Layout>
                </ProtectedRoute>
              } />
          {/* cleanup-п.2 (31.10.2026): страница-сирота /admin демонтирована —
              вкладки «Цены»/«Рецепты» дублировали ProductsPage/RecipesPage,
              «Импорт» переехал в «Интеграции» (таб «Импорт каталога»).
              Редирект сохраняет старые закладки. */}
          <Route path="/admin" element={<Navigate to="/integrations" replace />} />
          <Route path="/products" element={
            <ProtectedRoute adminOnly>
              <Layout><ProductsPage /></Layout>
            </ProtectedRoute>
          } />
          <Route path="/integrations" element={
            <ProtectedRoute adminOnly>
              <Layout><IntegrationsPage /></Layout>
            </ProtectedRoute>
          } />
          {/* «Разобрать» (/resolution) вернулся 05.12.2026: экран переделан под
              настоящую задачу — рецепты пришли с названиями ингредиентов, которых нет
              в справочнике, и человек сводит их к продуктам (группировка по
              нормализованному названию, похожие — только по кнопке; «по вкусу» =
              количество 0, отдельной вкладки нет). Было: редирект на «Блюда». */}
          <Route path="/resolution" element={
            <ProtectedRoute adminOnly>
              <Layout><ResolutionPage /></Layout>
            </ProtectedRoute>
          } />
          {/* cleanup-п.3: журнал синков — таб раздела «Интеграции»; роут
              редиректит с сохранением deep-link (?tab=logs из тостов/доков). */}
          <Route path="/settings" element={
            <ProtectedRoute>
              <Layout><SettingsPage /></Layout>
            </ProtectedRoute>
          } />
          <Route path="/sync" element={
            <ProtectedRoute>
              <Layout><SyncPage /></Layout>
            </ProtectedRoute>
          } />
          <Route path="/more" element={
            <ProtectedRoute>
              <Layout><MorePage /></Layout>
            </ProtectedRoute>
          } />
          <Route path="/sync-logs" element={<Navigate to="/integrations?tab=logs" replace />} />
          {/* U35 (список 26.10): страница «Ошибки (демо)» скрыта; cleanup-п.1
              (31.10.2026): мёртвый ErrorsDemoPage.tsx удалён, редирект оставлен. */}
          <Route path="/errors-demo" element={<Navigate to="/trips" replace />} />
              {/* BL-66 (аудит 02.11.2026): неизвестный маршрут — явный 404 вместо
                  молчаливого редиректа на /login. Вне сессии ProtectedRoute по-прежнему
                  уводит на логин (прежнее поведение не меняется); в сессии пользователь
                  видит «Страница не найдена» + CTA «К списку походов». */}
              <Route path="*" element={
                <ProtectedRoute>
                  <Layout><NotFoundPage /></Layout>
                </ProtectedRoute>
              } />
            </Routes>
            </Suspense>
            </AuthProvider>
          </BrowserRouter>
        </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
