/**
 * Общие типы ответов API продуктов.
 *
 * Задача «убрать any» (решение владельца 04.12.2026). Эти формы использовались
 * в трёх местах через `api.get<any>`/`api.post<any>` — и опечатка в имени поля
 * (`existingID` вместо `existingId`) не ловилась ничем: обе проверки молча
 * давали false, и вместо «выбрать существующий» создавался дубль-близнец.
 */

/** Ответ `GET /admin/products/check-name`. */
export interface ProductNameCheck {
  duplicate?: boolean;
  /** true — дубль в той же единице (жёсткий), false — в другой (мягкий) */
  sameUnit?: boolean;
  existingId?: string | number | null;
  existingName?: string | null;
}

/** Минимальная форма созданного продукта — нам нужен только id. */
export interface CreatedProduct {
  id?: string | number;
  name?: string;
}

/** Категория продукта в ответе `/product-categories`. */
export interface ProductCategoryRow {
  id: string | number;
  name?: string | null;
}

/** Бэкенд отдаёт Spring Page, mock — массив. */
export type PageLike<T> = T[] | { content?: T[] };

/** Достать список из обеих форм ответа. */
export function listOf<T>(data: PageLike<T> | null | undefined): T[] {
  if (!data) return [];
  return Array.isArray(data) ? data : (data.content ?? []);
}
