package com.provision.repository;

import com.provision.entity.StagingRecipe;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface StagingRecipeRepository extends JpaRepository<StagingRecipe, Long> {
    List<StagingRecipe> findByStatusOrderByCreatedAtDesc(String status);
    List<StagingRecipe> findAllByOrderByCreatedAtDesc();
    /**
     * Защита от повторного импорта одного адреса (recipe-import-sources п.3).
     * Если URL уже в тамбуре — второй раз не скачиваем: получился бы дубль,
     * который админу пришлось бы отклонять руками.
     */
    boolean existsBySourceUrl(String sourceUrl);

    /** k694: повторный импорт — найти существующий черновик, чтобы не качать страницу снова. */
    java.util.Optional<StagingRecipe> findFirstBySourceUrlOrderByIdDesc(String sourceUrl);

}
