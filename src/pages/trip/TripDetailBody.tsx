import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';

import headerArt from '../../assets/atmosphere/camp-ready.webp';
import TripShopTab from '../../components/TripShopTab';
import TripChecksWeb from '../../components/TripChecksWeb';
import TripActions from '../../components/TripActions';
import TripMenuWeb from '../../components/TripMenuWeb';
import TripMenuMobile from '../../components/TripMenuMobile';
import TripSostavMobile from '../../components/mobile/TripSostavMobile';
import TripShopMobile from '../../components/mobile/TripShopMobile';
import TripChecksMobile from '../../components/mobile/TripChecksMobile';
import TripItogMobile from '../../components/mobile/TripItogMobile';
import ScrollTopButton from '../../components/mobile/ScrollTopButton';
import StageTabBar, { type StageId } from '../../components/StageTabBar';
import TripItogWeb from '../../components/TripItogWeb';
import { KebabMenu } from '../../components/KebabMenu';
import TripSyncBanner from '../../components/TripSyncBanner';
import ManualItemsListModal from '../../components/ManualItemsListModal';
import { Button } from '../../components/Button';
import { formatAmount } from '../../utils/calculations';
import { formatDateRange } from '../../utils/format';
import { pluralize } from '../../utils/pluralize';
import { api } from '../../api/client';
import type { Trip } from '../../types';
import type { useTripDetail } from '../useTripDetail';
import { ScreenStateView } from '../../components/ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';
import { useSegThumb } from '../../hooks/useSegThumb';
type D = ReturnType<typeof useTripDetail>;
export interface TripDetailBodyProps {
  d: D;
  trip: NonNullable<D['trip']>;
  view: NonNullable<D['view']>;
  stage: StageId;
  done: Record<StageId, boolean>;
  isMobile: boolean;
  shareTripSummary: () => Promise<void>;
}
/** k1303: все рендер-ветки этапов похода (desktop/mobile). */
export default function TripDetailBody({ d, trip, view, stage, done, isMobile, shareTripSummary }: TripDetailBodyProps) {
  const navigate = useNavigate();
  const { online } = useOffline();
  const [manualListOpen, setManualListOpen] = useState(false);
  const setActiveTab = d.setActiveTab;
  const [sostavQuery, setSostavQuery] = useState('');
  const stagesRef = useRef<HTMLElement>(null);
  useSegThumb(stagesRef, stage);
  const shoppingAllRows = ((view as unknown as { shoppingAll?: typeof view.visibleShopping }).shoppingAll ?? view.visibleShopping ?? []);
  const excludedRows = shoppingAllRows.filter(i => i.excluded);
  const catOf = (id: string | number) => view.productInfo.get(String(id))?.category || 'Прочее';
  const excludedByCat = new Map<string, typeof excludedRows>();
  for (const it of excludedRows) {
    const c = catOf(it.ingredientId);
    excludedByCat.set(c, [...(excludedByCat.get(c) ?? []), it]);
  }
  const people = Math.round(view.realPeople);
  return (
    <div className="space-y-4 md:space-y-6 stage-page">
      <TripSyncBanner />
      {!isMobile && (
        <>
          <div className="page-head" data-testid="trip-page-head">
            <div>
              <h1>{trip.name}</h1>
              <div className="head-sub">
                {formatDateRange(trip.startDate, trip.endDate)}
                {' · '}{people} {pluralize(people, ['человек', 'человека', 'человек'])} · {(trip.days?.length ?? 0)} {pluralize(trip.days?.length ?? 0, ['день', 'дня', 'дней'])} ·{' '}
                {(trip.days ?? []).reduce((a, dd) => a + (dd.meals?.length ?? 0), 0)} {pluralize((trip.days ?? []).reduce((a, dd) => a + (dd.meals?.length ?? 0), 0), ['блюдо', 'блюда', 'блюд'])}
              </div>
            </div>
            <div className="head-actions flex">
              <Button variant="soft" size="sm" onClick={() => { void shareTripSummary(); }}>Поделиться итогом</Button>
              <Button variant="ghost" size="sm" onClick={() => window.open(`/trips/${trip.id}/print`, '_blank')}>PDF</Button>
              <KebabMenu
                label="Ещё"
                testId="trip-page-kebab"
                items={[
                  { id: 'edit', label: 'Редактировать поход', testId: 'trip-page-kebab-edit', onSelect: () => navigate(`/trips?edit=${trip.id}`) },
                  { id: 'manual', label: 'Добавленные позиции', testId: 'trip-page-kebab-manual', onSelect: () => setManualListOpen(true) },
                  { id: 'delete', label: 'Удалить поход', danger: true, testId: 'trip-page-kebab-delete', onSelect: () => { if (window.confirm('Удалить поход?')) void api.del(`/trips/${trip.id}`).then(() => navigate('/trips')); } },
                ]}
              />
            </div>
          </div>
          <nav className="stages" role="tablist" aria-label="Этапы похода" ref={stagesRef}>
            <span className="seg-thumb" aria-hidden="true" />
            {([['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={stage === id}
                      className={done[id] ? 'is-done' : undefined}
                      data-testid={`trip-stage-${id}`}
                      onClick={() => setActiveTab(id)}>{label}</button>
            ))}
          </nav>
        </>
      )}
      {isMobile && (<>
      <div className="trip-header-glass" data-testid="trip-header-glass" data-trip-shell="mobile">
      <div className="trip-header-glass__art" aria-hidden style={{ backgroundImage: `url(${headerArt})` }} />
      <div className="trip-header-glass__in space-y-4 md:space-y-6">
      {isMobile && <TripActions trip={trip as unknown as Trip} onOpenManual={() => setManualListOpen(true)} />}
      </div>
      </div>
      <StageTabBar stage={stage} onStage={setActiveTab} done={done} />
      <ScrollTopButton />
      </>)}
      {stage === 'menu' && !isMobile && (
        <TripMenuWeb
          menuByDays={view.menuByDays}
          trip={trip as unknown as Trip}
          manualItems={d.manualItems}
          onDayPeopleChange={d.setDayPeopleOverride}
          onSaveDayPeople={(dayId, value) => void d.handleUpdateDayPeople(dayId, value)}
          onAddMeal={(ctx) => d.setAddMealCtx(ctx)}
          onAddDayProduct={(dayId, dayLabel) => d.setManualCtx({ dayId, dayLabel })}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
          onDeleteMeal={(dayId, mealId, mealName, dayDate) => void d.handleDeleteMeal(dayId, mealId, mealName, dayDate)}
          onDeleteManual={(id, name) => void d.handleDeleteManual(id, name)}
          onMoveMeal={d.handleMoveMeal}
          onMoveManual={d.handleMoveManual}
        />
      )}
      {stage === 'menu' && isMobile && (
        <TripMenuMobile
          trip={trip as unknown as Trip}
          menuByDays={view.menuByDays}
          manualItems={d.manualItems}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          onDayPeopleChange={d.setDayPeopleOverride}
          onSaveDayPeople={(dayId, value) => void d.handleUpdateDayPeople(dayId, value)}
          onAddMeal={(ctx) => d.setAddMealCtx(ctx)}
          onAddDayProduct={(dayId, dayLabel) => d.setManualCtx({ dayId, dayLabel })}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
          onDeleteMeal={(dayId, mealId, mealName, dayDate) => void d.handleDeleteMeal(dayId, mealId, mealName, dayDate)}
          onDeleteManual={(id, name) => void d.handleDeleteManual(id, name)}
          onMoveMeal={d.handleMoveMeal}
          onMoveManual={d.handleMoveManual}
        />
      )}
      {stage === 'shopping' && !isMobile && (
        <div data-testid="trip-sostav">
          <ScreenStateView offline={!online} />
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
              const exRows = excludedByCat.get(group.category) ?? [];
              if (rows.length === 0 && exRows.length === 0) return null;
              return (
                <div key={group.category}>
                  <div className="grp"><span>{group.category}</span><span className="grp-cnt">{rows.length + exRows.length}</span></div>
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
                        <span className="mini">{formatAmount(row.needed, row.unit)}</span>
                      </div>
                    );
                  })}
                  {(excludedByCat.get(group.category) ?? []).map(i => (
                    <div key={`ex-${i.ingredientId}`} className="prow off">
                      <label className="chk-hit">
                        <input className="chk" type="checkbox" checked
                               onChange={() => d.toggleShoppingExcluded(String(i.ingredientId))}
                               aria-label={`Вернуть в закупку: ${i.ingredientName}`} />
                      </label>
                      <div>
                        <div className="prow-name">
                          {i.ingredientName}
                          <span className="prow-excl">исключено из закупки</span>
                        </div>
                        <div className="prow-meta">{String(catOf(i.ingredientId)).toLowerCase()} · из рецептов</div>
                      </div>
                      <span className="mini">{formatAmount(i.totalAmount, i.unit)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
            {[...excludedByCat.entries()]
              .filter(([cat]) => !view.checklist.some(g => g.category === cat))
              .map(([cat, items]) => (
                <div key={`ex-cat-${cat}`}>
                  <div className="grp"><span>{cat}</span><span className="grp-cnt">{items.length}</span></div>
                  {items.map(i2 => (
                    <div key={`ex-${i2.ingredientId}`} className="prow off">
                      <label className="chk-hit">
                        <input className="chk" type="checkbox" checked
                               onChange={() => d.toggleShoppingExcluded(String(i2.ingredientId))}
                               aria-label={`Вернуть в закупку: ${i2.ingredientName}`} />
                      </label>
                      <div>
                        <div className="prow-name">
                          {i2.ingredientName}
                          <span className="prow-excl">исключено из закупки</span>
                        </div>
                        <div className="prow-meta">{cat.toLowerCase()} · из рецептов</div>
                      </div>
                      <span className="mini">{formatAmount(i2.totalAmount, i2.unit)}</span>
                    </div>
                  ))}
                </div>
              ))}
            {view.checklist.length === 0 && (
              <div className="empty" style={{ padding: 18 }}>Состав пуст — сначала соберите меню</div>
            )}
          </div>
        </div>
      )}
      {stage === 'shopping' && isMobile && (
        <TripSostavMobile
          trip={trip as unknown as Trip}
          stage={stage}
          onStage={setActiveTab}
          onBack={() => navigate('/trips')}
          checklist={view.checklist}
          allRows={shoppingAllRows.map(i => ({
            ingredientId: String(i.ingredientId),
            name: i.ingredientName,
            unit: i.unit,
            needed: i.totalAmount,
            category: String(catOf(i.ingredientId)),
            excluded: Boolean(i.excluded),
            actual: d.actualQty?.[String(i.ingredientId)] ?? null,
          }))}
          query={sostavQuery}
          onQuery={setSostavQuery}
          excluded={d.shoppingExcluded}
          manualItems={d.manualItems}
          onToggle={d.toggleShoppingExcluded}
          onQtyCommit={d.commitAmountOverride}
          overridden={new Set(Object.keys(view.amountOverrides))}
          onQtyReset={(ingredientId) => d.commitAmountOverride(ingredientId, null)}
        />
      )}
      {stage === 'checks' && !isMobile && (
        <TripChecksWeb
          view={view}
          boughtSet={d.checklistBought}
          onCommitActualTotal={d.commitCheckTotal}
          grandTotal={view.checksGrandTotal}
          onCommitGrand={d.commitChecksGrand}
        />
      )}
      {stage === 'checks' && isMobile && (
        <TripChecksMobile
          view={view}
          boughtSet={d.checklistBought}
          onCommitActualTotal={d.commitCheckTotal}
          grandTotal={view.checksGrandTotal}
          onCommitGrand={d.commitChecksGrand}
          onStage={(s) => setActiveTab(s)}
        />
      )}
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
          groups={view.checklist}
          bought={d.checklistBought}
          actualQty={d.actualQty}
          onQtyCommit={d.commitActualQty}
          onToggleRow={d.toggleBought}
          onSetAll={(on) => d.setAllBought(on, view.checklistRowIds)}
        />
      )}
      {stage === 'ready' && isMobile && (
        <TripItogMobile
          trip={trip as unknown as Trip}
          view={view}
          boughtSet={d.checklistBought}
          onShare={() => shareTripSummary()}
          onPrint={() => window.open(`/trips/${trip.id}/print`, '_blank')}
        />
      )}
      {stage === 'ready' && !isMobile && (
        <TripItogWeb
          trip={trip as unknown as Trip}
          view={view}
          boughtSet={d.checklistBought}
          onOpenComposition={(dayId, mealId) => d.setCompositionMeal({ dayId, mealId })}
        />
      )}
      {manualListOpen && (
        <ManualItemsListModal
          items={d.manualItems}
          products={view.manualProductOptions}
          onClose={() => setManualListOpen(false)}
          onAddProduct={() => { setManualListOpen(false); d.setManualCtx({ dayId: null }); }}
          onDelete={(id, name) => d.handleDeleteManual(id, name)}
        />
      )}
    </div>
  );
}
