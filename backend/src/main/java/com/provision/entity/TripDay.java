package com.provision.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;

@Entity
@Table(name = "trip_days", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"trip_id", "day_date"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TripDay {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    @Column(name = "day_date", nullable = false)
    private LocalDate dayDate;

    @Column(name = "people_override")
    private Integer peopleOverride;

    // k2384: без cascade. INSERT блюда делает явный tripMealRepository.saveAndFlush
    // (TripService.addMealsBatch), удаление держит orphanRemoval + FK ON DELETE CASCADE;
    // merge дня (tripDayRepository.save в updateDay) не должен каскадить в коллекцию.
    @OneToMany(mappedBy = "tripDay", orphanRemoval = true)
    // k3059 (§7а): порядок перетаскивания главнее. position NULL (старые строки) -
    // в конце по правилу Postgres ASC NULLS LAST, затем прежний sort_order.
    @OrderBy("position ASC, sortOrder ASC")
    @Builder.Default
    private Set<TripMeal> meals = new LinkedHashSet<>();
}
