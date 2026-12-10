package com.provision.service;

import com.provision.entity.MealType;
import com.provision.entity.MediaAsset;
import com.provision.entity.Recipe;
import com.provision.entity.RecipeSource;
import com.provision.exception.ForbiddenException;
import com.provision.repository.MediaAssetRepository;
import com.provision.repository.RecipeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Сравнение URL и запись (шаг 5 задачи recipe-image-manual-url): самый дорогой no-op —
 * не делать сеть и не писать строку, когда URL не менялся.
 */
@ExtendWith(MockitoExtension.class)
@DisplayName("RecipeImageService: no-op / замена / очистка картинки")
class RecipeImageServiceTest {

    private static final String URL = "  https://cdn.example.com/dish.png  ";
    private static final String TRIMMED = "https://cdn.example.com/dish.png";

    @Mock private RecipeImageIngestService ingestService;
    @Mock private MediaAssetRepository mediaAssetRepository;
    @Mock private RecipeRepository recipeRepository;

    private RecipeImageService service;

    @BeforeEach
    void setUp() {
        service = new RecipeImageService(ingestService, mediaAssetRepository, recipeRepository);
    }

    private static MediaAsset asset(long id) {
        return MediaAsset.builder().id(id).sha256("sha" + id).mime("image/png")
                .bytes(new byte[]{1}).width(1).height(1).sourceUrl(TRIMMED).build();
    }

    private static Recipe recipe(MediaAsset asset) {
        return Recipe.builder().name("Блюдо").mealType(MealType.LUNCH)
                .baseServings(1).source(RecipeSource.MANUAL)
                .imageUrl(asset == null ? null : TRIMMED)
                .imageAsset(asset).build();
    }

    @Test
    @DisplayName("тот же URL после trim: 0 вызовов сети, 0 новых строк, ассет на месте")
    void sameUrlIsNoOp() {
        MediaAsset old = asset(1L);
        Recipe recipe = recipe(old);

        service.applyImageUrl(recipe, URL, true);

        assertThat(recipe.getImageAsset()).isSameAs(old);
        assertThat(recipe.getImageUrl()).isEqualTo(TRIMMED);
        verifyNoInteractions(ingestService, mediaAssetRepository, recipeRepository);
    }

    @Test
    @DisplayName("новый URL: ингест → замена ассета → старый удалён, если ссылок нет")
    void newUrlReplacesAndDeletesUnreferencedOldAsset() {
        MediaAsset old = asset(1L);
        MediaAsset fresh = asset(2L);
        Recipe recipe = recipe(old);
        String newUrl = "https://cdn.example.com/other.png";
        when(ingestService.ingest(newUrl)).thenReturn(fresh);
        when(recipeRepository.countReferencesToImageAsset(1L)).thenReturn(0L);

        service.applyImageUrl(recipe, newUrl, true);

        assertThat(recipe.getImageAsset()).isSameAs(fresh);
        assertThat(recipe.getImageUrl()).isEqualTo(newUrl);
        verify(ingestService).ingest(newUrl);
        verify(mediaAssetRepository).delete(old);
    }

    @Test
    @DisplayName("новый URL: старый ассет остаётся, если на него есть другие ссылки")
    void newUrlKeepsSharedOldAsset() {
        MediaAsset old = asset(1L);
        MediaAsset fresh = asset(2L);
        Recipe recipe = recipe(old);
        when(ingestService.ingest(any())).thenReturn(fresh);
        when(recipeRepository.countReferencesToImageAsset(1L)).thenReturn(2L);

        service.applyImageUrl(recipe, "https://cdn.example.com/other.png", true);

        assertThat(recipe.getImageAsset()).isSameAs(fresh);
        verify(mediaAssetRepository, never()).delete(any());
    }

    @Test
    @DisplayName("дедупликация вернула тот же ассет: не удаляем только что использованный ряд")
    void dedupDoesNotDeleteReusedAsset() {
        MediaAsset same = asset(1L);
        Recipe recipe = recipe(same);
        when(ingestService.ingest(any())).thenReturn(same);

        service.applyImageUrl(recipe, TRIMMED + "?v=2", true);

        assertThat(recipe.getImageAsset()).isSameAs(same);
        verify(mediaAssetRepository, never()).delete(any());
    }

    @Test
    @DisplayName("пустой URL: картинка снимается без сети")
    void blankClearsImage() {
        MediaAsset old = asset(1L);
        Recipe recipe = recipe(old);
        when(recipeRepository.countReferencesToImageAsset(1L)).thenReturn(0L);

        service.applyImageUrl(recipe, "   ", true);

        assertThat(recipe.getImageAsset()).isNull();
        assertThat(recipe.getImageUrl()).isNull();
        verifyNoInteractions(ingestService);
        verify(mediaAssetRepository).delete(old);
    }

    @Test
    @DisplayName("не-админ не может задать URL — 403, сети нет")
    void nonAdminCannotSetUrl() {
        Recipe recipe = recipe(null);

        assertThatThrownBy(() -> service.applyImageUrl(recipe, TRIMMED, false))
                .isInstanceOf(ForbiddenException.class);
        assertThat(recipe.getImageAsset()).isNull();
        verifyNoInteractions(ingestService, mediaAssetRepository);
    }

    @Test
    @DisplayName("поле не прислано (null): картинка остаётся, нет ни сети, ни мутации")
    void absentUrlLeavesImageUntouched() {
        MediaAsset old = asset(1L);
        Recipe recipe = recipe(old);

        service.applyImageUrl(recipe, null, true);

        assertThat(recipe.getImageAsset()).isSameAs(old);
        assertThat(recipe.getImageUrl()).isEqualTo(TRIMMED);
        verifyNoInteractions(ingestService, mediaAssetRepository, recipeRepository);
    }

    @Test
    @DisplayName("не-админ не может снять картинку пустой строкой — 403")
    void nonAdminCannotClearWithBlankUrl() {
        MediaAsset old = asset(1L);
        Recipe recipe = recipe(old);

        assertThatThrownBy(() -> service.applyImageUrl(recipe, "   ", false))
                .isInstanceOf(ForbiddenException.class);
        assertThat(recipe.getImageAsset()).isSameAs(old);
        assertThat(recipe.getImageUrl()).isEqualTo(TRIMMED);
        verifyNoInteractions(ingestService, mediaAssetRepository, recipeRepository);
    }
}
