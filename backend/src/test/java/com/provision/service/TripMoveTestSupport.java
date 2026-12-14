package com.provision.service;

import com.provision.entity.Trip;
import com.provision.entity.TripDay;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashSet;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Общая основа unit-тестов переноса позиций меню и закупки: поход на два дня
 * и проверка «перенос снимает утверждения».
 */
abstract class TripMoveTestSupport {

    protected static final Long TRIP_ID = 1L;
    protected static final Long USER_ID = 7L;
    protected static final Long DAY_1 = 5L;
    protected static final Long DAY_2 = 6L;

    protected Trip trip;
    protected TripDay day1;
    protected TripDay day2;

    protected void initTripDays() {
        trip = new Trip();
        trip.setId(TRIP_ID);
        trip.setName("Поход");
        trip.setStartDate(LocalDate.parse("2026-06-01"));
        trip.setEndDate(LocalDate.parse("2026-06-02"));
        trip.setDefaultPeople(2);
        day1 = day(DAY_1, "2026-06-01");
        day2 = day(DAY_2, "2026-06-02");
    }

    /** Перенос снимает утверждения меню и закупки. */
    protected void assertMoveRevokesApprovals(Runnable move) {
        trip.setMenuApprovedAt(LocalDateTime.parse("2026-05-01T10:00:00"));
        trip.setShoppingApprovedAt(LocalDateTime.parse("2026-05-02T10:00:00"));

        move.run();

        assertThat(trip.getMenuApprovedAt()).isNull();
        assertThat(trip.getShoppingApprovedAt()).isNull();
    }

    protected TripDay day(Long id, String date) {
        TripDay day = new TripDay();
        day.setId(id);
        day.setTrip(trip);
        day.setDayDate(LocalDate.parse(date));
        day.setMeals(new LinkedHashSet<>());
        return day;
    }
}
