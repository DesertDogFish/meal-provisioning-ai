package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Серверный факт количества в чеклисте: человеческие (amount, unit), ключ (trip, ingredient);
 * не привязан к штампу потребности и переживает пересчёт. {@code @Version} — оптимистичная блокировка.
 */
@Entity
@Table(name = "trip_checklist_actual_qty",
        uniqueConstraints = @UniqueConstraint(columnNames = {"trip_id", "ingredient_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TripChecklistActualQty {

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

    @Column(nullable = false, precision = 14, scale = 3)
    private BigDecimal amount;

    /** Человеческая единица ввода: 'г' | 'кг' | 'мл' | 'л' | 'шт' | 'уп'. */
    @Column(nullable = false, length = 16)
    private String unit;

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
