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

    /** k1672: поход или домашняя неделя; в БД NOT NULL DEFAULT 'HIKE'. */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TripKind kind = TripKind.HIKE;

    @Column(columnDefinition = "TEXT")
    private String notes;

    /**
     * trip-workflow-redesign п.2: момент утверждения меню этапа ① (null = не
     * утверждено). Toggle-мутация POST /api/v1/trips/{id}/menu-approval, owner-only.
     */
    @Column(name = "menu_approved_at")
    private LocalDateTime menuApprovedAt;

    /**
     * B3 (#9): момент подтверждения закупки этапа ③ (null = не подтверждена).
     * Отдельно от меню: утвердить меню не значит согласиться с закупкой.
     * Toggle-мутация POST /api/v1/trips/{id}/shopping-approval, owner-only.
     * Хранение — trips.shopping_approved_at (V40), по образцу menu_approved_at.
     */
    @Column(name = "shopping_approved_at")
    private LocalDateTime shoppingApprovedAt;

    /**
     * k1679 (10.12.2026): «общая сумма чека» (₽) — сохранённый факт похода.
     * Если задана, она ГЛАВНЕЕ построчных price-overrides (те остаются
     * детализацией и не суммируются с ней); null = режима общей суммы нет.
     * PUT/DELETE /api/v1/trips/{id}/checks-grand, owner-only.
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
