package com.provision.integration;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;

import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Задача offline-first-mobile: CORS для мобильной оболочки Capacitor.
 *
 * Найдено на живом устройстве: APK показывал «Failed to fetch» на входе,
 * хотя сервер жив и логин по curl проходил за секунду. Причина — Android
 * WebView шлёт запросы с origin `capacitor://localhost`, которого не было в
 * списке разрешённых. Preflight отвечал 403 БЕЗ CORS-заголовков, браузер
 * блокировал запрос, а приложение бесконечно крутило кнопку «Войти».
 *
 * Тест проверяет именно preflight (OPTIONS) — потому что сломано было там,
 * а обычный POST по curl эту поломку не показывает: CORS — правило браузера,
 * а не сервера.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("CORS для Capacitor (offline-first-mobile)")
class CapacitorCorsTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_cors"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;

    private void assertPreflightAllowed(String origin) throws Exception {
        mockMvc.perform(options("/api/v1/auth/login")
                        .header("Origin", origin)
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", origin));
    }

    @Test
    @DisplayName("COR-01: Android WebView (capacitor://localhost) допускается")
    void cor01_androidWebView() throws Exception {
        assertPreflightAllowed("capacitor://localhost");
    }

    @Test
    @DisplayName("COR-02: iOS WebView (https://localhost) допускается")
    void cor02_iosWebView() throws Exception {
        assertPreflightAllowed("https://localhost");
    }

    @Test
    @DisplayName("COR-03: origin без порта не ломает соседние записи")
    void cor03_noPortOriginDoesNotBreakOthers() throws Exception {
        // Проверено прогоном: добавление  в список разрешённых
        // заставляло Spring перестать отдавать заголовок для 
        // (конфликт «с портом / без порта»). Поэтому запись НЕ добавляется, а
        // тест фиксирует, что основной dev-origin при этом работает.
        assertPreflightAllowed("http://localhost:3000");
    }

    @Test
    @DisplayName("COR-04: веб-разработка (localhost:5173) не сломана")
    void cor04_devServer() throws Exception {
        assertPreflightAllowed("http://localhost:5173");
    }

    @Test
    @DisplayName("COR-06: preflight разрешает Idempotency-Key (очередь синка)")
    void cor06_idempotencyKeyAllowed() throws Exception {
        // k3156: реплей очереди синка шлёт Idempotency-Key на PUT/POST/DELETE
        // (src/sync/replayChecklist.ts:224). Браузер отклонял запрос на preflight:
        // HeaderDisallowedByPreflightResponse: idempotency-key.
        mockMvc.perform(options("/api/v1/trips/37/checklist-bought")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "PUT")
                        .header("Access-Control-Request-Headers", "idempotency-key,content-type"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(header().string("Access-Control-Allow-Headers",
                        containsStringIgnoringCase("idempotency-key")));
    }

    @Test
    @DisplayName("COR-05: чужой origin по-прежнему НЕ допускается")
    void cor05_foreignOriginRejected() throws Exception {
        // Добавление мобильных origins не должно открыть API всему интернету.
        mockMvc.perform(options("/api/v1/auth/login")
                        .header("Origin", "https://evil.example.com")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }
}
