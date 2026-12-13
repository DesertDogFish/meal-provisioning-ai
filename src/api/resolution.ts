import type {
  ResolutionDecisionDto,
  ResolutionDecisionKind,
  ResolutionItem,
  ResolutionReport,
  ResolutionStatus,
  ResolutionSummary,
} from '../types/resolution';

import { api } from './client';


/**
 * Клиент экрана «Разобрать» (/resolution).
 *
 * Смысл экрана: рецепты пришли с названиями ингредиентов, которых нет в
 * справочнике; человек сводит их к продуктам. Сервер группирует строки состава
 * по нормализованному названию — одна карточка = одно название = одно решение.
 *
 * Форма ответа повторяет серверные DTO (`RecipeResolutionService.ResolutionReport`);
 * типы вынесены в types/resolution.ts — единственный источник формы для сети и мока.
 */

export type {
  ResolutionDecisionDto,
  ResolutionDecisionKind,
  ResolutionItem,
  ResolutionReport,
  ResolutionStatus,
  ResolutionSummary,
};

/**
 * Запустить разбор. `writeCache` — писать ли точные совпадения в кэш.
 *
 * POST, а не GET: прогон пишет точные совпадения в кэш ingredient_mapping
 * (GET с побочными эффектами ломает кэширование).
 */
export async function runResolution(writeCache = true): Promise<ResolutionReport> {
  return api.post<ResolutionReport>(
    `/admin/resolution/run?writeCache=${writeCache ? 'true' : 'false'}`,
    {},
  );
}

/** Прочитать отчёт (без записи в кэш — сервер трактует GET как «только посмотреть»). */
export async function getResolutionReport(): Promise<ResolutionReport> {
  return api.get<ResolutionReport>('/admin/resolution');
}

/** Только цифры «решено N из M» — для бейджа. */
export async function getResolutionSummary(): Promise<ResolutionSummary> {
  return api.get<ResolutionSummary>('/admin/resolution/summary');
}

/**
 * Применить решение: связать внешнее имя с продуктом.
 * Действие «выбрать продукт» / «связать с похожим» — только по нажатию человека.
 */
export async function applyResolution(
  externalName: string,
  nameNorm: string,
  ingredientId: string | number,
): Promise<void> {
  await api.post('/admin/resolution/apply', { externalName, nameNorm, ingredientId });
}

/**
 * Все решения админа с сервера. Клиент сливает их с локальной БД (IndexedDB) по
 * паре nameNorm+decision: решение живёт дольше прогона и переезжает между устройствами.
 */
export async function getResolutionDecisions(): Promise<ResolutionDecisionDto[]> {
  const res = await api.get<
    ResolutionDecisionDto[] | { content?: ResolutionDecisionDto[] }
  >('/admin/resolution/decisions');
  return Array.isArray(res) ? res : (res?.content ?? []);
}

/** Сохранить решение на сервере (идемпотентный upsert). */
export async function putResolutionDecision(
  nameNorm: string,
  externalName: string,
  decision: ResolutionDecisionKind,
): Promise<void> {
  await api.put('/admin/resolution/decisions', { nameNorm, externalName, decision });
}

/** Снять решение на сервере («вернуть в работу»). */
export async function deleteResolutionDecision(
  nameNorm: string,
  decision: ResolutionDecisionKind,
): Promise<void> {
  await api.delete('/admin/resolution/decisions', { params: { nameNorm, decision } });
}

/** Строка справочника для листа «Связать» — только то, что лист показывает. */
export interface ResolutionProduct {
  id: string | number;
  name: string;
  unit: string;
  /** Категория продукта — по ней добираются «похожие» кандидаты (молочные к молочным). */
  categoryId?: string | null;
}

/** Бэкенд режет `size` до 200 (`ProductService.getProducts`: min(size, 200)). */
const PRODUCT_PAGE_SIZE = 200;
/** Предохранитель: 25 страниц × 200 = 5000 позиций, дальше справочник не растёт. */
const PRODUCT_MAX_PAGES = 25;

/**
 * P0 (k1614): ПОЛНЫЙ справочник продуктов для листа «Связать».
 *
 * Почему не `?size=1000`: сервер молча отдаёт первые 200 при `totalElements 443`,
 * и ~55 % каталога нельзя было связать («тушенка» не находилась). Поэтому
 * постранично, пока не заберём всё:
 *   • стоп по `content.length < size` и по `totalElements` (Spring Page);
 *   • стоп, если страница не добавила ни одного нового id (мок/сервер без
 *     пагинации не должны крутить бесконечный цикл);
 *   • дубли по id отбрасываются.
 */
type ProductWithCategory = ResolutionProduct & { category?: { id?: string | number } | null };

/** Слить страницу в карту по id; вернуть прирост. */
function mergeProducts(byId: Map<string, ResolutionProduct>, list: ProductWithCategory[]): number {
  const before = byId.size;
  for (const p of list) {
    const id = String(p.id);
    if (byId.has(id)) continue;
    byId.set(id, {
      id: p.id,
      name: p.name ?? '',
      unit: p.unit ?? '',
      categoryId: p.category?.id != null ? String(p.category.id) : null,
    });
  }
  return byId.size - before;
}

/** Пора заканчивать пагинацию: пусто, без прироста, неполная страница или достигнут totalElements. */
function pagingDone(res: { totalElements?: number } | unknown[], list: unknown[], added: number, total: number): boolean {
  if (!list.length || added === 0) return true;
  if (list.length < PRODUCT_PAGE_SIZE) return true;
  return !Array.isArray(res) && res.totalElements != null && total >= res.totalElements;
}

export async function getAllProducts(): Promise<ResolutionProduct[]> {
  const byId = new Map<string, ResolutionProduct>();
  for (let page = 0; page < PRODUCT_MAX_PAGES; page += 1) {
    const res = await api.get<
      { content?: ProductWithCategory[]; totalElements?: number } | ProductWithCategory[]
    >('/admin/products', { params: { size: String(PRODUCT_PAGE_SIZE), page: String(page) } });
    const list = Array.isArray(res) ? res : (res.content ?? []);
    const added = mergeProducts(byId, list);
    if (pagingDone(res, list, added, byId.size)) break;
  }
  return [...byId.values()];
}

/** Справочник категорий продукта — для формы «Создать продукт» из листа. */
export async function getProductCategories(): Promise<Array<{ id: string; name: string }>> {
  const res = await api.get<Array<{ id: string | number; name: string }> | { content?: Array<{ id: string | number; name: string }> }>(
    '/product-categories',
  );
  const list = Array.isArray(res) ? res : (res?.content ?? []);
  return list.map((c) => ({ id: String(c.id), name: String(c.name ?? '') }));
}

