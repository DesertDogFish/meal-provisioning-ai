package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Решение админа по названию из разбора; уникальность — (name_norm, decision).
 * Не {@link IngredientMapping}: решение не связывает имя с продуктом.
 */
@Entity
@Table(name = "ingredient_resolution_decision",
        uniqueConstraints = @UniqueConstraint(
                name = "uniq_resolution_decision_name_decision",
                columnNames = {"name_norm", "decision"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ResolutionDecision {

    /** Что админ решил по названию. */
    public enum Decision {
        /** не предлагать связь снова, пока не вернут в работу */
        REJECTED,
        /** отложено до ручного возврата */
        DEFERRED,
        /**
         * Устарело: «по вкусу» = amount 0. Читается для старых строк, новые не пишутся.
         *
         * @deprecated используйте обычную строку с amount = 0
         */
        @Deprecated
        TASTE
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Нормализованное название — ключ разбора. */
    @Column(name = "name_norm", nullable = false, length = 255)
    private String nameNorm;

    /** Название «как в рецепте» — показываем человеку. */
    @Column(name = "external_name", nullable = false, length = 255)
    private String externalName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Decision decision;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
