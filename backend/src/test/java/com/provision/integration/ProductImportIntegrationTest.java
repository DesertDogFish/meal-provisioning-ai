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
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * k708: POST /admin/products/import — идемпотентный импорт файлом.
 *
 * <p>Проверяем: happy path (создание + цена), повторный импорт без дублей (updated вместо
 * created), обновление существующего продукта по паре (имя, единица), построчные ошибки
 * (битые строки не валят файл), пустой файл/только заголовок, лимит размера, неизвестная
 * категория и код ЕМИСС — предупреждения, а не падение.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("k708: импорт продуктов файлом")
class ProductImportIntegrationTest {

    private static final String HEADER =
            "#template-version:1;name;category;unit;price;pieceWeightG;emis_code\n";

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_product_import"));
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
        token = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "k708-import@test.com");
    }

    private MvcResult importFile(String csv, String filename) throws Exception {
        return mockMvc.perform(multipart("/api/v1/admin/products/import")
                        .file(new MockMultipartFile("file", filename, "text/csv",
                                csv.getBytes(StandardCharsets.UTF_8)))
                        .header("Authorization", "Bearer " + token))
                .andReturn();
    }

    private JsonNode importJson(String csv) throws Exception {
        MvcResult result = importFile(csv, "products.csv");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private long productCount() {
        return jdbc.queryForObject("SELECT count(*) FROM ingredients", Long.class);
    }

    @Test
    @DisplayName("happy path: две новые строки, цена с запятой создаёт срез на сегодня")
    void createsProductsAndPrice() throws Exception {
        long before = productCount();
        JsonNode report = importJson(HEADER
                + "Крупа гречневая;Крупы;кг;92;;\n"
                + "Молоко 3,2%;Молочное;л;89,90;;\n");

        assertThat(report.get("created").asInt()).isEqualTo(2);
        assertThat(report.get("updated").asInt()).isZero();
        assertThat(report.get("errors").size()).isZero();
        assertThat(productCount()).isEqualTo(before + 2);

        Long id = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE name = 'Крупа гречневая'", Long.class);
        assertThat(jdbc.queryForObject(
                "SELECT unit FROM ingredients WHERE id = ?", String.class, id)).isEqualTo("KG");
        assertThat(jdbc.queryForObject(
                "SELECT price_per_unit FROM ingredient_prices WHERE ingredient_id = ? "
                        + "AND effective_from = ?", java.math.BigDecimal.class, id, LocalDate.now()))
                .isEqualByComparingTo("92.00");
        assertThat(jdbc.queryForObject(
                "SELECT c.name FROM ingredients i JOIN product_categories c ON c.id = i.category_id "
                        + "WHERE i.id = ?", String.class, id)).isEqualTo("Крупы");
    }

    @Test
    @DisplayName("идемпотентность: повторный импорт — updated, дублей нет")
    void reimportUpdatesWithoutDuplicates() throws Exception {
        String csv = HEADER + "Крупа гречневая;Крупы;кг;92;;\n";
        assertThat(importJson(csv).get("created").asInt()).isEqualTo(1);
        long afterFirst = productCount();

        JsonNode second = importJson(csv);
        assertThat(second.get("created").asInt()).isZero();
        assertThat(second.get("updated").asInt()).isEqualTo(1);
        assertThat(productCount()).isEqualTo(afterFirst);
    }

    @Test
    @DisplayName("существующий продукт из сида обновляется по паре (имя, единица)")
    void updatesSeededProduct() throws Exception {
        // Берём реальный сидовый продукт, а не конкретное имя: состав сида зависит от миграций
        // и должен оставаться делом миграций, а не этого теста.
        java.util.Map<String, Object> seed = jdbc.queryForMap(
                "SELECT id, name FROM ingredients WHERE trip_id IS NULL AND unit = 'KG' "
                        + "ORDER BY id LIMIT 1");
        long before = ((Number) seed.get("id")).longValue();
        String name = (String) seed.get("name");

        JsonNode report = importJson(HEADER + name + ";;кг;150;;\n");

        assertThat(report.get("created").asInt()).isZero();
        assertThat(report.get("updated").asInt()).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE name = ? AND unit = 'KG'", Long.class, name))
                .isEqualTo(before);
        assertThat(jdbc.queryForObject(
                "SELECT price_per_unit FROM ingredient_prices WHERE ingredient_id = ? "
                        + "AND effective_from = ?", java.math.BigDecimal.class, before, LocalDate.now()))
                .isEqualByComparingTo("150");
    }

    @Test
    @DisplayName("битые строки не валят файл: 3 ошибки с row/field, валидная строка создана")
    void badRowsDoNotAbortFile() throws Exception {
        JsonNode report = importJson(HEADER
                + ";Крупы;кг;10;;\n"                    // нет названия
                + "Творог;Молочное;фунты;100;;\n"       // плохая единица
                + "Сметана;Молочное;кг;abc;;\n"         // цена не число
                + "Йогурт;Молочное;кг;80;;\n");         // валидная

        assertThat(report.get("created").asInt()).isEqualTo(1);
        assertThat(report.get("errors").size()).isEqualTo(3);
        for (JsonNode error : report.get("errors")) {
            assertThat(error.get("row").asInt()).isBetween(2, 4);
            assertThat(error.get("field").asText()).isNotBlank();
            assertThat(error.get("message").asText()).isNotBlank();
        }
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Йогурт'", Long.class)).isEqualTo(1L);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ingredients WHERE name = 'Творог'", Long.class)).isZero();
    }

    @Test
    @DisplayName("файл с одними заголовками — пустой отчёт; пустой файл — 400")
    void emptyFiles() throws Exception {
        JsonNode headerOnly = importJson(HEADER);
        assertThat(headerOnly.get("totalRows").asInt()).isZero();
        assertThat(headerOnly.get("created").asInt()).isZero();
        assertThat(headerOnly.get("errors").size()).isZero();

        MvcResult empty = importFile("", "empty.csv");
        assertThat(empty.getResponse().getStatus()).isEqualTo(400);
    }

    @Test
    @DisplayName("файл больше 5 МБ → 413, ничего не импортировано")
    void fileTooLarge() throws Exception {
        long before = productCount();
        byte[] huge = new byte[(int) (5L * 1024 * 1024 + 1)];
        java.util.Arrays.fill(huge, (byte) 'x');
        MvcResult result = mockMvc.perform(multipart("/api/v1/admin/products/import")
                        .file(new MockMultipartFile("file", "huge.csv", "text/csv", huge))
                        .header("Authorization", "Bearer " + token))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(413);
        assertThat(productCount()).isEqualTo(before);
    }

    @Test
    @DisplayName("неизвестная категория → «Прочее» + warning; неизвестный ЕМИСС-код → warning")
    void unknownCategoryAndEmisBecomeWarnings() throws Exception {
        JsonNode report = importJson(HEADER + "Печенье;Сладости-которых-нет;кг;120;;nope-999\n");

        assertThat(report.get("created").asInt()).isEqualTo(1);
        assertThat(report.get("errors").size()).isZero();
        assertThat(report.get("warnings").size()).isGreaterThanOrEqualTo(2);

        Long id = jdbc.queryForObject(
                "SELECT id FROM ingredients WHERE name = 'Печенье'", Long.class);
        assertThat(jdbc.queryForObject(
                "SELECT c.name FROM ingredients i JOIN product_categories c ON c.id = i.category_id "
                        + "WHERE i.id = ?", String.class, id)).isEqualTo("Прочее");
        assertThat(jdbc.queryForObject(
                "SELECT emis_code FROM ingredients WHERE id = ?", String.class, id)).isNull();
    }

    @Test
    @DisplayName("«шт» без веса штуки — ошибка строки (калорийность иначе врёт)")
    void piecesRequireWeight() throws Exception {
        JsonNode report = importJson(HEADER + "Батон;Хлеб;шт;35;;\n");

        assertThat(report.get("created").asInt()).isZero();
        assertThat(report.get("errors").size()).isEqualTo(1);
        assertThat(report.get("errors").get(0).get("field").asText()).isEqualTo("pieceWeightG");
    }
}
