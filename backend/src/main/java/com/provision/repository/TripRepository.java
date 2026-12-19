package com.provision.repository;

import com.provision.entity.Trip;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.List;

@Repository
public interface TripRepository extends JpaRepository<Trip, Long> {

    /** (P1, ревью офлайн-экранов): общая сумма чека — самостоятельный
     * скаляр, ему не нужен optimistic-lock версии ПОХОДА. Массовое обновление
     * не бампает {@code @Version}, поэтому правка суммы из офлайн-очереди не
     * конфликтует с каналом «взято» (checklist-bought), который версию похода
     * пишет вне очереди. Владение проверяется отдельным чтением в сервисе. */
    @Modifying
    @Query("UPDATE Trip t SET t.checksGrandTotal = :amount WHERE t.id = :tripId")
    int updateChecksGrandTotal(@Param("tripId") Long tripId, @Param("amount") BigDecimal amount);

    @Modifying
    @Query("UPDATE Trip t SET t.checksGrandTotal = NULL WHERE t.id = :tripId")
    int clearChecksGrandTotal(@Param("tripId") Long tripId);

    /** снятие утверждения закупки при правке состава — тоже без бампа
     * версии похода (тем же способом, что и сумма чека). */
    @Modifying
    @Query("UPDATE Trip t SET t.shoppingApprovedAt = NULL WHERE t.id = :tripId AND t.shoppingApprovedAt IS NOT NULL")
    int clearShoppingApproval(@Param("tripId") Long tripId);

    /** правка состава через SubstitutionService меняет и меню, и закупку.
     * Оба утверждения снимаются одним UPDATE и без бампа {@code @Version} похода
     * (тот же приём и причина, что у {@link #clearShoppingApproval}). */
    @Modifying
    @Query("UPDATE Trip t SET t.menuApprovedAt = NULL, t.shoppingApprovedAt = NULL "
            + "WHERE t.id = :tripId AND (t.menuApprovedAt IS NOT NULL OR t.shoppingApprovedAt IS NOT NULL)")
    int clearApprovals(@Param("tripId") Long tripId);

    @Query("SELECT t FROM Trip t WHERE t.user.id = :userId ORDER BY t.startDate DESC")
    List<Trip> findByUserId(@Param("userId") Long userId);

    /** Батч для списка походов ({@code TripService.getUserTrips}): все дни одним запросом.
     * Два плоских запроса вместо fetch-join'ов - иначе декартово раздувание строк
     * и потеря порядка {@code startDate DESC} основного запроса. */
    @Query("SELECT d FROM TripDay d WHERE d.trip.id IN :tripIds")
    List<com.provision.entity.TripDay> findDaysByTripIds(@Param("tripIds") List<Long> tripIds);

    /** Вторая половина батча: блюда с рецептами по дням из {@link #findDaysByTripIds}. */
    @Query("SELECT m FROM TripMeal m JOIN FETCH m.recipe WHERE m.tripDay.id IN :dayIds")
    List<com.provision.entity.TripMeal> findMealsWithRecipesByDayIds(@Param("dayIds") List<Long> dayIds);

    @Query("SELECT t FROM Trip t LEFT JOIN FETCH t.days WHERE t.id = :id AND t.user.id = :userId")
    java.util.Optional<Trip> findByIdAndUserId(@Param("id") Long id, @Param("userId") Long userId);
    @Query("SELECT t FROM Trip t LEFT JOIN FETCH t.days td LEFT JOIN FETCH td.meals tm LEFT JOIN FETCH tm.recipe WHERE t.id = :id AND t.user.id = :userId")
    java.util.Optional<Trip> findByIdWithDaysAndMeals(@Param("id") Long id, @Param("userId") Long userId);

    /** (P1): инкремент версии похода БЕЗ записи остальных колонок.
     * Legacy-каналы «взято»/«фактическое количество» раньше делали
     * {@code trip.setVersion(+1)} на managed-сущности: Hibernate писал UPDATE
     * всей строки (включая устаревшую на момент чтения сумму чека) и затирал
     * результат офлайн-правки, а иногда ловил 409. Теперь меняется только версия. */
    @Modifying
    @Query("UPDATE Trip t SET t.version = COALESCE(t.version, 0) + 1, t.updatedAt = CURRENT_TIMESTAMP WHERE t.id = :tripId")
    int bumpVersion(@Param("tripId") Long tripId);

    @Modifying
    @Query("UPDATE Trip t SET t.version = COALESCE(t.version, 0) + 1, t.updatedAt = CURRENT_TIMESTAMP "
            + "WHERE t.id = :tripId AND COALESCE(t.version, 0) = :expected")
    int bumpVersionExpected(@Param("tripId") Long tripId, @Param("expected") Long expected);

}
