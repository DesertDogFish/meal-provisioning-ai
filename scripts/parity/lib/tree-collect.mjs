/**
 * k4008: сбор полного дерева видимых элементов экрана (макет и приложение).
 * Тело браузерной части уходит в page.evaluate/new Function и не зависит от Node.
 */

const collectFn = new Function('arg', `
  "use strict";
  const noiseSelectors = (arg && arg.noiseSelectors) || [];
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','HEAD','META','LINK']);
  const STYLE_PROPS = [
    'display','position','flexDirection','flexWrap','justifyContent','alignItems','alignSelf',
    'flexGrow','flexShrink','flexBasis','order','gridTemplateColumns','gridTemplateRows',
    'gap','rowGap','columnGap','width','height','minWidth','minHeight','maxWidth','maxHeight',
    'marginTop','marginRight','marginBottom','marginLeft',
    'paddingTop','paddingRight','paddingBottom','paddingLeft',
    'borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth',
    'borderTopStyle','borderRightStyle','borderBottomStyle','borderLeftStyle',
    'borderTopColor','borderRightColor','borderBottomColor','borderLeftColor',
    'borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius',
    'fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing',
    'textTransform','textAlign','textDecorationLine','color','backgroundColor',
    'backgroundImage','backgroundSize','backgroundPosition','backgroundRepeat',
    'boxShadow','opacity','overflowX','overflowY','zIndex','whiteSpace','textOverflow',
    'cursor','transform','visibility'
  ];
  const ATTR_NAMES = new Set(['href','type','placeholder','alt','title','for','name','role','disabled',
    'checked','selected','readonly','required','value','src','target','rel']);
  const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
  const INFRA_SKIP = '.state-switch,.state-demo,.app-veil';
  const directText = (el) => {
    const parts = [];
    for (const child of el.childNodes) {
      if (child.nodeType === 3) { const t = norm(child.textContent); if (t) parts.push(t); }
    }
    return parts.join(' ').slice(0, 400);
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!(r.width > 0 && r.height > 0)) return false;
    if (!(r.right > 0 && r.left < window.innerWidth)) return false;
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0' && cs.display !== 'contents';
  };
  const isNoise = (el) => noiseSelectors.some((sel) => { try { return el.matches(sel) || el.closest(sel); } catch { return false; } });
  const collectAttrs = (el) => {
    const attrs = {};
    for (const a of el.attributes) {
      const name = a.name;
      if (ATTR_NAMES.has(name) || name.startsWith('data-') || name.startsWith('aria-')) attrs[name] = a.value;
    }
    return attrs;
  };
  const pseudoOf = (el, which) => {
    const cs = getComputedStyle(el, which);
    const content = cs.content;
    if (!content || content === 'none' || content === 'normal') return null;
    return {
      position: cs.position, display: cs.display, color: cs.color,
      backgroundColor: cs.backgroundColor, fontSize: cs.fontSize, fontWeight: cs.fontWeight,
      width: cs.width, height: cs.height, borderTopWidth: cs.borderTopWidth,
      borderTopColor: cs.borderTopColor, content: content.slice(0, 80),
      transform: cs.transform, top: cs.top, left: cs.left, right: cs.right, bottom: cs.bottom,
    };
  };
  const controlLabel = (el) => norm(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || el.getAttribute('title') || '').slice(0, 120);
  const elements = [];
  const controls = [];
  const bgImageUrls = new Set();
  const brokenImages = [];
  const walk = (el, parentIdx) => {
    if (!el || !el.tagName) return;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(el.tagName)) return;
    if (el.matches && el.matches(INFRA_SKIP)) return;
    if (isNoise(el)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return;
    if (cs.display === 'contents' || (tag === 'div' && el.id === 'root')) {
      for (const child of el.children) walk(child, parentIdx);
      return;
    }
    if (!visible(el)) return;
    if (cs.backgroundImage && cs.backgroundImage !== 'none') {
      const re = /url\\((['"]?)([^'")]+)\\1\\)/g;
      let m;
      while ((m = re.exec(cs.backgroundImage))) {
        if (!/^data:/.test(m[2])) bgImageUrls.add(new URL(m[2], document.baseURI).href);
      }
    }
    const r = el.getBoundingClientRect();
    const idx = elements.length;
    const attrs = collectAttrs(el);
    const cls = el.className && typeof el.className === 'string' ? el.className : '';
    const styles = {};
    for (const p of STYLE_PROPS) styles[p] = cs[p];
    const isSvg = tag === 'svg';
    const rec = {
      idx, parent: parentIdx, tag, id: el.id || '', cls, attrs, styles,
      text: directText(el),
      rect: {
        x: +(r.left + window.scrollX).toFixed(1), y: +(r.top + window.scrollY).toFixed(1),
        w: +r.width.toFixed(1), h: +r.height.toFixed(1),
      },
      pseudo: { before: pseudoOf(el, '::before'), after: pseudoOf(el, '::after') },
      svgPaths: isSvg ? el.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse').length : 0,
      testid: el.getAttribute('data-testid') || '',
      role: el.getAttribute('role') || '',
    };
    elements.push(rec);
    if (el.matches && el.matches('button, a[href], input, select, textarea, [role=button], [data-toggle], [data-v]')) {
      controls.push({
        idx, tag, cls,
        text: controlLabel(el),
        ariaLabel: el.getAttribute('aria-label') || '',
        placeholder: el.getAttribute('placeholder') || '',
        type: el.getAttribute('type') || '',
        href: el.getAttribute('href') || '',
        role: el.getAttribute('role') || '',
        id: el.id || '',
        disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
        checked: el.checked === true || el.getAttribute('aria-checked') === 'true',
        selected: el.getAttribute('aria-selected') || (el.selected === true ? 'true' : ''),
        dataAttrs: collectAttrs(el),
      });
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      if (src && el.complete && el.naturalWidth === 0) brokenImages.push({ kind: 'img', src });
    }
    if (!isSvg) for (const child of el.children) walk(child, idx);
  };
  walk(document.body, -1);
  const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  return {
    url: location.href, title: document.title,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    scroll: { overflowX: scrollWidth > window.innerWidth + 1, scrollWidth, innerWidth: window.innerWidth },
    elements, controls, brokenImages, bgImageUrls: [...bgImageUrls],
    counts: { elements: elements.length, controls: controls.length },
  };
`);

/** Проверка доступности фоновых картинок (только http/https; file:// не трогаем). */
const bgCheckFn = new Function('urls', `
  return Promise.all((urls || []).map(async (u) => {
    if (!/^https?:/i.test(u)) return { url: u, skipped: true };
    try {
      const res = await fetch(u, { method: 'GET', signal: AbortSignal.timeout(8000) });
      return { url: u, status: res.status, broken: !res.ok };
    } catch (e) {
      return { url: u, status: 0, broken: true, error: String(e && e.message || e) };
    }
  }));
`);

/** Собирает полное дерево, контролы и диагностику со страницы. */
export async function collectTree(page, { noiseSelectors = [] } = {}) {
  const data = await page.evaluate(collectFn, { noiseSelectors });
  const bgChecks = data.bgImageUrls && data.bgImageUrls.length
    ? await page.evaluate(bgCheckFn, data.bgImageUrls).catch(() => [])
    : [];
  const brokenBg = bgChecks.filter((x) => x && x.broken);
  return {
    ...data,
    brokenImages: [...(data.brokenImages || []), ...brokenBg.map((x) => ({ kind: 'bg', src: x.url, status: x.status }))],
  };
}
