// Генератор брифа сабагента: собирает обязательный инжект + скилы под тип карточки.
//
//   node scripts/brief.mjs --card k1651 --agent coder-x [--out tmp/brief-coder-x.md]
//
// Зачем: правила и лучшие практики лежат в skills/*.md, но агент их не читает, если их нет
// в брифе. Список «что приложить» раньше держался в моей голове и выпадал. Теперь он выводится
// из типа карточки и проверяется spawn-guard.
//
// Тип определяется по метке карточки и по названию/файлу задачи.

import fs from 'node:fs';

const argv = process.argv.slice(2);
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const cardId = arg('card');
const agent = arg('agent', 'subagent');
const out = arg('out', `tmp/brief-${agent}.md`);
if (!cardId) {
  console.error('нужно --card <id>');
  process.exit(2);
}

const board = JSON.parse(fs.readFileSync('.dsh-kanban.json', 'utf8'));
const card = board.cards.find((c) => c.id === cardId);
if (!card) {
  console.error(`карточки ${cardId} нет в доске`);
  process.exit(2);
}

const text = `${card.title} ${card.note || ''}`.toLowerCase();
const label = (card.label || '').toLowerCase();

/** Скилы, которые обязательны для этого типа карточки. */
// coding-rules, testing и test-task сюда НЕ входят: они выдаются в фазах кода и тестов
const skills = new Set(['skills/principles.md', 'skills/kanban-workflow.md']);
if (label.includes('mock-port') || /перенос|макет|паритет/.test(text)) {
  skills.add('skills/port-mock.md');
  skills.add('skills/design-parity.md');
}
if (label.includes('bug') || /баг|дефект|не работает|теряется|врёт/.test(text)) skills.add('skills/fix-bug.md');
if (/миграц|схема бд|flyway|таблиц/.test(text)) skills.add('skills/migrations.md');
if (/док|докум|readme|архитектур/.test(text)) skills.add('skills/docs-sync.md');
if (/поход|каталог|деньг|цена|чек|mock|auth|полигон/.test(text)) skills.add('skills/domain-rules.md');

// гипотеза цикла: первая открытая из реестра
let hypothesis = 'H14';
try {
  const cyc = fs.readFileSync('tasks/improvement-cycle.md', 'utf8');
  const open = [...cyc.matchAll(/^\|\s*(H\d+)\s*\|[^\n]*\|\s*(?:проверяется|в проверке)/gm)].map((m) => m[1]);
  if (open.length) hypothesis = open[0];
} catch { /* нет файла */ }

const inject = fs.readFileSync('scripts/inject-template.md', 'utf8');
const markers = [...inject.split('\n').filter((l) => /^\[[a-zа-я-]+\]/.test(l))];

const taskFile = (card.note || '').match(/Задача:\s*(tasks\/[A-Za-z0-9_./-]+\.md)/)?.[1] || 'tasks/<файл>.md';

const minimal = argv.includes('--minimal');
const brief = `# Бриф: ${agent} (карточка ${cardId})${minimal ? ' · минимальный' : ''}

## Задание
${card.title}

Файл задачи: ${taskFile}
${card.note ? '\n' + card.note.split('\n').slice(1).join('\n').trim() : ''}

Гипотеза цикла: ${hypothesis}

## Правила (обязательный инжект)
${markers.map((m) => m.trim()).join('\n')}

${minimal ? '' : `## Прочитать скилы (обязательно для этой карточки)\n${[...skills].map((s) => `- ${s}`).join('\n')}`}

## Проверки
- стенд: \`node scripts/backend.mjs status\` (:8080), фронт :5173
- код: \`npm run test\`, \`npm run typecheck:all\`, \`npx eslint\` по изменённым файлам
- гейты паритета: \`node scripts/parity/full-diff.mjs --screen <slug>\` (фикстура 50 для экранов похода)
- интерактив по сценарию задачи (обязателен, если карточка меняет поведение UI)
- в конце: \`node scripts/polygon.mjs --reset\` → «эталон: ДА»

## Отчёт
- что изменено (файл:строка), числа прогонов, что «не применимо»/«не проверял»
- этапы с минутами: \`node scripts/agent-timer.mjs stage --agent ${agent} --name <этап> --sec <секунды>\`

Не коммить.
`;

fs.writeFileSync(out, brief);
console.log(`бриф собран: ${out}`);
console.log(`скилов: ${skills.size} · маркеров инжекта: ${markers.length} · гипотеза ${hypothesis}`);
console.log('проверка: node scripts/spawn-guard.mjs --agent ' + agent + ' --card ' + cardId + ' --brief ' + out);
