package com.provision.service;

import com.provision.entity.Ingredient;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import com.provision.repository.RecipeRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12, P2-3: пагинация ингредиентов не должна принимать size без cap
 * и неизвестное поле сортировки (иначе 500 из Sort.by).
 */
class IngredientServiceTest {

    private final IngredientRepository ingredientRepository = mock(IngredientRepository.class);
    private final RecipeRepository recipeRepository = mock(RecipeRepository.class);
    private final ProductCategoryRepository categoryRepository = mock(ProductCategoryRepository.class);
    private final IngredientService service =
            new IngredientService(ingredientRepository, recipeRepository, categoryRepository);

    private static Page<Ingredient> emptyPage(int size) {
        return new PageImpl<>(List.of(), PageRequest.of(0, size), 0);
    }

    @Test
    @DisplayName("size зажимается до 200, отрицательный page становится 0")
    void clampsPageAndSize() {
        when(ingredientRepository.findAll(any(Pageable.class))).thenReturn(emptyPage(200));

        service.getIngredientsPaginated(-5, 1_000_000, "name", "asc");

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(ingredientRepository).findAll(captor.capture());
        assertThat(captor.getValue().getPageNumber()).isZero();
        assertThat(captor.getValue().getPageSize()).isEqualTo(200);
        assertThat(captor.getValue().getSort().getOrderFor("name").isAscending()).isTrue();
    }

    @Test
    @DisplayName("неизвестное поле сортировки → IllegalArgumentException (400), а не 500")
    void rejectsUnknownSortField() {
        assertThatThrownBy(() -> service.getIngredientsPaginated(0, 20, "evil", "asc"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("evil");
    }

    @Test
    @DisplayName("sortDir=DESC применяется к allowlist-полю")
    void appliesDescending() {
        when(ingredientRepository.findAll(any(Pageable.class))).thenReturn(emptyPage(20));

        service.getIngredientsPaginated(0, 20, "createdAt", "DESC");

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(ingredientRepository).findAll(captor.capture());
        assertThat(captor.getValue().getSort().getOrderFor("createdAt").isDescending()).isTrue();
    }
}
