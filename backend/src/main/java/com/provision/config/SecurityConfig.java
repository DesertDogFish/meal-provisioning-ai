package com.provision.config;

import com.provision.security.JwtAuthenticationFilter;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    /** k939: дедупликация mutation по Idempotency-Key — после аутентификации. */
    private final com.provision.security.IdempotencyFilter idempotencyFilter;

    /**
     * Разрешённые origins для прямых запросов с фронтенда (например, vite dev-сервер
     * на http://localhost:5173 ходит напрямую на http://localhost:8080).
     * В docker-сценарии фронт идёт через nginx same-origin и CORS не нужен.
     * Переопределяется через CORS_ALLOWED_ORIGINS (список через запятую).
     */
    @Value("${cors.allowed-origins:http://localhost:5173,http://localhost:3000}")
    private String corsAllowedOrigins;
    /**
     * Мобильные origin'ы Capacitor. По умолчанию ВКЛЮЧЕНЫ: собранный APK
     * (androidScheme=https) живёт на `https://localhost` и без них получает 403
     * на preflight. Флаг — только для деплоев, которые мобильное приложение не
     * поставляют (аудит 2026-12, security #6).
     */
    @Value("${cors.mobile-origins-enabled:true}")
    private boolean mobileOriginsEnabled;

    /**
     * Публичность swagger/openapi (аудит 29.10.2026, подзадача 10).
     * Тот же флаг, что включает/выключает сами эндпоинты springdoc; в prod-деплое
     * задаётся SPRINGDOC_API_DOCS_ENABLED=false — тогда документация уходит за
     * роль ADMIN (и springdoc её больше не отдаёт). Дефолт true — dev-профиль compose.
     */
    @Value("${springdoc.api-docs.enabled:true}")
    private boolean apiDocsEnabled;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                // JWT stateless API: при отсутствии/невалидности токена отдаём 401 Unauthorized,
                // а не дефолтный 403 Forbidden (Spring Security без authenticationEntryPoint
                // трактует анонимный запрос как "аутентифицирован, но не авторизован" -> 403).
                // Это контрактное ожидание всех интеграционных тестов (PRICES-01 и др.).
                // ВАЖНО: различаем anonymous (нет токена -> 401) и authenticated-but-wrong-role
                // (токен есть, прав не хватает -> 403, ср. SEC-01/SEC-05 в SecurityIntegrationTest).
                .exceptionHandling(ex -> ex.authenticationEntryPoint(
                        new org.springframework.security.web.authentication.HttpStatusEntryPoint(
                                org.springframework.http.HttpStatus.UNAUTHORIZED)))
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers("/api/v1/auth/**").permitAll()
                            .requestMatchers("/api/v1/meta").permitAll()
                            // Аудит 29.10.2026, подзадача 18: health публичен (liveness/readiness
                            // для оркестраторов), прочие actuator-эндпоинты — только ADMIN.
                            .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                            .requestMatchers("/actuator/**").hasRole("ADMIN");
                    // Аудит 29.10.2026, подзадача 10: swagger открыт анонимно только когда
                    // springdoc включён (dev); в prod (SPRINGDOC_API_DOCS_ENABLED=false) —
                    // только ADMIN. Заодно добавлен /api-docs/**: springdoc.api-docs.path
                    // в application.yml переносит openapi с /v3/api-docs на /api-docs,
                    // а whitelist этого пути не содержал (swagger-ui падал с 401).
                    if (apiDocsEnabled) {
                        auth.requestMatchers("/v3/api-docs/**", "/api-docs/**",
                                "/swagger-ui/**", "/swagger-ui.html").permitAll();
                    } else {
                        auth.requestMatchers("/v3/api-docs/**", "/api-docs/**",
                                "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN");
                    }
                    auth
                            // ADR 17: байты картинки блюда видны всем (в т.ч. без токена);
                            // запись идёт только через /api/v1/admin/** под ролью ADMIN.
                            .requestMatchers(org.springframework.http.HttpMethod.GET,
                                    "/api/v1/media/**").permitAll()
                            // P0-3: GET /api/v1/prices** — чтение цен для ВСЕХ аутентифицированных
                            // (страницы походов обычного USER). Эндпоинт лежит вне /api/v1/admin/**,
                            // поэтому его открывает любое из правил ниже + anyRequest().authenticated();
                            // явное правило добавлено для читаемости и защиты от будущих правок.
                            .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/v1/prices", "/api/v1/prices/**").authenticated()
                            .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                            .anyRequest().authenticated();
                })
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                // k939: ключ идемпотентности обрабатывается ПОСЛЕ JWT — иначе не знаем user_id.
                .addFilterAfter(idempotencyFilter, JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        // Задача offline-first-mobile: к списку добавляются origins мобильной
        // оболочки Capacitor. Найдено на живом устройстве: APK шлёт запросы с
        // origin `capacitor://localhost` (Android WebView), бэкенд его не знал,
        // preflight отвечал 403 без CORS-заголовков — и приложение показывало
        // «Failed to fetch», хотя сервер жив и логин по curl проходит.
        //
        // `https://localhost` — iOS-вариант того же WebView. `http://localhost`
        // НЕ добавляем: Spring считает origin без порта несовместимым с уже
        // разрешённым `http://localhost:3000` и перестаёт отдавать заголовок
        // вообще (проверено тестом COR-03) — то есть «дополнительная» запись
        // ломает соседнюю. Для livereload хватает localhost:5173/:3000.
        List<String> origins = new java.util.ArrayList<>(Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList());
        // Задача offline-first-mobile (04.12.2026): на живом Android-устройстве оболочка
        // Capacitor шлёт origin `capacitor://localhost`, `http://localhost` (http-схема
        // WebView) или `ionic://localhost` (старый Capacitor). Без них preflight отвечал
        // 403 без CORS-заголовков — модалка показывала «Failed to fetch», хотя сервер жив.
        // `http://localhost` ДОБАВЛЯЕТСЯ явно: он несовместим с `http://localhost:3000`
        // только по мнению Spring при неявном сравнении — как отдельный origin в списке
        // он отдаётся корректно (проверено CORS-пробой).
        if (mobileOriginsEnabled) {
            for (String mobile : List.of("capacitor://localhost", "http://localhost", "https://localhost", "ionic://localhost")) {
                if (!origins.contains(mobile)) origins.add(mobile);
            }
        }
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        // Idempotency-Key (k3156): очередь синка повторяет mutation с этим ключом
        // (src/sync/SyncManager.ts, src/api/checklist.ts), без него браузер режет PUT на preflight.
        // X-Correlation-Id (frontend-logging): клиент передаёт id действия/запроса,
        // TraceIdFilter кладёт его в MDC и возвращает в ответе.
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "X-Correlation-Id"));
        // РЕШЕНИЕ (аудит 29.10.2026, подзадача 9): allowCredentials=false — осознанно.
        // Аутентификация stateless: access/refresh-токены клиент хранит сам и шлёт
        // заголовком Authorization: Bearer; cookie-сессий нет (SessionCreationPolicy.STATELESS),
        // поэтому credentials в CORS-смысле (cookie/HTTP-auth) не передаются.
        // Следствия, которые нельзя нарушать будущими правками:
        //  1) если появится cookie-based auth — здесь потребуется allowCredentials(true)
        //     и ТОЧЕЧНЫЕ origins (никогда "*" вместе с credentials);
        //  2) allowedHeaders намеренно узкий (Authorization, Content-Type, Idempotency-Key) —
        //     кастомные заголовки добавлять явно, а не "*".
        // Фронт читает X-Correlation-Id/X-Request-Id из ответа для отчёта об ошибке;
        // Content-Type и так safelisted.
        config.setExposedHeaders(List.of("X-Correlation-Id", "X-Request-Id"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }
}