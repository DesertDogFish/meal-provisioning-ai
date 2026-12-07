/**
 * Unit-тесты фокус-ловушки оверлеев (план 2026-10-31-ux-audit-visual-inspection, п.14).
 * Закрывают ветки: фильтрация невидимых элементов, пустой оверлей, фокус вне цикла,
 * циклический Tab/Shift+Tab.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { focusableIn, trapTab } from './focusTrap';

function makeRoot(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focusableIn', () => {
  it('null → пусто', () => {
    expect(focusableIn(null)).toEqual([]);
  });

  it('фильтрует disabled/hidden/inert/aria-hidden/sr-only', () => {
    const root = makeRoot(`
      <button id="ok">ok</button>
      <button disabled>disabled</button>
      <a href="/x">link</a>
      <a>без href</a>
      <input type="hidden" />
      <input />
      <div hidden><button>hidden</button></div>
      <div inert><button>inert</button></div>
      <div aria-hidden="true"><button>aria</button></div>
      <button class="sr-only">sr</button>
      <span tabindex="-1">skip</span>
      <span tabindex="0">tabbable</span>
    `);
    const ids = focusableIn(root).map((el) => el.id || el.tagName.toLowerCase());
    expect(ids).toEqual(['ok', 'a', 'input', 'span']);
  });
});

describe('trapTab', () => {
  const event = (key: string, shiftKey = false) => ({
    key,
    shiftKey,
    preventDefault: vi.fn(),
  });

  it('не Tab → ничего не делает', () => {
    const root = makeRoot('<button>a</button>');
    const e = event('Enter');
    trapTab(e, root);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('null root / пустой оверлей → без падения; пустой перехватывает Tab', () => {
    const e1 = event('Tab');
    trapTab(e1, null);
    expect(e1.preventDefault).not.toHaveBeenCalled();

    const empty = makeRoot('<div>no focusable</div>');
    const e2 = event('Tab');
    trapTab(e2, empty);
    expect(e2.preventDefault).toHaveBeenCalled();
  });

  it('фокус вне цикла → уводит на первый элемент', () => {
    const root = makeRoot('<button id="first">1</button><button id="second">2</button>');
    const e = event('Tab');
    trapTab(e, root);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe('first');
  });

  it('Tab по кругу: последний → первый, Shift+Tab: первый → последний', () => {
    const root = makeRoot('<button id="first">1</button><button id="second">2</button>');
    const first = root.querySelector<HTMLElement>('#first')!;
    const second = root.querySelector<HTMLElement>('#second')!;

    first.focus();
    const e1 = event('Tab');
    trapTab(e1, root);
    expect(document.activeElement).toBe(second);

    const e2 = event('Tab');
    trapTab(e2, root);
    expect(document.activeElement).toBe(first);

    const e3 = event('Tab', true);
    trapTab(e3, root);
    expect(document.activeElement).toBe(second);
  });
});
