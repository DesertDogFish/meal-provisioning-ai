// k5966: контракт брифа кодера - кодер только код, процессные шаги в бриф не попадают.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CODER_NO_PROCESS_LINE, briefSize, cardBriefDigest, coderBriefProblems, mentionedFiles,
  normalizeTestCommands, processStepsInBrief, renderCoderTestLines, sliceTestCommands,
} from './coder-brief.mjs';

const CLEAN_BRIEF = [
  '# Бриф: coder-1s (карточка k1)',
  '',
  '## Задание',
  'починить парсер дат',
  '',
  '## Карточка k1',
  '- роль: coder',
  '- Изоляция: worktree D:/wt/coder-1s',
  '- границы: работай только в своём worktree; чужие файлы не трогай.',
  '- тесты среза: npm run test -- src/utils/dates.test.ts',
  CODER_NO_PROCESS_LINE,
  '- отчёт: файлы (файл:строка), числа тестов, что не проверял.',
].join('\n');

describe('processStepsInBrief', () => {
  it('чистый бриф кодера без процессных шагов', () => {
    assert.deepEqual(processStepsInBrief(CLEAN_BRIEF), []);
  });

  it('ловит коммит, мерж, пуш, guard, замер, метрики и записи доски с номером строки', () => {
    const dirty = [
      '## Задание',
      'закоммить: node scripts/slice.mjs commit --card k1',
      'потом slice_merge в dev и git push',
      'guard.mjs --strict должен быть зелёным',
      'node scripts/agent-timer.mjs start',
      'metric.mjs --card k1',
      'card_move и review_verdict тоже сделай',
      'git commit --no-verify',
    ].join('\n');
    const ids = processStepsInBrief(dirty).map((hit) => hit.id);
    for (const id of ['slice-commit', 'slice-merge', 'git-push', 'guard', 'agent-timer', 'metrics', 'board-writes', 'git-commit']) {
      assert.ok(ids.includes(id), 'не найден шаг ' + id + ' в ' + ids.join(','));
    }
    const commit = processStepsInBrief(dirty).find((hit) => hit.id === 'slice-commit');
    assert.equal(commit.line, 2);
    assert.match(commit.text, /slice\.mjs commit/);
  });

  it('строка контракта «не коммить метрики/ретро» не считается нарушением', () => {
    assert.match(CODER_NO_PROCESS_LINE, /не коммить/);
    assert.deepEqual(processStepsInBrief(CODER_NO_PROCESS_LINE), []);
  });
});

describe('coderBriefProblems', () => {
  it('бриф с заданием, границей, тестами, отчётом и без обвязки проходит', () => {
    assert.deepEqual(coderBriefProblems(CLEAN_BRIEF), []);
  });

  it('перечисляет отсутствующие блоки', () => {
    const problems = coderBriefProblems('## Задание\nпочинить');
    assert.ok(problems.some((p) => /чужие файлы/.test(p)));
    assert.ok(problems.some((p) => /тесты среза/.test(p)));
    assert.ok(problems.some((p) => /ничего не коммить/.test(p)));
    assert.ok(problems.some((p) => /отчёт/.test(p)));
  });

  it('процессный шаг - отдельная проблема с подсказкой, кому он принадлежит', () => {
    const problems = coderBriefProblems(CLEAN_BRIEF + '\nсделай slice_commit');
    assert.equal(problems.length, 1);
    assert.match(problems[0], /slice-commit/);
    assert.match(problems[0], /оркестратор/);
  });

  it('requireTestCommand=false не требует команды тестов', () => {
    const brief = CLEAN_BRIEF.replace('- тесты среза: npm run test -- src/utils/dates.test.ts\n', '');
    assert.ok(coderBriefProblems(brief).some((p) => /тесты среза/.test(p)));
    assert.ok(!coderBriefProblems(brief, { requireTestCommand: false }).some((p) => /тесты среза/.test(p)));
  });
});

describe('sliceTestCommands', () => {
  it('явный аргумент важнее текста карточки', () => {
    assert.deepEqual(
      sliceTestCommands({ explicit: 'npm run test -- a.test.ts', taskText: 'Проверки: npm run lint' }),
      ['npm run test -- a.test.ts'],
    );
  });

  it('берёт команды из строки «Проверки:» с код-спанами', () => {
    const text = 'Проверки: `npm run test` и `npm run lint`';
    assert.deepEqual(sliceTestCommands({ taskText: text }), ['npm run test', 'npm run lint']);
  });

  it('берёт голую команду из строки «Тесты среза:»', () => {
    assert.deepEqual(sliceTestCommands({ taskText: 'Тесты среза: npx vitest run src/a.test.ts' }), ['npx vitest run src/a.test.ts']);
  });

  it('прозаическую строку «Проверки: всё хорошо» командой не считает', () => {
    assert.deepEqual(sliceTestCommands({ taskText: 'Проверки: всё хорошо', files: [] }), []);
  });

  it('по файлам среза даёт минимальную команду каждой группы', () => {
    const commands = sliceTestCommands({ files: ['backend/src/main/java/A.java', 'src/app.ts', 'e2e/login.spec.ts', 'dsh-orchestrator/lib/a.mjs'] });
    assert.equal(commands.length, 4);
    assert.match(commands[0], /mvn -B -o test/);
    assert.match(commands[1], /npm run test/);
    assert.match(commands[1], /npm run test:e2e/);
    assert.match(commands[3], /npm --prefix dsh-orchestrator test/);
  });

  it('без команд и файлов - пусто, без выдуманного прогона', () => {
    assert.deepEqual(sliceTestCommands({}), []);
  });

  it('normalizeTestCommands чистит бэктики, пустые строки и дубли', () => {
    assert.deepEqual(normalizeTestCommands('`npm test`\n\n npm test \n`npm test`'), ['npm test']);
    assert.deepEqual(normalizeTestCommands(['a', ' a ', '']), ['a']);
    assert.deepEqual(normalizeTestCommands(null), []);
  });
});

describe('renderCoderTestLines', () => {
  it('команды - по строке с префиксом', () => {
    assert.deepEqual(renderCoderTestLines(['npm test', 'npm run lint']), ['- тесты среза: npm test', '- тесты среза: npm run lint']);
  });

  it('пусто - честное «не заданы», а не выдуманная команда', () => {
    const lines = renderCoderTestLines([]);
    assert.equal(lines.length, 1);
    assert.match(lines[0], /не заданы/);
  });
});

describe('cardBriefDigest', () => {
  const LONG = [
    'Цель (владелец, 19.12): починить срез и не раздувать бриф.',
    '',
    'Факты: ' + 'длинный контекст решения, который кодеру не нужен. '.repeat(20),
    '',
    'Задачи: 1) найти владельца правила; 2) минимальный фикс; 3) тест на регрессию.',
    '',
    'Критерий: тесты зелёные, срез принят без ручной обвязки. Оценка C2 · 45 мин.',
    '',
    'Ограничения: не трогать чужие файлы; не менять схему store.',
    '',
    'Не делать: не коммитить в main, не писать журналы.',
  ].join('\n');

  it('цель, критерий и ограничения остаются целиком, контекст и план - ссылкой на карточку', () => {
    const digest = cardBriefDigest({ id: 'k6905', title: 'Длинная карточка', note: LONG });
    assert.match(digest.text, /^## Задание \(k6905\)/);
    assert.match(digest.text, /Цель \(владелец, 19\.12\): починить срез и не раздувать бриф\./);
    assert.match(digest.text, /Критерий: тесты зелёные, срез принят без ручной обвязки\./);
    assert.doesNotMatch(digest.text, /Оценка C2/);
    assert.match(digest.text, /Ограничения: не трогать чужие файлы; не менять схему store\./);
    assert.match(digest.text, /Не делать: не коммитить в main, не писать журналы\./);
    assert.doesNotMatch(digest.text, /длинный контекст решения/);
    assert.doesNotMatch(digest.text, /Задачи:/);
    assert.match(digest.text, /Полное описание - в карточке k6905 \(card_show\): сжато факты, задачи\./);
    assert.deepEqual(processStepsInBrief(digest.text), []);
    assert.ok(digest.text.length * 3 < LONG.length, digest.text.length + ' из ' + LONG.length);
  });

  it('короткую карточку не режет: заголовок и note целиком', () => {
    const note = 'Задача: tasks/t.md\nКратко: починить парсер дат';
    const digest = cardBriefDigest({ id: 'k1', title: 'Парсер дат', note });
    assert.match(digest.text, /Парсер дат/);
    assert.match(digest.text, /Кратко: починить парсер дат/);
    assert.doesNotMatch(digest.text, /Задача: tasks\/t\.md/);
  });

  it('карточку без опознанных секций не теряет: возвращает note как есть', () => {
    const note = 'свободный текст задания без меток. '.repeat(20);
    const digest = cardBriefDigest({ id: 'k2', note });
    assert.ok(digest.text.includes(note.trim().slice(0, 120)));
    assert.deepEqual(digest.dropped, []);
  });

  it('когда нечего оставить, огромный note ограничен maxChars с честным многоточием', () => {
    const digest = cardBriefDigest({ id: 'k3', note: 'Факты: ' + 'я'.repeat(1000), maxChars: 100 });
    assert.ok(digest.body.length <= 100);
    assert.match(digest.body, /…$/);
  });
});

describe('briefSize', () => {
  it('считает символы, байты UTF-8, строки, слова и оценку токенов', () => {
    const size = briefSize('привет мир\nвторая строка');
    assert.equal(size.chars, 24);
    assert.equal(size.bytes, Buffer.byteLength('привет мир\nвторая строка', 'utf8'));
    assert.equal(size.lines, 2);
    assert.equal(size.words, 4);
    assert.equal(size.approxTokens, 8);
  });

  it('пустой текст - нули, а не одна пустая строка', () => {
    assert.deepEqual(briefSize(''), { chars: 0, bytes: 0, lines: 0, words: 0, approxTokens: 0 });
  });
});

describe('mentionedFiles', () => {
  it('берёт явные «файлы:», пути и имена в код-спанах, дубли убирает', () => {
    const text = 'файлы: src/app.ts\nправь lib/services/flow-launch.mjs и `dates.test.ts`; ещё раз lib/services/flow-launch.mjs';
    assert.deepEqual(mentionedFiles(text), ['src/app.ts', 'lib/services/flow-launch.mjs', 'dates.test.ts']);
  });

  it('URL, служебные каталоги и lock-файлы - не файлы среза', () => {
    const text = 'см. https://nodejs.org/api/fs.html, tasks/done/2026-12/t.md, node_modules/x/y.js, package-lock.json, src/ok.ts';
    assert.deepEqual(mentionedFiles(text), ['src/ok.ts']);
  });

  it('лимит списка соблюдается', () => {
    const text = Array.from({ length: 12 }, (_, i) => 'src/f' + i + '.ts').join(' ');
    assert.equal(mentionedFiles(text, { limit: 5 }).length, 5);
  });
});

