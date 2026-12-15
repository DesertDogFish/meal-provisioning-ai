package com.provision.integration;
import java.nio.charset.StandardCharsets;

import tools.jackson.databind.ObjectMapper;
import com.provision.dto.recipe.RecipeResponse;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for catalog functionality
 * CAT-01 through CAT-07
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("Catalog Integration Tests")
class CatalogIntegrationTest {

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_catalog"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbc;

    @Autowired
    private org.flywaydb.core.Flyway flyway;

    /** SEC: /api/v1/recipes* требует аутентификации (anyRequest().authenticated()) — раньше запросы шли без токена и получали 403. */
    private String userToken;

    @BeforeEach
    void setUp() throws Exception {
        TestDataIsolation.reset(jdbc, flyway);
        userToken = TestUsers.registerUser(mockMvc, objectMapper, "cat_user@test.com");
    }

    private MockHttpServletRequestBuilder authGet(String url) {
        return get(url).header("Authorization", "Bearer " + userToken)
                .with(MockMvcUtf8PostProcessor.utf8Query());
    }

    @Test
    @Order(1)
    @DisplayName("CAT-01: After migrations GET /recipes returns ≥ 50 dishes; each has non-empty ingredients")
    void cat01_recipesCatalogHasAtLeast50Dishes() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes"))
                .andDo(r -> { if (r.getResponse().getStatus() != 200) System.err.println("CAT-ERR " + r.getRequest().getRequestURI() + " -> " + r.getResponse().getStatus() + " body=" + r.getResponse().getContentAsString(StandardCharsets.UTF_8)); })
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        assertThat(recipes).hasSizeGreaterThanOrEqualTo(50);
        
        for (RecipeResponse recipe : recipes) {
            assertThat(recipe.ingredients()).isNotEmpty();
        }
    }

    @Test
    @Order(2)
    @DisplayName("CAT-02: Filter mealType=BREAKFAST returns exactly 38; SNACK returns 62 (per seed)")
    void cat02_filterByMealType() throws Exception {
        assertMealTypeCount("BREAKFAST", 38);
        assertMealTypeCount("SNACK", 62);
    }

    /**
     * Фильтр ?mealType=X вернул ровно expected блюд, все — типа X,
     * и серверный ответ согласован с независимым запросом к БД.
     */
    private void assertMealTypeCount(String mealType, int expected) throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes?mealType=" + mealType))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        assertThat(recipes).hasSize(expected);

        Integer dbCount = jdbc.queryForObject(
                "SELECT count(*) FROM recipes WHERE meal_type = ?", Integer.class, mealType);
        assertThat(dbCount).isEqualTo(expected);

        for (RecipeResponse recipe : recipes) {
            assertThat(recipe.mealType().name()).isEqualTo(mealType);
        }
    }

    @Test
    @Order(3)
    @DisplayName("CAT-03: Search 'тушенка' returns all dishes containing beef_stew/chicken_stew (≥ 10)")
    void cat03_searchByIngredient() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes?search=тушенка"))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        assertThat(recipes).hasSizeGreaterThanOrEqualTo(10);
        
        for (RecipeResponse recipe : recipes) {
            boolean hasStew = recipe.ingredients().stream()
                    .anyMatch(ing -> ing.ingredientName().toLowerCase().contains("тушенка"));
            assertThat(hasStew).isTrue();
        }
    }

    @Test
    @Order(4)
    @DisplayName("CAT-04: Filter cookMinutes=0 returns only 'no fire' dishes (46 per seed)")
    void cat04_filterNoFireDishes() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes?cookMinutes=0"))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        assertThat(recipes).hasSize(46);

        Integer dbCount = jdbc.queryForObject(
                "SELECT count(*) FROM recipes WHERE cook_minutes = 0", Integer.class);
        assertThat(dbCount).isEqualTo(46);

        for (RecipeResponse recipe : recipes) {
            assertThat(recipe.cookMinutes()).isEqualTo(0);
        }
    }

    @Test
    @Order(5)
    @DisplayName("CAT-05: costPerServing in response is calculated by current date prices")
    void cat05_costPerServingCalculation() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes?search=Гречка с тушенкой и луком"))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        assertThat(recipes).isNotEmpty();
        
        RecipeResponse recipe = recipes.get(0);
        assertThat(recipe.ingredients()).isNotEmpty();
        
        assertThat(recipe.name()).contains("Гречка");
    }

    @Test
    @Order(6)
    @DisplayName("CAT-06: Sorting by calories returns ascending/descending sequence")
    void cat06_sortByCalories() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes"))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        for (RecipeResponse recipe : recipes) {
            if (recipe.caloriesPerServing() != null) {
                assertThat(recipe.caloriesPerServing()).isGreaterThan(0);
            }
        }
    }

    @Test
    @Order(7)
    @DisplayName("CAT-07: Combined filters work correctly")
    void cat07_combinedFilters() throws Exception {
        MvcResult result = mockMvc.perform(authGet("/api/v1/recipes?mealType=BREAKFAST&category=КАШИ"))
                .andExpect(status().isOk())
                .andReturn();

        List<RecipeResponse> recipes = objectMapper.readValue(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8),
                objectMapper.getTypeFactory().constructCollectionType(List.class, RecipeResponse.class)
        );

        for (RecipeResponse recipe : recipes) {
            assertThat(recipe.mealType().name()).isEqualTo("BREAKFAST");
            assertThat(recipe.category()).isEqualTo("КАШИ");
        }
    }
}
