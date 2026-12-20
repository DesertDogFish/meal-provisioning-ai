/**
 * process-14.12: ротация журналов — чистый план «что перенести в архив, что оставить».
 *
 * Журналы растут быстрее бюджета (retro-log 178/180 КБ): ручная резка ломает форматы,
 * на которых стоят guard, iteration-close и metrics-report. Здесь границы переноса
 * задаются структурой файла:
 *   - retro-log: блок = от «## Итерация N» до следующего заголовка; режем по целым записям;
 *   - metrics-log: режем по целым строкам таблицы «| YYYY-MM-DD | … |».
 * Последняя итерация и все свежие записи остаются в живом файле; номера итераций
 * не сдвигаются (iterations.mjs читает максимум, а не количество).
 */

/** Перенос строк с сохранением исходного типа перевода строки. */
function splitKeepEol(text) {
  const raw = String(text ?? '');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  return { lines: raw.split(/\r?\n/), eol };
}

function entryOf(line, re) {
  const m = line.match(re);
  return m ? m : null;
}

/**
 * План ротации retro-log.md: keep последних записей «## Итерация …».
 * Возвращает { changed, live, archive, moved:{count, first, last}, lastBefore, lastAfter }.
 */
export function planRetroRotation(text, { keep = 60, date = new Date().toISOString().slice(0, 10), archiveRel = '' } = {}) {
  const { lines, eol } = splitKeepEol(text);
  const heads = [];
  lines.forEach((line, i) => { const m = entryOf(line, /^## Итерация (\d+)([a-zа-я]?)\s*(.*)$/i); if (m) heads.push({ i, label: m[1] + (m[2] || '').toLowerCase(), number: Number(m[1]) }); });
  const base = heads.map((h) => h.number);
  const lastBefore = base.length ? Math.max(...base) : 0;
  if (heads.length <= keep) return { changed: false, live: text, archive: '', moved: { count: 0, first: null, last: null }, lastBefore, lastAfter: lastBefore };

  const splitAt = heads[heads.length - keep].i;
  const firstAt = heads[0].i;
  const movedHeads = heads.slice(0, heads.length - keep);
  const prefix = lines.slice(0, firstAt);
  const moved = lines.slice(firstAt, splitAt);
  const kept = lines.slice(splitAt);
  const movedFirst = movedHeads[0].label;
  const movedLast = movedHeads[movedHeads.length - 1].label;
  const pointer = archiveRel
    ? [`> Ротация ${date}: итерации ${movedFirst}–${movedLast} перенесены в \`${archiveRel}\` (полная история там).`, '']
    : [`> Ротация ${date}: итерации ${movedFirst}–${movedLast} перенесены в архив.`, ''];
  const live = [...prefix, ...pointer, ...kept].join(eol);
  const lastAfter = Math.max(...kept.filter((l) => /^## Итерация \d+/.test(l)).map((l) => Number(l.match(/^## Итерация (\d+)/)[1])), 0);
  return {
    changed: true,
    live,
    archive: moved.join(eol),
    moved: { count: movedHeads.length, first: movedFirst, last: movedLast },
    lastBefore,
    lastAfter,
  };
}

/**
 * План ротации metrics-log.md: keep последних строк таблицы метрик.
 * Шапка файла и агрегаты не трогаются; строка-указатель вставляется перед «## Живое окно».
 */
export function planMetricsRotation(text, { keep = 60, date = new Date().toISOString().slice(0, 10), archiveRel = '' } = {}) {
  const { lines, eol } = splitKeepEol(text);
  const isRow = (l) => /^\|\s*\d{4}-\d{2}-\d{2}\s*\|/.test(l);
  const rowIdx = lines.map((l, i) => (isRow(l) ? i : -1)).filter((i) => i >= 0);
  if (rowIdx.length <= keep) return { changed: false, live: text, archive: '', moved: { count: 0, first: null, last: null } };

  const splitAt = rowIdx[rowIdx.length - keep];
  const removedIdx = rowIdx.filter((i) => i < splitAt);
  const removed = removedIdx.map((i) => lines[i]);
  const firstDate = (removed[0].match(/^\|\s*(\d{4}-\d{2}-\d{2})/) || [])[1] ?? null;
  const lastDate = (removed[removed.length - 1].match(/^\|\s*(\d{4}-\d{2}-\d{2})/) || [])[1] ?? null;

  const headerIdx = lines.slice(0, removedIdx[0]).map((l, i) => (/^\|\s*дата\s*\|/i.test(l) ? i : -1)).filter((i) => i >= 0).pop();
  const tableHeader = headerIdx != null ? [lines[headerIdx], lines[headerIdx + 1]].filter(Boolean) : [];
  const archive = [...tableHeader, ...removed].join(eol);

  const removedSet = new Set(removedIdx);
  const keptLines = lines.filter((_, i) => !removedSet.has(i));
  const pointer = `> Ротация ${date}: строки ${firstDate}–${lastDate} (${removed.length}) перенесены в \`${archiveRel || 'архив'}\` (полная история там).`;
  const liveHeading = keptLines.findIndex((l) => /^## Живое окно/i.test(l));
  const insertAt = liveHeading >= 0 ? liveHeading : keptLines.length;
  keptLines.splice(insertAt, 0, pointer, '');
  return {
    changed: true,
    live: keptLines.join(eol),
    archive,
    moved: { count: removed.length, first: firstDate, last: lastDate },
  };
}

/** Разбор JSONL-журнала: непустые строки с номером и попыткой JSON.parse (битые не роняют). */
function rawEntries(raw) {
  const { lines, eol } = splitKeepEol(raw);
  const trailing = raw.endsWith('\n');
  const body = trailing ? lines.slice(0, -1) : lines;
  const entries = [];
  body.forEach((line, i) => {
    if (!line.trim()) return;
    let rec;
    try { rec = JSON.parse(line); } catch { rec = null; }
    entries.push({ line, i, rec });
  });
  return { body, eol, trailing, entries };
}

/** Замер = start агента и его записи до finish (или до конца файла, если замер открыт). */
function rawMeasurements(entries) {
  const active = new Map();
  const measurements = new Map();
  const ownerAt = new Map();
  for (const e of entries) {
    const r = e.rec;
    if (!r || !r.agent) continue;
    if (r.kind === 'start') {
      active.set(r.agent, e.i);
      measurements.set(e.i, new Set([e.i]));
    }
    const owner = active.get(r.agent);
    if (owner != null && e.i >= owner) {
      ownerAt.set(e.i, owner);
      measurements.get(owner).add(e.i);
    }
    if (r.kind === 'finish') active.delete(r.agent);
  }
  return { active, measurements, ownerAt };
}

/**
 * План ротации metrics-raw.jsonl: последние keep записей остаются дословно, старые строки —
 * в архив. Замер (start → finish одного агента) не режется границей окна, открытый start
 * (без finish) не покидает живой файл вместе со своими stage/heartbeat/estimate: иначе finish
 * после ротации не найдёт старт или этапы потеряют карточку. Поля записей не переписываются,
 * каждая строка попадает ровно в один файл.
 */
export function planMetricsRawRotation(text, { keep = 60 } = {}) {
  const raw = String(text ?? '');
  const { body, eol, trailing, entries } = rawEntries(raw);
  const unchanged = { changed: false, live: raw, archive: '', moved: { count: 0, first: null, last: null } };
  if (entries.length <= keep) return unchanged;

  const { active, measurements, ownerAt } = rawMeasurements(entries);
  const keptIdx = new Set(entries.slice(-keep).map((e) => e.i));
  for (const i of [...keptIdx]) {
    const owner = ownerAt.get(i);
    if (owner == null) continue;
    for (const j of measurements.get(owner)) keptIdx.add(j);
  }
  for (const owner of active.values()) {
    for (const j of measurements.get(owner)) keptIdx.add(j);
  }

  const moved = entries.filter((e) => !keptIdx.has(e.i));
  if (!moved.length) return unchanged;
  const movedIdx = new Set(moved.map((e) => e.i));
  const liveLines = body.filter((_, i) => !movedIdx.has(i));
  const dateOf = (e) => (typeof e.rec?.ts === 'string' ? e.rec.ts.slice(0, 10) : null);
  const first = dateOf(moved[0]) ?? String(moved[0].i + 1);
  const last = dateOf(moved[moved.length - 1]) ?? String(moved[moved.length - 1].i + 1);
  return {
    changed: true,
    live: liveLines.join(eol) + (trailing ? eol : ''),
    archive: moved.map((e) => e.line).join(eol),
    moved: { count: moved.length, first, last },
  };
}

/** k4650 (#23): запись истории цикла улучшений - «### Большое ретро после итерации N» и всё до следующей. */
const IMPROVEMENT_ENTRY = /^###\s+Большое ретро после итерации\s+(\d+)/i;

/**
 * k4650 (#23): план ротации improvement-cycle.md - живой файл держит последние keep итераций истории.
 * Шапка и реестр гипотез (всё до «## История») не трогаются: это источник правды hypothesis-registry.
 * Запись - блок большого ретро вместе с наблюдениями после него; границы только по целым
 * записям (как в retro-log), середина блока в архив не уезжает.
 *
 * Окно в итерациях, а не в записях: одно большое ретро покрывает 5 итераций, поэтому
 * keep=60 записей означало бы 300 итераций истории - ротация не наступала бы раньше бюджета,
 * и журнал рос бы до любого потолка journalKb. keep в итерациях совпадает по смыслу с
 * journalKeepIterations у retro-log.
 */
export function planImprovementRotation(text, { keep = 60, date = new Date().toISOString().slice(0, 10), archiveRel = '' } = {}) {
  const { lines, eol } = splitKeepEol(text);
  const historyIdx = lines.findIndex((line) => /^##\s+История\s*$/i.test(line));
  const unchanged = (lastBefore) => ({ changed: false, live: text, archive: '', moved: { count: 0, first: null, last: null }, lastBefore, lastAfter: lastBefore });
  if (historyIdx < 0) return unchanged(0);
  const entries = [];
  lines.forEach((line, i) => {
    if (i <= historyIdx) return;
    const m = line.match(IMPROVEMENT_ENTRY);
    if (m) entries.push({ i, number: Number(m[1]) });
  });
  if (!entries.length) return unchanged(0);
  const lastBefore = Math.max(...entries.map((e) => e.number));
  const window = Math.max(1, Math.floor(Number(keep) || 1));
  const firstKept = entries.findIndex((e) => e.number > lastBefore - window);
  if (firstKept <= 0) return unchanged(lastBefore);

  const splitAt = entries[firstKept].i;
  const startAt = entries[0].i;
  const prefix = lines.slice(0, startAt);
  const moved = lines.slice(startAt, splitAt);
  const kept = lines.slice(splitAt);
  const movedHeads = entries.slice(0, firstKept);
  const movedFirst = movedHeads[0].number;
  const movedLast = movedHeads[movedHeads.length - 1].number;
  const pointer = archiveRel
    ? [`> Ротация ${date}: большие ретро ${movedFirst}–${movedLast} перенесены в \`${archiveRel}\` (полная история там).`, '']
    : [`> Ротация ${date}: большие ретро ${movedFirst}–${movedLast} перенесены в архив.`, ''];
  const live = [...prefix, ...pointer, ...kept].join(eol);
  const lastAfter = Math.max(...kept.map((l) => Number((l.match(IMPROVEMENT_ENTRY) || [])[1] || 0)), 0);
  return {
    changed: true,
    live,
    archive: moved.join(eol),
    moved: { count: movedHeads.length, first: movedFirst, last: movedLast },
    lastBefore,
    lastAfter,
  };
}

const PLANS = Object.freeze({
  retro: planRetroRotation,
  metrics: planMetricsRotation,
  raw: planMetricsRawRotation,
  improvement: planImprovementRotation,
});

/** Ротация по виду журнала: вид известен конфигурации проекта, даже если файл переименован. */
export function rotationForKind(kind) {
  const plan = PLANS[kind];
  return plan ? { kind, plan } : null;
}

/** Какой журнал и как резать — по имени файла. Неизвестный файл = ошибка, а не «резка наугад». */
export function rotationFor(file) {
  const base = String(file).replace(/\\/g, '/').split('/').pop();
  if (base === 'retro-log.md') return rotationForKind('retro');
  if (base === 'metrics-log.md') return rotationForKind('metrics');
  if (base === 'metrics-raw.jsonl') return rotationForKind('raw');
  if (base === 'improvement-cycle.md') return rotationForKind('improvement');
  return null;
}
