// k5887 (срез 3): журналы итераций - store как источник, markdown - рендер/экспорт.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { openStore } from '../store/index.mjs';
import {
  checkJournals, fixJournalRow, importJournals, metricDocumentParts, parseMetricLines, parseRetroEntries,
  readJournalTexts, renderJournals,
} from './iteration-journal.mjs';

const METRICS = [
  '# Метрики итераций (append-only)',
  '',
  '> шапка журнала: история сжата, полная в архиве',
  '',
  '| дата | карточка | минут кода | минут ревью | раунды | гейтов | флейки | файлов | дерево | итог | заметка |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  '| 2026-12-18 | k1 | 10 | 5 | 1 | 2 | 0 из 2 | 3 | — | PASS | [этапы: implement 10 · итого 10] |',
  '| 2026-12-18 | k2 | 20 | нет данных: ревью не замерено | 1 | 1 | 0 | 4 | 12 | PASS | [модель: m/x] |',
  '| 2026-12-19 | k3 | 30 | 7 | 2 | 3 | 1 из 3 | 5 | 40 | FAIL | повторный заход |',
  '',
].join('\n');

const RETRO = [
  '# Журнал улучшений по итерациям',
  '',
  '> Ротация: старые записи в архиве.',
  '',
  '## Итерация 1 · k1',
  'Снято: 2026-12-18T10:00:00.000Z',
  '',
  'урок первой итерации',
  '',
  '## Итерация 2 · k2',
  'Снято: 2026-12-19T11:30:00.000Z',
  '',
  'урок второй итерации',
  '',
].join('\n');

let dir;
let store;
const dbFile = () => path.join(dir, '.dsh', 'orchestrator.db');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iteration-journal-'));
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), METRICS, 'utf8');
  fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO, 'utf8');
  store = openStore({ file: dbFile() });
});

afterEach(() => {
  store?.close();
  store = null;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  dir = null;
});

describe('разбор журналов', () => {
  it('строка метрики - 11 столбцов, заметка забирает хвост', () => {
    const [row] = parseMetricLines('| 2026-12-19 | k3 | 30 | 7 | 2 | 3 | 1 из 3 | 5 | 40 | FAIL | a | b |');
    assert.equal(row.card, 'k3');
    assert.equal(row.note, 'a|b');
  });

  it('ретро: заголовок, «Снято» и тело до следующего заголовка', () => {
    const parsed = parseRetroEntries(RETRO);
    assert.equal(parsed.entries.length, 2);
    assert.equal(parsed.entries[1].iteration, '2');
    assert.equal(parsed.entries[1].card, 'k2');
    assert.equal(parsed.entries[1].ts, '2026-12-19T11:30:00.000Z');
    assert.match(parsed.entries[1].lesson, /урок второй итерации/);
    assert.match(parsed.prefix, /Ротация/);
  });

  it('документ метрик делится на шапку и хвост вокруг строк таблицы', () => {
    const parts = metricDocumentParts(METRICS);
    assert.match(parts.prefix, /^# Метрики итераций/);
    assert.match(parts.prefix, /\|---\|/);
    assert.equal(parts.suffix, '');
  });
});

describe('импорт в store', () => {
  it('первый импорт переносит записи, повтор - ноль новых (идемпотентно)', () => {
    const first = importJournals({ store, root: dir });
    assert.equal(first.metrics.imported, 3);
    assert.equal(first.retros.imported, 2);
    assert.equal(first.metrics.skipped, 0);

    const second = importJournals({ store, root: dir });
    assert.equal(second.metrics.imported, 0);
    assert.equal(second.metrics.skipped, 3);
    assert.equal(second.retros.imported, 0);
    assert.equal(second.retros.skipped, 2);
    assert.equal(store.journals.iterations.list().length, 3);
    assert.equal(store.journals.retros.list().length, 2);
  });

  it('точные повторы строк файла импортируются столько раз, сколько были (мультимножество)', () => {
    const row = '| 2026-12-19 | k3 | 30 | 7 | 2 | 3 | 1 из 3 | 5 | 40 | FAIL | повторный заход |';
    fs.writeFileSync(path.join(dir, 'tasks', 'metrics-log.md'), METRICS + row + '\n' + row + '\n', 'utf8');
    const result = importJournals({ store, root: dir });
    assert.equal(result.metrics.imported, 5);
    assert.equal(importJournals({ store, root: dir }).metrics.imported, 0);
    assert.equal(store.journals.iterations.list().filter((r) => r.card === 'k3').length, 3);
  });

  it('конфликт тела ретро при том же ключе не перезаписывает store', () => {
    importJournals({ store, root: dir });
    fs.writeFileSync(path.join(dir, 'tasks', 'retro-log.md'), RETRO.replace('урок второй итерации', 'другое тело той же итерации'), 'utf8');
    const result = importJournals({ store, root: dir });
    assert.equal(result.retros.imported, 0);
    assert.equal(result.retros.conflicts, 1);
    assert.match(store.journals.retros.list()[1].lesson, /урок второй итерации/);
  });
});

describe('рендер и рантайм без файла', () => {
  it('рендер из store возвращает исходные файлы байт-в-байт и идемпотентен', () => {
    importJournals({ store, root: dir });
    renderJournals({ store, root: dir });
    assert.equal(fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8'), METRICS);
    assert.equal(fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8'), RETRO);
    const once = renderJournals({ store, root: dir });
    const twice = renderJournals({ store, root: dir });
    assert.equal(twice.metrics, once.metrics);
    assert.equal(twice.retro, once.retro);
  });

  it('рантайм не требует файла: после импорта журналы читаются из store без markdown', () => {
    importJournals({ store, root: dir });
    fs.rmSync(path.join(dir, 'tasks', 'metrics-log.md'));
    fs.rmSync(path.join(dir, 'tasks', 'retro-log.md'));
    const texts = readJournalTexts({ root: dir });
    assert.equal(texts.available, true);
    assert.equal(parseMetricLines(texts.metricsText).length, 3);
    assert.equal(parseRetroEntries(texts.retroText).entries.length, 2);
  });

  it('файл без store не читается: markdown - не второй источник', () => {
    store.close();
    store = null;
    fs.rmSync(path.join(dir, '.dsh'), { recursive: true, force: true });
    const texts = readJournalTexts({ root: dir });
    assert.equal(texts.available, false);
    assert.equal(texts.metricsText, '');
    assert.equal(texts.retroText, '');
  });
});

describe('сверка чисел', () => {
  it('после импорта store и файл совпадают по строкам и записям', () => {
    importJournals({ store, root: dir });
    const result = checkJournals({ store, root: dir });
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
    assert.deepEqual(result.store, { metrics: 3, retros: 2 });
    assert.deepEqual(result.file, { metrics: 3, retros: 2, invalidRetro: 0 });
  });

  it('потеря строки в store видна как расхождение чисел', () => {
    importJournals({ store, root: dir });
    // Удалить строку публичным путём нельзя - сверяем пустой store против полного файла.
    const empty = openStore({ file: ':memory:' });
    try {
      const result = checkJournals({ store: empty, root: dir });
      assert.equal(result.ok, false);
      assert.match(result.problems.join('\n'), /строк метрик/);
    } finally { empty.close(); }
  });
});

describe('исправление строки журнала (k5906)', () => {
  const metricsFile = () => fs.readFileSync(path.join(dir, 'tasks', 'metrics-log.md'), 'utf8');
  const retroFile = () => fs.readFileSync(path.join(dir, 'tasks', 'retro-log.md'), 'utf8');
  const events = () => store.events.list({ kind: 'journal_row_changed', limit: 10 });

  it('удаление по id: store и рендер совпадают, событие записано', () => {
    importJournals({ store, root: dir });
    const target = store.journals.iterations.list().find((row) => row.card === 'k2');
    const result = fixJournalRow({ store, root: dir, id: target.id, remove: true });

    assert.equal(result.action, 'remove');
    assert.equal(result.after, null);
    assert.equal(store.journals.iterations.get(target.id), null);
    // файл - рендер store: сверка чисел и построчное равенство
    assert.equal(checkJournals({ store, root: dir }).ok, true);
    assert.equal(parseMetricLines(metricsFile()).length, 2);
    assert.doesNotMatch(metricsFile(), /k2/);
    const [event] = events();
    assert.equal(event.payload.journal, 'iterations');
    assert.equal(event.payload.action, 'remove');
    assert.equal(event.payload.rowId, target.id);
    assert.equal(event.payload.card, 'k2');
  });

  it('правка ретро по id: store, файл и событие с изменениями', () => {
    importJournals({ store, root: dir });
    const target = store.journals.retros.list()[1];
    const result = fixJournalRow({ store, root: dir, journal: 'retro', id: target.id, set: { lesson: 'исправленный урок\n' } });

    assert.equal(result.journal, 'retros');
    assert.equal(result.after.lesson, 'исправленный урок\n');
    assert.equal(store.journals.retros.get(target.id).lesson, 'исправленный урок\n');
    assert.match(retroFile(), /исправленный урок/);
    assert.equal(checkJournals({ store, root: dir }).ok, true);
    const [event] = events();
    assert.deepEqual(event.payload.changes.lesson, { from: target.lesson, to: 'исправленный урок\n' });
  });

  it('удаление последней строки не упирается в защиту пустого store', () => {
    importJournals({ store, root: dir });
    for (const row of store.journals.iterations.list()) fixJournalRow({ store, root: dir, id: row.id, remove: true });
    assert.equal(store.journals.iterations.list().length, 0);
    assert.equal(parseMetricLines(metricsFile()).length, 0);
    assert.equal(events().length, 3);
  });

  it('отказы до записи: нет строки, чужое поле, поля вместе с remove, неизвестный журнал', () => {
    importJournals({ store, root: dir });
    const target = store.journals.iterations.list()[0];
    assert.throws(() => fixJournalRow({ store, root: dir, id: target.id + 1000, remove: true }), /нет в store/);
    assert.throws(() => fixJournalRow({ store, root: dir, id: target.id, set: { bogus: 'x' } }), /неизвестное поле/);
    assert.throws(() => fixJournalRow({ store, root: dir, id: target.id, remove: true, set: { note: 'x' } }), /вместе/);
    assert.throws(() => fixJournalRow({ store, root: dir, journal: 'nope', id: target.id }), /iterations\|retros/);
    assert.throws(() => fixJournalRow({ store, root: dir, id: target.id }), /remove или хотя бы одно поле/);
    assert.equal(events().length, 0);
  });
});
