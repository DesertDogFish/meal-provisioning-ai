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

    /**
     * Без cascade: загрузка/удаление идут явными репозиториями; merge дня не должен каскадить в коллекцию.
     * position NULL идёт в конце (ORDER BY position ASC NULLS LAST, sort_order).
     */
    @OneToMany(mappedBy = "tripDay", orphanRemoval = true)

    @OrderBy("position ASC, sortOrder ASC")
    @Builder.Default
    private Set<TripMeal> meals = new LinkedHashSet<>();
}
