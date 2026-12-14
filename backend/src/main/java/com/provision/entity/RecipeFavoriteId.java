package com.provision.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;

/**
 * k2926: ключ отметки «блюдо в любимых» — пара «пользователь + блюдо».
 *
 * <p>Отметка персональная: каталог общий, а любимое у каждого своё. Составной
 * ключ делает повторную отметку идемпотентной на уровне БД (одна строка на пару).</p>
 */
@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class RecipeFavoriteId implements Serializable {

    @Column(name = "user_id")
    private Long userId;

    @Column(name = "recipe_id")
    private Long recipeId;
}
