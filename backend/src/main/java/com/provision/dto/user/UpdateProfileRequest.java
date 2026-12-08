package com.provision.dto.user;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * k884: PATCH профиля. Семантика PATCH — «пришло поле, только его и меняем»:
 * {@code null} означает «оставить как есть», поэтому оба поля необязательны,
 * но хотя бы одно должно быть передано (проверяется в сервисе — 400).
 *
 * <p>Валидация имени: 2–100 символов, только буквы (включая кириллицу), пробел,
 * дефис и апостроф. Цифры и служебные символы отклоняются: имя — не логин, и
 * «Иван 2» в шапке интерфейса выглядит как баг.</p>
 */
public record UpdateProfileRequest(

        @Size(min = 2, max = 100, message = "Имя: от 2 до 100 символов")
        @Pattern(regexp = "^[\\p{L}\\p{M}][\\p{L}\\p{M}'’\\- ]{1,99}$",
                message = "Имя: допустимы буквы, пробел, дефис и апостроф")
        String firstName,

        @Size(min = 2, max = 100, message = "Фамилия: от 2 до 100 символов")
        @Pattern(regexp = "^[\\p{L}\\p{M}][\\p{L}\\p{M}'’\\- ]{1,99}$",
                message = "Фамилия: допустимы буквы, пробел, дефис и апостроф")
        String lastName
) {
    /** Ни одного поля — менять нечего. */
    public boolean isEmpty() {
        return firstName == null && lastName == null;
    }
}
