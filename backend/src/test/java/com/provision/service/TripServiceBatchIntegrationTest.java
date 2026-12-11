package com.provision.service;

import com.provision.dto.trip.TripMealResponse;
import com.provision.dto.trip.TripMealsBatchRequest;
import com.provision.entity.MealType;
import com.provision.entity.Recipe;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripMeal;
import com.provision.entity.User;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.task.TaskExecutor;
import org.springframework.transaction.support.TransactionTemplate;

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

    private Long tripId;
    private Long dayId;
    private Long userId;

    @BeforeEach
    void setUp() {
        User user = userRepository.findByEmail("review@provision.app").orElse(null);
        if (user == null) return;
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
        if (tripId != null) tripRepository.deleteById(tripId);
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
