/**
 * k1317 (гейт паритета v2): чистые функции сравнения макета и приложения.
 *
 * Здесь НЕТ браузера и файлов: на вход идут записи, собранные `full-diff.mjs`
 * (или фикстуры в `parity.test.mjs`), на выходе — расхождения/провалы.
 * Сравнитель принимает МАССИВЫ записей, поэтому «элемента нет» и «наложение»
 * проверяются на фикстурах без запуска Playwright.
 */

export const DEFAULT_PROPS = ['box', 'font', 'pad', 'radius', 'color', 'bg', 'border'];
export const ALL_PROPS = [...DEFAULT_PROPS, 'width', 'height', 'placeholder', 'bgImage', 'opacity', 'maxWidth', 'margin', 'gap'];
export const TOL = 1;

/* ------------------------------------------------------------------ значения */

/** Цвет → канон: `rgba(10, 20, 30, .5)` и `rgba(10,20,30,0.5)` равны, `transparent` — единый. */
export function normColor(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw || raw === 'transparent' || raw === 'none') return 'transparent';
  // Chromium отдаёт color(srgb …) для color-mix()/относительных цветов — приводим к rgba.
  const srgb = raw.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
  if (srgb) {
    const [r, g, b] = [srgb[1], srgb[2], srgb[3]].map((v) => Math.round(Number(v) * 255));
    const a = srgb[4] === undefined ? 1 : Number(srgb[4]);
    if (!(a > 0)) return 'transparent';
    return `rgba(${r},${g},${b},${+a.toFixed(3)})`;
  }
  const s = raw.replace(/\s+/g, '');
  const m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(',').map((x) => Number(x));
    const [r, g, b] = parts;
    const a = parts.length > 3 ? parts[3] : 1;
    if (!(a > 0)) return 'transparent';
    return `rgba(${r},${g},${b},${+a.toFixed(3)})`;
  }
  return s;
}

/** `background-image` → канон: пути url() сводятся к имени файла, пробелы/цвета — к норме. */
export function normBgImage(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw === 'none') return 'none';
  return raw
    .replace(/url\((['"]?)([^'")]+)\1\)/gi, (_m, _q, url) => `url(${String(url).split(/[\\/]/).pop()})`)
    .replace(/rgba?\([^)]*\)/gi, (c) => normColor(c))
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .toLowerCase();
}

/** Число пикселей из `12px` / `0.5em` (null, если не число). */
export function pxNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const n = parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Шрифт одинаков: размер в допуске и тот же вес. */
export function sameFont(a, b, tol = TOL) {
  if (!a || !b) return false;
  const sizeA = pxNum(a.fontSize);
  const sizeB = pxNum(b.fontSize);
  return sizeA != null && sizeB != null && Math.abs(sizeA - sizeB) <= tol && String(a.fontWeight) === String(b.fontWeight);
}

/* ------------------------------------------------------------- сравнение */

const padMax = (a, b) => {
  const A = Array.isArray(a) ? a : String(a ?? '').split(/\s+/).map(pxNum);
  const B = Array.isArray(b) ? b : String(b ?? '').split(/\s+/).map(pxNum);
  if (A.length !== B.length || A.some((x) => x == null) || B.some((x) => x == null)) return Infinity;
  return Math.max(...A.map((v, i) => Math.abs(v - B[i])));
};

/** Расхождения по одной паре записей (макет, приложение) для набора свойств. */
export function compareEntry(mock, app, props = DEFAULT_PROPS, tol = TOL) {
  if (!mock || !app) return [];
  const wants = new Set(props);
  const diffs = [];
  if (wants.has('box') || wants.has('width') || wants.has('height')) {
    const wDiff = Math.abs(mock.w - app.w);
    // метрика рендера шрифта и ширина, которую тянет соседний текст (данные), — не вёрстка
    const fontMetric = sameFont(mock, app, tol) && wDiff <= 2;
    const textDriven = sameFont(mock, app, tol)
      && mock.textW != null && app.textW != null && Math.abs(mock.textW - app.textW) <= 0.5;
    if ((wants.has('box') || wants.has('width')) && wDiff > tol && !fontMetric && !textDriven) {
      diffs.push(`w ${mock.w}→${app.w}`);
    }
    if ((wants.has('box') || wants.has('height')) && Math.abs(mock.h - app.h) > tol) {
      diffs.push(`h ${mock.h}→${app.h}`);
    }
  }
  if (wants.has('pos') && mock.rect && app.rect) {
    const dx = Math.abs(mock.rect.x - app.rect.x);
    const dy = Math.abs(mock.rect.y - app.rect.y);
    if (dx > tol) diffs.push(`x ${mock.rect.x}→${app.rect.x}`);
    if (dy > tol) diffs.push(`y ${mock.rect.y}→${app.rect.y}`);
  }
  if (wants.has('font')) {
    const sizeDiff = Math.abs((pxNum(mock.fontSize) ?? 0) - (pxNum(app.fontSize) ?? 0));
    if (sizeDiff > tol) diffs.push(`font ${mock.fontSize}→${app.fontSize}`);
    if (String(mock.fontWeight) !== String(app.fontWeight)) diffs.push(`weight ${mock.fontWeight}→${app.fontWeight}`);
    if ((mock.ls || 'normal') !== (app.ls || 'normal') && pxNum(mock.ls) != null && pxNum(app.ls) != null
      && Math.abs(pxNum(mock.ls) - pxNum(app.ls)) > 0.2) diffs.push(`ls ${mock.ls}→${app.ls}`);
  }
  if (wants.has('pad') && padMax(mock.pad, app.pad) > tol) {
    diffs.push(`pad [${[].concat(mock.pad).join(',')}]→[${[].concat(app.pad).join(',')}]`);
  }
  if (wants.has('margin') && padMax(mock.margin, app.margin) > tol) {
    diffs.push(`margin [${[].concat(mock.margin).join(',')}]→[${[].concat(app.margin).join(',')}]`);
  }
  if (wants.has('gap') && padMax(mock.gap, app.gap) > tol) {
    diffs.push(`gap [${[].concat(mock.gap).join(',')}]→[${[].concat(app.gap).join(',')}]`);
  }
  if (wants.has('radius')) {
    const r = Math.abs((pxNum(mock.radius) ?? 0) - (pxNum(app.radius) ?? 0));
    if (r > tol) diffs.push(`radius ${mock.radius}→${app.radius}`);
  }
  if (wants.has('color') && normColor(mock.color) !== normColor(app.color)) diffs.push(`color ${mock.color}→${app.color}`);
  if (wants.has('border') && normColor(mock.border) !== normColor(app.border)) diffs.push(`border ${mock.border}→${app.border}`);
  if (wants.has('bg')) {
    // заливку сравниваем только когда фона-картинки нет ни с одной стороны
    const art = normBgImage(mock.bgImage) !== 'none' || normBgImage(app.bgImage) !== 'none';
    if (!art && normColor(mock.bg) !== normColor(app.bg)) diffs.push(`bg ${mock.bg}→${app.bg}`);
  }
  if (wants.has('bgImage')) {
    const a = normBgImage(mock.bgImage);
    const b = normBgImage(app.bgImage);
    if (a !== b) diffs.push(`bgImage ${a}→${b}`);
  }
  if (wants.has('opacity')) {
    const a = pxNum(mock.opacity) ?? 1;
    const b = pxNum(app.opacity) ?? 1;
    if (Math.abs(a - b) > 0.01) diffs.push(`opacity ${a}→${b}`);
  }
  if (wants.has('maxWidth')) {
    const a = pxNum(mock.maxWidth);
    const b = pxNum(app.maxWidth);
    if (a != null && b != null && Math.abs(a - b) > tol) diffs.push(`maxWidth ${mock.maxWidth}→${app.maxWidth}`);
    else if ((a == null) !== (b == null)) diffs.push(`maxWidth ${mock.maxWidth}→${app.maxWidth}`);
  }
  if (wants.has('placeholder') && String(mock.placeholder ?? '') !== String(app.placeholder ?? '')) {
    diffs.push(`placeholder «${mock.placeholder}»→«${app.placeholder}»`);
  }
  return diffs;
}

/* ---------------------------------------------------------------- форматы */

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_NOM = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const MONTHS_SHORT = ['янв.', 'фев.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сен.', 'окт.', 'нояб.', 'дек.'];
const NOUNS = {
  день: ['день', 'дня', 'дней'],
  блюдо: ['блюдо', 'блюда', 'блюд'],
  продукт: ['продукт', 'продукта', 'продуктов'],
  человек: ['человек', 'человека', 'человек'],
  чел: ['чел', 'чел', 'чел'],
  позиция: ['позиция', 'позиции', 'позиций'],
  поход: ['поход', 'похода', 'походов'],
  категория: ['категория', 'категории', 'категорий'],
};
/** Обратный индекс: любая словоформа → лемма (иначе «4 дней» не находилось). */
const NOUN_LEMMA = new Map();
for (const lemma of Object.keys(NOUNS)) if (!NOUN_LEMMA.has(lemma)) NOUN_LEMMA.set(lemma, lemma);
for (const [lemma, forms] of Object.entries(NOUNS)) for (const f of forms) if (!NOUN_LEMMA.has(f)) NOUN_LEMMA.set(f, lemma);
const pluralForm = (n) => {
  const m100 = n % 100;
  const m10 = n % 10;
  if (m100 >= 11 && m100 <= 14) return 2;
  if (m10 === 1) return 0;
  if (m10 >= 2 && m10 <= 4) return 1;
  return 2;
};

/** Ошибки формата текста по списку классов (`date`, `count`, `money`, `percent`, `range`). */
export function checkFormats(text, classes = [], label = '') {
  const out = [];
  const s = String(text ?? '');
  const push = (cls, msg) => out.push(`${label || cls}: ${msg}`);
  if (classes.includes('date')) {
    for (const m of s.matchAll(/(\d{1,2})\s+([А-Яа-яЁё]+\.?)/g)) {
      const word = m[2].toLowerCase();
      if (/^\d+$/.test(word)) continue;
      const known = MONTHS_GEN.includes(word) || MONTHS_SHORT.includes(word) || MONTHS_NOM.includes(word) || /^[а-яё]+$/.test(word) === false;
      if (!known) continue;
      if (MONTHS_NOM.includes(word)) push('date', `месяц «${m[2]}» в именительном падеже, нужен родительный`);
      else if (!MONTHS_GEN.includes(word) && !MONTHS_SHORT.includes(word)) push('date', `«${m[2]}» — не месяц в формате «14 ноября»`);
    }
  }
  if (classes.includes('range')) {
    const dates = [...s.matchAll(/\d{1,2}\s+([А-Яа-яЁё]+\.?)/g)];
    if (dates.length >= 2 && !/[—–]|(?<!\d)-(?!\d)/.test(s)) push('range', 'диапазон дат без разделителя «—»');
  }
  if (classes.includes('count')) {
    for (const m of s.matchAll(/(\d[\d\s ]*?)\s*([а-яё]+)/gi)) {
      const n = Number(m[1].replace(/[\s ]/g, ''));
      const word = m[2].toLowerCase();
      const lemma = NOUN_LEMMA.get(word);
      if (!lemma) continue;
      const forms = NOUNS[lemma];
      // После «из» — РОДИТЕЛЬНЫЙ падеж: «из 4 позиций», «из 19 позиций»,
      // «из 1 позиции» (genitive singular), а НЕ счётная форма «4 позиции».
      // Без этого правила гейт требовал грамматически неверное «из 4 позиции»
      // (k1679: ловил корректное «вписано 0 из 4 позиций» как расхождение).
      const before = s.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
      const genitive = /(?:из|\bот)\s+$/.test(before);
      const need = genitive
        ? ((n % 10 === 1 && n % 100 !== 11) ? forms[1] : forms[2])
        : forms[pluralForm(n)];
      if (need !== word) push('count', `«${m[1].trim()} ${m[2]}» → «${m[1].trim()} ${need}»`);
    }
  }
  if (classes.includes('money')) {
    for (const m of s.matchAll(/(\d[\d\s ]*[.,]\d+)\s*₽/g)) push('money', `«${m[1]} ₽» с копейками, нужен формат «1 234 ₽»`);
    if (!/₽/.test(s)) push('money', 'нет суммы в ₽');
  }
  if (classes.includes('percent') && !/\d+\s?%/.test(s)) push('percent', 'нет процента «N%»');
  if (classes.includes('number')) {
    for (const m of s.matchAll(/(\d+[.,]\d{3,})/g)) push('number', `«${m[1]}» — неокруглённое дробное число`);
  }
  return out;
}

/* ------------------------------------------------------------- наложения */

/** Площадь пересечения двух прямоугольников (0, если не пересекаются). */
export function rectOverlap(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? +((w * h).toFixed(2)) : 0;
}

/** Один элемент вложен в другой (значит, наложение — нормальная вложенность). */
export function isNested(a, b) {
  return (a.ancestors || []).includes(b.idx) || (b.ancestors || []).includes(a.idx);
}

/** Пары пересекающихся элементов одной группы (`overlapGroup`) с площадью > minArea. */
export function findOverlaps(entries = [], minArea = 1) {
  const out = [];
  const items = entries.filter((e) => e.overlapGroup && e.rect);
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (a === b || a.idx === b.idx) continue;
      if (a.overlapGroup !== b.overlapGroup) continue;
      if (isNested(a, b)) continue;
      const area = rectOverlap(a.rect, b.rect);
      if (area > minArea) out.push({ group: a.overlapGroup, a: a.role, b: b.role, area });
    }
  }
  return out;
}

/* ------------------------------------------------------------- сравнение экрана */

/**
 * Сравнить экран по карте.
 * roles  — записи карты `{role, props?, maxWidth?, format?, overlapGroup?}`;
 * mock/app — массивы собранных записей (по одной и более на роль).
 * Возвращает `{ rows, diffCount, missing, overlaps }`; отсутствие элемента — провал.
 */
export function compareRecords(roles, mockEntries = [], appEntries = [], opts = {}) {
  const tol = opts.tol ?? TOL;
  const minOverlapArea = opts.minOverlapArea ?? 1;
  const first = (list, role) => list.find((e) => e.role === role) || null;
  const rows = [];
  let missing = 0;
  for (const spec of roles) {
    const props = Array.isArray(spec.props) && spec.props.length ? spec.props : DEFAULT_PROPS;
    const m = first(mockEntries, spec.role);
    const a = first(appEntries, spec.role);
    // optional: true — роль зависит от данных (например, бейдж счётчика:
    // в макете число есть, в приложении при нуле его нет). Отсутствие с любой
    // стороны — не провал, а пропуск: роль просто не сверяется в этом прогоне.
    if (spec.optional && (!m || !a)) continue;
    if (!m) { rows.push({ role: spec.role, kind: 'missing-mock', diffs: ['НЕТ В МАКЕТЕ'] }); missing += 1; continue; }
    if (!a) { rows.push({ role: spec.role, kind: 'missing-app', diffs: ['НЕТ В ПРИЛОЖЕНИИ'] }); missing += 1; continue; }
    const diffs = compareEntry(m, a, props, tol);
    const formats = Array.isArray(spec.format) ? spec.format : [];
    if (formats.length) {
      diffs.push(...checkFormats(m.text, formats, `макет «${spec.role}»`));
      diffs.push(...checkFormats(a.text, formats, `приложение «${spec.role}»`));
    }
    if (diffs.length) rows.push({ role: spec.role, kind: 'diff', diffs });
  }
  const overlaps = [
    ...findOverlaps(mockEntries, minOverlapArea).map((o) => ({ ...o, side: 'mock' })),
    ...findOverlaps(appEntries, minOverlapArea).map((o) => ({ ...o, side: 'app' })),
  ];
  const diffCount = rows.filter((r) => r.kind === 'diff').length;
  return { rows, diffCount, missing, overlaps };
}

/** Текст под запретом шума? `patterns` — строки RegExp (экран уже выбран вызывающим). */
export function isNoise(record, patterns = []) {
  return patterns.some((p) => {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- p - шаблон из собственных правил паритета
    try { return new RegExp(p, 'i').test(`${record.text ?? ''} ${record.tid ?? ''} ${record.cls ?? ''}`); }
    catch { return false; }
  });
}
