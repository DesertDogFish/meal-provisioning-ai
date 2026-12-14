/**
 * Секции мобильного «Итога» — разметка по renderReady() из
 * provisions/design-lab/trip2.html:896–951 (k2533/k2936): сводка .sum-hero,
 * «Коротко» с тремя метриками, строка действий .sum-acts; у подвкладок
 * заголовок снаружи карточки (.card-label.day-label), данные внутри .ready-block.
 *
 * Только презентация: ничего не считает, данные — из itogModel / deriveTripView.
 */
import { Fragment } from 'react';

import type { TripView } from '../../utils/tripDerived';
import { formatRub } from '../../utils/format';
import { pluralize } from '../../utils/pluralize';
import { mealTypeLabels } from '../../utils/text';
import { dayLabel, money, itogShopRowView, type ItogModel, type ItogShopRow } from '../../utils/itogModel';

export interface ItogSummaryProps {
  model: ItogModel;
  onShare: () => void | Promise<void>;
  onPrint: () => void;
}

/**
 * Вкладка «Итог»: главная цифра, цена на человека и в день, полоса «куплено»,
 * «Коротко» и кнопки отчёта (mock summary + actions, trip2.html:910–926).
 */
export function ItogSummary({ model, onShare, onPrint }: ItogSummaryProps) {
  const { total, approx, people, days, meals, dates, bought, totalCount, unpriced, perHead, perDay } = model;
  const pct = totalCount ? Math.round((bought / totalCount) * 100) : 0;
  const hasTotal = total > 0;
  return (
    <>
      <div className="card-label day-label">
        <span>Итог похода</span>
        <span className="day-label-cnt">{dates}</span>
      </div>
      <div className="ready-block">
        <div className="ready-h">
          <span>{approx ? 'Закупка · примерно' : 'Закупка · факт'}</span>
        </div>
        <div className="tim-sum-hero">
          {/* «≈» отдельным span .52em: цифра остаётся главной */}
          <div className="tim-sum-total">
            {hasTotal && approx && <span className="tim-sum-approx">≈</span>}
            {hasTotal ? formatRub(total) : 'нет данных'}
          </div>
          <div className="tim-sum-note">
            {hasTotal ? money(perHead, approx) : '—'} на человека
            {perDay != null && perDay > 0 ? ` · ≈ ${formatRub(perDay)} в день` : ''}
          </div>
          {/* полоса скрыта, когда суммы нет (пустой поход) */}
          {hasTotal && (
            <div className="tim-sum-bar-wrap">
              <div className="tim-sum-bar-head"><span>Куплено</span><b>{bought} из {totalCount}</b></div>
              <div className="tim-sum-bar"><span style={{ width: `${pct}%` }} /></div>
              {/* «Без цены» только когда сумма уже точная (как на веб-«Итоге») */}
              {!approx && unpriced > 0 && (
                <div className="tim-sum-hint">{unpriced} без цены — сумма по ним не учтена</div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="card-label">Коротко</div>
      <div className="tim-sum-metrics">
        <div className="tim-sum-metric"><span>Участники</span><b>{people}</b></div>
        <div className="tim-sum-metric"><span>Дней</span><b>{days}</b></div>
        <div className="tim-sum-metric"><span>Блюд</span><b>{meals}</b></div>
      </div>
      <div className="tim-sum-acts">
        <button type="button" className="btn btn-primary btn-sm" id="btn-share" onClick={() => void onShare()}>
          Поделиться итогом
        </button>
        <button type="button" className="btn btn-ghost btn-sm" id="btn-print" onClick={onPrint}>PDF</button>
      </div>
    </>
  );
}

/** Вкладка «Меню»: по дню заголовок снаружи и блюда внутри (mock menu, trip2.html:927–933). */
export function ItogMenu({ view }: { view: TripView }) {
  return (
    <>
      {view.menuByDays.map((day, di) => {
        const count = day.meals.length;
        return (
          <Fragment key={day.dayDate}>
            <div className="card-label day-label">
              <span>День {di + 1} · {dayLabel(day.dayDate)}</span>
              <span className="day-label-cnt">
                {count} {pluralize(count, ['блюдо', 'блюда', 'блюд'])} · {Math.round(day.effectivePeople)} чел
              </span>
            </div>
            <div className="ready-block">
              {count === 0 && <div className="ready-row"><span className="ready-sub">Блюд нет</span></div>}
              {day.meals.map((m, mi) => (
                <div className="ready-row" key={`${m.recipeId ?? m.recipeName}-${mi}`}>
                  <span className="ready-sub">{mealTypeLabels[m.mealType]}</span>
                  <span>{m.recipeName}</span>
                </div>
              ))}
            </div>
          </Fragment>
        );
      })}
    </>
  );
}

/** Вкладка «Закупка»: заголовок со сводкой снаружи, позиции внутри (mock shop, trip2.html:934–941). */
export function ItogShop({ model, rows }: { model: ItogModel; rows: ItogShopRow[] }) {
  const { total, approx, bought, totalCount } = model;
  return (
    <>
      <div className="card-label day-label">
        <span>Закупка</span>
        <span className="day-label-cnt">
          {/* k1644: «≈» в шапке — та же сумма и тот же признак, что в сводке */}
          {bought} из {totalCount} · {total > 0 ? money(total, approx) : 'суммы нет'}
        </span>
      </div>
      <div className="ready-block">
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
    </>
  );
}

/**
 * Вкладка «Кто сколько»: поровну между участниками (mock shares, trip2.html:942–947).
 * Имён участников в API похода нет — первая строка «Вы», остальные «Участник N»
 * (та же подстановка, что на веб-«Итоге»); в макете имена демонстрационные.
 */
export function ItogShares({ model }: { model: ItogModel }) {
  const { total, approx, people, perHead } = model;
  const share = total > 0 ? perHead : 0;
  return (
    <>
      <div className="card-label day-label">
        <span>Доли</span>
        <span className="day-label-cnt">поровну{approx ? ' · примерно' : ''}</span>
      </div>
      <div className="ready-block">
        <div className="ready-kv" style={{ borderTop: 0 }}>
          <span>С каждого</span>
          <b>{share > 0 ? money(share, approx) : '—'}</b>
        </div>
        {Array.from({ length: people }, (_, i) => (
          <div className="ready-row" key={i}>
            <span>{i === 0 ? 'Вы' : `Участник ${i + 1}`}</span>
            <span className="ready-sub">{share > 0 ? money(share, approx) : '—'}</span>
          </div>
        ))}
      </div>
    </>
  );
}
