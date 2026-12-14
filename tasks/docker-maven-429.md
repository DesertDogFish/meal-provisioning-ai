# Задача: Docker build падает на Maven Central 429 (parent POM)

Status: IN_PROGRESS
Created: 2026-12-14
Источник: лог владельца 14.12.2026 (docker build, шаг `mvn dependency:go-offline`).

## Проблема
На свежем раннере ~/.m2 пуст, и Maven Central отвечает **HTTP 429 Too Many Requests** даже на parent POM
`spring-boot-starter-parent:4.2.0`. В Dockerfile уже есть 4 попытки с паузами 15/45/90 с и cache mount -
все четыре получили 429 (31 с, 77 с, 154 с, 275 с). То же 429 второй раз за день всплыло в job «Backend Tests».
Это не код: лимит на IP раннера/общий для всех параллельных job'ов.

## Предложение
Скачивать через публичное зеркало Maven Central (Google Cloud Storage):
`https://maven-central.storage-download.googleapis.com/maven2` - те же артефакты, без лимита Central.
Технически: `backend/maven-settings-ci.xml` с `<mirror><mirrorOf>central</mirrorOf>…` и передача
`-s /app/maven-settings-ci.xml` обоим mvn-вызовам в backend/Dockerfile.

Альтернатива без зеркала: больше попыток/дольше пауза (риск: 429 может держаться десятки минут и ронять деплой Render).

## Приёмка
- `docker build -f backend/Dockerfile backend` проходит на пустом кэше ~/.m2.
- В логе видно скачивание с зеркала, без 429.

## Файлы среза
файлы: backend/Dockerfile backend/maven-settings-ci.xml tasks/docker-maven-429.md
