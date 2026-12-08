import type {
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

export type { ResolutionItem, ResolutionReport, ResolutionStatus, ResolutionSummary };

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
 * Отложить название: скрыть из рабочего списка до ручного возврата.
 *
 * Персистентности не требует: отложенные живут в localStorage устройства (решение
 * «минимальный бэкенд» — новая таблица ради пары пометок не нужна). Поэтому
 * функции живут рядом с API, а не в отдельном репозитории.
 */
const DEFERRED_KEY = 'provision.resolution.deferred';

/** Ключи отложенных названий (nameNorm). Битые данные не ломают экран. */
export function readDeferred(): Set<string> {
  try {
    const raw = localStorage.getItem(DEFERRED_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0));
  } catch {
    return new Set();
  }
}

/** Сохранить набор отложенных; пустой набор удаляет ключ, а не пишет «[]». */
export function writeDeferred(keys: Set<string>): void {
  try {
    if (keys.size === 0) localStorage.removeItem(DEFERRED_KEY);
    else localStorage.setItem(DEFERRED_KEY, JSON.stringify([...keys]));
  } catch {
    // приватный режим/квота: отложенные переживут только эту сессию — так и говорим тостом
  }
}
