// Тесты правила scope среза (k4363): docs/practices.md разрешён всегда, продуктовые - по списку карточки.
import { describe, expect, it } from 'vitest';

import { PROCESS_ALWAYS_ALLOWED, sliceFiles, stagedScopeProblems } from '../dsh-orchestrator/lib/process/staged-scope.mjs';

const CARD_FILES = ['e2e/a.spec.ts'];

describe('staged-scope: docs/practices.md разрешён всегда (k4363)', () => {
  it('кандидат в practices проходит без строки «файлы:» карточки', () => {
    expect(stagedScopeProblems({ staged: ['docs/practices.md'], allowedPatterns: [] }).blocked).toEqual([]);
    expect(stagedScopeProblems({ staged: ['docs/practices.md'], allowedPatterns: CARD_FILES }).blocked).toEqual([]);
  });

  it('чужой продуктовый файл по-прежнему блокируется', () => {
    const r = stagedScopeProblems({ staged: ['docs/practices.md', 'src/x.ts'], allowedPatterns: CARD_FILES });
    expect(r.blocked).toEqual(['src/x.ts']);
  });

  it('sliceFiles: practices в срезе, продукт - только из списка карточки', () => {
    expect(sliceFiles(['docs/practices.md', 'src/x.ts'], CARD_FILES)).toEqual(['docs/practices.md']);
    expect(sliceFiles(['docs/practices.md', 'e2e/a.spec.ts', 'src/x.ts'], CARD_FILES)).toEqual(['docs/practices.md', 'e2e/a.spec.ts']);
  });

  it('пустой список карточки сохраняет прежнее поведение: все изменённые файлы', () => {
    expect(sliceFiles(['docs/practices.md', 'src/x.ts'], [])).toEqual(['docs/practices.md', 'src/x.ts']);
  });

  it('allowlist не ослаблен: ровно docs/practices.md', () => {
    expect(PROCESS_ALWAYS_ALLOWED).toEqual(['docs/practices.md']);
  });
});
