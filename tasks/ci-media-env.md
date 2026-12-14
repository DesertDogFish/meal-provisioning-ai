# Задача: CI - тесты картинок зависели от локального .env

Status: IN_PROGRESS
Created: 2026-12-14
Источник: красный CI Frontend Tests 14.12.2026 (mediaUrl, RecipeThumbnail, DishCard.image, RecipeEditorModal.image).

## Проблема
В CI нет .env, поэтому VITE_API_URL не задан и apiBaseUrl() возвращает дефолт http://localhost:8080/api/v1; тесты ждали '/api/v1'. Присваивание в import.meta.env не работает: Vite статически заменяет его при трансформации.

## Фикс
src/test/setup.ts фиксирует базу через window.meta.env - штатный канал подмены для тестов (readInjectedEnv читает его первым).

## Приёмка
- 4 файла тестов картинок зелёные;
- npm run test зелёный.

## Файлы среза
файлы: src/test/setup.ts tasks/ci-media-env.md
