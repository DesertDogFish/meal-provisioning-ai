package com.provision.service;

import com.provision.dto.ingredient.IngredientRequest;
import com.provision.entity.Ingredient;
import com.provision.entity.UnitOfMeasure;
import com.provision.exception.ConflictException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.ProductCategoryRepository;
import com.provision.repository.RecipeIngredientRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Аудит 2026-12, P2-3: пагинация ингредиентов не должна принимать size без cap
 * и неизвестное поле сортировки (иначе 500 из Sort.by).
 * A2: проверка использования ингредиента в рецептах идёт одним запросом, без findAll/N+1.
 */
class IngredientServiceTest {

    private final IngredientRepository ingredientRepository = mock(IngredientRepository.class);
    private final RecipeIngredientRepository recipeIngredientRepository = mock(RecipeIngredientRepository.class);
    private final ProductCategoryRepository categoryRepository = mock(ProductCategoryRepository.class);
    private final IngredientCategoryService ingredientCategoryService = mock(IngredientCategoryService.class);
    private final IngredientService service =
            new IngredientService(ingredientRepository, recipeIngredientRepository, categoryRepository,
                    ingredientCategoryService);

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

    @Test
    @DisplayName("A2: правка ингредиента из рецептов → 409 без save (без findAll/N+1)")
    void updateRejectsIngredientUsedInRecipes() {
        Ingredient ingredient = Ingredient.builder()
                .id(1L).name("Мука").nameNorm("мука").unit(UnitOfMeasure.KG).build();
        when(ingredientRepository.findById(1L)).thenReturn(Optional.of(ingredient));
        when(recipeIngredientRepository.findRecipeIdsByIngredientId(1L)).thenReturn(List.of(10L, 11L));
        IngredientRequest request = new IngredientRequest(
                null, "Мука", UnitOfMeasure.KG, "Прочее", null, null, null, null);

        assertThatThrownBy(() -> service.updateIngredient(1L, request))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("2 recipe(s)");
        verify(ingredientRepository, never()).save(any());
    }

    @Test
    @DisplayName("A2: удаление ингредиента из рецептов → 409 без deleteById")
    void deleteRejectsIngredientUsedInRecipes() {
        Ingredient ingredient = Ingredient.builder()
                .id(1L).name("Мука").nameNorm("мука").unit(UnitOfMeasure.KG).build();
        when(ingredientRepository.findById(1L)).thenReturn(Optional.of(ingredient));
        when(recipeIngredientRepository.findRecipeIdsByIngredientId(1L)).thenReturn(List.of(10L));

        assertThatThrownBy(() -> service.deleteIngredient(1L))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("1 recipe(s)");
        verify(ingredientRepository, never()).deleteById(anyLong());
    }
}
