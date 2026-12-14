# Задача: unhandled rejection в AuthProvider после teardown теста

Status: IN_PROGRESS
Created: 2026-12-15
Источник: красный CI Frontend Tests (Coverage gate) на 10f33a45: Vitest caught 2 unhandled errors.

## Проблема
ReferenceError: window is not defined в resolveUpdatePriority (react-dom) из-за setLoading(false) в finally (AuthProvider.tsx:206): асинхронный load завершается после размонтирования/teardown теста. В CI это нестабильно, локально не воспроизводится (покрытие CI и локальное идентичны 95.54%, значит падение - именно гонка teardown'а).

## Что сделать
- В AuthProvider.tsx в finally проверять mounted.current (ref уже есть, строки 82-83): if (mounted.current) setLoading(false).
- Прогнать npm test и npm run lint.

## Приёмка
- npm test зелёный, unhandled errors нет;
- CI Frontend Tests зелёный.

## Файлы среза
файлы: src/components/AuthProvider.tsx tasks/auth-teardown.md
