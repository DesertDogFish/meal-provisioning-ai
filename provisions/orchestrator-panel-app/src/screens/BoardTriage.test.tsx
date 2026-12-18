// @vitest-environment happy-dom
/* k5277 · Triage-разбор смонтирован в доску: открытие по карточке Triage,
   локальное применение (карточка → Todo, дочерние появляются), Esc и возврат фокуса. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { BoardView } from '../components/BoardView';
import { PanelProvider } from '../components/panelStore';

afterEach(cleanup);

function renderBoard() {
  render(
    <PanelProvider>
      <MemoryRouter>
        <BoardView />
      </MemoryRouter>
    </PanelProvider>,
  );
}

function cardIn(columnKey: string, cardId: string): HTMLAnchorElement | null {
  const section = document.querySelector('section.column[data-col="' + columnKey + '"]');
  return section?.querySelector('a.task-card[aria-label^="' + cardId + ':"]') as HTMLAnchorElement | null;
}

function cardLabels(columnKey: string): string[] {
  const section = document.querySelector('section.column[data-col="' + columnKey + '"]');
  return [...(section?.querySelectorAll('a.task-card') ?? [])].map((node) => node.getAttribute('aria-label') ?? '');
}

describe('доска: Triage-разбор', () => {
  it('клик по карточке Triage открывает флайаут, Esc закрывает и возвращает фокус', async () => {
    renderBoard();
    const triageCard = cardIn('triage', 'k4702');
    expect(triageCard).toBeTruthy();

    fireEvent.click(triageCard!);
    expect(await screen.findByRole('button', { name: 'Применить разбор' })).toBeTruthy();
    expect(screen.getByLabelText('Разбор карточки в Triage')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Применить разбор' })).toBeNull();
    expect(document.activeElement).toBe(cardIn('triage', 'k4702'));
  });

  it('применение разбора: карточка уходит в Todo, дочерние появляются на доске', async () => {
    renderBoard();
    fireEvent.click(cardIn('triage', 'k4702')!);
    await screen.findByRole('button', { name: 'Применить разбор' });

    fireEvent.click(screen.getByRole('button', { name: 'C2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Добавить дочернюю' }));
    fireEvent.change(screen.getByLabelText('Заголовок дочерней 1'), { target: { value: 'Первый кусок' } });
    fireEvent.change(screen.getByLabelText('Кратко о дочерней 1'), { target: { value: 'API разбора' } });

    fireEvent.click(screen.getByRole('button', { name: 'Применить разбор' }));
    expect(await screen.findByText('Разбор применён: карточка в Todo')).toBeTruthy();

    expect(cardIn('triage', 'k4702')).toBeNull();
    expect(cardIn('todo', 'k4702')).toBeTruthy();
    expect(cardLabels('todo').some((label) => label.includes('Первый кусок'))).toBe(true);
  });

  it('карточка вне Triage не открывает разбор', () => {
    renderBoard();
    fireEvent.click(cardIn('todo', 'k4688')!);
    expect(screen.queryByRole('button', { name: 'Применить разбор' })).toBeNull();
  });
});
