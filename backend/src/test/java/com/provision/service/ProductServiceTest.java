package com.provision.service;

import com.provision.entity.Ingredient;
import com.provision.repository.IngredientPriceRepository;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import com.provision.repository.RecipeIngredientRepository;
import com.provision.repository.RecipeRepository;
import com.provision.repository.TripManualItemRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12 (P2-3): сортировка справочника продуктов не должна принимать
 * произвольное имя поля (иначе PropertyReferenceException → 500).
 */
class ProductServiceTest {

    private final IngredientRepository ingredientRepository = mock(IngredientRepository.class);
    private final ProductCategoryRepository categoryRepository = mock(ProductCategoryRepository.class);
    private final IngredientPriceRepository priceRepository = mock(IngredientPriceRepository.class);
    private final RecipeIngredientRepository recipeIngredientRepository = mock(RecipeIngredientRepository.class);
    private final RecipeRepository recipeRepository = mock(RecipeRepository.class);
    private final TripManualItemRepository manualItemRepository = mock(TripManualItemRepository.class);
    private final EmisCatalogService emisCatalogService = mock(EmisCatalogService.class);
    private final IngredientCategoryService ingredientCategoryService = mock(IngredientCategoryService.class);

    // R8 (декомпозиция 08.12.2026): маппинг и usage-check — отдельные бины; в unit-тесте
    // собираем их на тех же моках репозиториев, чтобы проверять прежнее поведение сервиса.
    private final ProductResponseMapper productMapper = new ProductResponseMapper(
            priceRepository, recipeIngredientRepository, ingredientRepository, emisCatalogService,
            ingredientCategoryService);
    private final ProductUsageChecker usageChecker = new ProductUsageChecker(
            recipeIngredientRepository, recipeRepository, manualItemRepository);

    private final ProductService service = new ProductService(
            ingredientRepository, categoryRepository, priceRepository,
            recipeIngredientRepository, productMapper, usageChecker, emisCatalogService,
            ingredientCategoryService);

    private void stubEmptyPage() {
        Page<Ingredient> empty = new PageImpl<>(List.of(), PageRequest.of(0, 20), 0);
        when(ingredientRepository.findAll(any(Specification.class), any(Pageable.class))).thenReturn(empty);
        when(priceRepository.findLatestPricesAsOfForIngredients(any(), any())).thenReturn(List.of());
        when(emisCatalogService.describe(any())).thenReturn(java.util.Map.of());
    }

    @Test
    @DisplayName("неизвестное поле сортировки → IllegalArgumentException (400), а не 500")
    void rejectsUnknownSortField() {
        assertThatThrownBy(() -> service.getProducts(
                null, null, null, null, null, null, "evil", "asc", 0, 20))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("evil");
        verifyNoInteractions(ingredientRepository);
    }

    @Test
    @DisplayName("валидное поле и size больше 200 зажимаются")
    void appliesAllowedSortAndClampsSize() {
        stubEmptyPage();

        service.getProducts(null, null, null, null, null, null, "name", "DESC", -1, 1_000_000);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(ingredientRepository).findAll(any(Specification.class), captor.capture());
        assertThat(captor.getValue().getPageNumber()).isZero();
        assertThat(captor.getValue().getPageSize()).isEqualTo(200);
        assertThat(captor.getValue().getSort().getOrderFor("name").isDescending()).isTrue();
    }
}
