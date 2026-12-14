package com.provision.service;

import com.provision.entity.IngredientCategory;
import com.provision.entity.IngredientCategoryId;
import com.provision.entity.ProductCategory;
import com.provision.repository.IngredientCategoryRepository;
import com.provision.repository.ProductCategoryRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Задача product-nomenclature, подзадача 3: множественные категории продукта.
 *
 * <p>Связка {@code ingredient_categories} уже создана миграцией V43, но без сервиса
 * она была мёртвой: главная категория жила только в одиночном FK, а вторая
 * категория не читалась ни одним запросом.</p>
 */
class IngredientCategoryServiceTest {

    private final IngredientCategoryRepository linkRepository = mock(IngredientCategoryRepository.class);
    private final ProductCategoryRepository categoryRepository = mock(ProductCategoryRepository.class);
    private final IngredientCategoryService service =
            new IngredientCategoryService(linkRepository, categoryRepository);

    private static ProductCategory category(long id, String name, int sortOrder) {
        return ProductCategory.builder().id(id).name(name).slug("slug-" + id).sortOrder(sortOrder).build();
    }

    private static IngredientCategory link(long ingredientId, long categoryId, boolean primary) {
        return new IngredientCategory(new IngredientCategoryId(ingredientId, categoryId), primary);
    }

    @Test
    @DisplayName("IC-01: пакетное чтение группирует категории по продукту и находит primary")
    void groupsByIngredientAndFindsPrimary() {
        when(linkRepository.findByIdIngredientIdIn(List.of(1L, 2L))).thenReturn(List.of(
                link(1, 10, true),
                link(1, 11, false),
                link(2, 10, true)));
        when(categoryRepository.findAllById(any())).thenReturn(List.of(
                category(10, "Овощи", 5),
                category(11, "Заморозка", 1)));

        Map<Long, IngredientCategoryService.Categories> result =
                service.byIngredientIds(List.of(1L, 2L));

        assertThat(result.get(1L).primaryId()).isEqualTo(10L);
        // порядок по sort_order: «Заморозка» (1) раньше «Овощи» (5)
        assertThat(result.get(1L).all()).extracting(ProductCategory::getName)
                .containsExactly("Заморозка", "Овощи");
        assertThat(result.get(2L).primaryId()).isEqualTo(10L);
    }

    @Test
    @DisplayName("IC-02: пустой список не ходит в БД")
    void emptyIdsNoQuery() {
        assertThat(service.byIngredientIds(List.of())).isEmpty();
        verify(linkRepository, never()).findByIdIngredientIdIn(any());
    }

    @Test
    @DisplayName("IC-03: новая главная категория снимает флаг у прежней, второстепенная остаётся")
    void setPrimaryMovesFlagKeepsSecondary() {
        ProductCategory newPrimary = category(12, "Мясо", 10);
        when(linkRepository.findByIdIngredientId(1L)).thenReturn(List.of(
                link(1, 10, true),
                link(1, 11, false)));
        when(linkRepository.findById(new IngredientCategoryId(1L, 12L))).thenReturn(Optional.empty());

        service.setPrimaryCategory(1L, newPrimary);

        ArgumentCaptor<IngredientCategory> captor = ArgumentCaptor.forClass(IngredientCategory.class);
        verify(linkRepository, org.mockito.Mockito.times(2)).save(captor.capture());
        List<IngredientCategory> saved = captor.getAllValues();
        assertThat(saved).anySatisfy(l -> {
            assertThat(l.getId()).isEqualTo(new IngredientCategoryId(1L, 10L));
            assertThat(l.isPrimary()).isFalse();
        }).anySatisfy(l -> {
            assertThat(l.getId()).isEqualTo(new IngredientCategoryId(1L, 12L));
            assertThat(l.isPrimary()).isTrue();
        });
        // Вторая категория продукта не потеряна.
        assertThat(saved).noneMatch(l -> l.getId().getCategoryId().equals(11L));
    }

    @Test
    @DisplayName("IC-04: повторный вызов с той же категорией ничего не пишет")
    void setPrimaryIsIdempotent() {
        when(linkRepository.findByIdIngredientId(1L)).thenReturn(List.of(link(1, 10, true)));

        service.setPrimaryCategory(1L, category(10, "Овощи", 1));

        verify(linkRepository, never()).save(any());
    }
}
