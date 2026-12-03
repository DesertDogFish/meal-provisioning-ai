package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.provision.entity.IngredientMapping;
import com.provision.repository.IngredientMappingRepository;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Задача recipe-ingredient-resolution, подзадачи 3–5, 9.
 *
 * RES-01: прогон возвращает отчёт со сводкой и карточками.
 * RES-02: точное совпадение попадает в кэш ingredient_mapping (V42).
 * RES-03: повторный прогон идемпотентен — записей в кэше не прибавилось.
 * RES-04: «применить» руками связывает внешнее имя с продуктом как MANUAL.
 * RES-05: метрика «решено N из M» совпадает с содержимым отчёта.
 * RES-06: эндпоинты закрыты для не-ADMIN.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Разбор рецептов на продукты (recipe-ingredient-resolution)")
class RecipeResolutionIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_resolution"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private IngredientMappingRepository mappingRepository;

    private static String adminToken;
    private static String userToken;
    private static Long ingredientId;

    private String auth(String t) { return "Bearer " + t; }

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "res-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "res-user@test.com");

        // продукт с «атомным» именем — как в справочнике
        MvcResult ing = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-grechka\",\"name\":\"Гречка\",\"unit\":\"KG\","
                                + "\"category\":\"Зерновые\",\"kcalPer100g\":343,\"packSize\":0.9,"
                                + "\"roundToPacks\":true}"))
                .andExpect(status().isCreated())
                .andReturn();
        ingredientId = objectMapper.readTree(ing.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        // рецепт, в котором имя ингредиента совпадает с продуктом точно
        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Каша\",\"mealType\":\"BREAKFAST\",\"baseServings\":2,"
                                + "\"ingredients\":[{\"ingredientId\":" + ingredientId + ",\"amount\":0.2}]}"))
                .andExpect(status().isCreated());
    }

    @Test
    @Order(1)
    @DisplayName("RES-01: прогон отдаёт сводку и карточки разбора")
    void res01_reportShape() throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "false"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));

        assertThat(body.has("summary")).isTrue();
        assertThat(body.has("items")).isTrue();
        JsonNode s = body.get("summary");
        assertThat(s.get("total").asInt()).isGreaterThan(0);
        // суммы категорий сходятся с total
        assertThat(s.get("resolved").asInt() + s.get("suggested").asInt() + s.get("unresolved").asInt())
                .isEqualTo(s.get("total").asInt());
    }

    @Test
    @Order(2)
    @DisplayName("RES-02: точное совпадение пишется в кэш ingredient_mapping")
    void res02_writesCache() throws Exception {
        long before = mappingRepository.count();
        mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "true"))
                .andExpect(status().isOk());

        assertThat(mappingRepository.count()).isGreaterThan(before);
        // «гречка» (нормализованное имя продукта) появилось в кэше
        var cached = mappingRepository.findBySourceAndNameNorm(
                IngredientMapping.Source.RECIPE_TEXT, "гречка");
        assertThat(cached).isPresent();
        assertThat(cached.get().getIngredient().getId()).isEqualTo(ingredientId);
    }

    @Test
    @Order(3)
    @DisplayName("RES-03: повторный прогон идемпотентен (кэш не растёт)")
    void res03_idempotent() throws Exception {
        mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "true"))
                .andExpect(status().isOk());
        long afterFirst = mappingRepository.count();

        mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "true"))
                .andExpect(status().isOk());

        assertThat(mappingRepository.count())
                .as("уникальный индекс source+name_norm не даёт плодить записи")
                .isEqualTo(afterFirst);
    }

    @Test
    @Order(4)
    @DisplayName("RES-04: «применить» связывает имя с продуктом как MANUAL")
    void res04_applyManual() throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/resolution/apply")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"externalName\":\"крупа гречневая\",\"nameNorm\":\"крупа гречневая\","
                                + "\"ingredientId\":" + ingredientId + "}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.get("ingredientId").asLong()).isEqualTo(ingredientId);

        var m = mappingRepository.findBySourceAndNameNorm(
                IngredientMapping.Source.MANUAL, "крупа гречневая");
        assertThat(m).as("ручное решение хранится отдельно и не перетирается автоматикой").isPresent();
    }

    @Test
    @Order(5)
    @DisplayName("RES-05: процент решённого совпадает с содержимым отчёта")
    void res05_metricsMatch() throws Exception {
        MvcResult res = mockMvc.perform(get("/api/v1/admin/resolution")
                        .header("Authorization", auth(adminToken)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        JsonNode s = body.get("summary");
        int total = s.get("total").asInt();
        int resolved = s.get("resolved").asInt();
        int expected = total == 0 ? 100 : Math.round(resolved * 100f / total);
        assertThat(s.get("percentResolved").asInt()).isEqualTo(expected);

        // и реально посчитанные items дают те же цифры
        long resolvedItems = 0;
        for (JsonNode it : body.get("items")) {
            if ("RESOLVED".equals(it.get("status").asText())) resolvedItems++;
        }
        assertThat(resolvedItems).isEqualTo(resolved);
    }

    @Test
    @Order(6)
    @DisplayName("RES-06: обычный USER не имеет доступа к экрану разбора")
    void res06_userForbidden() throws Exception {
        mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(userToken)))
                .andExpect(status().isForbidden());
    }
}
