import { normalizeProductName } from '../../../components/FreeProductCreate';
import type { ResolutionCounts, ResolutionItem } from '../../../types/resolution';
import { candidateLabel, similarCandidates } from '../../../utils/resolutionView';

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
 *   • иначе → «нет однозначного совпадения».
 *
 * k2484: «по вкусу» не подсказка-состояние. Количество показывает
 * amountSummary («0»), а строка остаётся обычной рабочей: продукт
 * присутствует, его надо связать.
 */
export function rowHint(item: ResolutionItem): string {
  if (item.status === 'REJECTED') return 'отклонено админом';
  if (item.status === 'DEFERRED') return 'отложено';
  if (item.status === 'AUTO_LINKED' && item.suggestedIngredientName) {
    return `предложено: «${item.suggestedIngredientName}» · ${Math.round(item.confidence * 100)}%`;
  }
  const candidate = similarCandidates(item)[0];
  // k2447: одинаковое имя не повторяем — подпись добавит отличие (единицу).
  if (candidate) return `похоже на ${candidateLabel(item, candidate)}`;
  return 'нет однозначного совпадения';
}

/** Итог решённой строки (`DATA.done[].hint`): «связано с «X»»; имени нет — «связано». */
export function rowResult(item: ResolutionItem): string {
  if (item.status === 'REJECTED') return 'отклонено';
  if (item.status === 'AUTO_LINKED') {
    return item.suggestedIngredientName ? `предложено: «${item.suggestedIngredientName}»` : 'предложено';
  }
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

/**
 * Строки таба «Требуют решения»: всё, что ещё не связано и не отклонено.
 *
 * k1697: шире прежнего `isActionable`: отложенные тоже ждут
 * человека и пропадать с экрана не должны; AUTO_LINKED ждёт подтверждения.
 */
export function waitItems(items: ResolutionItem[]): ResolutionItem[] {
  return items.filter((i) => i.status !== 'RESOLVED' && i.status !== 'REJECTED').sort(byImpact);
}

/**
 * Строки таба «Решённые»: связано или отклонено.
 * k1697: отклонённое тоже здесь — у него есть действие «Вернуть».
 * k2447: `recentFirst` (nameNorm, новые сверху) поднимает только что связанное:
 * иначе новая связь с маленьким usageCount уезжала в конец списка.
 */
export function doneItems(items: ResolutionItem[], recentFirst: string[] = []): ResolutionItem[] {
  const order = new Map(recentFirst.map((nameNorm, index) => [nameNorm, index]));
  return items
    .filter((i) => i.status === 'RESOLVED' || i.status === 'REJECTED')
    .sort((a, b) =>
      (order.get(a.nameNorm) ?? Number.MAX_SAFE_INTEGER)
      - (order.get(b.nameNorm) ?? Number.MAX_SAFE_INTEGER) || byImpact(a, b));
}

/** Подписи табов с счётчиками — макет пишет число прямо в текст кнопки. */
export function tabLabels(counts: ResolutionCounts): { wait: string; done: string } {
  return {
    // k1697: «ждут» = waiting + auto, «решённые» = связанные + отклонённые.
    // Вкладка и её список считаются одной картой (countForTab), здесь — подписи.
    wait: `Требуют решения · ${counts.waiting + counts.auto}`,
    done: `Решённые · ${counts.linked + counts.rejected}`,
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
 * Добить список до \`limit\`: сначала «соседи по категории» лучшего совпадения (молочные к
 * молочным), потом первые из справочника — в макете лист всегда показывает 4 продукта.
 */
function fillCandidates<T extends { name: string; categoryId?: string | null }>(ranked: T[], products: T[], limit: number): T[] {
  const out = [...ranked];
  const push = (p: T) => { if (out.length < limit && !out.includes(p)) out.push(p); };
  const bestCategory = out[0]?.categoryId ?? null;
  if (bestCategory) {
    products
      .filter((p) => p.categoryId === bestCategory)
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
      .forEach(push);
  }
  products.forEach(push);
  return out.slice(0, limit);
}

/** Похожесть названия продукта на имя строки: одно правило, без ветвления у вызывающего. */
function similarityScore(name: string, target: string, targetTokens: Set<string>): number {
  const norm = normalizeProductName(name);
  let score = 0;
  for (const t of tokensOf(norm)) if (targetTokens.has(t)) score += 2;
  if (norm.startsWith(target)) return score + 4;
  if (target.startsWith(norm)) return score + 3;
  if (norm.includes(target) || target.includes(norm)) return score + 1;
  return score;
}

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
    .map((p) => ({ p, score: similarityScore(p.name, target, targetTokens) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, 'ru'))
    .slice(0, limit)
    .map((x) => x.p);

  return fillCandidates(ranked, products, limit);
}
