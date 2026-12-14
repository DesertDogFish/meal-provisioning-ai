package com.provision.service;

import com.provision.entity.RecipeFavorite;
import com.provision.entity.RecipeFavoriteId;
import com.provision.exception.NotFoundException;
import com.provision.repository.RecipeFavoriteRepository;
import com.provision.repository.RecipeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.Set;

/**
 * k2926: любимые блюда пользователя.
 *
 * <p>Права обычные: отметка личная, админ не нужен. Несуществующее (или
 * мягко удалённое) блюдо — 404, как у остальных ресурсов каталога. Обе операции
 * идемпотентны: повторная отметка и снятие неотмеченного ничего не меняют.</p>
 */
@Service
@RequiredArgsConstructor
public class RecipeFavoriteService {

    private final RecipeFavoriteRepository favoriteRepository;
    private final RecipeRepository recipeRepository;

    /** Поставить или снять отметку. Несуществующее блюдо → 404. */
    @Transactional
    public void setFavorite(Long userId, Long recipeId, boolean favorite) {
        // @SQLRestriction на Recipe скрывает мягко удалённые: их отмечать нельзя.
        if (!recipeRepository.existsById(recipeId)) {
            throw new NotFoundException("Recipe not found with id: " + recipeId);
        }
        if (!favorite) {
            favoriteRepository.deleteByIdUserIdAndIdRecipeId(userId, recipeId);
            return;
        }
        if (!favoriteRepository.existsByIdUserIdAndIdRecipeId(userId, recipeId)) {
            favoriteRepository.save(new RecipeFavorite(new RecipeFavoriteId(userId, recipeId)));
        }
    }

    /** Набор id любимых блюд; без пользователя (аноним) — пусто. */
    @Transactional(readOnly = true)
    public Set<Long> favoriteRecipeIds(Long userId) {
        if (userId == null) {
            return Set.of();
        }
        return new HashSet<>(favoriteRepository.findRecipeIdsByUserId(userId));
    }
}
