package com.provision.service.importcsv;

import com.provision.dto.recipe.RecipeRequest;
import com.provision.entity.Ingredient;
import com.provision.entity.MealType;
import com.provision.repository.IngredientAliasRepository;
import com.provision.repository.IngredientRepository;
import com.provision.service.ingredient.IngredientMatcher;
import com.provision.service.ingredient.IngredientPhraseParser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Преобразование строки CSV-импорта в {@link RecipeRequest} (R8: вынесено из
 * {@link RecipeCsvImportService} — там осталась оркестрация файла и отчётность).
 */
@Component
@RequiredArgsConstructor
public class RecipeCsvRowMapper {

    private final IngredientPhraseParser parser;
    private final IngredientMatcher matcher;
    private final IngredientRepository ingredientRepository;
    private final IngredientAliasRepository aliasRepository;

    /**
 * Порог уверенности для приёма SUGGESTED-совпадения.
 *
 * <p>0.75 — не с потолка: замер на живом импорте показал, что обычные падежи дают
 * ровно этот диапазон («моркови» → «Морковь» 86%, «огурцов свежих» → «Огурцы свежие»
 * 79%, «риса» → «Рис» 75%). Порог 0.85 отсекал почти всё. 0.75 совпадает с
 * {@code fuzzy-threshold} матчера: импорт и экран «Разобрать» принимают одно и то же.
 *
 * <p>Защита от близнецов остаётся: «Молоко» ↔ «Молоко топлёное» даёт ~0.55 и не
 * проходит. Каждый приём пишется в предупреждения — пользователь видит, что совпало
 * неточно.
 */
    static final double FUZZY_ACCEPT_THRESHOLD = 0.75;

    /** Обрезать и обнулить null-строку (общий для импорта и разбора строки). */
    public static String safe(String s) {
        return s == null ? "" : s.trim();
    }

    /** Строка CSV → запрос на создание рецепта; {@code null} — строку импортировать нельзя. */
    public RecipeRequest toRecipeRequest(RecipeCsvImportService.Row row, List<String> warnings) {
        String name = safe(row.name());
        if (name.isEmpty()) {
            warnings.add("Пустое название рецепта");
            return null;
        }

        MealType mealType = parseMealType(row.mealType(), warnings);
        if (mealType == null) {
            warnings.add("Тип приёма не распознан: «" + safe(row.mealType()) + "»");
            return null;
        }

        List<RecipeRequest.RecipeIngredientItem> items = resolveIngredients(row.ingredients(), warnings);
        if (items.isEmpty()) {
            warnings.add("Ни один ингредиент не распознан — рецепт не создан");
            return null;
        }

        int servings = row.baseServings() == null || row.baseServings() < 1 ? 2 : row.baseServings();
        if (row.baseServings() == null) {
            warnings.add("Не указано число порций — принято 2");
        }

        return new RecipeRequest(
                name,
                mealType,
                safe(row.category()).isEmpty() ? null : safe(row.category()),
                row.cookMinutes(),
                servings,
                null,
                null,
                row.steps() == null || row.steps().isBlank() ? null : row.steps(),
                items
        );
    }

    /** Разобрать ячейку «состав» в пары (ingredientId, amount). */
    private List<RecipeRequest.RecipeIngredientItem> resolveIngredients(String cell, List<String> warnings) {
        List<RecipeRequest.RecipeIngredientItem> items = new ArrayList<>();
        if (cell == null || cell.isBlank()) return items;

        List<Ingredient> catalog = ingredientRepository.findAllOrderByname();

        for (String raw : cell.split("[;\\n]")) {
            String phrase = raw.trim();
            if (phrase.isEmpty()) continue;

            IngredientPhraseParser.ParsedPhrase parsed = parser.parse(phrase);
            if (parsed == null || parsed.name() == null || parsed.name().isBlank()) {
                warnings.add("Не разобрано: «" + phrase + "»");
                continue;
            }

            Ingredient found = findByAlias(parsed.nameNorm());
            IngredientMatcher.MatchResult match = null;

            if (found == null) {
                match = matcher.match(parsed, catalog);
                if (match == null || match.status() == IngredientMatcher.Status.UNRESOLVED) {
                    warnings.add("Продукт не найден: «" + parsed.name() + "»");
                    continue;
                }
                if (match.status() == IngredientMatcher.Status.SUGGESTED) {
                    if (match.confidence() < FUZZY_ACCEPT_THRESHOLD) {
                        warnings.add("Похожий продукт, но уверенность "
                                + Math.round(match.confidence() * 100) + "% < "
                                + Math.round(FUZZY_ACCEPT_THRESHOLD * 100) + "% (не применён): «"
                                + parsed.name() + "» → «" + match.ingredient().getName() + "»");
                        continue;
                    }
                    warnings.add("Принято по сходству "
                            + Math.round(match.confidence() * 100) + "%: «"
                            + parsed.name() + "» → «" + match.ingredient().getName() + "»");
                }
                found = match.ingredient();
            }

            if (parsed.isVague() || (match != null && match.amount() == null)) {
                warnings.add("Без количества: «" + parsed.name() + "» — не добавлено в состав");
                continue;
            }

            BigDecimal amount = match != null ? match.amount() : amountFor(parsed, found, warnings);
            if (amount == null) continue;

            items.add(new RecipeRequest.RecipeIngredientItem(found.getId(), amount));
        }
        return items;
    }

    /** Поиск по синониму: «гречка» → продукт «Гречневая крупа». */
    private Ingredient findByAlias(String nameNorm) {
        if (nameNorm == null || nameNorm.isBlank()) return null;
        return aliasRepository.findByAliasNorm(nameNorm)
                .map(a -> ingredientRepository.findById(a.getIngredientId()).orElse(null))
                .orElse(null);
    }

    /** Пересчёт количества в единицу продукта для пути «через синоним», где */
    private BigDecimal amountFor(IngredientPhraseParser.ParsedPhrase parsed, Ingredient ingredient,
                                 List<String> warnings) {
        BigDecimal amount = parsed.amount();
        if (amount == null) return null;

        String rawUnit = parsed.unitRaw();
        if (rawUnit == null || rawUnit.isBlank()) {
            return amount;
        }
        String unit = rawUnit.trim().toLowerCase().replace('ё', 'е');
        boolean grams = unit.startsWith("г");
        boolean millis = unit.startsWith("мл");
        boolean kilos = unit.startsWith("кг");
        boolean litres = unit.equals("л") || unit.startsWith("литр");

        return switch (ingredient.getUnit()) {
            case KG -> {
                if (grams) yield amount.movePointLeft(3);
                if (kilos) yield amount;
                yield rejectUnit(rawUnit, ingredient, warnings);
            }
            case L -> {
                if (millis) yield amount.movePointLeft(3);
                if (litres) yield amount;
                yield rejectUnit(rawUnit, ingredient, warnings);
            }
            case PCS, PACK -> {
                if (unit.startsWith("шт") || unit.startsWith("пач")) yield amount;
                yield rejectUnit(rawUnit, ingredient, warnings);
            }
        };
    }

    private BigDecimal rejectUnit(String rawUnit, Ingredient ingredient, List<String> warnings) {
        warnings.add("Не удалось пересчитать «" + rawUnit + "» в единицу продукта «"
                + ingredient.getName() + "» (" + ingredient.getUnit() + ") — не добавлено");
        return null;
    }

    private MealType parseMealType(String raw, List<String> warnings) {
        String v = safe(raw).toUpperCase().replace('Ё', 'Е');
        if (v.isEmpty()) return null;
        return switch (v) {
            case "BREAKFAST", "ЗАВТРАК" -> MealType.BREAKFAST;
            case "LUNCH", "ОБЕД" -> MealType.LUNCH;
            case "DINNER", "УЖИН" -> MealType.DINNER;
            case "SNACK", "ПЕРЕКУС" -> MealType.SNACK;
            default -> null;
        };
    }
}
