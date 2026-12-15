package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.SQLRestriction;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "recipes")
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Recipe {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "meal_type", nullable = false, length = 20)
    private MealType mealType;

    /**
     * Легаси-зеркало категории строкой для старого API и офлайн-синка (фильтры
     * {@code findWithFilters}/{@code findCatalogIdPage} идут по этой колонке); сервис
     * держит её в синхроне с {@link #recipeCategory}. Источник истины — связь.
     */
    @Column(name = "category", length = 40)
    private String category;

    /** Категория блюда ({@code recipe_categories}); лениво, батчится. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "category_id")
    private RecipeCategory recipeCategory;

    @Column(name = "cook_minutes", nullable = false)
    @Builder.Default
    private Integer cookMinutes = 0;

    @Column(name = "base_servings", nullable = false)
    private Integer baseServings;

    @Column(name = "calories_per_serving")
    private Integer caloriesPerServing;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private RecipeSource source;

    // Текст рецепта одним блоком, не таблица шагов. Переводы строк значимы:
    // нумерацию делает UI. NULL = «рецепт не заполнен» (UI показывает заглушку).
    @Column(name = "instructions", columnDefinition = "TEXT")
    private String instructions;

    // Атрибуция импортированного рецепта: ссылка на оригинал и имя источника.
    // Без неё адрес теряется при approve из тамбура.
    @Column(name = "source_url", length = 2048)
    private String sourceUrl;

    @Column(name = "source_name", length = 255)
    private String sourceName;

    /** Исходный адрес картинки; сравнивается с новым URL, чтобы не качать повторно. */
    @Column(name = "image_url", length = 2048)
    private String imageUrl;

    /** Картинка блюда: байты в media_assets, рендер по id. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "image_asset_id")
    private MediaAsset imageAsset;

    // Короткое описание/заметка к блюду; показывается в карточке.
    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    /** {@code null} = глобальный справочник; иначе trip-scoped снепшот для похода. */
    @Column(name = "trip_id")
    private Long tripId;

    /** Ссылка на исходную запись справочника (ON DELETE SET NULL на уровне БД). */
    @Column(name = "snapshot_of")
    private Long snapshotOf;

    /** Сложность 1..10 (в UI не выводится). */
    @Column(nullable = false)
    @Builder.Default
    private Short complexity = (short) 1;

    /** Походное блюдо: в списках подписывается «Имя (поход)». */
    @Column(name = "is_trip", nullable = false)
    @Builder.Default
    private Boolean isTrip = false;

    @OneToMany(mappedBy = "recipe", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<RecipeIngredient> ingredients = new ArrayList<>();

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
