package com.provision.dto.trip;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import com.provision.entity.TripKind;

import java.time.LocalDate;

public record TripRequest(
    @NotBlank @Size(min = 1, max = 255)
    String name,
    
    @NotNull
    LocalDate startDate,
    
    @NotNull
    LocalDate endDate,
    
    @NotNull @Min(1)
    Integer defaultPeople,
    
    @Size(max = 2000)
    String notes,

    /** k1672: null = HIKE (обычный поход). */
    TripKind kind
) {
    /** Совместимость: старые вызовы без kind (тесты, внутренние) читаются как HIKE. */
    public TripRequest(String name, LocalDate startDate, LocalDate endDate, Integer defaultPeople, String notes) {
        this(name, startDate, endDate, defaultPeople, notes, null);
    }
}
