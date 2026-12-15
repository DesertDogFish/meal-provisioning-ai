# Задача: Security Scans красный - 22 blocking semgrep findings

Status: DONE
Closed: 2026-12-16
Created: 2026-12-15
Карточка: k4000

## Проблема
CI job «Security Scans» на 95f5b89d: semgrep 638 правил по 2295 файлам -> 22 findings, все blocking, exit 1.
Примеры из лога: generic.secrets.security.detected-jwt-token в тестовом файле (79┆ const jwt = '***');
ProcessBuilder("bash", "-c", cmd) в тестовом коде помечен как potential command injection.
Часть находок - тестовые данные/ложные срабатывания, часть может быть настоящей. Нужен разбор каждой.

## Что сделать
1. Получить полный список: прогнать semgrep тем же конфигом локально (или взять лог CI job 152874517904) и выписать 22 находки: правило, файл:строка.
2. Классифицировать: настоящая проблема / ложное срабатывание в тесте / нужен точный nosemgrep с причиной.
3. Починить настоящие; для ложных - минимальные nosemgrep с пояснением или правка тестовых данных (не секреты в коде).
4. Security Scans job зелёный после пуша.

## Находки из лога CI (15.12.2026, job 152874517904)

| файл | правило |
|---|---|
| backend/src/test/java/com/provision/integration/LocalPgFallback.java | formatted-sql-string · command-injection-process-builder |
| backend/src/test/java/com/provision/integration/SecurityIntegrationTest.java | detected-jwt-token |
| backend/src/test/java/com/provision/integration/SharedPostgres.java | formatted-sql-string |
| backend/src/test/java/com/provision/integration/TestDataIsolation.java | formatted-sql-string |
| backend/src/test/java/com/provision/security/JwtServiceTest.java | jjwt-none-alg |
| scripts/ci-local.mjs | spawn-shell-true |
| src/pwa/swStrategies.test.ts, src/styles/brand-mark.contrast.test.ts, src/styles/contrast.test.ts, src/utils/logger.test.ts | detected-jwt-token |

Всего semgrep: 22 blocking findings. Вывод: почти всё - тестовый код и скрипты (SQL-строки в тестовых фикстурах, тестовые JWT, shell в ci-local). Разбор: настоящая проблема / ложное срабатывание с точным nosemgrep и причиной; править точечно, не отключать правило целиком.

## Файлы среза
файлы: backend/src/test/java/com/provision/integration/LocalPgFallback.java backend/src/test/java/com/provision/integration/SharedPostgres.java backend/src/test/java/com/provision/integration/TestDataIsolation.java backend/src/test/java/com/provision/integration/SecurityIntegrationTest.java backend/src/test/java/com/provision/security/JwtServiceTest.java scripts/ci-local.mjs scripts/tick-report.mjs src/pwa/swStrategies.test.ts src/styles/brand-mark.contrast.test.ts src/styles/contrast.test.ts src/utils/logger.test.ts tasks/ci-semgrep-findings.md

## Проверки
- Локальный semgrep-прогон: 0 blocking.
- CI job «Security Scans» success.

## Файлы среза
Файлы: backend/src/test/java/com/provision/integration/LocalPgFallback.java backend/src/test/java/com/provision/integration/SecurityIntegrationTest.java backend/src/test/java/com/provision/integration/SharedPostgres.java backend/src/test/java/com/provision/integration/TestDataIsolation.java backend/src/test/java/com/provision/security/JwtServiceTest.java scripts/ci-local.mjs scripts/tick-report.mjs src/pwa/swStrategies.test.ts src/styles/brand-mark.contrast.test.ts src/styles/contrast.test.ts src/utils/logger.test.ts tasks/ci-semgrep-findings.md

