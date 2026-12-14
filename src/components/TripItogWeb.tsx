import { useRef, useState } from 'react';

import type { Trip } from '../types/tripDetail';
import type { TripView } from '../utils/tripDerived';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';
import { itogShopRowView, itogShopRows, money, APPROX_HINT } from '../utils/itogModel';
import { useOffline } from '../hooks/useOffline';
import { useSegThumb } from '../hooks/useSegThumb';

import { ScreenStateView } from './ScreenStateViews';

type Tab = 'summary' | 'menu' | 'shop' | 'shares';

export interface TripItogWebProps {
  trip: Trip;
  view: TripView;
  /** отметки «куплено» (ключи `checklistRowKey`) — статус строки закупки, не цена */
  boughtSet: ReadonlySet<string>;
  onOpenComposition: (dayId: string, mealId: string) => void;
}

/**
 * k1183: вкладка «Итог» по trip-web.html (renderReady).
 *
 * k1644: сумма и признак «≈» — из ЕДИНОЙ функции `itogTotals` (та же, что у
 * мобильного «Итога» и экрана «Чеки»): пока ни один чек не введён, сумма —
 * примерная оценка и все деньги идут с префиксом «≈» (макет trip-web.html:807).
 */
export function TripItogWeb({ trip, view, boughtSet, onOpenComposition }: TripItogWebProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [tab, setTab] = useState<Tab>('summary');
  // k2932: тот же бегунок, что у этапов похода, — подменю «Итога» переключается плавно.
  const rtabsRef = useRef<HTMLDivElement>(null);
  useSegThumb(rtabsRef, tab);
  const people = Math.max(1, Math.round(view.realPeople));
  const peopleWord = pluralize(people, ['человек', 'человека', 'человек']);
  // k1720: строки закупки строит общий itogModel (то же правило, что у мобильного).
  const shopRows = itogShopRows(view, boughtSet);
  // k1644 (ревью, блокер 1): сумма/«≈» — из единого `view.moneyTotals`, той же
  // функции, что полоса сводки, мобильный «Итог» и печать.
  const totals = view.moneyTotals;
  const fact = totals.total;
  const approx = totals.approx;
  // «куплено» — общий счётчик чеклиста (`boughtInList`: ключи checklistRowKey,
  // голый id не находится — грабли k1239)
  const bought = view.boughtInList;
  const days = trip.days?.length ?? 0;
  const meals = view.menuByDays.reduce((a, d) => a + d.meals.length, 0);
  const shortDate = (v: string) => new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const dates = `${shortDate(trip.startDate)} — ${shortDate(trip.endDate)}`;
  /** деньги макета: «1 234 ₽» / «≈ 1 234 ₽» (trip-web.html:807). */
  const m = (v: number) => money(v, approx);

  return (
    <section className="stage-ready" data-testid="trip-itog" style={{ position: 'relative' }}>
      <ScreenStateView offline={!online} />
      <div className="stage-ready-art" aria-hidden />
      <div className="stage-ready-veil" aria-hidden />
      <div className="stage-ready-in">
        <div className="subtabs" role="tablist" aria-label="Разделы итога" ref={rtabsRef}>
          <span className="seg-thumb" aria-hidden="true" />
          {([['summary', 'Итог похода'], ['menu', 'Меню по дням'], ['shop', 'Закупка'], ['shares', 'Кто сколько']] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        {tab === 'summary' && (
          <>
            <div className="section-label">Итог похода</div>
            <div className="panel">
              <div className="panel-head"><div className="panel-sub">{dates} · {people} {peopleWord}</div></div>
              <div className="kv"><span>Участники</span><b>{people} {peopleWord}</b></div>
              <div className="kv"><span>Дней · блюд</span><b>{days} · {meals} {pluralize(meals, ['блюдо', 'блюда', 'блюд'])}</b></div>
              {/* trip-web.html:809 — «Закупка (примерно)» / «Закупка (факт)» */}
              <div className="kv"><span>{approx ? 'Закупка (примерно)' : 'Закупка (факт)'}</span><b>{fact ? m(fact) : 'нет данных'}</b></div>
              <div className="kv"><span>На человека</span><b>{fact ? m(Math.round(fact / people)) : '—'}</b></div>
              <div className="kv"><span>Куплено позиций</span><b>{bought} из {view.includedShoppingFinal.length}</b></div>
              {/* trip-web.html:812 — «Без цены» только когда сумма уже точная
                  (как на мобильном «Итоге»: пока «≈», это все позиции и цифра шумит) */}
              {totals.unpriced > 0 && !approx && (
                <div className="kv"><span>Без цены</span><b>{totals.unpriced}</b></div>
              )}
            </div>
            {/* k1644 п.3: подпись-пояснение рядом с приблизительной суммой (не модалка) */}
            {approx && <p className="hint" data-testid="itog-approx-hint">{APPROX_HINT}</p>}
          </>
        )}

        {tab === 'menu' && (
          <>
            <div className="section-label">Меню по дням</div>
            <div className="panel">
              {view.menuByDays.map((day, di) => {
                const tripDay = trip.days?.[di];
                return (
                  <div key={day.dayDate}>
                    <div className="grp"><span>День {di + 1} · {new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</span><span className="grp-cnt">{day.effectivePeople} чел</span></div>
                    {day.meals.length === 0 && <div className="rowitem"><div className="panel-sub">Блюд нет</div></div>}
                    {day.meals.map((meal, mi) => (
                      <button key={`${meal.recipeId}-${mi}`} type="button" className="rowitem rowitem--link"
                              onClick={() => { const tm = tripDay?.meals?.[mi]; if (tm) onOpenComposition(String(tripDay!.id), String(tm.id)); }}>
                        <div><b>{meal.recipeName}</b><div className="panel-sub">{mealTypeLabels[meal.mealType]}</div></div>
                        <span className="panel-sub">состав →</span>
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'shop' && (
          <>
            <div className="section-label">Закупка</div>
            <div className="panel">
              {/* trip-web.html:793 — сумма в шапке тоже с «≈», пока она примерная;
                  исключённые позиции не считаются (как `inShop()` макета) */}
              <div className="panel-head"><div className="panel-sub">{bought} из {view.includedShoppingFinal.length} куплено · {fact ? m(fact) : 'суммы нет'}</div></div>
              {shopRows.map((r) => {
                // k1720: статус «куплено» не выводится из цены; цена отдельно.
                const row = itogShopRowView(r);
                return (
                  <div className="rowitem" key={r.id}>
                    <div><b>{r.name}</b><div className="panel-sub">{r.amount}</div></div>
                    <span className="panel-sub" title={row.estimateLabel ? 'Средняя цена продукта' : row.estimated ? 'Расчётная цена' : undefined}>
                      {row.status ? `${row.status} · ` : ''}{row.price}{row.estimateLabel ? ` · ${row.estimateLabel}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'shares' && (
          <>
            <div className="section-label">Кто сколько должен</div>
            <div className="panel">
              {/* trip-web.html:799 — «поровну · примерно» */}
              <div className="panel-head"><div className="panel-sub">поровну{approx ? ' · примерно' : ''}</div></div>
              <div className="kv"><span>Итого на всех</span><b>{fact ? m(fact) : 'нет данных'}</b></div>
              <div className="kv"><span>С каждого</span><b>{fact ? m(Math.round(fact / people)) : '—'}</b></div>
              {Array.from({ length: people }, (_, i) => (
                <div className="rowitem" key={i}><div>{i === 0 ? 'Вы' : `Участник ${i + 1}`}</div><span className="panel-sub">{fact ? m(Math.round(fact / people)) : '—'}</span></div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default TripItogWeb;
