# Задача: M-12 - проверить фикс гонки «куплено» и снять с карантина

Status: DONE
Created: 2026-12-14
Closed: 2026-12-14
Источник: k2851 оставила mobile M-12 в e2e/flakes.json: гонка отметок «куплено» при вводе чека. Фикс refreshBoughtFromServer уже в main (84f658d0, tripStaging), но карантинная запись не снята.

## Что сделать
- [x] 1. Файл задачи обновить до первой правки.
- [x] 2. Воспроизведение: npx playwright test <M-12 spec> --repeat-each=10 на своём dev-сервере (:5174, не чужой :5173).
- [x] 3. Если 0 падений - убрать mobile M-12 из e2e/flakes.json.
- [x] 4. Если падает - разобрать остаток гонки (persistBought/refresh) и починить, потом снять. (не понадобилось: 0 падений)
- [x] 5. Числа до/после в файл.

## Приёмка
- M-12 не в карантине, --repeat-each=10 без падений (или остаток доказан и заведён отдельной карточкой).

## Заметки
- Карточка: k2872
- Связано: k2851, k1645.
- [BOARD] coder-53, worktree D:/Study/Code/wt-coder-53, 2026-12-14.
- Свой dev-сервер: :5174 (vite --port 5174, hmr 5174), чужой :5173 не трогаю.
- Фикс 84f658d0 есть в ветке coder-53 (git branch --contains 84f658d0 → coder-53).
- Прогон: e2e/mobile.spec.ts, M-12, --repeat-each=10, проекты mobile-390/mobile-360, без retries.

## Результаты

2026-12-14, coder-53, worktree wt-coder-53, dev-сервер :5174 (hmr 5174), VITE_OFFLINE_ENABLED=true, retries=0.

- До: mobile M-12 в e2e/flakes.json (retries 3, причина — гонка отметок «куплено»).
- Прогон 1 (обязательный, e2e/mobile.spec.ts -g "M-12", --project=mobile-390 --project=mobile-360, --repeat-each=10): **20 passed (1.3m), 0 падений**.
- Прогон 2 (стресс, --repeat-each=50 на проект = 100 тестов): **100 passed, exit 0** (~6.2 мин); test-results/.last-run.json: status=passed, failedTests=[].
- После: mobile M-12 из e2e/flakes.json убран; в карантине остались mobile M-05, mobile M-13, reload-persist.
- Не проверено: веб-проект chromium (M-12 живёт только в mobile.spec.ts), CI-окружение и реальный бэкенд (режим mock), другие спеки mobile не гонял.
