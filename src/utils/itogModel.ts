/**
 * Модель денег похода — 1:1 logic of renderReady() в provisions/design-lab/trip2.html:700–742.
 *
 * k1644 (ревью 10.12.2026, блокер): файл переехал из `components/mobile/` в общий
 * слой `utils/` — им пользуются мобильный «Итог», веб-«Чеки»/«Итог», печать и
 * sticky-полоса сводки. Считать деньги здесь и только здесь: экраны рисуют то,
 * что посчитано одной функцией (п.1 задачи: «одна функция расчёта, не каждый экран»).
 */
import type { Trip } from '../types/tripDetail';

import type { TripView } from './tripDerived';
import { formatAmount } from './calculations';
import { enteredCheckTotal, roundMoney } from './checkInput';
import { formatRub } from './format';
import { checklistRowKey } from './checklist';

export type ItogTab = 'summary' | 'menu' | 'shop' | 'shares';

/** mock money(): «≈ 1 701 ₽» когда сумма примерная, иначе «1 701 ₽». */
export const money = (v: number, approx = false): string => (approx ? '≈ ' : '') + formatRub(v);

/**
 * Подпись-пояснение к приблизительной сумме — макет trip-web.html:773.
 * Одна строка текста, не модалка (решение владельца 07.12.2026, п.3 задачи).
 */
export const APPROX_HINT = 'Цены пока примерные — введите суммы чеков, и цифра станет точной.';

/** Короткая подпись мобильных чеков — макет trip2.html:682 (место в одну строку). */
export const APPROX_HINT_SHORT = 'Цены пока примерные — введите суммы чеков';

/** «1 мая, пт» — формат дат макета (DAYS[].date). */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  const weekday = d.toLocaleDateString('ru-RU', { weekday: 'short' });
  return `${day}, ${weekday}`;
}

export interface ItogModel {
  /** участники похода (реальные люди, целое) */
  people: number;
  days: number;
  meals: number;
  /** «1 мая, пт — 4 мая, пн» */
  dates: string;
  /** итог закупки (mock totalsNow(): факт по введённым чекам → иначе примерная оценка) */
  total: number;
  /** ни одного введённого чека → «Закупка (примерно)» и префикс «≈» */
  approx: boolean;
  /** позиции без введённого чека (mock unpriced) */
  unpriced: number;
  bought: number;
  totalCount: number;
  /** сумма на человека (округление как в макете: Math.round(total/people)) */
  perHead: number;
  /** сумма на человека в день; null — дней нет (делить не на что) */
  perDay: number | null;
}

/** Итоги закупки — ровно как `totalsNow()` макета (trip2.html:525–532). */
export interface ItogTotals {
  /** факт по введённым чекам, а если чеков нет — плановая оценка */
  total: number;
  /** true, когда ни одного введённого чека нет (сумма — план) */
  approx: boolean;
  /** сколько позиций с введённым чеком */
  priced: number;
  /** сколько позиций без чека */
  unpriced: number;
}

/** Минимум, который нужен расчёту суммы: строка чека (`CheckRow` подходит как есть). */
export interface MoneyRow {
  ingredientId: string | number;
  totalAmount: number;
  /** введённая в чеке цена за единицу; null — чека нет */
  enteredUnitPrice?: number | null;
  /** плановая стоимость позиции (оценка, когда чеков нет) */
  plannedCost?: number;
}

/** Форма позиции закупки из `deriveTripView` (visibleShopping/includedShoppingFinal). */
export interface MoneyItem {
  ingredientId: string | number;
  totalAmount: number;
  /** введённая в чеке цена за единицу; null/undefined — чека нет */
  actualUnitPrice?: number | null;
  /** плановая стоимость позиции (оценка, когда чеков нет) */
  estimatedCost?: number | null;
}

/**
 * ЕДИНСТВЕННОЕ место расчёта суммы закупки и признака «примерно» — п.1 задачи
 * (k1644): «источник правды — одна функция расчёта, не каждый экран».
 *
 * Семантика (макет `totals()`/`totalsNow()`):
 * - есть хотя бы один введённый чек → сумма = Σ введённых, `approx = false`;
 * - чеков нет → сумма = Σ плановых оценок, `approx = true` (UI рисует «≈»);
 * - `drafts` — живые значения полей до сохранения на сервере (экран «Чеки»),
 *   ключ — ingredientId, значение — сумма строки.
 *
 * Считается ТОЛЬКО по введённым чекам: `effectiveCost`/`shoppingTotalFinal`
 * фолбэчатся в план и выдать план за факт нельзя (ревью 10.12.2026: на
 * состоянии «1 чек из 7» «Итог» показывал 664 ₽ вместо 350 ₽).
 */
export function checkMoneyTotals(
  rows: readonly MoneyRow[],
  drafts?: Readonly<Record<string, number | null>>,
  grandTotal?: number | null,
): ItogTotals {
  // k1679: «общая сумма чека» ГЛАВНЕЕ построчных — если она задана, итог = она,
  // а чеки по позициям остаются детализацией (НЕ прибавляются к ней).
  if (grandTotal != null && Number.isFinite(grandTotal) && grandTotal > 0) {
    return { total: roundMoney(grandTotal) ?? grandTotal, approx: false, priced: rows.length, unpriced: 0 };
  }
  let entered = 0;
  let priced = 0;
  let plan = 0;
  for (const r of rows) {
    const draft = drafts?.[String(r.ingredientId)];
    const check = draft !== undefined ? draft : enteredCheckTotal(r.enteredUnitPrice ?? null, r.totalAmount);
    if (check != null && check > 0) {
      entered += check;
      priced += 1;
    }
    plan += r.plannedCost ?? 0;
  }
  if (priced > 0) {
    return { total: roundMoney(entered) ?? entered, approx: false, priced, unpriced: rows.length - priced };
  }
  return { total: roundMoney(plan) ?? plan, approx: true, priced: 0, unpriced: rows.length };
}

/**
 * Сумма по позициям общего view (`includedShoppingFinal`) — та же функция, что
 * `itogTotals`, но без зависимости от целой view-модели: её зовёт `deriveTripView`
 * и кладёт результат в `view.moneyTotals` для полосы сводки и печати.
 */
export function itogTotalsFromItems(items: readonly MoneyItem[], grandTotal?: number | null): ItogTotals {
  return checkMoneyTotals(items.map(i => ({
    ingredientId: i.ingredientId,
    totalAmount: i.totalAmount,
    enteredUnitPrice: i.actualUnitPrice ?? null,
    plannedCost: i.estimatedCost ?? 0,
  })), undefined, grandTotal);
}

/** Минимум от view, нужный сумме (структурно подходит `TripView`). */
export interface ItogTotalsSource {
  includedShoppingFinal: readonly MoneyItem[];
}

/**
 * Инвариант экрана «Итог» = «Чеки»: сумма считается по ВВЕДЁННЫМ чекам
 * (`enteredCheckTotal`), план выдаётся за факт только когда чеков нет вовсе
 * (тогда `approx = true`). Реализация — общая `checkMoneyTotals`.
 */
export function itogTotals(view: ItogTotalsSource, grandTotal?: number | null): ItogTotals {
  return itogTotalsFromItems(view.includedShoppingFinal, grandTotal);
}

/**
 * k2936: «на человека в день» для сводки «Итога» (макет trip-web.html:906:
 * `fact/people/DAYS.length`, округление до рубля). Это презентационная
 * производная от уже посчитанной суммы, а не новый расчёт денег: формула
 * `checkMoneyTotals` не трогается. `days = 0` → null (деление на ноль
 * запрещено, строка в UI не показывается); нулевая сумма → тоже null.
 */
export function perPersonPerDay(total: number, people: number, days: number): number | null {
  if (!Number.isFinite(total) || total <= 0 || days <= 0) return null;
  return Math.round(total / Math.max(1, people) / days);
}

/** Модель экрана: данные из общего view, подписи — из макета. */
export function buildItogModel(trip: Trip, view: TripView): ItogModel {
  const people = Math.max(1, Math.round(view.realPeople));
  const days = trip.days?.length ?? 0;
  const meals = view.menuByDays.reduce((a, d) => a + d.meals.length, 0);
  const totals = itogTotals(view, trip.checksGrandTotal ?? null);
  return {
    people,
    days,
    meals,
    dates: `${dayLabel(trip.startDate)} — ${dayLabel(trip.endDate)}`,
    total: totals.total,
    approx: totals.approx,
    unpriced: totals.unpriced,
    bought: view.boughtInList,
    totalCount: view.includedShoppingFinal.length,
    perHead: Math.round(totals.total / people),
    perDay: perPersonPerDay(totals.total, people, days),
  };
}

/** Строка вкладки «Закупка» (mock renderReady → shop). */
export interface ItogShopRow {
  id: string;
  name: string;
  /** «1,8 кг» — количество с единицей (formatAmount, не String(number)) */
  amount: string;
  /** введённый чек по позиции (0 — чека нет: в строке «куплено/не куплено», не план) */
  price: number;
  /** k1720: плановая (каталожная) стоимость позиции; null — цены нет вовсе */
  estimatedPrice: number | null;
  /** k1680: откуда расчётная цена — каталог или средняя продукта (null — введена вручную) */
  estimateSource?: 'catalog' | 'average' | null;
  /** отметка «куплено» из магазина — отдельно от цены (не выводится из неё) */
  bought: boolean;
}

/**
 * Строки «Закупки» из неисключённых позиций. Ключ отметки — общая утилита
 * `checklistRowKey`, иначе галочка «Магазина» не находится (грабли k1239).
 * Цена строки — ТОЛЬКО введённый чек (mock: `s.price > 0 ? money(s.price) : …`),
 * плановая стоимость не подставляется в `price`, а идёт отдельным полем
 * `estimatedPrice` (k1720: показывается с «≈», не выдаётся за введённую).
 */
export function itogShopRows(view: TripView, boughtSet: ReadonlySet<string>): ItogShopRow[] {
  return view.includedShoppingFinal.map(i => ({
    id: String(i.ingredientId),
    name: i.ingredientName,
    amount: formatAmount(i.totalAmount, i.unit),
    price: enteredCheckTotal(i.actualUnitPrice ?? null, i.totalAmount) ?? 0,
    estimatedPrice: i.estimatedCost != null && i.estimatedCost > 0 ? i.estimatedCost : null,
    estimateSource: i.estimateSource ?? null,
    bought: boughtSet.has(checklistRowKey({ ingredientId: i.ingredientId, needed: i.totalAmount })),
  }));
}

/** Что показать в строке «Закупки»: цена и (если нужен) статус отметки. */
export interface ItogShopRowView {
  /** Готовая подпись цены: «1 234 ₽», «≈ 1 234 ₽» или «—». */
  price: string;
  /** «куплено»/«не куплено»; undefined, когда показана введённая цена (как в макете). */
  status?: string;
  /** Цена расчётная (пользователь её не вводил) — для подсказки/title. */
  estimated: boolean;
  /** k1680: явная пометка источника, когда цена взята из средней по продукту. */
  estimateLabel?: string;
}

/**
 * k1720: ЕДИНСТВЕННОЕ правило подписи строки закупки для «Итога» (веб и мобайл).
 *
 * - введённый чек есть → только цена, без «≈» (паритет с макетом);
 * - чека нет, есть план → «≈ …» и статус отметки (план не выглядит введённым);
 * - цены нет вовсе → «—», статус отметки отдельно (куплено ≠ «нет цены»).
 */
export function itogShopRowView(
  row: Pick<ItogShopRow, 'price' | 'estimatedPrice' | 'bought' | 'estimateSource'>,
): ItogShopRowView {
  if (row.price > 0) return { price: formatRub(row.price), estimated: false };
  const status = row.bought ? 'куплено' : 'не куплено';
  if (row.estimatedPrice != null) {
    const price = money(row.estimatedPrice, true);
    return row.estimateSource === 'average'
      ? { price, status, estimated: true, estimateLabel: 'средняя' }
      : { price, status, estimated: true };
  }
  return { price: '—', status, estimated: false };
}
