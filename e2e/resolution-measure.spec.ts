import { test, expect } from '@playwright/test';

import { loginViaUi } from './helpers/auth';

/**
 * Замер экрана «Разобрать» (/resolution) на 390×844 и 1440×900.
 *
 * Критерии приёмки (решения оркестратора 05.12.2026):
 *  1. нет горизонтального скролла страницы;
 *  2. все кнопки (кроме скрытых) не меньше 44×44 на телефоне и 32×32 на вебе
 *     (решение владельца 12.12.2026: на вебе — как в макете, .btn-sm 32);
 *  3. тексты не обрезаны посреди слова (нет ellipsis/обрезки в измеряемых
 *     элементах экрана — заголовок карточки и подписи).
 *
 * Запуск в mock-режиме под admin: mock-сервер отдаёт отчёт /admin/resolution
 * с демо-набором расхождений, иначе на чистом моке разбирать нечего.
 */
const ADMIN = { email: 'admin@provision.app', password: 'password123' };
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1440x900', width: 1440, height: 900 },
];

for (const vp of VIEWPORTS) {
  test(`/resolution @ ${vp.name}: нет гор. скролла, кнопки ≥44, тексты целы`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await loginViaUi(page, ADMIN.email, ADMIN.password);
    await page.goto('/resolution');
    await expect(page.getByTestId('resolution-page')).toBeVisible({ timeout: 20_000 });
    // ждём, пока отчёт отрисуется (или пустое состояние)
    await expect(
      page.getByTestId('resolution-list').or(page.getByTestId('resolution-empty')),
    ).toBeVisible({ timeout: 20_000 });

    // --- 1. горизонтальный скролл
    const scroll = await page.evaluate(() => {
      const html = document.documentElement;
      let widest = { sel: '', w: 0 };
      document.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > widest.w) {
          widest = {
            sel: el.tagName.toLowerCase() +
              (typeof el.className === 'string' && el.className
                ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
                : ''),
            w: Math.round(r.width),
          };
        }
      });
      // элементы, реально вылезающие за правый край вьюпорта
      const overflowing: string[] = [];
      document.querySelectorAll('[data-testid="resolution-page"] *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > html.clientWidth + 1) {
          overflowing.push(el.tagName.toLowerCase() + ' right=' + Math.round(r.right));
        }
      });
      return {
        scrollWidth: html.scrollWidth,
        clientWidth: html.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        widest,
        overflowing: overflowing.slice(0, 5),
      };
    });
    console.warn(`[${vp.name}] scrollWidth=${scroll.scrollWidth} clientWidth=${scroll.clientWidth} body=${scroll.bodyScrollWidth} widest=${scroll.widest.sel}:${scroll.widest.w}px overflowing=${JSON.stringify(scroll.overflowing)}`);
    expect(scroll.scrollWidth, 'страница не шире вьюпорта').toBeLessThanOrEqual(scroll.clientWidth + 1);
    expect(scroll.overflowing, 'ни один элемент экрана не вылезает за правый край').toEqual([]);

    // --- 2. тач-таргеты
    const buttons = await page.evaluate(() => {
      const out: Array<{ label: string; w: number; h: number }> = [];
      document.querySelectorAll('button, a[role="tab"], [role="tab"]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || st.visibility === 'hidden' || st.display === 'none') return;
        // кнопки вне экрана «Разобрать» (сайдбар, шапка) не считаем: их размеры — не наша зона
        if (!el.closest('[data-testid="resolution-page"]')) return;
        out.push({
          label: (el.textContent ?? '').trim().slice(0, 40) || el.getAttribute('aria-label') || '?',
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      });
      return out;
    });
    /* k1855/k1614: порог зависит от размера экрана — решение владельца 12.12.2026
       «всё по макету». На ТЕЛЕФОНЕ действует WCAG 2.5.5: зона нажатия ≥44×44,
       и правила разбора поднимают вкладки и кнопки строк до 44 (resolution.css).
       На ВЕБЕ мышь, точность не грубая — размеры макетные: .seg-btn 36,
       .btn-sm 32 (web-app.css:30). Требовать 44 на 1440 значило бы требовать
       отклонения от макета, которое владелец не принял. */
    const minTarget = vp.width <= 767 ? 44 : 32;
    const tooSmall = buttons.filter((b) => b.w < minTarget || b.h < minTarget);
    console.warn(`[${vp.name}] buttons=${buttons.length} min=${minTarget} smallest=${JSON.stringify(buttons.sort((a, b) => a.h - b.h)[0])} tooSmall=${JSON.stringify(tooSmall)}`);
    expect(tooSmall, `кнопки экрана ≥${minTarget}×${minTarget} (${vp.width <= 767 ? 'телефон: WCAG' : 'веб: макет'})`).toEqual([]);

    // --- 3. тексты не обрезаны посреди слова
    const clipped = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll('[data-testid="resolution-page"] [data-testid="resolution-name"], [data-testid="resolution-page"] .resolution-card__stats, [data-testid="resolution-page"] .resolution-tab__label, [data-testid="resolution-page"] .resolution-badge').forEach((el) => {
        const st = getComputedStyle(el);
        // ellipsis = обрезка посреди слова (перенос по словам этого не даёт)
        if (st.textOverflow === 'ellipsis' && (el as HTMLElement).scrollWidth > el.clientWidth + 1) {
          out.push('ellipsis: ' + (el.textContent ?? '').slice(0, 30));
        }
        if (st.whiteSpace === 'nowrap' && (el as HTMLElement).scrollWidth > el.clientWidth + 1) {
          out.push('nowrap-overflow: ' + (el.textContent ?? '').slice(0, 30));
        }
      });
      return out;
    });
    console.warn(`[${vp.name}] clipped=${JSON.stringify(clipped)}`);
    expect(clipped, 'тексты не обрезаны посреди слова').toEqual([]);

    // --- 4. карточки в одну колонку на 390
    if (vp.width <= 480) {
      const cols = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.resolution-card')];
        if (cards.length < 2) return 1;
        const lefts = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left)));
        return lefts.size;
      });
      console.warn(`[${vp.name}] cardColumns=${cols}`);
      expect(cols, 'на телефоне карточки в одну колонку').toBe(1);
    }
  });
}
