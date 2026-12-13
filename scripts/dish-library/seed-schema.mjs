/**
 * k2112 (подзадача 4): формат JSON-сида блюда и валидатор.
 * Рецепт: точный состав, шаги БЕЗ чисел, сложность 1..10, признак походного.
 */

export const UNITS = ['g', 'kg', 'ml', 'l', 'шт', 'ст.л.', 'ч.л.', 'стакан', 'щепотка'];

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isPositiveNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isInt = (v) => Number.isInteger(v);
export const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');

/** Ошибки одного рецепта: [] = годится. catalog - Set нормализованных имён продуктов. */
export function validateRecipe(recipe, catalog) {
  const errors = [];
  const at = (field, msg) => errors.push(field + ': ' + msg);
  // k2140: запрет чисел касался количеств на человека; время и температуру процесса
  // в шагах разрешаем (словом или числом): «180 °C», «20 минут», «2 ч».
  const PROCESS_PARAMS = /(\d+(?:[.,]\d+)?)\s*(?:°\s*C|°C|градус(?:ов|а)?|мин(?:ут[аы]?)?|ч(?:ас(?:а|ов)?)?|сек(?:унд[аы]?)?)/gi;
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return ['seed: ожидается объект рецепта'];

  if (!isNonEmptyString(recipe.name)) at('name', 'обязательное непустое имя');
  if (!isNonEmptyString(recipe.cuisine)) at('cuisine', 'обязательная кухня');
  if (!isNonEmptyString(recipe.category)) at('category', 'обязательная категория');
  if (!isInt(recipe.complexity) || recipe.complexity < 1 || recipe.complexity > 10) at('complexity', 'целое 1..10');
  if (typeof recipe.isTrip !== 'boolean') at('isTrip', 'boolean');
  if (!isInt(recipe.servings) || recipe.servings < 1) at('servings', 'целое ≥ 1');
  if (!isInt(recipe.cookMinutes) || recipe.cookMinutes < 0) at('cookMinutes', 'целое ≥ 0');

  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
    at('ingredients', 'непустой массив');
  } else {
    const seen = new Map();
    recipe.ingredients.forEach((ing, i) => {
      const p = 'ingredients[' + i + ']';
      if (!ing || typeof ing !== 'object') { at(p, 'ожидается объект'); return; }
      if (!isNonEmptyString(ing.product)) at(p + '.product', 'непустое имя продукта');
      else if (!catalog.has(norm(ing.product))) at(p + '.product', '«' + ing.product + '» нет в каталоге');
      if (!isPositiveNumber(ing.qty)) at(p + '.qty', 'положительное число');
      if (!isNonEmptyString(ing.unit) || !UNITS.includes(ing.unit)) at(p + '.unit', 'одна из: ' + UNITS.join(', '));
      const key = norm(ing.product) + '|' + ing.unit;
      if (seen.has(key)) at(p, 'дубль ингредиента (' + ing.product + ', ' + ing.unit + ') — строки ' + (seen.get(key) + 1) + ' и ' + (i + 1));
      else seen.set(key, i);
    });
  }

  if (!Array.isArray(recipe.steps) || recipe.steps.length === 0) {
    at('steps', 'непустой массив');
  } else {
    recipe.steps.forEach((step, i) => {
      if (!isNonEmptyString(step)) at('steps[' + i + ']', 'непустой текст шага');
      else if (/[0-9]/.test(step.replace(PROCESS_PARAMS, ''))) at('steps[' + i + ']', 'в шаге число: количества только в ингредиентах (время и температуру можно)');
    });
  }
  return errors;
}

/** Ошибки всего сида (массив рецептов или { recipes: [...] }) + дубли имён. */
export function validateSeed(seed, catalogNames) {
  const catalog = new Set((catalogNames ?? []).map(norm));
  const list = Array.isArray(seed) ? seed : seed && Array.isArray(seed.recipes) ? seed.recipes : null;
  if (!list) return ['seed: ожидается массив рецептов или { recipes: [...] }'];
  const errors = [];
  const names = new Map();
  list.forEach((recipe, i) => {
    for (const e of validateRecipe(recipe, catalog)) errors.push('recipes[' + i + '] ' + e);
    const n = norm(recipe?.name ?? '');
    if (!n) return;
    if (names.has(n)) errors.push('recipes[' + i + '] name: дубль «' + recipe.name + '» (уже в recipes[' + names.get(n) + '])');
    else names.set(n, i);
  });
  return errors;
}
