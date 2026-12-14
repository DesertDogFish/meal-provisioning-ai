package com.provision.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.ResourceLock;
import org.junit.jupiter.api.parallel.Resources;

import java.util.Locale;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * k1734: ключ категории — ОДНО определение на Java, JS и PostgreSQL.
 *
 * <p>Полная нормализация ({@code lower(btrim(name))}) в БД и JS проверяются
 * {@code RecipeCategoryMigrationTest#v60KeepsTabAndNbspAsDifferentKey} и
 * {@code src/api/recipeCategories.test.ts}; здесь — Java-половина контракта: класс
 * нормализации даёт ровно один ключ на «ВЫПЕЧКА», «Выпечка», «выпечка » и НЕ дает
 * ключа для таба/NBSP (как {@code btrim()} в PostgreSQL).</p>
 */
@DisplayName("k1734: нормализация ключа категории (Java)")
class RecipeCategoryNormalizeKeyTest {

    @Test
    @DisplayName("регистр и обычные пробелы по краям — один ключ")
    void caseAndSpacesAreOneKey() {
        String canon = RecipeCategoryService.slugOf("ВЫПЕЧКА");

        assertThat(RecipeCategoryService.slugOf("Выпечка")).isEqualTo(canon);
        assertThat(RecipeCategoryService.slugOf("выпечка ")).isEqualTo(canon);
        assertThat(RecipeCategoryService.slugOf("  выпечка  ")).isEqualTo(canon);
        assertThat(canon).isEqualTo("выпечка");
    }

    @Test
    @DisplayName("таб и NBSP по краям НЕ срезаются — как btrim() в PostgreSQL")
    void tabAndNbspAreNotTrimmed() {
        assertThat(RecipeCategoryService.normalizeKey("\tA")).isEqualTo("\tA");
        assertThat(RecipeCategoryService.normalizeKey("\u00A0A")).isEqualTo("\u00A0A");
        assertThat(RecipeCategoryService.slugOf("\tВЫПЕЧКА")).isNotEqualTo(RecipeCategoryService.slugOf("ВЫПЕЧКА"));
        assertThat(RecipeCategoryService.slugOf("\u00A0ВЫПЕЧКА"))
                .isNotEqualTo(RecipeCategoryService.slugOf("ВЫПЕЧКА"));
    }

    @Test
    @ResourceLock(Resources.GLOBAL) // меняет Locale.setDefault — глобальное состояние JVM
    @DisplayName("нижний регистр — по правилам PostgreSQL (Locale.ROOT), а не по локали JVM")
    void lowercaseIgnoresJvmLocale() {
        // Турецкая локаль JVM «I» → «ı»; PostgreSQL так не делает — ключ обязан совпасть с индексом.
        Locale before = Locale.getDefault();
        try {
            Locale.setDefault(new Locale("tr", "TR"));
            assertThat(RecipeCategoryService.slugOf("IСПРАВКА"))
                    .isEqualTo("iСправка".toLowerCase(Locale.ROOT));
        } finally {
            Locale.setDefault(before);
        }
    }
}
