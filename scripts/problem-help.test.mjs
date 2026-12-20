// process-14.12: подсказки guard — что вызвать, какие параметры, откуда взять, варианты.
import { describe, expect, it } from 'vitest';

import { buildProblemHelp, renderProblemHelp } from '../dsh-orchestrator/lib/guard/lib/problem-help.mjs';

describe('problem-help: журналы и бюджеты', () => {
  it('переполненный журнал → rotate-journal с параметрами и вариантами', () => {
    const help = buildProblemHelp({ rule: 'process-budget', text: 'tasks/retro-log.md: 180.3КБ > бюджета 180КБ — пора ротировать по месяцам' }, { settings: { journalKeepIterations: 60 } });
    const s = help.steps[0];
    expect(s.command).toBe('node scripts/rotate-journal.mjs --file tasks/retro-log.md --keep 60 --apply');
    const keep = s.params.find((p) => p.name === '--keep');
    expect(keep.value).toBe('60');
    expect(keep.from).toMatch(/process-budget\.json → journalKeepIterations/);
    expect(keep.variants).toMatch(/целое/);
    expect(s.params.find((p) => p.name === '--file').variants).toMatch(/metrics-log/);
    expect(s.then).toMatch(/iterations\.mjs --check/);
  });

  it('coverage.include: файлы в include или legacy, проверка командой', () => {
    const help = buildProblemHelp({ rule: 'coverage-include', text: 'файлы не в coverage.include (BL-34 R5): src/utils/fresh.ts, src/api/mockX.ts' });
    const s = help.steps[0];
    expect(s.params.find((p) => p.name === 'файлы').value).toBe('src/utils/fresh.ts, src/api/mockX.ts');
    expect(s.params.find((p) => p.name === 'legacy-список').value).toMatch(/coverage-include-legacy\.txt/);
    expect(s.then).toMatch(/check-coverage-include/);
  });

  it('переполненный инжект → inject-clean', () => {
    const help = buildProblemHelp({ rule: 'process-budget', text: 'блоков инжекта 33 > бюджета 32' });
    expect(help.steps[0].command).toBe('node scripts/inject-clean.mjs --apply');
  });
});

describe('problem-help: доска, простой, коммиты', () => {
  it('Done сверх лимита → archive-done и точечный delete с id из ошибки', () => {
    const help = buildProblemHelp(
      { rule: 'доска', text: 'в Done 16 карточек (лимит 15) — удали самые старые: k2938…' },
      { doneOver: ['k2938', 'k2901'] },
    );
    expect(help.steps[0].command).toBe('node scripts/archive-done.mjs');
    const param = help.steps[0].params.find((p) => p.name === '--dry-run');
    expect(param.from).toMatch(/сначала без записи/);
    expect(help.steps[1].command).toBe('node scripts/kanban.mjs delete k2938');
    expect(help.steps[1].params[0].variants).toMatch(/k2938 \| k2901/);
  });

  it('простой → dispatch с слотом пула, карточкой Todo и брифом; альтернатива — Status: BLOCKED', () => {
    const help = buildProblemHelp(
      { rule: 'простой', text: 'в Todo 2 карточек, а кодеров запущено 2 (< пул 3)' },
      { pool: { members: ['coder-2', 'coder-3'] }, readyTodo: ['k2928', 'k3028'] },
    );
    const s = help.steps[0];
    expect(s.command).toMatch(/brief\.mjs --card k2928 --agent coder-2/);
    expect(s.command).toMatch(/dispatch\.mjs --agent coder-2 --card k2928 --brief tmp\/brief-coder-2\.md/);
    expect(s.params.find((p) => p.name === '<слот>').variants).toBe('coder-2 | coder-3');
    expect(s.params.find((p) => p.name === '<id>').variants).toMatch(/k2928 \| k3028/);
    expect(help.steps[1].command).toMatch(/Status: BLOCKED/);
  });

  it('коммит без k-id → следующий коммит и amend только для неpushed', () => {
    const help = buildProblemHelp({ rule: 'дерево', text: 'последний коммит кода без номера карточки: "fix(ci): …"' });
    expect(help.steps[0].command).toMatch(/git commit -m "fix\(k####\)/);
    expect(help.steps[0].params.find((p) => p.name === 'type').variants).toMatch(/feat \| fix/);
    expect(help.steps[1].command).toMatch(/--amend/);
    expect(help.steps[1].params[0].variants).toMatch(/нельзя после push/);
  });

  it('неизвестная проблема — без подсказки (остаётся строка fix)', () => {
    expect(buildProblemHelp({ rule: 'флейки', text: 'x' })).toBeNull();
  });
});

describe('problem-help: рендер', () => {
  it('блок читается: Что вызвать / Параметры / откуда / варианты / Потом', () => {
    const lines = renderProblemHelp(buildProblemHelp({ rule: 'дерево', text: 'последний коммит кода без номера карточки' }));
    const text = lines.join('\n');
    expect(text).toMatch(/Что вызвать/);
    expect(text).toMatch(/Параметры:/);
    expect(text).toMatch(/откуда: id карточки/);
    expect(text).toMatch(/варианты:/);
    expect(text).toMatch(/Потом: формат/);
  });
});
