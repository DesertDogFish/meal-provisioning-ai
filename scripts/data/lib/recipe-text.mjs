/**
 * Общие инструменты построения текстов рецептов (recipe-instructions-seed).
 *
 * Единица данных везде одна — { n: имя продукта, v: количество, u: 'KG'|'L'|'PCS'|'PACK' }.
 * Ни один текст не собирается «одним шаблоном на всё»: каждое семейство блюд
 * (каша, суп, макароны, бутерброд, напиток …) описывается в своём сборщике
 * (scripts/data/recipe-text-*.mjs) и опирается только на состав блюда.
 */

const KG_PER_CUP = 0.25;

/** «2 порции», «1 порция», «5 порций» — согласование числа. */
export function plur(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export function portions(r) {
  const s = Math.max(1, Number(r.baseServings) || 1);
  // «на 1 порция» — неверное согласование; после «на» нужен винительный падеж.
  return s === 1 ? '1 порцию' : s + ' ' + plur(s, 'порция', 'порции', 'порций');
}

/** Литр/литров с одним знаком, если нужно. */
export function liters(value) {
  const rounded = Math.round(value * 10) / 10;
  return String(rounded).replace('.', ',') + ' л';
}

/** «1,3 л» / «250 мл» / «0,2 л» по объёму в литрах. */
export function volume(value) {
  if (!(value > 0)) return '';
  if (value < 1) return Math.round(value * 1000) + ' мл';
  return liters(value);
}

/** «120 г» / «1 кг 200 г». */
export function weight(value) {
  if (!(value > 0)) return '';
  if (value < 1) return Math.round(value * 1000) + ' г';
  const g = Math.round(value * 1000);
  const kg = Math.floor(g / 1000);
  const rest = g - kg * 1000;
  return rest === 0 ? kg + ' кг' : kg + ' кг ' + rest + ' г';
}

/** Округление до 10 г вниз для «с горкой / без». */
function gramsRounded(value) {
  const g = Math.max(5, Math.round((value * 1000) / 10) * 10);
  return g < 100 ? g + ' г' : weight(g / 1000);
}

/** Количество продукта в человекочитаемом виде (по единице измерения). */
export function amount(item) {
  if (!item) return '';
  if (item.u === 'KG') return weight(item.v);
  if (item.u === 'L') return volume(item.v);
  if (item.u === 'PCS') return (Math.round(item.v * 100) / 100).toString().replace('.', ',') + ' шт';
  if (item.u === 'PACK') return (Math.round(item.v * 100) / 100).toString().replace('.', ',') + ' уп';
  return String(item.v);
}

/** Сыпучий продукт: крупа читается «180 г», вода — «450 мл». */
export function g(item) {
  if (!item) return '';
  if (item.u === 'KG') return weight(item.v);
  // Штучный товар (кубик, пакет, банка): «1 шт», а не «10 г» — иначе в тексте
  // появляется вес фасовки вместо количества.
  if (item.u === 'PCS' || item.u === 'PACK') return amount(item);
  return amount(item);
}

/** Сколько «стаканов» воды (250 мл) в объёме: 0,45 л → 1,8. */
export function cups(litres) {
  return (Math.round((litres / KG_PER_CUP) * 10) / 10).toString().replace('.', ',');
}

/**
 * Русские формы для крупы: «70 г булгура», а не «70 г булгур».
 * Ключ — как называется крупа в конкретном блюде (grain.label), форма — для
 * родительного падежа после количества.
 */
const GRAIN_FORMS = {
  'гречку': 'гречки',
  'рис': 'риса',
  'перловку': 'перловки',
  'пшено': 'пшена',
  'булгур': 'булгура',
  'кускус': 'кускуса',
  'ячневую крупу': 'ячневой крупы',
  'овсяные хлопья': 'овсяных хлопьев',
  'макароны': 'макарон',
  'спагетти': 'спагетти',
  'лапшу': 'лапши',
  'рис в варочном пакетике': 'риса в варочном пакетике',
};

/** Родительный падеж названия крупы для фразы «N г …». */
export function grainGen(label) {
  return GRAIN_FORMS[label] || label;
}

/**
 * Названия продуктов приходят с фасовкой и без «ё» («Тушенка говяжья 325 г»).
 * Фасовка — служебная часть: в тексте рецепта её заменяет количество из состава.
 */
const NAME_FIXES = [
  [/\s*\d+\s*(г|мл|л|кг)\s*$/i, ''],
  [/\s*\(\d+\s*г\)$/i, ''],
  [/\s*\(пучок[^)]*\)$/i, ''],
];

export function cleanName(name) {
  let out = String(name || '');
  for (const [re, rep] of NAME_FIXES) out = out.replace(re, rep);
  return out.trim();
}

/**
 * Название продукта для текста: без фасовки, без кавычек-артикулов,
 * в родительном падеже не нужно — фраза строится как «Тушёнки (…):».
 * accent — восстановить «ё» у самых частых продуктов каталога.
 */
export function ingredientLabel(item) {
  const name = cleanName(item && item.n ? item.n : '');
  return name
    .replace(/Тушенка/gi, 'Тушёнка')
    .replace(/тушенка/gi, 'тушёнка')
    .replace(/тушёнкой/gi, 'тушёнкой')
    .replace(/\bгречневая\b/gi, 'гречневая')
    .replace(/\.$/, '');
}

/**
 * Название продукта в косвенном падеже для фразы «откройте … (0,5 шт)».
 * В русском после глагола нужен винительный падеж: «тушёнку», а не «тушёнка».
 * Полноценная морфология здесь не нужна — покрываем продукты, которые реально
 * встречаются в консервах и упаковках каталога.
 */
const ACCUSATIVE = [
  [/^(тушёнка|тушенка),?\s*(говяжья|свиная|куриная)(.*)$/i, (m) => m[1].toLowerCase() + ' ' + m[2] + m[3]],
];
export function ingredientAcc(item) {
  const label = ingredientLabel(item).toLowerCase();
  // «тушёнку говяжья» неверно: сохраняем смысл сорта, но уводим его в
  // родительный падеж, который читается правильно в любом контексте.
  const m = /^(тушёнка|тушенка)\s+(говяжья|свиная|куриная|индейки)?\s*(.*)$/.exec(label);
  if (m) {
    // Сорт уводим в родительный падеж: «тушёнку говяжью» требует винительного
    // для обоих слов, и согласование там ломается. «Тушёнку из говядины» — верно.
    const sort = m[2] ? m[2].replace(/говяжья/, 'говядины').replace(/свиная/, 'свинины').replace(/куриная/, 'курицы').replace(/индейки/, 'индейки') : '';
    return sort ? 'тушёнку из ' + sort : 'тушёнку';
  }
  if (/^сгущёнка/.test(label)) return label.replace('сгущёнка', 'сгущёнку');
  if (/^фасоль/.test(label)) return label.replace('фасоль', 'фасоль');
  return label;
}

/** Список продуктов «а, б и в». */
export function joinRu(list, sep = ', ', last = ' и ') {
  const parts = list.filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return parts.slice(0, -1).join(sep) + last + parts[parts.length - 1];
}

/** С большой буквы. */
export function cap(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** Хвост рецепта: одна практическая ремарка, а не «приятного аппетита». */
export function note(text) {
  return text ? ' ' + text : '';
}

/**
 * Состав блюда из API приходит как {ingredientName, amount, unit, unitLabel,
 * packSize, pieceWeightG}: плоский DTO без привычных имени/единицы. Всё
 * построение текста работает с одним видом {n, v, u}, поэтому нормализация
 * живёт здесь — иначе каждый сборщик повторял бы её по-своему.
 */
export function ingredients(r) {
  return (r.ingredients || []).map((i) => ({
    n: String(i.ingredientName ?? i.n ?? ''),
    v: Number(i.amount ?? i.v ?? 0),
    u: String(i.unit ?? i.u ?? 'KG'),
    pieceWeightG: i.pieceWeightG ?? null,
  }));
}

/**
 * Ищем продукт по регулярному выражению по имени (имя в ответе API содержит
 * фасовку: «Тушенка говяжья 325 г»).
 */
export function find(r, re) {
  return ingredients(r).find((i) => re.test(i.n)) || null;
}
export function findAll(r, re) {
  return ingredients(r).filter((i) => re.test(i.n));
}
export function has(r, re) {
  return Boolean(find(r, re));
}
/** Масса продукта в граммах (0, если продукта нет). */
export function grams(r, re) {
  const it = find(r, re);
  return it ? Math.round(it.v * 1000) : 0;
}
