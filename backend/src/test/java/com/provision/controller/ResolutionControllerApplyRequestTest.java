package com.provision.controller;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Аудит 2026-12 (A8): тело POST /resolution/apply валидируется на границе.
 * Пустые externalName/ingredientId должны давать 400 (MethodArgumentNotValid),
 * а не 500 из findById(null).
 */
class ResolutionControllerApplyRequestTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    @DisplayName("пустое тело → нарушения по externalName и ingredientId")
    void rejectsEmptyBody() {
        var violations = validator.validate(new ResolutionController.ApplyRequest(null, null, null));

        assertThat(violations)
                .extracting(v -> v.getPropertyPath().toString())
                .containsExactlyInAnyOrder("externalName", "ingredientId");
    }

    @Test
    @DisplayName("валидное тело проходит (nameNorm опционален)")
    void acceptsValidBody() {
        var violations = validator.validate(
                new ResolutionController.ApplyRequest("Мука пшеничная", null, 42L));

        assertThat(violations).isEmpty();
    }
}
