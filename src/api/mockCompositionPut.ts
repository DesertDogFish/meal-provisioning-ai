/**
 * Атомарный диф-коммит желаемого состава приёма (паритет с
 * MealCompositionService.putComposition). Вынесено из `mockComposition.ts` (k757).
 */
import type { MockSubstitution } from './mockState';
import { nextSubstitutionSeq, nextRemovedSeq, products, substitutions, removedItems, allTripEdits, editRecipeKey, editIngredientKey } from './mockState';
import { mockError } from './mockCatalog';
import type { CompositionDay, CompositionMeal, CompositionPutItem, CompositionPutRequest, CompositionPutSubstitution, CompositionRecipe } from './mockCompositionTypes';

  /** Атомарный диф-коммит желаемого состояния (паритет с MealCompositionService.putComposition). */

export function applyCompositionPutImpl(tripId: string, day: CompositionDay | null, meal: CompositionMeal, recipe: CompositionRecipe, rawBody?: unknown): void {
  const body = rawBody as CompositionPutRequest | undefined;
  const items: CompositionPutItem[] = body?.items ?? [];
  if (!Array.isArray(body?.items)) throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'items are required' });

  // Валидации спеки §4.2: state/amount/ratio > 0, дубли ingredientId → 400
  const seen = new Set<string>();
  for (const it of items) {
    const st = String(it.state ?? '');
    if (!['RECIPE', 'SCALED', 'EXTRA', 'EXCLUDED'].includes(st)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: `Unknown state: ${st}` });
    }
    if (st === 'EXTRA' && !(Number(it.amount) > 0)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'EXTRA requires amount > 0' });
    }
    if (st === 'SCALED' && !(Number(it.ratio) > 0)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'SCALED requires ratio > 0' });
    }
    const key = String(it.ingredientId);
    if (seen.has(key)) throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: `Duplicate ingredientId: ${key}` });
    seen.add(key);
  }
  const subs: CompositionPutSubstitution[] = body?.substitutions ?? [];
  const subSeen = new Set<string>();
  for (const s of subs) {
    if (String(s.fromIngredientId) === String(s.toIngredientId)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'From and to ingredients must be different' });
    }
    if (s.ratio != null && !(Number(s.ratio) > 0)) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: 'substitution ratio must be > 0' });
    }
    if (subSeen.has(String(s.fromIngredientId))) {
      throw mockError({ status: 400, title: 'Bad request', message: 'Bad request', detail: `Duplicate substitution from: ${s.fromIngredientId}` });
    }
    subSeen.add(String(s.fromIngredientId));
  }
  for (const id of [...seen, ...subs.flatMap(s => [String(s.fromIngredientId), String(s.toIngredientId)])]) {
    if (!products.find(p => p.id === id)) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Ingredient not found: ${id}` });
    }
  }

  const list = substitutions[tripId] || (substitutions[tripId] = []);
  // Ключ правок — базовый id рецепта: composition-эндпоинт резолвит приёмы и по
  // каталожным ('rec1'), и по trip-scoped копиям ('rec1::ttrip1'); правки одного
  // рецепта должны находиться независимо от формы id (паритет с editRecipeKey).
  const recipeId = editRecipeKey(recipe.id);
  // Область PUT — ВСЕ composition-правки этого рецепта (по всем приёмам), а не
  // только текущего приёма: состав рецепта — единый набор правок для всех его
  // экземпляров в походе (паритет с бэкендом, где TripIngredientSubstitution
  // хранится per-trip+recipe). Фильтр по mealId ломал идемпотентность batch PUT
  // (тесты 4/5: cleanup-циклы и удаление старых SUBST не видели правки,
  // записанные с другим mealId).
  const editsOf = () => allTripEdits(tripId).filter(s => editRecipeKey(s.recipeId) === recipeId);
  const removeEdit = (s: MockSubstitution) => {
    substitutions[tripId] = (substitutions[tripId] || []).filter(x => x.id !== s.id);
    removedItems[tripId] = (removedItems[tripId] || []).filter(x => x.id !== s.id);
  };

  const keepScaled = new Set<string>();
  const keepExtra = new Set<string>();
  const keepExcluded = new Set<string>();

  // Desired-набор замен собираем ДО основного цикла. §3: если позиция уже
  // имеет живую SCALE-правка (from===to) и PUT добавляет замену этого же from
  // на другой to — это ПЕРЕНОС масштабированного количества на to, а не снятие
  // SCALE: desired-строка такого from остаётся SCALED (см. liveScaleFroms ниже),
  // SCALE-правка сохраняется, replacement переносит derived×ratio на to.
  type DesiredSub = { from: string; to: string; ratio: number };
  const desiredMap = new Map<string, DesiredSub>();
  const takenTos = new Set<string>();
  for (const dto of subs) {
    const from = editIngredientKey(String(dto.fromIngredientId));
    const to = editIngredientKey(String(dto.toIngredientId));
    if (desiredMap.has(from)) continue; // дубль from → 400 в валидации; на всякий случай первая wins
    if (takenTos.has(to)) continue; // to уже занят другой заменой
    takenTos.add(to);
    desiredMap.set(from, { from, to, ratio: Number(dto.ratio ?? 1) || 1 });
  }
  // Живые SCALE-правки (снимок ДО любых удалений этого PUT):
  const liveScaleFroms = new Set<string>(
    editsOf()
      .filter(s => s.scale === true && s.fromIngredientId != null &&
        String(s.fromIngredientId) === String(s.toIngredientId))
      .map(s => editIngredientKey(String(s.fromIngredientId))),
  );
  // §3: замена от масштабированной позиции НЕ должна попадать в cleanup-сканы,
  // снимающие SCALE (from===to) «замещаемых» позиций — иначе потеряем переносимое
  // количество (0,2 → 0,1). Выносим такие замены из desiredMap в substFromScaled:
  // их SUBST-правка upsert'ится отдельно (keptFroms/substFromScaled ниже).
  const substFromScaled = new Map<string, DesiredSub>();
  for (const [from, d] of [...desiredMap.entries()]) {
    if (liveScaleFroms.has(from)) {
      desiredMap.delete(from);
      substFromScaled.set(from, d);
    }
  }
  const desiredSubs = [...desiredMap.values()];

  // УДАЛЕНИЕ старых правок выполняем ДО записи новых: иначе freshly-pushed
  // SCALE/SUBST-правки этого же PUT попадают в cleanup-скан и удаляются
  // (keep*-множества заполняются только ниже). Идемпотентность batch PUT
  // при этом сохраняется: повтор тела upsert'ит существующие правки.
  const isSubstEdit = (s: MockSubstitution) =>
    !s.added && !s.removed && s.fromIngredientId != null && s.toIngredientId != null &&
    String(s.fromIngredientId) !== String(s.toIngredientId);
  for (const s of editsOf()) {
    const from = s.fromIngredientId == null ? null : String(s.fromIngredientId);
    const to = s.toIngredientId == null ? null : String(s.toIngredientId);
    const fromKey = from == null ? null : editIngredientKey(from);
    const toKey = to == null ? null : editIngredientKey(to);
    if (s.added || from == null) {
      if (toKey != null && !desiredMap.has(toKey) && !(subs.length === 0)) {
        // EXTRA-правка останется живой только если её to снова придёт как EXTRA
        // в основном цикле ниже — здесь ещё не знаем; см. keepExtra-проход после.
      }
    } else if (from === to) {
      // §3 carry-over: SCALE замещаемой позиции НЕ снимается — замена переносит
      // масштабированное количество на to. Снятие живёт в substFromScaled-логике,
      // а «полная очистка» ниже сохранит её через keepScaled (см. основной цикл).
      if (!substFromScaled.has(fromKey!)) {
        // SCALE: снимаем, если позиция замещается (substTarget) или более не SCALED
        const substTarget = desiredMap.get(fromKey!);
        if ((substTarget && substTarget.to !== fromKey)) removeEdit(s);
      }
    } else if (isSubstEdit(s)) {
      // §3: замена от live-SCALE позиции живёт в substFromScaled — она сохраняется,
      // только если её to снова приходит как SCALED-строка в ТЕЛЕ этого PUT
      // (carry-over из live SCALE). Иначе desired для неё нет — снимаем.
      const inBody = toKey != null && items.some(itx =>
        String(itx.ingredientId) === toKey && String(itx.state ?? '') === 'SCALED');
      const target = toKey == null ? undefined : (desiredMap.get(fromKey!) ?? (inBody ? substFromScaled.get(fromKey!) : undefined));
      if (!target || target.to !== toKey) removeEdit(s); // изменённый/снятый SUBST
    } else if (s.removed || to == null) {
      // EXCLUDE: снимаем, если позиция больше не исключена (решает основной цикл)
    }
  }
  // Дедуп SUBST по from (§4.2): одна активная замена на from; лишние снимаем.
  const seenSubFrom = new Set<string>();
  for (const s of editsOf().filter(x => isSubstEdit(x))) {
    const fk = editIngredientKey(String(s.fromIngredientId));
    if (seenSubFrom.has(fk)) removeEdit(s);
    else seenSubFrom.add(fk);
  }
  // Второй проход cleanup для EXTRA/EXCLUDED/SCALE без замены — после основного
  // цикла, по keep*-множествам (см. ниже). Здесь только предварительная чистка
  // дублей SUBST и конфликтующих SCALE.

  // §3: liveScaleFroms/desiredMap уже вычислены выше (до cleanup-скана).
  for (const src of items) {
    let it = { ...src }; // копия: допускаем нормализацию state ниже (RECIPE→SCALED при переносе замены)
    const ingId = String(it.ingredientId);
    let st = String(it.state);
    if (st === 'RECIPE' && liveScaleFroms.has(editIngredientKey(ingId)) && substFromScaled.has(editIngredientKey(ingId))) {
      // извлечение scale-ratio из живой SCALE-правки для сохранения SCALED-строки
      const sc = editsOf().find(s => s.scale === true && s.fromIngredientId != null &&
        String(s.fromIngredientId) === String(s.toIngredientId) &&
        editIngredientKey(String(s.fromIngredientId)) === editIngredientKey(ingId));
      if (sc) { it = { ...it, state: 'SCALED', ratio: sc.ratio }; st = 'SCALED'; }
    }
    // §3 carry-over: если позиция в теле PUT явно SCALED и при этом заменяется
    // (substFromScaled), нормализуем её к SCALED — иначе cleanup ниже ошибочно
    // снимет живую SCALE-правка (keepScaled не заполнится для этого from).
    if (st === 'SCALED' && substFromScaled.has(editIngredientKey(ingId))) {
      keepScaled.add(editIngredientKey(ingId));
    }
    if (st === 'SCALED') {
      const ingKey = editIngredientKey(ingId); // правки храним под каталожным id (composition-расчёты идут по базовому рецепту)
      // §3: если этот же from заменяется на другой to — SCALE-правка НЕ нужна
      // (замена сама перенесёт масштабированное количество на to), и её запись
      // здесь создала бы конфликтующий дубль. Такой from остаётся RECIPE-строкой,
      // которую цикл замен обнулит после переноса.
      const substTarget = desiredMap.get(ingKey);
      if (substTarget && substTarget.to !== ingKey) continue;
      keepScaled.add(ingKey);
      const ex = editsOf().find(s => !s.added && s.fromIngredientId != null && s.toIngredientId == null && editIngredientKey(s.fromIngredientId) === ingKey);
      if (ex) removeEdit(ex); // SCALED поверх EXCLUDED снимает исключение
      const existing = editsOf().find(s => s.fromIngredientId != null && editIngredientKey(s.fromIngredientId) === ingKey && editIngredientKey(s.toIngredientId) === ingKey);
      if (existing) existing.ratio = Number(it.ratio);
      else list.push({
        id: `sub-${nextSubstitutionSeq()}`, recipeId, fromIngredientId: ingKey, toIngredientId: ingKey,
        amountPerServing: 0, ratio: Number(it.ratio), added: false, removed: false, scale: true,
        mealId: String(meal.id), comment: 'SCALE via composition',
      });
    } else if (st === 'EXTRA') {
      keepExtra.add(editIngredientKey(ingId));
      // §3: EXTRA — абсолют на приём. Храним его напрямую (absoluteAmount) +
      // per-serving-фолбэк для конвейера закупки; прямой absolute round-trip
      // без дрейфа округления при смене people (0,25 → 0,25, а не 0,25/6×6=0,252).
      const abs = Number(it.amount);
      // V21-паритет с реальным бэкендом: amount_per_serving added-строки хранит
      // АБСОЛЮТ на приём (без деления на people — SummaryService не масштабирует
      // absolute-строки). absoluteAmount сохранён как страховка для legacy-читателей.
      // Целевой id правки — КАТАЛОЖНЫЙ ингредиент ('ing8'), а не trip-scoped снепшот
      // ('ing8::ttrip1'): composition резолвит расчёты по базовому рецепту (паритет с бэкендом).
      const targetId = editIngredientKey(ingId);
      const existing = editsOf().find(s => (s.added || s.fromIngredientId == null) && String(s.toIngredientId) === targetId);
      if (existing) { existing.absoluteAmount = abs; existing.amountPerServing = abs; }
      else list.push({
        id: `sub-${nextSubstitutionSeq()}`, recipeId, fromIngredientId: null, toIngredientId: targetId,
        amountPerServing: abs, absoluteAmount: abs, ratio: 1, added: true, removed: false,
        mealId: String(meal.id), comment: 'EXTRA via composition',
      });
    } else if (st === 'EXCLUDED') {
      keepExcluded.add(editIngredientKey(ingId));
      const ingKey = editIngredientKey(ingId);
      const has = editsOf().some(s => s.removed || (s.fromIngredientId != null && s.toIngredientId == null && editIngredientKey(s.fromIngredientId) === ingKey));
      if (!has) {
        const created: MockSubstitution = {
          id: `rmv-${nextRemovedSeq()}`, recipeId, fromIngredientId: ingKey, toIngredientId: null,
          amountPerServing: 0, ratio: 1, added: false, removed: true,
          mealId: String(meal.id), comment: 'EXCLUDE via composition',
        };
        (removedItems[tripId] || (removedItems[tripId] = [])).push(created);
      }
    }
  }
  // Снимаем правки, которых нет в desired-состоянии (state=RECIPE или позиция исчезла)
  for (const s of editsOf()) {
    const from = s.fromIngredientId == null ? null : String(s.fromIngredientId);
    const to = s.toIngredientId == null ? null : String(s.toIngredientId);
    const fromKey = from == null ? null : editIngredientKey(from);
    const toKey = to == null ? null : editIngredientKey(to);
    if (s.added || from == null) {
      if (toKey != null && !keepExtra.has(toKey)) removeEdit(s);
    } else if (s.removed || to == null) {
      if (fromKey != null && !keepExcluded.has(fromKey)) removeEdit(s);
    } else if (from === to) {
      if (fromKey != null && !keepScaled.has(fromKey)) removeEdit(s);
    }
  }
  // Замены: полная замена набора from→to. Desired-набор собран выше (до
  // основного цикла). Если два from идут на один to — первая замена
  // выигрывает, вторая игнорируется (§4.2).
  const isSubst = (s: MockSubstitution) =>
    !s.added && !s.removed && s.fromIngredientId != null && s.toIngredientId != null &&
    String(s.fromIngredientId) !== String(s.toIngredientId);
  // §3: desiredMap уже НЕ содержит замен от позиций с live SCALE (они вынесены
  // в substFromScaled), поэтому SCALE-правки в основном cleanup не снимаются.
  const keptFroms = new Set<string>();
  for (const s of editsOf().filter(x => isSubst(x))) {
    const sFrom = editIngredientKey(String(s.fromIngredientId));
    const sTo = s.toIngredientId == null ? null : editIngredientKey(String(s.toIngredientId));
    const target = sTo == null ? undefined : desiredMap.get(sFrom);
    if (target && target.to === sTo && !keptFroms.has(sFrom)) {
      keptFroms.add(sFrom); // upsert: существующая правка уже соответствует desired
      continue;
    }
    removeEdit(s);
  }
  // Замена ОТ масштабированной позиции: сама SCALE-правка остаётся живой
  // (её from обнуляется в build через replacements), а SUBST from→to записывается
  // upsert'ом — при идемпотентном повторе существующая идентичная правка сохраняется.
  for (const d of [...desiredSubs, ...substFromScaled.values()]) {
    if (keptFroms.has(d.from)) continue;
    list.push({
      id: `sub-${nextSubstitutionSeq()}`, recipeId,
      fromIngredientId: d.from, toIngredientId: d.to,
      amountPerServing: 0, ratio: d.ratio, added: false, removed: false,
      mealId: String(meal.id), comment: 'SUBST via composition',
    });
  }
}
