// k5896: экспорт-архив гипотез/теорий - данные сохраняются, живой файл становится указателем,
// архив не подмешивается в бриф. Тест на память-файловой системе: без temp-каталогов и git.
import { describe, it } from 'node:test';

import { expect } from '../../testlib/expect.mjs';
import {
  ARCHIVE_MARKER, HYPOTHESES_ARCHIVE, HYPOTHESES_LIVE, THEORIES_ARCHIVE, THEORIES_LIVE,
  archiveKnowledge, archiveLeaks, archiveRecordLines, hypothesesPointer, isKnowledgeArchived,
  knowledgeCounts, summarizeHypotheses, summarizeTheories,
} from './knowledge-archive.mjs';

const HYPOTHESES_MD = [
  '# Цикл улучшений',
  '',
  '| # | дата | гипотеза | предсказание | метрика | статус | доказательство |',
  '|---|---|---|---|---|---|---|',
  '| H40 | 12.12 | первая | p | m | подтверждена | прогон 5/5 |',
  '| H41 | 12.12 | вторая | p | m | проверяется | n=1 |',
  '| H42 | 12.12 | третья | p | m | снята | без вывода |',
  '| H43 | 12.12 | четвёртая | p | m | опровергнута | 2 из 5 |',
  '',
].join('\n');

const THEORIES_JSONL = [
  { id: 'T-0001', status: 'ждёт проверки', observed: 'первая теория' },
  { id: 'T-0002', status: 'ждёт проверки', observed: 'вторая теория' },
  { id: 'T-0001', status: 'подтверждена', observed: 'первая теория' },
].map((r) => JSON.stringify(r)).join('\n') + '\n';

/** Файловая система в памяти: пути - ровно константы модуля (как projectFs в guard). */
function memoryFs(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    existsSync: (file) => files.has(file),
    readFileSync: (file) => {
      if (!files.has(file)) throw new Error('ENOENT: ' + file);
      return files.get(file);
    },
    writeFileSync: (file, data) => files.set(file, String(data)),
    mkdirSync: () => {},
  };
}

const liveFs = () => memoryFs({ [HYPOTHESES_LIVE]: HYPOTHESES_MD, [THEORIES_LIVE]: THEORIES_JSONL });

describe('knowledge-archive (k5896)', () => {
  it('счётчики гипотез: открытые, вердикты, снятые', () => {
    const counts = knowledgeCounts({ hypothesesText: HYPOTHESES_MD }).hypotheses;
    expect(counts.total).toBe(4);
    expect(counts.open).toBe(1);
    expect(counts.confirmed).toBe(1);
    expect(counts.removed).toBe(1);
    expect(counts.refuted).toBe(1);
    expect(summarizeHypotheses([]).total).toBe(0);
  });

  it('счётчики теорий: последняя строка по id побеждает', () => {
    const counts = knowledgeCounts({ theoriesText: THEORIES_JSONL }).theories;
    expect(counts.total).toBe(2);
    expect(counts.lines).toBe(3);
    expect(counts.byStatus['подтверждена']).toBe(1);
    expect(counts.byStatus['ждёт проверки']).toBe(1);
  });

  it('архив: данные сохранены целиком, живой файл - указатель без H-строк и теорий', () => {
    const fs = liveFs();
    const result = archiveKnowledge({ fs, date: '2026-12-19T00:00:00.000Z' });
    expect(result.ok).toBe(true);
    expect(result.already).toBe(false);
    expect(result.counts.hypotheses.total).toBe(4);
    expect(result.counts.theories.total).toBe(2);
    expect(fs.files.get(HYPOTHESES_ARCHIVE)).toContain('| H40 | 12.12 | первая |');
    expect(fs.files.get(THEORIES_ARCHIVE)).toBe(THEORIES_JSONL);
    const pointer = fs.files.get(HYPOTHESES_LIVE);
    expect(pointer).toContain(ARCHIVE_MARKER);
    expect(pointer).not.toMatch(/^\|\s*H\d+/m);
    const theoriesPointer = fs.files.get(THEORIES_LIVE);
    expect(JSON.parse(theoriesPointer.trim()).archived).toBe(true);
    expect(theoriesPointer).not.toContain('"id":"T-');
    expect(isKnowledgeArchived({ fs })).toBe(true);
  });

  it('идемпотентно: второй вызов не перезаписывает архив', () => {
    const fs = liveFs();
    archiveKnowledge({ fs, date: '2026-12-19T00:00:00.000Z' });
    const before = fs.files.get(HYPOTHESES_ARCHIVE);
    const second = archiveKnowledge({ fs, date: '2026-12-20T00:00:00.000Z' });
    expect(second.already).toBe(true);
    expect(fs.files.get(HYPOTHESES_ARCHIVE)).toBe(before);
  });

  it('dry-run ничего не пишет', () => {
    const fs = liveFs();
    const result = archiveKnowledge({ fs, dryRun: true });
    expect(result.ok).toBe(true);
    expect(fs.files.has(HYPOTHESES_ARCHIVE)).toBe(false);
    expect(fs.files.get(HYPOTHESES_LIVE)).toBe(HYPOTHESES_MD);
  });

  it('архив не подмешивается в бриф: записи архива ловятся, чистый бриф - пусто', () => {
    const fs = liveFs();
    archiveKnowledge({ fs });
    const archive = fs.files.get(HYPOTHESES_ARCHIVE) + fs.files.get(THEORIES_ARCHIVE);
    expect(archiveRecordLines(archive).length).toBe(7);
    expect(archiveLeaks('# Бриф\n[правило] текст\n', archive)).toEqual([]);
    expect(archiveLeaks('# Бриф\n| H40 | 12.12 | первая | p | m | подтверждена | прогон 5/5 |\n', archive).length).toBe(1);
  });

  it('пустые реестры: архивировать нечего, указатель не выдумывается', () => {
    const fs = memoryFs({ [HYPOTHESES_LIVE]: '# пусто\n', [THEORIES_LIVE]: '' });
    const result = archiveKnowledge({ fs });
    expect(result.empty).toBe(true);
    expect(fs.files.has(HYPOTHESES_ARCHIVE)).toBe(false);
    expect(isKnowledgeArchived({ fs })).toBe(false);
  });

  it('указатель сам по себе не содержит H-номеров', () => {
    const pointer = hypothesesPointer({ counts: { hypotheses: { total: 118, open: 0, confirmed: 88, refuted: 1, removed: 29 } } });
    expect(pointer).not.toMatch(/H\d+/);
    expect(pointer).toContain('118');
  });
});
