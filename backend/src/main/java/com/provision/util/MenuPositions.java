package com.provision.util;

import java.util.ArrayList;
import java.util.List;
import java.util.function.BiConsumer;

/**
 * k3059 (§7а, владелец 14.12.2026): порядок в меню похода.
 *
 * <p>У строки есть явная {@code position} (порядок перетаскивания) и
 * унаследованный порядок (у блюда - {@code sortOrder}, у ручной позиции - id).
 * Одно правило на весь бэкенд: пока position не задана, показываем как раньше;
 * как только день переставили, позиции дня становятся плотными 0..n-1.</p>
 *
 * <p>Плотная перенумерация важна: вставка «на место N» без сдвига соседей дала
 * бы дубли позиций, и порядок после перезагрузки зависел бы от id.</p>
 */
public final class MenuPositions {

    private MenuPositions() {
    }

    /**
     * Позиция для сортировки: явная, иначе унаследованная.
     * Унаследованного значения нет - строка уходит в конец (не в начало).
     */
    public static long effective(Integer position, Long legacy) {
        if (position != null) {
            return position;
        }
        return legacy != null ? legacy : Long.MAX_VALUE;
    }

    /** Место вставки: запрошенное зажимается в [0, size], а не падает 400. */
    public static int insertIndex(int requested, int size) {
        return Math.max(0, Math.min(requested, size));
    }

    /** Вставить moved в копию списка на место position (список уже без moved). */
    public static <T> List<T> placeAt(List<T> orderedOthers, T moved, int position) {
        List<T> result = new ArrayList<>(orderedOthers);
        result.add(insertIndex(position, result.size()), moved);
        return result;
    }

    /** Перенумеровать список 0..n-1 в порядке отображения. */
    public static <T> void renumber(List<T> ordered, BiConsumer<T, Integer> setter) {
        for (int i = 0; i < ordered.size(); i++) {
            setter.accept(ordered.get(i), i);
        }
    }
}
