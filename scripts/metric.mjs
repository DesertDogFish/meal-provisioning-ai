// Метрика итерации: одна строка в tasks/metrics-log.md.
//
//   node scripts/metric.mjs --card k1693 --t-code 12 --t-review 8 --rounds 1 \
//     --gates 4 --flakes "1 из 4" --files 6 --tree 79 --outcome PASS --note "ручные позиции"
//
// k1893: этапы замеров (scripts/agent-timer.mjs) собираются в ту же строку из
// tasks/metrics-raw.jsonl. Не было замеров вовсе — передай --stages-na: это явное
// «не применимо», которое guard отличает от забытых этапов.
//
// Зачем: без цифр улучшения процесса — это разговоры. Строка копится append-only, анализ
// каждые 5 итераций (tasks/improvement-cycle.md).

import fs from 'node:fs';
import path from 'node:path';

const LOG = path.join(process.cwd(), 'tasks', 'metrics-log.md');
const args = process.argv.slice(2);
const get = (k) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : '';
};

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

function stageTotalsForCard(target) {
  let records;
  try {
    records = fs.readFileSync(RAW, 'utf8').split('\n').filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch {
    return null; // журнала таймера нет: «не замерено», а не нули
  }
  const startsByAgent = new Map();
  for (const r of records) {
    if (r.kind !== 'start' || !r.agent) continue;
    if (!startsByAgent.has(r.agent)) startsByAgent.set(r.agent, []);
    startsByAgent.get(r.agent).push({ ts: Date.parse(r.ts), card: r.card });
  }
  for (const list of startsByAgent.values()) list.sort((a, b) => a.ts - b.ts);
  const secByName = {};
  let totalSec = 0;
  for (const r of records) {
    if (r.kind !== 'stage' || !r.agent) continue;
    const ts = Date.parse(r.ts);
    const sec = Number(r.sec) || 0;
    if (!Number.isFinite(ts) || sec <= 0) continue;
    let owner = null;
    for (const s of startsByAgent.get(r.agent) || []) { if (s.ts <= ts) owner = s; else break; }
    if (!owner || owner.card !== target) continue;
    secByName[r.name] = (secByName[r.name] || 0) + sec;
    totalSec += sec;
  }
  if (!totalSec) return null;
  const min = (sec) => Math.round((sec / 60) * 10) / 10;
  return {
    parts: STAGE_ORDER.filter((n) => secByName[n]).map((n) => `${n} ${min(secByName[n])}`),
    total: min(totalSec),
  };
}

const stages = stageTotalsForCard(card);
// «Этапов нет» и «этапы не применимы» — разные факты: guard проверяет явность.
const stagesNa = args.includes('--stages-na');

const row = {
  // локальная дата: UTC-срез сдвигал ночные итерации на предыдущий день
  date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  card,
  t_code: get('t-code') || '~',
  t_review: get('t-review') || '~',
  rounds: get('rounds') || '~',
  gates: get('gates') || '~',
  flakes: get('flakes') || '0',
  files: get('files') || '~',
  tree: get('tree') || '~',
  outcome: get('outcome') || '~',
  // модель и тип задачи пишутся в заметку, а не отдельной колонкой: таблица остаётся однородной,
  // но вклад модели в скорость видно и его можно отфильтровать (важно после смены модели 11.12)
  note: [
    get('note'),
    // k1893: полный след этапов в той же ячейке, что модель/тип/объём (таблица однородна).
    stages ? `[этапы: ${stages.parts.join(' · ')} · итого ${stages.total}]` : stagesNa ? '[этапы: не применимо]' : '',
    get('model') ? `[модель: ${get('model')}]` : '',
    get('kind') ? `[тип: ${get('kind')}]` : '',
    get('lines') ? `[объём: ${get('lines')} строк]` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\|/g, '/'),
};

const header = `# Метрики итераций (append-only)

Одна строка на итерацию. Заполняется при закрытии карточки: \`node scripts/metric.mjs --card …\`.
\`~\` = не замерено (оценка пост-фактум). Анализ — \`tasks/improvement-cycle.md\`.

| дата | карточка | t_code, мин | t_review, мин | раунды | гейтов | флейки | файлов | дерево | итог | заметка |
|---|---|---|---|---|---|---|---|---|---|---|
`;
const line = `| ${row.date} | ${row.card} | ${row.t_code} | ${row.t_review} | ${row.rounds} | ${row.gates} | ${row.flakes} | ${row.files} | ${row.tree} | ${row.outcome} | ${row.note} |\n`;

if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, header + line);
else fs.appendFileSync(LOG, line);

console.log('записано:', line.trim());
