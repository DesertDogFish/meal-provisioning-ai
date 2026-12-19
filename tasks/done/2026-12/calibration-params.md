# Задача: калибровка по модели и параметрам (#10)

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4595
C1-путь владельца: без плана; но правило затрагивает прогноз - тесты обязательны.

## Проблема
k считается по C и глобально; в окне смешаны нулевые срезы, docs, эпики, lite, ожидание. Медиана |ошибки| LOO 42.9% - высокая.

## Что сделать
1. Признаки калибровки (scripts/lib/estimate-calibration.mjs): добавить модель, тип задачи (bug/ci/process/feat), роль (coder/reviewer), lite/полный; каждая подгруппа с усадкой к глобальному k (не переусложнять).
2. Отделить работу от ожидания: если в замере есть stage-минуты - калибровать по работе; иначе помечать «включает разгон/blocked» и не смешивать их с чистыми замерами в одной подгруппе.
3. Прогноз: при малом n подгруппы - фолбэк на C, затем глобальный k; печатать, какой уровень доверия (уже есть «глобальный», добавить «C×модель», «C×модель×тип»).
4. guide: в skills/estimation.md - оценка C строго по матрице (узкое горлышко, стыковка +1, C5 не берём), ссылка из skills/orchestrator.md уже есть.
5. Не ломать: metrics-report и agent-timer прогноз остаются, старые k читаются.

## Файлы среза
файлы: scripts/lib/estimate-calibration.mjs scripts/lib/estimate-calibration.test.mjs scripts/metrics-report.mjs skills/estimation.md tasks/calibration-params.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/estimate-calibration.test.mjs
- node scripts/metrics-report.mjs (прогноз по реальному журналу: n, LOO, доверие)
- node scripts/guard.mjs --strict
