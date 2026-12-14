# Build stage
FROM maven:3.9-eclipse-temurin-21@sha256:99e61abcff91a9b1333463bd8451fb18495d6eba9250ac66a338b518f8278320 AS build
WORKDIR /app

# Зависимости отдельным слоем: пока pom.xml не менялся, Docker переиспользует
# скачанный ~/.m2 и в сеть за ними не ходит вовсе.
COPY pom.xml .
COPY maven-settings-ci.xml .
# k3003: на свежем раннере кэша ~/.m2 нет, и Maven Central отвечает 429 Too Many
# Requests. Cache mount переживает неудачную попытку: уже скачанное остаётся в
# кэше, и повтор продолжает с места обрыва, а не начинает всё сначала.
# Retry нужен потому, что 429 Maven сам не повторяет; паузы растут (15/45/90 с):
# лимит отпускает не мгновенно, а 4-я попытка - последняя, без паузы после неё.
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -s /app/maven-settings-ci.xml dependency:go-offline \
 || (sleep 15 && mvn -B -s /app/maven-settings-ci.xml dependency:go-offline) \
 || (sleep 45 && mvn -B -s /app/maven-settings-ci.xml dependency:go-offline) \
 || (sleep 90 && mvn -B -s /app/maven-settings-ci.xml dependency:go-offline)

COPY src ./src

# Флаг -U (принудительное обновление артефактов) УБРАН.
#
# Он стоял как защита «от залипших 502, которые кэшируются в ~/.m2 как absent».
# Но на практике -U заставляет Maven перекачивать всё на КАЖДОЙ сборке, а Maven
# Central отвечает 429 Too Many Requests — сборка образа падает, и деплой
# Render не проходит. Проверено: CI-джоб «Compose up + smoke» красный в 4 из 5
# последних прогонов именно на шаге Build images с этой ошибкой, включая
# dependabot-коммиты без единой строки кода. Проблема была не в коде.
#
# Отсутствие артефактов теперь лечится слоем выше: если скачивание когда-то
# «залипло» как absent, слой с ~/.m2 пересобирается при изменении pom.xml.
# Тот же cache mount и retry: ~/.m2 живёт в кэше, а не в слое образа, поэтому
# без mount этот шаг заново качал бы все зависимости (и снова ловил 429).
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -s /app/maven-settings-ci.xml clean package -DskipTests \
 || (sleep 15 && mvn -B -s /app/maven-settings-ci.xml clean package -DskipTests) \
 || (sleep 45 && mvn -B -s /app/maven-settings-ci.xml clean package -DskipTests) \
 || (sleep 90 && mvn -B -s /app/maven-settings-ci.xml clean package -DskipTests)

# Runtime stage
FROM eclipse-temurin:21-jre-alpine@sha256:82cf3d9ccbe1ed46252008d51b2f2329e6b9e8a2f4394c4bebefc3ea7f4b1372
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
USER 1000
# Память JVM задаём явно (BL-18): без настроек JVM берёт 25 % лимита контейнера, и при
# mem_limit: 1g синхронизация выгрузки ЕМИСС жила бы в ~256 МБ heap. MaxRAMPercentage
# считается от лимита cgroup, JAVA_OPTS переопределяет всё без пересборки образа.
# Потоковый разбор SDMX (KB-1) укладывается в 128 МБ даже на ответе 66 МБ, поэтому 1 ГБ
# контейнеру хватает с запасом; HeapDump оставляем — OOM должен быть расследуем.
# BL-50: HeapDumpPath на writable-том (/tmp, tmpfs при read_only).
ENV JAVA_OPTS="-XX:MaxRAMPercentage=70.0 -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/tmp"
# BL-50: healthcheck
HEALTHCHECK --interval=30s --timeout=10s --retries=3 CMD wget --no-verbose --tries=1 --spider http://localhost:8080/api/v1/meta || exit 1
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
