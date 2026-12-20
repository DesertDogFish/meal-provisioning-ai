import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openStore } from '../store/index.mjs';
import { BriefToolError, createBriefTools } from './briefs.mjs';

/** Временный store с одной карточкой: тесты не трогают базу владельца. */
async function withCard(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-briefs-'));
  const store = openStore({ root: dir });
  try {
    store.columns.save({ id: 'todo', title: 'Todo', position: 0 });
    store.cards.create({ id: 'k1', columnId: 'todo', title: 'Карточка' });
    await run(store);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

test('briefs store: версии растут, текущая - последняя, hash описывает текст', async () => {
  await withCard(async (store) => {
    const first = store.briefs.add({ cardId: 'k1', agent: 'coder-1', text: 'первый' });
    assert.equal(first.version, 1);
    assert.equal(first.hash, sha256('первый'));
    const second = store.briefs.add({ cardId: 'k1', text: 'второй' });
    assert.equal(second.version, 2);
    assert.equal(second.agent, null);
    assert.equal(store.briefs.current('k1').version, 2);
    assert.deepEqual(store.briefs.list('k1').map((row) => row.version), [2, 1]);
  });
});

test('briefs store: валидация входа и неизвестная карточка', async () => {
  await withCard(async (store) => {
    assert.throws(() => store.briefs.add({ cardId: 'k1', text: '' }), /briefs\.text/);
    assert.throws(() => store.briefs.add({ cardId: '', text: 'x' }), /briefs\.cardId/);
    assert.throws(() => store.briefs.add({ cardId: 'k404', text: 'x' }), /не найдена/);
    assert.throws(() => store.briefs.add({ cardId: 'k1', text: 'x', agent: '' }), /briefs\.agent/);
    assert.equal(store.briefs.current('k1'), null);
  });
});

test('brief_set/show/list: версия и hash из store, agent по умолчанию - вызывающий', async () => {
  await withCard(async (store) => {
    const briefs = createBriefTools({ store, agent: 'coder-1' });
    const saved = briefs.briefSet({ card: 'k1', text: 'сделай срез' });
    assert.equal(saved.version, 1);
    assert.equal(saved.agent, 'coder-1');
    assert.equal(saved.hash, sha256('сделай срез'));

    briefs.briefSet({ card: 'k1', text: 'уточнение', agent: 'coder-2' });
    const current = briefs.briefShow({ card: 'k1' });
    assert.equal(current.version, 2);
    assert.equal(current.agent, 'coder-2');
    assert.deepEqual(briefs.briefList({ card: 'k1' }).briefs.map((row) => row.version), [2, 1]);
  });
});

test('brief_show без брифа и неизвестная карточка - ожидаемые отказы', async () => {
  await withCard(async (store) => {
    const briefs = createBriefTools({ store });
    assert.throws(() => briefs.briefShow({ card: 'k1' }),
      (error) => error instanceof BriefToolError && error.code === 'BRIEF_NOT_FOUND');
    assert.throws(() => briefs.briefSet({ card: 'k404', text: 'x' }),
      (error) => error instanceof BriefToolError && error.code === 'CARD_NOT_FOUND');
    assert.throws(() => briefs.briefList({}), /card/);
    assert.throws(() => briefs.briefSet({ card: 'k1' }), /text/);
    assert.throws(() => createBriefTools({}), /createBriefTools\.store/);
  });
});
