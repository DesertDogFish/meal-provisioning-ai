import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { appendGuardHits, guardHitGroups, recordGuardHitsForRoot } from '../../lib/guard/hits.mjs';
import { openStore } from '../../lib/store/index.mjs';
import { createGuardTools } from '../../lib/tools/guard.mjs';

const VERDICT = {
  exitCode: 1,
  problems: [
    { rule: 'доска', section: 'board', cards: ['k10'], text: 'нет файла задачи' },
    { rule: 'доска', section: 'board', cards: ['k10'], text: 'файлов задач без карточки: 1' },
    { rules: ['правила', 'пуш'], section: 'process', cards: ['k11'], text: 'два правила разом' },
  ],
  ok: [],
  notes: [],
  foreign: [],
  counts: { problems: 3, foreign: 0, ok: 0, byRule: { доска: 2, правила: 1, пуш: 1 } },
};

describe('k5911: guard_hit из guard_check и guard CLI', () => {
  it('guardHitGroups сворачивает проблемы в пары правило+карточка', () => {
    const groups = guardHitGroups(VERDICT.problems);
    assert.deepEqual(groups.map((group) => [group.rule, group.cardId, group.texts.length]), [
      ['доска', 'k10', 2],
      ['правила', 'k11', 1],
      ['пуш', 'k11', 1],
    ]);
  });

  it('guard_check пишет guard_hit по каждому правилу с актором и карточкой', async () => {
    const events = [];
    const store = { events: { append: (event) => { events.push(event); return { id: events.length, ...event }; } } };
    const tools = createGuardTools({
      root: path.resolve('D:/project'),
      exec: { agent: { session: { header: { cwd: 'D:/project' } } } },
      store,
      run: () => VERDICT,
    });
    await tools.guardCheck({});
    assert.equal(events.length, 3);
    assert.ok(events.every((event) => event.kind === 'guard_hit'));
    assert.deepEqual(events.map((event) => [event.payload.rule, event.cardId]), [
      ['доска', 'k10'], ['правила', 'k11'], ['пуш', 'k11'],
    ]);
    assert.equal(events[0].actor, 'lead');
    assert.match(events[0].payload.detail, /нет файла задачи/);
    assert.match(events[0].payload.detail, /файлов задач без карточки/);
  });

  it('guard_check из сессии агента пишет agent-имя и не пишет при чистом вердикте', async () => {
    const events = [];
    const store = { events: { append: (event) => { events.push(event); return { id: events.length, ...event }; } } };
    const exec = {
      agent: {
        id: 'coder-1',
        session: { id: 's-child', header: { id: 'coder-1', cwd: 'D:/project', origin: 'subagent', parentSession: 's-lead' } },
      },
    };
    const noisy = createGuardTools({ root: path.resolve('D:/project'), exec, store, run: () => VERDICT });
    await noisy.guardCheck({});
    assert.equal(events.length, 3);
    assert.equal(events[0].actor, 'agent');
    assert.equal(events[0].agent, 'coder-1');

    events.length = 0;
    const clean = createGuardTools({
      root: path.resolve('D:/project'), exec, store,
      run: () => ({ exitCode: 0, problems: [], ok: ['ok'], notes: [], foreign: [], counts: {} }),
    });
    await clean.guardCheck({});
    assert.equal(events.length, 0);
  });

  it('recordGuardHitsForRoot пишет guard_hit в store главного checkout и молчит без БД', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-hits-'));
    try {
      assert.deepEqual(recordGuardHitsForRoot({
        root: dir, problems: [{ rule: 'доска', text: 'x' }],
      }), [], 'без .dsh/orchestrator.db событие не создаёт БД');
      const opened = openStore({ root: dir });
      opened.columns.save({ id: 'todo', title: 'Todo', position: 0 });
      opened.cards.create({ id: 'k10', columnId: 'todo', title: 'Карточка' });
      opened.close();
      const written = recordGuardHitsForRoot({
        root: dir,
        problems: [{ rule: 'доска', text: 'нет файла задачи', cards: ['k10'] }, { rule: 'пуш', text: 'хвост пуша' }],
      });
      assert.equal(written.length, 2);
      const store = openStore({ root: dir });
      try {
        const hits = store.events.list({ kind: 'guard_hit' });
        assert.equal(hits.length, 2);
        assert.deepEqual(hits.map((event) => [event.payload.rule, event.cardId]).sort(), [
          ['доска', 'k10'], ['пуш', null],
        ]);
        assert.equal(hits[0].actor, 'system');
      } finally {
        store.close();
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('appendGuardHits без store.events.append - пусто, не бросает', () => {
    assert.deepEqual(appendGuardHits({ store: null, problems: VERDICT.problems }), []);
  });
});
