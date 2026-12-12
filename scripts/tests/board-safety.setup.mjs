// Страховка прогона тестов: РЕАЛЬНАЯ доска не должна меняться.
//
// Зачем: тесты скриптов работают с доской, и однажды ошибка в тесте уже могла бы записать
// в .dsh-kanban.json. Правило «тесты обязаны брать KANBAN_BOARD_FILE во временном каталоге»
// держалось на внимательности; здесь оно становится отказом инструмента: если хэш доски
// изменился за прогон, весь прогон падает с внятным сообщением.
//
// Подключено в vitest.scripts.config.ts (globalSetup). Проверяемый файл можно подменить
// через BOARD_SAFETY_FILE — это нужно для самопроверки механизма на временном файле.
import crypto from 'node:crypto';
import fs from 'node:fs';

const BOARD = process.env.BOARD_SAFETY_FILE || '.dsh-kanban.json';

const hashOf = () => {
  try {
    return crypto.createHash('md5').update(fs.readFileSync(BOARD)).digest('hex');
  } catch {
    return 'absent';
  }
};

let before = 'absent';

export async function setup() {
  before = hashOf();
}

export async function teardown() {
  const after = hashOf();
  if (after !== before) {
    throw new Error(
      `ТЕСТЫ ИЗМЕНИЛИ ДОСКУ ${BOARD}: ${before} → ${after}.\n` +
        'Тесты скриптов обязаны работать на временной доске: KANBAN_BOARD_FILE в os.tmpdir(), ' +
        'никогда не на реальной .dsh-kanban.json. Откати доску из git и почини тест.',
    );
  }
}
