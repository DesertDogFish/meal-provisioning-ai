import { useState } from 'react';
import { ChevronLeft, MoreVertical } from 'lucide-react';

import type { Trip } from '../../types/tripDetail';
import type { TripView } from '../../utils/tripDerived';
import { formatRub } from '../../utils/format';
import { pluralize } from '../../utils/pluralize';
import '../../styles/m-itog.css';

const STAGES = [['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const;
type Sub = 'summary' | 'menu' | 'shop' | 'shares';

export interface TripItogMobileProps {
  trip: Trip;
  view: TripView;
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
}

/** k1231: мобильный «Итог» похода по trip2.html. */
export default function TripItogMobile({ trip, view, stage, onStage, onBack }: TripItogMobileProps) {
  const [sub, setSub] = useState<Sub>('summary');
  const people = Math.max(1, Math.round(view.realPeople));
  const peopleWord = pluralize(people, ['человек', 'человека', 'человек']);
  const facts = view.shoppingTotalFinal;
  const days = trip.days?.length ?? 0;
  const meals = view.menuByDays.reduce((a, d) => a + d.meals.length, 0);
  const shortDate = (v: string) => new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const money = (v: number) => formatRub(v);
  const rows = [
    ['Участники', `${people} ${peopleWord}`],
    ['Дней · блюд', `${days} · ${meals} ${pluralize(meals, ['блюдо', 'блюда', 'блюд'])}`],
    ['Закупка (факт)', facts ? money(facts) : 'нет данных'],
    ['На человека', facts ? money(Math.round(facts / people)) : '—'],
    // trip2.html: bought = inShop.filter(s => s.bought).length; inShop = SHOP.filter(s => !s.off)
    ['Куплено позиций', `${view.boughtInList} из ${view.includedShoppingFinal.length}`],
  ];

  return (
    <div className="m-trip m-itog" data-testid="m-trip-itog">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>{trip.name}</h1>
        <button type="button" className="ico" aria-label="Ещё"><MoreVertical size={18} /></button>
      </div>

      <div className="seg m-stages" role="tablist" aria-label="Этапы похода">
        {STAGES.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={stage === id} onClick={() => onStage(id)}>{label}</button>
        ))}
      </div>

      <div className="subtabs" role="tablist" aria-label="Разделы итога">
        {([['summary', 'Итог похода'], ['menu', 'Меню по дням'], ['shop', 'Закупка'], ['shares', 'Кто сколько']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={sub === id} onClick={() => setSub(id)}>{label}</button>
        ))}
      </div>

      {sub === 'summary' && (
        <>
          <div className="card-label">Итог похода</div>
          <div className="m-card">
            <div className="m-card-sub">{shortDate(trip.startDate)} — {shortDate(trip.endDate)} · {people} {peopleWord}</div>
            {rows.map(([k, v]) => (
              <div className="ready-kv" key={k}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
          <div className="m-hint">Поход готов: отчёт, делёж и печать — на этом экране.</div>
        </>
      )}

      {sub === 'menu' && (
        <>
          <div className="card-label">Меню по дням</div>
          {view.menuByDays.length === 0 && <div className="empty" style={{ padding: 18 }}>Меню пусто</div>}
          {view.menuByDays.map((day, di) => (
            <div className="m-card" key={day.dayDate}>
              <div className="m-card-sub">День {di + 1} · {new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</div>
              {day.meals.length === 0 && <div className="m-hint">Блюд нет</div>}
              {day.meals.map((m, mi) => (
                <div className="ready-kv" key={`${m.recipeId}-${mi}`}><span>{m.recipeName}</span><b>{m.mealType}</b></div>
              ))}
            </div>
          ))}
        </>
      )}

      {sub === 'shop' && (
        <>
          <div className="card-label">Закупка</div>
          <div className="m-card">
            <div className="m-card-sub">{facts ? money(facts) : 'суммы нет'}</div>
            {view.visibleShopping.map((i) => (
              <div className="ready-kv" key={String(i.ingredientId)}><span>{i.ingredientName}</span><b>{i.totalAmount} {i.unit}</b></div>
            ))}
            {view.visibleShopping.length === 0 && <div className="m-hint">Закупка пуста</div>}
          </div>
        </>
      )}

      {sub === 'shares' && (
        <>
          <div className="card-label">Кто сколько должен</div>
          <div className="m-card">
            <div className="ready-kv"><span>Итого на всех</span><b>{facts ? money(facts) : 'нет данных'}</b></div>
            <div className="ready-kv"><span>С каждого</span><b>{facts ? money(Math.round(facts / people)) : '—'}</b></div>
          </div>
        </>
      )}
    </div>
  );
}
