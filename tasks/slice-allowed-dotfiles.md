# Задача: slice.mjs не принимает dotfile с длинным расширением

Status: IN_PROGRESS
Created: 2026-12-16
Источник: замечание review-30 по срезу D k4118
файлы: scripts/lib/staged-scope.mjs scripts/lib/staged-scope.test.mjs tasks/slice-allowed-dotfiles.md

## Проблема
scripts/lib/staged-scope.mjs:13 принимает токен, если он матчит /\.[a-z]{1,10}$/ (или содержит / или *).
`.semgrepignore` - 12 букв после точки - отбрасывается, поэтому `slice.mjs commit` не может закоммитить
такой файл даже при чистом guard. Реальный случай: в k4118 пришлось откатить `.semgrepignore`.
Обходной путь - указать в файле задачи `*.semgrepignore`, но это костыль.

## Что сделать
- Принимать dotfiles по `^\.[\w.-]+$` вместо ограничения длины 10.
- Тест: `.semgrepignore` в списке разрешённых; обычные пути не сломаны.
- Проверки: vitest по staged-scope/slice тестам, guard --strict.

## Проверки
- npx vitest run --config vitest.scripts.config.ts (затронутые файлы)
- node scripts/guard.mjs --strict

## Заметки
- 2026-12-16 coder-21: `scripts/lib/staged-scope.mjs:13-16` — к старому правилу короткого расширения добавлен
  dotfile-регекс `^\.[\w.-]+$`; чистая замена отбросила бы голые `AGENTS.md`/`package.json`, которые сегодня
  принимаются. Тест `scripts/lib/staged-scope.test.mjs` (7 кейсов): RED 2 failed | 5 passed -> GREEN 7 passed.
  Смежные slice/guard-git тесты: 48 passed, 0 failed; eslint 0; guard --strict: 37 проверок, 0 косяков.
