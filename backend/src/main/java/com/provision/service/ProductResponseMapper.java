package com.provision.service;

import com.provision.dto.emis.EmisProductDto;
import com.provision.dto.product.ProductCategoryDto;
import com.provision.dto.product.ProductResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.IngredientPrice;
import com.provision.entity.ProductCategory;
import com.provision.entity.RecipeSource;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Сборка ответов справочника продуктов (R8: маппинг вынесен из {@link ProductService}).
 *
 * <p>Пакетный путь ({@link #toResponse(Ingredient, IngredientPrice, int, EmisProductDto,
 * boolean, int)}) не делает запросов на элемент страницы — цена, usageCount, описание
 * ЕМИСС и признак синхронизации приходят параметрами. Точечный путь
 * ({@link #toResponse(Ingredient)}) допустим для create/update/get-by-id.</p>
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ProductResponseMapper {

    private final com.provision.repository.IngredientPriceRepository priceRepository;
    private final com.provision.repository.RecipeIngredientRepository recipeIngredientRepository;
    private final com.provision.repository.IngredientRepository ingredientRepository;
    private final EmisCatalogService emisCatalogService;
    private final IngredientCategoryService ingredientCategoryService;

    /** Точечный путь (create/update/get-by-id): точечные запросы допустимы. */
    public ProductResponse toResponse(Ingredient ingredient) {
        Optional<IngredientPrice> currentPrice = priceRepository.findEffectivePrice(
                ingredient.getId(), LocalDate.now());
        int usageCount = recipeIngredientRepository.findRecipeIdsByIngredientId(ingredient.getId()).size();
        String code = ingredient.getEmisCode();
        EmisProductDto emis = code == null ? null
                : emisCatalogService.describe(List.of(code)).get(code);
        boolean synced = priceRepository.existsByIngredientIdAndSource(
                ingredient.getId(), RecipeSource.ROSSTAT.name());
        // KB-8: точечный путь — один запрос на продукт допустим.
        int sharedWithOthers = emisSharedWithOthers(code,
                code == null || code.isBlank() ? Map.of() : countByEmisCodes(List.of(code)));
        ProductResponse response = toResponse(ingredient, currentPrice.orElse(null), usageCount,
                emis, synced, sharedWithOthers);
        IngredientCategoryService.Categories categories =
                ingredientCategoryService.byIngredientId(ingredient.getId());
        return response.withCategories(toCategoryDtos(categories), categories.primaryId());
    }

    /**
     * Сколько ГЛОБАЛЬНЫХ продуктов привязано к каждому из кодов (KB-8); коды без привязок
     * в карту не попадают.
     */
    public Map<String, Integer> countByEmisCodes(List<String> emisCodes) {
        Map<String, Integer> total = new HashMap<>();
        if (emisCodes == null || emisCodes.isEmpty()) {
            return total;
        }
        for (Object[] row : ingredientRepository.countByEmisCodes(emisCodes)) {
            total.put((String) row[0], ((Number) row[1]).intValue());
        }
        return total;
    }

    /**
     * Сколько ЕЩЁ продуктов (кроме этого) привязано к той же позиции ЕМИСС (KB-8):
     * 0 — позиция только у него, значок в таблице продуктов не показывается.
     */
    public static int emisSharedWithOthers(String emisCode, Map<String, Integer> totalByCode) {
        if (emisCode == null || emisCode.isBlank()) {
            return 0;
        }
        return Math.max(0, totalByCode.getOrDefault(emisCode, 0) - 1);
    }

    /**
     * @param emis             позиция локального справочника ЕМИСС (null — не привязан или кода
     *                         нет в копии)
     * @param synced           есть ли у продукта цена, записанная синхронизацией из ЕМИСС
     * @param emisSharedCount  сколько ЕЩЁ продуктов привязано к той же позиции (KB-8)
     */
    public ProductResponse toResponse(Ingredient ingredient, IngredientPrice currentPrice,
                                      int usageCount, EmisProductDto emis, boolean synced,
                                      int emisSharedCount) {
        // FIX P1 (аудит): N+1-версия этого метода делала findEffectivePrice +
        // findRecipeIdsByIngredientId на каждый элемент страницы. Теперь цена, usageCount,
        // описание ЕМИСС и признак синхронизации приходят параметрами (пакетная загрузка).

        ProductResponse.CurrentPriceDto priceDto = currentPrice != null ?
                new ProductResponse.CurrentPriceDto(
                        currentPrice.getPricePerUnit(),
                        currentPrice.getCurrency(),
                        currentPrice.getEffectiveFrom(),
                        currentPrice.getSource() != null ? currentPrice.getSource() : "MANUAL"
                )
                : null;

        // V26: статус синхронизации цены — по привязке к ЕМИСС и факту записанной цены.
        // Прежний bindingStatus смотрел на внутренний code продукта и вводил в заблуждение:
        // «BOUND» не означало, что цена откуда-то берётся.
        String emisCode = ingredient.getEmisCode();
        String status = emisCode == null || emisCode.isBlank()
                ? ProductResponse.NOT_LINKED
                : (synced ? ProductResponse.SYNCED : ProductResponse.NO_DATA);

        // Проверяем, что категория не null
        if (ingredient.getCategory() == null) {
            log.warn("Ingredient {} has null category, using 'Прочее'", ingredient.getId());
        }

        // CR-2: unitLabel
        String unitLabel = ProductResponse.UNIT_LABELS.getOrDefault(ingredient.getUnit(), ingredient.getUnit().name());

        return new ProductResponse(
                ingredient.getId(),
                ingredient.getName(),
                ingredient.getCategory() != null ? toCategoryDto(ingredient.getCategory()) : null,
                ingredient.getUnit(),
                unitLabel,
                ingredient.getPackSize(),
                ingredient.getRoundToPacks(),
                ingredient.getKcalPer100g(),
                ingredient.getPieceWeightG(),
                null, // description
                priceDto,
                usageCount,
                emisCode,
                emis == null ? null : emis.name(),
                status,
                emisSharedCount,
                ingredient.getUpdatedAt(),
                ingredient.getImageUrl(),
                null,
                null
        );
    }

    /** Категории продукта в форму ответа (главная входит в список). */
    public List<ProductCategoryDto> toCategoryDtos(IngredientCategoryService.Categories categories) {
        return categories.all().stream().map(this::toCategoryDto).toList();
    }

    public ProductCategoryDto toCategoryDto(ProductCategory category) {
        return new ProductCategoryDto(
                category.getId(),
                category.getName(),
                category.getSlug(),
                category.getSortOrder()
        );
    }
}
