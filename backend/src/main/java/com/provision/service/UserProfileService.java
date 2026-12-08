package com.provision.service;

import com.provision.dto.auth.UserResponse;
import com.provision.dto.user.ChangePasswordRequest;
import com.provision.dto.user.UpdateProfileRequest;
import com.provision.entity.User;
import com.provision.exception.NotFoundException;
import com.provision.exception.UnauthorizedException;
import com.provision.exception.ValidationException;
import com.provision.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * k884: профиль пользователя и смена пароля.
 *
 * <p>Смена пароля НЕ инвалидирует выданные токены (по решению задачи): access/refresh
 * живут до истечения, как и раньше. Это осознанный компромисс — отзыв всех сессий
 * потребовал бы механизма версий токена/чёрного списка, которого в проекте нет.</p>
 *
 * <p>Аудит: отдельной таблицы аудита в проекте нет, поэтому пишем структурную запись
 * в лог (кто, когда, что) — по ней видно смену пароля и правку имени; сам пароль и
 * его хэш в лог не попадают никогда.</p>
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class UserProfileService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    /** Изменение имени/фамилии: пустое тело — 400, поля без значения не трогаем. */
    @Transactional
    public UserResponse updateProfile(Long userId, UpdateProfileRequest request) {
        if (request == null || request.isEmpty()) {
            throw new ValidationException("VALIDATION_ERROR: нечего обновлять — "
                    + "передайте firstName и/или lastName");
        }
        User user = requireUser(userId);
        if (request.firstName() != null) {
            user.setFirstName(request.firstName().trim());
        }
        if (request.lastName() != null) {
            user.setLastName(request.lastName().trim());
        }
        userRepository.save(user);
        log.info("Профиль обновлён: userId={}, email={}, поля={}",
                user.getId(), user.getEmail(), changedFields(request));
        return toResponse(user);
    }

    /** Смена пароля: неверный текущий — 401, новый совпадает с текущим — 400. */
    @Transactional
    public void changePassword(Long userId, ChangePasswordRequest request) {
        User user = requireUser(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            log.warn("Смена пароля отклонена (неверный текущий пароль): userId={}, email={}",
                    user.getId(), user.getEmail());
            throw new UnauthorizedException("Invalid current password");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new ValidationException("VALIDATION_ERROR: новый пароль совпадает с текущим");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);
        log.info("Пароль изменён: userId={}, email={} (токены не отозваны)", user.getId(), user.getEmail());
    }

    private User requireUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("User not found with id: " + userId));
    }

    private static UserResponse toResponse(User user) {
        return new UserResponse(user.getId(), user.getEmail(),
                user.getFirstName(), user.getLastName(), user.getRole());
    }

    private static String changedFields(UpdateProfileRequest request) {
        if (request.firstName() != null && request.lastName() != null) return "firstName,lastName";
        return request.firstName() != null ? "firstName" : "lastName";
    }
}
