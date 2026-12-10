package com.provision.dto.emis;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Точка цены ЕМИСС в ответе {@code GET /api/v1/admin/emis/products/{code}/prices} (BL-11).
 *
 * <p>Поля и их имена совпадают с JPA-сущностью {@code EmisPrice}, включая вычисляемое
 * {@code effectiveFrom} (первый день месяца наблюдения) — формат ответа клиента
 * (график в карточке продукта) менять нельзя.</p>
 *
 * @param id           идентификатор точки
 * @param emisCode     код классификатора ЕМИСС
 * @param regionCode   ОКАТО региона
 * @param periodYear   год наблюдения
 * @param periodMonth  месяц наблюдения (1..12)
 * @param price        цена в рублях за единицу позиции ЕМИСС
 * @param loadedAt     когда ряд был загружен в локальную копию
 * @param effectiveFrom первый день месяца наблюдения
 */
public record EmisPriceDto(Long id,
                           String emisCode,
                           String regionCode,
                           Integer periodYear,
                           Integer periodMonth,
                           BigDecimal price,
                           LocalDateTime loadedAt,
                           LocalDate effectiveFrom) {

    /** Сборка из сущности с сохранением вычисляемого поля {@code effectiveFrom}. */
    public static EmisPriceDto from(Long id, String emisCode, String regionCode,
                                    Integer periodYear, Integer periodMonth,
                                    BigDecimal price, LocalDateTime loadedAt) {
        LocalDate firstDay = periodYear == null || periodMonth == null
                ? null : LocalDate.of(periodYear, periodMonth, 1);
        return new EmisPriceDto(id, emisCode, regionCode, periodYear, periodMonth,
                price, loadedAt, firstDay);
    }
}
