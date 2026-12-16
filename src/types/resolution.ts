/**
 * Экран «Разобрать» (/resolution) — общие типы контракта.
 *
 * Почему отдельный файл, а не два одинаковых набора в `api/resolution.ts` и
 * `api/mockResolution.ts`: мок обязан повторять форму ответа бэкенда побайтно,
 * и пока типы были продублированы, они уже разъехались (mock отдавал мусор в
 * похожих кандидатах). Один источник формы — расхождение ловит компилятор.
 *
 * Контракт расширен ПОЛЕМ, а не заменой (совместимость сохранена):
 *   • `similar` — кандидаты нечёткого совпадения. Сервер и раньше выбирал
 *     лучшего кандидата (status=SUGGESTED), теперь отдаёт их списком, чтобы
 *     карточка показала «Похожие продукты» с явной кнопкой.
 *   • `deferred` — карточка отложена человеком (вкладка «Отложенные»).
 *   • `amount = 0` — «по вкусу» и отсутствие числа: продукт ПРИСУТСТВУЕТ,
 *     отдельного состояния «по вкусу» нет (решение владельца, k2484).
 */

/**
 * Статус карточки.
 *
 * RESOLVED  — точное совпадение по name_norm; применяется автоматически,
 *             в очередь ручной работы не попадает.
 * AUTO_LINKED — сходство выше порога автосвязывания (0.95), но не точное:
 *             предложение высокой уверенности с реальным `confidence`.
 *             НЕ применяется молча — подтверждает админ (паритет с бэкендом).
 * SUGGESTED — есть похожие продукты; связать можно только кнопкой.
 * UNRESOLVED — кандидатов нет: выбрать из справочника или создать новый.
 * REJECTED  — админ отклонил связь: название не предлагается снова до «вернуть».
 * DEFERRED  — отложено вручную: скрыто до возврата («Отложенные»).
 *
 * Порядок и значения серверных статусов: IngredientMatcher.Status
 * (RESOLVED, AUTO_LINKED, SUGGESTED, UNRESOLVED, REJECTED); DEFERRED живёт только на клиенте.
 * Массив, а не только тип, нужен контрактному тесту mock↔real.
 */
export const RESOLUTION_STATUSES = [
  'RESOLVED',
  'AUTO_LINKED',
  'SUGGESTED',
  'UNRESOLVED',
  'REJECTED',
  'DEFERRED',
] as const;

export type ResolutionStatus = (typeof RESOLUTION_STATUSES)[number];

/**
 * k1697: решение админа по названию. Одно значение для сервера, мока и
 * локальной БД (IndexedDB) — иначе три слоя разъедутся в строках.
 */
export type ResolutionDecisionKind = 'REJECTED' | 'DEFERRED';

/** Строка решения в контракте сервера (RecipeResolutionService.DecisionView). */
export interface ResolutionDecisionDto {
  nameNorm: string;
  externalName: string;
  decision: ResolutionDecisionKind;
  updatedAt?: string | null;
}

/** Где встретилось название: один приём пищи в одном рецепте. */
export interface ResolutionOccurrence {
  recipeId: string | number;
  recipeName: string;
  /** строка состава «как написано» в рецепте */
  raw: string;
  /** количество за один приём; 0 или null — не посчитано */
  amount: number | null;
  /** единица, в которой записано количество («г», «мл»…) */
  unit?: string | null;
  mealType?: string | null;
  /** сколько приёмов этого рецепта запланировано в походах */
  mealCount?: number | null;
}

/**
 * Кандидат нечёткого совпадения.
 *
 * `id: null` — продукта ещё нет: можно завести его из названия одним действием
 * («Создать «Трюфель»»). Подсказывать несуществующий продукт честнее, чем
 * подгонять под соседний.
 */
export interface ResolutionCandidate {
  id: string | number | null;
  name: string;
  unit: string | null;
  /** сходство названий 0..1 */
  confidence: number;
  /** что будет, если связать: сколько граммов насчитается и в каких единицах */
  grams: number | null;
  unitLabel?: string | null;
  /** сколько продукт уже используется в рецептах */
  usedInRecipes?: number | null;
  /** true — это предложение завести новый продукт, а не найти существующий */
  isNew?: boolean;
}

export interface ResolutionItem {
  nameNorm: string;
  /** показное имя: самое частое написание «как в рецепте» */
  displayName: string;
  /** исходные написания (уникальные, по частоте убыванию) */
  variants?: string[];
  occurrences: ResolutionOccurrence[];
  /** сколько рецептов используют название */
  usageCount: number;
  status: ResolutionStatus;
  /** продукт для RESOLVED (применён автоматически) */
  suggestedIngredientId: string | number | null;
  suggestedIngredientName: string | null;
  suggestedUnit: string | null;
  suggestedAmount: number | null;
  confidence: number;
  /** NONE | FOR_PURPOSE | RANGE — характер количества (TO_TASTE устарел, k2484) */
  vagueness: string;
  /** похожие продукты (только для SUGGESTED/DEFERRED/UNRESOLVED) */
  similar?: ResolutionCandidate[];
  /** Когда принято решение (ISO): отклонено или связано. Нет поля - строка без времени. */
  decidedAt?: string | null;
}

export interface ResolutionSummary {
  total: number;
  resolved: number;
  suggested: number;
  unresolved: number;
  /** сколько отложено человеком (в total НЕ входит) */
  deferred?: number;
  /**
   * k1697: сколько названий отклонено админом. Аддитивное поле бэкенда
   * (ResolutionSummary.rejected): такие карточки входят в total, но не в
   * resolved/suggested/unresolved.
   */
  rejected?: number;
  percentResolved: number;
  /**
   * Из скольких карточек сложилось высокоуверенное предложение AUTO_LINKED.
   * Аддитивное поле бэкенда (ResolutionSummary.autoLinked): такие карточки
   * входят и в `suggested`, поэтому старая сумма total = resolved + suggested
   * + unresolved остаётся верной.
   */
  autoLinked?: number;
}

export interface ResolutionReport {
  summary: ResolutionSummary;
  items: ResolutionItem[];
}

/**
 * Что делать с карточкой. `VIEW` — ни одно действие не нажато (кнопка
 * вторичная, авто-применения нет).
 */
export type ResolutionAction =
  | 'AUTO_EXACT'
  | 'LINK'
  | 'CREATE'
  | 'DEFER'
  | 'UNDEFER'
  | 'VIEW';

/** Счётчик вкладок экрана. */
export interface ResolutionCounts {
  /** требуют решения (UNRESOLVED + SUGGESTED + AUTO_LINKED) */
  active: number;
  /** отложенные человеком */
  deferred: number;
  /** связано автоматически по точному совпадению */
  resolved: number;
  /** из них — авто-привязка (показываем на пустом состоянии) */
  autoLinked: number;
  /** k1697: вкладки экрана — предложено автоматически / ждут решения / отклонено / связано. */
  auto: number;
  waiting: number;
  rejected: number;
  linked: number;
}
