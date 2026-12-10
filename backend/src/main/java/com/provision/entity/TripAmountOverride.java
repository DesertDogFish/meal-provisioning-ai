package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * k1681: оверрайд рассчитанного количества продукта в закупке похода («правка
 * количества» в ②). Хранит только то, что человек изменил руками; расчёт остаётся
 * в derived-конвейере клиента. Сброс — удаление строки.
 */
@Entity
@Table(name = "trip_amount_overrides", uniqueConstraints = {
    @UniqueConstraint(name = "uq_trip_amount_overrides_trip_ingredient",
        columnNames = {"trip_id", "ingredient_id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TripAmountOverride {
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

    /** Количество в единицах продукта (не в базовых г/мл). */
    @Column(nullable = false, precision = 12, scale = 3)
    private BigDecimal amount;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
