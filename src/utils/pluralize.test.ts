/// <reference types="vitest/globals" />
import { describe, it, expect } from 'vitest';

import { pluralize } from './pluralize';

describe('pluralize — блюда', () => {
  it.each([
    [1, 'блюдо'], [2, 'блюда'], [3, 'блюда'], [4, 'блюда'],
    [5, 'блюд'], [7, 'блюд'], [11, 'блюд'], [21, 'блюдо'], [22, 'блюда'],
  ])('%i → %s', (n, expected) => {
    expect(pluralize(n, ['блюдо', 'блюда', 'блюд'])).toBe(expected);
  });
});
