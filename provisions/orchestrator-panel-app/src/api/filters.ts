/* Фильтры боковой панели: чистые правила отбора карточек по колонке, метке и
   приоритету, счётчики чипов и хранение состояния в query-параметрах.
   Модуль не знает про React и экран - его правила проверяются отдельно. */

/** Минимум карточки для фильтра: остальные поля проходят насквозь. */
export interface FilterCard {
  columnId: string;
  /** метка карточки (тип: feat, bug, ...) */
  type: string;
  priority: string;
}

export type FilterFacet = 'columns' | 'labels' | 'priorities';

export interface FilterState {
  /** выбранные колонки; пусто - все */
  columns: string[];
  /** выбранные метки; пусто - все */
  labels: string[];
  /** выбранные приоритеты; пусто - все */
  priorities: string[];
}

export const FILTER_FACETS: readonly FilterFacet[] = ['columns', 'labels', 'priorities'];

export const EMPTY_FILTERS: FilterState = { columns: [], labels: [], priorities: [] };

/** Поле карточки, по которому фильтрует фасет: одно правило для отбора и счётчиков. */
const CARD_FIELD: Record<FilterFacet, keyof FilterCard> = {
  columns: 'columnId',
  labels: 'type',
  priorities: 'priority',
};

function cardValue(card: FilterCard, facet: FilterFacet): string {
  return card[CARD_FIELD[facet]];
}

/** Пустой список значит «фасет не ограничен», а не «ничего не выбрано». */
export function matchesFacet(value: string, selected: readonly string[]): boolean {
  return selected.length === 0 || selected.includes(value);
}

/** Карточка подходит, только если подходит под каждый фасет (внутри фасета - ИЛИ). */
export function matchesCard(card: FilterCard, state: FilterState): boolean {
  return FILTER_FACETS.every((facet) => matchesFacet(cardValue(card, facet), state[facet]));
}

/** Клиентский отбор существующих карточек: сервер для этого не нужен. */
export function applyFilters<T extends FilterCard>(cards: readonly T[], state: FilterState): T[] {
  return cards.filter((card) => matchesCard(card, state));
}

/** Чип работает переключателем: значение добавляется или снимается. */
export function toggleValue<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function toggleFilter(state: FilterState, facet: FilterFacet, value: string): FilterState {
  return { ...state, [facet]: toggleValue(state[facet], value) };
}

export function clearFilters(): FilterState {
  return { columns: [], labels: [], priorities: [] };
}

export function hasActiveFilters(state: FilterState): boolean {
  return FILTER_FACETS.some((facet) => state[facet].length > 0);
}

/** Значения фасета, встречающиеся в карточках: чипы не выдумывают пустых вариантов. */
export function facetValues(cards: readonly FilterCard[], facet: FilterFacet): string[] {
  const values = new Set<string>();
  for (const card of cards) values.add(cardValue(card, facet));
  return [...values];
}

export type FacetCounts = Record<FilterFacet, Record<string, number>>;

/**
 * Счётчики чипов: сколько карточек даст выбор этого значения при остальных
 * фильтрах. Свой фасет при подсчёте снимается - иначе выбранное значение
 * съедало бы счётчики соседних вариантов.
 */
export function facetCounts(cards: readonly FilterCard[], state: FilterState): FacetCounts {
  const counts = {} as FacetCounts;
  for (const facet of FILTER_FACETS) {
    const base = applyFilters(cards, { ...state, [facet]: [] });
    const byValue: Record<string, number> = {};
    for (const value of facetValues(cards, facet)) {
      byValue[value] = base.filter((card) => cardValue(card, facet) === value).length;
    }
    counts[facet] = byValue;
  }
  return counts;
}

/** Мусор в адресе не ломает экран: остаются только значения, которые есть в карточках. */
export function sanitizeFilters(state: FilterState, cards: readonly FilterCard[]): FilterState {
  const clean = {} as FilterState;
  for (const facet of FILTER_FACETS) {
    const present = new Set(facetValues(cards, facet));
    clean[facet] = state[facet].filter((value) => present.has(value));
  }
  return clean;
}

export const FILTER_QUERY_KEYS = {
  columns: 'col',
  labels: 'label',
  priorities: 'priority',
} as const;

/** Только непустые значения: пустой фильтр не оставляет следов в адресе.
    Чужие параметры адреса (base) сохраняются - фильтр не владеет всем query. */
export function filtersToQuery(state: FilterState, base?: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams(base);
  for (const facet of FILTER_FACETS) {
    const key = FILTER_QUERY_KEYS[facet];
    if (state[facet].length) query.set(key, state[facet].join(','));
    else query.delete(key);
  }
  return query;
}

/** Обратное чтение: дубли и пустые значения из адреса отбрасываются. */
export function filtersFromQuery(query: URLSearchParams): FilterState {
  const read = (facet: FilterFacet): string[] => [
    ...new Set(
      (query.get(FILTER_QUERY_KEYS[facet]) ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  return { columns: read('columns'), labels: read('labels'), priorities: read('priorities') };
}
