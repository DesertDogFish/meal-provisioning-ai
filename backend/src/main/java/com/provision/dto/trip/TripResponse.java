package com.provision.dto.trip;

import com.provision.entity.TripKind;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record TripResponse(
    Long id,
    String name,
    LocalDate startDate,
    LocalDate endDate,
    Integer defaultPeople,
    String notes,
    /** k1672: тип события; старые походы - HIKE. */
    TripKind kind,
    /**
     * trip-workflow-redesign п.2: меню этапа ① утверждено владельцем похода.
     * Контракт mock↔real (п.3): поле присутствует во всех ответах TripResponse.
     */
    Boolean menuApproved,
    /**
     * B3 (#9): закупка этапа ③ подтверждена владельцем похода отдельно от меню.
     * Контракт mock↔real: поле присутствует во всех ответах TripResponse.
     */
    Boolean shoppingApproved,
    /**
     * k1679: «общая сумма чека» (₽) — главнее построчных чеков; null = считаем
     * по позициям. Поле присутствует во всех ответах TripResponse.
     */
    java.math.BigDecimal checksGrandTotal,
    LocalDateTime createdAt,
    List<TripDayResponse> days,
    /**
     * План cleanup-п.8 (вариант A): прогресс карточки — заполняется ТОЛЬКО в
     * списке GET /trips (TripProgressService); в одиночных ответах — null.
     */
    TripProgressResponse progress
) {}
