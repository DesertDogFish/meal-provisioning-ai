/**
 * k1317: прежняя эвристика по тексту (`--mode text`) — матчинг и таблица.
 * Код вынесен из `full-diff.mjs` без изменения поведения: это регресс-страховка
 * для экранов, у которых ещё нет селекторной карты.
 */
import { TOL } from './parity.mjs';

export const normColorLegacy = (c) => {
  if (!c) return '';
  const s = String(c).replace(/\s+/g, '');
  if (s === 'transparent' || s === 'rgba(0,0,0,0)') return 'transparent';
  return s;
};

export const sameLegacy = (a, b) => normColorLegacy(a) === normColorLegacy(b);

export const pxLegacy = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export const paddingDiff = (a, b) => {
  const A = String(a).split(' ').map(pxLegacy);
  const B = String(b).split(' ').map(pxLegacy);
  if (A.length !== B.length || A.some((x) => x == null) || B.some((x) => x == null)) return 0;
  return Math.max(...A.map((v, i) => Math.abs(v - B[i])));
};

export const fontDiff = (a, b) => {
  const [as, aw] = String(a).split('/');
  const [bs, bw] = String(b).split('/');
  return Math.abs((pxLegacy(as) ?? 0) - (pxLegacy(bs) ?? 0)) + (aw === bw ? 0 : 999);
};

export const legacyKey = (e) => (e.tid ? 'tid|' + e.tid : e.tag + '|' + (e.aria || e.ph || e.text || '#'));

export const legacyMatch = (mock, app) => {
  const used = new Set();
  const pairs = [];
  for (const m of mock) {
    let hit = app.find((a, i) => !used.has(i) && legacyKey(a) === legacyKey(m));
    if (!hit) hit = app.find((a, i) => !used.has(i) && a.tag === m.tag && ((m.aria && a.aria === m.aria) || (m.ph && a.ph === m.ph)));
    if (!hit) hit = app.find((a, i) => !used.has(i) && m.tid && a.tid === m.tid);
    if (!hit) hit = app.find((a, i) => !used.has(i) && m.title && a.title === m.title);
    if (!hit) {
      hit = app.find((a, i) => !used.has(i) && a.tag === m.tag
        && (a.text.length >= 8 || m.text.length >= 8)
        && a.text.startsWith(m.text.slice(0, Math.min(m.text.length, 12))));
    }
    if (hit) { used.add(app.indexOf(hit)); pairs.push([m, hit]); } else pairs.push([m, null]);
  }
  return { pairs, unmatchedApp: app.filter((_, i) => !used.has(i)) };
};

export function legacyRows(pairs, unmatchedApp) {
  const rows = [];
  for (const [m, a] of pairs) {
    if (!a) { rows.push({ el: legacyKey(m), mock: `${m.w}x${m.h} ${m.font}`, app: '—', diff: 'НЕТ В ПРИЛОЖЕНИИ' }); continue; }
    const diffs = [];
    const sameFont = m.font === a.font && (m.ls || 'normal') === (a.ls || 'normal');
    const wDiff = Math.abs(m.w - a.w);
    const sameText = m.tw != null && a.tw != null && Math.abs(m.tw - a.tw) <= 0.5;
    if (wDiff > TOL && !(sameFont && wDiff <= 2) && !(sameFont && sameText)) diffs.push(`w ${m.w}→${a.w}`);
    if (Math.abs(m.h - a.h) > TOL) diffs.push(`h ${m.h}→${a.h}`);
    if (pxLegacy(m.radius) != null && pxLegacy(a.radius) != null && Math.abs(pxLegacy(m.radius) - pxLegacy(a.radius)) > TOL) diffs.push(`r ${m.radius}→${a.radius}`);
    if (paddingDiff(m.padding, a.padding) > TOL) diffs.push(`pad ${m.padding}→${a.padding}`);
    if (fontDiff(m.font, a.font) > TOL) diffs.push(`font ${m.font}→${a.font}`);
    if (!sameLegacy(m.color, a.color)) diffs.push(`color ${m.color}→${a.color}`);
    if (!m.bgImage && !a.bgImage && !sameLegacy(m.bg, a.bg)) diffs.push(`bg ${m.bg}→${a.bg}`);
    if (!sameLegacy(m.border, a.border)) diffs.push(`border ${m.border}→${a.border}`);
    if ((m.placeholder || a.placeholder) && m.placeholder !== a.placeholder) diffs.push(`placeholder «${m.placeholder}»→«${a.placeholder}»`);
    if (['input', 'select', 'textarea'].includes(m.tag) && (m.type || a.type) && m.type !== a.type) diffs.push(`type ${m.type}→${a.type}`);
    if (diffs.length) rows.push({ el: legacyKey(m), mock: `${m.w}x${m.h} ${m.font} pad ${m.padding}`, app: `${a.w}x${a.h} ${a.font} pad ${a.padding}`, diff: diffs.join('; ') });
  }
  for (const a of unmatchedApp) rows.push({ el: legacyKey(a), mock: '—', app: `${a.w}x${a.h}`, diff: 'ЛИШНЕЕ В ПРИЛОЖЕНИИ' });
  return rows;
}
