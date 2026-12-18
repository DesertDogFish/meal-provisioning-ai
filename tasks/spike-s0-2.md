# Задача: S0-2 - довесок спайка

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4771
Повод: аудит владельца 17.12 - в L.9 теперь 9 пунктов, k4719 закрыла 8; живой session/event остался TBD.

## Что проверить (по Приложению L спеки v4.1)
1. **Каталог моделей профиля** (9-й пункт L.9): где хранится список моделей провайдеров профиля, как его читать плагину, как он влияет на pool.models и мастер добавления модели в UI (§13.7). Вердикт ДА/НЕТ/TBD с доказательством (файл/строка/имя API).
2. **Живой session/event дочерней сессии**: виден ли поток событий сабагента из сервиса плагина в реальном времени (или только через sessionQuery/subagentTiming как проекцию). Вердикт + фолбэк.
3. Дописать результат в docs/spike-s0.md разделом «S0-2» и обновить таблицу вердиктов.

## Файлы среза
файлы: docs/spike-s0.md tasks/spike-s0-2.md

## Проверки
- node scripts/guard.mjs --strict
- каждый пункт с вердиктом и доказательством

## Заметки
- 17.12.2026, coder-1u: п.9 L.9 (каталог моделей) — ДА: `ctx.llm.listProviders()/listModels()/listConfigurableProviders()/resolveModelInfo()`, `supportsImages` из `inputModalities` (оговорка: default `['text']`); `allowedModels` — `ctx.settings.describe()` или событие `subagent/model-selection-policy`.
- Живой `session/event` дочерней сессии — ДА из scope поколения пресета/корня профиля (синхронный emit), из scope самого агента — нет; фолбэк `sessionQuery` + `subagentTiming`.
- Подробно: docs/spike-s0.md раздел S0-2; отчёт tmp/report-k4771.md. Профиль не мутировался.
