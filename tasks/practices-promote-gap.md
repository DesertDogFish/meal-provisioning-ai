# Задача: подъём практик на интеграции не происходит - починить процесс

Status: IN_REVIEW
Created: 2026-12-15
Владелец, 15.12.2026: «ни один кандидат так и не был интегрирован… починить процесс, выяснить почему не происходит подъём, пофиксить, доки обновить, тесты если надо дописать.»

## Факт
В дашборде «Кандидаты (ждут подъёма на интеграции)» висели 4 записи от 14.12 (k2896, k2922, k2894, k3289), при этом активных практик было 12. Подъём делает «один писатель на интеграции» командой `node scripts/practices.mjs promote "<текст>"` (docs/practices.md, жизненный цикл). Никто эту команду не вызывал: в ритуале интеграции её нет, и guard кандидатов не считает.
Сделано оркестратором сейчас: все 4 подняты (активных 16/60, кандидатов 0).

## Корень (проверить и подтвердить)
- `scripts/integrate.mjs` не вызывает `practices.mjs promote` (или аналог) - интеграция проходит мимо практик.
- В брифе/скиллах шаг есть, но он не обязателен и не проверяется гейтом.
- guard не сигналит о кандидатах, висящих N итераций.

## Что сделать
1. Подтвердить корень (интеграция/guard/скиллы) числами и текстом кода.
2. Починить: сделать подъём частью интеграции автоматически (integrate.mjs) ИЛИ обязательным шагом с гейтом; кандидат не должен жить больше N итераций.
3. guard: замечание «кандидатов N старше X итераций - подними или выкинь».
4. Доки: docs/practices.md, skills/orchestrator.md (ритуал интеграции), при необходимости AGENTS.md.
5. Тесты: practices.mjs (promote/вытеснение по бюджету), плюс тест на новый гейт/хук.

## Приёмка
- После интеграции любого среза кандидатов не остаётся (или остаётся только свежий).
- guard красный, если кандидат висит дольше окна.
- Тесты зелёные, числа в карточке.

## Файлы среза
файлы: scripts docs skills tasks/practices-promote-gap.md

## Заметки (coder-3ai, 15.12.2026)

Корень подтверждён: на базе 61b9482a в `docs/practices.md` 5 кандидатов (17 активных),
в `scripts/integrate.mjs` не было ни одного вызова подъёма (после `git merge` только вывод),
guard проверял лишь бюджет (`scripts/guard.mjs:172`, правило «практики»), возраст кандидатов
не считался. `candidateAgeProblems` на текущем файле: 3 из 5 кандидатов старше окна
(возраст 16/10/8 итераций при последней 263).

Сделано:
- `scripts/integrate.mjs`: после merge вызывает `node scripts/practices.mjs promote-all`,
  добавляет `docs/practices.md` (+ архив вытесненных) и коммитит `chore(<card>): promote practices`;
  при отсутствии кандидатов коммита нет.
- `scripts/lib/practices.mjs`: `promoteAllCandidates` (порядок сохраняется, вытеснение снизу
  по бюджету 60), `iterationDatesFromMetrics`, `candidateIteration` (k-id → итерация из
  ретро-журнала, иначе дата → итерация из metrics-log), `candidateAgeProblems`.
- `scripts/practices.mjs`: команда `promote-all`; архив создаёт каталог при отсутствии.
- `scripts/guard.mjs`: правило «практики-кандидаты» — `кандидатов N старше X итераций — подними
  или выкинь` при `age > window`.
- Настройка `practicesCandidateWindow: 1` в `scripts/process-budget.json`,
  `process-budget.mjs` и реестре `process-settings.mjs`.
- Доки: `docs/practices.md` (жизненный цикл, бюджет 18 КБ), `skills/orchestrator.md` (ритуал
  интеграции и влития).
- Тесты: `scripts/practices-promote.test.mjs` (5: promote-all, вытеснение, CLI, возраст, интеграция
  end-to-end), `scripts/guard.test.mjs` (1 новый на старое/свежее окно).

Проверки: `npx vitest ... scripts/practices-promote.test.mjs scripts/process-guard-p1.test.mjs` —
43 passed / 0 failed; `dashboard-sections.test.mjs` + `feedback.test.mjs` — 89 passed / 0 failed;
`guard.test.mjs` — 71 passed / 1 failed (легаси-ожидание «несуществующие метки», не связано с
срезом); `npm run typecheck:all` — exit 0; `npx eslint` по изменённым файлам — exit 0;
`node scripts/typecheck-scope.mjs` — свой срез пуст. Полный `npm run test:scripts` на Windows
красный легаси: `bash`-зависимые тесты (worktree/typecheck-scope) и таймауты guard-git.

