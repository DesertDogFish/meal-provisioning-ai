import { api } from './client';

/**
 * Задача recipe-ingredient-resolution, подзадачи 5, 8.
 *
 * Клиент экрана «Разобрать». Типы повторяют серверные DTO
 * (`RecipeResolutionService.ResolutionItem/ResolutionReport`), чтобы расхождение
 * контракта ловилось компилятором, а не на проде.
 */

export type ResolutionStatus = 'RESOLVED' | 'SUGGESTED' | 'UNRESOLVED';

export interface ResolutionOccurrence {
  recipeId: string | number;
  recipeName: string;
  raw: string;
  amount: number;
}

export interface ResolutionItem {
  nameNorm: string;
  displayName: string;
  occurrences: ResolutionOccurrence[];
  usageCount: number;
  status: ResolutionStatus;
  suggestedIngredientId: string | number | null;
  suggestedIngredientName: string | null;
  suggestedUnit: string | null;
  suggestedAmount: number | null;
  confidence: number;
  vagueness: string;
}

export interface ResolutionSummary {
  total: number;
  resolved: number;
  suggested: number;
  unresolved: number;
  percentResolved: number;
}

export interface ResolutionReport {
  summary: ResolutionSummary;
  items: ResolutionItem[];
}

/** Запустить разбор. `writeCache` — писать ли точные совпадения в кэш. */
export async function runResolution(writeCache = true): Promise<ResolutionReport> {
  return api.post<ResolutionReport>(
    `/admin/resolution/run?writeCache=${writeCache ? 'true' : 'false'}`,
    {},
  );
}

/** Прочитать отчёт без записи в кэш. */
export async function getResolutionReport(): Promise<ResolutionReport> {
  return api.get<ResolutionReport>('/admin/resolution');
}

/** Только цифры «решено N из M». */
export async function getResolutionSummary(): Promise<ResolutionSummary> {
  return api.get<ResolutionSummary>('/admin/resolution/summary');
}

/**
 * Применить решение: связать внешнее имя с продуктом.
 * Действие «выбрать продукт» из карточки.
 */
export async function applyResolution(
  externalName: string,
  nameNorm: string,
  ingredientId: string | number,
): Promise<void> {
  await api.post('/admin/resolution/apply', { externalName, nameNorm, ingredientId });
}
