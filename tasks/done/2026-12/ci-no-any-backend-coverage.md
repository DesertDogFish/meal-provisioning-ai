# Задача: CI - typecheck:no-any и backend coverage gate

Status: IN_PROGRESS
Created: 2026-12-14
Источник: красный CI на 08069944 (14.12.2026).

## Проблема
- Frontend Tests: шаг «Typecheck (no any)» (`npm run typecheck:no-any`) красный.
- Backend Tests: шаг «Backend tests + coverage gate (JaCoCo LINE >= 0.60)» красный.
- E2E (Playwright): отменён после 20 мин - разобрать почему (таймаут/конкуренция за стенд), молча не списывать.

## Что сделать
- `npm run typecheck:no-any` → найти файлы с `any` (подозрение: новые `src/hooks/*` из k3172 или иной свежий код), убрать `any` типизацией, а не `eslint-disable`.
- backend: `cmd.exe /c "mvn -B -ntp -P coverage-gate verify"` (env из .env) → найти, почему покрытие ниже 0.60 / какой тест падает, добить тестами.
- E2E: `node scripts/ci-watch.mjs` или лог job'а - причина отмены; если конкуренция за стенд, зафиксировать.

## Приёмка
- оба шага зелёные локально с числами;
- CI на новом коммите зелёный по Frontend Tests и Backend Tests;
- E2E: либо зелёный, либо причина отмены записана в карточке.

## Файлы среза
файлы: src/api backend/src/test .github/workflows/ci.yml tasks/ci-no-any-backend-coverage.md
