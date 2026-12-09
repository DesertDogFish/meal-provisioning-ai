/**
 * k1317: сбор записей в браузере (map-режим и прежняя эвристика).
 * Тела функций уходят в `page.evaluate`, поэтому записаны строками/new Function —
 * их нельзя разложить на обычные импортируемые функции.
 */

/** Общий «сборщик» записи элемента: computed-стили + геометрия + предки. */
const recordFn = String.raw`
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  const measure = (text, cs) => {
    if (!text) return null;
    try {
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = (cs.fontStyle || 'normal') + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      return +cv.measureText(text).width.toFixed(2);
    } catch { return null; }
  };
  const idx = new WeakMap(); let nextIdx = 0;
  const idxOf = (el) => { if (!idx.has(el)) idx.set(el, nextIdx++); return idx.get(el); };
  const ancestors = (el) => { const out = []; let p = el.parentElement; while (p) { out.push(idxOf(p)); p = p.parentElement; } return out; };
  const record = (el, role, group) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const text = norm(el.textContent).slice(0, 120);
    return {
      role, overlapGroup: group || null, idx: idxOf(el), ancestors: ancestors(el),
      tag: el.tagName.toLowerCase(), text,
      cls: el.className && typeof el.className === 'string' ? el.className.slice(0, 200) : '',
      tid: el.getAttribute('data-testid') || '',
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      w: Math.round(r.width), h: Math.round(r.height),
      fontSize: cs.fontSize, fontWeight: cs.fontWeight, ls: cs.letterSpacing, fontFamily: cs.fontFamily,
      textW: measure(text, cs),
      pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((v) => parseFloat(v) || 0),
      margin: [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft].map((v) => parseFloat(v) || 0),
      gap: [cs.rowGap, cs.columnGap].map((v) => parseFloat(v) || 0),
      radius: parseFloat(cs.borderTopLeftRadius) || 0,
      color: cs.color, bg: cs.backgroundColor, border: cs.borderTopColor,
      bgImage: cs.backgroundImage, opacity: cs.opacity, maxWidth: cs.maxWidth,
      placeholder: el.getAttribute('placeholder') || '',
    };
  };
  const pick = (sel) => { try { return [...document.querySelectorAll(sel)].filter(vis); } catch { return []; } };
`;

/** Сборщик ролей: тело исполняется в браузере, один аргумент — { roles, side }. */
export const rolesCollector = new Function('arg', `
  "use strict";
  const { roles, side } = arg;
  ${recordFn}
  const out = [];
  for (const spec of roles) {
    const sel = side === 'mock' ? spec.mock : spec.app;
    if (!sel) continue;
    const els = pick(sel);
    if (!els.length) continue;
    if (spec.overlapGroup) els.forEach((el) => out.push(record(el, spec.role, spec.overlapGroup)));
    else out.push(record(els[0], spec.role, null));
  }
  return out;
`);

/** «Непокрытое картой»: видимые кандидаты, не попавшие ни в карту, ни в шум. */
export const uncoveredCollector = new Function('arg', `
  "use strict";
  const { mapSelectors, noiseSelectors } = arg;
  ${recordFn}
  const list = [...mapSelectors, ...noiseSelectors].filter(Boolean);
  const covered = (el) => list.some((sel) => { try { return el.matches(sel) || el.closest(sel); } catch { return false; } });
  const candidates = document.querySelectorAll(
    'h1,h2,h3,h4,button,a[href],input,select,textarea,.card,.trip-card,.ptable-row,.meal,.panel,.section-label,.day,.badge,.seg,.toolbar,' +
    'article,section,nav,header,footer,aside,label,[data-testid]');
  const out = [];
  for (const el of [...candidates]) {
    if (!vis(el) || el.closest('svg') || covered(el)) continue;
    const r = el.getBoundingClientRect();
    out.push({
      tag: el.tagName.toLowerCase(),
      cls: el.className && typeof el.className === 'string' ? el.className.slice(0, 120) : '',
      tid: el.getAttribute('data-testid') || '',
      text: norm(el.textContent).slice(0, 70),
      rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    });
  }
  return out.slice(0, 400);
`);

/* ------------------------------------------------------------- текст-режим */

const LEGACY_SELECTOR = 'button, a, input, select, textarea, h1, h2, h3, h4, .section-label, .meal, .prow, .trip-card, .modal, .overlay, .ready-kv, .stage-ready .kv, .stage-ready .rowitem';

export const legacyCollect = (page) => page.evaluate((sel) => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const measure = (text, cs) => {
    if (!text) return null;
    try {
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = (cs.fontStyle || 'normal') + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      return +cv.measureText(text).width.toFixed(2);
    } catch { return null; }
  };
  return [...document.querySelectorAll(sel)].filter(vis).map((el, idx) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      idx, tag: el.tagName.toLowerCase(),
      text: norm(el.textContent).slice(0, 60),
      aria: el.getAttribute('aria-label') || '',
      ph: el.getAttribute('placeholder') || '',
      tid: el.getAttribute('data-testid') || '',
      title: el.getAttribute('title') || '',
      placeholder: el.getAttribute('placeholder') || '',
      type: el.getAttribute('type') || '',
      w: Math.round(r.width), h: Math.round(r.height),
      radius: cs.borderTopLeftRadius,
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '),
      font: cs.fontSize + '/' + cs.fontWeight,
      ls: cs.letterSpacing,
      tw: measure(norm(el.textContent), cs),
      color: cs.color, bg: cs.backgroundColor, border: cs.borderTopColor, bgImage: cs.backgroundImage !== 'none',
    };
  });
}, LEGACY_SELECTOR);
