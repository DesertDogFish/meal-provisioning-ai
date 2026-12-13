package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * k1697: решение админа по названию из разбора.
 *
 * <p>Почему не {@link IngredientMapping}: решение «отклонить» или «отложить» не
 * связывает имя с продуктом, а у {@code ingredient_mapping.ingredient_id} стоит
 * NOT NULL. Отклонение, записанное в кэш маппинга, на следующем прогоне стало бы
 * RESOLVED и применилось бы молча — ровно то, что запрещено ADR.</p>
 *
 * <p>Уникальность пары (name_norm, decision): у одного названия могут быть и
 * «отложено», и отклонение одновременно; одно решение не затирает другое.</p>
 *
 * <p>k2484: «по вкусу» больше не отдельное состояние (количество 0, продукт
 * присутствует). Константа {@link Decision#TASTE} осталась только для чтения
 * старых строк БД и клиенту не отдаётся.</p>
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
         * Устарело (k2484): «по вкусу» = количество 0, продукт присутствует, отдельного
         * состояния нет. Значение нужно только чтобы прочитать старые строки БД;
         * новые не пишутся, PUT его отклоняет, клиенту оно не отдаётся.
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
