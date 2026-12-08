package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Entity
@Table(name = "staging_recipes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StagingRecipe {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RecipeSource source;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_payload", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> rawPayload;

    @Column(nullable = false, length = 20)
    private String status;

    @Column(name = "suggested_name", length = 255)
    private String suggestedName;

    @Enumerated(EnumType.STRING)
    @Column(name = "suggested_meal_type", length = 20)
    private MealType suggestedMealType;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "suggested_ingredients", columnDefinition = "jsonb")
    private Map<String, Object> suggestedIngredients;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by")
    private User reviewedBy;

    @Column(name = "rejection_reason", columnDefinition = "TEXT")
    private String rejectionReason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    // ---------- поля импорта (V45, recipe-import-sources п.2) ----------

    /** Импортёр: `jsonld:eda.ru`, `csv`, `themealdb`. NULL для ручных записей. */
    @Column(name = "source_id", length = 64)
    private String sourceId;

    /** Адрес оригинала — обязателен для атрибуции (раздел B задачи). */
    @Column(name = "source_url", length = 2048)
    private String sourceUrl;

    /** Человеческое имя источника для карточки: «eda.ru». */
    @Column(name = "source_name", length = 255)
    private String sourceName;

    /** k694: картинка из разметки источника — переезжает в рецепт при approve. */
    @Column(name = "image_url", length = 2048)
    private String imageUrl;

    /**
     * Стадия: pending (скачано, ждёт разбора) / mapped (ингредиенты сматчены) /
     * failed (импорт не удался). Отдельно от `status` (там PENDING/APPROVED/
     * REJECTED — решение админа): это разные оси, и смешивать их нельзя.
     */
    @Column(name = "import_status", nullable = false, length = 20)
    @Builder.Default
    private String importStatus = "pending";

    @Column(name = "imported_at")
    private LocalDateTime importedAt;

    /**
     * Предупреждения разбора как JSON-массив. Пустой список — не ошибка:
     * это значит «всё сматчилось». Сами предупреждения показываем админу.
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "parse_warnings", columnDefinition = "jsonb")
    private List<String> parseWarnings;

    /** Шаги рецепта из источника (структурный текст, не копия страницы). */
    @Column(name = "steps", columnDefinition = "TEXT")
    private String steps;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }
}
