# Задача: B2 - GitProvider адаптер и каркас release-сервиса

Status: REVIEW (генерируется, не править руками)
Created: 2026-12-17
Карточка: k4732
Источник: tasks/orchestrator-plugin-epic.md §12.5 (CI-адаптер), §12.6 (пуш/ПР), Приложение O (кодовые контракты). Прочитать эти разделы самому.

## Что сделать
1. `scripts/lib/git-provider/provider.mjs`: интерфейс
   getBranchCi(branch) → {status: green|red|pending|unknown, sha, jobs[], runUrl};
   getPrCi(prUrl) → то же; createPr({from,to,title,body}) → {url}; mergePr(prUrl) → {merged}.
2. `github.mjs`: реализация через GitHub API (fetch), токен из settings secret.* (не из аргументов), обработка 401/403/404/429 с понятными ошибками.
3. `manual.mjs`: статус/URL вводит владелец или оркестратор; плагин только хранит и таймаутит ожидание.
4. `factory.mjs`: выбор по `release.gitProvider: auto|github|manual` (auto = github при наличии токена, иначе manual).
5. Деградация: без токена/сети → status unknown + событие НЕ пишется зелёным (грабля P-3), в панель строка «CI не проверен».
6. Тесты (фейковый fetch): парсинг статусов по jobs (красный = хоть один не success), таймаут, unknown при ошибке, manual-режим, createPr/mergePr.

## Файлы среза
файлы: scripts/lib/git-provider/provider.mjs scripts/lib/git-provider/github.mjs scripts/lib/git-provider/manual.mjs scripts/lib/git-provider/factory.mjs scripts/lib/git-provider/provider.test.mjs tasks/release-ci-adapter.md

## Проверки
- npx vitest run --config vitest.scripts.config.ts scripts/lib/git-provider/provider.test.mjs (Git-bash в PATH)
- node scripts/guard.mjs --strict
