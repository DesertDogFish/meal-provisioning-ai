/**
 * k4008: оркестрация mock-digest: открыть макет, собрать DOM/CSS/поведение,
 * записать артефакты в outDir и вернуть сводку для stdout.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

import { collectMock } from './collect.mjs';
import { extractCss } from './css.mjs';
import { buildBehavior, analyzeBehavior, formatBehaviorIndex, extractJsonConstants } from './behavior.mjs';
import { buildSkeleton } from './skeleton.mjs';
import { formatTree, formatMeasurements } from './tree.mjs';
import { applyMockStage, waitForStable } from '../parity/lib/session.mjs';
import { capturePageShots } from '../parity/lib/shots.mjs';

async function waitMockLoader(page) {
  await page.waitForFunction(() => {
    const l = document.querySelector('.page-loader');
    if (!l) return true;
    const cs = getComputedStyle(l);
    return cs.opacity === '0' || cs.display === 'none' || l.hidden;
  }, { timeout: 9000 }).catch(() => {});
  await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await page.waitForTimeout(350);
}

const controlBehaviorRefs = (control, index) => {
  const lines = new Set();
  const selList = index.selectors || [];
  const hit = (selector) => {
    const s = selList.find((x) => x.selector === selector);
    if (s) for (const ln of s.lines) lines.add(ln);
  };
  if (control.id) hit('#' + control.id);
  for (const c of String(control.cls || '').split(/\s+/).filter(Boolean)) hit('.' + c);
  for (const pair of control.attrs || []) {
    if (pair[0].startsWith('data-')) hit('[' + pair[0] + ']');
  }
  if (!lines.size) return '-';
  return 'L' + [...lines].sort((a, b) => a - b).slice(0, 6).join(',');
};

const controlSelector = (c) => {
  const cls = String(c.cls || '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => '.' + x).join('');
  return c.tag + (c.id ? '#' + c.id : '') + cls;
};

function controlAttrsBrief(c) {
  const out = [];
  for (const [name, value] of c.attrs || []) {
    if (name === 'class' || name === 'id' || name === 'style') continue;
    if (name.startsWith('aria-') || name.startsWith('data-') || ['type', 'href', 'placeholder', 'role', 'disabled', 'selected'].includes(name)) {
      out.push(name + '=' + String(value).replace(/\s+/g, ' ').slice(0, 18));
    }
    if (out.length >= 3) break;
  }
  return out.join(' ');
}

function buildDigestMarkdown(ctx) {
  const { opts, sourceBytes, collect, css, behaviorBundle, behaviorIndex, limits, shots, fileNames, skeleton } = ctx;
  const treeFmt = formatTree(collect.tree, { maxLines: limits.tree });
  const measureFmt = formatMeasurements(collect.tree, collect.measurements, { maxLines: limits.measure });
  const lines = [];
  lines.push('# mock-digest: ' + opts.slug);
  lines.push('');
  lines.push('## 1. Шапка');
  lines.push('- исходник: provisions/design-lab/' + opts.mockName + ' (' + sourceBytes + ' B)');
  lines.push('- ширина ' + opts.width + '; тема ' + (opts.theme || collect.htmlTheme || 'default') + '; стадия ' + (opts.stage || '—'));
  lines.push('- узлов ' + collect.counts.nodes + ', контролов ' + collect.counts.controls
    + ', скрытых ' + collect.counts.hidden + ', CSS ' + css.keptRules + '/' + css.totalRules
    + ', скриптов ' + behaviorBundle.chunks.length + ', функций ' + behaviorIndex.functions.length);
  lines.push('- инфраструктура макета (.page-loader/.state-switch/.state-demo/.app-veil) пропущена');
  lines.push('');
  lines.push('## 2. Дерево видимых элементов (tag.class#id[attr]{text})');
  lines.push('```');
  lines.push(...treeFmt.lines);
  lines.push('```');
  lines.push('');
  lines.push('## 3. Замеры (одна строка на элемент)');
  lines.push('```');
  lines.push(...measureFmt.lines);
  lines.push('```');
  lines.push('');
  lines.push('## 4. Перепись контролов (' + collect.controls.length + ')');
  for (const c of collect.controls.slice(0, limits.controls)) {
    const label = (c.text || '').replace(/\s+/g, ' ').slice(0, 24);
    const attrs = controlAttrsBrief(c);
    lines.push('- ' + c.idx + ' ' + controlSelector(c) + (label ? ' «' + label + '»' : '') + (attrs ? ' ' + attrs : '') + ' → ' + controlBehaviorRefs(c, behaviorIndex));
  }
  if (collect.controls.length > limits.controls) lines.push('- … ещё ' + (collect.controls.length - limits.controls) + ' контролов (digest.json)');
  lines.push('');
  lines.push('## 5. Индекс поведения');
  lines.push('- функции (' + behaviorIndex.functions.length + '): ' + behaviorIndex.functions.slice(0, 12).map((f) => f.name + ':L' + f.line).join(', ') + (behaviorIndex.functions.length > 12 ? ', …' : ''));
  lines.push('- addEventListener (' + behaviorIndex.listeners.length + '): ' + behaviorIndex.listeners.slice(0, 6).map((l) => 'L' + l.line + (l.event ? ' ' + l.event : '')).join(', ') + (behaviorIndex.listeners.length > 6 ? ', …' : ''));
  lines.push('- селекторов ' + behaviorIndex.selectors.length + ', data-* ' + behaviorIndex.dataAttrs.length + '; подробно behavior-index.md / behavior.js');
  lines.push('');
  lines.push('## 6. Кандидаты состояний/подэкранов');
  const hiddenShown = collect.hidden.slice(0, 6).map((h) => h.tag + (h.id ? '#' + h.id : '') + (h.cls ? '.' + h.cls.split(/\s+/).slice(0, 2).join('.') : '') + '(' + h.reason + ')');
  lines.push('- скрытых: ' + collect.hidden.length + (hiddenShown.length ? ' — ' + hiddenShown.join(', ') : ''));
  const refsShown = behaviorIndex.stateRefs.slice(0, limits.refs).map((r) => 'L' + r.line + ': ' + r.snippet.slice(0, 45).replace(/\s+/g, ' '));
  lines.push('- переключатели в скрипте: ' + (refsShown.length ? '' : 'не найдены'));
  for (const r of refsShown) lines.push('  - ' + r);
  lines.push('- финальный список подтверждает человек/агент');
  lines.push('');
  lines.push('## 7. Классы и CSS');
  lines.push('- классы CSS (' + css.usedClasses.length + '): ' + css.usedClasses.slice(0, 24).join(' ') + (css.usedClasses.length > 24 ? ' …' : ''));
  lines.push('- CSS-правил: ' + css.totalRules + ' всего, ' + css.keptRules + ' оставлено; keyframes: '
    + (css.usedAnimations.length ? css.usedAnimations.join(', ') : '—'));
  lines.push('- токены не дублируются: src/styles/ и provisions/design-lab/tokens.css');
  lines.push('- файлы: ' + fileNames.join(', ') + (shots ? ' + shot-top.png/shot-full.png' : ''));
  lines.push('- Skeleton.tsx: ' + (skeleton ? (skeleton.usedStyle ? 'inline style → CSSProperties' : 'без inline style') : 'отключён (--no-skeleton)') + '; черновик, демо-данные макета в прод не копировать');
  return lines.join('\n');
}

/** Открывает макет, снимает скриншоты (если нужно) и собирает DOM/CSS. */
async function captureMock(opts) {
  const height = opts.width <= 640 ? 844 : 900;
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  try {
    const context = await browser.newContext({
      viewport: { width: opts.width, height },
      serviceWorkers: 'block',
      extraHTTPHeaders: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
    });
    const page = await context.newPage();
    try {
      await page.goto(pathToFileURL(opts.mockFile).href, { waitUntil: 'load' });
      if (opts.theme) await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), opts.theme);
      await waitMockLoader(page);
      if (opts.stage) {
        const res = await applyMockStage(page, opts.stage);
        if (!res.ok) throw new Error('стадия не собралась: ' + (res.detail || opts.stage));
        await page.waitForTimeout(350);
        await waitForStable(page);
      }
      let shots = null;
      if (opts.shots) {
        await page.waitForTimeout(200);
        shots = await capturePageShots(page, opts.outDir);
      }
      const collect = await collectMock(page);
      const css = await extractCss(page);
      return { collect, css, shots };
    } finally {
      await context.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

const FILE_NAMES = {
  digestMd: 'digest.md', digestJson: 'digest.json', markupHtml: 'markup.html',
  behaviorJs: 'behavior.js', behaviorIndexMd: 'behavior-index.md',
  skeletonCss: 'skeleton.css', skeletonTsx: 'Skeleton.tsx', dataJson: 'data.json',
};

function makeFileSet(opts, dataConstants) {
  fs.mkdirSync(opts.outDir, { recursive: true });
  const keys = ['digestMd', 'digestJson', 'markupHtml', 'behaviorJs', 'behaviorIndexMd'];
  if (!opts.noSkeleton) keys.push('skeletonCss', 'skeletonTsx');
  if (dataConstants) keys.push('dataJson');
  const files = Object.fromEntries(keys.map((k) => [k, path.join(opts.outDir, FILE_NAMES[k])]));
  return { files, fileNames: keys.map((k) => FILE_NAMES[k]) };
}

/** Подбирает лимиты строк дайджеста под бюджет (2-8 KB и <=~половины/10% исходника). */
function buildDigestWithBudget(ctx) {
  const { sourceBytes } = ctx;
  const targetBytes = Math.min(8000, Math.max(3500, Math.floor(sourceBytes * 0.5)));
  const limits = { tree: 160, measure: 80, controls: 60, refs: 5 };
  let digestMd = '';
  for (let round = 0; round < 90; round += 1) {
    digestMd = buildDigestMarkdown({ ...ctx, limits });
    if (Buffer.byteLength(digestMd) <= targetBytes) break;
    if (limits.measure > 6) limits.measure = Math.max(6, Math.floor(limits.measure * 0.75));
    else if (limits.controls > 8) limits.controls = Math.max(8, Math.floor(limits.controls * 0.85));
    else if (limits.refs > 2) limits.refs = Math.max(2, limits.refs - 1);
    else if (limits.tree > 28) limits.tree = Math.max(28, Math.floor(limits.tree * 0.9));
    else break;
  }
  const treeFmt = formatTree(ctx.collect.tree, { maxLines: limits.tree });
  const measureFmt = formatMeasurements(ctx.collect.tree, ctx.collect.measurements, { maxLines: limits.measure });
  return { digestMd, limits, treeFmt, measureFmt, targetBytes };
}

function buildDigestJson(ctx) {
  const { opts, sourceBytes, collect, css, behaviorBundle, behaviorIndex, shots, files, limits, targetBytes } = ctx;
  return {
    slug: opts.slug, mock: opts.mockName, sourceBytes, width: opts.width,
    theme: opts.theme || collect.htmlTheme || null, stage: opts.stage || null,
    counts: { ...collect.counts, cssTotal: css.totalRules, cssKept: css.keptRules, scripts: behaviorBundle.chunks.length },
    digestTargetBytes: targetBytes, digestLimits: limits,
    controls: collect.controls, hidden: collect.hidden,
    behavior: {
      functions: behaviorIndex.functions, listeners: behaviorIndex.listeners,
      selectors: behaviorIndex.selectors, dataAttrs: behaviorIndex.dataAttrs, stateRefs: behaviorIndex.stateRefs,
    },
    css: { totalRules: css.totalRules, keptRules: css.keptRules, usedClasses: css.usedClasses, usedAnimations: css.usedAnimations, cssomClosed: css.cssomClosed },
    measurements: collect.measurements, tree: collect.tree,
    shots: shots ? { top: shots.top, full: shots.full } : null,
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, path.relative(process.cwd(), v).replace(/\\/g, '/')])),
  };
}

function writeOutputs(ctx) {
  const { opts, collect, css, behaviorBundle, behaviorIndex, dataConstants, skeleton, files, digestMd } = ctx;
  fs.writeFileSync(files.digestMd, digestMd + '\n');
  fs.writeFileSync(files.markupHtml, '<!doctype html>\n<html lang="ru"><head><meta charset="utf-8"><title>'
    + String(collect.title || opts.slug) + '</title></head><body>\n' + collect.visibleHtml + '\n</body></html>\n');
  fs.writeFileSync(files.behaviorJs, behaviorBundle.text + '\n');
  fs.writeFileSync(files.behaviorIndexMd, formatBehaviorIndex(behaviorBundle, behaviorIndex, collect.hidden) + '\n');
  if (!opts.noSkeleton) {
    fs.writeFileSync(files.skeletonCss, css.css + '\n');
    fs.writeFileSync(files.skeletonTsx, skeleton.tsx);
  }
  if (dataConstants) fs.writeFileSync(files.dataJson, JSON.stringify(dataConstants, null, 2) + '\n');
  fs.writeFileSync(files.digestJson, JSON.stringify(buildDigestJson(ctx), null, 1) + '\n');
}

function buildSummary(ctx) {
  const { opts, sourceBytes, collect, shots, files, targetBytes, measureFmt, treeFmt, limits, digestJson } = ctx;
  const stat = (p) => fs.statSync(p).size;
  return {
    slug: opts.slug, mock: opts.mockName, sourceBytes,
    digestBytes: stat(files.digestMd),
    ratioPercent: +(stat(files.digestMd) / sourceBytes * 100).toFixed(1),
    targetBytes, counts: digestJson.counts,
    measurementsTotal: measureFmt.total, measurementsShown: measureFmt.shown,
    treeTotal: treeFmt.total, treeShown: treeFmt.shown,
    controlsShown: Math.min(collect.controls.length, limits.controls),
    outDir: opts.outDir,
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, { path: v, bytes: stat(v) }])),
    shots: shots ? { top: shots.top, full: shots.full } : null,
  };
}

/** Главная функция: возвращает сводку и пишет артефакты. */
export async function runDigest(opts) {
  const sourceBytes = fs.statSync(opts.mockFile).size;
  const { collect, css, shots } = await captureMock(opts);
  const behaviorBundle = buildBehavior(collect.scripts, opts.mockFile);
  const behaviorIndex = analyzeBehavior(behaviorBundle);
  const dataConstants = extractJsonConstants(behaviorBundle.text);
  const skeleton = opts.noSkeleton ? null : buildSkeleton(collect.tree, behaviorIndex);
  const { files, fileNames } = makeFileSet(opts, dataConstants);
  const base = { opts, sourceBytes, collect, css, behaviorBundle, behaviorIndex, dataConstants, skeleton, shots, files, fileNames };
  const budget = buildDigestWithBudget(base);
  const ctx = { ...base, ...budget, digestMd: budget.digestMd };
  writeOutputs(ctx);
  const digestJson = buildDigestJson(ctx);
  return buildSummary({ ...ctx, digestJson });
}
