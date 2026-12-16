package com.provision.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * Оценка цены продукта, когда актуальной каталожной цены нет.
 *
 * <p>Средняя цена, введённая пользователем, постепенно корректирует базовую цену
 * товара, но каталожную цену НЕ перезаписывает: применяется только к позициям без
 * каталожной цены и без введённого факта в этом походе. Считается медиана, а не
 * среднее арифметическое — один выброс не должен утаскивать оценку. Результат в
 * минорной единице валюты (2 знака), как цены в API.
 */
final class PriceAverages {

    private PriceAverages() {}

    /**
     * Медиана переданных цен; пустой набор ({@code null} включительно) — {@code null}
     * <p>Чётное количество — среднее двух центральных значений, округление
     * HALF_UP до 2 знаков (то же правило, что у цен за единицу в API).</p>
     */
    static BigDecimal median(Collection<BigDecimal> prices) {
        if (prices == null || prices.isEmpty()) {
            return null;
        }
        List<BigDecimal> sorted = new ArrayList<>();
        for (BigDecimal p : prices) {
            if (p != null) {
                sorted.add(p);
            }
        }
        if (sorted.isEmpty()) {
            return null;
        }
        sorted.sort(BigDecimal::compareTo);
        int n = sorted.size();
        int mid = n / 2;
        if (n % 2 == 1) {
            return ShoppingRounding.scaleMoney(sorted.get(mid));
        }
        BigDecimal sum = sorted.get(mid - 1).add(sorted.get(mid));
        return ShoppingRounding.divideMoney(sum, BigDecimal.valueOf(2));
    }
}
