import { describe, expect, it } from 'vitest';

import { guardFailureExcerpt } from '../dsh-orchestrator/lib/guard/lib/iteration-tail.mjs';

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
