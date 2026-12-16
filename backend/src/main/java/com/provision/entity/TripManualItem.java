package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** Ручная позиция закупки: к дню ({@code day != null}) или ко всему походу; количество — абсолют в единицах продукта. */
@Entity
@Table(name = "trip_manual_items")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TripManualItem {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    /** null = позиция на весь поход. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "day_id")
    private TripDay day;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ingredient_id", nullable = false)
    private Ingredient ingredient;

    @Column(nullable = false, precision = 14, scale = 3)
    private BigDecimal amount;

    @Column(length = 255)
    private String note;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    /** Явный порядок перетаскивания; {@code null} — не переставляли (порядок по id/created_at). */
    @Column(name = "position")
    private Integer position;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
