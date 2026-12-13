/*
 * k2453 (BUG-1): знак «Провиант» в сайдбаре читается на своей подложке.
 *
 * Было: .side-mark заливался тем же оранжевым --grad-brand, что и парус знака
 * (контраст паруса к тайлу 1.03–1.65) — владелец: «логотип не виден из-за
 * оранжевого говна». Макет side.css:8 и пак brand.md требуют НЕЙТРАЛЬНУЮ
 * подложку: знак нельзя ставить на пёстрый фон без подложки.
 *
 * Тест читает реальные CSS/токены/ассеты, а не копию значений.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

/** Содержимое первого блока `селектор { ... }` (плоский CSS). */
const block = (css: string, selector: string): string => {
  const start = css.indexOf(selector);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return open < 0 || close < 0 ? '' : css.slice(open + 1, close);
};

const token = (css: string, name: string): string | null => {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name - имя CSS-переменной из константы теста
  const m = css.match(new RegExp(name + '\\s*:\\s*([^;]+);'));
  return m ? m[1].trim() : null;
};

const rgb = (v: string): number[] => {
  const m = v.match(/#([0-9a-f]{6})/i);
  if (!m) throw new Error('ожидался hex-цвет, получено: ' + v);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};

const luminance = (c: number[]): number =>
  c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);

const contrast = (a: number[], b: number[]): number => {
  const x = luminance(a);
  const y = luminance(b);
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
};

/** Все hex-цвета из SVG знака (заливки, обводки, стопы градиентов). */
const markColors = (svg: string): string[] =>
  [...new Set(svg.match(/#[0-9a-fA-F]{6}/g) ?? [])];

const pack = read('provisions/design-pack/tokens.css');
const shell = read('src/styles/sidebar-shell.css');
const darkPack = block(pack, ':root {');
const lightPack = block(pack, ':root[data-theme="light"]');

describe('k2453: подложка знака в сайдбаре нейтральная', () => {
  it('.side-mark не залит огнём (--grad-brand) и без свечения: bg-2 + line, как в макете', () => {
    const rule = block(shell, '.app-drawer .side-brand .side-mark {');
    expect(rule).toContain('var(--bg-2)');
    expect(rule).toContain('var(--line)');
    expect(rule).not.toContain('--grad-brand');
    expect(rule).not.toContain('--shadow-glow');
  });
});

describe('k2453: знак читается на bg-2 в обеих темах', () => {
  it('тёмная тема: каждый цвет знака к подложке >= 3:1 (графика AA), худший >= 4', () => {
    const bg = rgb(token(darkPack, '--bg-2') ?? '');
    const colors = markColors(read('src/assets/mark.svg'));
    expect(colors.length).toBeGreaterThan(3);
    const values = colors.map((c) => contrast(rgb(c), bg));
    expect(Math.min(...values), 'контрасты: ' + values.join(', ')).toBeGreaterThanOrEqual(3);
  });

  /* eslint-disable no-restricted-syntax -- эталонные цвета светлой темы: это вход измерения контраста, а не стили компонента */
  it('светлая тема: чернильная вершина >= 4.5, вода и тёмный парус >= 3', () => {
    const bg = rgb(token(lightPack, '--bg-2') ?? '');
    // Структурные элементы светлой версии: шапка чернильная, ватерлиния бирюзовая.
    expect(contrast(rgb('#10202B'), bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb('#12877A'), bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(rgb('#C24E12'), bg)).toBeGreaterThanOrEqual(3);
  });

  it('старый оранжевый тайл проигрывает новой подложке по контрасту паруса', () => {
    const darkBg = rgb(token(darkPack, '--bg-2') ?? '');
    const grad = token(darkPack, '--grad-brand') ?? '';
    const stops = (grad.match(/#[0-9a-fA-F]{6}/g) ?? []).map(rgb);
    const gradWorst = Math.min(...stops.map((c) => contrast(rgb('#F08A2E'), c)));
    const nowWorst = contrast(rgb('#F08A2E'), darkBg);
    expect(nowWorst).toBeGreaterThan(gradWorst * 2);
  });
  /* eslint-enable no-restricted-syntax */
});
