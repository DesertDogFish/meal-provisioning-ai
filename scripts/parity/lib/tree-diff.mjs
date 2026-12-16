/**
 * k4008: полный DOM-диф дерева видимых элементов и scorecard.
 * Чистые функции: на входе записи tree-collect.mjs, браузера и файлов нет.
 */
import { normColor, normBgImage, pxNum } from './parity.mjs';

const TOL = 1;
const PX_TOL_PROPS = new Set([
  'width','height','minWidth','minHeight','maxWidth','maxHeight',
  'marginTop','marginRight','marginBottom','marginLeft',
  'paddingTop','paddingRight','paddingBottom','paddingLeft',
  'gap','rowGap','columnGap',
  'borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth',
  'borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius',
  'fontSize','letterSpacing','top','left','right','bottom',
]);
const COLOR_PROPS = new Set(['color','backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor']);
const PSEUDO_PROPS = ['content','color','backgroundColor','fontSize','fontWeight','display','position','width','height','borderTopWidth','borderTopColor','transform'];

const normText = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const normFont = (s) => String(s ?? '').toLowerCase().replace(/["']/g, '').replace(/\s+/g, ' ').trim();
const normCls = (s) => String(s ?? '').split(/\s+/).filter(Boolean).sort().join(' ');

const selectorOf = (n) => {
  const cls = normCls(n.cls).split(' ').filter(Boolean).slice(0, 3).map((c) => '.' + c).join('');
  return n.tag + (n.id ? '#' + n.id : '') + cls;
};

/** Значения одного computed-свойства равны (допуск ±1px, нормализация цветов/шрифтов). */
export function sameStyleValue(prop, a, b, tol = TOL) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  if (sa === sb) return true;
  if (COLOR_PROPS.has(prop)) return normColor(sa) === normColor(sb);
  if (prop === 'backgroundImage') return normBgImage(sa) === normBgImage(sb);
  if (prop === 'fontFamily') return normFont(sa) === normFont(sb);
  if (prop === 'lineHeight') {
    if (sa === 'normal' || sb === 'normal') return false;
    const na = pxNum(sa);
    const nb = pxNum(sb);
    if (na == null || nb == null) return false;
    const px = /px$/.test(sa) && /px$/.test(sb);
    return Math.abs(na - nb) <= (px ? tol : 0.05) + 1e-9;
  }
  if (PX_TOL_PROPS.has(prop)) {
    const na = pxNum(sa);
    const nb = pxNum(sb);
    if (na == null || nb == null) return false;
    return Math.abs(na - nb) <= tol;
  }
  return false;
}

const compilePatterns = (patterns) => (patterns || []).map((p) => {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- паттерны из статического scripts/parity/noise.json (конфиг в репозитории), не из пользовательского ввода; при появлении динамических паттернов аннотацию снять
  try { return new RegExp(p, 'i'); } catch { return null; }
}).filter(Boolean);

function filterNodes(tree, patterns) {
  const nodes = [...(tree.elements || [])];
  const noise = (n) => patterns.some((p) => p.test((n.text || '') + ' ' + (n.cls || '') + ' ' + (n.testid || '')));
  return nodes.filter((n) => !noise(n));
}

function signature(n) {
  return n.tag + '|' + normCls(n.cls) + '|' + (n.role || n.attrs?.role || '');
}

function comparePair(m, a, acc) {
  acc.structure.matched += 1;
  const sel = selectorOf(m);
  const addRow = (prop, mv, av) => {
    acc.styles.mismatched += 1;
    const row = { selector: sel, prop, mock: String(mv ?? '').slice(0, 160), app: String(av ?? '').slice(0, 160) };
    acc.styles.fullRows.push(row);
    if (acc.styles.rows.length < acc.maxRows) acc.styles.rows.push(row);
  };
  const checkProp = (prop, mv, av) => {
    acc.styles.compared += 1;
    if (!sameStyleValue(prop, mv, av)) addRow(prop, mv, av);
  };
  for (const prop of Object.keys(m.styles || {})) {
    if (m.styles[prop] === undefined && a.styles[prop] === undefined) continue;
    checkProp(prop, m.styles[prop], a.styles[prop]);
  }
  // Геометрия элемента (rect в координатах документа) с допуском ±1 px:
  // сдвиг без изменения computed width/height/margins иначе не ловится.
  for (const key of ['x', 'y', 'w', 'h']) {
    const mv = m.rect ? m.rect[key] : undefined;
    const av = a.rect ? a.rect[key] : undefined;
    acc.styles.compared += 1;
    if (mv == null || av == null) {
      if (mv != null || av != null) addRow('rect.' + key, mv ?? '', av ?? '');
    } else if (Math.abs(Number(mv) - Number(av)) > TOL) {
      addRow('rect.' + key, mv, av);
    }
  }
  acc.styles.compared += 1;
  if (normCls(m.cls) !== normCls(a.cls)) addRow('@class', normCls(m.cls), normCls(a.cls));
  acc.styles.compared += 1;
  if (normText(m.text) !== normText(a.text)) addRow('text', normText(m.text), normText(a.text));
  const keys = new Set([...Object.keys(m.attrs || {}), ...Object.keys(a.attrs || {})]);
  for (const key of keys) {
    acc.styles.compared += 1;
    const mv = m.attrs ? m.attrs[key] : undefined;
    const av = a.attrs ? a.attrs[key] : undefined;
    if (String(mv ?? '') !== String(av ?? '')) addRow('@' + key, mv ?? '', av ?? '');
  }
  for (const which of ['before', 'after']) {
    const mp = m.pseudo && m.pseudo[which];
    const ap = a.pseudo && a.pseudo[which];
    if (!mp && !ap) continue;
    if (!mp || !ap) {
      acc.styles.compared += 1;
      addRow('::' + which, mp ? 'есть' : 'нет', ap ? 'есть' : 'нет');
      continue;
    }
    for (const p of PSEUDO_PROPS) {
      acc.styles.compared += 1;
      if (!sameStyleValue(p, mp[p], ap[p])) addRow('::' + which + '.' + p, mp[p], ap[p]);
    }
  }
}

/** Перепись контролов: сопоставление и расхождения текста/атрибутов. */
function compareControls(mockControls = [], appControls = []) {
  const acc = { mockCount: mockControls.length, appCount: appControls.length, matched: 0, missing: [], extra: [], textMismatches: [], attrMismatches: [], rows: [] };
  const label = (c) => c.text || c.ariaLabel || c.placeholder || '';
  const sel = (c) => c.tag + (c.id ? '#' + c.id : '') + (c.cls ? '.' + normCls(c.cls).split(' ').slice(0, 2).join('.') : '');
  const used = new Set();
  const pairs = [];
  for (const m of mockControls) {
    let hit = appControls.find((a) => !used.has(a.idx) && a.tag === m.tag && label(a) === label(m) && (a.type || '') === (m.type || ''));
    if (!hit) hit = appControls.find((a) => !used.has(a.idx) && a.tag === m.tag && label(a) === label(m));
    if (!hit) hit = appControls.find((a) => !used.has(a.idx) && a.tag === m.tag && (a.type || '') === (m.type || ''));
    if (!hit) hit = appControls.find((a) => !used.has(a.idx) && a.tag === m.tag);
    if (hit) { used.add(hit.idx); pairs.push([m, hit]); acc.matched += 1; } else acc.missing.push(sel(m) + ' «' + label(m).slice(0, 40) + '»');
  }
  for (const a of appControls) if (!used.has(a.idx)) acc.extra.push(sel(a) + ' «' + label(a).slice(0, 40) + '»');
  for (const [m, a] of pairs) {
    const s = sel(m);
    if (label(m) !== label(a)) {
      acc.textMismatches.push({ selector: s, mock: label(m), app: label(a) });
      acc.rows.push({ selector: s, prop: 'control.text', mock: label(m), app: label(a) });
    }
    for (const key of ['placeholder', 'ariaLabel', 'type', 'href', 'role', 'disabled', 'checked', 'selected']) {
      const mv = m[key];
      const av = a[key];
      if (String(mv ?? '') === String(av ?? '') || (key === 'disabled' && Boolean(mv) === Boolean(av))) continue;
      acc.attrMismatches.push({ selector: s, prop: key, mock: mv, app: av });
      acc.rows.push({ selector: s, prop: 'control.' + key, mock: String(mv ?? ''), app: String(av ?? '') });
    }
    const keys = new Set([...Object.keys(m.dataAttrs || {}), ...Object.keys(a.dataAttrs || {})]);
    for (const k of keys) {
      const mv = m.dataAttrs ? m.dataAttrs[k] : undefined;
      const av = a.dataAttrs ? a.dataAttrs[k] : undefined;
      if (String(mv ?? '') === String(av ?? '')) continue;
      acc.attrMismatches.push({ selector: s, prop: k, mock: mv, app: av });
      acc.rows.push({ selector: s, prop: 'control.' + k, mock: String(mv ?? ''), app: String(av ?? '') });
    }
  }
  return acc;
}

/**
 * Полный диф двух деревьев. Выравнивание — по подписи (tag+классы+роль) в порядке DOM,
 * поэтому обёртки шелла/фреймворка не сдвигают пары; остаток макета = missing (FAIL),
 * остаток приложения = extra (в отчёт).
 */
export function compareTrees(mock, app, opts = {}) {
  const patterns = compilePatterns(opts.noisePatterns);
  const mockNodes = filterNodes(mock, patterns);
  const appNodes = filterNodes(app, patterns);
  const acc = {
    maxRows: opts.maxRows ?? 50,
    structure: { matched: 0, missing: 0, extra: 0, total: mockNodes.length, missingList: [], extraList: [] },
    styles: { compared: 0, mismatched: 0, percent: 0, rows: [], fullRows: [] },
  };
  const used = new Set();
  const pairs = [];
  const remaining = [];
  for (const m of mockNodes) {
    let hit = appNodes.find((a) => !used.has(a.idx) && signature(a) === signature(m));
    if (!hit) {
      // подпись могла отличаться доп. классом/ролью: ищем по тегу и непустому совпадающему тексту/роли
      const mt = normText(m.text);
      const mr = m.role || m.attrs?.role || '';
      hit = appNodes.find((a) => !used.has(a.idx) && a.tag === m.tag
        && ((mt && normText(a.text) === mt) || (mr && (a.role || a.attrs?.role || '') === mr)));
    }
    if (hit) { used.add(hit.idx); pairs.push([m, hit]); } else remaining.push(m);
  }
  for (const m of remaining) acc.structure.missingList.push(selectorOf(m));
  for (const a of appNodes) if (!used.has(a.idx)) acc.structure.extraList.push(selectorOf(a));
  acc.structure.missing = acc.structure.missingList.length;
  acc.structure.extra = acc.structure.extraList.length;
  for (const [m, a] of pairs) comparePair(m, a, acc);
  acc.styles.percent = acc.styles.compared ? +(acc.styles.mismatched / acc.styles.compared * 100).toFixed(2) : 0;
  const controls = compareControls(mock.controls || [], app.controls || []);
  const diag = opts.diagnostics || {};
  const consoleErrors = diag.consoleErrors || [];
  const brokenImages = [...(app.brokenImages || []), ...(mock.brokenImages || [])];
  const scroll = app.scroll || { overflowX: false };
  const problems = acc.structure.missing + acc.structure.extra + acc.styles.mismatched
    + controls.missing.length + controls.extra.length + controls.textMismatches.length + controls.attrMismatches.length
    + consoleErrors.length + brokenImages.length + (scroll.overflowX ? 1 : 0);
  return {
    structure: acc.structure,
    styles: acc.styles,
    controls,
    consoleErrors,
    brokenImages,
    horizontalScroll: { mock: mock.scroll || null, app: scroll },
    totalProblems: problems,
    rows: [...acc.styles.fullRows, ...controls.rows],
  };
}

/** Строка scorecard для печати/JSON. */
export function formatScorecard(sc, { topN = 12 } = {}) {
  if (!sc) return '';
  const st = sc.structure;
  const lines = [];
  lines.push('structure: matched ' + st.matched + '/' + st.total + ', missing ' + st.missing + ', extra ' + st.extra);
  lines.push('styles: compared ' + sc.styles.compared + ' props, mismatched ' + sc.styles.mismatched + ' (' + sc.styles.percent + '%)');
  for (const r of sc.styles.rows.slice(0, topN)) lines.push('  ' + r.selector + ' :: ' + r.prop + ': «' + r.mock + '» → «' + r.app + '»');
  if (sc.styles.mismatched > topN) lines.push('  … ещё ' + (sc.styles.mismatched - topN) + ' (полный список — в JSON)');
  const c = sc.controls;
  lines.push('controls: mock ' + c.mockCount + ' / app ' + c.appCount + ', missing ' + c.missing.length + ', extra ' + c.extra.length
    + ', text ' + c.textMismatches.length + ', attr ' + c.attrMismatches.length);
  for (const x of c.missing.slice(0, 5)) lines.push('  missing control: ' + x);
  for (const x of c.extra.slice(0, 5)) lines.push('  extra control: ' + x);
  lines.push('console errors: ' + sc.consoleErrors.length);
  for (const e of sc.consoleErrors.slice(0, 5)) lines.push('  ' + String(e).slice(0, 180));
  lines.push('broken images/fonts: ' + sc.brokenImages.length);
  for (const b of sc.brokenImages.slice(0, 5)) lines.push('  ' + b.kind + ' ' + String(b.src).slice(0, 140));
  lines.push('horizontal scroll: app ' + (sc.horizontalScroll?.app?.overflowX ? 'ДА' : 'нет')
    + ', mock ' + (sc.horizontalScroll?.mock?.overflowX ? 'ДА' : 'нет'));
  if (sc.pixel) lines.push('pixel diff: ' + sc.pixel.percent + '% (информационно) → ' + sc.pixel.diffPath);
  return lines.join('\n');
}
