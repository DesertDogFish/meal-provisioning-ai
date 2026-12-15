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
                .exceptionHandling(ex -> ex.authenticationEntryPoint(
                        new org.springframework.security.web.authentication.HttpStatusEntryPoint(
                                org.springframework.http.HttpStatus.UNAUTHORIZED)))
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers("/api/v1/auth/**").permitAll()
                            .requestMatchers("/api/v1/meta").permitAll()
                            .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                            .requestMatchers("/actuator/**").hasRole("ADMIN");
                    if (apiDocsEnabled) {
                        auth.requestMatchers("/v3/api-docs/**", "/api-docs/**",
                                "/swagger-ui/**", "/swagger-ui.html").permitAll();
                    } else {
                        auth.requestMatchers("/v3/api-docs/**", "/api-docs/**",
                                "/swagger-ui/**", "/swagger-ui.html").hasRole("ADMIN");
                    }
                    auth
                            .requestMatchers(org.springframework.http.HttpMethod.GET,
                                    "/api/v1/media/**").permitAll()
                            .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/v1/prices", "/api/v1/prices/**").authenticated()
                            .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                            .anyRequest().authenticated();
                })
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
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
        List<String> origins = new java.util.ArrayList<>(Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList());
        if (mobileOriginsEnabled) {
            for (String mobile : List.of("capacitor://localhost", "http://localhost", "https://localhost", "ionic://localhost")) {
                if (!origins.contains(mobile)) origins.add(mobile);
            }
        }
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Idempotency-Key", "X-Correlation-Id"));
        config.setExposedHeaders(List.of("X-Correlation-Id", "X-Request-Id"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }
}