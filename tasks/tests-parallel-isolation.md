# Задача: k3293 - изоляция неподходящих

Status: IN_PROGRESS
Created: 2026-12-14
Родитель: tasks/tests-parallel-epic.md

Общее состояние (Locale, System.out, localStorage, БД) - @ResourceLock/@Isolated/SAME_THREAD, test.describe.serial, vitest file-isolate; причина в коде.

## Файлы среза
файлы: src backend/src/test e2e tasks/tests-parallel-isolation.md
