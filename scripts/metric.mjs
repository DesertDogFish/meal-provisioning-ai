// Метрика итерации: одна строка в tasks/metrics-log.md.
//
//   node scripts/metric.mjs --card k1693 --t-code 12 --t-review 8 --rounds 1 \
//     --gates 4 --flakes "1 из 4" --files 6 --tree 79 --outcome PASS --note "ручные позиции"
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
