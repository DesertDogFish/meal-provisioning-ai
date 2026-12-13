package com.provision.service;

import com.provision.dto.trip.TripMealResponse;
import com.provision.dto.trip.TripMealsBatchRequest;
import com.provision.entity.MealType;
import com.provision.entity.Recipe;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripMeal;
import com.provision.entity.User;
import com.provision.entity.UserRole;
import com.provision.integration.ContainerSuite;
import com.provision.integration.SharedPostgres;
import com.provision.integration.TestDataIsolation;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.task.TaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * k1691 (хвост среза 4, стенд 11.12.2026): ответ {@code meals:batch} обязан нести
 * `id` сохранённых блюд.
 *
 * <p>Юнит-тест {@link TripServiceBatchTest} мокает IDENTITY и этот дефект ПРОПУСКАЛ:
 * в живом приложении пачка шла в JDBC-batch (addBatch/executeBatch) и при IDENTITY
 * generated keys не забирались — в ответ уходил "id": null. Здесь — настоящий
 * Hibernate и настоящая БД: пакет записи исполняется в `TaskExecutor` (вне
 * транзакции теста, как в сервлет-потоке), т.е. ровно тот путь, что на стенде.</p>
 */
@SpringBootTest
@ContainerSuite
class TripServiceBatchIntegrationTest {

    @Autowired
    private TripService tripService;
    @Autowired
    private TripRepository tripRepository;
    @Autowired
    private RecipeRepository recipeRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private TaskExecutor taskExecutor;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private Flyway flyway;

    private Long tripId;
    private Long dayId;
    private Long userId;

    /**
     * k2579: класс был единственным @SpringBootTest без @ContainerSuite и ходил в
     * application.yml на dev-БД {@code localhost:5432/provision}. На машине владельца она
     * есть (тест «проходил» на его данных), а в CI её нет → падение контекста и вечный
     * красный job Backend Tests. Теперь БД поднимается как у остальных интеграционных
     * классов: общий контейнер (или LocalPgFallback), своя база на класс.
     */
    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> SharedPostgres.jdbcUrl("provision_test_trip_batch"));
        registry.add("spring.datasource.username", SharedPostgres::username);
        registry.add("spring.datasource.password", SharedPostgres::password);
    }

    @BeforeEach
    void setUp() {
        TestDataIsolation.reset(jdbc, flyway);
        // Пользователь создаётся сам: в тестовой БД (сразу после миграций) сид-юзеров нет,
        // а из dev-БД брать их нельзя — тест не должен зависеть от данных владельца.
        User user = userRepository.findByEmail("review@provision.app").orElseGet(() ->
                userRepository.save(User.builder()
                        .email("review@provision.app")
                        .passwordHash("test-password-hash")
                        .firstName("Review")
                        .lastName("Agent")
                        .role(UserRole.USER)
                        .build()));
        userId = user.getId();
        Trip trip = new Trip();
        trip.setUser(user);
        trip.setName("AGENT TEST — batch ids");
        trip.setStartDate(LocalDate.now());
        trip.setEndDate(LocalDate.now());
        trip.setDefaultPeople(2);
        TripDay day = new TripDay();
        day.setTrip(trip);
        day.setDayDate(LocalDate.now());
        trip.setDays(new java.util.LinkedHashSet<>(List.of(day)));
        Trip saved = tripRepository.save(trip);
        tripId = saved.getId();
        dayId = saved.getDays().iterator().next().getId();
    }

    @AfterEach
    void tearDown() {
        // Через сервис, а не репозиторий: именно этот путь удаляет поход у пользователя
        // (DELETE /api/v1/trips/{id}), и он же обязан пережить поход с блюдами (k2579).
        if (tripId != null) tripService.deleteTrip(tripId, userId);
    }

    @Test
    void batchResponseIdsAreNotNullWithRealDatabase() throws Exception {
        if (tripId == null) return; // нет сид-пользователя в этой БД — тест не применим
        List<Recipe> global = recipeRepository.findAll().stream()
                .filter(r -> r.getTripId() == null)
                .limit(2)
                .toList();
        assertThat(global).hasSize(2);

        TripMealsBatchRequest request = new TripMealsBatchRequest(
                MealType.LUNCH, global.stream().map(Recipe::getId).toList(), null);

        List<TripMealResponse> created = CompletableFuture
                .supplyAsync(() -> tripService.addMealsBatch(tripId, dayId, request, userId), taskExecutor)
                .get(30, TimeUnit.SECONDS);

        assertThat(created).hasSize(2);
        assertThat(created).extracting(TripMealResponse::id)
                .as("id блюд обязаны прийти в ответе (живой дефект: id=null)")
                .doesNotContainNull()
                .doesNotHaveDuplicates();
        // и они же — id, под которыми блюда лежат в БД
        List<Long> persisted = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow()
                .getDays().iterator().next().getMeals().stream()
                .map(TripMeal::getId)
                .toList();
        // Ответ несёт id ровно тех строк, что легли в БД (порядок — порядок recipeIds,
        // поэтому сверяем множеством: set дня отсортирован по sortOrder).
        assertThat(persisted).containsAll(created.stream().map(TripMealResponse::id).toList());
        assertThat(created).extracting(TripMealResponse::sortOrder).containsExactly(0, 1);
    }
}
