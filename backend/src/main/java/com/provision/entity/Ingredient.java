package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "ingredients")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Ingredient {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, length = 64)
    private String code;

    @Column(nullable = false, length = 255)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private UnitOfMeasure unit;

    @Column(name = "name_norm", nullable = false, length = 255)
    private String nameNorm;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id", nullable = false)
    private ProductCategory category;

    @Column(name = "kcal_per_100g", precision = 10, scale = 2)
    private BigDecimal kcalPer100g;

    @Column(name = "piece_weight_g", precision = 10, scale = 2)
    private BigDecimal pieceWeightG;

    @Column(name = "pack_size", precision = 14, scale = 3)
    private BigDecimal packSize;

    @Column(name = "round_to_packs", nullable = false)
    @Builder.Default
    private Boolean roundToPacks = false;

    /**
     * «Софт-привязка» к позиции справочника ЕМИСС — код классификатора (например «105» =
     * «Фарш мясной, кг»). Внешнего ключа нет: продукт не ломается, если справочник ещё не
     * загружен. {@code null} — цена ведётся вручную.
     */
    @Column(name = "emis_code", length = 16)
    private String emisCode;

    /**
     * Коэффициент фасовки на привязке («наш продукт = N упаковок ЕМИСС»).
     * {@code null}/1 — цена переносится 1:1; при синхронизации цена позиции ЕМИСС
     * умножается на коэффициент перед записью в {@code ingredient_prices}.
     */
    @Column(name = "emis_factor", precision = 10, scale = 3)
    private BigDecimal emisFactor;

    /** Картинка продукта: http(s)-ссылка; {@code null} — без картинки. */
    @Column(name = "image_url", length = 2048)
    private String imageUrl;

    /** {@code null} = глобальный справочник; иначе копия продукта для похода. */
    @Column(name = "trip_id")
    private Long tripId;

    /** Ссылка на исходный продукт справочника (ON DELETE SET NULL на уровне БД). */
    @Column(name = "snapshot_of")
    private Long snapshotOf;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /**
     * Soft-delete: строка остаётся для tombstone в /catalog/changes,
     * {@link SQLRestriction} скрывает её из JPA.
     */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
        updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
