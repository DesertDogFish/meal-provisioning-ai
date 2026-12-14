import { describe, expect, it } from 'vitest';

import { armClickSuppression, CLICK_SUPPRESSION_MS, consumeClickSuppression } from './clickSuppression';

describe('k2938 подавление ложного клика после переноса', () => {
  it('первый клик в окне гасится, второй — проходит', () => {
    armClickSuppression(1000);
    expect(consumeClickSuppression(1100)).toBe(true);
    expect(consumeClickSuppression(1101)).toBe(false);
  });

  it('после окна подавление не действует', () => {
    armClickSuppression(1000);
    expect(consumeClickSuppression(1000 + CLICK_SUPPRESSION_MS)).toBe(false);
  });
});
