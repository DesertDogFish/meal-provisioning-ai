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
 *
 * <p>Ключевое решение не изменилось: строки ингредиентов разбирает уже существующий
 * {@link IngredientPhraseParser} и матчит {@link IngredientMatcher} — тот же код,
 * что работает на экране «Разобрать». Несматченный ингредиент НЕ выбрасывается молча —
 * он попадает в предупреждения строки, чтобы владелец видел, что именно не попало
 * в рецепт.</p>
 */
@Component
@RequiredArgsConstructor
public class RecipeCsvRowMapper {

    private final IngredientPhraseParser parser;
    private final IngredientMatcher matcher;
    private final IngredientRepository ingredientRepository;
    private final IngredientAliasRepository aliasRepository;

    /**
     * Порог уверенности для приёма SUGGESTED-совпадения (решение владельца
     * 04.12.2026: «и suggested тоже»).
     *
     * 0.75 — НЕ взято с потолка. Замер на живом импорте образца показал, что
     * обычные падежи дают ровно этот диапазон:
     * <pre>
     *   «моркови»   → «Морковь»            86%  (именительный совпал в основе)
     *   «огурцов свежих» → «Огурцы свежие» 79%
     *   «муки пшеничной» → «Мука пшеничная» 79%
     *   «гречневой крупы» → «Гречневая крупа» 80%
     *   «риса»      → «Рис»                75%
     * </pre>
     * Порог 0.85 отсекал почти всё (падало 4 строки из 4): цифра была выбрана
     * наугад. 0.75 — совпадает с {@code fuzzy-threshold} матчера, то есть
     * импорт и экран «Разобрать» принимают одно и то же.
     *
     * Защита от близнецов остаётся: «Молоко» ↔ «Молоко топлёное» даёт ~0.55,
     * и такие пары не проходят. Плюс каждый приём пишется в предупреждения —
     * пользователь видит, что именно совпало неточно.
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
                null,   // caloriesPerServing — deprecated, считается из продуктов
                null,   // description
                row.steps() == null || row.steps().isBlank() ? null : row.steps(), // instructions
                items
        );
    }

    /**
     * Разобрать ячейку «состав» в пары (ingredientId, amount).
     *
     * ВАЖНО о формате ячейки: количество идёт ПЕРЕД названием — «150 г гречки»,
     * а не «гречка 150 г». Это формат {@link IngredientPhraseParser}, который
     * проектировался под строки рецептов («3/4 стакана сахара»), и он же
     * используется на экране «Разобрать». Проверено прогоном: при обратном
     * порядке парсер читает «Гречка 100» как название и ничего не находит.
     * Образец формата — `docs/examples/recipes-import-sample.csv`.
     *
     * Поиск продукта идёт в три шага (решение владельца 04.12.2026):
     * <ol>
     *   <li><b>Синоним</b> — «гречка» → «Гречневая крупа». Точная связь,
     *       заведённая руками; самое надёжное и применяется молча.</li>
     *   <li><b>Точное совпадение</b> по нормализованному имени.</li>
     *   <li><b>SUGGESTED</b> («похоже, но не точно») — применяется ТОЛЬКО при
     *       уверенности ≥ {@link #FUZZY_ACCEPT_THRESHOLD} и ВСЕГДА с
     *       предупреждением. Ниже порога — отказ: угадывать состав рецепта
     *       опаснее, чем пропустить строку.</li>
     * </ol>
     *
     * Несматченные части идут в предупреждения: пользователь должен видеть,
     * что «соль по вкусу» или опечатка не попали в рецепт, а не обнаружить
     * дыру уже после приготовления.
     */
    private List<RecipeRequest.RecipeIngredientItem> resolveIngredients(String cell, List<String> warnings) {
        List<RecipeRequest.RecipeIngredientItem> items = new ArrayList<>();
        if (cell == null || cell.isBlank()) return items;

        // Справочник читаем один раз на строку: импорт файла на 100 рецептов
        // не должен делать 500 запросов findAll.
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

            // amount из матчера уже пересчитан в единицу продукта
            // (200 мл молока → 0.2 L); сырое число из фразы брать нельзя.
            // Для пути через синоним матчера нет — пересчитываем сами.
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

    /**
     * Пересчёт количества в единицу продукта для пути «через синоним», где
     * matcher не вызывался (его {@code convert} — приватный).
     *
     * Поддержаны только однозначные случаи, и это осознанно:
     * <ul>
     *   <li>продукт в KG и указаны граммы → г/1000;</li>
     *   <li>продукт в L и указаны миллилитры → мл/1000;</li>
     *   <li>единицы совпадают по смыслу (кг ↔ кг, л ↔ л, шт ↔ шт).</li>
     * </ul>
     * Всё остальное (шт продукта против граммов в рецепте и наоборот) —
     * предупреждение, а не догадка: неверная единица испортит закупку хуже,
     * чем пропущенный ингредиент, который видно в отчёте.
     */
    private BigDecimal amountFor(IngredientPhraseParser.ParsedPhrase parsed, Ingredient ingredient,
                                 List<String> warnings) {
        BigDecimal amount = parsed.amount();
        if (amount == null) return null;

        String rawUnit = parsed.unitRaw();
        if (rawUnit == null || rawUnit.isBlank()) {
            // Единица не указана — число уже в единице продукта.
            return amount;
        }
        String unit = rawUnit.trim().toLowerCase().replace('ё', 'е');
        boolean grams = unit.startsWith("г");      // «г», «гр», «грамм»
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
        // Русские подписи из файла владельца, а не только коды enum.
        return switch (v) {
            case "BREAKFAST", "ЗАВТРАК" -> MealType.BREAKFAST;
            case "LUNCH", "ОБЕД" -> MealType.LUNCH;
            case "DINNER", "УЖИН" -> MealType.DINNER;
            case "SNACK", "ПЕРЕКУС" -> MealType.SNACK;
            default -> null;
        };
    }
}
