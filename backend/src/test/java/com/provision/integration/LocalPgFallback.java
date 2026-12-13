package com.provision.integration;

import org.testcontainers.DockerClientFactory;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

/**
 * Fallback для окружений без Docker-демона (CI-сэндбоксы, sandboxed runners).
 *
 * Если Testcontainers не может достучаться до Docker, поднимаем локальный кластер
 * PostgreSQL (pg_ctl из /usr/lib/postgresql/&lt;ver&gt;/bin) и возвращаем JDBC-URL на отдельную
 * БД со своим схемой-пространством. Flyway в тестах (application-test.yml) накатывает
 * миграции V1..Vn поверх пустой БД — как и в настоящем контейнере.
 *
 * Использование в тестах:
 *   static PostgreSQLContainer<?> postgres = ...;
 *   registry.add("spring.datasource.url", () -> LocalPgFallback.jdbcUrlOr(postgres::getJdbcUrl));
 * но чтобы не менять сигнатуры @DynamicPropertySource во всех классах, применяем
 * helper {@link #url(PostgreSQLContainer)} c try/catch внутри.
 */
public final class LocalPgFallback {

    private static final String PG_BIN = detectPgBin();
    private static final String DATA_DIR = System.getProperty("java.io.tmpdir") + "/ltc-pgdata";
    private static final int PORT = Integer.getInteger("ltc.pg.port", 5433);
    private static final String SUPERUSER = "test";
    private static final String INITDB_LOG = System.getProperty("java.io.tmpdir") + "/ltc-initdb.log";
    private static final String PG_LOG = System.getProperty("java.io.tmpdir") + "/ltc-pg.log";

    private static Boolean dockerAvailable;

    private LocalPgFallback() {}

    /** Есть ли рабочий Docker-демон (кэшируется). */
    public static synchronized boolean dockerAvailable() {
        if (dockerAvailable == null) {
            try {
                dockerAvailable = DockerClientFactory.instance().isDockerAvailable();
            } catch (Throwable t) {
                dockerAvailable = false;
            }
        }
        return dockerAvailable;
    }

    /**
     * JDBC-URL: реальный контейнер если Docker доступен, иначе локальный кластер
     * с выделенной БД {@code dbname}. Пустые строки Flyway-локов не трогаем —
     * схема поднимается миграциями.
     */
    public static String jdbcUrl(String dbname) {
        try {
            ensureClusterUp();
            ensureDatabaseUtf8(dbname);
            return "jdbc:postgresql://localhost:" + PORT + "/" + dbname + "?characterEncoding=UTF-8";
        } catch (Exception e) {
            throw new RuntimeException("Local PostgreSQL fallback failed for db '" + dbname + "'", e);
        }
    }

    /**
     * FIX (кодировка): initdb в минимальных контейнерах без LANG поднимает кластер SQL_ASCII.
     * Тогда JDBC-драйвер при round-trip кириллицы отдаёт строки как bytea, lower(r.name)
     * падает с 500, а CAT-тесты видят "ÐÐ¨Ð" вместо "КАШИ". Реально повреждённые байты
     * могли остаться и в существующей БД после ALTER-патча поверх SQL_ASCII.
     * Поэтому: если encoding != UTF8 — пересоздаём тестовую БД заново с UTF8/C.UTF-8
     * (данные тестов не нужны — Flyway накатит миграции поверх пустой схемы).
     */
    private static void ensureDatabaseUtf8(String dbname) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:postgresql://localhost:" + PORT + "/postgres", SUPERUSER, "");
             Statement st = c.createStatement()) {
            // nosemgrep: java.lang.security.audit.formatted-sql-string.formatted-sql-string -- имя тестовой БД из конфигурации теста, не пользовательский ввод; CREATE/DROP DATABASE не принимает параметры
            var rs = st.executeQuery("SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname='" + dbname + "'");
            boolean exists = rs.next();
            boolean utf8 = exists && "UTF8".equals(rs.getString(1));
            if (exists && !utf8) {
                // nosemgrep: java.lang.security.audit.formatted-sql-string.formatted-sql-string -- имя тестовой БД из конфигурации теста, не пользовательский ввод; CREATE/DROP DATABASE не принимает параметры
                st.execute("DROP DATABASE \"" + dbname + "\" WITH (FORCE)");
                exists = false;
            }
            if (!exists) {
                // nosemgrep: java.lang.security.audit.formatted-sql-string.formatted-sql-string -- имя тестовой БД из конфигурации теста, не пользовательский ввод; CREATE/DROP DATABASE не принимает параметры
                st.execute("CREATE DATABASE \"" + dbname + "\" WITH encoding='UTF8' lc_collate='C.UTF-8' lc_ctype='C.UTF-8' template=template0");
            }
        }
    }

    private static synchronized void ensureClusterUp() throws Exception {
        java.nio.file.Files.createDirectories(java.nio.file.Path.of(DATA_DIR));
        if (isServerReachable()) return; // кластер уже поднят (возможно, другим проготом/сессией) — переиспользуем
        boolean fresh = !java.nio.file.Files.exists(java.nio.file.Path.of(DATA_DIR, "PG_VERSION"));
        if (fresh) {
            chownDir();
            freshLogFile(INITDB_LOG);
            asPgPostgres(PG_BIN + "/initdb -D " + DATA_DIR + " -U " + SUPERUSER + " --auth=trust > " + INITDB_LOG + " 2>&1");
        }
        freshLogFile(PG_LOG);
        asPgPostgres(PG_BIN + "/pg_ctl -D " + DATA_DIR + " -w -o \"-p " + PORT + " -k " + System.getProperty("java.io.tmpdir")
                // один сервер обслуживает все базы классов, контексты Spring не выгружаются:
                // 21 пул Hikari × 10 соединений не влезает в дефолтные max_connections=100
                + " -c max_connections=400\" -l " + PG_LOG + " start");
        Thread.sleep(1000);
    }

    /** TCP-проверка: сервер на нашем порту уже слушает? */
    private static boolean isServerReachable() {
        try (java.net.Socket s = new java.net.Socket()) {
            s.connect(new java.net.InetSocketAddress("localhost", PORT), 300);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Пересоздаём лог-файл с правами на запись (старый мог принадлежать другому пользователю). */
    private static void freshLogFile(String path) {
        try {
            java.nio.file.Files.deleteIfExists(java.nio.file.Path.of(path));
            shell("touch " + path + " && chmod 666 " + path);
        } catch (Exception ignored) {}
    }

    private static void ensureDatabase(String dbname) throws Exception {
        try (Connection c = DriverManager.getConnection(
                "jdbc:postgresql://localhost:" + PORT + "/postgres", SUPERUSER, "");
             Statement st = c.createStatement()) {
            // nosemgrep: java.lang.security.audit.formatted-sql-string.formatted-sql-string -- имя тестовой БД из конфигурации теста, не пользовательский ввод; CREATE/DROP DATABASE не принимает параметры
            var rs = st.executeQuery("SELECT 1 FROM pg_database WHERE datname='" + dbname + "'");
            if (!rs.next()) {
                // nosemgrep: java.lang.security.audit.formatted-sql-string.formatted-sql-string -- имя тестовой БД из конфигурации теста, не пользовательский ввод; CREATE/DROP DATABASE не принимает параметры
                st.execute("CREATE DATABASE \"" + dbname + "\"");
            }
        }
    }

    private static String detectPgBin() {
        String env = System.getenv("PG_BIN");
        if (env != null && !env.isBlank()) return env;
        // pick highest installed major
        try {
            var dirs = java.nio.file.Files.list(java.nio.file.Path.of("/usr/lib/postgresql"))
                    .filter(java.nio.file.Files::isDirectory)
                    .sorted((a, b) -> b.getFileName().toString().compareTo(a.getFileName().toString()))
                    .map(p -> p.resolve("bin").toString())
                    .filter(p -> java.nio.file.Files.exists(java.nio.file.Path.of(p, "pg_ctl")))
                    .findFirst();
            if (dirs.isPresent()) return dirs.get();
        } catch (Exception ignored) {}
        return "/usr/lib/postgresql/15/bin";
    }

    private static void chownDir() {
        try {
            shell("chown -R postgres:postgres " + DATA_DIR + " 2>/dev/null || true");
        } catch (Exception ignored) {}
    }

    private static void asPgPostgres(String cmd) throws Exception {
        // run as 'postgres' OS user when we're root (initdb refuses to run as root)
        boolean isRoot = "root".equals(System.getProperty("user.name"));
        String full = isRoot ? "su postgres -c '" + cmd.replace("'", "'\\''") + "'" : cmd;
        shell(full);
    }

    private static String shell(String cmd) throws Exception {
        // nosemgrep: java.lang.security.audit.command-injection-process-builder.command-injection-process-builder -- bash -c нужен для su/redirect; команда из PG_BIN/DATA_DIR конфигурации теста
        Process p = new ProcessBuilder("bash", "-c", cmd).redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes());
        int rc = p.waitFor();
        if (rc != 0 && !cmd.contains("|| true") && !cmd.contains("status")) {
            throw new RuntimeException("shell failed (" + rc + "): " + cmd + "\n" + out);
        }
        return out;
    }
}
