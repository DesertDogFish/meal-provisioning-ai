/**
 * k4008: вырезка CSS макета под видимые элементы и текущую ширину.
 * Выполняется в браузере (document.styleSheets), но только после загрузки страницы.
 */

const extractFn = new Function('arg', `
  "use strict";
  const INFRA = '.page-loader,.state-switch,.state-demo,.app-veil';
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  const isInfra = (el) => { try { return el.matches(INFRA) || el.closest(INFRA); } catch { return false; } };
  const targets = [document.body];
  for (const el of document.body.querySelectorAll('*')) {
    if (isInfra(el)) continue;
    if (visible(el)) targets.push(el);
  }
  const stripPseudo = (s) => s.replace(/::?[A-Za-z-]+(?:\\([^)]*\\))?/g, '').trim();
  const selectorMatches = (selectorText) => {
    const parts = String(selectorText || '').split(',').map((x) => stripPseudo(x.trim())).filter(Boolean);
    return parts.some((base) => {
      try { return targets.some((el) => el.matches(base)); } catch { return false; }
    });
  };
  const entries = [];
  const blocks = [];
  const blockByKey = new Map();
  const keyframeRules = [];
  const usedClasses = new Set();
  let totalRules = 0;
  let keptRules = 0;
  let totalSheets = 0;
  let readableSheets = 0;
  const pushEntry = (cssText, wraps) => {
    const key = wraps.join('||');
    let block = blockByKey.get(key);
    if (!block) { block = { wraps, lines: [] }; blockByKey.set(key, block); blocks.push(block); }
    block.lines.push(cssText);
    entries.push(cssText);
  };
  const processRule = (rule, wraps) => {
    const t = rule.type;
    if (t === 1) { // CSSStyleRule
      totalRules += 1;
      if (!selectorMatches(rule.selectorText)) return;
      keptRules += 1;
      for (const m of String(rule.selectorText).matchAll(/\\.([A-Za-z_][\\w-]*)/g)) usedClasses.add(m[1]);
      pushEntry(rule.cssText, wraps);
      return;
    }
    if (t === 4) { // CSSMediaRule
      let ok = false;
      try { ok = window.matchMedia(rule.conditionText).matches; } catch { ok = false; }
      if (!ok) return;
      for (const inner of rule.cssRules) processRule(inner, [...wraps, '@media ' + rule.conditionText]);
      return;
    }
    if (t === 12) { // CSSSupportsRule
      let ok = false;
      try { ok = window.CSS && CSS.supports ? CSS.supports(rule.conditionText) : false; } catch { ok = false; }
      if (!ok) return;
      for (const inner of rule.cssRules) processRule(inner, [...wraps, '@supports ' + rule.conditionText]);
      return;
    }
    if (t === 7) keyframeRules.push(rule);
    // @font-face / @import / @charset / @layer-обёртки не копируем
  };
  for (const sheet of document.styleSheets) {
    totalSheets += 1;
    let rules = null;
    try { rules = sheet.cssRules; readableSheets += 1; } catch { rules = null; }
    if (!rules) continue;
    for (const rule of rules) processRule(rule, []);
  }
  // анимации, реально используемые видимыми элементами
  const usedAnimations = new Set();
  for (const el of targets) {
    for (const which of [null, '::before', '::after']) {
      const name = getComputedStyle(el, which).animationName;
      if (name && name !== 'none') for (const n of name.split(',')) usedAnimations.add(n.trim());
    }
  }
  const keyframeCss = [];
  for (const rule of keyframeRules) {
    if (usedAnimations.has(rule.name)) keyframeCss.push(rule.cssText);
  }
  const wrapBlock = (block) => {
    let text = block.lines.join('\\n');
    for (let i = block.wraps.length - 1; i >= 0; i -= 1) {
      text = block.wraps[i] + ' {\\n' + text + '\\n}';
    }
    return text;
  };
  const parts = blocks.map(wrapBlock);
  if (keyframeCss.length) parts.push(keyframeCss.join('\\n'));
  return {
    css: parts.join('\\n'),
    totalRules, keptRules, totalSheets, readableSheets,
    usedClasses: [...usedClasses].sort(),
    usedAnimations: [...usedAnimations].sort(),
    cssomClosed: totalSheets > 0 && readableSheets === 0,
  };
`);

/** Извлекает CSS, релевантный видимым элементам макета при данной ширине/теме. */
export async function extractCss(page) {
  return page.evaluate(extractFn, {});
}
