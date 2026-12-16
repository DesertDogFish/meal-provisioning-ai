/**
 * k4008: детерминированная конвертация видимого DOM-дерева макета в черновик TSX.
 * Это референс-скелет, не готовый прод-компонент: демо-данные макета не переносить.
 */

const HTML_ATTR = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly',
  maxlength: 'maxLength', minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan',
  autocomplete: 'autoComplete', contenteditable: 'contentEditable', autofocus: 'autoFocus',
  srcset: 'srcSet', novalidate: 'noValidate', inputmode: 'inputMode', enterkeyhint: 'enterKeyHint',
  spellcheck: 'spellCheck', crossorigin: 'crossOrigin', referrerpolicy: 'referrerPolicy',
  allowfullscreen: 'allowFullScreen', frameborder: 'frameBorder', fetchpriority: 'fetchPriority',
  playsinline: 'playsInline', checked: 'defaultChecked', max: 'max', min: 'min',
  cellpadding: 'cellPadding', cellspacing: 'cellSpacing', usemap: 'useMap', datetime: 'dateTime',
  accesskey: 'accessKey', autocapitalize: 'autoCapitalize',
};
const SVG_ATTR = {
  'stroke-width': 'strokeWidth', 'stroke-linecap': 'strokeLinecap', 'stroke-linejoin': 'strokeLinejoin',
  'fill-rule': 'fillRule', 'clip-rule': 'clipRule', 'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset', 'stroke-miterlimit': 'strokeMiterlimit',
  'stroke-opacity': 'strokeOpacity', 'fill-opacity': 'fillOpacity', 'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity', 'clip-path': 'clipPath',
  'xlink:href': 'xlinkHref', 'text-anchor': 'textAnchor', 'font-size': 'fontSize',
  'font-weight': 'fontWeight', 'font-family': 'fontFamily', 'letter-spacing': 'letterSpacing',
  'dominant-baseline': 'dominantBaseline', 'vector-effect': 'vectorEffect',
  'color-interpolation-filters': 'colorInterpolationFilters',
  'flood-color': 'floodColor', 'flood-opacity': 'floodOpacity', 'lighting-color': 'lightingColor',
  'marker-end': 'markerEnd', 'marker-start': 'markerStart', 'marker-mid': 'markerMid',
  'paint-order': 'paintOrder', 'shape-rendering': 'shapeRendering', 'text-rendering': 'textRendering',
  'transform-origin': 'transformOrigin', 'xmlns:xlink': 'xmlnsXlink',
};
const BOOL_ATTR = new Set(['disabled', 'defaultChecked', 'selected', 'readOnly', 'required', 'multiple', 'autoFocus', 'noValidate', 'hidden', 'open', 'checked', 'loop', 'muted', 'controls', 'autoplay']);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

const jsxName = (name, isSvg) => {
  if (name.startsWith('data-') || name.startsWith('aria-')) return name;
  if (isSvg) return SVG_ATTR[name] || HTML_ATTR[name] || name;
  return HTML_ATTR[name] || name;
};

const camelCss = (prop) => {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
};

function splitStyle(style) {
  const out = [];
  let cur = '';
  let depth = 0;
  let quote = null;
  for (const ch of String(style || '')) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function styleToJsx(style, state) {
  const entries = [];
  for (const decl of splitStyle(style)) {
    const idx = decl.indexOf(':');
    if (idx < 0) continue;
    const prop = decl.slice(0, idx).trim();
    const value = decl.slice(idx + 1).trim();
    if (!prop) continue;
    state.usedStyle = true;
    const key = prop.startsWith('--') ? JSON.stringify(prop) : camelCss(prop);
    entries.push(key + ': ' + JSON.stringify(value));
  }
  return '{ ' + entries.join(', ') + ' } as CSSProperties';
}

const attrValue = (node, name) => {
  for (const pair of node.attrs || []) if (pair[0] === name) return pair[1];
  return '';
};

function attrsToJsx(node, isSvg, state) {
  const parts = [];
  for (const [rawName, rawValue] of node.attrs || []) {
    if (rawName === 'style') {
      parts.push('style={' + styleToJsx(rawValue, state) + '}');
      continue;
    }
    const name = jsxName(rawName, isSvg);
    if (BOOL_ATTR.has(rawName) || BOOL_ATTR.has(name)) {
      if (rawName === 'checked') { parts.push('defaultChecked'); continue; }
      const truthy = rawValue !== 'false' && rawValue !== '0';
      if (truthy) parts.push(name);
      continue;
    }
    const str = String(rawValue);
    if (/^[^"&<>{}]*$/.test(str)) parts.push(name + '="' + str.replace(/"/g, '&quot;') + '"');
    else parts.push(name + '={' + JSON.stringify(str) + '}');
  }
  return parts;
}

function todoFor(node, behavior) {
  if (!behavior) return '';
  const id = attrValue(node, 'id');
  if (id && behavior.ids && behavior.ids.includes(id)) return '#' + id;
  for (const [name] of node.attrs || []) {
    if (name.startsWith('data-') && behavior.dataNames && behavior.dataNames.includes(name)) return '[' + name + ']';
  }
  const cls = attrValue(node, 'class').split(/\s+/).filter(Boolean);
  for (const c of cls) if (behavior.classes && behavior.classes.includes(c)) return '.' + c;
  return '';
}

function textToJsx(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (/[{}<>]/.test(t)) return '{' + JSON.stringify(t) + '}';
  return t;
}

function renderSvgNode(node, indent, state) {
  const pad = '  '.repeat(indent);
  const attrs = attrsToJsx({ attrs: node.attrs || [] }, true, state);
  const kids = node.children || [];
  if (!kids.length) return pad + '<' + node.tag + (attrs.length ? ' ' + attrs.join(' ') : '') + ' />';
  const inner = kids.map((c) => renderSvgNode(c, indent + 1, state)).join('\n');
  return pad + '<' + node.tag + (attrs.length ? ' ' + attrs.join(' ') : '') + '>\n' + inner + '\n' + pad + '</' + node.tag + '>';
}

function renderNode(node, indent, state, behavior) {
  const pad = '  '.repeat(indent);
  if (node.k === 't') {
    const t = textToJsx(node.text);
    return t ? pad + t : '';
  }
  if (node.k === 'frag') {
    return (node.children || []).map((c) => renderNode(c, indent, state, behavior)).filter(Boolean).join('\n');
  }
  if (node.k !== 'el') return '';
  const tag = node.tag;
  if (tag === 'body' || tag === 'html') {
    return (node.children || []).map((c) => renderNode(c, indent, state, behavior)).filter(Boolean).join('\n');
  }
  const todo = todoFor(node, behavior);
  const todoLine = todo ? pad + '{/* TODO data: ' + todo + ' */}\n' : '';
  const attrs = attrsToJsx(node, node.svg || false, state);
  const attrStr = attrs.length ? ' ' + attrs.join(' ') : '';
  if (node.svg) {
    const svgInner = (node.svgChildren || []).map((c) => renderSvgNode(c, indent + 1, state)).join('\n');
    if (!svgInner) return todoLine + pad + '<svg' + attrStr + ' />';
    return todoLine + pad + '<svg' + attrStr + '>\n' + svgInner + '\n' + pad + '</svg>';
  }
  const kids = (node.children || []).map((c) => renderNode(c, indent + 1, state, behavior)).filter(Boolean);
  if (VOID_TAGS.has(tag)) return todoLine + pad + '<' + tag + attrStr + ' />';
  if (!kids.length) return todoLine + pad + '<' + tag + attrStr + ' />';
  return todoLine + pad + '<' + tag + attrStr + '>\n' + kids.join('\n') + '\n' + pad + '</' + tag + '>';
}

/** Генерирует Skeleton.tsx из собранного DOM-дерева макета. */
export function buildSkeleton(tree, behavior) {
  const state = { usedStyle: false };
  let body = '';
  if (tree && tree.k === 'el') {
    const tag = tree.tag;
    if (tag === 'body' || tag === 'html') {
      body = (tree.children || []).map((c) => renderNode(c, 2, state, behavior)).filter(Boolean).join('\n');
    } else {
      body = renderNode(tree, 2, state, behavior);
    }
  } else if (tree) {
    body = renderNode(tree, 2, state, behavior);
  }
  const imports = state.usedStyle ? "import type { CSSProperties } from 'react';\n\n" : '';
  const tsx = imports + 'export default function MockSkeleton() {\n  return (\n    <>\n' + body + '\n    </>\n  );\n}\n';
  return { tsx, usedStyle: state.usedStyle };
}
