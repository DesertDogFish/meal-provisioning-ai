# Задача: время решения в «Решённых» (res-when)

Status: IN_PROGRESS (генерируется, не править руками)
Created: 2026-12-16
Источник: замечание review/кодера по k3458: роль res-when в карте паритета есть, а данных в контракте нет

## Проблема
В «Решённых» нельзя показать, когда решение принято: `ResolutionItem` (backend RecipeResolutionService.ResolutionItem:88-101, src/types/resolution.ts:97-117) не содержит времени решения. UI уже умеет рисовать `.res-when`, карта паритета помечает роль optional.

## Что сделать
- Аддитивное поле `decidedAt` (ISO) в ResolutionItem: backend DTO + mock + TS-типы.
- Заполнять временем перехода статуса (confirmed/rejected/manual link).
- UI «Решённых» показывает дату, когда поле есть; без поля строка не рисуется.
- Миграция не нужна, если берётся из существующего updated_at/аудита; иначе - отдельная миграция по skills/migrations.md.
- Тесты: backend DTO-сериализация, mock, компонент с/без decidedAt.

## Проверки
- mvn test по затронутым классам; npm run test; typecheck:all
- паритет resolution-m-done: res-when сопоставляется
- polygon --reset
