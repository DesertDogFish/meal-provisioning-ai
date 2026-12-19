// @vitest-environment happy-dom
/* k4889 · тосты S8: действия (до 2), дефолтные «Открыть/Скрыть», стек не больше 4.
   Дедуп и авто-скрытие уже покрыты D4-тестами; здесь - непокрытая часть поведения. */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { Toasts } from '../Toasts';
import { PanelProvider, usePanel } from '../panelStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(ui: ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(ui));
  return host;
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = '';
});

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function Harness() {
  const { state, toast } = usePanel();
  return (
    <>
      <button
        type="button"
        data-push-actions
        onClick={() =>
          toast('warning', 'Нужно решение', 'k4687', {
            actions: [
              { label: 'Принять', cardId: 'k4687' },
              { label: 'Вернуть' },
              { label: 'Третье' },
            ],
          })
        }
      >
        push-actions
      </button>
      <button
        type="button"
        data-push-href
        onClick={() =>
          toast('accent', 'Релиз готов', 'rel-17.12', { actions: [{ label: 'Открыть релиз', href: '/release' }] })
        }
      >
        push-href
      </button>
      <button type="button" data-push-default onClick={() => toast('danger', 'CI красный', 'k4687', { cardId: 'k4687' })}>
        push-default
      </button>
      <button
        type="button"
        data-push-many
        onClick={() => ['один', 'два', 'три', 'четыре', 'пять'].forEach((title) => toast('accent', title))}
      >
        push-many
      </button>
      <span data-drawer>{state.drawerCardId ?? '-'}</span>
    </>
  );
}

function render() {
  return mount(
    <PanelProvider>
      <Harness />
      <Toasts />
    </PanelProvider>,
  );
}

describe('тосты: действия', () => {
  it('показывает не больше двух действий и режет третий', () => {
    const host = render();
    click(host.querySelector('[data-push-actions]')!);
    const labels = [...document.querySelectorAll('.toast-actions button, .toast-actions a')].map((n) => n.textContent);
    expect(labels).toEqual(['Принять', 'Вернуть']);
  });

  it('действие с cardId открывает drawer, действие без него скрывает тост', () => {
    const host = render();
    click(host.querySelector('[data-push-actions]')!);
    expect(host.querySelector('[data-drawer]')?.textContent).toBe('-');

    click([...document.querySelectorAll('.toast-actions button')].find((b) => b.textContent === 'Принять')!);
    expect(host.querySelector('[data-drawer]')?.textContent).toBe('k4687');
    expect(document.querySelectorAll('.toast').length).toBe(1);

    click([...document.querySelectorAll('.toast-actions button')].find((b) => b.textContent === 'Вернуть')!);
    expect(document.querySelectorAll('.toast').length).toBe(0);
  });

  it('действие-ссылка рендерится ссылкой с href', () => {
    const host = render();
    click(host.querySelector('[data-push-href]')!);
    const link = document.querySelector('.toast-actions a');
    expect(link?.textContent).toBe('Открыть релиз');
    expect(link?.getAttribute('href')).toBe('/release');
  });

  it('без actions по умолчанию «Открыть» (по карточке) и «Скрыть»', () => {
    const host = render();
    click(host.querySelector('[data-push-default]')!);
    expect([...document.querySelectorAll('.toast-actions button')].map((n) => n.textContent)).toEqual([
      'Открыть', 'Скрыть',
    ]);
  });

  it('в стеке остаются последние 4 тоста', () => {
    const host = render();
    click(host.querySelector('[data-push-many]')!);
    const titles = [...document.querySelectorAll('.toast-title')].map((n) => n.textContent);
    expect(titles).toEqual(['два', 'три', 'четыре', 'пять']);
  });
});
