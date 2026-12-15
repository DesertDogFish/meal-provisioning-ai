package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashSet;
import java.util.Set;

import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;

@Entity
@Table(name = "trips")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Trip {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    @Column(name = "default_people", nullable = false)
    private Integer defaultPeople;

    /** Поход или домашняя неделя; в БД NOT NULL DEFAULT 'HIKE'. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TripKind kind = TripKind.HIKE;

    @Column(columnDefinition = "TEXT")
    private String notes;

    /**
     * Момент утверждения меню этапа ① ({@code null} = не утверждено).
     * Toggle-мутация POST /api/v1/trips/{id}/menu-approval, owner-only.
     */
    @Column(name = "menu_approved_at")
    private LocalDateTime menuApprovedAt;

    /**
     * Момент подтверждения закупки этапа ③ ({@code null} = не подтверждена).
     * Отдельно от меню: утвердить меню не значит согласиться с закупкой.
     * Toggle-мутация POST /api/v1/trips/{id}/shopping-approval, owner-only.
     */
    @Column(name = "shopping_approved_at")
    private LocalDateTime shoppingApprovedAt;

    /**
     * «Общая сумма чека» (₽) — сохранённый факт похода. Если задана, она ГЛАВНЕЕ
     * построчных price-overrides (те остаются детализацией и не суммируются с ней);
     * {@code null} = режима общей суммы нет. PUT/DELETE /api/v1/trips/{id}/checks-grand,
     * owner-only.
     */
    @Column(name = "checks_grand_total", precision = 14, scale = 2)
    private BigDecimal checksGrandTotal;

    @OneToMany(mappedBy = "trip", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("dayDate ASC")
    @Builder.Default
    private Set<TripDay> days = new LinkedHashSet<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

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
