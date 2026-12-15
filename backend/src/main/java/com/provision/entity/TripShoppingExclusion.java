package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Мягкое исключение продукта из расчёта закупки похода (без удаления).
 * {@code dayDate == null} — исключение на весь поход; конкретная дата — только на этот
 * день. Уникальность держат partial-индексы, а не {@code @UniqueConstraint}: пара
 * (trip, ingredient) сама по себе не уникальна.
 */
@Entity
@Table(name = "trip_shopping_exclusions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TripShoppingExclusion {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "ingredient_id", nullable = false)
    private Ingredient ingredient;

    /** {@code null} = на весь поход; иначе — исключение конкретного дня. */
    @Column(name = "day_date")
    private LocalDate dayDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
