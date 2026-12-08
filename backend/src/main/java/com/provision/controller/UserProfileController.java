package com.provision.controller;

import com.provision.dto.auth.UserResponse;
import com.provision.dto.user.ChangePasswordRequest;
import com.provision.dto.user.UpdateProfileRequest;
import com.provision.entity.User;
import com.provision.exception.UnauthorizedException;
import com.provision.service.UserProfileService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * k884: профиль текущего пользователя — имя и смена пароля.
 *
 * <p>Только для владельца токена: id берётся из principal, а не из пути/тела —
 * иначе любой аутентифицированный пользователь мог бы править чужой профиль.</p>
 */
@RestController
@RequestMapping("/api/v1/users/me")
@RequiredArgsConstructor
public class UserProfileController {

    private final UserProfileService userProfileService;

    /** PATCH: переданные поля меняются, остальные остаются как были. */
    @PatchMapping
    public UserResponse updateProfile(
            @Valid @RequestBody UpdateProfileRequest request,
            @AuthenticationPrincipal User user
    ) {
        return userProfileService.updateProfile(requireUser(user), request);
    }

    /** 204 при успехе; 400 — слабый/совпадающий новый пароль; 401 — неверный текущий. */
    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(
            @Valid @RequestBody ChangePasswordRequest request,
            @AuthenticationPrincipal User user
    ) {
        userProfileService.changePassword(requireUser(user), request);
    }

    private static Long requireUser(User user) {
        if (user == null) {
            throw new UnauthorizedException("Not authenticated");
        }
        return user.getId();
    }
}
