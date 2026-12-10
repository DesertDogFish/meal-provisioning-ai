package com.provision.service;

import com.provision.entity.MediaAsset;
import com.provision.entity.Recipe;
import com.provision.exception.ForbiddenException;
import com.provision.repository.MediaAssetRepository;
import com.provision.repository.RecipeRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Сравнение введённого URL с текущим и запись картинки (шаг 5).
 *
 * <p>Порядок важен: сначала проверки (пусто/права/совпадение), потом сеть, потом мутация
 * рецепта. Если ингест упал — старый ассет остаётся нетронутым. Старый ассет удаляется
 * только когда на него не ссылается ни одна строка recipes (включая снепшоты и tombstones).</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeImageService {

    private final RecipeImageIngestService ingestService;
    private final MediaAssetRepository mediaAssetRepository;
    private final RecipeRepository recipeRepository;

    @Transactional
    public void applyImageUrl(Recipe recipe, String newUrl, boolean admin) {
        String url = newUrl == null ? null : newUrl.trim();
        // null = поле не прислано: при правке блюда картинку НЕ трогаем.
        // Пустая строка = админ явно снял картинку (see clear below).
        if (url == null) {
            return;
        }
        if (!admin) {
            throw new ForbiddenException("Поле imageUrl доступно только администратору");
        }
        if (url.isEmpty()) {
            clear(recipe);
            return;
        }
        String oldUrl = recipe.getImageUrl() == null ? null : recipe.getImageUrl().trim();
        if (url.equals(oldUrl)) {
            // Главная оптимизация: совпавший URL не должен дёргать сеть и писать в БД.
            log.debug("Recipe image URL unchanged for recipe {}: no ingest", recipe.getId());
            return;
        }

        MediaAsset old = recipe.getImageAsset();
        MediaAsset fresh = ingestService.ingest(url); // исключение → старая картинка цела
        recipe.setImageAsset(fresh);
        recipe.setImageUrl(url);
        log.info("Recipe image replaced: recipeId={} from={} to={} oldAssetId={} newAssetId={}",
                recipe.getId(), oldUrl, url, old == null ? null : old.getId(), fresh.getId());
        deleteIfUnreferenced(old, fresh);
    }

    private void clear(Recipe recipe) {
        MediaAsset old = recipe.getImageAsset();
        recipe.setImageAsset(null);
        recipe.setImageUrl(null);
        log.info("Recipe image cleared: recipeId={} oldAssetId={}", recipe.getId(),
                old == null ? null : old.getId());
        deleteIfUnreferenced(old, null);
    }

    private void deleteIfUnreferenced(MediaAsset old, MediaAsset replacement) {
        if (old == null || (replacement != null && old.getId().equals(replacement.getId()))) {
            return;
        }
        if (recipeRepository.countReferencesToImageAsset(old.getId()) == 0) {
            mediaAssetRepository.delete(old);
            log.info("MediaAsset deleted (no references): assetId={}", old.getId());
        }
    }
}
