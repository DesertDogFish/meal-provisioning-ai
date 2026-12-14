package com.provision.service;

import com.provision.dto.emis.EmisProductDto;
import com.provision.dto.product.*;
import com.provision.entity.*;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.exception.ProductInUseConflictException;
import com.provision.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import com.provision.specification.ProductSpecifications;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Справочник продуктов: чтение (страница/фильтры), запись и soft-delete.
 *
 * <p>R8 (декомпозиция 08.12.2026): сборка ответов вынесена в {@link ProductResponseMapper},
 * проверки «продукт занят» (рецепты, ручные позиции похода) — в {@link ProductUsageChecker}.
 * Поведение и публичный API не изменились.</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class ProductService {

    private final IngredientRepository ingredientRepository;
    private final ProductCategoryRepository categoryRepository;
    private final IngredientPriceRepository priceRepository;
    private final RecipeIngredientRepository recipeIngredientRepository;
    /** R8: маппинг ответов — страница (пакетно) и точечные (create/update/get). */
    private final ProductResponseMapper productMapper;
    /** R8: проверки «продукт занят» (рецепты, ручные позиции похода). */
    private final ProductUsageChecker usageChecker;
    /** V26: локальная копия ЕМИСС — проверка кода привязки. */
    private final EmisCatalogService emisCatalogService;
    /** product-nomenclature п.3: множественные категории продукта (V43). */
    private final IngredientCategoryService ingredientCategoryService;

    /**
     * Поля, по которым разрешено сортировать справочник продуктов.
     *
     * Аудит 2026-12 (P2-3, тот же класс бага, что был в IngredientService):
     * `Sort.by` на неизвестном поле бросает PropertyReferenceException → 500.
     * Allowlist превращает это в явный 400 (WebExceptionsHandler).
     */
    private static final Set<String> SORTABLE_FIELDS = Set.of(
            "id", "code", "name", "unit", "category", "kcalPer100g",
            "pieceWeightG", "packSize", "emisCode", "createdAt", "updatedAt");

    @Transactional(readOnly = true)
    public List<ProductCategoryDto> getAllCategories() {
        return categoryRepository.findAllByOrderBySortOrderAsc().stream()
                .map(productMapper::toCategoryDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public CheckNameResponse checkName(String name, UnitOfMeasure unit) {
        String nameNorm = normalizeName(name);
        List<Ingredient> existing = ingredientRepository.findByNameNorm(nameNorm);

        if (existing.isEmpty()) {
            return new CheckNameResponse(false, null, null, false);
        }

        // Ищем точный дубль (то же имя + та же единица)
        Optional<Ingredient> hardDuplicate = existing.stream()
                .filter(i -> i.getUnit() == unit)
                .findFirst();

        if (hardDuplicate.isPresent()) {
            Ingredient dup = hardDuplicate.get();
            return new CheckNameResponse(true, dup.getId(), dup.getName(), true);
        }

        // Мягкое предупреждение: то же имя, но другая единица
        Ingredient softDuplicate = existing.get(0);
        return new CheckNameResponse(true, softDuplicate.getId(), softDuplicate.getName(), false);
    }

    @Transactional(readOnly = true)
    public Page<ProductResponse> getProducts(
            String query,
            List<Long> categoryIds,
            List<UnitOfMeasure> units,
            String priceStatus,
            String priceSyncStatus,
            String usageStatus,
            String sort,
            String direction,
            int page,
            int size
    ) {
        // FIX P0 (аудит): раньше все фильтры игнорировались ("Упрощенная реализация")
        // и возвращался весь справочник. Теперь фильтрация выполняется на БД через Specification.
        // Аудит 29.10.2026 (подзадача 20): page/size — вход клиента, зажимаем в sane-диапазон
        // (size<=200 — защита от «size=1000000» как способа положить БД/память).
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 200);
        if (sort != null && !SORTABLE_FIELDS.contains(sort)) {
            throw new IllegalArgumentException("Unsupported sort field: " + sort);
        }
        PageRequest pageRequest = PageRequest.of(safePage, safeSize,
                Sort.by(Sort.Direction.fromString(direction != null ? direction : "asc"),
                        sort != null ? sort : "name"));

        Specification<Ingredient> spec = Specification.where(ProductSpecifications.isGlobal())
                .and(ProductSpecifications.matchesQuery(query))
                .and(ProductSpecifications.hasCategoryIn(categoryIds))
                .and(ProductSpecifications.hasUnitIn(units))
                .and(ProductSpecifications.hasPriceStatus(priceStatus))
                .and(ProductSpecifications.hasPriceSyncStatus(priceSyncStatus))
                .and(ProductSpecifications.hasUsageStatus(usageStatus));

        Page<Ingredient> ingredients = ingredientRepository.findAll(spec, pageRequest);

        // FIX P1 (аудит): раньше toProductResponse делал по 2 доп. запроса на каждый
        // элемент страницы (эффективная цена + использование в рецептах) — классический N+1.
        // Теперь цена и usageCount грузятся пакетно: по одному запросу на всю страницу.
        List<Long> ids = ingredients.getContent().stream().map(Ingredient::getId).toList();
        Map<Long, IngredientPrice> priceByIngredient = new HashMap<>();
        for (IngredientPrice p : priceRepository.findLatestPricesAsOfForIngredients(LocalDate.now(), ids)) {
            priceByIngredient.put(p.getIngredient().getId(), p);
        }
        Map<Long, Integer> usageCountByIngredient = new HashMap<>();
        if (!ids.isEmpty()) {
            for (Object[] row : recipeIngredientRepository.countRecipesByIngredientIds(ids)) {
                usageCountByIngredient.put((Long) row[0], ((Number) row[1]).intValue());
            }
        }
        // V26: привязка к ЕМИСС и статус синхронизации — тоже пакетно (два запроса на страницу):
        // названия позиций справочника и множество продуктов, у которых есть цена из ЕМИСС.
        List<String> emisCodes = ingredients.getContent().stream()
                .map(Ingredient::getEmisCode)
                .filter(c -> c != null && !c.isBlank())
                .distinct()
                .toList();
        Map<String, EmisProductDto> emisByCode = emisCatalogService.describe(emisCodes);
        Set<Long> syncedIds = ids.isEmpty() ? Set.of()
                : new HashSet<>(priceRepository.findIngredientIdsWithSource(
                        RecipeSource.ROSSTAT.name(), ids));
        // KB-8: сколько продуктов сидит на каждой позиции ЕМИСС — значок «привязка уже
        // используется» в таблице. Тот же принцип, что и выше: один запрос на страницу.
        Map<String, Integer> emisTotalByCode = productMapper.countByEmisCodes(emisCodes);

        Page<ProductResponse> mappedPage = ingredients.map(i -> productMapper.toResponse(i,
                priceByIngredient.get(i.getId()),
                usageCountByIngredient.getOrDefault(i.getId(), 0),
                // k968: у продукта без привязки emisCode == null, а Map.of() не принимает
                // null-ключ в get() (NPE). Список с хоть одним непривязанным продуктом
                // падал в 500 — поймано тестом картинок.
                i.getEmisCode() == null ? null : emisByCode.get(i.getEmisCode()),
                syncedIds.contains(i.getId()),
                ProductResponseMapper.emisSharedWithOthers(i.getEmisCode(), emisTotalByCode)));
        return withCategories(mappedPage, ids);
    }

    /** Пакетно дозаполняет множественные категории страницы (один запрос на связки). */
    private Page<ProductResponse> withCategories(Page<ProductResponse> page, List<Long> ingredientIds) {
        Map<Long, IngredientCategoryService.Categories> byIngredient =
                ingredientCategoryService.byIngredientIds(ingredientIds);
        return page.map(response -> {
            IngredientCategoryService.Categories categories = byIngredient
                    .getOrDefault(response.id(), IngredientCategoryService.Categories.EMPTY);
            return response.withCategories(productMapper.toCategoryDtos(categories),
                    categories.primaryId());
        });
    }

    @Transactional
    public ProductResponse createProduct(ProductRequest request) {
        // Проверка категории
        ProductCategory category = categoryRepository.findById(request.categoryId())
                .orElseThrow(() -> new NotFoundException("Category not found"));

        // CR-1: валидация piece_weight_g для PCS/PACK при наличии ккал
        if ((request.unit() == UnitOfMeasure.PCS || request.unit() == UnitOfMeasure.PACK)
                && request.kcalPer100g() != null
                && request.pieceWeightG() == null) {
            throw new com.provision.exception.ValidationException(
                "VALIDATION_ERROR: pieceWeightG is required for PCS/PACK when kcalPer100g is set");
        }

        // Проверка дубля
        String nameNorm = normalizeName(request.name());
        if (ingredientRepository.existsByNameNormAndUnit(nameNorm, request.unit())) {
            throw new ConflictException("DUPLICATE_PRODUCT: Product with this name and unit already exists");
        }

        Ingredient ingredient = Ingredient.builder()
                .name(request.name())
                .nameNorm(nameNorm)
                .category(category)
                .unit(request.unit())
                .packSize(request.packSize())
                .roundToPacks(request.roundToPacks() != null ? request.roundToPacks() : false)
                .kcalPer100g(request.kcalPer100g())
                .pieceWeightG(request.pieceWeightG())
                .emisCode(normalizeEmisCode(request.emisCode()))
                .imageUrl(normalizeImageUrl(request.imageUrl()))
                .build();

        ingredient = ingredientRepository.save(ingredient);
        ingredientCategoryService.setPrimaryCategory(ingredient.getId(), category);
        log.info("Created product: {} (id={})", ingredient.getName(), ingredient.getId());

        return productMapper.toResponse(ingredient);
    }

    @Transactional
    public ProductResponse updateProduct(Long id, ProductRequest request) {
        Ingredient ingredient = ingredientRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Product not found"));

        // Проверка категории
        ProductCategory category = categoryRepository.findById(request.categoryId())
                .orElseThrow(() -> new NotFoundException("Category not found"));

        // CR-1: валидация piece_weight_g для PCS/PACK при наличии ккал
        if ((request.unit() == UnitOfMeasure.PCS || request.unit() == UnitOfMeasure.PACK)
                && request.kcalPer100g() != null
                && request.pieceWeightG() == null) {
            throw new com.provision.exception.ValidationException(
                "VALIDATION_ERROR: pieceWeightG is required for PCS/PACK when kcalPer100g is set");
        }

        String newNameNorm = normalizeName(request.name());

        // Проверка занятости
        List<Long> recipeIds = usageChecker.recipeIdsUsing(id);
        boolean isUsed = !recipeIds.isEmpty();

        if (isUsed) {
            // Занятый продукт: нельзя менять имя и единицу
            if (!ingredient.getNameNorm().equals(newNameNorm) || ingredient.getUnit() != request.unit()) {
                // FIX (P1): PRODUCT_IN_USE теперь отдаёт заполненный usedIn (список рецептов),
                // фронт показывает, что блокирует переименование.
                throw new ProductInUseConflictException(
                        "PRODUCT_IN_USE: Cannot change name or unit of product used in recipes",
                        usageChecker.usedInRecipes(recipeIds));
            }
        } else {
            // Свободный продукт: проверяем дубль при изменении имени/единицы
            if (!ingredient.getNameNorm().equals(newNameNorm) || ingredient.getUnit() != request.unit()) {
                if (ingredientRepository.existsByNameNormAndUnit(newNameNorm, request.unit())) {
                    throw new ConflictException("DUPLICATE_PRODUCT: Product with this name and unit already exists");
                }
            }
        }

        ingredient.setName(request.name());
        ingredient.setNameNorm(newNameNorm);
        ingredient.setCategory(category);
        ingredient.setUnit(request.unit());
        ingredient.setPackSize(request.packSize());
        ingredient.setRoundToPacks(request.roundToPacks() != null ? request.roundToPacks() : false);
        ingredient.setKcalPer100g(request.kcalPer100g());
        ingredient.setPieceWeightG(request.pieceWeightG());
        // V26: привязка к позиции локального справочника ЕМИСС меняется свободно —
        // продукт может быть занят в рецептах, на состав это не влияет.
        ingredient.setEmisCode(normalizeEmisCode(request.emisCode()));
        // k968: пустая строка = «убрать картинку», поэтому не «если не null», а нормализация.
        ingredient.setImageUrl(normalizeImageUrl(request.imageUrl()));

        ingredient = ingredientRepository.save(ingredient);
        ingredientCategoryService.setPrimaryCategory(ingredient.getId(), category);
        log.info("Updated product: {} (id={}, emisCode={})",
                ingredient.getName(), ingredient.getId(), ingredient.getEmisCode());

        return productMapper.toResponse(ingredient);
    }

    @Transactional
    public void deleteProduct(Long id) {
        Ingredient ingredient = ingredientRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("Product not found"));

        // Проверка занятости
        List<Long> recipeIds = usageChecker.recipeIdsUsing(id);
        if (!recipeIds.isEmpty()) {
            // FIX (P1): заполняем usedIn — фронт показывает список блокирующих рецептов.
            throw new ProductInUseConflictException(
                    "PRODUCT_IN_USE: Product is used in recipes",
                    usageChecker.usedInRecipes(recipeIds));
        }

        // R3 (Fix-3): продукт, добавленный вручную в закупку похода (аптечка и т.п.),
        // тоже «занят» — отдаём PRODUCT_IN_USE со списком походов.
        usageChecker.assertNotUsedAsManualItem(id);

        // A1: soft-delete (tombstone для offline-клиентов), не физическое удаление.
        ingredient.setDeletedAt(java.time.LocalDateTime.now());
        ingredientRepository.save(ingredient);
        log.info("Deleted product: {} (id={})", ingredient.getName(), id);
    }

    /**
     * Нормализация кода привязки: пусто → null (отвязать), иначе trim.
     * Код обязан существовать в локальном справочнике — иначе продукт выглядел бы привязанным,
     * а синхронизация молча не находила бы цен (ровно та боль, что была с id значений фильтра).
     */
    private String normalizeEmisCode(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String code = raw.trim();
        if (!emisCatalogService.exists(code)) {
            throw new com.provision.exception.ValidationException(
                    "VALIDATION_ERROR: позиция ЕМИСС " + code + " не найдена в локальном справочнике. "
                    + "Выберите позицию из поиска; если её нет — сначала выполните синхронизацию");
        }
        return code;
    }

    /**
     * k968: картинка продукта. Пусто → null (убрать), иначе — только http(s)-ссылка
     * длиной до 2048. Валидация продублирована здесь, а не только в DTO: сервис
     * зовут и из импорта/тестов, и «битая» ссылка не должна попасть в БД в обход API.
     */
    private String normalizeImageUrl(String raw) {
        if (raw == null) {
            return null;
        }
        String url = raw.trim();
        if (url.isEmpty()) {
            return null;
        }
        if (!(url.startsWith("http://") || url.startsWith("https://")) || url.length() > 2048) {
            throw new com.provision.exception.ValidationException(
                    "VALIDATION_ERROR: imageUrl должна быть http(s)-ссылкой до 2048 символов");
        }
        return url;
    }

    private String normalizeName(String name) {
        return name.toLowerCase()
                .replace('ё', 'е')
                .replaceAll("\\s+", " ")
                .trim();
    }
}
