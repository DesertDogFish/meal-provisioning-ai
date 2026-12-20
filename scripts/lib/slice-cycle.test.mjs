// k3946: правила цикла среза - решения без git, доски и процессов.
import { describe, expect, it } from 'vitest';

import {
  SLICE_STEPS, approveProblems, ciProblems, commitBranchProblems, commitMessage,
  cycleBranch, mergeBranchProblems, metricFields, sameCommit, shortSha, sliceState,
} from '../../dsh-orchestrator/lib/process/slice-cycle.mjs';

const SNAP_OK = { ok: true, problems: [], manifest: { card: 'k1', commit: 'aaaaaaa111' }, digest: { files: 3 } };

describe('slice-cycle: коммит среза', () => {
  it('в ветку пула коммитить нельзя, в свою - можно', () => {
    expect(commitBranchProblems({ branch: 'main', poolBranch: 'main' })).toHaveLength(1);
    expect(commitBranchProblems({ branch: 'main', poolBranch: 'main' })[0]).toMatch(/не коммитим/);
    expect(commitBranchProblems({ branch: 'coder-4', poolBranch: 'main' })).toEqual([]);
  });

  it('пустая ветка - отказ, а не «наверное main»', () => {
    expect(commitBranchProblems({ branch: '', poolBranch: 'main' })[0]).toMatch(/не определена/);
  });

  it('заголовок Conventional Commits со scope k-id', () => {
    expect(commitMessage({ card: 'k3946', summary: '  цикл   среза ' })).toBe('feat(k3946): цикл среза');
    expect(commitMessage({ card: 'k1', type: 'fix', summary: 'x' })).toBe('fix(k1): x');
    expect(commitMessage({ card: 'k1', type: 'teleport', summary: '' })).toBe('feat(k1): срез');
  });
});

describe('slice-cycle: мерж', () => {
  it('только из главного checkout и только в ветку пула', () => {
    expect(mergeBranchProblems({ branch: 'main', poolBranch: 'main', inMainCheckout: false })[0]).toMatch(/главного checkout/);
    expect(mergeBranchProblems({ branch: 'coder-4', poolBranch: 'main', inMainCheckout: true })[0]).toMatch(/переключись на main/);
    expect(mergeBranchProblems({ branch: 'main', poolBranch: 'main', inMainCheckout: true })).toEqual([]);
  });

  it('ветка пула по умолчанию main', () => {
    expect(cycleBranch('')).toBe('main');
    expect(cycleBranch('dev')).toBe('dev');
  });
});

describe('slice-cycle: состояние шагов', () => {
  it('порядок шагов и первый незакрытый', () => {
    const s = sliceState({ commit: 'aaa', finished: true });
    expect(s.steps.map((x) => x.name)).toEqual(SLICE_STEPS);
    expect(s.next).toBe('snapshot');
  });

  it('всё сделано - next null', () => {
    const s = sliceState({ commit: 'a', finished: true, snapshotOk: true, approved: true, merged: true, done: true });
    expect(s.next).toBeNull();
    expect(s.steps.every((x) => x.status === 'done')).toBe(true);
  });

  it('блокер помечает шаг и остаётся next', () => {
    const s = sliceState({ commit: 'a', blocked: { finish: 'агент ещё работает' } });
    expect(s.steps.find((x) => x.name === 'finish')).toMatchObject({ status: 'blocked', reason: 'агент ещё работает' });
    expect(s.next).toBe('finish');
  });
});

describe('slice-cycle: CI', () => {
  const head = 'bbbbbbb222';
  it('нет статуса / нет sha / красный - проблемы', () => {
    expect(ciProblems({ head })[0]).toMatch(/не проверен/);
    expect(ciProblems({ head, ciStatus: { conclusion: 'success' } })[0]).toMatch(/нет sha/);
    expect(ciProblems({ head, ciStatus: { sha: head, conclusion: 'failure' } })[0]).toMatch(/не зелёный/);
    expect(ciProblems({ head, ciStatus: { sha: head, conclusion: 'success', red: true } })[0]).toMatch(/не зелёный/);
  });

  it('зелёный по тому же коммиту или по потомку', () => {
    expect(ciProblems({ head, ciStatus: { sha: head, conclusion: 'success' } })).toEqual([]);
    expect(ciProblems({ head, ciStatus: { sha: 'ccccccc333', conclusion: 'success' }, isAncestor: () => true })).toEqual([]);
  });

  it('зелёный по другому коммиту не засчитывается', () => {
    expect(ciProblems({ head, ciStatus: { sha: 'ccccccc333', conclusion: 'success' }, isAncestor: () => false })[0]).toMatch(/другому коммиту/);
    expect(ciProblems({ head, ciStatus: { sha: 'ccccccc333', conclusion: 'success' }, isAncestor: () => null })[0]).toMatch(/другому коммиту/);
  });
});

describe('slice-cycle: approve', () => {
  it('без снимка - отказ', () => {
    expect(approveProblems({ card: 'k1', commit: 'aaaaaaa111', reviewer: 'r1' })[0]).toMatch(/только из снимка/);
  });

  it('битый снимок - причины снимка', () => {
    const p = approveProblems({ card: 'k1', commit: 'aaaaaaa111', reviewer: 'r1', snapshot: { ok: false, problems: ['дерево изменилось'] } });
    expect(p[0]).toBe('снимок: дерево изменилось');
  });

  it('снимок от другого коммита - отказ', () => {
    const p = approveProblems({ card: 'k1', commit: 'bbbbbbb222', reviewer: 'r1', snapshot: SNAP_OK });
    expect(p[0]).toMatch(/снимок от коммита/);
  });

  it('автор кода approve не даёт', () => {
    const p = approveProblems({ card: 'k1', commit: 'aaaaaaa111', reviewer: 'r1', snapshot: SNAP_OK, coderStarts: [{ card: 'k1', agent: 'r1' }] });
    expect(p[0]).toMatch(/кодил k1/);
  });

  it('целый снимок, свой коммит, другой агент - можно', () => {
    expect(approveProblems({ card: 'k1', commit: 'aaaaaaa111', reviewer: 'r1', snapshot: SNAP_OK })).toEqual([]);
  });

  it('короткий sha снимка совпадает с полным', () => {
    expect(sameCommit('aaaaaaa', 'aaaaaaa111')).toBe(true);
    expect(sameCommit('', 'aaaaaaa111')).toBe(false);
    expect(shortSha('aaaaaaa111222')).toBe('aaaaaaa111');
  });
});

describe('slice-cycle: поля метрики', () => {
  it('всё берётся из журналов', () => {
    const m = metricFields({
      finish: { total_min: 12.4, files: 3, lines: 120, task_kind: 'process' },
      stages: [{ name: 'gates' }, { name: 'gates' }, { name: 'implement' }],
      review: { tReview: '8', rounds: '2' },
      start: { model: 'sub/subq-savant-1.4' },
    });
    expect(m.missing).toEqual([]);
    expect(m.values).toMatchObject({ 't-code': '12.4', 't-review': '8', files: '3', lines: '120', rounds: '2', gates: '2', model: 'sub/subq-savant-1.4', kind: 'process' });
  });

  it('чего нет в журнале - в missing, а не выдумано', () => {
    const m = metricFields({ finish: { total_min: 5 } });
    expect(m.values['t-code']).toBe('5');
    expect(m.missing).toContain('gates');
    expect(m.missing).toContain('t-review');
    expect(m.values['t-review']).toBe('');
  });
});
