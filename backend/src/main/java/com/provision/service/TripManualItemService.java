package com.provision.service;

import com.provision.dto.trip.ManualItemMoveRequest;
import com.provision.dto.trip.ManualItemRequest;
import com.provision.dto.trip.ManualItemResponse;
import com.provision.entity.Ingredient;
import com.provision.entity.Trip;
import com.provision.entity.TripDay;
import com.provision.entity.TripManualItem;
import com.provision.entity.User;
import com.provision.exception.ConflictException;
import com.provision.exception.NotFoundException;
import com.provision.repository.IngredientRepository;
import com.provision.repository.TripDayRepository;
import com.provision.repository.TripManualItemRepository;
import com.provision.repository.TripRepository;
import com.provision.repository.UserRepository;
import com.provision.util.MenuPositions;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Fix-2 (список 26.10, U40 / PLAN R3): ручные позиции закупки — продукты к дню
 * или ко всему походу вне блюд (аптечка, антисептик, топливо).
 *
 * Ownership: все операции только в рамках своего похода (чужой поход → 404,
 * шаблон TripService). День — только принадлежащий этому походу.
 *
 * AGENTS §9: ingredient резолвится в trip-scoped копию продукта, если она есть
 * у похода (иначе id позиции и id строки закупки из снепшот-рецепта не совпали бы
 * и один продукт дал бы две строки в агрегате).
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripManualItemService {

    private final TripRepository tripRepository;
    private final TripDayRepository tripDayRepository;
    private final IngredientRepository ingredientRepository;
    private final TripManualItemRepository manualItemRepository;
    private final UserRepository userRepository;

    /**
     * k3059: порядок отображения ручных позиций. Явная position главнее;
     * при равных (и для старых строк без position) решает id — прежний порядок.
     */
    private static final Comparator<TripManualItem> MANUAL_DISPLAY_ORDER =
            Comparator.comparingLong((TripManualItem i) -> MenuPositions.effective(i.getPosition(), i.getId()))
                    .thenComparing(TripManualItem::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    @Transactional(readOnly = true)
    public List<ManualItemResponse> getItems(Long tripId, Long userId) {
        Trip trip = requireOwnedTrip(tripId, userId);
        return manualItemRepository.findByTripIdWithRefs(trip.getId()).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public ManualItemResponse addItem(Long tripId, ManualItemRequest request, Long userId) {
        Trip trip = requireOwnedTrip(tripId, userId);

        TripDay day = null;
        if (request.dayId() != null) {
            day = tripDayRepository.findById(request.dayId())
                    .filter(d -> d.getTrip().getId().equals(trip.getId()))
                    .orElseThrow(() -> new NotFoundException("Trip day not found"));
        }

        Ingredient ingredient = ingredientRepository.findById(request.ingredientId())
                .orElseThrow(() -> new NotFoundException("Ingredient not found"));
        // AGENTS §9: глобальный продукт → trip-scoped копия похода (если создана)
        Ingredient resolved = ingredient.getTripId() == null
                ? ingredientRepository.findByTripIdAndSnapshotOf(trip.getId(), ingredient.getId())
                        .orElse(ingredient)
                : ingredient;

        User createdBy = userRepository.findById(userId).orElse(null);

        TripManualItem item = TripManualItem.builder()
                .trip(trip)
                .day(day)
                .ingredient(resolved)
                .amount(request.amount())
                .note(request.note())
                .createdBy(createdBy)
                // k3059: новая строка встаёт в конец своей группы (день или поход).
                .position(nextPosition(trip, day))
                .build();

        item = manualItemRepository.save(item);
        // B2: добавление продукта к дню/походу снимает утверждение меню.
        trip.setMenuApprovedAt(null);
        trip.setShoppingApprovedAt(null); // k1681: ручная позиция входит в закупку
        tripRepository.save(trip);
        log.info("Manual item added: trip={} day={} ingredient={} amount={}",
                tripId, request.dayId(), resolved.getId(), request.amount());
        return toResponse(item);
    }

    /**
     * k3059 (§7а, владелец 14.12.2026): перенос/перестановка ручной позиции.
     * {@code tripDayId} - целевой день, null = «на весь поход» (день у позиции
     * необязателен); {@code position} зажимается в границы целевой группы,
     * группа перенумеровывается плотно 0..n-1. Закупка и «Итог» не хранятся:
     * они считаются из позиций при чтении, поэтому после переноса достаточно
     * снять утверждения меню/закупки.
     *
     * <p>Права: владелец похода (совместных походов в модели нет); чужая
     * позиция/день - 404. Связи в БД, мешающие переносу, - 409.</p>
     */
    @Transactional
    public ManualItemResponse moveItem(Long tripId, Long itemId, ManualItemMoveRequest request, Long userId) {
        Trip trip = requireOwnedTrip(tripId, userId);
        TripManualItem item = manualItemRepository.findById(itemId)
                .filter(i -> i.getTrip().getId().equals(trip.getId()))
                .orElseThrow(() -> new NotFoundException("Manual item not found"));

        TripDay targetDay = null;
        if (request.tripDayId() != null) {
            targetDay = tripDayRepository.findById(request.tripDayId())
                    .filter(d -> d.getTrip().getId().equals(trip.getId()))
                    .orElseThrow(() -> new NotFoundException("Trip day not found"));
        }

        TripDay sourceDay = item.getDay();
        item.setDay(targetDay);
        try {
            item = manualItemRepository.saveAndFlush(item);
            renumberGroup(trip, targetDay, item, request.position());
            if (!Objects.equals(dayIdOf(sourceDay), dayIdOf(targetDay))) {
                renumberGroup(trip, sourceDay, null, 0);
            }
        } catch (DataIntegrityViolationException ex) {
            throw new ConflictException("MOVE_BLOCKED: позицию нельзя перенести из-за связей: "
                    + ex.getMostSpecificCause().getMessage());
        }

        trip.setMenuApprovedAt(null);
        trip.setShoppingApprovedAt(null);
        tripRepository.save(trip);
        log.info("Manual item moved: trip={} item={} day={} -> day={} position={}",
                tripId, itemId, dayIdOf(sourceDay), dayIdOf(targetDay), item.getPosition());
        return toResponse(item);
    }

    @Transactional
    public void deleteItem(Long tripId, Long itemId, Long userId) {
        Trip trip = requireOwnedTrip(tripId, userId);
        TripManualItem item = manualItemRepository.findById(itemId)
                .filter(i -> i.getTrip().getId().equals(trip.getId()))
                .orElseThrow(() -> new NotFoundException("Manual item not found"));
        manualItemRepository.delete(item);
        // B2: удаление продукта из дня/похода снимает утверждение меню.
        trip.setMenuApprovedAt(null);
        trip.setShoppingApprovedAt(null); // k1681: ручная позиция входит в закупку
        tripRepository.save(trip);
        log.info("Manual item deleted: trip={} item={}", tripId, itemId);
    }

    private Trip requireOwnedTrip(Long tripId, Long userId) {
        return tripRepository.findByIdAndUserId(tripId, userId)
                .orElseThrow(() -> new NotFoundException("Trip not found or access denied"));
    }

    private static Long dayIdOf(TripDay day) {
        return day == null ? null : day.getId();
    }

    /** Следующая позиция в группе «день или весь поход» — в конец, а не в начало. */
    private int nextPosition(Trip trip, TripDay day) {
        Long targetDayId = dayIdOf(day);
        return manualItemRepository.findByTripIdWithRefs(trip.getId()).stream()
                .filter(i -> Objects.equals(dayIdOf(i.getDay()), targetDayId))
                .mapToInt(i -> (int) MenuPositions.effective(i.getPosition(), i.getId()))
                .max()
                .orElse(-1) + 1;
    }

    /**
     * k3059: плотная перенумерация группы 0..n-1. {@code moved != null}
     * вставляется на {@code requested} место, {@code null} - уплотнение
     * оставшихся после переноса из группы.
     */
    private void renumberGroup(Trip trip, TripDay day, TripManualItem moved, int requested) {
        Long targetDayId = dayIdOf(day);
        List<TripManualItem> others = manualItemRepository.findByTripIdWithRefs(trip.getId()).stream()
                .filter(i -> Objects.equals(dayIdOf(i.getDay()), targetDayId))
                .filter(i -> moved == null || !Objects.equals(i.getId(), moved.getId()))
                .sorted(MANUAL_DISPLAY_ORDER)
                .toList();
        List<TripManualItem> ordered = moved == null
                ? others
                : MenuPositions.placeAt(others, moved, requested);
        MenuPositions.renumber(ordered, TripManualItem::setPosition);
    }

    private ManualItemResponse toResponse(TripManualItem item) {
        Ingredient ing = item.getIngredient();
        return new ManualItemResponse(
                item.getId(),
                item.getTrip().getId(),
                item.getDay() != null ? item.getDay().getId() : null,
                item.getPosition(),
                ing.getId(),
                ing.getName(),
                ing.getUnit().name(),
                item.getAmount(),
                item.getNote(),
                item.getCreatedAt()
        );
    }
}
