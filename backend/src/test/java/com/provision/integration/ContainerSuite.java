package com.provision.integration;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.junit.jupiter.api.parallel.Isolated;

import java.lang.annotation.*;

/**
 * Suite-аннотация для интеграционных тестов, которым нужен PostgreSQL.
 *
 * Поведение как у {@code @Testcontainers}, но: Docker есть -> один общий контейнер
 * на весь JVM ({@link SharedPostgres}), Docker недоступен -> {@link LocalPgFallback}
 * поднимает локальный кластер PostgreSQL (pg_ctl). Тесты никогда не скипаются молча —
 * либо реальный контейнер, либо локальный PG, те же Flyway-миграции V1..Vn.
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Inherited
@ExtendWith(ContainerSuiteExtension.class)
@Tag("integration")
// Сьют на моках идёт параллельно (junit-platform.properties), но общий PostgreSQL/контексты
// и общие файлы интеграционных классов не потокобезопасны: класс — только в одиночку.
@Isolated
@Execution(ExecutionMode.SAME_THREAD)
public @interface ContainerSuite {
}
