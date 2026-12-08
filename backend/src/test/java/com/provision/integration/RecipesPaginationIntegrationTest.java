package com.provision.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * P2-1 (аудит 2026-12): постраничный каталог рецептов.
 *
 * <p>Контракт двухрежимный и обратно совместимый: без параметра {@code page}
 * {@code GET /api/v1/recipes} отдаёт прежний массив (его использует текущий фронт),
 * с {@code page} — форму {@code PageResponse} (content/page/size/totalElements/
 * totalPages/first/last), как у {@code /admin/products} и {@code /sync-logs}.</p>
 *
 * <p>Отдельно держим число SQL на страницу: пагинация join-fetch коллекции в памяти
 * (HHH000104) вытянула бы весь каталог — тест это ловит.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@DisplayName("P2-1 (аудит 2026-12): пагинация каталога рецептов")
class RecipesPaginationIntegrationTest {

    private static final List<String> PAGE_KEYS =
            List.of("content", "page", "size", "totalElements", "totalPages", "first", "last");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_recipes_page"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
        registry.add("spring.jpa.properties.hibernate.generate_statistics", () -> "true");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;
    @Autowired private org.flywaydb.core.Flyway flyway;
    @Autowired private EntityManagerFactory entityManagerFactory;

    private String token;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        token = TestUsers.registerUser(mockMvc, objectMapper, "recipes-page@test.com");
        statistics().clear();
    }

    private Statistics statistics() {
        return entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    }

    private JsonNode getJson(String url) throws Exception {
        MvcResult result = mockMvc.perform(get(url)
                        .header("Authorization", "Bearer " + token)
                        .with(MockMvcUtf8PostProcessor.utf8Query()))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private static List<Long> ids(JsonNode page) {
        List<Long> out = new ArrayList<>();
        for (JsonNode item : page.get("content")) {
            out.add(item.get("id").asLong());
        }
        return out;
    }

    @Test
    @DisplayName("без page — прежний массив (легаси-контракт фронта)")
    void legacyRequestWithoutPageReturnsArray() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/recipes")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = objectMapper.readTree(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.isArray()).isTrue();
        assertThat(body.size()).as("сид каталога").isGreaterThanOrEqualTo(50);
        System.out.println("RECIPES-LEGACY-BYTES items=" + body.size()
                + " -> " + result.getResponse().getContentAsByteArray().length + " bytes");
    }

    @Test
    @DisplayName("page=0&size=5 — форма PageResponse, порядок по имени, totalPages честный")
    void firstPageHasPageShape() throws Exception {
        JsonNode all = getJson("/api/v1/recipes");
        JsonNode page = getJson("/api/v1/recipes?page=0&size=5");

        for (String key : PAGE_KEYS) {
            assertThat(page.has(key)).as("ключ " + key).isTrue();
        }
        assertThat(page.get("content").size()).isEqualTo(5);
        assertThat(page.get("page").asInt()).isZero();
        assertThat(page.get("size").asInt()).isEqualTo(5);
        assertThat(page.get("totalElements").asLong()).isEqualTo(all.size());
        assertThat(page.get("totalPages").asInt())
                .isEqualTo((int) Math.ceil(all.size() / 5.0));
        assertThat(page.get("first").asBoolean()).isTrue();
        assertThat(page.get("last").asBoolean()).isFalse();

        // порядок — по имени (тот же, что у полного списка); id страницы есть в каталоге
        List<String> names = new ArrayList<>();
        for (JsonNode item : page.get("content")) {
            names.add(item.get("name").asText());
        }
        for (int i = 1; i < names.size(); i++) {
            assertThat(names.get(i)).as("порядок по имени").isGreaterThanOrEqualTo(names.get(i - 1));
        }
        Set<Long> catalogIds = new HashSet<>();
        for (JsonNode item : all) {
            catalogIds.add(item.get("id").asLong());
        }
        assertThat(catalogIds).containsAll(ids(page));
    }

    @Test
    @DisplayName("последняя страница короче полной, last=true, страницы не пересекаются")
    void lastPageIsShorterAndMarkedLast() throws Exception {
        JsonNode first = getJson("/api/v1/recipes?page=0&size=5");
        int lastPage = first.get("totalPages").asInt() - 1;
        JsonNode last = getJson("/api/v1/recipes?page=" + lastPage + "&size=5");

        assertThat(last.get("first").asBoolean()).isFalse();
        assertThat(last.get("last").asBoolean()).isTrue();
        assertThat(last.get("content").size())
                .isEqualTo((int) (first.get("totalElements").asLong() - (long) lastPage * 5));
        Set<Long> firstIds = new HashSet<>(ids(first));
        assertThat(ids(last)).as("страницы не пересекаются").doesNotContainAnyElementsOf(firstIds);
    }

    @Test
    @DisplayName("size=1000000 зажимается до cap 100; страница за концом — пустая")
    void sizeIsCappedAndBeyondEndPageIsEmpty() throws Exception {
        JsonNode capped = getJson("/api/v1/recipes?page=0&size=1000000");
        assertThat(capped.get("size").asInt()).isEqualTo(100);
        assertThat(capped.get("content").size())
                .isEqualTo((int) Math.min(100, capped.get("totalElements").asLong()));

        JsonNode beyond = getJson("/api/v1/recipes?page=9999&size=5");
        assertThat(beyond.get("content").size()).isZero();
        assertThat(beyond.get("first").asBoolean()).isFalse();
        assertThat(beyond.get("last").asBoolean()).isTrue();
        assertThat(beyond.get("totalElements").asLong()).isEqualTo(capped.get("totalElements").asLong());
    }

    @Test
    @DisplayName("page=-1 зажимается до 0 (не 500)")
    void negativePageIsClampedToZero() throws Exception {
        JsonNode negative = getJson("/api/v1/recipes?page=-1&size=3");
        assertThat(negative.get("page").asInt()).isZero();
        JsonNode zero = getJson("/api/v1/recipes?page=0&size=3");
        assertThat(ids(negative)).isEqualTo(ids(zero));
    }

    @Test
    @DisplayName("фильтры сохранены на сервере: search сужает totalElements и состав страницы")
    void searchFilterIsAppliedToPage() throws Exception {
        JsonNode all = getJson("/api/v1/recipes?page=0&size=1");
        JsonNode found = getJson("/api/v1/recipes?page=0&size=5&search=тушенка");

        assertThat(found.get("totalElements").asLong())
                .as("поиск должен сузить каталог")
                .isPositive()
                .isLessThan(all.get("totalElements").asLong());
        assertThat(found.get("content").size()).isPositive();
        for (JsonNode recipe : found.get("content")) {
            boolean matchesRecipeName = recipe.get("name").asText().toLowerCase()
                    .contains("тушенка");
            boolean matchesIngredient = false;
            for (JsonNode ingredient : recipe.get("ingredients")) {
                if (ingredient.get("ingredientName").asText().toLowerCase().contains("тушенка")) {
                    matchesIngredient = true;
                    break;
                }
            }
            assertThat(matchesRecipeName || matchesIngredient)
                    .as("рецепт %s не содержит 'тушенка' ни в имени, ни в составе",
                            recipe.get("name").asText())
                    .isTrue();
        }
    }

    @Test
    @DisplayName("полная страница (size=50) укладывается в 500 КБ — приёмка P2-1")
    void fullPagePayloadIsUnderHalfMegabyte() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/recipes?page=0&size=50")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        byte[] body = result.getResponse().getContentAsByteArray();
        System.out.println("RECIPES-PAGE-BYTES size=50 -> " + body.length + " bytes");
        assertThat(body.length)
                .as("JSON первой полной страницы каталога")
                .isLessThan(500 * 1024);
    }

    @Test
    @DisplayName("число SQL на страницу не зависит от size (нет пагинации join-fetch в памяти)")
    void queryCountDoesNotGrowWithPageSize() throws Exception {
        statistics().clear();
        getJson("/api/v1/recipes?page=0&size=2");
        long small = statistics().getPrepareStatementCount();

        statistics().clear();
        getJson("/api/v1/recipes?page=0&size=10");
        long large = statistics().getPrepareStatementCount();

        System.out.println("RECIPES-PAGE-QUERY-COUNT size=2 -> " + small + ", size=10 -> " + large);
        assertThat(small).isPositive();
        assertThat(large - small)
                .as("N+1/пагинация в памяти дали бы заметный рост (было %d, стало %d)", small, large)
                .isBetween(-2L, 2L);
    }
}
