/**
 * process-14.12: структурированная подсказка к проблеме guard.
 *
 * Жалоба владельца: «слишком сложно, непонятно что вызывать и какие параметры».
 * Поэтому у частых проблем guard печатает не одну строку, а блок:
 *   Что вызвать: <команда>
 *   Параметры:  <флаг/аргумент> = <значение> — откуда взять; варианты: …
 *   Потом:      <следующий шаг>
 * Строится из фактов момента (настройки, пул, доска), а не из общих слов.
 */

function step(title, command, params = [], then = '') {
  return { title, command, params, then };
}

/** Параметр подсказки: значение, откуда его взять, допустимые варианты. */
function param(name, value, from, variants = '') {
  return { name, value: value ?? '', from, variants };
}

const journalFileFromText = (text) => {
  const m = String(text ?? '').match(/tasks\/[a-z-]+\.md/i);
  return m ? m[0] : 'tasks/retro-log.md';
};

function budgetHelp(problem, ctx) {
  const text = String(problem.text ?? '');
  const keep = ctx.settings?.journalKeepIterations ?? 60;
  if (/КБ\s*>\s*бюджета|пора ротировать|журнал/i.test(text)) {
    const file = journalFileFromText(text);
    return {
      steps: [step(
        'Ротация переполненного журнала: старые записи уходят в архив, номера итераций не сдвигаются',
        `node scripts/rotate-journal.mjs --file ${file} --keep ${keep} --apply`,
        [
          param('--file', file, 'имя файла из текста ошибки', 'tasks/retro-log.md | tasks/metrics-log.md'),
          param('--keep', String(keep), 'scripts/process-budget.json → journalKeepIterations', 'целое ≥ 1 (по умолчанию ' + keep + ')'),
          param('--apply', '', 'сначала запусти без него — это dry-run с планом', 'без флага = только план; --apply = перенести в tasks/archive/<YYYY-MM>/'),
        ],
        'node scripts/iterations.mjs --check && node scripts/guard-api.mjs',
      )],
    };
  }
  if (/блоков инжекта|H-ID/i.test(text)) {
    return {
      steps: [step(
        'Инжект переполнен: подтверждённые гипотезы выносятся в правила, мёртвые убираются',
        'node scripts/inject-clean.mjs --apply',
        [
          param('--apply', '', 'сначала без него — посмотреть, какие H уйдут', 'без флага — показать; --apply — записать'),
        ],
        'node scripts/rules-sync.mjs && node scripts/guard-api.mjs',
      )],
    };
  }
  return null;
}

function doneHelp(problem, ctx) {
  const over = ctx.doneOver || [];
  const first = over[0] || '<id>';
  return {
    steps: [
      step(
        'Штатный архиватор Done: карточки уходят с доски в tasks/board-archive-<YYYY-MM>.json (история сохраняется)',
        'node scripts/archive-done.mjs',
        [
          param('--dry-run', '', 'сначала без записи — покажет, сколько уйдёт и что удержится', 'без флага — архивировать; --dry-run — только план'),
          param('--board', '.dsh-kanban.json', 'по умолчанию — доска репозитория', 'путь к файлу доски'),
          param('--archive', 'tasks/board-archive-<YYYY-MM>.json', 'по умолчанию — архив текущего месяца', 'путь к JSON-архиву'),
        ],
        'node scripts/guard-api.mjs',
      ),
      step(
        'Точечно удалить одну карточку через доску (без архива — только если архив не нужен)',
        `node scripts/kanban.mjs delete ${first}`,
        [
          param('<id>', first, 'список «удали самые старые» из текста ошибки; остальные: ' + (over.slice(1, 5).join(', ') || '—'), over.slice(0, 6).join(' | ') || 'id карточки в Done'),
        ],
        'не редактируй .dsh-kanban.json руками',
      ),
    ],
  };
}

function idleHelp(problem, ctx) {
  const pool = ctx.pool || {};
  const members = pool.members?.length ? pool.members : ['coder-1', 'coder-2', 'coder-3'];
  const ready = ctx.readyTodo?.length ? ctx.readyTodo : [];
  const card = ready[0] || '<id>';
  const slot = members[0];
  const brief = `tmp/brief-${slot}.md`;
  return {
    steps: [
      step(
        'Запустить кодера на готовую карточку Todo (порядок целиком — skills/orchestrator.md §«Запуск кодера»)',
        `node scripts/brief.mjs --card ${card} --agent ${slot} && node scripts/dispatch.mjs --agent ${slot} --card ${card} --brief ${brief} --task "<задание>"`,
        [
          param('<слот>', slot, 'scripts/process-config.json → pool.members (свободный слот пула)', members.join(' | ')),
          param('<id>', card, 'карточки Todo с файлом задачи и оценкой', ready.slice(0, 6).join(' | ') || 'готовых карточек в Todo нет'),
          param('--brief', brief, 'создаёт brief.mjs (первая команда); путь для этого слота', 'tmp/brief-<слот>.md'),
          param('--task', '"<одна строка>"', 'заголовок карточки или файл задачи', 'строка без переносов'),
        ],
        'до dispatch: свежий worktree (node scripts/worktree.mjs add coder-N), в бриф «Изоляция: worktree <путь>», agent-timer start --model из пула --brief <бриф> --estimate из карточки',
      ),
      step(
        'Если работа реально застопорена — оформить блокировку фактом (иначе guard справедливо не принимает текст)',
        'в файле задачи tasks/<файл>.md: Status: BLOCKED · или в note карточки: «Блок: <причина>»',
        [
          param('k####', card, 'id реально заблокированной карточки', 'любой id карточки в Todo'),
          param('строка в ретро', `простой обоснован до <ISO>: нет подходящей карточки (заблокирована: ${card} — <причина>)`, 'пишется iteration-close --retro', 'ISO-срок в будущем'),
        ],
        'node scripts/guard-api.mjs',
      ),
    ],
  };
}

function commitHelp() {
  return {
    steps: [
      step(
        'В историю уже написанное сообщение не переписать — поставь k-id в следующий коммит кода',
        'git commit -m "fix(k####): <что сделано>"',
        [
          param('k####', '', 'id карточки, чей код в коммите (доска .dsh-kanban.json или файл задачи)', 'один k-id, без запятой'),
          param('type', 'fix', 'характер правки', 'feat | fix | refactor | test | docs | chore | ci | perf'),
        ],
        'формат: type(scope): описание, ≤100 символов; правило проверяет последний коммит кода',
      ),
      step(
        'Если последний коммит ещё НЕ запушен — можно поправить его сообщение',
        'git commit --amend -m "fix(k####): <что сделано>"',
        [
          param('--amend', '', 'только для локального коммита; переписывает историю', 'нельзя после push — тогда только следующий коммит'),
        ],
        'git status && git log -1',
      ),
    ],
  };
}

function coverageIncludeHelp(problem) {
  const files = [...String(problem?.text ?? '').matchAll(/src\/[^\s:,]+\.(?:ts|tsx)/g)].map((m) => m[0]);
  return {
    steps: [step(
      'Добавить новые файлы в coverage.include — это тот же шаг, что «Coverage include check (BL-34)» в CI',
      'правится vitest.config.ts → test.coverage.include (или scripts/coverage-include-legacy.txt для legacy)',
      [
        param('файлы', files.join(', ') || '<из текста ошибки>', 'список файлов из текста замечания', 'каждый файл — строкой в include'),
        param('coverage.include', "['src/utils/…', 'src/api/…', 'src/components/…']", 'секция include в vitest.config.ts', 'измеряется покрытием'),
        param('legacy-список', 'scripts/coverage-include-legacy.txt', 'только для файлов, бывших до гейта BL-34', 'по строке на файл, не измеряется'),
      ],
      'node scripts/check-coverage-include.mjs && node scripts/guard.mjs --strict',
    )],
  };
}

/** Собрать подсказку для проблемы или null (нет специализированной — остаётся строка fix). */
export function buildProblemHelp(problem, ctx = {}) {
  const rule = problem?.rule || (problem?.rules || [])[0];
  const text = String(problem?.text ?? '');
  if (rule === 'coverage-include') return coverageIncludeHelp(problem);
  if (rule === 'process-budget') return budgetHelp(problem, ctx);
  if (rule === 'доска' && /в Done \d+ карточек/.test(text)) return doneHelp(problem, ctx);
  if (rule === 'простой' && /в Todo/.test(text)) return idleHelp(problem, ctx);
  if (rule === 'дерево' && /последний коммит кода/.test(text)) return commitHelp(problem, ctx);
  return null;
}

/** Текст блока подсказки для человеческого вывода guard (строки без отступа). */
export function renderProblemHelp(help) {
  const lines = [];
  if (!help?.steps?.length) return lines;
  for (const s of help.steps) {
    lines.push('Что вызвать' + (s.title ? ' (' + s.title + ')' : '') + ':');
    lines.push('  ' + s.command);
    if (s.params?.length) {
      lines.push('Параметры:');
      for (const p of s.params) {
        const val = p.value ? ` = ${p.value}` : '';
        lines.push(`  ${p.name}${val}  — откуда: ${p.from}${p.variants ? '; варианты: ' + p.variants : ''}`);
      }
    }
    if (s.then) lines.push('Потом: ' + s.then);
  }
  return lines;
}
