import { describe, expect, it } from 'vitest';

import { guardFailureExcerpt } from './lib/iteration-tail.mjs';

// k2294: сообщение о красном guard печатало его ХВОСТ (последние 2000 символов),
// а там оказывались ✓-строки - человек видел «✓ guard», хотя итерация не закрыта.
describe('guardFailureExcerpt', () => {
  it('оставляет замечания guard и выкидывает ✓-строки', () => {
    const out = [
      '  ✓ дерево: ок',
      '  • tasks/improve-6.md со статусом DONE не перенесён',
      '    Как починить: git mv tasks/improve-6.md tasks/done/<YYYY-MM>/',
      '  ✓ гипотезы: ок',
    ].join('\n');
    const text = guardFailureExcerpt(out);
    expect(text).toContain('improve-6.md');
    expect(text).not.toContain('✓');
  });

  it('пустой ввод - пустая строка, без обрезки посреди строки', () => {
    expect(guardFailureExcerpt('')).toBe('');
  });
});
