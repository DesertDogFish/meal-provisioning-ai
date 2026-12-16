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
    /** Тип события; старые походы — HIKE. */
    TripKind kind,
    /** Меню этапа ① утверждено; поле есть во всех ответах. */
    Boolean menuApproved,
    /** Закупка этапа ③ подтверждена; поле есть во всех ответах. */
    Boolean shoppingApproved,
    /** Общая сумма чека; главнее построчных, null — считаем по позициям. */
    java.math.BigDecimal checksGrandTotal,
    LocalDateTime createdAt,
    List<TripDayResponse> days,
    /** Прогресс карточки: заполняется только в списке GET /trips, иначе null. */
    TripProgressResponse progress
) {}
