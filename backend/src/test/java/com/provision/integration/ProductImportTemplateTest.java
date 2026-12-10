package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k708: скачиваемый шаблон импорта продуктов (CSV, UTF-8 BOM, «;»).
 *
 * <p>Проверяем не только «файл отдался», но и что шаблон — рабочий контракт: скачанный
 * файл без правок проходит через тот же импорт и создаёт строки из примеров.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k708: шаблон импорта продуктов")
class ProductImportTemplateTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_product_template"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k708-template@test.com");
    }

    @Test
    @DisplayName("GET /admin/products/import-template: CSV, BOM, «;», заголовок и примеры")
    void templateHasHeadersBomAndExamples() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/admin/products/import-template")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();

        String contentType = result.getResponse().getContentType();
        assertThat(contentType).contains("text/csv").containsIgnoringCase("utf-8");
        assertThat(result.getResponse().getHeader("Content-Disposition"))
                .contains("attachment").contains("products-import-template.csv");

        String body = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(body).as("UTF-8 BOM для Excel").startsWith("\uFEFF");

        String[] lines = body.substring(1).split("\\r?\\n");
        assertThat(lines[0]).isEqualTo(
                "#template-version:1;name;category;unit;price;pieceWeightG;emis_code");
        int columns = lines[0].split(";", -1).length;
        assertThat(lines.length).as("заголовок + 3 примера").isGreaterThanOrEqualTo(4);
        for (int i = 1; i < lines.length; i++) {
            assertThat(lines[i].split(";", -1)).as("ширина примера %d", i).hasSize(columns);
        }
    }

    @Test
    @DisplayName("версия шаблона — первая ячейка шапки; без неё файл не контракт")
    void templateCarriesVersionMarker() throws Exception {
        String template = mockMvc.perform(get("/api/v1/admin/products/import-template")
                        .header("Authorization", "Bearer " + token))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        String header = template.substring(1).split("\\r?\\n", 2)[0];
        assertThat(header.split(";", -1)[0]).as("версия в шапке").isEqualTo("#template-version:1");
    }

    @Test
    @DisplayName("чужой/старый/неизвестный версии шаблона → 400 с ожидаемой и фактической версией")
    void unknownTemplateVersionRejectedWithReadableError() throws Exception {
        String oldVersion = "#template-version:0;name;category;unit;price;pieceWeightG;emis_code\n"
                + "Крупа гречневая;Крупы;кг;92;;\n";

        MvcResult result = mockMvc.perform(multipart("/api/v1/admin/products/import")
                        .file(new MockMultipartFile("file", "products.csv", "text/csv",
                                oldVersion.getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn();

        String detail = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(detail).containsIgnoringCase("1").contains("0");
        assertThat(detail).contains("верси");
    }

    @Test
    @DisplayName("шапка без маркера версии → 400 (контракт явно объявлен)")
    void missingTemplateVersionRejectedWithReadableError() throws Exception {
        String noVersion = "name;category;unit;price;pieceWeightG;emis_code\n"
                + "Крупа гречневая;Крупы;кг;92;;\n";

        MvcResult result = mockMvc.perform(multipart("/api/v1/admin/products/import")
                        .file(new MockMultipartFile("file", "products.csv", "text/csv",
                                noVersion.getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andReturn();

        String detail = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(detail).contains("верси");
        assertThat(detail).containsIgnoringCase("1");
    }

    @Test
    @DisplayName("скачанный шаблон без правок проходит импорт (это контракт, а не картинка)")
    void downloadedTemplateImportsCleanly() throws Exception {
        String template = mockMvc.perform(get("/api/v1/admin/products/import-template")
                        .header("Authorization", "Bearer " + token))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        MvcResult imported = mockMvc.perform(multipart("/api/v1/admin/products/import")
                        .file(new MockMultipartFile("file", "products.csv", "text/csv",
                                template.getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode report = objectMapper.readTree(
                imported.getResponse().getContentAsString(StandardCharsets.UTF_8));

        assertThat(report.get("created").asInt()).isEqualTo(3);
        assertThat(report.get("updated").asInt()).isZero();
        assertThat(report.get("errors").size()).isZero();
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name IN "
                        + "('Крупа гречневая','Молоко 3,2%','Батон нарезной')", Long.class))
                .isEqualTo(3L);
    }
}
