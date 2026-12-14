# Задача: CI - process scripts tests: backend-doctor падает вне локального окружения

Status: IN_PROGRESS
Created: 2026-12-14
Closed:
Источник: CI #426 (fc580b7d), джоба Process Guard, шаг "process scripts tests".

## Факт (лог CI)

```
FAIL scripts/backend-doctor.test.mjs (11 tests | 2 failed)
  > backend.mjs doctor > берёт порт БД из application.yml, а не только из .env
    AssertionError: expected '· порт 8080 свободен\n· .env: ключевы…' to match /5999|НЕ слушается/
  > backend.mjs status: живость API по ответу, а не по факту HTTP > 503 от API — не готов
    AssertionError: expected 'порт 44257: не слушает | API: не отве…' to match /НЕ готов/
Test Files 1 failed | 61 passed (62); Tests 2 failed | 699 passed | 2 skipped (703)
```

## Причина (гипотеза)

Тесты зависят от локального окружения репозитория (.env / application.yml существуют на машине
владельца, но не в CI - они в .gitignore). Поэтому в CI backend.mjs doctor/status ведут себя иначе,
чем ожидает тест.

## Что сделать

- Сделать тесты герметичными: фикстура с .env и application.yml во временном каталоге, явные
  переменные окружения, без зависимости от рабочего дерева.
- Либо, если тест проверяет именно репозиторные файлы - создать их в шаге CI до прогона
  (но лучше герметичность: один владелец правила).
- Проверить, что "503 от API - не готов" проверяет ответ API, а не факт HTTP.

## Проверки

- `npx vitest run --config vitest.scripts.config.ts scripts/backend-doctor.test.mjs` локально.
- Полный `npm run test:scripts` (внимание: worktree.test.mjs падает локально из-за сломанного WSL bash - это не этот срез).
- В CI подтверждается пушем.

## Заметки

[BOARD] Заведена оркестратором 14.12.2026 по логу CI #426.
