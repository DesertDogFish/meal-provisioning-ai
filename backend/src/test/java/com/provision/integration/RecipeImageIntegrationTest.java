package com.provision.integration;

import com.provision.dto.recipe.RecipeRequest;
import com.provision.entity.MealType;
import com.provision.entity.MediaAsset;
import com.provision.repository.MediaAssetRepository;
import com.provision.service.RecipeImageIngestService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Шаг 6 задачи recipe-image-manual-url: права на imageUrl и публичный /api/v1/media/{id}.
 * Сеть НЕ используется: ингест подменён моком, в БД пишутся те же байты.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("Картинка блюда: права и публичный media endpoint")
class RecipeImageIntegrationTest {

    private static final String URL = "https://cdn.example.com/dish.png";
    private static final byte[] BYTES = new byte[]{1, 2, 3, 4};

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipe_image"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private MediaAssetRepository mediaAssetRepository;
    @MockitoBean private RecipeImageIngestService ingestService;

    private String adminToken;
    private String userToken;
    private long ingredientId;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        reset(ingestService);
        adminToken = TestUsers.createAdmin(mockMvc, objectMapper, jdbc, "recipe-image-admin@test.com");
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "recipe-image-user@test.com");

        MvcResult ing = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"ri-image-grecha\",\"name\":\"RIimage Гречка\",\"unit\":\"KG\","
                                + "\"category\":\"Зерновые\",\"kcalPer100g\":343,\"packSize\":0.9,"
                                + "\"roundToPacks\":true}"))
                .andExpect(status().isCreated())
                .andReturn();
        ingredientId = json(ing).get("id").asLong();
        stubIngest();
    }

    private static String sha256(String s) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : digest) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private void stubIngest() throws Exception {
        when(ingestService.ingest(anyString())).thenAnswer(inv -> {
            String url = inv.getArgument(0);
            return mediaAssetRepository.save(MediaAsset.builder()
                    .sha256(sha256(url)).mime("image/png").bytes(BYTES)
                    .width(1).height(1).sourceUrl(url).build());
        });
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(Charset.forName("UTF-8")));
    }

    private String body(String name, String imageUrl) throws Exception {
        return objectMapper.writeValueAsString(new RecipeRequest(
                name, MealType.LUNCH, null, 10, 2, null, null, null,
                List.of(new RecipeRequest.RecipeIngredientItem(ingredientId, BigDecimal.ONE)),
                null, imageUrl));
    }

    private MvcResult create(String name, String imageUrl, String token) throws Exception {
        return mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body(name, imageUrl)))
                .andReturn();
    }

    private MvcResult update(long id, String imageUrl) throws Exception {
        return mockMvc.perform(put("/api/v1/admin/recipes/" + id)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("Обновлённое блюдо", imageUrl)))
                .andReturn();
    }

    @Test
    @DisplayName("admin: URL → байты в media_assets; публичный GET /media/{id}: 200 + заголовки")
    void adminCreateAndPublicMedia() throws Exception {
        MvcResult created = create("RIimage Картинка", URL, adminToken);
        assertThat(created.getResponse().getStatus()).isEqualTo(201);
        JsonNode recipe = json(created);
        long assetId = recipe.get("imageAssetId").asLong();
        assertThat(recipe.get("imageReady").asBoolean()).isTrue();
        assertThat(recipe.get("imageUrl").asText()).isEqualTo(URL);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isEqualTo(1L);

        mockMvc.perform(get("/api/v1/media/" + assetId))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("max-age")))
                .andExpect(header().string("ETag", "\"" + sha256(URL) + "\""))
                .andExpect(result -> assertThat(result.getResponse().getContentAsByteArray()).isEqualTo(BYTES));
    }

    @Test
    @DisplayName("403: не-админ не может передать imageUrl; не-админу imageUrl не отдаётся")
    void nonAdminCannotSetOrSeeUrl() throws Exception {
        assertThat(create("RIimage Чужой", URL, userToken).getResponse().getStatus()).isEqualTo(403);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isZero();

        long id = json(create("RIimage Видимый", URL, adminToken)).get("id").asLong();
        MvcResult list = mockMvc.perform(get("/api/v1/recipes").header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn();
        JsonNode found = null;
        for (JsonNode r : json(list)) {
            if (r.get("id").asLong() == id) found = r;
        }
        assertThat(found).isNotNull();
        assertThat(found.get("imageUrl").isNull()).isTrue();
        assertThat(found.get("imageAssetId").asLong()).isPositive();
        assertThat(found.get("imageReady").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("k1735: не-админ видит картинку (id/готовность), админ не теряет URL")
    void nonAdminSeesImageEverywhere() throws Exception {
        long id = json(create("RIimage Всем видно", URL, adminToken)).get("id").asLong();
        long assetId = jdbc.queryForObject(
                "SELECT image_asset_id FROM recipes WHERE id = ?", Long.class, id);

        // GET /recipes/{id}: та же форма, что в списке.
        MvcResult one = mockMvc.perform(get("/api/v1/recipes/" + id)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn();
        assertVisibleWithoutUrl(json(one), assetId);

        // Постраничный каталог — отдельный маппинг контроллера, проверяем и его.
        MvcResult page = mockMvc.perform(get("/api/v1/recipes")
                        .param("page", "0")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk()).andReturn();
        JsonNode content = json(page).get("content");
        JsonNode inPage = null;
        for (JsonNode r : content) {
            if (r.get("id").asLong() == id) inPage = r;
        }
        assertThat(inPage).isNotNull();
        assertVisibleWithoutUrl(inPage, assetId);

        // Байты по публичному адресу из ответа реально отдаются без токена.
        mockMvc.perform(get("/api/v1/media/" + assetId))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"));

        // Админ по тому же блюду: ассет тот же, ссылка на месте (гейт — только на URL).
        JsonNode adminView = json(mockMvc.perform(get("/api/v1/recipes/" + id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk()).andReturn());
        assertAssetVisible(adminView, assetId);
        assertThat(adminView.get("imageUrl").asText()).isEqualTo(URL);
    }

    /** k1735: ассет ужесточён для ВСЕХ ролей — id и готовность на месте. */
    private void assertAssetVisible(JsonNode recipe, long assetId) {
        assertThat(recipe.get("imageAssetId").asLong()).isEqualTo(assetId);
        assertThat(recipe.get("imageReady").asBoolean()).isTrue();
    }

    /** k1735: не-админу — ассет виден, ссылка-источник скрыта (ADR 17). */
    private void assertVisibleWithoutUrl(JsonNode recipe, long assetId) {
        assertAssetVisible(recipe, assetId);
        assertThat(recipe.get("imageUrl").isNull()).isTrue();
    }

    @Test
    @DisplayName("404: нет такого ассета")
    void missingMedia() throws Exception {
        mockMvc.perform(get("/api/v1/media/987654321")).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("тот же URL: 0 ингестов; null = не трогать; пустая строка снимает картинку")
    void sameUrlNoopAndBlankClears() throws Exception {
        long id = json(create("RIimage Noop", URL, adminToken)).get("id").asLong();
        long assetId = json(mockMvc.perform(get("/api/v1/recipes/" + id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk()).andReturn()).get("imageAssetId").asLong();

        assertThat(update(id, "  " + URL + "  ").getResponse().getStatus()).isEqualTo(200);
        verify(ingestService, times(1)).ingest(anyString());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isEqualTo(1L);

        // null = «поле не прислано»: картинку НЕ трогаем (контракт с фронтом; NON_NULL
        // не настроен, поэтому в JSON реально уходит "imageUrl":null).
        MvcResult nulled = update(id, null);
        assertThat(nulled.getResponse().getStatus()).isEqualTo(200);
        JsonNode afterNull = json(nulled);
        assertThat(afterNull.get("imageAssetId").asLong()).isEqualTo(assetId);
        assertThat(afterNull.get("imageUrl").asText()).isEqualTo(URL);
        assertThat(jdbc.queryForObject(
                "SELECT image_asset_id FROM recipes WHERE id = ?", Long.class, id)).isEqualTo(assetId);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isEqualTo(1L);

        // Пустая строка = админ явно снял картинку.
        MvcResult cleared = update(id, "");
        assertThat(cleared.getResponse().getStatus()).isEqualTo(200);
        JsonNode recipe = json(cleared);
        assertThat(recipe.get("imageAssetId").isNull()).isTrue();
        assertThat(recipe.get("imageReady").asBoolean()).isFalse();
        assertThat(recipe.get("imageUrl").isNull()).isTrue();
        assertThat(jdbc.queryForObject(
                "SELECT image_asset_id FROM recipes WHERE id = ?", Long.class, id)).isNull();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isZero();
    }

    @Test
    @DisplayName("вредный URL: 400, старая картинка не тронута")
    void badUrlKeepsOldImage() throws Exception {
        long id = json(create("RIimage Старая", URL, adminToken)).get("id").asLong();
        long oldAssetId = json(mockMvc.perform(get("/api/v1/recipes/" + id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk()).andReturn()).get("imageAssetId").asLong();
        String bad = "http://169.254.169.254/latest/meta-data/";
        // doThrow, не when(): иначе сам вызов when() выполнит answers из general-стаба
        // и создаст лишнюю строку media_assets.
        doThrow(new RecipeImageIngestService.IngestException("Небезопасный URL"))
                .when(ingestService).ingest(bad);

        assertThat(update(id, bad).getResponse().getStatus()).isEqualTo(400);
        assertThat(jdbc.queryForObject(
                "SELECT image_asset_id FROM recipes WHERE id = ?", Long.class, id)).isEqualTo(oldAssetId);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM media_assets", Long.class)).isEqualTo(1L);
    }
}
