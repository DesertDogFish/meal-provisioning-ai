import { Fragment, useRef, useState } from 'react';

import type { Trip } from '../types/tripDetail';
import type { TripView } from '../utils/tripDerived';
import { formatRub } from '../utils/format';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';
import { itogShopRowView, itogShopRows, money, perPersonPerDay, APPROX_HINT } from '../utils/itogModel';
import { useOffline } from '../hooks/useOffline';
import { useSegThumb } from '../hooks/useSegThumb';

import { ScreenStateView } from './ScreenStateViews';
import '../styles/trip-itog-web.css';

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
 *
 * k2936: вид сводки по макету (trip-web.html:901–920) — главная цифра, цена на
 * человека и в день, полоса «куплено N из M». Расчёт не менялся: сумма, «≈» и
 * «без цены» приходят из `view.moneyTotals`, новая только производная perDay.
 */
function SummaryTab({ fact, approx, people, perDay, bought, totalCount, pct, totals }: {
  fact: number;
  approx: boolean;
  people: number;
  perDay: number | null;
  bought: number;
  totalCount: number;
  pct: number;
  totals: TripView['moneyTotals'];
}) {
  const m = (v: number) => money(v, approx);
  return (
    <>
        <div className="section-label">Итог похода</div>
        <div className="panel">
          {/* trip-web.html:910 — подпись суммы: «Закупка · примерно» / «Закупка · факт» */}
          <div className="panel-head"><div className="panel-sub">{approx ? 'Закупка · примерно' : 'Закупка · факт'}</div></div>
          <div className="tiw-sum-hero">
            {/* k2936: «≈» отдельным span .52em, чтобы не спорил с цифрой */}
            <div className="tiw-sum-total">
              {fact > 0 && approx && <span className="tiw-sum-approx">≈</span>}
              {fact > 0 ? formatRub(fact) : 'нет данных'}
            </div>
            <div className="tiw-sum-note">
              {fact > 0 ? m(Math.round(fact / people)) : '—'} на человека
              {perDay != null && perDay > 0 ? ` · ≈ ${formatRub(perDay)} в день на человека` : ''}
            </div>
            {/* полоса скрыта, когда суммы нет (пустой поход) */}
            {fact > 0 && (
              <div className="tiw-sum-bar-wrap">
                <div className="tiw-sum-bar-head"><span>Куплено</span><b>{bought} из {totalCount}</b></div>
                <div className="tiw-sum-bar"><span style={{ width: `${pct}%` }} /></div>
                {/* «Без цены» только когда сумма уже точная: пока «≈», без цены все позиции */}
                {totals.unpriced > 0 && !approx && (
                  <div className="tiw-sum-hint">{totals.unpriced} без цены — сумма по ним не учтена</div>
                )}
              </div>
            )}
          </div>
        </div>
        {/* k1644 п.3: подпись-пояснение рядом с приблизительной суммой (не модалка) */}
        {approx && <p className="hint" data-testid="itog-approx-hint">{APPROX_HINT}</p>}
    </>
  );
}

export function TripItogWeb({ trip, view, boughtSet, onOpenComposition }: TripItogWebProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const [tab, setTab] = useState<Tab>('summary');
  // k2932: тот же бегунок, что у этапов похода, — подменю «Итога» переключается плавно.
  const rtabsRef = useRef<HTMLDivElement>(null);
  useSegThumb(rtabsRef, tab);
  const people = Math.max(1, Math.round(view.realPeople));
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
  const totalCount = view.includedShoppingFinal.length;
  const days = trip.days?.length ?? 0;
  // k2936: производная «на человека в день» (в модели, не строкой в компоненте).
  const perDay = perPersonPerDay(fact, people, days);
  const pct = totalCount ? Math.round((bought / totalCount) * 100) : 0;
  /** деньги макета: «1 234 ₽» / «≈ 1 234 ₽» (trip-web.html:807). */
  const m = (v: number) => money(v, approx);
  const dayDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  return (
    <section className="stage-ready" data-testid="trip-itog" data-trip-itog="web" style={{ position: 'relative' }}>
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
          <SummaryTab fact={fact} approx={approx} people={people} perDay={perDay} bought={bought} totalCount={totalCount} pct={pct} totals={totals} />
        )}

        {tab === 'menu' && view.menuByDays.map((day, di) => {
          const tripDay = trip.days?.[di];
          const dayMeals = day.meals.length;
          return (
            <Fragment key={day.dayDate}>
              {/* trip-web.html:875 — как в основной вкладке «Меню»: заголовок дня снаружи панели */}
              <div className="section-label day-label">
                <span>День {di + 1} · {dayDate(day.dayDate)}</span>
                <span className="day-label-right">
                  {dayMeals} {pluralize(dayMeals, ['блюдо', 'блюда', 'блюд'])} · {Math.round(day.effectivePeople)} чел
                </span>
              </div>
              <div className="panel">
                {dayMeals === 0 && <div className="rowitem"><div className="panel-sub">Блюд нет</div></div>}
                {day.meals.map((meal, mi) => (
                  <button key={`${meal.recipeId}-${mi}`} type="button" className="rowitem rowitem--link"
                          onClick={() => { const tm = tripDay?.meals?.[mi]; if (tm) onOpenComposition(String(tripDay!.id), String(tm.id)); }}>
                    <div><b>{meal.recipeName}</b><div className="panel-sub">{mealTypeLabels[meal.mealType]}</div></div>
                    <span className="panel-sub">состав →</span>
                  </button>
                ))}
              </div>
            </Fragment>
          );
        })}

        {tab === 'shop' && (
          <>
            <div className="section-label">Закупка</div>
            <div className="panel">
              {/* trip-web.html:884 — сумма в шапке тоже с «≈», пока она примерная;
                  исключённые позиции не считаются (как `inShop()` макета) */}
              <div className="panel-head"><div className="panel-sub">{bought} из {totalCount} куплено · {fact ? m(fact) : 'суммы нет'}</div></div>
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
              {/* trip-web.html:894 — «поровну · примерно» */}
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
