/**
 * Владелец адресов серверной записи: карта «тип сущности -> действие -> метод и
 * путь» и сборка маршрута элемента очереди. Вынесено из `SyncManager.ts` (k757)
 * без изменения поведения; публичный API сохранён реэкспортом.
 */

type SyncMethod = 'post' | 'put' | 'del' | 'patch';

interface SyncRoute {
  method: SyncMethod;
  path: string;
}

// k2926: favorite/unfavorite — личная отметка блюда (PUT/DELETE одного адреса).
type SyncAction = 'create' | 'update' | 'delete' | 'favorite' | 'unfavorite' | 'move';

type RouteBuilder = (entityId: string) => SyncRoute | null;

const SYNC_ROUTES: Record<string, Partial<Record<SyncAction, RouteBuilder>>> = {
  product: {
    create: () => ({ method: 'post', path: '/admin/ingredients' }),
    update: (id) => ({ method: 'put', path: `/admin/ingredients/${id}` }),
    delete: (id) => ({ method: 'del', path: `/admin/ingredients/${id}` }),
  },
  recipe: {
    create: () => ({ method: 'post', path: '/admin/recipes' }),
    update: (id) => ({ method: 'put', path: `/admin/recipes/${id}` }),
    delete: (id) => ({ method: 'del', path: `/admin/recipes/${id}` }),
    // k2926: отметка личная, поэтому адрес не админский; метод разный, отсюда две операции.
    favorite: (id) => ({ method: 'put', path: `/recipes/${id}/favorite` }),
    unfavorite: (id) => ({ method: 'del', path: `/recipes/${id}/favorite` }),
  },
  trip: {
    create: () => ({ method: 'post', path: '/trips' }),
    update: (id) => ({ method: 'put', path: `/trips/${id}` }),
    delete: (id) => ({ method: 'del', path: `/trips/${id}` }),
  },
  // Строка меню не имеет собственного ресурса: правка/удаление идут через поход,
  // создание — через trip-scoped копию блюда (TripController POST /{id}/recipes).
  meal: {
    create: (id) => ({ method: 'post', path: `/trips/${id}/recipes` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}` }),
    delete: (id) => ({ method: 'del', path: `/trips/${id}` }),
    // k3059: адрес переноса вложенный (`tripId/dayId/mealId`) — собирается в resolveSyncRoute.
    move: () => null,
  },
  // k941: ручные позиции — отдельный ресурс похода.
  manual: {
    create: (id) => ({ method: 'post', path: `/trips/${id}/manual-items` }),
    delete: () => null,
    // k3059: адрес переноса `tripId/itemId` — собирается в resolveSyncRoute.
    move: () => null,
  },
  // Закупка живёт внутри похода (отдельного /shopping на бэкенде нет).
  shopping: {
    create: (id) => ({ method: 'put', path: `/trips/${id}/shopping-exclusions` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}/shopping-exclusions` }),
    // Удаление адресует КОНКРЕТНЫЙ ингредиент — id берётся из payload (см. ниже).
    delete: () => null,
  },
  checklist: {
    create: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
    update: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
    // Полная замена набора: «удаление» — тоже PUT (пустой/укороченный набор).
    delete: (id) => ({ method: 'put', path: `/trips/${id}/checklist-bought` }),
  },
  // k388: состав приёма. entityId — «{tripId}/{mealId}» (строка меню + поход),
  // payload — тело PUT composition (§4.2: полный желаемый диф-состав, атомарный).
  // Действие всегда update: PUT идемпотентен, отдельного ресурса «создать» нет.
  composition: {
    // id уже закодирован по сегментам (resolveSyncRoute): «{tripId}/{mealId}».
    update: (id) => ({ method: 'put', path: `/trips/${id}/composition` }),
  },
  // k1681: правка количества в ② — оверрайд «нужно» (entityId «{tripId}/{ingredientId}»,
  // конкретный адрес собирает resolveSyncRoute ниже). Снятие — DELETE строки.
  amountOverride: {
    update: () => ({ method: 'put', path: '' }),
    delete: () => ({ method: 'del', path: '' }),
  },
  // k1644/offline-trip-edits: чек по позиции — тоже через очередь (PUT/DELETE).
  priceOverride: {
    update: () => ({ method: 'put', path: '' }),
    delete: () => ({ method: 'del', path: '' }),
  },
  // k1679/offline-trip-edits: общая сумма чека — один факт на поход.
  checksGrand: {
    update: () => ({ method: 'put', path: '' }),
    delete: () => ({ method: 'del', path: '' }),
  },
};

/** Типы, которые сервер умеет принимать через очередь синка. */
export function isSyncableEntityType(entityType: string): boolean {
  return Object.prototype.hasOwnProperty.call(SYNC_ROUTES, entityType);
}

/** Сегмент пути: id иногда приходит свободным текстом, поэтому кодируем. */
const enc = (segment: string): string => encodeURIComponent(segment);

/**
 * Маршрут для элемента очереди — единственная точка, где из типа сущности
 * рождается URL записи.
 *
 * shopping/delete требует ingredientId в payload: без него непонятно, какую
 * позицию снимать, и действие не отправляется (null).
 */
export function resolveSyncRoute(item: {
  entityType: string;
  entityId: string;
  action: string;
  payload?: Record<string, unknown>;
}): SyncRoute | null {
  const byAction = SYNC_ROUTES[item.entityType];
  if (!byAction) return null;
  const build = byAction[item.action as SyncAction];
  if (typeof build !== 'function') return null;

  if (item.entityType === 'shopping' && item.action === 'delete') {
    const raw = item.payload?.ingredientId;
    const ingredientId = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : '';
    if (ingredientId === '') return null;
    return { method: 'del', path: `/trips/${enc(item.entityId)}/shopping-exclusions/${enc(ingredientId)}` };
  }

  // k388: у состава приёма entityId — СОСТАВНОЙ адрес «{tripId}/{mealId}»,
  // и слэш в нём — разделитель адреса, а не данные. Кодируем сегменты (иначе
  // «t1/m1» → «t1%2Fm1» и путь неверен). Остальные типы адресуются одним
  // сегментом — для них прежнее правило «весь id — один сегмент» не меняется.
  //
  // Составу приёма нужен вложенный адрес (/trips/{t}/meals/{m}/composition)
  // с разделителем-слэшем: собираем его здесь, а ветка composition ниже
  // принимает уже готовую пару «tripId/mealId».
  if (item.entityType === 'manual' && (item.action === 'delete' || item.action === 'move')) {
    const [tripId = '', itemId = ''] = item.entityId.split('/');
    if (!tripId || !itemId) return null;
    // k3059: перенос ручной позиции — PATCH того же ресурса (dayId+position в теле).
    return item.action === 'move'
      ? { method: 'patch', path: `/trips/${enc(tripId)}/manual-items/${enc(itemId)}` }
      : { method: 'del', path: `/trips/${enc(tripId)}/manual-items/${enc(itemId)}` };
  }
  // k941: адреса приёма — «tripId/dayId» (create) и «tripId/dayId/mealId» (delete).
  if (item.entityType === 'meal' && item.entityId.includes('/')) {
    const [tripId = '', dayId = '', mealId = ''] = item.entityId.split('/');
    if (item.action === 'create') return { method: 'post', path: `/trips/${enc(tripId)}/days/${enc(dayId)}/meals` };
    if (item.action === 'update') return { method: 'put', path: `/trips/${enc(tripId)}/days/${enc(dayId)}/meals/${enc(mealId)}` };
    if (item.action === 'delete') return { method: 'del', path: `/trips/${enc(tripId)}/days/${enc(dayId)}/meals/${enc(mealId)}` };
    // k3059: перенос/перестановка блюда — PATCH дня и блюда (dayId+position в теле).
    if (item.action === 'move') return { method: 'patch', path: `/trips/${enc(tripId)}/days/${enc(dayId)}/meals/${enc(mealId)}` };
    return null;
  }
  if (item.entityType === 'composition') {
    const [tripId = '', ...rest] = item.entityId.split('/');
    const route = build(`${enc(tripId)}/${enc(rest.join('/'))}`);
    return route == null ? null : { ...route, path: `/trips/${enc(tripId)}/meals/${enc(rest.join('/'))}/composition` };
  }
  // offline-trip-edits: правки «позиция в походе» адресуются парой
  // «{tripId}/{ingredientId}» — слэш разделяет адрес, а не данные.
  if (item.entityType === 'priceOverride' || item.entityType === 'amountOverride') {
    const [tripId = '', ingredientId = ''] = item.entityId.split('/');
    if (!tripId || !ingredientId) return null;
    const base = item.entityType === 'priceOverride' ? 'price-overrides' : 'amount-overrides';
    const path = `/trips/${enc(tripId)}/${base}/${enc(ingredientId)}`;
    return item.action === 'delete' ? { method: 'del', path } : { method: 'put', path };
  }
  // k1679: общая сумма чека — один адрес на поход; update=PUT, delete=DELETE.
  if (item.entityType === 'checksGrand') {
    const path = `/trips/${enc(item.entityId)}/checks-grand`;
    return item.action === 'delete' ? { method: 'del', path } : { method: 'put', path };
  }
  return build(enc(item.entityId));
}

/**
 * Путь записи для типа сущности (для диагностики и кода вне очереди).
 * Оставлен ради прежнего экспортируемого контракта: это канонический адрес
 * ОБЪЕКТА (update). null = такого ресурса на сервере нет.
 */
export function syncPathFor(entityType: string, entityId: string): string | null {
  if (!isSyncableEntityType(entityType)) return null;
  return resolveSyncRoute({ entityType, entityId, action: 'update' })?.path ?? null;
}
