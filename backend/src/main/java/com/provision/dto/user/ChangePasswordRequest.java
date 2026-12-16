package com.provision.dto.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Смена пароля: текущий проверяется в сервисе, новый — 8–100 символов, как при регистрации. */
public record ChangePasswordRequest(

        @NotBlank
        String currentPassword,

        @NotBlank
        @Size(min = 8, max = 100, message = "size must be between 8 and 100 characters")
        String newPassword
) {}
