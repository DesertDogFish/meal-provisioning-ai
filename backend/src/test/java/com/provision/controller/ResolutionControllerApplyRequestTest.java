package com.provision.controller;

import com.provision.exception.CatalogExceptionsHandler;
import com.provision.service.ingredient.RecipeResolutionService;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Аудит 2026-12 (A8): тело POST /resolution/apply валидируется на границе.
 * Пустые externalName/ingredientId должны давать 400 (MethodArgumentNotValid),
 * а не 500 из findById(null).
 */
class ResolutionControllerApplyRequestTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    @DisplayName("пустое тело -> нарушения по externalName и ingredientId")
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

    @Test
    @DisplayName("контракт: POST /apply с {} -> 400 ProblemDetail с errors, сервис не вызван")
    void emptyBodyReturns400() throws Exception {
        RecipeResolutionService service = mock(RecipeResolutionService.class);
        MockMvc mockMvc = MockMvcBuilders
                .standaloneSetup(new ResolutionController(service))
                .setControllerAdvice(new CatalogExceptionsHandler(new MockEnvironment()))
                .build();

        mockMvc.perform(post("/api/v1/admin/resolution/apply")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.title").value("Validation Error"))
                .andExpect(jsonPath("$.errors").isArray());

        verifyNoInteractions(service);
    }
}
