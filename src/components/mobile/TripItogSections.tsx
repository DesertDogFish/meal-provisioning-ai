/**
 * Секции мобильного «Итога» — разметка 1:1 renderReady() из
 * provisions/design-lab/trip2.html:700–742: .ready-block → .ready-h/.ready-kv/.ready-row,
 * под сводкой .tools с кнопками макета («Поделиться итогом», «PDF»).
 *
 * Только презентация: ничего не считает, данные — из itogModel / deriveTripView.
 */
import { Fragment } from 'react';

import type { TripView } from '../../utils/tripDerived';
import { pluralize } from '../../utils/pluralize';
import { mealTypeLabels } from '../../utils/text';
import { dayLabel, money, itogShopRowView, type ItogModel, type ItogShopRow } from '../../utils/itogModel';

export interface ItogSummaryProps {
  model: ItogModel;
  onShare: () => void | Promise<void>;
  onPrint: () => void;
}

/** Вкладка «Итог»: 6–7 строк сводки + кнопки отчёта (mock summary + actions). */
export function ItogSummary({ model, onShare, onPrint }: ItogSummaryProps) {
  const { total, approx, people, days, meals, dates, bought, totalCount, unpriced, perHead } = model;
  return (
    <>
      <div className="ready-block">
        <div className="ready-kv" style={{ borderTop: 0 }}><span>Даты</span><b>{dates}</b></div>
        <div className="ready-kv"><span>Участники</span><b>{people} чел</b></div>
        <div className="ready-kv"><span>Дней · блюд</span><b>{days} · {meals}</b></div>
        <div className="ready-kv">
          <span>{approx ? 'Закупка (примерно)' : 'Закупка (факт)'}</span>
          <b>{total > 0 ? money(total, approx) : 'нет данных'}</b>
        </div>
        <div className="ready-kv"><span>На человека</span><b>{total > 0 ? money(perHead, approx) : '—'}</b></div>
        <div className="ready-kv"><span>Куплено позиций</span><b>{bought} из {totalCount}</b></div>
        {/* k1644 (ревью, п.5): «Без цены» — только когда сумма уже точная, как на
            веб-«Итоге» (trip-web.html:812). Пока «≈», без цены ВСЕ позиции — цифра шумит. */}
        {!approx && unpriced > 0 && <div className="ready-kv"><span>Без цены</span><b>{unpriced}</b></div>}
      </div>
      <div className="tools">
        <button type="button" className="btn btn-primary btn-sm" id="btn-share" onClick={() => void onShare()}>
          Поделиться итогом
        </button>
        <button type="button" className="btn btn-ghost btn-sm" id="btn-print" onClick={onPrint}>PDF</button>
      </div>
    </>
  );
}

/** Вкладка «Меню»: дни и приёмы пищи (mock menu). */
export function ItogMenu({ view }: { view: TripView }) {
  const meals = view.menuByDays.reduce((a, d) => a + d.meals.length, 0);
  return (
    <div className="ready-block">
      <div className="ready-h">
        <span>Меню по дням</span>
        {/* mock: meals+" блюд"; слово — по правилам проекта (9 блюд / 1 блюдо) */}
        <span className="ready-sub">{meals} {pluralize(meals, ['блюдо', 'блюда', 'блюд'])}</span>
      </div>
      {view.menuByDays.map((day, di) => (
        /* Fragment, не <div>: в макете строки дней — плоский список внутри
           .ready-block, лишняя обёртка ломала бы :first-of-type и отступы */
        <Fragment key={day.dayDate}>
          <div className="ready-row" style={{ background: 'var(--bg-2)', fontWeight: 600 }}>
            <span>День {di + 1}</span>
            <span className="ready-sub">{dayLabel(day.dayDate)} · {Math.round(day.effectivePeople)} чел</span>
          </div>
          {day.meals.length === 0 && (
            <div className="ready-row"><span className="ready-sub">Блюд нет</span></div>
          )}
          {day.meals.map((m, mi) => (
            <div className="ready-row" key={`${m.recipeId ?? m.recipeName}-${mi}`}>
              <span className="ready-sub">{mealTypeLabels[m.mealType]}</span>
              <span>{m.recipeName}</span>
            </div>
          ))}
        </Fragment>
      ))}
    </div>
  );
}

/** Вкладка «Закупка»: позиции, количество, цена или отметка «куплено» (mock shop). */
export function ItogShop({ model, rows }: { model: ItogModel; rows: ItogShopRow[] }) {
  const { total, approx, bought, totalCount } = model;
  return (
    <div className="ready-block">
      <div className="ready-h">
        <span>Закупка</span>
        <span className="ready-sub">
          {/* k1644 (ревью, п.5): «≈» в шапке вкладки — та же сумма и тот же признак,
              что в сводке (`money(total, approx)`, раньше — без «≈»). */}
          {bought} из {totalCount} куплено · {total > 0 ? money(total, approx) : 'суммы нет'}
        </span>
      </div>
      {rows.map(r => {
        // k1720: подпись строки решает itogModel (то же правило на веб-«Итоге»).
        const row = itogShopRowView(r);
        return (
          <div className="ready-row" key={r.id}>
            <span>{r.name}<br /><span className="ready-sub">{r.amount}</span></span>
            <span className="ready-sub" title={row.estimateLabel ? 'Средняя цена продукта' : row.estimated ? 'Расчётная цена' : undefined}>
              {row.status ? `${row.status} · ` : ''}{row.price}{row.estimateLabel ? ` · ${row.estimateLabel}` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Вкладка «Кто сколько»: поровну между участниками (mock shares).
 * Имён участников в API похода нет — первая строка «Вы», остальные «Участник N»
 * (та же подстановка, что на веб-«Итоге»); в макете имена демонстрационные.
 */
export function ItogShares({ model }: { model: ItogModel }) {
  const { total, approx, people, perHead } = model;
  const share = total > 0 ? perHead : 0;
  return (
    <div className="ready-block">
      <div className="ready-h">
        <span>Кто сколько должен</span>
        <span className="ready-sub">поровну{approx ? ' · примерно' : ''}</span>
      </div>
      <div className="ready-kv" style={{ borderTop: 0 }}>
        <span>Итого на всех</span>
        <b>{total > 0 ? money(total, approx) : 'нет данных'}</b>
      </div>
      <div className="ready-kv"><span>С каждого</span><b>{share > 0 ? money(share, approx) : '—'}</b></div>
      {Array.from({ length: people }, (_, i) => (
        <div className="ready-row" key={i}>
          <span>{i === 0 ? 'Вы' : `Участник ${i + 1}`}</span>
          <span className="ready-sub">{share > 0 ? money(share, approx) : '—'}</span>
        </div>
      ))}
    </div>
  );
}
