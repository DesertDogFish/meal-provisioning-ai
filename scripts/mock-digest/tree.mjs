/**
 * k4008: компактное дерево видимых элементов и замеры одной строкой.
 */

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

export function nodeText(node) {
  if (!node) return '';
  if (node.k === 't') return node.text || '';
  if (node.k === 'el' || node.k === 'frag') return (node.children || []).map(nodeText).join(' ');
  return '';
}

/** Текст самого узла (прямые текстовые дети), без дублирования текста потомков. */
export function ownText(node) {
  if (!node || !node.children) return '';
  return norm(node.children.filter((c) => c.k === 't').map((c) => c.text).join(' '));
}

export function attrValue(node, name) {
  for (const pair of node.attrs || []) if (pair[0] === name) return pair[1];
  return '';
}

function attrBrief(node) {
  const skip = new Set(['class', 'id', 'style']);
  const out = [];
  for (const [name, value] of node.attrs || []) {
    if (skip.has(name)) continue;
    if (name.startsWith('aria-') || name.startsWith('data-') || ['type', 'placeholder', 'href', 'disabled', 'selected', 'checked', 'role'].includes(name)) {
      out.push(name + '=' + String(value).replace(/\s+/g, ' ').slice(0, 18));
    }
    if (out.length >= 2) break;
  }
  return out.length ? '[' + out.join(' ') + ']' : '';
}

/** Плоский список видимых элементов дерева с глубиной. */
export function flattenTree(tree) {
  const out = [];
  const walk = (node, depth) => {
    if (!node) return;
    if (node.k === 't') return;
    if (node.k === 'frag') { for (const c of node.children || []) walk(c, depth); return; }
    if (node.k === 'el') {
      out.push({ node, depth });
      if (!node.svg) for (const c of node.children || []) walk(c, depth + 1);
    }
  };
  walk(tree, 0);
  return out;
}

/** Строки дерева: tag.class#id[attr]{text}, скрытые/script/style/head пропущены. */
export function formatTree(tree, { maxLines = 140 } = {}) {
  const flat = flattenTree(tree);
  const lines = [];
  let shown = 0;
  for (const { node, depth } of flat) {
    if (shown >= maxLines) break;
    const classes = attrValue(node, 'class').split(/\s+/).filter(Boolean);
    const cls = classes.slice(0, 2).map((c) => '.' + c).join('');
    const id = attrValue(node, 'id');
    const attrs = attrBrief(node);
    let head;
    if (node.svg) head = 'svg(' + (node.svgPaths || 0) + ' paths)';
    else head = node.tag + cls + (id ? '#' + id : '') + attrs;
    const text = node.svg ? '' : ownText(node).slice(0, 28);
    lines.push('  '.repeat(depth) + head + (text ? ' {' + text + '}' : ''));
    shown += 1;
  }
  if (flat.length > shown) lines.push('… ещё ' + (flat.length - shown) + ' узлов (markup.html / digest.json)');
  return { lines, total: flat.length, shown };
}

const num = (v) => String(v || '').replace(/px$/, '');
const compactList = (arr) => {
  const vals = (arr || []).map(num);
  if (vals.length === 4 && vals[0] === vals[2] && vals[1] === vals[3]) {
    return vals[0] === vals[1] ? vals[0] : vals[0] + '/' + vals[1];
  }
  return vals.join('/');
};

/** Цвет в короткий hex (#rrggbb / #rrggbbaa), transparent → '-'. */
export function compactColor(c) {
  const s = String(c || '').trim();
  if (!s || s === 'transparent' || s === 'rgba(0, 0, 0, 0)') return '-';
  const m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(',').map((x) => Number(x.trim()));
    const hex = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    const a = parts.length > 3 ? parts[3] : 1;
    return '#' + hex(parts[0]) + hex(parts[1]) + hex(parts[2]) + (a < 0.999 ? hex(a * 255) : '');
  }
  const srgb = s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
  if (srgb) {
    const hex = (n) => Math.max(0, Math.min(255, Math.round(Number(n) * 255))).toString(16).padStart(2, '0');
    const a = srgb[4] === undefined ? 1 : Number(srgb[4]);
    return '#' + hex(srgb[1]) + hex(srgb[2]) + hex(srgb[3]) + (a < 0.999 ? hex(a * 255) : '');
  }
  return s.replace(/\s+/g, '');
}

const firstFamily = (f) => {
  const first = String(f || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  return first || 'inherit';
};

/** Компактная строка замеров одного элемента. */
export function formatMeasure(m) {
  if (!m) return '';
  const p = [];
  const r = m.rect;
  p.push(r.x + ',' + r.y + ' ' + num(r.w) + 'x' + num(r.h));
  const ls = m.font.letterSpacing === 'normal' ? '0' : num(m.font.letterSpacing);
  p.push(num(m.font.size) + '/' + m.font.weight + '/' + num(m.font.lineHeight) + '/' + ls + ' ' + firstFamily(m.font.family));
  p.push('c' + compactColor(m.color));
  p.push('bg' + compactColor(m.background));
  const b = m.border || ['0px', 'none', 'rgb(0, 0, 0)'];
  p.push('b' + (num(b[0]) === '0' ? '0' : num(b[0]) + ' ' + b[1] + ' ' + compactColor(b[2])));
  if (m.backgroundImage) p.push('bgi' + String(m.backgroundImage).replace(/\s+/g, '').slice(0, 50));
  p.push('r' + compactList(m.radius));
  p.push('p' + compactList(m.padding));
  p.push('m' + compactList(m.margin));
  const gap = (m.gap || []).map(num);
  p.push('g' + (gap[0] === 'normal' && gap[1] === 'normal' ? 'n' : compactList(m.gap)));
  if (m.boxShadow) p.push('sh' + String(m.boxShadow).replace(/\s+/g, ' ').slice(0, 45));
  p.push('o' + m.opacity);
  const ov = m.overflow || ['visible', 'visible'];
  p.push('ov' + (ov[0] === ov[1] ? ov[0].charAt(0) : ov[0].charAt(0) + '/' + ov[1].charAt(0)));
  p.push('z' + m.zIndex);
  if (m.position && m.position !== 'static') p.push('pos' + m.position + (m.display === 'flex' ? ' ' + m.flexDirection : ''));
  if (m.pseudoBefore) p.push('::b{' + [m.pseudoBefore.content, compactColor(m.pseudoBefore.color), compactColor(m.pseudoBefore.backgroundColor), num(m.pseudoBefore.fontSize), m.pseudoBefore.fontWeight, m.pseudoBefore.display, m.pseudoBefore.position].join(';') + '}');
  if (m.pseudoAfter) p.push('::a{' + [m.pseudoAfter.content, compactColor(m.pseudoAfter.color), compactColor(m.pseudoAfter.backgroundColor), num(m.pseudoAfter.fontSize), m.pseudoAfter.fontWeight, m.pseudoAfter.display, m.pseudoAfter.position].join(';') + '}');
  return p.join(' | ');
}

/** Строки замеров: одна строка на элемент (с лимитом для больших макетов). */
export function formatMeasurements(tree, measurements, { maxLines = 80 } = {}) {
  const flat = flattenTree(tree);
  const lines = [];
  let shown = 0;
  for (const { node } of flat) {
    if (node.idx == null) continue;
    if (shown >= maxLines) break;
    const classes = attrValue(node, 'class').split(/\s+/).filter(Boolean).slice(0, 2).map((c) => '.' + c).join('');
    const id = attrValue(node, 'id');
    const sel = node.tag + classes + (id ? '#' + id : '');
    const m = measurements[String(node.idx)];
    if (!m) continue;
    lines.push('[' + node.idx + '] ' + sel + ' ' + formatMeasure(m));
    shown += 1;
  }
  if (flat.length > shown) lines.push('… ещё ' + (flat.length - shown) + ' элементов (digest.json)');
  return { lines, total: flat.length, shown };
}
