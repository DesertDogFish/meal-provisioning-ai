package com.provision.dto.user;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** PATCH профиля: null — «оставить как есть», хотя бы одно поле обязательно (проверка в сервисе). */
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
