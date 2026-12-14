# Задача: CI - Maven Central 429 в Docker Build и Docker Stack Smoke

Status: IN_PROGRESS
Created: 2026-12-14
Closed:
Источник: CI #419-#421 и Docker Stack Smoke #324-#326 на 9e9d9254/e94928c6/f06e09cd.

## Цель

Сборка бэкенд-образа не падает из-за 429 от Maven Central.

## Подтверждено логами CI

```
#25 [ERROR] Non-resolvable parent POM for com.provision:provision:1.0.1:
  org.springframework.boot:spring-boot-starter-parent:pom:4.2.0 (absent):
  Could not transfer artifact ... from/to central (https://repo.maven.apache.org/maven2):
  status code: 429, reason phrase: Too Many Requests (429)
  and 'parent.relativePath' points at no local POM @ line 7, column 13
```

Шаг `RUN mvn -B dependency:go-offline` в `backend/Dockerfile`. Комментарий в Dockerfile уже описывал
эту же проблему (удалён флаг -U), но 429 остался: в CI нет кэша ~/.m2, каждый прогон тянет всё заново.

## Возможные направления (выбрать и обосновать)

1. BuildKit cache mount для ~/.m2: `RUN --mount=type=cache,target=/root/.m2 mvn -B dependency:go-offline`
   (GitHub Actions buildx поддерживает; локальный docker тоже).
2. Retry с backoff: `-Dmaven.wagon.http.retryHandler.count=3` (и/или RetryHandler для 429).
3. Настройки Maven (`settings.xml`) с несколькими зеркалами/репозиториями.

## Проверки

- `docker build -t provision-backend:ci ./backend` локально.
- Проверить, что слой зависимостей реально кэшируется/повторяется (например, два билда подряд).
- Не ломать слой `COPY pom.xml` и переиспользование кэша.

## Заметки

[BOARD] Заведена оркестратором 14.12.2026: единственная оставшаяся настоящая причина красных джобов CI.
