package com.provision.service;

import com.provision.dto.trip.*;
import com.provision.entity.*;
import com.provision.exception.ConflictException;
import com.provision.exception.ForbiddenException;
import com.provision.exception.NotFoundException;
import com.provision.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

@Service
@RequiredArgsConstructor
@Slf4j
public class TripService {

    /** k1691 (ADR 19): верхняя граница пачки {@code meals:batch} — сколько блюд за один запрос. */
    public static final int MAX_MEALS_PER_BATCH = 20;

    private final TripRepository tripRepository;
    private final TripDayRepository tripDayRepository;
    private final TripMealRepository tripMealRepository;
    private final TripIngredientSubstitutionRepository substitutionRepository;
    private final UserRepository userRepository;
    private final RecipeRepository recipeRepository;
    private final TripCatalogSnapshotService snapshotService;
    private final TripProgressService progressService; // cleanup-п.8: прогресс карточек списка

    /**
     * P1-1 (аудит 2026-12): список походов.
     *
     * <p>{@code withProgress=false} — прогресс карточек (строки этапов меню/закупки)
     * не считается вовсе: клиенту, которому он не нужен, не нужны и batch-запросы
     * прогресса (рецепты, правки состава, цены, исключения). Значение по умолчанию
     * {@code true} — прежний контракт {@code GET /trips} не меняется.</p>
     */
    @Transactional(readOnly = true)
    public List<TripResponse> getUserTrips(Long userId, boolean withProgress) {
        List<Trip> trips = tripRepository.findByUserId(userId);
        if (trips.isEmpty()) {
            return List.of();
        }

        // P1 (аудит ФАЗЫ 11, Шаг 4): было N+1 — lazy days/meals/recipe грузились
        // по одному запросу на каждый поход/день. Теперь: ровно 2 batch-запроса,
        // после чего коллекции уже в persistence context и toResponse не триггерит ленивую загрузку.
        List<Long> tripIds = trips.stream().map(Trip::getId).toList();
        List<TripDay> days = tripRepository.findDaysByTripIds(tripIds);

        if (!days.isEmpty()) {
            List<Long> dayIds = days.stream().map(TripDay::getId).toList();
            tripRepository.findMealsWithRecipesByDayIds(dayIds);
        }

        // cleanup-п.8 (вариант A): прогресс карточек — на сервере, в этом же
        // запросе. P1-1 (аудит 2026-12): прогресс считается батчем на весь список,
        // а не по одному походу (O(N) запросов → O(1)).
        var progressByTrip = withProgress
                ? progressService.computeForListBatch(trips)
                : Map.<Long, TripProgressResponse>of();
        return trips.stream()
                .map(t -> toResponse(t, progressByTrip.get(t.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public TripResponse getTrip(Long tripId, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        return toResponse(trip);
    }

    @Transactional
    public TripResponse createTrip(TripRequest request, Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("User not found"));

        Trip trip = Trip.builder()
                .user(user)
                .name(request.name())
                .startDate(request.startDate())
                .endDate(request.endDate())
                .defaultPeople(request.defaultPeople())
                .notes(request.notes())
                .kind(request.kind() == null ? com.provision.entity.TripKind.HIKE : request.kind())
                .days(new java.util.LinkedHashSet<>())
                .build();

        trip = tripRepository.save(trip);

        // Автоматически создаём дни
        LocalDate currentDate = request.startDate();
        while (!currentDate.isAfter(request.endDate())) {
            TripDay day = TripDay.builder()
                    .trip(trip)
                    .dayDate(currentDate)
                    .meals(new java.util.LinkedHashSet<>())
                    .build();
            trip.getDays().add(day);
            currentDate = currentDate.plusDays(1);
        }

        trip = tripRepository.save(trip);
        log.info("Created trip: {} for user: {}", trip.getName(), user.getEmail());
        return toResponse(trip);
    }

    @Transactional
    public TripResponse updateTrip(Long tripId, TripRequest request, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        LocalDate newStart = request.startDate();
        LocalDate newEnd = request.endDate();
        if (newEnd.isBefore(newStart)) {
            throw new IllegalArgumentException("endDate must not be before startDate");
        }

        boolean peopleChanged = !java.util.Objects.equals(trip.getDefaultPeople(), request.defaultPeople());
        trip.setName(request.name());
        trip.setDefaultPeople(request.defaultPeople());
        trip.setNotes(request.notes());

        // Fix-2 (список 26.10, п.1): смена дат разрешена. Стирание — ЧАСТИЧНОЕ:
        // удаляются только дни, ушедшие за новые границы (вместе с приёмами —
        // orphanRemoval, и ручными позициями дня — FK ON DELETE CASCADE, V22).
        // Пересекающиеся дни сохраняют план полностью; недостающие даты добавляются.
        // Ранее: throw new IllegalArgumentException("Cannot change trip dates...").
        boolean datesChanged = !trip.getStartDate().equals(newStart) || !trip.getEndDate().equals(newEnd);
        if (datesChanged) {
            trip.getDays().removeIf(d -> d.getDayDate().isBefore(newStart) || d.getDayDate().isAfter(newEnd));

            java.util.Set<LocalDate> existingDates = new java.util.HashSet<>();
            for (TripDay d : trip.getDays()) {
                existingDates.add(d.getDayDate());
            }
            LocalDate cursor = newStart;
            while (!cursor.isAfter(newEnd)) {
                if (!existingDates.contains(cursor)) {
                    TripDay day = TripDay.builder()
                            .trip(trip)
                            .dayDate(cursor)
                            .meals(new java.util.LinkedHashSet<>())
                            .build();
                    trip.getDays().add(day);
                }
                cursor = cursor.plusDays(1);
            }
            trip.setStartDate(newStart);
            trip.setEndDate(newEnd);
        }

        // k1681: смена дат/числа людей пересчитывает закупку — оба утверждения
        // перестают быть верными. Смена только названия/заметок их не снимает.
        if (datesChanged || peopleChanged) {
            trip.setMenuApprovedAt(null);
            trip.setShoppingApprovedAt(null);
        }
        trip = tripRepository.save(trip);
        log.info("Updated trip: {} (datesChanged={}, peopleChanged={})", trip.getName(), datesChanged, peopleChanged);
        return toResponse(trip);
    }

    /**
     * trip-workflow-redesign п.2: toggle утверждения меню этапа ① (owner-only).
     * Утвердить ↔ снять; оптимистичная блокировка — общий {@code @Version} (V34),
     * конфликт маппится GlobalExceptionHandler в 409 CONCURRENT_MODIFICATION.
     */
    @Transactional
    public TripResponse toggleMenuApproval(Long tripId, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        boolean approved = trip.getMenuApprovedAt() == null;
        trip.setMenuApprovedAt(approved ? java.time.LocalDateTime.now() : null);
        trip = tripRepository.save(trip);
        log.info("Menu approval toggled for trip {}: {}", tripId, approved);
        return toResponse(trip);
    }

    /**
     * B3 (#9): toggle подтверждения закупки этапа ③ (owner-only), по образцу
     * {@link #toggleMenuApproval}. Закупку НЕЛЬЗЯ подтвердить, пока не утверждено
     * меню: список покупок собирается из меню, и подтверждать его до согласования
     * состава бессмысленно. Нарушение — 409 через {@link ConflictException}.
     */
    @Transactional
    public TripResponse toggleShoppingApproval(Long tripId, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        if (trip.getShoppingApprovedAt() == null && trip.getMenuApprovedAt() == null) {
            throw new ConflictException("Cannot approve shopping before the menu is approved");
        }
        boolean approved = trip.getShoppingApprovedAt() == null;
        trip.setShoppingApprovedAt(approved ? java.time.LocalDateTime.now() : null);
        trip = tripRepository.save(trip);
        log.info("Shopping approval toggled for trip {}: {}", tripId, approved);
        return toResponse(trip);
    }

    /**
     * k1679 (10.12.2026): «общая сумма чека» (₽) — сохранённый факт похода.
     * Главнее построчных price-overrides: в расчётах она заменяет сумму по
     * позициям, а сами оверрайды остаются детализацией (не суммируются).
     * Очистка — {@link #clearChecksGrandTotal} (DELETE, не null-PUT); k1722:
     * {@code 0} в PUT означает то же снятие, что и DELETE.
     */
    @Transactional
    public void setChecksGrandTotal(Long tripId, java.math.BigDecimal amount, Long userId) {
        // Владение — отдельным чтением; сама запись — массовым UPDATE без бампа
        // @Version похода (k1651: иначе офлайн-очередь конфликтует с каналом
        // «взято», который пишет версию похода вне очереди).
        tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        // k1722: 0 = снять общую сумму (паритет с DELETE); отрицательное
        // отклоняет валидация ChecksGrandTotalRequest (@DecimalMin 0).
        if (amount.signum() == 0) {
            tripRepository.clearChecksGrandTotal(tripId);
            log.info("Checks grand total cleared for trip {} (PUT 0)", tripId);
            return;
        }
        tripRepository.updateChecksGrandTotal(tripId, amount);
        log.info("Checks grand total set for trip {}: {}", tripId, amount);
    }

    /** k1679: снять общую сумму — расчёт снова идёт по позициям (DELETE 204). */
    @Transactional
    public void clearChecksGrandTotal(Long tripId, Long userId) {
        tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
        // Симметрично setChecksGrandTotal: без бампа версии похода (k1651).
        tripRepository.clearChecksGrandTotal(tripId);
        log.info("Checks grand total cleared for trip {}", tripId);
    }

    @Transactional
    public void deleteTrip(Long tripId, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        tripRepository.deleteById(tripId);
        log.info("Deleted trip: {}", trip.getName());
    }

    @Transactional
    public TripDayResponse updateDay(Long tripId, Long dayId, TripDayUpdateRequest request, Long userId) {
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        TripDay day = trip.getDays().stream()
                .filter(d -> d.getId().equals(dayId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Day not found"));

        Object oldPeople = day.getPeopleOverride();
        day.setPeopleOverride(request.peopleOverride());
        tripDayRepository.save(day);
        // B2 (#8): смена числа людей по дню пересчитывает порции и закупку —
        // утверждение меню снимается так же, как при правке состава/продуктов.
        // k1702: повтор того же числа (ретрай/реплей) не изменение — флаги не трогаем.
        if (!java.util.Objects.equals(oldPeople, day.getPeopleOverride())) {
            trip.setMenuApprovedAt(null);
            trip.setShoppingApprovedAt(null); // k1681: закупка зависит от состава меню
            tripRepository.save(trip);
        }

        return toDayResponse(day);
    }

    /**
     * Одиночное добавление блюда (прежний контракт {@code POST .../meals}).
     *
     * <p>k1691: не отдельная ветка логики — это пачка из одного id. Проверки владельца,
     * дня, trip-scope рецепта, V20-снепшот и сброс утверждений живут в
     * {@link #addMealsBatch} в одном месте (ADR 19).</p>
     */
    @Transactional
    public TripMealResponse addMeal(Long tripId, Long dayId, TripMealRequest request, Long userId) {
        List<TripMealResponse> added = addMealsBatch(tripId, dayId,
                new TripMealsBatchRequest(request.mealType(), List.of(request.recipeId()),
                        request.peopleOverride()),
                userId);
        return added.get(0);
    }

    /**
     * k1691 (11.12.2026): пакетная засылка блюд в приём — всё или ничего (ADR 19).
     *
     * <p>Один {@code @Transactional} на всю пачку: любая ошибка (нет похода — включая
     * чужой, нет дня, рецепт не найден, рецепт чужого trip-scope, дубли в пачке)
     * бросается ДО создания блюд, поэтому пачка откатывается целиком и частичного
     * успеха не бывает. {@code sortOrder} идёт последовательно от текущего максимума
     * дня — иначе все блюда пачки встали бы в одну позицию. Сами блюда попадают
     * в коллекцию дня (cascade), а не сохраняются в обход неё.</p>
     *
     * <p>Без собственного {@code @Transactional}: аннотация внешнего {@link #addMeal}
     * уже держит транзакцию, а двойная зона здесь дала бы две границы отката.</p>
     *
     * @return DTO созданных блюд в порядке {@code recipeIds}
     */
    public List<TripMealResponse> addMealsBatch(Long tripId, Long dayId, TripMealsBatchRequest request, Long userId) {
        List<Long> requested = request.recipeIds();
        if (requested == null || requested.isEmpty()) {
            throw new IllegalArgumentException("recipeIds must not be empty");
        }
        if (requested.size() > MAX_MEALS_PER_BATCH) {
            throw new IllegalArgumentException(
                    "cannot add more than " + MAX_MEALS_PER_BATCH + " meals at once");
        }
        Set<Long> seen = new HashSet<>();
        for (Long recipeId : requested) {
            if (recipeId == null || !seen.add(recipeId)) {
                throw new IllegalArgumentException("Duplicate recipe in batch: " + recipeId);
            }
        }

        // Владение — findByIdWithDaysAndMeals с фильтром по userId: чужой поход = 404 (IDOR).
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        TripDay day = trip.getDays().stream()
                .filter(d -> d.getId().equals(dayId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Day not found"));

        // Все рецепты проверяются до первой записи: ошибка в любом id откатывает всю пачку.
        List<Recipe> recipes = new ArrayList<>(requested.size());
        for (Long recipeId : requested) {
            Recipe recipe = recipeRepository.findById(recipeId)
                    .orElseThrow(() -> new NotFoundException("Recipe not found"));
            // Trip-scoped рецепт ЧУЖОГО похода для этого похода не существует (привязка V20).
            if (recipe.getTripId() != null && !recipe.getTripId().equals(tripId)) {
                throw new NotFoundException("Recipe not found");
            }
            recipes.add(recipe);
        }

        int nextSortOrder = day.getMeals().stream()
                .map(TripMeal::getSortOrder)
                .filter(Objects::nonNull)
                .max(Integer::compare)
                .map(max -> max + 1)
                .orElse(0);

        List<TripMeal> meals = new ArrayList<>(recipes.size());
        for (Recipe recipe : recipes) {
            // V20: поход работает со снепшотом блюда, а не с глобальным справочником —
            // правки/удаления каталога и цен больше не затрагивают спланированный поход.
            Recipe scoped = snapshotService.snapshotRecipeForTrip(trip, recipe);
            TripMeal meal = TripMeal.builder()
                    .tripDay(day)
                    .mealType(request.mealType())
                    .recipe(scoped)
                    .peopleOverride(request.peopleOverride())
                    .sortOrder(nextSortOrder++)
                    .build();
            day.getMeals().add(meal);
            meals.add(meal);
        }
        // k1691 (хвост среза 4, 11.12.2026): id блюда выдаёт INSERT (IDENTITY), поэтому
        // ДО записи meal.getId() ещё null и ответ уходил с "id": null.
        // Коллекционный flush пишет новые блюда JDBC-пачкой и generated keys НЕ
        // возвращает (стенд + TripServiceBatchIntegrationTest дают id=null), поэтому
        // каждая строка пишется явно и флашится — id есть ДО маппинга в DTO.
        // Граница транзакции и отката не двигается: та же одна транзакция метода,
        // просто с явной точкой записи перед сборкой ответа.
        // Порядок ответа = порядок recipeIds (список meals собран в том же порядке).
        tripDayRepository.save(day);
        for (TripMeal meal : meals) {
            tripMealRepository.saveAndFlush(meal);
        }
        List<TripMealResponse> added = meals.stream()
                .map(this::toMealResponse)
                .toList();

        // B2: любая мутация состава меню снимает утверждение меню; k1681 — и закупку
        // (она зависит от состава меню).
        trip.setMenuApprovedAt(null);
        trip.setShoppingApprovedAt(null);
        tripRepository.save(trip);
        log.info("Added {} meal(s) to trip {} day {} for user {}: {}",
                added.size(), trip.getName(), dayId, userId, requested);
        return added;
    }

    @Transactional
    public TripMealResponse updateMeal(Long tripId, Long dayId, Long mealId, TripMealRequest request, Long userId) {
        // IDOR-защита: блюдо ищем только внутри загруженного похода текущего пользователя,
        // а не через трип-агностичный tripMealRepository.findById(mealId).
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        TripMeal meal = findOwnedMeal(trip, dayId, mealId);

        Object oldMealType = meal.getMealType();
        Long oldRecipeId = meal.getRecipe() != null ? meal.getRecipe().getId() : null;
        Object oldPeople = meal.getPeopleOverride();
        Object oldSort = meal.getSortOrder();

        Recipe recipe = recipeRepository.findById(request.recipeId())
                .orElseThrow(() -> new NotFoundException("Recipe not found"));

        // Trip-scoped рецепт ЧУЖОГО похода для этого похода не существует (привязка V20).
        if (recipe.getTripId() != null && !recipe.getTripId().equals(tripId)) {
            throw new NotFoundException("Recipe not found");
        }

        // V20: как и addMeal — приём всегда указывает на trip-снепшот рецепта.
        // Без этого редактирование приёма (смена people/блюда из пикера) возвращало
        // meal на ГЛОБАЛЬНЫЙ каталог: изоляция похода ломалась, а правки состава
        // (привязаны к снепшот-рецепту) молча переставали применяться.
        recipe = snapshotService.snapshotRecipeForTrip(trip, recipe);

        meal.setMealType(request.mealType());
        meal.setRecipe(recipe);
        meal.setPeopleOverride(request.peopleOverride());
        meal.setSortOrder(request.sortOrder());

        meal = tripMealRepository.save(meal);
        // B2: мутация состава меню снимает утверждение меню.
        // k1702: только при реальной разнице полей — реплей того же PUT не правка.
        boolean mealChanged = !java.util.Objects.equals(oldMealType, meal.getMealType())
                || !java.util.Objects.equals(oldRecipeId, meal.getRecipe() != null ? meal.getRecipe().getId() : null)
                || !java.util.Objects.equals(oldPeople, meal.getPeopleOverride())
                || !java.util.Objects.equals(oldSort, meal.getSortOrder());
        if (mealChanged) {
            trip.setMenuApprovedAt(null);
            trip.setShoppingApprovedAt(null); // k1681: закупка зависит от состава меню
            tripRepository.save(trip);
        }
        return toMealResponse(meal);
    }

    @Transactional
    public void deleteMeal(Long tripId, Long dayId, Long mealId, Long userId) {
        // IDOR-защита: удаляем блюдо из коллекции дня (orphanRemoval=true),
        // а не через tripMealRepository.deleteById(mealId) без проверки принадлежности.
        Trip trip = tripRepository.findByIdWithDaysAndMeals(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));

        TripMeal meal = findOwnedMeal(trip, dayId, mealId);
        TripDay day = meal.getTripDay();
        day.getMeals().remove(meal);
        // B2: мутация состава меню снимает утверждение меню.
        trip.setMenuApprovedAt(null);
        trip.setShoppingApprovedAt(null); // k1681: закупка зависит от состава меню
        tripRepository.save(trip);
        log.info("Deleted meal {} from day {} of trip {}", mealId, dayId, tripId);
    }

    /**
     * Возвращает блюдо, гарантируя, что оно принадлежит дню dayId внутри данного trip
     * (принадлежность trips уже проверена запросом findByIdWithDaysAndMeals с фильтром по userId).
     */
    private TripMeal findOwnedMeal(Trip trip, Long dayId, Long mealId) {
        return trip.getDays().stream()
                .filter(d -> d.getId().equals(dayId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Day not found in this trip"))
                .getMeals().stream()
                .filter(m -> m.getId().equals(mealId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Meal not found in this day/trip"));
    }

    private TripResponse toResponse(Trip trip) {
        return toResponse(trip, null);
    }

    private TripResponse toResponse(Trip trip, TripProgressResponse progress) {
        List<TripDayResponse> days = trip.getDays().stream()
                .map(this::toDayResponse)
                .toList();

        return new TripResponse(
                trip.getId(),
                trip.getName(),
                trip.getStartDate(),
                trip.getEndDate(),
                trip.getDefaultPeople(),
                trip.getNotes(),
                trip.getKind(),
                trip.getMenuApprovedAt() != null,
                // B3 (#9): закупка подтверждается отдельно от меню
                trip.getShoppingApprovedAt() != null,
                // k1679: общая сумма чека (главнее построчных), null = по позициям
                trip.getChecksGrandTotal(),
                trip.getCreatedAt(),
                days,
                progress
        );
    }

    private TripDayResponse toDayResponse(TripDay day) {
        List<TripMealResponse> meals = day.getMeals().stream()
                .map(this::toMealResponse)
                .toList();

        return new TripDayResponse(
                day.getId(),
                day.getDayDate(),
                day.getPeopleOverride(),
                meals
        );
    }

    private TripMealResponse toMealResponse(TripMeal meal) {
        Long tripId = meal.getTripDay().getTrip().getId();
        // Плашка «изменено»: у приёма есть правки состава (замены/исключения/добавки).
        boolean edited = !substitutionRepository
                .findByTripIdAndRecipeId(tripId, meal.getRecipe().getId()).isEmpty();
        return new TripMealResponse(
                meal.getId(),
                meal.getMealType(),
                meal.getRecipe().getId(),
                meal.getRecipe().getName(),
                meal.getPeopleOverride(),
                meal.getSortOrder(),
                edited
        );
    }
}
