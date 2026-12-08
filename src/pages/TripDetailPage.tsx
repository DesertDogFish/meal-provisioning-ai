/**
 * Страница похода: 4 этапа воркфлоу «Меню → Проверка → Магазин → Чеки и итог»
 * (plan plans/2026-10-30-mobile-workflow-ux.md, подзадачи 2/3).
 *
 * Подзадача 26 аудита (2026-10-29, R8/R9): страница декомпозирована —
 * - состояние, загрузка и мутации — хук `useTripDetail` (единственный владелец
 *   state, компоненты им не владеют — «нет дублирования state»);
 * - производные view-модели (меню, закупка, дни, «на человека», чеклист,
 *   готовность) — чистый модуль `utils/tripDerived.ts`;
 * - презентация — компоненты `TripActions` (шапка), `TripSummaryPanel`
 *   (KPI + готовность), `TripDaysList`/`TripMealCard` (меню),
 *   `TripDayShoppingTab`, `ExclusionCheckbox`;
 * - здесь остались только layout, переключатель этапов и модалки.
 *
 * Мобильный воркфлоу (30.10.2026): прежние 6 равноправных вкладок стали
 * 4 этапами; «По дням» — вид списка внутри этапа ② «Проверка» (локальный
 * state `shopView`; вид «На человека» вырезан — bugs-trip-shopping-stage п.5);
 * этап живёт в URL (?stage=);
 * на мобильном навигация — нижний таб-бар + степпер (`StageTabBar`).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';

import PageLoader from '../components/PageLoader';
import TripShopTab from '../components/TripShopTab';
import TripChecksWeb from '../components/TripChecksWeb';
import AddMealModal from '../components/AddMealModal';
import MealCompositionModal from '../components/MealCompositionModal';
import ManualItemsModal from '../components/ManualItemsModal';
import TripActions from '../components/TripActions';
// design-п.5: растровый арт под стеклом шапки (утверждён 03.11.2026; после
// отката фото-обложек SVG-заглушки под blur не читались — владелец: «пропала»)
import headerArt from '../assets/atmosphere/camp-ready.webp';
import TripSummaryPanel from '../components/TripSummaryPanel';
import TripDaysList from '../components/TripDaysList';
import TripMenuWeb from '../components/TripMenuWeb';
import TripMenuMobile from '../components/TripMenuMobile';
import TripSostavMobile from '../components/mobile/TripSostavMobile';
import TripShopMobile from '../components/mobile/TripShopMobile';
import TripChecksMobile from '../components/mobile/TripChecksMobile';
import TripItogMobile from '../components/mobile/TripItogMobile';
import type { Trip } from '../types';


import StageTabBar, { type StageId } from '../components/StageTabBar';
import TripItogWeb from '../components/TripItogWeb';
import { StageNextCta } from '../components/StageNextCta';
import { RecipeViewSheet } from '../components/RecipeViewSheet';
import { useIsMobile } from '../components/FilterSheet';
import { ConflictDialog } from '../components/ConflictDialog'; // BL-41: 409 «данные изменились»
import { KebabMenu } from '../components/KebabMenu';
import { globalCatalogRecipeId } from '../utils/recipeRef'; // navigation-п.2: CTA «Далее»
import { Button } from '../components/Button';
import { useToast } from '../components/ToastProvider';
import { api } from '../api/client';
import { manualForDay, manualForTrip } from '../utils/manualItems'; // U40
import { formatAmount } from '../utils/calculations';

import { useTripDetail } from './useTripDetail';

export default function TripDetailPage() {
  const { showSuccess, showInfo } = useToast();
  // trip-web.html:434 — копируем текст итога и показываем тост
  const shareTripSummary = async () => {
    const text = `${trip?.name ?? ''}\n${trip?.startDate ?? ''} — ${trip?.endDate ?? ''}\n${view?.tripSummary.totalCost ?? 0} ₽`;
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
  // k1132: поиск по составу закупки (этап «Состав»)
  const [sostavQuery, setSostavQuery] = useState('');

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
      {/* design-п.5 «стекло поверх арта» (tasks/design-atmosphere-art.md):
          TripActions + сводка — ОДНА glass-карточка с арт-слоем обложки похода
          (redesign п.6: десктопные сегменты из карточки удалены). На mobile
          обёртка уходит в display:contents (CSS), чтобы sticky .trip-strip
          не терял липкость. */}
      {/* trip-web.html: шапка h1 + «даты · люди · дни · блюда», справа
          «Поделиться итогом» / PDF / kebab. Только десктоп; мобайл — прежний. */}
      {!isMobile && (
        <>
          <div className="page-head" data-testid="trip-page-head">
            <div>
              <h1>{trip.name}</h1>
              <div className="head-sub">
                {new Date(trip.startDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                {' — '}
                {new Date(trip.endDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                {' · '}{view.realPeople} чел · {(trip.days?.length ?? 0)} дн ·{' '}
                {(trip.days ?? []).reduce((a, dd) => a + (dd.meals?.length ?? 0), 0)} блюд
              </div>
            </div>
            <div className="head-actions flex">
              <Button variant="soft" size="sm" onClick={() => { void shareTripSummary(); }}>Поделиться итогом</Button>
              <Button variant="ghost" size="sm" onClick={() => window.open(`/trips/${trip.id}/print`, '_blank')}>PDF</Button>
              <KebabMenu
                label="Ещё"
                testId="trip-page-kebab"
                items={[
                  { id: 'edit', label: 'Редактировать поход', testId: 'trip-page-kebab-edit', onSelect: () => navigate('/trips') },
                  { id: 'share', label: 'Поделиться', testId: 'trip-page-kebab-share', onSelect: () => { void shareTripSummary(); } },
                  { id: 'pdf', label: 'Скачать PDF', testId: 'trip-page-kebab-pdf', onSelect: () => window.open(`/trips/${trip.id}/print`, '_blank') },
                  { id: 'delete', label: 'Удалить', danger: true, testId: 'trip-page-kebab-delete', onSelect: () => { if (window.confirm('Удалить поход?')) void api.del(`/trips/${trip.id}`).then(() => navigate('/trips')); } },
                ]}
              />
            </div>
          </div>
          <nav className="stages" role="tablist" aria-label="Этапы похода">
            {([['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={stage === id}
                      data-testid={`trip-stage-${id}`}
                      onClick={() => setActiveTab(id)}>{label}</button>
            ))}
          </nav>
        </>
      )}
      {isMobile && (<>
      <div className="trip-header-glass" data-testid="trip-header-glass">
      <div className="trip-header-glass__art" aria-hidden style={{ backgroundImage: `url(${headerArt})` }} />
      <div className="trip-header-glass__in space-y-4 md:space-y-6">
      {/* Header — подзадача 26: TripActions (+ kebab с отчётом, подзадача 7) */}
      {isMobile && <TripActions trip={trip} />}

      {/* Мобильная sticky-полоса похода (подзадача 1); на десктопе — прежние KPI */}
      <TripSummaryPanel
        trip={trip}
        tripSummary={view.tripSummary}
        realPeople={view.realPeople}
        readiness={view.readiness}
        boughtInList={view.boughtInList}
        checklistTotal={view.checklistRowIds.length}
        factCount={view.factCount}
        factsTotal={view.factsTotal}
        stage={stage}
        done={done}
        estimated={view.shoppingEstimate.estimated}
        estimatedTotal={view.shoppingEstimate.estimatedTotal}
        onStage={(s) => { setActiveTab(s); }}
        onOpenReport={() => setActiveTab('ready')} // redesign п.5/п.6: отчёт — этап ⑤
      />
      </div>
      </div>
      {/* Единственная мобильная навигация этапов — нижний таб-бар (5 этапов) */}
      <StageTabBar stage={stage} onStage={setActiveTab} done={done} />
      </>)}

      {/* Этап ①: меню по дням */}
      {stage === 'menu' && !isMobile && (
        <TripMenuWeb
          menuByDays={view.menuByDays}
          trip={trip as Trip}
          manualItems={d.manualItems}
          onDayPeopleChange={d.setDayPeopleOverride}
          onSaveDayPeople={(dayId) => void d.handleUpdateDayPeople(dayId)}
          onAddMeal={(ctx) => d.setAddMealCtx(ctx)}
          onAddDayProduct={(dayId, dayLabel) => d.setManualCtx({ dayId, dayLabel })}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
          onDeleteMeal={(dayId, mealId, mealName, dayDate) => void d.handleDeleteMeal(dayId, mealId, mealName, dayDate)}
        />
      )}
      {stage === 'menu' && isMobile && (
        <TripMenuMobile
          trip={trip}
          menuByDays={view.menuByDays}
          manualItems={d.manualItems}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          onDayPeopleChange={d.setDayPeopleOverride}
          onSaveDayPeople={(dayId) => void d.handleUpdateDayPeople(dayId)}
          onAddMeal={(ctx) => d.setAddMealCtx(ctx)}
          onAddDayProduct={(dayId, dayLabel) => d.setManualCtx({ dayId, dayLabel })}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
          onDeleteMeal={(dayId, mealId, mealName, dayDate) => void d.handleDeleteMeal(dayId, mealId, mealName, dayDate)}
        />
      )}

      {/* Этап ②: закупка — три вида одного списка (подзадача 3) */}
      {/* trip-web.html, этап «Состав»: СОСТАВ ЗАКУПКИ + поиск, подсказка,
          категории со счётчиком и строки-чекбоксы с полем количества. */}
      {stage === 'shopping' && !isMobile && (
        <div data-testid="trip-sostav">
          <div className="toolbar" style={{ margin: '0 0 12px' }}>
            <div className="search-wrap">
              <Search size={16} aria-hidden />
              <input className="search" value={sostavQuery} onChange={(e) => setSostavQuery(e.target.value)}
                     placeholder="Найти продукт…" aria-label="Найти продукт" />
            </div>
          </div>
          <div className="section-label">Состав закупки</div>
          <div className="panel">
            <div className="panel-head">
              <div className="panel-sub">Отметьте, что уже есть дома — исключённое не пойдёт в магазин и в чеки</div>
            </div>
            {view.checklist.map(group => {
              const rows = group.rows.filter(r => !sostavQuery.trim() || r.name.toLowerCase().includes(sostavQuery.trim().toLowerCase()));
              if (rows.length === 0) return null;
              return (
                <div key={group.category}>
                  <div className="grp"><span>{group.category}</span><span className="grp-cnt">{rows.length}</span></div>
                  {rows.map(row => {
                    const excluded = d.shoppingExcluded.has(row.ingredientId);
                    const manual = d.manualItems.some(mi => String(mi.ingredientId) === String(row.ingredientId));
                    const qty = formatAmount(row.needed, row.unit);
                    const unit = qty.replace(/^[\d\s,.]+/, '');
                    return (
                      <div key={`${row.ingredientId}@${row.needed}`} className={`prow${excluded ? ' off' : ''}`}>
                        <label className="chk-hit">
                          <input className="chk" type="checkbox" checked={excluded}
                                 onChange={() => d.toggleShoppingExcluded(row.ingredientId)}
                                 aria-label={`Исключить: ${row.name}`} />
                        </label>
                        <div>
                          <div className="prow-name">
                            {row.name}
                            {excluded && <span className="prow-excl">исключено из закупки</span>}
                          </div>
                          <div className="prow-meta">
                            {row.category.toLowerCase()} · {manual ? 'добавлено вручную' : 'из рецептов'}
                          </div>
                        </div>
                        <span className="num">
                          <input value={qty.replace(/\s*\S+$/, '')} readOnly aria-label={`Количество: ${row.name}`} />
                          <span className="unit">{unit}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {view.checklist.length === 0 && (
              <div className="empty" style={{ padding: 18 }}>Состав пуст — сначала соберите меню</div>
            )}
          </div>
        </div>
      )}
      {stage === 'shopping' && isMobile && (
        <TripSostavMobile
          trip={trip}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          checklist={view.checklist}
          query={sostavQuery}
          onQuery={setSostavQuery}
          excluded={d.shoppingExcluded}
          manualItems={d.manualItems}
          onToggle={d.toggleShoppingExcluded}
        />
      )}

      {/* Этап ④: чеки и итог — данные и view-модели из общего пайплайна
          страницы (cleanup-п.5): переход на этап НЕ делает сетевых запросов,
          суммы ② и ④ идентичны по построению */}
      {stage === 'checks' && !isMobile && (
        <TripChecksWeb
          view={view}
          boughtSet={d.checklistBought}
          onCommitActualTotal={d.commitCheckTotal}
        />
      )}
      {stage === 'checks' && isMobile && (
        <TripChecksMobile
          tripName={trip.name}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          view={view}
          boughtSet={d.checklistBought}
          onCommitActualTotal={d.commitCheckTotal}
        />
      )}

      {/* Этап ③: магазин — чеклист «что беру» (U38: ЦЕЛЫЕ упаковки, группы по
          категориям; подзадача 5: мобильный сценарий «одной рукой») */}
      {stage === 'store' && !isMobile && (
        <TripShopTab
          groups={view.checklist}
          bought={d.checklistBought}
          actualQty={d.actualQty}
          manualIngredientIds={new Set(d.manualItems.map(mi => String(mi.ingredientId)))}
          onToggleRow={d.toggleBought}
          onCommitActualQty={d.commitActualQty}
          onSetAll={(on) => d.setAllBought(on, view.checklistRowIds)}
        />
      )}
      {stage === 'store' && isMobile && (
        <TripShopMobile
          trip={trip}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          groups={view.checklist}
          bought={d.checklistBought}
          onToggleRow={d.toggleBought}
          onSetAll={(on) => d.setAllBought(on, view.checklistRowIds)}
        />
      )}

      {/* redesign п.5: этап ⑤ «Поход готов» — отчёт ВНУТРИ воркфлоу (R8: TripReportView);
          оформление утверждено 03.11.2026: арт camp-ready.webp под вуалью .66→.88 + blur 3px */}
      {stage === 'ready' && isMobile && (
        <TripItogMobile
          trip={trip}
          view={view}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
        />
      )}

      {stage === 'ready' && !isMobile && (
        <TripItogWeb
          trip={trip}
          view={view}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
        />
      )}

      {/* navigation-п.2: явный CTA «Далее» в конце каждого этапа — следующий шаг
          одним кликом; на незаполненном этапе — подсказка, чего не хватает */}
      {isMobile && <div className="stage-next-wrap">
        {/* redesign п.4: CTA ① до утверждения — кнопка «Утвердить меню» (мутация);
            B3: на этапе ③ — «Подтвердить закупку» отдельно от меню */}
        <StageNextCta tripId={String(trip.id)} stage={stage} done={done} onStage={setActiveTab}
                      onApproveMenu={d.approveMenu}
                      onApproveShopping={d.approveShopping}
                      shoppingApproved={trip.shoppingApproved === true} />
      </div>}

      {/* Модалка A — «Добавить приём пищи» (FORM-spec §2.1): одна commit-кнопка,
          контекст дня, превью блюда; состав здесь НЕ редактируется.
          Fix-7 (п.7): люди приёма = люди дня (override дня ?? defaultPeople) */}
      {d.addMealCtx && (
        <AddMealModal
          tripId={trip.id}
          defaultPeople={trip.defaultPeople}
          dayPeople={
            trip.days?.find(dd => dd.id === d.addMealCtx?.dayId)?.peopleOverride ?? trip.defaultPeople
          }
          day={{ dayId: d.addMealCtx.dayId, dayDate: d.addMealCtx.dayDate, dayIndex: d.addMealCtx.dayIndex }}
          initialMealType={d.addMealCtx.mealType ?? 'LUNCH'}
          initialRecipeId={d.addMealCtx.recipeId}
          onClose={() => d.setAddMealCtx(null)}
          onAdded={d.handleMealAdded}
        />
      )}

      {/* Модалка B — «Состав приёма» (FORM-spec §2.2): только для существующего приёма,
          batch PUT composition + refetch summary после сохранения */}
      {d.compositionMeal && (
        <MealCompositionModal
          tripId={trip.id}
          mealId={d.compositionMeal.mealId}
          isAdmin={d.isEditorAdmin === true}
          onClose={() => d.setCompositionMeal(null)}
          onSaved={() => { d.reloadInBackground(); }}
          onEditCatalogRecipe={(recipeId) => {
            // Fix-2 (п.7) + navigation-п.5: резолв снепшота в глобальный каталог —
            // общая утилита recipeRef (иначе /recipes?edit= не находит блюдо).
            navigate(`/recipes?edit=${globalCatalogRecipeId(recipeId, d.tripRecipes)}`);
          }}
        />
      )}

      {/* navigation-п.5: sheet read-only просмотра блюда из меню — данные снепшота
          (состав на людей приёма + ккал) и выход в каталог /recipes?view=<globalId>;
          удалённое из каталога блюдо — нота вместо битой ссылки */}
      {d.viewRecipeId && (() => {
        const recipe = d.recipesMap.get(String(d.viewRecipeId));
        if (!recipe) return null;
        const mealRow = view.menuByDays
          .flatMap(day => day.meals)
          .find(m => String(m.recipeId) === String(d.viewRecipeId));
        const globalId = globalCatalogRecipeId(d.viewRecipeId, d.tripRecipes);
        const inCatalog = d.recipes.some(r => String(r.id) === globalId);
        const ingredients = mealRow
          ? mealRow.ingredients.map(i => ({ name: i.name, amount: i.amount, unit: i.unit }))
          : (recipe.ingredients ?? []).map((ri) => ({
              name: ri.ingredient?.name ?? 'Неизвестный',
              amount: Number(ri.amount),
              unit: ri.ingredient?.unit ?? 'PCS',
            }));
        return (
          <RecipeViewSheet
            recipe={recipe}
            servings={mealRow?.servings ?? null}
            ingredients={ingredients}
            catalogRecipeId={inCatalog ? globalId : null}
            onClose={() => d.setViewRecipeId(null)}
            onOpenInCatalog={inCatalog ? () => navigate(`/recipes?view=${globalId}`) : undefined}
            // V41 (recipe-instructions-ui, п.8): «открыть рецепт полностью» —
            // экран «Готовим» с крупным текстом и Wake Lock. Порции передаём,
            // чтобы состав на кухне совпадал с тем, на сколько людей готовят.
            onOpenCook={recipe.instructions ? () => navigate(
              `/recipes/${encodeURIComponent(String(recipe.id))}/cook` +
              (mealRow?.servings ? `?servings=${mealRow.servings}` : '')
            ) : undefined}
          />
        );
      })()}

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {d.confirmDialog}

      {/* BL-41 (AU-13): конфликт оптимистичной блокировки — диалог «данные изменились»
          с повторной загрузкой. Слушает сигнал из api/client, поэтому срабатывает
          на любой мутации похода, не только на этой вкладке. */}
      <ConflictDialog onReload={d.reloadAfterConflict} />

      {/* Модалка ручных позиций (U40): продукты к дню (dayId) или ко всему походу (null) */}
      {d.manualCtx && (
        <ManualItemsModal
          tripId={trip.id}
          dayId={d.manualCtx.dayId}
          dayLabel={d.manualCtx.dayLabel}
          isAdmin={d.isEditorAdmin === true}
          items={d.manualCtx.dayId == null
            ? manualForTrip(d.manualItems)
            : manualForDay(d.manualItems, d.manualCtx.dayId)}
          products={view.manualProductOptions}
          onClose={() => d.setManualCtx(null)}
          onChanged={() => { void d.refreshManual(); }}
        />
      )}
    </div>
  );
}
