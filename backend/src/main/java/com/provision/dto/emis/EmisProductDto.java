package com.provision.dto.emis;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Позиция локального справочника ЕМИСС для поиска при привязке продукта.
 * Цена и период показываются сразу; поиск работает по локальной БД.
 *
 * @param code код классификатора (хранится в {@code ingredients.emis_code})
 * @param name название позиции вместе с единицей («Фарш мясной, кг»)
 * @param unitLabel суффикс единицы («кг», «350 г», «шт.») — null, если не распознан
 * @param latestPrice самая свежая цена по региону — null, если данных нет
 * @param latestPriceDate первый день месяца самой свежей точки — null, если данных нет
 * @param pricePerUnit {@code latestPrice} на единицу продукта — null, если пересчёт невозможен
 * @param warning предупреждение о сомнительной паре; привязку не блокирует
 */
public record EmisProductDto(String code,
                             String name,
                             String unitLabel,
                             BigDecimal latestPrice,
                             LocalDate latestPriceDate,
                             BigDecimal pricePerUnit,
                             String warning) {

    /** Форма без контекста продукта — для {@code describe()} и всех прежних вызовов. */
    public EmisProductDto(String code, String name, String unitLabel,
                          BigDecimal latestPrice, LocalDate latestPriceDate) {
        this(code, name, unitLabel, latestPrice, latestPriceDate, null, null);
    }
}
