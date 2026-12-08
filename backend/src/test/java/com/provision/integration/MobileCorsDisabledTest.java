package com.provision.integration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Аудит 2026-12 (security #6): мобильные origin'ы можно отключить флагом для деплоя,
 * который не поставляет APK. По умолчанию они ВКЛЮЧЕНЫ (см. CapacitorCorsTest).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("CORS: мобильные origin'ы отключаются флагом")
class MobileCorsDisabledTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_cors_disabled"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
        registry.add("cors.mobile-origins-enabled", () -> "false");
    }

    @Autowired private MockMvc mockMvc;

    @Test
    @DisplayName("COR-06: при флаге false https://localhost получает 403")
    void mobileOriginRejectedWhenDisabled() throws Exception {
        mockMvc.perform(options("/api/v1/auth/login")
                        .header("Origin", "https://localhost")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isForbidden());
    }
}
