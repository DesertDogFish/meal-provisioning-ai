/**
 * k4008: сбор отрендеренного видимого DOM макета для mock-digest.
 * Браузерная часть выполняется через new Function (не зависит от Node).
 */

const collectFn = new Function('arg', `
  "use strict";
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','HEAD','META','LINK']);
  const INFRA = '.page-loader,.state-switch,.state-demo,.app-veil';
  const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0' && cs.display !== 'contents';
  };
  const attrList = (el) => {
    const out = [];
    for (const a of el.attributes) out.push([a.name, a.value]);
    return out;
  };
  const measureOf = (el, cs) => {
    const r = el.getBoundingClientRect();
    const pseudo = (which) => {
      const p = getComputedStyle(el, which);
      if (!p.content || p.content === 'none' || p.content === 'normal') return null;
      return {
        content: p.content, color: p.color, backgroundColor: p.backgroundColor,
        fontSize: p.fontSize, fontWeight: p.fontWeight, display: p.display,
        position: p.position, top: p.top, left: p.left, width: p.width, height: p.height,
      };
    };
    const pseudoBefore = pseudo('::before');
    const pseudoAfter = pseudo('::after');
    return {
      rect: { x: +r.left.toFixed(1), y: +r.top.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      font: {
        family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight,
        lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing,
      },
      color: cs.color, background: cs.backgroundColor, backgroundImage: cs.backgroundImage === 'none' ? null : cs.backgroundImage,
      border: [cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
      radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft],
      margin: [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft],
      gap: [cs.rowGap, cs.columnGap],
      boxShadow: cs.boxShadow === 'none' ? null : cs.boxShadow,
      opacity: cs.opacity, overflow: [cs.overflowX, cs.overflowY], zIndex: cs.zIndex,
      display: cs.display, position: cs.position, flexDirection: cs.flexDirection,
      pseudoBefore, pseudoAfter,
    };
  };
  const measurements = {};
  const controls = [];
  const hidden = [];
  const scripts = [];
  let nextIdx = 0;
  const collectSvg = (el) => {
    const node = { k: 'el', tag: el.tagName.toLowerCase(), attrs: attrList(el), children: [], svgChild: true };
    for (const child of el.children) node.children.push(collectSvg(child));
    return node;
  };
  const isInfra = (el) => { try { return el.matches(INFRA) || el.closest(INFRA); } catch { return false; } };
  const collectEl = (el) => {
    if (!el || !el.tagName) return null;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(el.tagName)) return null;
    if (isInfra(el)) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return null;
    if (cs.display === 'contents') {
      const kids = [];
      for (const child of el.children) {
        const c = collectEl(child);
        if (c) kids.push(c);
      }
      const texts = childTextNodes(el);
      return kids.length || texts.length ? { k: 'frag', children: [...texts, ...kids] } : null;
    }
    if (!visible(el)) return null;
    const idx = nextIdx++;
    measurements[String(idx)] = measureOf(el, cs);
    const node = { k: 'el', idx, tag, attrs: attrList(el), children: [], text: '' };
    if (tag === 'svg') {
      node.svg = true;
      node.svgPaths = el.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse').length;
      node.svgChildren = [...el.children].map((child) => collectSvg(child));
      return node;
    }
    if (el.matches && el.matches('button, a[href], input, select, textarea, [role=button], [data-toggle], [data-v]')) {
      controls.push({
        idx, tag,
        cls: el.className && typeof el.className === 'string' ? el.className : '',
        id: el.id || '',
        text: norm(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || el.textContent || '').slice(0, 120),
        ariaLabel: el.getAttribute('aria-label') || '',
        placeholder: el.getAttribute('placeholder') || '',
        type: el.getAttribute('type') || '',
        href: el.getAttribute('href') || '',
        role: el.getAttribute('role') || '',
        attrs: attrList(el),
      });
    }
    for (const child of el.childNodes) {
      if (child.nodeType === 3) {
        const t = norm(child.textContent);
        if (t) node.children.push({ k: 't', text: t });
      } else if (child.nodeType === 1) {
        const c = collectEl(child);
        if (c) node.children.push(c);
      }
    }
    return node;
  };
  const childTextNodes = (el) => {
    const out = [];
    for (const child of el.childNodes) {
      if (child.nodeType === 3) {
        const t = norm(child.textContent);
        if (t) out.push({ k: 't', text: t });
      }
    }
    return out;
  };
  const hiddenReason = (el, cs) => {
    if (el.hidden) return 'hidden';
    if (cs.display === 'none') return 'display:none';
    if (cs.visibility === 'hidden') return 'visibility:hidden';
    if (cs.opacity === '0') return 'opacity:0';
    return 'zero-rect';
  };
  // скрытые (для кандидатов состояний/подэкранов) — обход исходного DOM без отсечения невидимых
  const walkHidden = (el) => {
    if (!el || !el.tagName) return;
    if (SKIP.has(el.tagName) || isInfra(el)) return;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden || cs.opacity === '0') {
      hidden.push({ tag, id: el.id || '', cls: el.className && typeof el.className === 'string' ? el.className.slice(0, 120) : '', reason: hiddenReason(el, cs) });
      return;
    }
    for (const child of el.children) walkHidden(child);
  };
  // видимый HTML (без скриптов, инфраструктуры и скрытых элементов)
  const visibleHtml = () => {
    const build = (el) => {
      if (SKIP.has(el.tagName) || isInfra(el)) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return null;
      if (cs.display === 'contents') {
        const frag = document.createDocumentFragment();
        for (const child of el.childNodes) {
          if (child.nodeType === 3) frag.appendChild(document.createTextNode(child.textContent));
          else if (child.nodeType === 1) { const c = build(child); if (c) frag.appendChild(c); }
        }
        return frag;
      }
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0) || cs.visibility === 'hidden' || cs.opacity === '0') return null;
      const copy = el.cloneNode(false);
      for (const child of el.childNodes) {
        if (child.nodeType === 3) copy.appendChild(document.createTextNode(child.textContent));
        else if (child.nodeType === 1) { const c = build(child); if (c) copy.appendChild(c); }
      }
      return copy;
    };
    const root = build(document.body);
    if (!root) return '';
    if (root.nodeType === 11) {
      const tmp = document.createElement('div');
      tmp.appendChild(root);
      return tmp.innerHTML;
    }
    return root.outerHTML;
  };
  const tree = collectEl(document.body);
  walkHidden(document.body);
  for (const s of document.querySelectorAll('script')) {
    if (!s.src) scripts.push({ index: scripts.length + 1, text: s.textContent || '' });
    else scripts.push({ index: scripts.length + 1, src: s.getAttribute('src') || '' });
  }
  return {
    url: location.href, title: document.title,
    htmlTheme: document.documentElement.getAttribute('data-theme') || '',
    tree, measurements, controls, hidden: hidden.slice(0, 120), scripts,
    visibleHtml: visibleHtml(),
    counts: {
      nodes: Object.keys(measurements).length,
      controls: controls.length,
      hidden: hidden.length,
    },
  };
`);

/** Запускает сбор на уже открытой и успокоенной странице макета. */
export async function collectMock(page) {
  return page.evaluate(collectFn, {});
}
