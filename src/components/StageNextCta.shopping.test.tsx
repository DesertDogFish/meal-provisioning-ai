/// <reference types="vitest/globals" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import StageNextCta from './StageNextCta';

/**
 * B3 (#9): «Закупка по умолчанию не подтверждена после согласования меню.
 * Должна быть кнопка подтверждения закупки, аналогичная подтверждению меню».
 *
 * Контракт CTA:
 *  - этап ① без утверждения → «Утвердить меню» (было);
 *  - этап ③ (store) без подтверждения закупки → «Подтвердить закупку»,
 *    даже если меню уже утверждено и этап формально «done»;
 *  - после подтверждения закупки кнопка исчезает — показывается обычный шаг.
 */
const DONE = { menu: true, shopping: true, store: true, checks: false, ready: false };

function renderCta(props: Partial<React.ComponentProps<typeof StageNextCta>> = {}) {
  const onStage = vi.fn();
  const utils = render(
    <MemoryRouter>
      <StageNextCta tripId="t1" stage="store" done={DONE} onStage={onStage} {...props} />
    </MemoryRouter>,
  );
  return { ...utils, onStage };
}

describe('StageNextCta — B3: подтверждение закупки этапа ③', () => {
  it('на этапе ③ без подтверждения показывает «Подтвердить закупку»', () => {
    renderCta({ shoppingApproved: false });

    expect(screen.getByTestId('stage-shopping-approve-cta')).toBeTruthy();
    expect(screen.getByText('Подтвердить закупку')).toBeTruthy();
  });

  it('кнопка вызывает onApproveShopping', () => {
    const onApproveShopping = vi.fn();
    renderCta({ shoppingApproved: false, onApproveShopping });

    fireEvent.click(screen.getByTestId('stage-shopping-approve-cta'));

    expect(onApproveShopping).toHaveBeenCalledTimes(1);
  });

  it('после подтверждения кнопки нет — обычный переход на чеки', () => {
    renderCta({ shoppingApproved: true });

    expect(screen.queryByTestId('stage-shopping-approve-cta')).toBeNull();
    expect(screen.getByTestId('stage-next-cta')).toBeTruthy();
  });

  it('утверждённое меню НЕ снимает необходимость подтвердить закупку', () => {
    // done.menu === true, но shoppingApproved === false
    renderCta({ shoppingApproved: false });

    expect(screen.getByTestId('stage-shopping-approve-cta')).toBeTruthy();
  });

  it('этап ① по-прежнему показывает «Утвердить меню»', () => {
    render(
      <MemoryRouter>
        <StageNextCta
          tripId="t1"
          stage="menu"
          done={{ ...DONE, menu: false }}
          onStage={vi.fn()}
          onApproveMenu={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Утвердить меню')).toBeTruthy();
  });

  /**
   * B4 (#10): «Если закупка не подтверждена, то при нажатии…» (пункт владельца
   * обрезан, полный текст не сохранился). Восстановленное по смыслу поведение:
   * без подтверждённой закупки кнопки «Ввести чеки ④» на экране НЕТ, поэтому
   * уйти на этап ④ в обход подтверждения нельзя. После подтверждения — можно.
   */
  it('B4: без подтверждения закупки переход на чеки недоступен', () => {
    const { onStage } = renderCta({ shoppingApproved: false, onApproveShopping: vi.fn() });

    // единственная CTA — «Подтвердить закупку», перехода на checks нет
    expect(screen.queryByTestId('stage-next-cta')).toBeNull();
    expect(onStage).not.toHaveBeenCalled();
  });

  it('B4: после подтверждения закупки переход на чеки работает', () => {
    const { onStage } = renderCta({ shoppingApproved: true });

    fireEvent.click(screen.getByTestId('stage-next-cta'));

    expect(onStage).toHaveBeenCalledWith('checks');
  });
});
