/**
 * k1687 (R8): отображение цен продукта - вынесено из ProductFormModal.tsx.
 *
 * Чистые форматтеры (цена, период, подпись пустого графика) без React-состояния.
 */
import type { UnitOfMeasure } from '../types';

import type { ProductFormModalProduct } from './ProductFormModal';

export const normalizeProduct = (p?: ProductFormModalProduct | null) => p ?? null;

/** Короткие месяцы для подписей под барами (без date-fns — ряд бывает и вне русской локали). */
export const SHORT_MONTHS = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'];

export interface PricePoint {
  /** Год и месяц периода ЕМИСС (1–12) */
  year: number;
  month: number;
  /** Цена, ₽ (нормализованное число) */
  price: number;
}

/**
 * k286: ряд цен ЕМИСС из GET /admin/emis/products/{code}/prices → точки с валидным
 * периодом и ценой, по возрастанию периода. Строки без периода или без цены
 * отбрасываем: бар без координат на графике всё равно ничего не говорит.
 * Поля терпимы к формату бэкенда: periodYear/periodMonth есть, дата может
 * прийти в effectiveFrom — тогда берём её год и месяц.
 */
export function toPricePoints(series: unknown[]): PricePoint[] {
  const points: PricePoint[] = series.reduce<PricePoint[]>((acc, raw) => {
    const item = (raw ?? {}) as Record<string, unknown>;
    const price = Number(item.price);
    if (!Number.isFinite(price) || price <= 0) return acc;
    const from = typeof item.effectiveFrom === 'string' ? item.effectiveFrom.slice(0, 10) : '';
    const year = Number(item.periodYear ?? from.slice(0, 4));
    const month = Number(item.periodMonth ?? from.slice(5, 7));
    if (!Number.isInteger(year) || year < 1900 || !Number.isInteger(month) || month < 1 || month > 12) return acc;
    acc.push({ year, month, price });
    return acc;
  }, []);
  return points.sort((a, b) => (a.year - b.year) || (a.month - b.month));
}

/** «за кг/л/шт/уп» — единица формы словами (то же склонение, что в подписи поля цены). */
export const unitWord = (unit: UnitOfMeasure): string =>
  unit === 'KG' ? 'за кг' : unit === 'L' ? 'за л' : unit === 'PCS' ? 'за шт' : 'за уп';

/** «100,00 ₽» — деньги показываем так же, как в EmisLinkPicker. */
export const formatPrice = (v: number): string => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «янв. 2026 — мар. 2026»; если всё в одном месяце — только он. */
export function describePricePeriod(points: PricePoint[]): string {
  if (points.length === 0) return '';
  const label = (p: PricePoint) => `${SHORT_MONTHS[p.month - 1]} ${p.year}`;
  const first = label(points[0]);
  const last = label(points[points.length - 1]);
  return first === last ? first : `${first} — ${last}`;
}

/** Текст для пустого графика: сколько есть и какая цена. */
export function describePricePoints(points: PricePoint[]): string {
  if (points.length === 0) return 'цен в копии пока нет';
  return `${describePricePeriod(points)}, ${formatPrice(points[points.length - 1].price)} ₽`;
}
