package com.provision.dto.trip;

import java.math.BigDecimal;

/**
 * Прогресс карточки похода для списка GET /trips; формулы совпадают с deriveTripView.
 * stage ∈ {menu, shopping, checks}; клиент уточняет shopping → store по отметкам «взято».
 */
public record TripProgressResponse(
    /** menu | shopping | checks (клиент уточняет shopping → store) */
    String stage,
    /** число приёмов пищи во всех днях */
    Integer meals,
    /** позиций закупки после исключений (= знаменатель этапов ②③④) */
    Integer checklistTotal,
    /** позиций с введённым чеком (факт-ценой) */
    Integer facts,
    /** сколько фактов нужно (инвариант клиента: == checklistTotal) */
    Integer factsTotal,
    /** итог закупки с фактами и исключениями (shoppingTotalFinal-семантика) */
    BigDecimal totalCost,
    /** totalCost / реальное число людей (среднее по дням с peopleOverride) */
    BigDecimal costPerPerson
) {}
