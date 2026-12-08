import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import CompositionRows, { type CompositionRowModel } from './CompositionRows';

const base = (over: Partial<CompositionRowModel>): CompositionRowModel => ({
  id: '1', name: 'Крупа', state: 'RECIPE', excluded: false, replaced: false,
  grams: 100, unit: 'G', badgeText: 'рецепт', badgeTone: 'teal',
  actions: [], onQuantityChange: () => {}, ...over,
});

describe('CompositionRows — .comp-row', () => {
  it('рисует строку состава с количеством', () => {
    render(<CompositionRows rows={[base({})]} />);
    expect(screen.getByText('Крупа')).toBeTruthy();
    expect(screen.getByLabelText('Количество: Крупа')).toBeTruthy();
  });

  it('Заменить вызывает onPick', () => {
    let picked = false;
    render(<CompositionRows rows={[base({ onPick: () => { picked = true; } })]} />);
    screen.getByLabelText('Заменить: Крупа').click();
    expect(picked).toBe(true);
  });

  it('действия Исключить/Сбросить/Удалить рисуются', () => {
    render(<CompositionRows rows={[
      base({ id: '1', actions: [{ label: 'Исключить', onClick: () => {} }] }),
      base({ id: '2', name: 'Соль', state: 'SCALED', actions: [{ label: 'Сбросить', onClick: () => {} }] }),
      base({ id: '3', name: 'Газ', state: 'EXTRA', actions: [{ label: 'Удалить', onClick: () => {}, danger: true }] }),
    ]} />);
    expect(screen.getByLabelText('Исключить: Крупа')).toBeTruthy();
    expect(screen.getByLabelText('Сбросить: Соль')).toBeTruthy();
    expect(screen.getByLabelText('Удалить: Газ')).toBeTruthy();
  });
});
