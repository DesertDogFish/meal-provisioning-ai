package com.provision.entity;

import java.math.BigDecimal;

/**
 * Единицы измерения продукта. Конвертация в граммы — здесь: ядро расчётов работает с граммами.
 * KG/L → ×1000; PCS/PACK → ×{@code pieceWeightG}, без положительного веса — {@code null}.
 */
public enum UnitOfMeasure {
    KG,
    L,
    PCS,
    PACK;

    /** Граммов в одном килограмме (и — приближённо — в одном литре, см. javadoc enum). */
    public static final BigDecimal GRAMS_PER_KG = BigDecimal.valueOf(1000);

    /**
     * Граммов в одной единице измерения.
     *
     * @param pieceWeightG вес штуки/упаковки в граммах (для PCS/PACK); для KG/L игнорируется
     * @return коэффициент, либо {@code null}, если конвертация неизвестна
     *         (PCS/PACK без положительного pieceWeightG)
     */
    public BigDecimal gramsPerOne(BigDecimal pieceWeightG) {
        return switch (this) {
            case KG, L -> GRAMS_PER_KG;
            case PCS, PACK -> (pieceWeightG != null && pieceWeightG.signum() > 0)
                    ? pieceWeightG
                    : null;
        };
    }

    /**
     * Количество → граммы (без округления; scale результата = scale(amount) + scale(коэффициента)).
     *
     * @return граммы, либо {@code null}, если amount == null или конвертация неизвестна
     */
    public BigDecimal toGrams(BigDecimal amount, BigDecimal pieceWeightG) {
        if (amount == null) {
            return null;
        }
        BigDecimal per = gramsPerOne(pieceWeightG);
        return per == null ? null : amount.multiply(per);
    }
}
