package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Синоним продукта для импорта: «гречка» → позиция справочника, которую не сводит матчинг по name_norm. */
@Entity
@Table(name = "ingredient_aliases")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class IngredientAlias {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "ingredient_id", nullable = false)
    private Long ingredientId;

    /** Нормализованная форма: нижний регистр, ё→е, схлопнутые пробелы. */
    @Column(name = "alias_norm", nullable = false, length = 255)
    private String aliasNorm;

    /** MANUAL — заведён руками; IMPORT — выведен конвейером (задел). */
    @Column(name = "source", nullable = false, length = 32)
    @Builder.Default
    private String source = "MANUAL";

    @Column(name = "created_at", nullable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
