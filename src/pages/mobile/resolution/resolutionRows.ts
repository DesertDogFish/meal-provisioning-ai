import { normalizeProductName } from '../../../components/FreeProductCreate';
import type { ResolutionCounts, ResolutionItem } from '../../../types/resolution';
import { isActionable, similarCandidates } from '../../../utils/resolutionView';

/**
 * k1614: строки мобильного «Разбора» — чистые функции (тестируются без DOM).
 *
 * Формат подписей взят дословно из `provisions/design-lab/m-resolution.html`
 * (`render()` + `DATA`): подсказка строки — `row-meta`, итог решённой — `res-result`.
 */

/** Табы мобильного макета: только «ждут» и «решённые» (в вебе их четыре). */
export type ResTab = 'wait' | 'done';

/**
 * Подсказка под названием в строке «ждут» (макет, `DATA.wait[].hint`):
 *   • есть похожий продукт → «похоже на «X»»;
 *   • «по вкусу» → «без количества — можно создать как 0»;
 *   • иначе → «нет однозначного совпадения».
 */
export function rowHint(item: ResolutionItem): string {
  if (item.vagueness === 'TO_TASTE') return 'без количества — можно создать как 0';
  const candidate = similarCandidates(item)[0];
  if (candidate) return `похоже на «${candidate.name}»`;
  return 'нет однозначного совпадения';
}

/** Итог решённой строки (`DATA.done[].hint`): «связано с «X»»; имени нет — «связано». */
export function rowResult(item: ResolutionItem): string {
  return item.suggestedIngredientName
    ? `связано с «${item.suggestedIngredientName}»`
    : 'связано';
}

/**
 * Порядок строк: сначала названия, от которых зависит больше блюд.
 *
 * В макете порядок — демо-набор; в проде 259 строк, и список вперемешку делал
 * бы первую экранную строку случайной (в т.ч. «Связать» недоступной). Сортировка
 * только по `usageCount` (поле контракта), без выдуманных данных.
 */
const byImpact = (a: ResolutionItem, b: ResolutionItem): number =>
  b.usageCount - a.usageCount || a.displayName.localeCompare(b.displayName, 'ru');

/** Строки таба «Требуют решения» — то же правило, что `itemsForTab(view, 'active')`. */
export function waitItems(items: ResolutionItem[]): ResolutionItem[] {
  return items.filter(isActionable).sort(byImpact);
}

/** Строки таба «Решённые» — автоматически и вручную связанные (статус RESOLVED). */
export function doneItems(items: ResolutionItem[]): ResolutionItem[] {
  return items.filter((i) => i.status === 'RESOLVED').sort(byImpact);
}

/** Подписи табов с счётчиками — макет пишет число прямо в текст кнопки. */
export function tabLabels(counts: ResolutionCounts): { wait: string; done: string } {
  return {
    wait: `Требуют решения · ${counts.active}`,
    done: `Решённые · ${counts.resolved}`,
  };
}

/** Тексты пустых состояний — дословно из макета. */
export const EMPTY_TEXT: Record<ResTab, string> = {
  wait: 'Новых названий нет — всё разобрано.',
  done: 'Пока ничего не разобрано.',
};

/** Сколько кандидатов показывать в листе «Связать» без запроса (в макете `PRODS.slice(0,4)`). */
export const MAX_LINK_OPTIONS = 4;
/**
 * Сколько показывать при явном поиске. Макетные 4 — это демо-список из 7 продуктов;
 * в реальном справочнике 443, и обрезка до 4 прятала найденное («тушенка» — 5 штук).
 * Лист скроллится (`.sheet-b{overflow:auto}`), поэтому показываем совпадения.
 */
export const MAX_SEARCH_OPTIONS = 20;

/** Токены названия: по ним считается похожесть (пунктуация и проценты — не слова). */
const tokensOf = (normalized: string): string[] =>
  normalized.split(/[^a-zа-я0-9]+/i).filter((t) => t.length > 1);

/**
 * Кандидаты листа «Связать название» — подбор как в макете (`openLink` показывает
 * продукты, похожие на строку), но с работающим поиском.
 *
 * • есть запрос — подстрока по нормализованному названию (ё→е, регистр);
 * • запроса нет — сортировка по похожести на имя строки: общие слова, вхождение
 *   строки/названия друг в друга; первые `limit`.
 * • ничего похожего — первые `limit` справочника (лист не должен быть пустым:
 *   в макете он всегда показывает 4 продукта).
 */
export function rankProducts<T extends { name: string; categoryId?: string | null }>(
  products: T[],
  targetName: string,
  query = '',
  limit = MAX_LINK_OPTIONS,
): T[] {
  const q = normalizeProductName(query);
  if (q) {
    return products
      .filter((p) => normalizeProductName(p.name).includes(q))
      .slice(0, Math.max(limit, MAX_SEARCH_OPTIONS));
  }

  const target = normalizeProductName(targetName);
  const targetTokens = new Set(tokensOf(target));
  if (!target || targetTokens.size === 0) return products.slice(0, limit);

  const ranked = products
    .map((p) => {
      const name = normalizeProductName(p.name);
      let score = 0;
      for (const t of tokensOf(name)) if (targetTokens.has(t)) score += 2;
      if (name.startsWith(target)) score += 4;
      else if (target.startsWith(name)) score += 3;
      else if (name.includes(target) || target.includes(name)) score += 1;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, 'ru'))
    .slice(0, limit)
    .map((x) => x.p);

  // Добиваем список «соседями по категории» лучшего совпадения (молочные к
  // молочным), и только потом — первыми из справочника: в макете лист всегда
  // показывает 4 продукта, и «Авокадо» четвёртым к «Молоку…» — шум, а не похожесть.
  const bestCategory = ranked[0]?.categoryId ?? null;
  if (ranked.length < limit && bestCategory) {
    const siblings = products
      .filter((p) => p.categoryId === bestCategory && !ranked.includes(p))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    for (const p of siblings) {
      if (ranked.length >= limit) break;
      ranked.push(p);
    }
  }
  if (ranked.length < limit) {
    for (const p of products) {
      if (ranked.length >= limit) break;
      if (!ranked.includes(p)) ranked.push(p);
    }
  }
  return ranked;
}
