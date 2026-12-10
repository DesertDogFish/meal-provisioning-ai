package com.provision.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * k1644 п.4: «средняя цена продукта» из фактически введённых пользователем цен.
 *
 * <p>Медиана, а не среднее арифметическое: один выброс (опечатка/акция) не должен
 * утаскивать оценку далеко от реальной цены.</p>
 */
@DisplayName("k1644: медиана введённых цен продукта")
class PriceAveragesTest {

    private static List<BigDecimal> prices(String... values) {
        return Arrays.stream(values).map(BigDecimal::new).toList();
    }

    @Test
    @DisplayName("нечётное число цен → центральное значение")
    void oddCount() {
        assertThat(PriceAverages.median(prices("100.00", "200.00", "300.00")))
                .isEqualByComparingTo("200.00");
    }

    @Test
    @DisplayName("чётное число цен → среднее двух центральных, 2 знака")
    void evenCount() {
        assertThat(PriceAverages.median(prices("400", "500")))
                .isEqualByComparingTo("450.00");
        assertThat(PriceAverages.median(prices("10.10", "20.20", "30.30", "40.40")))
                .isEqualByComparingTo("25.25");
    }

    @Test
    @DisplayName("выброс не утаскивает оценку (50/50/50/1000 → 50, а не 287.5)")
    void outlierResistant() {
        assertThat(PriceAverages.median(prices("50", "50", "50", "1000")))
                .isEqualByComparingTo("50.00");
    }

    @Test
    @DisplayName("нет цен (null/пусто/все null) → оценки нет, null")
    void noPrices() {
        assertThat(PriceAverages.median(null)).isNull();
        assertThat(PriceAverages.median(List.of())).isNull();
        assertThat(PriceAverages.median(Arrays.asList(null, null))).isNull();
    }

    @Test
    @DisplayName("порядок входа не важен")
    void orderIndependent() {
        assertThat(PriceAverages.median(prices("300", "100", "200")))
                .isEqualByComparingTo("200.00");
    }
}
