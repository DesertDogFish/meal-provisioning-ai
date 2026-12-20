#!/usr/bin/env node
// k2564: проверка заголовка коммита до пуша - то же правило, что в CI Conventional Commits (BL-39).
//
//   node scripts/check-commit-msg.mjs <файл-сообщения>   # так его зовёт git commit-msg
//   git log -1 --pretty=%s | node scripts/check-commit-msg.mjs
//
// Формат: type(scope): описание, type из CI (feat|fix|refactor|test|docs|chore|ci|perf),
// scope для работы по карточке - k-id: fix(k2457): …; длина заголовка ≤100 символов.
import fs from 'node:fs';

import { COMMIT_FORMAT_EXAMPLE, COMMIT_TYPES, MAX_SUBJECT_LENGTH, commitSubjectProblem } from '../dsh-orchestrator/lib/guard/lib/hooks.mjs';

const file = process.argv[2];
const message = file ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
const problem = commitSubjectProblem(message);
if (problem) {
  console.error(problem);
  console.error(
    `Формат: type(scope): описание, type ∈ {${COMMIT_TYPES.join(', ')}}; ` +
      `пример: ${COMMIT_FORMAT_EXAMPLE}; длина ≤${MAX_SUBJECT_LENGTH}.`,
  );
  process.exit(1);
}
