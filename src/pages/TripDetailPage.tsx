/**
 * Страница похода: 4 этапа воркфлоу «Меню → Проверка → Магазин → Чеки и итог»
 * (plan plans/2026-10-30-mobile-workflow-ux.md, подзадачи 2/3).
 *
 * Подзадача 26 аудита (2026-10-29, R8/R9): страница декомпозирована —
 * - состояние, загрузка и мутации — хук `useTripDetail` (единственный владелец
 *   state, компоненты им не владеют — «нет дублирования state»);
 * - производные view-модели (меню, закупка, дни, «на человека», чеклист,
 *   готовность) — чистый модуль `utils/tripDerived.ts`;
 * - презентация — компоненты `TripActions` (шапка), `StageTabBar` (мобильный док)
 *   и вкладки этапов (`TripDayShoppingTab`, `ExclusionCheckbox` и др.);
 *   KPI-панель и скрытая полоса сводки удалены (k1677 — недостижимый дубль «Итога»);
 * - здесь остались только layout, переключатель этапов и модалки.
 *
 * Мобильный воркфлоу (30.10.2026): прежние 6 равноправных вкладок стали
 * 4 этапами; «По дням» — вид списка внутри этапа ② «Проверка» (локальный
 * state `shopView`; вид «На человека» вырезан — bugs-trip-shopping-stage п.5);
 * этап живёт в URL (?stage=);
 * на мобильном навигация — нижний таб-бар + степпер (`StageTabBar`).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import PageLoader from '../components/PageLoader';
// design-п.5: растровый арт под стеклом шапки (утверждён 03.11.2026; после
// отката фото-обложек SVG-заглушки под blur не читались — владелец: «пропала»)
import type { Recipe, Trip } from '../types';
import type { StageId } from '../components/StageTabBar';
import { useIsMobile } from '../components/FilterSheet';
import { Button } from '../components/Button';
import { useToast } from '../components/ToastProvider';
import { money } from '../utils/itogModel';
import { subscribeSyncDropped } from '../sync/syncNotice';
import { getRecipes } from '../api/client';
import HomeWeekSection from '../components/home/HomeWeekSection';
import { isHomeTrip } from '../utils/tripKind';

import { useTripDetail } from './useTripDetail';
import TripDetailBody from './trip/TripDetailBody';
import TripDetailModals from './trip/TripDetailModals';

export default function TripDetailPage() {
  const { showSuccess, showInfo, showError } = useToast();
  // trip-web.html:434 — копируем текст итога и показываем тост.
  // Сумма — та же, что на экране «Итог»: `view.moneyTotals` уже учитывает
  // офлайн-правки (включая ещё не отправленную общую сумму чека). Раньше здесь
  // брался серверный `trip.checksGrandTotal`, и офлайн-сумма в шаринг не попадала.
  const shareTripSummary = async () => {
    const totals = view ? view.moneyTotals : null;
    const sumText = totals ? money(totals.total, totals.approx) : '—';
    const text = `${trip?.name ?? ''}\n${trip?.startDate ?? ''} — ${trip?.endDate ?? ''}\n${sumText}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      }
      showSuccess('Текст итога скопирован — вставьте в мессенджер');
    } catch {
      showInfo('Не удалось скопировать — выделите текст вручную');
    }
  };
  const navigate = useNavigate();
  const d = useTripDetail();
  const isMobile = useIsMobile();
  const { trip, loading, error, activeTab, setActiveTab, view } = d;

  // k1672: домашний поход - каталог блюд с составом для панели недели. Загрузчик
  // тот же, что у остальных экранов (getRecipes), второго запроса нет. Обычный
  // поход (kind отсутствует = HIKE) сюда не заходит и ничего не грузит.
  const home = isHomeTrip(trip);
  const [homeRecipes, setHomeRecipes] = useState<Recipe[] | null>(null);
  useEffect(() => {
    if (!home) return;
    let alive = true;
    getRecipes()
      .then((list) => { if (alive) setHomeRecipes(list); })
      .catch(() => { if (alive) setHomeRecipes([]); });
    return () => { alive = false; };
  }, [home]);

  // k1651: правка снята с очереди сервером (например, позиция исключена из
  // закупки) — объясняем причину тостом, а не оставляем «вечную ошибку».
  useEffect(() => subscribeSyncDropped((message) => showError(message)), [showError]);
  // k1132: поиск по составу закупки (этап «Состав»)

  if (loading) {
    return (
      <PageLoader />
    );
  }

  // k201: «Поход не найден» — только когда данные РЕАЛЬНО не пришли. Раньше
  // любая не-error загрузка без trip (после смены :id, пока идёт повторная
  // загрузка) рисовала «Поход не найден» — страница «переставала открываться».
  // Теперь пока данные грузятся, экран показывает спиннер, а не «не найден».
  if ((!trip || !view) && !error && (loading || d.reloading)) {
    return <PageLoader />;
  }

  if (error || !trip || !view) {
    // navigation-п.4: у ошибки загрузки ОБЯЗАНА быть рабочая «Повторить»
    // (баг: мёртвая кнопка в error-state этапа ④ — PriceOverridesTab.tsx:446
    // до cleanup-п.5) и путь назад к списку походов.
    return (
      <div className="text-center py-12">
        <p style={{ color: 'var(--fire)' }}>{error || 'Не удалось открыть поход. Попробуйте ещё раз.'}</p>
        <div className="flex items-center justify-center gap-3 mt-4">
          <Button variant="primary" onClick={() => void d.loadData()} data-testid="trip-error-retry">Повторить</Button>
          <Button variant="ghost" onClick={() => navigate('/trips')}>← Назад к походам</Button>
        </div>
      </div>
    );
  }

  const stage = activeTab as StageId;
  // Статусы этапов — из единой готовности (utils/readiness): дублей нет
  // transparency-п.1: readiness-шаг «shopping» переименован в `store` (семантика
  // «взято N из M» = этап ③ Магазин) — маппинг выпрямлен, без перекрёстных имён.
  const done: Record<StageId, boolean> = {
    menu: view.readiness.menu === 'done',
    shopping: view.checklistRowIds.length > 0,
    store: view.readiness.store === 'done',
    checks: view.readiness.checks === 'done',
    ready: view.readiness.ready, // redesign п.5
  };


  return (
    <div className="space-y-4 md:space-y-6 stage-page">
      {/* k1672: панель недели только для домашнего похода; пока каталог грузится -
          честное пустое состояние, после - блюда с составом */}
      {home && (
        <HomeWeekSection
          kind={home ? 'HOME' : undefined}
          start={trip.startDate}
          recipes={homeRecipes === null ? [] : homeRecipes.map((r) => ({
            id: String(r.id),
            name: r.name,
            mealType: r.mealType,
            ingredients: r.ingredients.map((i) => ({
              name: i.ingredient?.name ?? i.ingredientName ?? '',
              amount: i.amount,
              unit: i.ingredient?.unit ?? '',
            })),
          }))}
        />
      )}
      <TripDetailBody d={d} trip={trip} view={view} stage={stage} done={done} isMobile={isMobile} shareTripSummary={shareTripSummary} />
      <TripDetailModals d={d} trip={trip} view={view} />
    </div>
  );
}
