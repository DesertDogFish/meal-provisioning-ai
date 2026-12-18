// k2429: durable-фаза флоу - восстановление из артефактов и правило «кэш не откатывает веху».
// Кейсы перенесены из scripts/flow.test.mjs (describe «k2429: durable-фаза flow») без потери.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PHASES, mergeFlowState, parseReviews, phaseRank, reconstructFlowState, sectionBody, taskEvidence,
} from './flow-state.mjs';

const WORK = { id: 'k20', columnId: 'c2' };

describe('flow-state: фазы и журнал ревью', () => {
  it('PHASES по порядку, phaseRank - индекс, неизвестная фаза - 0', () => {
    assert.deepEqual(PHASES, ['start', 'plan_requested', 'plan_submitted', 'plan_approved', 'implemented', 'review', 'done']);
    assert.equal(phaseRank('plan_requested'), 1);
    assert.equal(phaseRank('done'), 6);
    assert.equal(phaseRank('nonsense'), 0);
    assert.equal(phaseRank(undefined), 0);
  });

  it('parseReviews: битые и не-объектные строки не ломают чтение лога', () => {
    const text = ['{"card":"k1","verdict":"approve"}', '', 'не json', '42', 'null', '{"card":"k2"}'].join('\r\n');
    assert.deepEqual(parseReviews(text), [{ card: 'k1', verdict: 'approve' }, { card: 'k2' }]);
    assert.deepEqual(parseReviews(), []);
  });
});

describe('flow-state: файл задачи как источник вех', () => {
  const task = [
    '# Задача',
    '',
    '## План',
    'шаг 1',
    'шаг 2',
    '',
    '## Результаты',
    'сделано',
    '- [x] подзадача',
    '* [x] вторая',
    '- [ ] не готова',
  ].join('\n');

  it('sectionBody: имя секции без учёта регистра, тело до следующего #/##', () => {
    assert.equal(sectionBody(task, ['План']), 'шаг 1\nшаг 2');
    assert.equal(sectionBody(task, ['План работ', 'план']), 'шаг 1\nшаг 2');
    assert.equal(sectionBody(task, ['Отчёт']), '');
  });

  it('sectionBody: «Планы» - не секция «План»', () => {
    assert.equal(sectionBody('## Планы\nтекст', ['План']), '');
  });

  it('taskEvidence: план, отчёт (любое из имён) и число отмеченных подзадач', () => {
    assert.deepEqual(taskEvidence(task), { plan: true, report: true, checked: 2 });
    assert.deepEqual(taskEvidence('## Отчет\nok'), { plan: false, report: true, checked: 0 });
    assert.deepEqual(taskEvidence(''), { plan: false, report: false, checked: 0 });
  });
});

describe('flow-state: reconstructFlowState из durable-артефактов', () => {
  it('без кэша: In Progress → plan_approved и недостающий отчёт', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, taskText: '# Задача\n\nStatus: IN_PROGRESS\n' });
    assert.equal(j.phase, 'plan_approved');
    assert.equal(j.source, 'reconstructed');
    assert.match(j.missing.join(' '), /отчёт реализации/);
    assert.match(j.evidence.join(' '), /колонка c2/);
  });

  it('без кэша: отчёт в файле задачи двигает фазу в implemented и просит тесты', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, taskText: '# Задача\n\n## Результаты\n\nСделано: guard сгруппирован, 57/57.\n' });
    assert.equal(j.phase, 'implemented');
    assert.match(j.evidence.join(' '), /отчёт в файле задачи/);
    assert.match(j.missing.join(' '), /тесты/);
  });

  it('без кэша: Review → review и недостающий approve', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: { ...WORK, columnId: 'c3' }, taskText: '# Задача\n\nStatus: REVIEW\n' });
    assert.equal(j.phase, 'review');
    assert.match(j.missing.join(' '), /approve/);
  });

  it('approve в tasks/reviews.jsonl закрывает фазу, даже если колонка отстала', () => {
    const reviews = parseReviews('{"card":"k20","reviewer":"r1","verdict":"approve","commit":"abc1234"}');
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, reviews });
    assert.equal(j.phase, 'done');
    assert.match(j.evidence.join(' '), /approve r1 @abc1234/);
    assert.match(j.missing.join(' '), /Done/);
  });

  it('block без approve держит review и просит переделать замечания', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, reviews: [{ card: 'k20', reviewer: 'r1', verdict: 'block' }] });
    assert.equal(j.phase, 'review');
    assert.match(j.missing.join(' '), /approve/);
    assert.match(j.missing.join(' '), /block-ревью/);
  });

  it('Done-колонка: фаза done без недостающих шагов', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: { ...WORK, columnId: 'c4' } });
    assert.equal(j.phase, 'done');
    assert.deepEqual(j.missing, []);
  });

  it('пустые артефакты: фаза start и подсказка следующего шага', () => {
    const j = reconstructFlowState({ card: 'k20' });
    assert.equal(j.phase, 'start');
    assert.equal(j.column, null);
    assert.match(j.next, /flow\.mjs start/);
  });

  it('план и отмеченные подзадачи попадают в evidence', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, taskText: '## План\nx\n- [x] a\n' });
    assert.match(j.evidence.join(' '), /план в файле задачи/);
    assert.match(j.evidence.join(' '), /отмечено подзадач: 1/);
  });

  it('ревью другой карточки не учитывается', () => {
    const j = reconstructFlowState({ card: 'k20', boardCard: WORK, reviews: [{ card: 'k21', verdict: 'approve' }] });
    assert.equal(j.phase, 'plan_approved');
  });
});

describe('flow-state: mergeFlowState - кэш уточняет, но не откатывает', () => {
  const durable = (phase) => ({ card: 'k20', phase, source: 'reconstructed' });

  it('без кэша - durable как есть', () => {
    assert.deepEqual(mergeFlowState(durable('implemented')), durable('implemented'));
    assert.deepEqual(mergeFlowState(durable('implemented'), {}), durable('implemented'));
  });

  it('та же фаза: source cache и cachePhase', () => {
    assert.deepEqual(mergeFlowState(durable('review'), { phase: 'review' }), { ...durable('review'), source: 'cache', cachePhase: 'review' });
  });

  it('устаревший кэш не откатывает durable-фазу', () => {
    const j = mergeFlowState(durable('done'), { phase: 'plan_submitted' });
    assert.equal(j.phase, 'done');
    assert.equal(j.cachePhase, 'plan_submitted');
    assert.equal(j.cacheStale, true);
    assert.match(j.note, /кэш отстал/);
  });

  it('кэш впереди артефактов - тоже противоречие, фаза из артефактов', () => {
    const j = mergeFlowState(durable('start'), { phase: 'done' });
    assert.equal(j.phase, 'start');
    assert.equal(j.cacheStale, true);
  });

  it('plan_approved уточняется кэшем в окне plan_requested..implemented', () => {
    for (const phase of ['plan_requested', 'plan_submitted', 'plan_approved', 'implemented']) {
      const j = mergeFlowState(durable('plan_approved'), { phase });
      assert.equal(j.phase, phase);
      assert.equal(j.source, 'cache');
      assert.equal(j.cacheStale, undefined);
    }
  });

  it('за окном plan_approved кэш не перепрыгивает веху', () => {
    for (const phase of ['start', 'review', 'done']) {
      const j = mergeFlowState(durable('plan_approved'), { phase });
      assert.equal(j.phase, 'plan_approved');
      assert.equal(j.cacheStale, true);
    }
  });

  it('durable-объект не мутируется', () => {
    const d = durable('done');
    mergeFlowState(d, { phase: 'start' });
    assert.deepEqual(d, durable('done'));
  });
});
