import type { Recipe, TripDay, TripMeal } from '../types';

import { isoDay } from './mockTripsShared';
import { nextManualSeq, products, recipes, manualItems, r3, r2, findOwnTrip, ownTripOr404, takeConcurrentConflict } from './mockState';
import { handleDayPeoplePut } from './mockTripsRoutes'; // k1687 (R8)
import { handleMealsRoutes, isMealsRoute } from './mockTripsMeals'; // k1687 (R8)
import { tripPricesFor, tripsWithProgress } from './mockTripProgress'; // cleanup-п.8

import type { MockManualItem } from './mockState';
import { mockError } from './mockCatalog';
import type { TripsServer } from './mockTrips';
import type { TripsPart1Result } from './mockTripsContracts';

// k1687 (R8): константа живёт в mockTripsMeals; ре-экспорт сохраняет старые импорты.
export { MEALS_BATCH_LIMIT } from './mockTripsMeals';

/** Тело запросов походов: мок принимает его на границе и читает только свои поля. */
interface TripsRequestBody {
  recipeId?: string;
  /** k1691: `meals:batch` — 1..20 id рецептов (ADR 19), порядок = порядок блюд в ответе. */
  recipeIds?: Array<string | number>;
  mealType?: TripMeal['mealType'];
  peopleOverride?: number | null;
  sortOrder?: number;
  startDate?: string;
  endDate?: string;
  name?: string;
  notes?: string | null;
  defaultPeople?: number;
  ingredientId?: string;
  amount?: number;
  dayId?: string | null;
  note?: string;
  /** k3059: порядок и перенос строк меню (PATCH). */
  position?: number;
  tripDayId?: string | null;
}

/** Ответ части 1: маршрут не мой → `undefined`. */
export function handleTripsPart1(srv: TripsServer, method: string, path: string, rawBody?: unknown): TripsPart1Result {
  const body = rawBody as TripsRequestBody | undefined;
  const parts = path.split('/').filter(Boolean);

  // BL-41 (AU-13): инъекция 409 CONCURRENT_MODIFICATION для контракт-/e2e-сценариев
  // диалога «данные изменились» (R3 mock-паритет). Срабатывает на ПЕРВОЙ не-GET
  // мутации помеченного похода и снимается — настоящая гонка в in-memory моке
  // невозможна (клиент не передаёт версию агрегата).
  if (method !== 'GET' && parts[0] === 'trips' && parts[1] && takeConcurrentConflict(parts[1])) {
    throw {
      status: 409,
      title: 'Conflict',
      detail: 'CONCURRENT_MODIFICATION: Данные изменились, пока вы их редактировали. '
        + 'Обновите страницу и повторите правку.',
    };
  }

  // V20: цены похода — по trip-scoped копиям продуктов; если снепшотов нет
  // (legacy/сид-походы) — фолбэк на глобальный срез, как TripPriceController
  if (method === 'GET' && parts.length === 3 && parts[2] === 'prices') {
    const tripId = parts[1];
    if (!findOwnTrip(tripId)) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    }
    // cleanup-п.8/п.9: логика среза цен — общий хелпер (mockTripProgress.tripPricesFor)
    return tripPricesFor(tripId);
  }

  // B2 (#8) / паритет с TripService.updateDay: PUT /trips/:id/days/:dayId —
  // смена числа людей по дню (peopleOverride). Раньше роута в моке не было,
  // поэтому в демо-режиме переключение людей молча не применялось.
  if (parts.length === 4 && parts[2] === 'days' && method === 'PUT') {
    return handleDayPeoplePut(parts, body);
  }

  // CONTRACT-P1 (E2E): POST/DELETE /trips/:id/days/:dayId/meals — раньше роута не
  // было, TripDetailPage ловил 405 и добавленный приём пищи не появлялся в списке.
  //
  // k1691 (хвост среза 4, 11.12.2026): тот же блок держит и пакетную засылку
  // `POST .../meals:batch` (ADR 19): пачка — это N блюд одним проходом, поэтому
  // отдельной ветки логики нет, как нет её и на бэкенде (addMeal = addMealsBatch(1)).
  // Длина 5 — иначе `DELETE .../meals/:mealId` (длина 6) перехватывался бы здесь
  // и все удаления отвечали бы 404 «Route not implemented».
  if (isMealsRoute(parts, method)) {
    return handleMealsRoutes(srv, method, path, parts, body);
  }

  // k3059 (§7а): PATCH /trips/:id/days/:dayId/meals/:mealId — перенос/порядок.
  // dayId в пути - исходный день, dayId в теле - целевой; id блюда сохраняется.
  if (parts.length === 6 && parts[2] === 'days' && parts[4] === 'meals' && method === 'PATCH') {
    const tripId = parts[1];
    const trip = findOwnTrip(tripId);
    if (!trip) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    const source = (trip.days || []).find(d => String(d.id) === String(parts[3]));
    if (!source) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip day ${parts[3]} not found` });
    const meal = (source.meals || []).find(m => String(m.id) === String(parts[5]));
    if (!meal) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Meal ${parts[5]} not found in this day/trip` });
    const target = (trip.days || []).find(d => String(d.id) === String(body?.dayId));
    if (!target) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip day ${body?.dayId} not found` });
    const position = Number(body?.position);
    if (!Number.isInteger(position) || position < 0) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'position must be >= 0' });
    }
    if (source !== target) {
      source.meals = (source.meals || []).filter(m => m !== meal);
      meal.tripDayId = target.id;
    }
    const rest = (target.meals || []).filter(m => m !== meal);
    rest.splice(Math.max(0, Math.min(position, rest.length)), 0, meal);
    rest.forEach((m, i) => { m.position = i; });
    target.meals = rest;
    if (source !== target) (source.meals || []).forEach((m, i) => { m.position = i; });
    trip.menuApproved = false;
    trip.shoppingApproved = false;
    return meal;
  }

  // PATCH /trips/:id/meals/:mealId — правка per-meal атрибутов (peopleOverride и т.п.);
  // composition пересчитывается при следующем GET (рецептурные строки масштабируются,
  // EXTRA-абсолюты фиксированы на приём — §3).
  if (parts.length === 4 && parts[2] === 'meals' && method === 'PATCH') {
    const tripId = parts[1];
    const trip = findOwnTrip(tripId);
    if (!trip) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    let meal: TripMeal | null = null;
    for (const d of trip.days || []) {
      const m = (d.meals || []).find(x => String(x.id) === String(parts[3]));
      if (m) meal = m;
    }
    if (!meal) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Meal ${parts[3]} not found in trip` });
    const beforePeople = meal.peopleOverride;
    const beforeType = meal.mealType;
    if (body?.peopleOverride != null) meal.peopleOverride = Number(body.peopleOverride);
    if (body?.mealType != null) meal.mealType = body.mealType;
    // k1702: повтор тех же значений (реплей) не правка — флаги не трогаем.
    if (meal.peopleOverride !== beforePeople || meal.mealType !== beforeType) {
      // B2: мутация приёма снимает утверждение меню.
      trip.menuApproved = false;
      // k1681: изменение состава/меню снимает и утверждение закупки
      trip.shoppingApproved = false;
    }
    return meal;
  }

  // ===== FORM-meal-composition-spec §4.2/§4.4: состав приёма (Модалка B) =====
  // GET/PUT /trips/:id/meals/:mealId/composition — mock-паритет с реальным бэкендом:
  // сервер считает ВСЁ масштабирование (§3: SCALE → people → EXCLUDE → EXTRA → SUBST).
  if (parts.length === 5 && parts[2] === 'meals' && parts[4] === 'composition') {
    return srv.handleMealComposition(method, parts[1], parts[3], body);
  }

  // FORM-meal-composition-spec §2.2: после batch PUT UI делает refetch summary (T6-пайплайн).
  // Mock-паритет: агрегируем composition-ответы всех приёмов похода в kcal/weight/cost.
  if (parts.length === 2 && parts[1] === 'summary' && method === 'GET') {
    const tripId = parts[0];
    const trip = findOwnTrip(tripId);
    if (!trip) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    let kcal = 0, weightGrams = 0, plannedCost = 0, mealCount = 0;
    for (const d of trip.days || []) {
      for (const m of d.meals || []) {
        try {
          const rec: Recipe | undefined = recipes.find(r => r.id === m.recipeId);
          if (!rec) continue;
          const comp = srv.buildCompositionResponse(trip, d, m, rec);
          kcal += comp.totals.kcal;
          weightGrams += comp.totals.weightGrams;
          plannedCost += comp.totals.plannedCost;
          mealCount++;
        } catch { /* приём без блюда — пропускаем */ }
      }
    }
    return {
      tripId,
      mealCount,
      kcalTotal: r2(kcal),
      weightGrams: r3(weightGrams),
      plannedCost: r2(plannedCost),
    };
  }

  // GET /trips — cleanup-п.8 (вариант A): список СРАЗУ с прогрессом карточек
  // (паритет backend TripService.getUserTrips → TripProgressService).
  // KB-34: только походы текущей сессии — как findByUserId на бэкенде.
  if (parts.length === 1 && method === 'GET') {
    return tripsWithProgress();
  }
  
  // PUT /trips/:id — U36 (список 26.10): полноценное редактирование похода.
  // Имя/заметки/люди — всегда; смена дат — с перегенерацией дней (план по дням
  // стирается, состав-правки похода снимаются). Backend-задача: снять запрет
  // «Cannot change trip dates» в TripService.updateTrip и повторить эту семантику.
  if (parts.length === 2 && method === 'PUT') {
    const tripId = parts[1];
    const trip = findOwnTrip(tripId);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    }
    const datesChanged =
      (body?.startDate != null && body.startDate !== trip.startDate) ||
      (body?.endDate != null && body.endDate !== trip.endDate);
    // k1681 (мок-паритет): смена дат или числа людей по умолчанию меняет состав
    // меню/закупки — как в TripService.updateTrip, снимаем оба утверждения.
    // Переименование и заметки флаги НЕ снимают.
    const peopleChanged = body?.defaultPeople != null
      && (Number(body.defaultPeople) || trip.defaultPeople) !== trip.defaultPeople;
    if (body?.name != null) trip.name = String(body.name);
    if (body?.notes !== undefined) trip.notes = body.notes == null ? undefined : String(body.notes);
    if (body?.defaultPeople != null) trip.defaultPeople = Number(body.defaultPeople) || trip.defaultPeople;
    if (datesChanged || peopleChanged) {
      trip.menuApproved = false;
      trip.shoppingApproved = false;
    }
    if (datesChanged) {
      trip.startDate = String(body.startDate ?? trip.startDate);
      trip.endDate = String(body.endDate ?? trip.endDate);
      // Fix-2 (п.1): стираются данные ТОЛЬКО дней, ушедших из диапазона.
      // Пересекающиеся дни сохраняются вместе с приёмами; новые даты добавляются.
      const oldDays: TripDay[] = trip.days || [];
      const removedDayIds = new Set(
        oldDays
          .filter(d => d.dayDate < trip.startDate || d.dayDate > trip.endDate)
          .map(d => d.id)
      );
      const kept = oldDays.filter(d => !removedDayIds.has(d.id));
      const keptDates = new Set(kept.map(d => d.dayDate));
      const start = new Date(`${trip.startDate}T00:00:00`);
      const end = new Date(`${trip.endDate}T00:00:00`);
      // seq — за максимальным числовым суффиксом существующих id (несколько PUT
      // подряд не должны давать коллизии 'd-<trip>-N')
      let seq = kept.reduce((mx: number, d: TripDay) => {
        const m = String(d.id).match(/-(\d+)$/);
        return m ? Math.max(mx, Number(m[1]) + 1) : mx;
      }, oldDays.length);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const iso = isoDay(d);
        if (!keptDates.has(iso)) {
          kept.push({ id: `d-${trip.id}-${seq++}`, tripId: trip.id, dayDate: iso, meals: [] });
        }
      }
      kept.sort((a, b) => a.dayDate.localeCompare(b.dayDate));
      trip.days = kept;
      // ручные позиции удалённых дней — стираются; походные (dayId=null) — живут
      if (removedDayIds.size > 0 && manualItems[trip.id]) {
        manualItems[trip.id] = manualItems[trip.id].filter(
          mi => mi.dayId == null || !removedDayIds.has(mi.dayId)
        );
      }
      // правки состава привязаны к РЕЦЕПТАМ похода (не к дням) — остаются,
      // пока жив хотя бы один приём; «воскрешения» удалённых дней больше нет.
    }
    return trip;
  }

  // U40 (список 26.10) / PLAN R3: ручные позиции закупки (продукты к дню/походу).
  // GET/POST /trips/:id/manual-items
  if (parts.length === 3 && parts[2] === 'manual-items' && (method === 'GET' || method === 'POST')) {
    const tripId = parts[1];
    const trip = findOwnTrip(tripId);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    }
    const list = manualItems[tripId] || (manualItems[tripId] = []);
    if (method === 'GET') return list;
    const ingredientId = body?.ingredientId == null ? null : String(body.ingredientId);
    const amount = Number(body?.amount);
    const product = ingredientId ? products.find(p => p.id === ingredientId) : null;
    if (!product) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Ingredient ${ingredientId} not found` });
    }
    if (!(amount > 0)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'amount must be > 0' });
    }
    const dayId = body?.dayId == null || body.dayId === '' ? null : String(body.dayId);
    if (dayId != null && !(trip.days || []).some(d => d.id === dayId)) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip day ${dayId} not found` });
    }
    // AGENTS §9 / Fix-2: ссылка «поход → продукт» указывает на trip-scoped копию,
    // если она есть (иначе id ручной позиции и id строки закупки не сольются в одну).
    const snap = products.find(
      x => x.tripId === tripId && String(x.snapshotOf ?? '') === String(product.id)
    );
    // k3059: новая строка встаёт в конец своей группы.
    const nextPosition = list
      .filter(x => (x.dayId ?? null) === dayId)
      .reduce((max, x) => Math.max(max, x.position ?? -1), -1) + 1;
    const created: MockManualItem = {
      id: `mi-${nextManualSeq()}`,
      tripId,
      dayId,
      ingredientId: snap ? snap.id : product.id,
      ingredientName: product.name,
      unit: product.unit,
      amount,
      note: body?.note ? String(body.note) : undefined,
      createdAt: new Date().toISOString(),
      position: nextPosition,
    };
    list.push(created);
    // B2: добавление продукта к дню/походу снимает утверждение меню.
    trip.menuApproved = false;
    // k1681: изменение состава/меню снимает и утверждение закупки
    trip.shoppingApproved = false;
    return created;
  }

  // k3059 (§7а): PATCH /trips/:id/manual-items/:itemId - перенос/порядок.
  // tripDayId = целевой день, null - на весь поход; группа перенумеровывается плотно.
  if (parts.length === 4 && parts[2] === 'manual-items' && method === 'PATCH') {
    const tripId = parts[1];
    const trip = ownTripOr404(tripId);
    const list = manualItems[tripId] || [];
    const item = list.find(x => String(x.id) === String(parts[3]));
    if (!item) throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Manual item ${parts[3]} not found` });
    const targetDayId = body?.tripDayId == null || body.tripDayId === '' ? null : String(body.tripDayId);
    if (targetDayId != null && !(trip.days || []).some(d => String(d.id) === targetDayId)) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip day ${targetDayId} not found` });
    }
    const position = Number(body?.position);
    if (!Number.isInteger(position) || position < 0) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'position must be >= 0' });
    }
    const previousDayId = item.dayId ?? null;
    item.dayId = targetDayId;
    const byPosition = (a: MockManualItem, b: MockManualItem) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER);
    const group = list.filter(x => x.id !== item.id && (x.dayId ?? null) === targetDayId).sort(byPosition);
    group.splice(Math.max(0, Math.min(position, group.length)), 0, item);
    group.forEach((x, i) => { x.position = i; });
    if (previousDayId !== targetDayId) {
      list.filter(x => (x.dayId ?? null) === previousDayId).sort(byPosition).forEach((x, i) => { x.position = i; });
    }
    trip.menuApproved = false;
    trip.shoppingApproved = false;
    return item;
  }

  // DELETE /trips/:id/manual-items/:itemId
  if (parts.length === 4 && parts[2] === 'manual-items' && method === 'DELETE') {
    const tripId = parts[1];
    // KB-34: чужой поход — 404 до всякой мутации (раньше роут поход не резолвил)
    ownTripOr404(tripId);
    const list = manualItems[tripId] || [];
    const idx = list.findIndex(x => x.id === parts[3]);
    if (idx === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Manual item ${parts[3]} not found` });
    }
    list.splice(idx, 1);
    // B2: удаление продукта из дня/похода снимает утверждение меню;
    // k1681: и утверждение закупки (состав закупки изменился).
    const trip = findOwnTrip(tripId);
    if (trip) {
      trip.menuApproved = false;
      trip.shoppingApproved = false;
    }
    return null;
  }

  // k1681: «правка количества» в ② — паритет с GET/PUT/DELETE
  // /api/v1/trips/{id}/amount-overrides[/{ingredientId}]. Храним на объекте
  // похода (как бэкенд в trip_amount_overrides): сброс — DELETE строки.
  if (parts.length === 3 && parts[2] === 'amount-overrides' && method === 'GET') {
    const trip = findOwnTrip(parts[1]);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${parts[1]} not found` });
    }
    const map = (trip as { amountOverrides?: Record<string, number> }).amountOverrides ?? {};
    return Object.entries(map).map(([ingredientId, amount]) => ({ ingredientId, amount }));
  }
  if (parts.length === 4 && parts[2] === 'amount-overrides' && (method === 'PUT' || method === 'DELETE')) {
    const trip = findOwnTrip(parts[1]);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${parts[1]} not found` });
    }
    const target = trip as { amountOverrides?: Record<string, number> };
    const ingredientId = String(parts[3]);
    if (method === 'DELETE') {
      const existed = target.amountOverrides?.[ingredientId] != null;
      if (target.amountOverrides) delete target.amountOverrides[ingredientId];
      // k1681: возврат к расчётному количеству меняет закупку — снимаем утверждение.
      if (existed && trip) trip.shoppingApproved = false;
      return null;
    }
    const amount = Number((body as { amount?: unknown } | null)?.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw mockError({ status: 400, title: 'Bad Request', message: 'Bad Request', detail: 'amount must be >= 0' });
    }
    const changed = target.amountOverrides?.[ingredientId] !== amount;
    target.amountOverrides = { ...(target.amountOverrides ?? {}), [ingredientId]: amount };
    // k1681: правка количества меняет закупку — утверждение снимается.
    if (changed && trip) trip.shoppingApproved = false;
    return { ingredientId, amount };
  }

  // k1679: «общая сумма чека» — паритет с PUT/DELETE /api/v1/trips/{id}/checks-grand.
  // Храним на объекте похода (как бэкенд в trips.checks_grand_total): GET похода
  // отдаёт поле, ui считает moneyTotals/readiness от него. PUT — 204 (null),
  // DELETE — 204 (null), не-владелец — 404. k1722: PUT 0 снимает сумму (как DELETE).
  if (parts.length === 3 && parts[2] === 'checks-grand' && (method === 'PUT' || method === 'DELETE')) {
    const trip = findOwnTrip(parts[1]);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${parts[1]} not found` });
    }
    if (method === 'DELETE') {
      (trip as { checksGrandTotal?: number | null }).checksGrandTotal = null;
      return null;
    }
    const amount = Number((body as { amount?: unknown } | null)?.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw mockError({ status: 400, title: 'Bad Request', message: 'Bad Request', detail: 'amount must be >= 0' });
    }
    // k1722: 0 = снять сумму (паритет с бэкендом), нулевой остаток не храним.
    (trip as { checksGrandTotal?: number | null }).checksGrandTotal = amount > 0 ? amount : null;
    return null;
  }

  // B3 (#9): toggle подтверждения закупки этапа ③ — паритет с
  // POST /api/v1/trips/{id}/shopping-approval. Отдельно от меню; до утверждения
  // меню — 409 (список покупок собирается из меню).
  if (parts.length === 3 && parts[2] === 'shopping-approval' && method === 'POST') {
    const trip = findOwnTrip(parts[1]);
    if (!trip) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${parts[1]} not found` });
    }
    if (!trip.shoppingApproved && !trip.menuApproved) {
      throw mockError({
        status: 409,
        title: 'Conflict',
        message: 'Conflict',
        detail: 'Cannot approve shopping before the menu is approved',
      });
    }
    trip.shoppingApproved = !trip.shoppingApproved;
    return trip;
  }

  // trip-workflow-redesign п.2/п.3: toggle утверждения меню ① — паритет с
  // POST /api/v1/trips/{id}/menu-approval (owner-only: findOwnTrip, иначе 404).
  if (parts.length === 3 && parts[2] === 'menu-approval' && method === 'POST') {
    const trip = findOwnTrip(parts[1]);
    if (!trip) {
      throw { status: 404, message: 'Not found', detail: `Trip ${parts[1]} not found` };
    }
    trip.menuApproved = !trip.menuApproved;
    return trip;
  }

  // GET /trips/:id
  if (parts.length === 2 && method === 'GET') {
    const tripId = parts[1];
    const trip = findOwnTrip(tripId);
    if (!trip) {
      throw { status: 404, message: 'Not found', detail: `Trip ${tripId} not found` };
    }
    return trip;
  }
  
  // V20: trip-scoped копии блюд похода (паритет с GET /api/v1/trips/{id}/recipes)
  if (parts.length === 3 && parts[2] === 'recipes' && method === 'GET') {
    const tripId = parts[1];
    if (!findOwnTrip(tripId)) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Trip ${tripId} not found` });
    }
    return recipes
      .filter(r => r.tripId === tripId)
      .map(r => srv.recipeToResponse(r));
  }
}
