package com.provision.repository;

import com.provision.entity.RecipeFavorite;
import com.provision.entity.RecipeFavoriteId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

/** k2926: отметки «блюдо в любимых» пользователя. */
@Repository
public interface RecipeFavoriteRepository extends JpaRepository<RecipeFavorite, RecipeFavoriteId> {

    /** id любимых блюд пользователя — один запрос на экран, фильтр в памяти по набору. */
    @Query("SELECT f.id.recipeId FROM RecipeFavorite f WHERE f.id.userId = :userId")
    List<Long> findRecipeIdsByUserId(@Param("userId") Long userId);

    boolean existsByIdUserIdAndIdRecipeId(Long userId, Long recipeId);

    long deleteByIdUserIdAndIdRecipeId(Long userId, Long recipeId);
}
