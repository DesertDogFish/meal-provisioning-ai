import type { Ingredient, Recipe, RecipeIngredient } from '../types';
import type {
  ResolutionCandidate,
  ResolutionDecisionKind,
  ResolutionItem,
  ResolutionOccurrence,
  ResolutionReport,
  ResolutionStatus,
} from '../types/resolution';

import { mockError } from './mockCatalog';
import { recipes, products } from './mockState';

/**
 * Mock-паритет экрана «Разобрать» (/resolution).
 *
 * Зачем этот файл выглядит как «фейк», а не как честный обход рецептов мока:
 * в mock-данных строки состава уже привязаны к продуктам (`ingredientId`), и
 * поэтому «незнакомых названий» из них не получить вовсе — экран в демо-режиме
 * был бы пустым, а e2e и ручная проверка не смогли бы увидеть ни карточку, ни
 * кнопки. Реальный прогон по рецептам остаётся первым (он даёт честную
 * автопривязку точных совпадений), а сверху добавляется демо-набор типичных
 * расхождений каталогов — он и делает экран осмысленным.
 *
 * Правила паритета с бэкендом:
 *   • точное совпадение name_norm с продуктом → RESOLVED (автопривязка, как
 *     ступень 1 IngredientMatcher);
 *   • нечёткое совпадение выше порога → SUGGESTED + список `similar`;
 *   • сходство ≥ порога автосвязывания (0.95), но не точное → AUTO_LINKED
 *     с реальным confidence (предложение, НЕ применение);
 *   • ничего не нашли → UNRESOLVED.
 * Похожее НЕ применяется само — применяет только applyMockResolution.
 */

const norm = (s: string): string =>
  s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9\s-]/gi, ' ').replace(/\s+/g, ' ').trim();

/**
 * Обязательное текстовое поле тела запроса: null/''/пробелы - 400, как
 * @NotBlank на серверных ApplyRequest/DecisionRequest. Без этого мок принимал
 * пустое имя и заводил решение с ключом '', а сервер отвечал 400.
 */
function requiredText(value: string | null | undefined, field: string): string {
  const text = (value ?? '').trim();
  if (!text) {
    throw mockError({
      status: 400,
      title: 'Validation Error',
      message: `${field} is required`,
      detail: `Ожидается непустой ${field}`,
    });
  }
  return text;
}

/** Обязательный id: null/''/отсутствие - 400, как @NotNull на серверном DTO. */
function requiredId(value: string | number | null | undefined): string {
  const id = value == null ? '' : String(value).trim();
  if (!id) {
    throw mockError({
      status: 400,
      title: 'Validation Error',
      message: 'ingredientId is required',
      detail: 'Ожидается ingredientId',
    });
  }
  return id;
}

/** Порог нечёткого совпадения — как provision.resolution.fuzzy-threshold по умолчанию. */
const FUZZY_THRESHOLD = 0.75;

/** Порог автосвязывания — как provision.resolution.auto-link-threshold по умолчанию. */
export const AUTO_LINK_THRESHOLD = 0.95;

/**
 * Классификация карточки — та же лестница, что у IngredientMatcher:
 * точное совпадение → RESOLVED; выше порога автосвязывания → AUTO_LINKED
 * (предложение, НЕ применение); выше фаззи → SUGGESTED; иначе UNRESOLVED.
 */
export function classifyResolutionStatus(hasTarget: boolean, bestScore: number): ResolutionStatus {
  if (hasTarget) return 'RESOLVED';
  if (bestScore >= AUTO_LINK_THRESHOLD) return 'AUTO_LINKED';
  if (bestScore >= FUZZY_THRESHOLD) return 'SUGGESTED';
  return 'UNRESOLVED';
}

/** Кэш ручных решений в памяти мока: имя → продукт и время решения. */
interface ManualResolution {
  ingredientId: string;
  decidedAt: number;
}

const manualMapping = new Map<string, ManualResolution>();

/** Решение админа в памяти мока: та же таблица, что ingredient_resolution_decision. */
export interface MockDecisionRow {
  nameNorm: string;
  externalName: string;
  decision: ResolutionDecisionKind;
  /** ISO-строка, как LocalDateTime в серверном DecisionView (клиент делает Date.parse). */
  updatedAt: string;
}

const decisionRows = new Map<string, MockDecisionRow>();
const decisionKey = (nameNorm: string, decision: ResolutionDecisionKind) =>
  JSON.stringify([nameNorm, decision]);

/** Сохранить решение — upsert, как PUT /admin/resolution/decisions. */
export function applyMockDecision(
  nameNorm: string | null | undefined,
  externalName: string | null | undefined,
  decision: ResolutionDecisionKind,
): MockDecisionRow {
  const name = requiredText(externalName, 'externalName');
  const key = nameNorm && nameNorm.trim() ? nameNorm : norm(name);
  const row: MockDecisionRow = { nameNorm: key, externalName: name, decision, updatedAt: new Date().toISOString() };
  decisionRows.set(decisionKey(key, decision), row);
  return row;
}

/** Снять решение — как DELETE /admin/resolution/decisions («вернуть в работу»). */
export function clearMockDecision(nameNorm: string, decision: ResolutionDecisionKind): void {
  decisionRows.delete(decisionKey(nameNorm, decision));
}

/** Все решения в форме серверного DecisionView, свежие первыми. */
export function mockDecisions(): MockDecisionRow[] {
  return [...decisionRows.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Сброс состояния мока между тестами. */
export function resetMockResolution(): void {
  manualMapping.clear();
  decisionRows.clear();
}

/**
 * Демо-набор расхождений: так выглядят каталоги «как прислали из iiko/Excel».
 *
 * Порядок важен — именно в нём карточки попадут в отчёт. Названия подобраны
 * так, чтобы покрыть все состояния экрана: есть и с несколькими написаниями,
 * и «по вкусу», и без кандидатов, и с длинным названием (проверка переноса на
 * 390 px), и с одинаковым началом у похожих («сахар» / «сахар-песок»).
 */
interface DemoGroup {
  /** нормализованный ключ (совпадает с тем, что посчитал бы сервер) */
  key: string;
  /** показанное имя */
  display: string;
  /** исходные написания в рецептах */
  raws: string[];
  /** количество за приём и единица */
  amount: number | null;
  unit: string | null;
  /** сколько приёмов этого блюда запланировано (походы) */
  meals: number[];
  /** vagueness как у IngredientPhraseParser (TO_TASTE устарел, k2484) */
  vagueness?: 'NONE' | 'FOR_PURPOSE' | 'RANGE';
  /** префикс блюд, чтобы карточка ссылалась на реальные «Гречневая каша» и т.п. */
  recipes: string[];
}

const DEMO: DemoGroup[] = [
  {
    key: 'крупа гречневая',
    display: 'Крупа гречневая',
    raws: ['Крупа гречневая', 'крупа гречневая ядрица', 'Гречка ядрица', 'крупа гречн.'],
    amount: 150,
    unit: 'г',
    meals: [3, 2, 1, 1],
    recipes: ['Гречневая каша с маслом', 'Гречка по-купечески'],
  },
  {
    key: 'масло растительное рафинированное дезодорированное',
    display: 'Масло растительное рафинированное дезодорированное',
    raws: [
      'Масло растительное рафинированное дезодорированное',
      'масло раст. рафин. дезодор.',
      'Масло подсолнечное рафинированное',
    ],
    amount: 30,
    unit: 'мл',
    meals: [2, 2, 1],
    recipes: ['Гречка по-купечески', 'Овощи на пару'],
  },
  {
    // «по вкусу» = 0: продукт присутствует, отдельной вкладки/состояния нет (k2484).
    key: 'приправа универсальная',
    display: 'Приправа универсальная',
    raws: ['Приправа универсальная', 'приправа универс. по вкусу', 'Приправа — по вкусу'],
    amount: 0,
    unit: null,
    meals: [2, 1, 1],
    vagueness: 'NONE',
    recipes: ['Гречка по-купечески', 'Суп-пюре из тыквы'],
  },
  {
    key: 'масло для жарки',
    display: 'Масло для жарки',
    raws: ['Масло для жарки', 'масло для обжарки'],
    amount: null,
    unit: null,
    meals: [1, 1],
    vagueness: 'FOR_PURPOSE',
    recipes: ['Гречка по-купечески'],
  },
  {
    key: 'трюфель черный',
    display: 'Трюфель черный',
    raws: ['Трюфель черный', 'трюфель чёрный консервированный'],
    amount: 5,
    unit: 'г',
    meals: [1],
    recipes: ['Ризотто с грибами'],
  },
  {
    key: 'специи для плова узбекские',
    display: 'Специи для плова узбекские',
    raws: ['Специи для плова узбекские', 'приправа для плова узб.'],
    amount: 5,
    unit: 'г',
    meals: [1, 1],
    recipes: ['Плов с курицей'],
  },
  {
    key: 'сыр твердый 45',
    display: 'Сыр твердый 45%',
    raws: ['Сыр твердый 45%', 'сыр твёрдый 45 %'],
    amount: 40,
    unit: 'г',
    meals: [2],
    recipes: ['Сырный суп'],
  },
  {
    // Пара почти-дублей для живой проверки AUTO_LINKED (совет #12): справочник
    // знает «…2,5% 1 л» с пробелом, рецепт пишет «…2,5% 1л» без него. Сходство
    // 0.97 выше порога автосвязывания, но не точное совпадение.
    key: 'молоко ультрапастеризованное 2 5 1л',
    display: 'Молоко ультрапастеризованное 2,5% 1л',
    raws: ['Молоко ультрапастеризованное 2,5% 1л', 'молоко ультрапаст. 2,5% 1 л'],
    amount: 500,
    unit: 'мл',
    meals: [2, 1],
    recipes: ['Блины', 'Сырники'],
  },
];

/** Сходство 1 − Левенштейн/длина — копия семантики IngredientMatcher.similarity. */
function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (!maxLen) return 1;
  const prev = new Array<number>(b.length + 1);
  const cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return Math.max(0, 1 - prev[b.length] / maxLen);
}

/** Кандидаты: реальные продукты выше порога + предложение завести новый. */
function candidatesFor(key: string, catalog: Ingredient[] = products as Ingredient[]): ResolutionCandidate[] {
  const out: ResolutionCandidate[] = [];
  for (const p of catalog) {
    const score = similarity(key, norm(p.name));
    if (score >= FUZZY_THRESHOLD) {
      out.push({
        id: p.id,
        name: p.name,
        unit: p.unit,
        confidence: score,
        grams: null,
        unitLabel: p.unit,
        usedInRecipes: null,
        isNew: false,
      });
    }
  }
  out.sort((a, b) => b.confidence - a.confidence);
  out.push({
    id: null,
    name: key,
    unit: null,
    confidence: 0,
    grams: null,
    isNew: true,
  });
  return out;
}

/** Строки состава из рецептов мока, у которых имя не совпадает с продуктом. */
function collectFromRecipes(): Map<string, ResolutionOccurrence[]> {
  const byName = new Map<string, ResolutionOccurrence[]>();
  for (const r of recipes as Recipe[]) {
    for (const ri of (r.ingredients ?? []) as RecipeIngredient[]) {
      const ing = (products as Ingredient[]).find((p) => String(p.id) === String(ri.ingredientId));
      const rawName = ing?.name ?? '';
      const key = norm(rawName);
      if (!key) continue;
      const list = byName.get(key) ?? [];
      list.push({
        recipeId: String(r.id),
        recipeName: r.name,
        raw: rawName,
        amount: Number(ri.amount) || 0,
        unit: ing?.unit ?? null,
        mealCount: 1,
      });
      byName.set(key, list);
    }
  }
  return byName;
}

/**
 * Демо-строки: каждая группа раскладывается по блюдам, которых нет в моке
 * рецептов, поэтому их имена берём из DEMO.recipes.
 */
function collectDemo(): Map<string, ResolutionOccurrence[]> {
  const byName = new Map<string, ResolutionOccurrence[]>();
  DEMO.forEach((g, gi) => {
    const occ: ResolutionOccurrence[] = [];
    g.raws.forEach((raw, i) => {
      occ.push({
        recipeId: `demo-${gi}-${i}`,
        recipeName: g.recipes[i % g.recipes.length],
        raw,
        amount: g.amount,
        unit: g.unit,
        mealCount: g.meals[i % g.meals.length] ?? 1,
        mealType: 'LUNCH',
      });
    });
    byName.set(g.key, occ);
  });
  return byName;
}

/** Прогон разбора по рецептам мока + демо-набор расхождений. */
export function buildResolutionReport(catalog: Ingredient[] = products as Ingredient[]): ResolutionReport {
  const byName = collectFromRecipes();
  for (const [k, v] of collectDemo()) {
    if (!byName.has(k)) byName.set(k, v);
  }

  const items: ResolutionItem[] = [];
  let resolved = 0;
  let suggested = 0;
  let unresolved = 0;
  let autoLinked = 0;
  let rejected = 0;

  for (const [key, occ] of byName) {
    const manual = manualMapping.get(key);
    const exact = catalog.find((p) => norm(p.name) === key);
    const demo = DEMO.find((g) => g.key === key);
    const linked = manual
      ? catalog.find((p) => String(p.id) === manual.ingredientId) ?? null
      : null;
    const target = linked ?? exact ?? null;

    // Отклонённое название не предлагаем снова, как и сервер: карточка остаётся
    // в отчёте вкладкой «Отклонено», без кандидатов и без связи.
    const rejectedRow = decisionRows.get(decisionKey(key, 'REJECTED'));
    if (rejectedRow) {
      rejected += 1;
      items.push({
        nameNorm: key,
        displayName: occ[0]?.raw ?? key,
        variants: [...new Set(occ.map((o) => o.raw))],
        occurrences: occ,
        usageCount: new Set(occ.map((o) => o.recipeId)).size,
        status: 'REJECTED',
        suggestedIngredientId: null,
        suggestedIngredientName: null,
        suggestedUnit: null,
        suggestedAmount: null,
        confidence: 0,
        vagueness: demo?.vagueness ?? 'NONE',
        similar: [],
        decidedAt: rejectedRow.updatedAt,
      });
      continue;
    }

    const similar = candidatesFor(key, catalog);
    const best = similar.find((c) => !c.isNew && c.id != null) ?? null;
    const bestScore = best?.confidence ?? 0;

    const status = classifyResolutionStatus(target != null, bestScore);
    if (status === 'RESOLVED') resolved += 1;
    else if (status === 'AUTO_LINKED') {
      autoLinked += 1;
      // как на бэкенде: AUTO_LINKED входит и в suggested (аддитивная сводка)
      suggested += 1;
    } else if (status === 'SUGGESTED') suggested += 1;
    else unresolved += 1;

    const usages = new Set(occ.map((o) => o.recipeId));
    items.push({
      nameNorm: key,
      displayName: occ[0]?.raw ?? key,
      variants: [...new Set(occ.map((o) => o.raw))],
      occurrences: occ,
      usageCount: usages.size,
      status,
      // как на бэкенде: для SUGGESTED/AUTO_LINKED лучший кандидат тоже виден наружу
      // (но isAutoApplicable остаётся только у RESOLVED)
      suggestedIngredientId: target ? String(target.id) : best ? String(best.id) : null,
      suggestedIngredientName: target ? target.name : best?.name ?? null,
      suggestedUnit: target ? String(target.unit) : best?.unit != null ? String(best.unit) : null,
      suggestedAmount: target || best ? occ[0]?.amount ?? null : null,
      confidence: target ? 1 : bestScore,
      vagueness: demo?.vagueness ?? 'NONE',
      similar: target ? [] : similar,
      decidedAt: manual ? new Date(manual.decidedAt).toISOString() : null,
    });
  }

  // как на бэкенде: сначала требующие человека, внутри — по частоте
  items.sort((a, b) => {
    // порядок как у бэкенда: UNRESOLVED → SUGGESTED → AUTO_LINKED → RESOLVED
    const rank = (s: ResolutionStatus) =>
      s === 'UNRESOLVED' ? 0
        : s === 'SUGGESTED' ? 1
          : s === 'AUTO_LINKED' ? 2
            : s === 'RESOLVED' ? 3 : 4;
    const d = rank(a.status) - rank(b.status);
    if (d !== 0) return d;
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return a.displayName.localeCompare(b.displayName, 'ru');
  });

  const total = items.length;
  return {
    summary: {
      total,
      resolved,
      suggested,
      unresolved,
      rejected,
      percentResolved: total === 0 ? 100 : Math.round((resolved * 100) / total),
      autoLinked,
    },
    items,
  };
}

/** Ручное связывание имени с продуктом (действие «связать» / «создать»). */
export function applyMockResolution(
  externalName: string | null | undefined,
  nameNorm: string | null | undefined,
  ingredientId: string | number | null | undefined,
) {
  const raw = requiredText(externalName, 'externalName');
  const id = requiredId(ingredientId);
  const product = (products as Ingredient[]).find((p) => String(p.id) === id);
  if (!product) {
    throw mockError({
      status: 404,
      title: 'Not found',
      message: 'Not found',
      detail: `Ingredient ${ingredientId} not found`,
    });
  }
  const key = nameNorm && nameNorm.trim() ? nameNorm : norm(raw);
  manualMapping.set(key, { ingredientId: String(product.id), decidedAt: Date.now() });
  return { nameNorm: key, ingredientId: String(product.id), ingredientName: product.name };
}

/** Обработчик маршрутов /admin/resolution. Возвращает undefined, если не его. */
/**
 * Обработчик маршрутов /admin/resolution.
 *
 * `fullPath` нужен DELETE: query-строка отрезается для матчинга, а параметры
 * nameNorm/decision приходят именно в ней. `body` нужен PUT решения и apply.
 */
export function tryResolutionRoutes(
  method: string,
  pathname: string,
  body?: unknown,
  fullPath: string = pathname,
): { hit: true; result: unknown } | { hit: false } {
  if (!pathname.startsWith('/admin/resolution')) return { hit: false };

  if (method === 'POST' && pathname === '/admin/resolution/run') {
    return { hit: true, result: buildResolutionReport() };
  }
  if (method === 'GET' && pathname === '/admin/resolution') {
    return { hit: true, result: buildResolutionReport() };
  }
  if (method === 'GET' && pathname === '/admin/resolution/summary') {
    return { hit: true, result: buildResolutionReport().summary };
  }
  // Ручное связывание раньше не было в моке: экран в демо-режиме не мог связать.
  if (method === 'POST' && pathname === '/admin/resolution/apply') {
    const b = (body ?? {}) as {
      externalName?: string | null; nameNorm?: string | null; ingredientId?: string | number | null;
    };
    return {
      hit: true,
      result: applyMockResolution(b.externalName, b.nameNorm, b.ingredientId),
    };
  }
  if (pathname === '/admin/resolution/decisions') {
    if (method === 'GET') return { hit: true, result: mockDecisions() };
    if (method === 'PUT') {
      const b = (body ?? {}) as {
        nameNorm?: string | null; externalName?: string | null; decision?: ResolutionDecisionKind | null;
      };
      if (!b.decision) {
        throw mockError({
          status: 400,
          title: 'Bad request',
          message: 'decision is required',
          detail: 'Ожидается REJECTED | DEFERRED',
        });
      }
      return {
        hit: true,
        result: applyMockDecision(b.nameNorm, b.externalName, b.decision),
      };
    }
    if (method === 'DELETE') {
      const params = new URLSearchParams(fullPath.split('?')[1] ?? '');
      const nameNorm = params.get('nameNorm') ?? '';
      const decision = params.get('decision') as ResolutionDecisionKind | null;
      if (decision) clearMockDecision(nameNorm, decision);
      return { hit: true, result: undefined };
    }
  }
  return { hit: false };
}
