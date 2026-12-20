// Метрика итерации: одна строка в tasks/metrics-log.md.
//
//   node scripts/metric.mjs --card k1693 --t-code 12 --t-review 8 --rounds 1 \
//     --gates 4 --flakes "1 из 4" --files 6 --tree 79 --outcome PASS --note "ручные позиции"
//
// k5842: строка пишется в store (таблица iterations), а tasks/metrics-log.md - её рендер.
// --iteration <номер> связывает строку с итерацией (его передаёт iteration-close.mjs).
//
// k1893: этапы замеров (scripts/agent-timer.mjs) собираются в ту же строку из
// tasks/metrics-raw.jsonl. Не было замеров вовсе — передай --stages-na: это явное
// «не применимо», которое guard отличает от забытых этапов.
//
// k2022: этап blocked (простой) пишется с причиной; в заметку добавляется маркер
// «[блокеры: всего N мин из M (доля%) · <категория> N · …]» — его читает metrics-report.mjs.
//
// Зачем: без цифр улучшения процесса — это разговоры. Строка копится append-only, анализ
// каждые 5 итераций (tasks/improvement-cycle.md).

import fs from 'node:fs';
import path from 'node:path';

import { describeProblem, naValue, parseNaSpecs, validateMetricFields } from '../process/metrics-fields.mjs';
import { parseRawRecords, stagesForCard } from '../guard/lib/metrics-raw.mjs';
import { openStore } from '../store/index.mjs';
import { recordMetric } from '../services/iteration.mjs';
import {
  MEASURED_VALUE_FIELDS, gateStageCount, gatesValue, manualFieldError, measuredFieldValues, metricsForCard, stageTotals,
} from '../services/iteration-metrics.mjs';

/**
 * k1908: «не замерено» в человекочитаемой таблице. Тильда `~` читалась двояко
 * (тильда / «примерно») и лезла в глаза больше, чем значит. Прочерк — «—».
 * Старые строки с `~` остаются валидными: разбор идёт по разделителям, не по значению.
 */
const DASH = '—';
const args = process.argv.slice(2);
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : '';
};
// Повторяемые флаги (--na): один флаг - несколько значений.
const getAll = (k) => args.reduce((acc, a, i) => (a === '--' + k && args[i + 1] && !args[i + 1].startsWith('--') ? [...acc, args[i + 1]] : acc), []);

const card = get('card');
if (!card) {
  console.error('нужно --card <id|имя>');
  process.exit(2);
}
// k5891: обязательные t-code/t-review/rounds/gates не принимаются из рук -
// только из закрытых замеров store (metricsForCard).
for (const key of MEASURED_VALUE_FIELDS) {
  if (get(key).trim()) {
    console.error(manualFieldError(key));
    process.exit(4);
  }
}

const RAW = path.join(process.cwd(), 'tasks', 'metrics-raw.jsonl');
const STAGE_ORDER = ['bootstrap', 'study', 'data', 'implement', 'tests', 'gates', 'interactive', 'report', 'blocked', 'other'];
/**
 * k1908: этапы — словами. Владелец читает журнал глазами; «study 4 · implement 12»
 * заставлял сверяться со словарём внутренних имён. Парсер (metrics-report.mjs)
 * понимает и русские подписи, и старые английские — история не ломается.
 */
const STAGE_LABEL = {
  bootstrap: 'подготовка',
  study: 'изучение',
  data: 'данные',
  implement: 'правки',
  tests: 'тесты',
  gates: 'гейты',
  interactive: 'проверка руками',
  report: 'отчёт',
  blocked: 'блокировка',
  other: 'прочее',
};

/** Записи legacy-журнала замеров: нет файла - пусто, это не падение. */
function readRawRecords() {
  try {
    return parseRawRecords(fs.readFileSync(RAW, 'utf8'));
  } catch {
    return [];
  }
}

function stageTotalsForCard(target, records) {
  const secByName = {};
  const secByReason = {};
  const secByMode = {};
  let totalSec = 0;
  let blockedSec = 0;
  for (const r of stagesForCard(records, target)) {
    const sec = Number(r.sec) || 0;
    secByName[r.name] = (secByName[r.name] || 0) + sec;
    totalSec += sec;
    const modes = (Array.isArray(r.mode) ? r.mode : String(r.mode ?? '').split(/[,\s]+/))
      .map((m) => String(m).trim()).filter(Boolean);
    if (modes.length) for (const m of modes) secByMode[m] = (secByMode[m] || 0) + sec / modes.length;
    else secByMode.unknown = (secByMode.unknown || 0) + sec;
    if (r.name === 'blocked') {
      const reason = String(r.reason || '').trim() || 'не указана';
      secByReason[reason] = (secByReason[reason] || 0) + sec;
      blockedSec += sec;
    }
  }
  if (!totalSec) return null;
  const min = (sec) => Math.round((sec / 60) * 10) / 10;
  const reasons = Object.entries(secByReason).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    parts: STAGE_ORDER.filter((n) => secByName[n]).map((n) => `${n} ${min(secByName[n])}`),
    human: STAGE_ORDER.filter((n) => secByName[n]).map((n) => `${STAGE_LABEL[n] || n} ${min(secByName[n])}`),
    total: min(totalSec),
    blocked: blockedSec
      ? {
          total: min(blockedSec),
          share: Math.round((blockedSec / totalSec) * 100),
          byReason: reasons.map(([reason, sec]) => ({ reason, min: min(sec) })),
        }
      : null,
    modes: {
      total: min(totalSec),
      byMode: Object.entries(secByMode)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([mode, sec]) => ({ mode, min: min(sec), share: Math.round((sec / totalSec) * 100) })),
    },
  };
}

// «Этапов нет» и «этапы не применимы» - разные факты: guard проверяет явность.
// k2501: «не применимо» требует причины - иначе это забытый замер под другим словом.
const stagesNa = args.includes('--stages-na');
const stagesNaReason = get('stages-na').trim();
if (stagesNa && !stagesNaReason) {
  console.error('--stages-na требует причину: --stages-na "<почему этапов нет>" (причина попадёт в заметку и ретро)');
  process.exit(4);
}

const na = new Map();
const naParsed = parseNaSpecs(getAll('na'));
for (const p of naParsed.problems) console.error(describeProblem(p));
if (naParsed.problems.length) process.exit(4);
for (const [field, reason] of naParsed.specs) na.set(field, reason);
const reviewNa = get('review-na').trim();
if (args.includes('--review-na') && !reviewNa) {
  console.error('--review-na требует причину: --review-na "<почему ревью не замерено>"');
  process.exit(4);
}
if (reviewNa) {
  if (na.has('t-review')) {
    console.error('t-review: причина задана дважды (--na и --review-na) - оставь одну');
    process.exit(4);
  }
  na.set('t-review', reviewNa);
}
// k6021: гейты причиной не заменяются - 0 пишет правило «гейтов не было», а не --na.
if (na.has('gates')) {
  console.error(describeProblem({ field: 'gates', code: 'gates-na-forbidden' }));
  process.exit(4);
}

// k5891: метрика и этапы - из store (events+measurements), ручные значения
// t-code/t-review/rounds/gates отклонены выше; причина --na остаётся только
// для случая, когда замер не дал значения.
let store;
try {
  store = openStore();
} catch (e) {
  console.error('store: метрика не записана: ' + (e?.message || e));
  process.exit(5);
}
const measured = metricsForCard(store, card);
const rawRecords = readRawRecords();
// k6021: карточка без замера и без stage-записей gates получает 0 (гейтов не было),
// а не «нет данных», которое красит guard закрытия.
const gates = gatesValue(measured, { rawGateStages: gateStageCount(stagesForCard(rawRecords, card)) });
const measuredValues = measuredFieldValues(measured, na, naValue);
for (const key of MEASURED_VALUE_FIELDS) na.delete(key);
const storedStages = stageTotals(measured.stageEntries);
const stages = storedStages ?? stageTotalsForCard(card, rawRecords);

const cell = (k, def = DASH) => (na.has(k) ? naValue(na.get(k)) : get(k) || def);
const flakeCellValue = () => {
  if (na.has('flakes')) return naValue(na.get('flakes'));
  const raw = get('flakes').trim();
  const gatesRaw = String(gates.value ?? '');
  const gatesN = /^\d+$/.test(gatesRaw) && Number(gatesRaw) > 0 ? gatesRaw : '';
  if (!raw) return gatesN ? '0 из ' + gatesN : DASH;
  if (/^0$/.test(raw)) return gatesN ? '0 из ' + gatesN : DASH;
  return raw;
};
const noteField = (k, label, suffix = '') => {
  if (na.has(k)) return `[${label}: ${naValue(na.get(k))}]`;
  return get(k) ? `[${label}: ${get(k)}${suffix}]` : '';
};

const row = {
  // локальная дата: UTC-срез сдвигал ночные итерации на предыдущий день
  date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  card,
  tCode: measuredValues['t-code'],
  tReview: measuredValues['t-review'],
  rounds: measuredValues.rounds,
  gates: gates.value,
  flakes: flakeCellValue(),
  source: measured.coderCount > 0 ? 'measured' : 'manual',
  files: cell('files'),
  tree: get('tree') || DASH,
  outcome: get('outcome') || DASH,
  // модель и тип задачи пишутся в заметку, а не отдельной колонкой: таблица остаётся однородной,
  // но вклад модели в скорость видно и его можно отфильтровать (важно после смены модели 11.12)
  note: [
    get('note'),
    stages
      ? `[этапы: ${stages.parts.join(' · ')} · итого ${stages.total}] Этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин)`
      : stagesNa ? '[этапы: не применимо]' + (stagesNaReason ? ` [этапы не сняты: ${stagesNaReason}]` : '') : '',
    stages?.blocked
      ? `[блокеры: всего ${stages.blocked.total} мин из ${stages.total} (${stages.blocked.share}%)` +
        stages.blocked.byReason.map((r) => ` · ${r.reason} ${r.min}`).join('') + ']'
      : '',
    stages?.modes?.byMode.length
      ? `[режимы: ${stages.modes.byMode.map((m) => `${m.mode} ${m.min}`).join(' · ')}]`
      : stagesNa ? '[режимы: не применимо]' : '',
    noteField('model', 'модель'),
    noteField('kind', 'тип'),
    noteField('lines', 'объём', ' строк'),
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\|/g, '/'),
};

const incomplete = validateMetricFields({
  't-code': measuredValues['t-code'], 't-review': measuredValues['t-review'], files: get('files'), lines: get('lines'),
  rounds: measuredValues.rounds, gates: gates.value, model: get('model'), kind: get('kind'),
}, { na });
if (incomplete.length) {
  console.error('МЕТРИКА НЕПОЛНАЯ: строка не записана.');
  for (const p of incomplete) console.error('  • ' + describeProblem(p));
  process.exit(4);
}
// k5842: сначала store, потом файл - строка рендерится из записанной строки, а не из argv:
// metrics-log.md не может разойтись с источником правды (запись журнала - сервис итерации).
let result;
try {
  result = recordMetric({
    store, row, iteration: get('iteration') || null, model: get('model') || null, kind: get('kind') || null,
  });
} catch (e) {
  console.error('store: метрика не записана: ' + (e?.message || e));
  process.exit(5);
} finally {
  store?.close();
}

console.log('записано:', result.line.trim());
