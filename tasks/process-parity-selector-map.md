# Задача: selector-map паритета устарел после k2457

Status: READY
Created: 2026-12-15
Источник: k3458 (coder-1e): гейт full-diff даёт 30 ролей «НЕТ В ПРИЛОЖЕНИИ» на 4 экранах «Разбора».

## Проблема
scripts/parity/selector-map.json не обновлён после переписывания экрана k2457 (новая разметка .res-dish/.res-row, одна главная кнопка + меню). Паритет проверяет старую разметку и потому не видит текущий UI.

## Что сделать
- Обновить selector-map под текущую разметку «Разбора» (web + mobile + link sheet), сверить full-diff по экранам resolution*.
- Убедиться, что appClicks кликает по актуальным селекторам.

## Приёмка
- full-diff --screen resolution: пропусков 0 (или объяснены), расхождения с макетом записаны числами.

## Файлы среза
файлы: scripts/parity tasks/process-parity-selector-map.md
