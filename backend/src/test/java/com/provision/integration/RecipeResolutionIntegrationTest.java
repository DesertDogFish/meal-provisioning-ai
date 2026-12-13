package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.provision.entity.IngredientMapping;
import com.provision.repository.IngredientMappingRepository;
import com.provision.service.ingredient.IngredientPhraseParser;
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
 * RES-08: отклонённое название не предлагается снова, хранится идемпотентно и возвращается.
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

    /** Прогон без записи в кэш и карточка по нормализованному имени (null - карточки нет). */
    private JsonNode runAndFind(String nameNorm) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "false"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        for (JsonNode it : body.get("items")) {
            if (nameNorm.equals(it.get("nameNorm").asText())) return it;
        }
        return null;
    }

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
        // суммы категорий сходятся с total (k1697: rejected — отдельная категория)
        assertThat(s.get("resolved").asInt() + s.get("suggested").asInt()
                + s.get("unresolved").asInt() + s.get("rejected").asInt())
                .isEqualTo(s.get("total").asInt());

        // Контракт элемента: статус (включая AUTO_LINKED) и confidence видны наружу,
        // сводка отдаёт аддитивный autoLinked.
        assertThat(s.has("autoLinked")).as("аддитивное поле сводки").isTrue();
        for (JsonNode it : body.get("items")) {
            assertThat(it.has("status")).isTrue();
            assertThat(it.has("confidence")).isTrue();
            assertThat(it.get("confidence").asDouble()).isBetween(0.0, 1.0);
            assertThat(java.util.List.of("RESOLVED", "AUTO_LINKED", "SUGGESTED", "UNRESOLVED", "REJECTED"))
                    .contains(it.get("status").asText());
        }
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

    @Test
    @Order(7)
    @DisplayName("RES-07: AUTO_LINKED отдаётся наружу с confidence и не пишется в кэш")
    void res07_autoLinkedExposedButNotCached() throws Exception {
        // Высокоуверенное, но НЕ точное совпадение. Сырьё «...дезодорированное по вкусу»
        // парсится в «...дезодорированное» (маркер «по вкусу» снимается), а в каталоге
        // лежит продукт с тем же именем без последней буквы: сходство 1 − 1/50 = 0.98.
        MvcResult near = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-oil-near\","
                                + "\"name\":\"Масло растительное рафинированное дезодорированно\","
                                + "\"unit\":\"L\",\"category\":\"Масла\",\"kcalPer100g\":884}"))
                .andExpect(status().isCreated())
                .andReturn();
        long nearId = objectMapper.readTree(near.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        MvcResult raw = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-oil-raw\","
                                + "\"name\":\"Масло растительное рафинированное дезодорированное по вкусу\","
                                + "\"unit\":\"L\",\"category\":\"Масла\",\"kcalPer100g\":884}"))
                .andExpect(status().isCreated())
                .andReturn();
        long rawId = objectMapper.readTree(raw.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Салат\",\"mealType\":\"LUNCH\",\"baseServings\":2,"
                                + "\"ingredients\":[{\"ingredientId\":" + rawId + ",\"amount\":0.1}]}"))
                .andExpect(status().isCreated());

        MvcResult res = mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "true"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));

        String key = "масло растительное рафинированное дезодорированное";
        JsonNode item = null;
        for (JsonNode it : body.get("items")) {
            if (key.equals(it.get("nameNorm").asText())) item = it;
        }
        assertThat(item).as("карточка высокоуверенного предложения").isNotNull();
        assertThat(item.get("status").asText()).isEqualTo("AUTO_LINKED");
        assertThat(item.get("confidence").asDouble()).isGreaterThan(0.95).isLessThan(1.0);
        assertThat(item.get("suggestedIngredientId").asLong()).isEqualTo(nearId);
        // В базе есть и другие высокоуверенные предложения, поэтому сверяем инвариант:
        // сводка autoLinked == число карточек AUTO_LINKED, и они входят в suggested.
        int autoLinkedItems = 0;
        for (JsonNode it : body.get("items")) {
            if ("AUTO_LINKED".equals(it.get("status").asText())) autoLinkedItems++;
        }
        assertThat(autoLinkedItems).isGreaterThanOrEqualTo(1);
        assertThat(body.get("summary").get("autoLinked").asInt()).isEqualTo(autoLinkedItems);
        assertThat(body.get("summary").get("suggested").asInt()).isGreaterThanOrEqualTo(autoLinkedItems);

        assertThat(mappingRepository.findBySourceAndNameNorm(
                IngredientMapping.Source.RECIPE_TEXT, key))
                .as("AUTO_LINKED не подтверждён админом и не должен попадать в кэш")
                .isEmpty();
    }

    @Test
    @Order(8)
    @DisplayName("RES-08: отклонённое название не предлагается снова и возвращается в работу")
    void res08_rejectAndRestore() throws Exception {
        String key = "гречка";

        // 1. Отклонить: решение сохраняется и отдаётся списком для локальной БД клиента.
        mockMvc.perform(put("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"externalName\":\"Гречка\",\"nameNorm\":\"" + key + "\","
                                + "\"decision\":\"REJECTED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nameNorm").value(key))
                .andExpect(jsonPath("$.decision").value("REJECTED"));

        // повтор того же решения идемпотентен: одна строка, а не две
        mockMvc.perform(put("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"externalName\":\"Гречка\",\"nameNorm\":\"" + key + "\","
                                + "\"decision\":\"REJECTED\"}"))
                .andExpect(status().isOk());
        Integer rows = jdbc.queryForObject(
                "select count(*) from ingredient_resolution_decision where name_norm = ? and decision = ?",
                Integer.class, key, "REJECTED");
        assertThat(rows).as("upsert, а не новая запись на каждый вызов").isEqualTo(1);

        MvcResult list = mockMvc.perform(get("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken)))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(list.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("\"decision\":\"REJECTED\"");

        // 2. Прогон: карточка отклонена, не матчится и НЕ пишется в кэш.
        MvcResult res = mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "true"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        JsonNode item = null;
        for (JsonNode it : body.get("items")) {
            if (key.equals(it.get("nameNorm").asText())) item = it;
        }
        assertThat(item).as("строка остаётся в отчёте вкладкой «Отклонено»").isNotNull();
        assertThat(item.get("status").asText()).isEqualTo("REJECTED");
        assertThat(item.get("suggestedIngredientId").isNull()).isTrue();
        assertThat(item.get("similar")).isEmpty();
        assertThat(body.get("summary").get("rejected").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(mappingRepository.findBySourceAndNameNorm(
                IngredientMapping.Source.RECIPE_TEXT, key))
                .as("отклонение не становится связью в кэше")
                .isEmpty();

        // 3. Вернуть в работу: решение снято, следующее прогон снова видит точное совпадение.
        mockMvc.perform(delete("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken))
                        .param("nameNorm", key)
                        .param("decision", "REJECTED"))
                .andExpect(status().isNoContent());

        MvcResult again = mockMvc.perform(post("/api/v1/admin/resolution/run")
                        .header("Authorization", auth(adminToken))
                        .param("writeCache", "false"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode againBody = objectMapper.readTree(again.getResponse().getContentAsString(StandardCharsets.UTF_8));
        JsonNode restored = null;
        for (JsonNode it : againBody.get("items")) {
            if (key.equals(it.get("nameNorm").asText())) restored = it;
        }
        assertThat(restored).isNotNull();
        assertThat(restored.get("status").asText()).isEqualTo("RESOLVED");
    }

    @Test
    @Order(9)
    @DisplayName("RES-09: старое решение TASTE читается как 0, клиенту не отдаётся и не пишется заново")
    void res09_legacyTasteIsNoOp() throws Exception {
        // Строка, оставшаяся в БД от прежней версии: «продукт нужен без граммов».
        jdbc.update("insert into ingredient_resolution_decision "
                        + "(name_norm, external_name, decision) values (?, ?, ?)",
                "соль", "Соль", "TASTE");

        // Клиент больше не знает такого решения: список его не отдаёт.
        MvcResult list = mockMvc.perform(get("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken)))
                .andExpect(status().isOk())
                .andReturn();
        String listJson = list.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(listJson).doesNotContain("\"decision\":\"TASTE\"");
        assertThat(listJson).doesNotContain("соль");

        // Записать TASTE заново нельзя: «по вкусу» = 0, отдельного решения нет.
        mockMvc.perform(put("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"externalName\":\"Соль\",\"nameNorm\":\"соль\","
                                + "\"decision\":\"TASTE\"}"))
                .andExpect(status().isBadRequest());

        // А снять старую строку можно (путь очистки, не новый TASTE).
        mockMvc.perform(delete("/api/v1/admin/resolution/decisions")
                        .header("Authorization", auth(adminToken))
                        .param("nameNorm", "соль")
                        .param("decision", "TASTE"))
                .andExpect(status().isNoContent());
        Integer left = jdbc.queryForObject(
                "select count(*) from ingredient_resolution_decision where decision = ?",
                Integer.class, "TASTE");
        assertThat(left).isZero();
    }

    @Test
    @Order(10)
    @DisplayName("RES-10: apply (MANUAL) → отчёт RESOLVED, MANUAL важнее RECIPE_TEXT после reload")
    void res10_manualWinsAfterReload() throws Exception {
        // near-продукт: имя отличается одной буквой от того, что даёт разбор raw-строки
        MvcResult near = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-oil-near\","
                                + "\"name\":\"Масло растительное рафинированное дезодорированно\","
                                + "\"unit\":\"L\",\"category\":\"Масла\",\"kcalPer100g\":884}"))
                .andExpect(status().isCreated())
                .andReturn();
        long nearId = objectMapper.readTree(near.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        String rawName = "Масло растительное рафинированное дезодорированное по вкусу";
        MvcResult raw = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-oil-raw\",\"name\":\"" + rawName + "\","
                                + "\"unit\":\"L\",\"category\":\"Масла\",\"kcalPer100g\":884}"))
                .andExpect(status().isCreated())
                .andReturn();
        long rawId = objectMapper.readTree(raw.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Салат\",\"mealType\":\"LUNCH\",\"baseServings\":2,"
                                + "\"ingredients\":[{\"ingredientId\":" + rawId + ",\"amount\":0.1}]}"))
                .andExpect(status().isCreated());

        String key = "масло растительное рафинированное дезодорированное";

        // 1. До подтверждения - предложение (не точное совпадение).
        JsonNode before = runAndFind(key);
        assertThat(before).as("карточка есть в отчёте").isNotNull();
        assertThat(before.get("status").asText()).isIn("AUTO_LINKED", "SUGGESTED");

        // 2. Подтверждаем связь: /apply пишет MANUAL.
        mockMvc.perform(post("/api/v1/admin/resolution/apply")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"externalName\":\"" + rawName + "\",\"nameNorm\":\"" + key + "\","
                                + "\"ingredientId\":" + nearId + "}"))
                .andExpect(status().isOk());

        // 3. После reload (новый прогон) связь остаётся подтверждённой: RESOLVED, а не снова предложение.
        JsonNode after = runAndFind(key);
        assertThat(after).isNotNull();
        assertThat(after.get("status").asText())
                .as("подтверждённая связь не должна снова становиться AUTO_LINKED/SUGGESTED")
                .isEqualTo("RESOLVED");
        assertThat(after.get("suggestedIngredientId").asLong()).isEqualTo(nearId);

        // 4. Приоритет MANUAL: старая автоматическая запись RECIPE_TEXT на другой продукт не перетирает ручную.
        jdbc.update("insert into ingredient_mapping "
                        + "(source, external_name, name_norm, ingredient_id, confidence) values (?, ?, ?, ?, ?)",
                "RECIPE_TEXT", rawName, key, ingredientId, 0.50);

        JsonNode withRecipeText = runAndFind(key);
        assertThat(withRecipeText).isNotNull();
        assertThat(withRecipeText.get("status").asText()).isEqualTo("RESOLVED");
        assertThat(withRecipeText.get("suggestedIngredientId").asLong())
                .as("MANUAL приоритетнее RECIPE_TEXT")
                .isEqualTo(nearId);
    }

    @Test
    @Order(11)
    @DisplayName("RES-11: exact по raw - вес в имени продукта не выдёргивается в единицу")
    void res11_exactRawNameKeepsWeight() throws Exception {
        // имя с весом, которого нет в сиде (иначе 409 на дубль имени)
        String rawName = "Тушенка тестовая 325 г";
        MvcResult created = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"res-stew\",\"name\":\"" + rawName + "\","
                                + "\"unit\":\"KG\",\"category\":\"Прочее\",\"kcalPer100g\":200}"))
                .andExpect(status().isCreated())
                .andReturn();
        long id = objectMapper.readTree(created.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();

        mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(adminToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Азу\",\"mealType\":\"DINNER\",\"baseServings\":2,"
                                + "\"ingredients\":[{\"ingredientId\":" + id + ",\"amount\":0.1}]}"))
                .andExpect(status().isCreated());

        JsonNode item = runAndFind(IngredientPhraseParser.normalizeName(rawName));
        assertThat(item).as("карточка по полному raw-имени, а не по обрезанному «тушенка говяжья 325»").isNotNull();
        assertThat(item.get("status").asText()).isEqualTo("RESOLVED");
        assertThat(item.get("suggestedIngredientId").asLong()).isEqualTo(id);
        assertThat(item.get("confidence").asDouble()).isEqualTo(1.0);
    }
}
