package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Задача recipe-ingredient-resolution, подзадача 3 (V42).
 *
 * Кэш сопоставления внешнего названия ингредиента на наш продукт. Главная задача —
 * не дать появиться дублям-близнецам («Молоко» / «молоко 3%») и сделать повторный
 * разбор того же имени мгновенным.
 *
 * <b>Почему `source` в ключе.</b> Одно и то же слово из разных источников может
 * значить разное, поэтому уникальность — по паре (source, name_norm), а не глобально.
 */
@Entity
@Table(name = "ingredient_mapping",
        uniqueConstraints = @UniqueConstraint(
                name = "uniq_ingredient_mapping_source_name",
                columnNames = {"source", "name_norm"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class IngredientMapping {

    /** Откуда пришло внешнее имя. */
    public enum Source {
        /** строка рецепта, разобранная парсером */
        RECIPE_TEXT,
        /** импорт из JSON-LD */
        IMPORT_JSONLD,
        /** импорт из CSV/Excel */
        IMPORT_CSV,
        /** решение человека на экране «Разобрать» */
        MANUAL
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private Source source;

    /** Имя «как написали» — показываем человеку. */
    @Column(name = "external_name", nullable = false, length = 255)
    private String externalName;

    /** Нормализованное имя — ключ поиска. */
    @Column(name = "name_norm", nullable = false, length = 255)
    private String nameNorm;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ingredient_id", nullable = false)
    private Ingredient ingredient;

    /** Уверенность 0..1; 1.00 для точного совпадения и ручных подтверждений. */
    @Column(nullable = false, precision = 3, scale = 2)
    @Builder.Default
    private BigDecimal confidence = BigDecimal.ONE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (confidence == null) confidence = BigDecimal.ONE;
    }
}
