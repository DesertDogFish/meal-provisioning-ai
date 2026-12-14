package com.provision.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * k2926: строка {@code recipe_favorites} — «это блюдо у меня в любимых».
 *
 * <p>Ресурс не имеет собственного id: адрес отметки — пара из
 * {@link RecipeFavoriteId}. Поэтому у сущности только составной ключ и время
 * создания; сами блюда и пользователи читаются через него.</p>
 */
@Entity
@Table(name = "recipe_favorites")
@Getter
@Setter
@NoArgsConstructor
public class RecipeFavorite {

    @EmbeddedId
    private RecipeFavoriteId id;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public RecipeFavorite(RecipeFavoriteId id) {
        this.id = id;
    }

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
