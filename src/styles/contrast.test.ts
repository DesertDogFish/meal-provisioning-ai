/**
 * k1719: доступность янтарного текста на подложке --accent-quiet.
 *
 * Светлая тема была 2.74:1 (amber-300 #D97418 на color-mix(amber-500 15%)):
 * ниже AA 4.5 для обычного текста (док этапов 12px/600). Тест читает реальные
 * токены из CSS и проверяет худшие поверхности, а не только белую из замера.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

/** Содержимое первого блока `selector { ... }` (плоский CSS без вложенных блоков). */
const block = (css: string, selector: string): string => {
  const start = css.indexOf(selector);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return open < 0 || close < 0 ? '' : css.slice(open + 1, close);
};

const token = (css: string, name: string): string | null => {
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name - имя CSS-переменной из константы теста
  const m = css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`));
  return m ? m[1].trim() : null;
};

const rgb = (v: string): number[] => {
  const m = v.match(/#([0-9a-f]{6})/i);
  if (!m) throw new Error(`ожидался hex-цвет, получено: ${v}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
};

/** Наложение полупрозрачного цвета на поверхность (как в браузере, с округлением до rgb). */
const over = (fg: number[], alpha: number, bg: number[]): number[] =>
  fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)));

const luminance = (c: number[]): number =>
  c
    .map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    })
    .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);

export const contrast = (a: number[], b: number[]): number => {
  const x = luminance(a);
  const y = luminance(b);
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
};

const pack = read('provisions/design-pack/tokens.css');
const app = read('src/styles/design-tokens.css');

const darkPack = block(pack, ':root {');
const lightPack = block(pack, ':root[data-theme="light"]');
const darkApp = block(app, ':root {');
const lightApp = block(app, ':root[data-theme="light"]');

/** Цвет янтарного текста на подложке: роль --accent-on-quiet, до фикса — --accent (amber-300). */
const textOnQuiet = (theme: 'dark' | 'light'): number[] => {
  const themePack = theme === 'light' ? lightPack : darkPack;
  const themeApp = theme === 'light' ? lightApp : darkApp;
  const role = token(themeApp, '--accent-on-quiet');
  if (role?.includes('--amber-700')) {
    return rgb(token(lightPack, '--amber-700') ?? token(lightPack, '--amber-300') ?? '');
  }
  if (role?.includes('--amber-300')) return rgb(token(themePack, '--amber-300') ?? '');
  // До k1719 роли нет: фактический цвет текста — --accent = --amber-300 текущей темы.
  return rgb(token(themePack, '--amber-300') ?? '');
};

/** Подложка --accent-quiet: 15 % amber-500 на поверхности. */
const quietOn = (theme: 'dark' | 'light', surface: number[]): number[] => {
  const themePack = theme === 'light' ? lightPack : darkPack;
  const mix = token(app, '--accent-quiet') ?? '';
  const alpha = Number(mix.match(/(\d+)%/)?.[1] ?? 15) / 100;
  return over(rgb(token(themePack, '--amber-500') ?? ''), alpha, surface);
};

const SURFACES: Record<'dark' | 'light', number[][]> = {
  dark: [[16, 29, 39]],
  light: [[255, 255, 255], [245, 242, 235], [238, 234, 225]],
};

const label = (surface: number[]) => `rgb(${surface.join(',')})`;

describe('k1719: янтарный текст на --accent-quiet проходит WCAG AA (4.5)', () => {
  it('роль --accent-on-quiet объявлена в обеих темах', () => {
    expect(token(darkApp, '--accent-on-quiet')).toBeTruthy();
    expect(token(lightApp, '--accent-on-quiet')).toBeTruthy();
  });

  it('тёмная тема не изменилась: роль = --amber-300 (#FFC46B)', () => {
    expect(token(darkApp, '--accent-on-quiet')).toContain('--amber-300');
  });

  for (const theme of ['dark', 'light'] as const) {
    for (const surface of SURFACES[theme]) {
      it(`${theme} ${label(surface)}: контраст ≥ 4.5`, () => {
        const value = contrast(textOnQuiet(theme), quietOn(theme, surface));
        expect(value, `контраст ${value} на ${label(surface)}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
