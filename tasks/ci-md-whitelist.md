# Задача: MD вне белого списка в CI

Status: IN_REVIEW
Created: 2026-12-14
Источник: красный CI, шаг «Check MD files»: scripts/inject-template.md, scripts/review/README.md.

## Проблема
Шаг CI сверяет MD-файлы с белым списком skills/docs-sync.md. Два процессных MD (шаблон инжекта брифа и README ревьюера) в списке отсутствуют.

## Решение
Добавить их в белый список явными строками (не расширять до scripts/**): это процессные доки, которые правит оркестратор.

## Приёмка
- шаг «Check MD files» зелёный.
