// @vitest-environment happy-dom
/* k4889 · drawer карточки D2 (S3): табы, Save описания, ack обязательного комментария (счётчик)
   и удаление вложения через confirm. Разметка - card.html, поведение - штатный card.js прототипа. */
import { beforeAll, describe, expect, it } from 'vitest';
import cardHtml from '../../screens/raw/card.html?raw';

function $<T extends Element = Element>(selector: string): T {
  const node = document.querySelector(selector);
  if (!node) throw new Error('нет элемента ' + selector);
  return node as T;
}

function click(target: Element) {
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function buttonByText(container: ParentNode, text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((node) => node.textContent?.trim() === text);
  if (!found) throw new Error('нет кнопки ' + text);
  return found;
}

beforeAll(async () => {
  document.documentElement.setAttribute('data-theme', 'light');
  // iframe-подложка под оверлеем не нужна: happy-dom пытается грузить её страницу и шумит в stderr.
  document.body.innerHTML = cardHtml.replace(/<iframe[\s\S]*?<\/iframe>/, '');
  // card.js вешает поведение на разметку при импорте, поэтому импорт - один раз на файл.
  await import('../card.js');
});

describe('drawer: табы', () => {
  it('таб переключает data-state и aria-selected', () => {
    const comments = $('[data-tab="comments"]');
    click(comments);
    expect(document.documentElement.getAttribute('data-state')).toBe('comments');
    expect(comments.getAttribute('aria-selected')).toBe('true');
    expect($('[data-tab="description"]').getAttribute('aria-selected')).toBe('false');
  });
});

describe('drawer: описание', () => {
  it('Save включается только при правке, снимает dirty-точку и пишет состояние', () => {
    const area = $('#md-area') as HTMLTextAreaElement;
    const save = $('#save-desc') as HTMLButtonElement;
    const dot = $('#desc-dot') as HTMLElement;
    expect(save.disabled).toBe(true);
    expect(dot.hidden).toBe(true);

    area.value += '\n- новый пункт';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    expect(save.disabled).toBe(false);
    expect(dot.hidden).toBe(false);
    expect($('#save-state').textContent).toContain('Не сохранено');

    click(save);
    expect(save.disabled).toBe(true);
    expect(dot.hidden).toBe(true);
    expect($('#save-state').textContent).toContain('Сохранено');
    expect(document.body.textContent).toContain('Описание сохранено');
  });
});

describe('drawer: ack обязательного комментария', () => {
  it('подтверждение прочтения увеличивает счётчик прочитавших', () => {
    click($('[data-tab="comments"]'));
    const first = $('.comment');
    expect(first.querySelector('.comment-read')?.textContent).toBe('прочитано 2/3');
    const ack = first.querySelector('[data-ack]');
    expect(ack).not.toBeNull();

    click(ack!);
    const updated = $('.comment');
    expect(updated.querySelector('.comment-read')?.textContent).toBe('прочитано 3/3');
    expect(updated.querySelector('.comment-acked')?.textContent).toContain('Прочтение подтверждено');
    expect(updated.querySelector('[data-ack]')).toBeNull();
    expect(document.body.textContent).toContain('Прочтение подтверждено');
  });
});

describe('drawer: вложения', () => {
  it('удаление спрашивает confirm: отмена сохраняет файл, «Удалить» убирает', () => {
    click($('[data-tab="attachments"]'));
    const before = document.querySelectorAll('#attach-grid .thumb').length;
    expect(before).toBe(3);

    click($('#attach-grid [data-remove]'));
    const confirm = $('#confirm') as HTMLElement;
    expect(confirm.hidden).toBe(false);
    expect($('#confirm-title').textContent).toBe('Удалить вложение?');
    expect($('#confirm-text').textContent).toContain('board.png');

    click(buttonByText($('#confirm-actions'), 'Отмена'));
    expect(confirm.hidden).toBe(true);
    expect(document.querySelectorAll('#attach-grid .thumb').length).toBe(before);

    click($('#attach-grid [data-remove]'));
    click(buttonByText($('#confirm-actions'), 'Удалить'));
    expect(document.querySelectorAll('#attach-grid .thumb').length).toBe(before - 1);
    expect($('#attachments-count').textContent).toBe(String(before - 1));
    expect(document.body.textContent).toContain('Вложение удалено');
  });
});