package com.provision.dto.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * k884: смена пароля из настроек. Текущий пароль проверяется в сервисе (401 при
 * неверном), новый — тот же контракт длины, что при регистрации (8–100), чтобы
 * правило было одно.
 */
public record ChangePasswordRequest(

        @NotBlank
        String currentPassword,

        @NotBlank
        @Size(min = 8, max = 100, message = "size must be between 8 and 100 characters")
        String newPassword
) {}
