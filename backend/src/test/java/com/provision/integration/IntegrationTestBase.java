package com.provision.integration;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.provision.dto.trip.TripRequest;
import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Общая основа интеграционных тестов: Spring-контекст, MockMvc/Jackson, доступ к БД
 * и типовые операции создания данных.
 *
 * <p>Наследник задаёт свою БД в {@code @DynamicPropertySource} одной строкой
 * {@link #configurePostgres(DynamicPropertyRegistry, String)} и не повторяет
 * аннотации, поля и {@code auth()}.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ContainerSuite
public abstract class IntegrationTestBase {

    @Autowired protected MockMvc mockMvc;
    @Autowired protected ObjectMapper objectMapper;
    @Autowired protected JdbcTemplate jdbc;
    @Autowired protected Flyway flyway;

    protected String auth(String token) {
        return "Bearer " + token;
    }

    /** Общая настройка datasource на общий PostgreSQL; имя БД различает классы. */
    protected static void configurePostgres(DynamicPropertyRegistry registry, String dbName) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl(dbName));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    /** Чистое состояние БД между методами; вызывать в {@code @BeforeEach}, где это нужно. */
    protected void resetData() {
        TestDataIsolation.reset(jdbc, flyway);
    }

    /** Создаёт ингредиент через админский API и возвращает id. */
    protected Long createIngredient(String token, String jsonContent) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/ingredients")
                        .header("Authorization", auth(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonContent))
                .andExpect(status().isCreated())
                .andReturn();
        return idOf(result);
    }

    /** Создаёт блюдо через админский API и возвращает id. */
    protected Long createRecipe(String token, Object request) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/recipes")
                        .header("Authorization", auth(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andReturn();
        return idOf(result);
    }

    /** Создаёт поход пользователя и возвращает его тело (id, дни). */
    protected JsonNode createTrip(String token, String tripName) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/trips")
                        .header("Authorization", auth(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new TripRequest(
                                tripName, LocalDate.now().plusDays(40), LocalDate.now().plusDays(41), 2, null))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    /** Добавляет приём пищи в первый день похода. */
    protected void addMealToFirstDay(String token, JsonNode trip, Object mealRequest) throws Exception {
        mockMvc.perform(post("/api/v1/trips/" + trip.get("id").asLong()
                        + "/days/" + trip.get("days").get(0).get("id").asLong() + "/meals")
                        .header("Authorization", auth(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(mealRequest)))
                .andExpect(status().isCreated());
    }

    private Long idOf(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("id").asLong();
    }
}
