/**
 * Сборка текстов для всего списка блюд: выбор семейства и нумерация пунктов.
 *
 * Нумерация — «1. …» в начале строки, как у уже заполненных блюд каталога
 * (payload инструкций — один TEXT-блок, переводы строк значимы).
 */
import { familyOf } from './recipe-families.mjs';
import { problemsOf, textLength } from './recipe-format.mjs';
import { buildDrink, buildPastry, buildSnack } from './recipe-text-extra.mjs';
import { buildEggs, buildHotdish, buildPorridge } from './recipe-text-hot.mjs';
import { buildSalad, buildSandwich, buildSoup, buildWrap } from './recipe-text-meals.mjs';

const BUILDERS = {
  soup: buildSoup,
  drink: buildDrink,
  porridge: buildPorridge,
  eggs: buildEggs,
  sandwich: buildSandwich,
  wrap: buildWrap,
  pastry: buildPastry,
  salad: buildSalad,
  hotdish: buildHotdish,
  snack: buildSnack,
};

/** Шаг-строка без номера → «N. Шаг». Пустые шаги отбрасываются. */
function numbered(steps) {
  return steps
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .map((s, idx) => idx + 1 + '. ' + s)
    .join('\n');
}

/**
 * Собрать текст и описание для одного блюда.
 * Возвращает { id, name, family, instructions, description }.
 */
export function buildOne(r) {
  const family = familyOf(r);
  const builder = BUILDERS[family] || buildHotdish;
  let out = builder(r);
  let instructions = numbered(out.instructions);
  let issues = problemsOf(instructions);
  // Если сборщик не уложился в границы (обычно — незнакомый состав), пробуем
  // самое универсальное семейство: горячее блюдо на котелке. Для перекусов,
  // напитков и бутербродов это НЕЛЬЗЯ: готовый батончик не «тушат под крышкой»,
  // и такой фолбэк давал бы правдоподобно выглядящий, но ложный текст.
  const SAFE_FALLBACK = new Set(['hotdish', 'porridge', 'soup', 'pastry']);
  if (issues.length > 0 && builder !== buildHotdish && SAFE_FALLBACK.has(family)) {
    const alt = buildHotdish(r);
    const altText = numbered(alt.instructions);
    if (problemsOf(altText).length < issues.length) {
      out = alt;
      instructions = altText;
      issues = problemsOf(altText);
    }
  }
  return {
    id: String(r.id),
    name: r.name,
    family,
    instructions,
    description: out.description,
    issues,
  };
}

/** Собрать тексты для списка блюд. */
export function buildAll(recipes) {
  return recipes.map(buildOne);
}

/** Сводка по семействам и список нарушений границ. */
export function averageLength(built) {
  const byFamily = {};
  const problems = [];
  for (const b of built) {
    const key = b.family;
    byFamily[key] = byFamily[key] || { count: 0, chars: 0 };
    byFamily[key].count += 1;
    byFamily[key].chars += textLength(b.instructions);
    if (b.issues.length > 0) {
      problems.push({ id: b.id, name: b.name, length: textLength(b.instructions), issues: b.issues });
    }
  }
  for (const key of Object.keys(byFamily)) {
    byFamily[key].avg = Math.round(byFamily[key].chars / byFamily[key].count);
    delete byFamily[key].chars;
  }
  return { byFamily, problems };
}
