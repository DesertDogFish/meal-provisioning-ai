# Задача: k3287 - frontend vitest

Status: IN_REVIEW
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Явно задать pool/maxWorkers/isolate в vitest.config.ts и замерить npm test до/после. Факт coder-1u: до 24.4/21.1 с, 8 воркеров 32.5/32.0 с, контроль 15 воркеров 24.0 с - на простое 8 медленнее; isolate: true оставлен. Остаток: решить режим (8 только в CI) и разобрать environment 51% времени.

## Файлы среза
файлы: src vitest.config.ts tasks/tests-parallel-vitest.md
