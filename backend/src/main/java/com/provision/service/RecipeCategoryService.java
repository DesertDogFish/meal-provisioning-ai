package com.provision.service;

import com.provision.dto.recipe.RecipeCategoryDto;
import com.provision.entity.RecipeCategory;
import com.provision.exception.NotFoundException;
import com.provision.repository.RecipeCategoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Справочник категорий блюд.
 *
 * <p>Категория ищется по нормализованному ключу БД ({@code lower(btrim(name))},
 * уникальный индекс {@code uq_recipe_categories_name_norm}), поэтому «Выпечка»,
 * «ВЫПЕЧКА» и «выпечка » дают одну запись. Каноническое написание — у существующей
 * записи; при создании сохраняется trim-ввод пользователя. Если клиент прислал
 * {@code categoryId} — он главнее строки (строка игнорируется, но возвращается
 * в легаси-поле ответа).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class RecipeCategoryService {

    private final RecipeCategoryRepository repository;

    /** Один GROUP BY на вызов: id категории → число глобальных блюд. */
    private Map<Long, Long> dishCountsByCategory() {
        Map<Long, Long> counts = new HashMap<>();
        for (RecipeCategoryRepository.RecipeCategoryDishCount row : repository.countDishesByCategory()) {
            counts.put(row.getCategoryId(), row.getDishCount());
        }
        return counts;
    }

    /**
     * справочник с картинкой и числом блюд. Счётчики приходят ОДНИМ GROUP BY
     * ({@code countDishesByCategory}) и раскладываются по id — запроса на каждую
     * категорию нет.
     */
    @Transactional(readOnly = true)
    public List<RecipeCategoryDto> list() {
        Map<Long, Long> dishCounts = dishCountsByCategory();
        return repository.findAllByOrderBySortOrderAscNameAsc().stream()
                .map(category -> toDto(category, dishCounts.getOrDefault(category.getId(), 0L)))
                .toList();
    }

    @Transactional(readOnly = true)
    public RecipeCategoryDto get(Long id) {
        return repository.findById(id)
                .map(category -> toDto(category, dishCountsByCategory().getOrDefault(category.getId(), 0L)))
                .orElseThrow(() -> new NotFoundException("Recipe category not found with id: " + id));
    }

    /**
     * Разрешить категорию для записи рецепта: id — главнее строки; строка ищется
     * без учёта регистра и при отсутствии создаётся (сохранение прежнего UX, когда
     * категорию вводили руками). Пустая строка/оба параметра пусты → {@code null}.
     */
    @Transactional
    public RecipeCategory resolve(String category, Long categoryId) {
        if (categoryId != null) {
            return repository.findById(categoryId)
                    .orElseThrow(() -> new NotFoundException(
                            "Recipe category not found with id: " + categoryId));
        }
        if (category == null || category.isBlank()) {
            return null;
        }
        String name = normalizeKey(category);
        return repository.findByNormalizedName(slugOf(name))
                .orElseGet(() -> createCategory(name));
    }

    private RecipeCategory createCategory(String name) {
        RecipeCategory candidate = RecipeCategory.builder()
                .name(name)
                .slug(slugOf(name))
                .sortOrder(repository.maxSortOrder() + 10)
                .build();
        try {
            RecipeCategory saved = repository.saveAndFlush(candidate);
            log.info("Created recipe category: {} (slug={})", saved.getName(), saved.getSlug());
            return saved;
        } catch (DataIntegrityViolationException e) {
            return repository.findByNormalizedName(slugOf(name)).orElseThrow(() -> e);
        }
    }

    /**
     * ОДНО определение нормализации имени на три слоя — Java, JS и PostgreSQL:
     * срезать пробелы по краям, нижний регистр.
     *
     * <ul>
     *   <li>Java: {@code normalizeKey(name).toLowerCase(Locale.ROOT)};</li>
     *   <li>JS: {@code recipeCategoryKey} в {@code src/api/recipeCategories.ts};</li>
     *   <li>PostgreSQL: {@code lower(btrim(name))} — ключ индекса
     *       {@code uq_recipe_categories_name_norm}.</li>
     * </ul>
     *
     * <p><b>Граница ключа:</b> {@code trim()} в Java/JS срезает ещё табы и NBSP, а
     * {@code btrim()} в PostgreSQL — только пробел U+0020. Поэтому имя срезается ровно
     * по правилу БД (только U+0020): иначе сервис искал бы категорию, которую индекс не
     * найдёт. «\tВЫПЕЧКА» и «ВЫПЕЧКА» — ДВА ключа во всех трёх слоях.
     *
     * <p><b>Требование к локали БД:</b> {@code lower()} с кириллицей работает только на
     * UTF-8-локали (en_US.utf8/ru_RU.utf8). На C/POSIX {@code lower('ВЫПЕЧКА') = 'ВЫПЕЧКА'},
     * уникальность и slug рушатся. Расширять ключ = новая миграция (индекс + склейка
     * дублей) плюс правка обоих методов.
     */
    static String normalizeKey(String name) {
        return name.replaceAll("^ +", "").replaceAll(" +$", "");
    }

    /**
     * Нормализованный ключ категории: lower(trim(name)) — ровно то, что считает
     * {@code lower(btrim(name))} в БД (индекс {@code uq_recipe_categories_name_norm}
     * склейка V59/V60, бэкфилл V51) и что лежит в колонке {@code slug} (см. {@link #normalizeKey}).
     * <p>Нормализацию входа делает этот метод, а не JPQL: {@code lower(btrim(:param))}
     * Hibernate отвергает валидацией («Parameter 1 of function 'lower' has type
     * 'STRING', but argument is of type 'java.lang.Object'»). Поиск идёт по
     * {@code lower(btrim(name))} колонки, значение передаётся уже нормализованным.</p>
     */
    static String slugOf(String name) {
        return normalizeKey(name).toLowerCase(Locale.ROOT);
    }

    private static RecipeCategoryDto toDto(RecipeCategory category, long dishCount) {
        return new RecipeCategoryDto(
                category.getId(),
                category.getName(),
                category.getSlug(),
                category.getImageId(),
                category.getSortOrder(),
                category.getImageUrl(),
                dishCount
        );
    }
}
