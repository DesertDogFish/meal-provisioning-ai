import { describe, expect, it } from 'vitest';

import { matchAllowed, parseAllowedFiles, stagedScopeProblems } from '../../dsh-orchestrator/lib/process/staged-scope.mjs';

describe('parseAllowedFiles', () => {
  it('принимает dotfile с длинным расширением (.semgrepignore)', () => {
    expect(parseAllowedFiles('файлы: .semgrepignore')).toEqual(['.semgrepignore']);
  });

  it('не ограничивает dotfile десятью буквами после точки', () => {
    expect(parseAllowedFiles('файлы: .averylongextension')).toEqual(['.averylongextension']);
  });

  it('обычные пути, глобы и имена файлов с расширением как раньше', () => {
    expect(parseAllowedFiles('файлы: src/app.ts *.md package.json')).toEqual(['src/app.ts', '*.md', 'package.json']);
  });

  it('токен без точки и слэша отбрасывается', () => {
    expect(parseAllowedFiles('файлы: foo')).toEqual([]);
  });

  it('мусор с угловыми скобками отбрасывается', () => {
    expect(parseAllowedFiles('файлы: <placeholder>')).toEqual([]);
  });
});

describe('matchAllowed', () => {
  it('dotfile матчится точным путём и не матчит чужой', () => {
    expect(matchAllowed('.semgrepignore', '.semgrepignore')).toBe(true);
    expect(matchAllowed('.semgrepignore', 'src/app.ts')).toBe(false);
  });
});

describe('stagedScopeProblems', () => {
  it('продуктовый путь вне списка блокируется, dotfile не продуктовый', () => {
    expect(stagedScopeProblems({ staged: ['src/app.ts'], allowedPatterns: ['src/app.ts'] })).toEqual({ blocked: [], override: null });
    expect(stagedScopeProblems({ staged: ['src/other.ts'], allowedPatterns: ['src/app.ts'] }).blocked).toEqual(['src/other.ts']);
    expect(stagedScopeProblems({ staged: ['.semgrepignore'], allowedPatterns: ['.semgrepignore'] }).blocked).toEqual([]);
  });
});
