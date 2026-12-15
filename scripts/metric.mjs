// Метрика итерации: одна строка в tasks/metrics-log.md.
//
//   node scripts/metric.mjs --card k1693 --t-code 12 --t-review 8 --rounds 1 \
//     --gates 4 --flakes "1 из 4" --files 6 --tree 79 --outcome PASS --note "ручные позиции"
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

import { describeProblem, naValue, parseNaSpecs, validateMetricFields } from './lib/metrics-fields.mjs';
import { parseRawRecords, stagesForCard } from './lib/metrics-raw.mjs';

/**
 * k1908: «не замерено» в человекочитаемой таблице. Тильда `~` читалась двояко
 * (тильда / «примерно») и лезла в глаза больше, чем значит. Прочерк — «—».
 * Старые строки с `~` остаются валидными: разбор идёт по разделителям, не по значению.
 */
const DASH = '—';
const LOG = path.join(process.cwd(), 'tasks', 'metrics-log.md');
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

// k1893: этапы замеров не теряются в сыром журнале. Stage-записи не знают карточку,
// поэтому привязка по времени: этап принадлежит последнему start своего агента до
// этапа (start → следующий start этого же агента). Старые записи без start не считаются.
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

function stageTotalsForCard(target) {
  let records;
  try {
    records = parseRawRecords(fs.readFileSync(RAW, 'utf8'));
  } catch {
    return null; // журнала таймера нет: «не замерено», а не нули
  }
  const secByName = {};
  const secByReason = {};
  // k2099: минуты по режимам среза (mode из брифа).
  const secByMode = {};
  let totalSec = 0;
  let blockedSec = 0;
  // k2501: привязка stage → start вынесена в lib/metrics-raw.mjs: то же число гейтов
  // и модель собирает iteration-close, иначе автосбор расходился бы с метрикой.
  for (const r of stagesForCard(records, target)) {
    const sec = Number(r.sec) || 0;
    secByName[r.name] = (secByName[r.name] || 0) + sec;
    totalSec += sec;
    // k2099: mode - строка или массив токенов брифа. Массив делит время поровну;
    // записи без mode читаются как "unknown" (старый формат не теряется).
    const modes = (Array.isArray(r.mode) ? r.mode : String(r.mode ?? '').split(/[,\s]+/))
      .map((m) => String(m).trim()).filter(Boolean);
    if (modes.length) for (const m of modes) secByMode[m] = (secByMode[m] || 0) + sec / modes.length;
    else secByMode.unknown = (secByMode.unknown || 0) + sec;
    if (r.name === 'blocked') {
      // старые записи без причины не теряются: читаются как «категория не указана»
      const reason = String(r.reason || '').trim() || 'не указана';
      secByReason[reason] = (secByReason[reason] || 0) + sec;
      blockedSec += sec;
    }
  }
  if (!totalSec) return null;
  const min = (sec) => Math.round((sec / 60) * 10) / 10;
  const reasons = Object.entries(secByReason).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    // Машинный вид (английские ключи) — для маркера в скобках и парсеров.
    parts: STAGE_ORDER.filter((n) => secByName[n]).map((n) => `${n} ${min(secByName[n])}`),
    // Человеческий вид — для читаемой строки в заметке.
    human: STAGE_ORDER.filter((n) => secByName[n]).map((n) => `${STAGE_LABEL[n] || n} ${min(secByName[n])}`),
    total: min(totalSec),
    // k2022: простой отдельно от работы — сколько тупил, доля от этапов и на что.
    blocked: blockedSec
      ? {
          total: min(blockedSec),
          share: Math.round((blockedSec / totalSec) * 100),
          byReason: reasons.map(([reason, sec]) => ({ reason, min: min(sec) })),
        }
      : null,
    // k2099: минуты по режимам и их доля от общего времени карточки.
    modes: {
      total: min(totalSec),
      byMode: Object.entries(secByMode)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([mode, sec]) => ({ mode, min: min(sec), share: Math.round((sec / totalSec) * 100) })),
    },
  };
}

const stages = stageTotalsForCard(card);
// «Этапов нет» и «этапы не применимы» - разные факты: guard проверяет явность.
// k2501: «не применимо» требует причины - иначе это забытый замер под другим словом.
const stagesNa = args.includes('--stages-na');
const stagesNaReason = get('stages-na').trim();
if (stagesNa && !stagesNaReason) {
  console.error('--stages-na требует причину: --stages-na "<почему этапов нет>" (причина попадёт в заметку и ретро)');
  process.exit(4);
}

// k2501: причина вместо значения - тем же форматом, что читает дашборд: «нет данных: <причина>».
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

const cell = (k, def = DASH) => (na.has(k) ? naValue(na.get(k)) : get(k) || def);
const flakeCellValue = () => {
  if (na.has('flakes')) return naValue(na.get('flakes'));
  const raw = get('flakes').trim();
  const gatesRaw = get('gates').trim();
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
  t_code: cell('t-code'),
  t_review: cell('t-review'),
  rounds: cell('rounds'),
  gates: cell('gates'),
  flakes: flakeCellValue(),
  files: cell('files'),
  tree: get('tree') || DASH,
  outcome: get('outcome') || DASH,
  // модель и тип задачи пишутся в заметку, а не отдельной колонкой: таблица остаётся однородной,
  // но вклад модели в скорость видно и его можно отфильтровать (важно после смены модели 11.12)
  note: [
    get('note'),
    // k1893: полный след этапов в той же ячейке, что модель/тип/объём (таблица однородна).
    // k1908: этапы словами и с явной единицей: «изучение 4 · правки 10 · итого 16 мин».
    // Квадратные скобки оставлены: по ним этапы находят metrics-report.mjs и guard.mjs.
    // k1908: этапы словами для человека. Машинный след оставлен как был
    // (английские имена в скобках несут его), читаемая строка идёт следом:
    // «Этапы: изучение 4 · правки 10 (итого 16 мин)». Парсеры читают первую.
    // k2501: причина «не применимо» идёт ОТДЕЛЬНЫМ маркером: guard ищет дословный
    // «[этапы: не применимо]» и не должен ослепнуть от текста причины.
    stages
      ? `[этапы: ${stages.parts.join(' · ')} · итого ${stages.total}] Этапы: ${stages.human.join(' · ')} (итого ${stages.total} мин)`
      : stagesNa ? '[этапы: не применимо]' + (stagesNaReason ? ` [этапы не сняты: ${stagesNaReason}]` : '') : '',
    // k2022: блокеры отдельным маркером: «тупил N мин из M (доля%), причины: …».
    stages?.blocked
      ? `[блокеры: всего ${stages.blocked.total} мин из ${stages.total} (${stages.blocked.share}%)` +
        stages.blocked.byReason.map((r) => ` · ${r.reason} ${r.min}`).join('') + ']'
      : '',
    // k2099: режимы среза в заметке: «[режимы: code 25 · tests 10]».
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

// k2501: строка не пишется, пока обязательные поля не заполнены значением или причиной.
// Проверка здесь, а не только в iteration-close: metric.mjs - последняя точка записи.
const incomplete = validateMetricFields({
  't-code': get('t-code'), 't-review': get('t-review'), files: get('files'), lines: get('lines'),
  rounds: get('rounds'), gates: get('gates'), model: get('model'), kind: get('kind'),
}, { na });
if (incomplete.length) {
  console.error('МЕТРИКА НЕПОЛНАЯ: строка не записана.');
  for (const p of incomplete) console.error('  • ' + describeProblem(p));
  process.exit(4);
}

const header = `# Метрики итераций (append-only)

Одна строка на итерацию. Заполняется при закрытии карточки: \`node scripts/metric.mjs --card …\`.
**Как читать:** «нет данных: <причина>» значит «не замерено, и вот почему»; «0» - это
ноль, а не «не замерено». Старые строки с «—» читаются так же, но причины в них нет.
Минуты — рабочие минуты этапа, «итого» — их сумма. Этапы перечислены словами в заметке.
«[блокеры: …]» — сколько минут агент тупил (blocked), из-за чего и доля от времени этапов.
Машинные данные лежат в \`tasks/metrics-raw.jsonl\` — его читают скрипты, человеку он не нужен.
Анализ итераций — \`tasks/improvement-cycle.md\`.

| дата | карточка | минут кода | минут ревью | раунды | гейтов | флейки | файлов | дерево | итог | заметка |
|---|---|---|---|---|---|---|---|---|---|---|
`;
const line = `| ${row.date} | ${row.card} | ${row.t_code} | ${row.t_review} | ${row.rounds} | ${row.gates} | ${row.flakes} | ${row.files} | ${row.tree} | ${row.outcome} | ${row.note} |\n`;

if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, header + line);
else fs.appendFileSync(LOG, line);

console.log('записано:', line.trim());
