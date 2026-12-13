package com.provision.controller;

import com.provision.entity.IngredientMapping;
import com.provision.entity.ResolutionDecision;
import com.provision.service.ingredient.RecipeResolutionService;
import com.provision.service.ingredient.RecipeResolutionService.DecisionView;
import com.provision.service.ingredient.RecipeResolutionService.ResolutionReport;
import com.provision.service.ingredient.RecipeResolutionService.ResolutionSummary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Задача recipe-ingredient-resolution, подзадачи 4–5.
 *
 * Эндпоинты экрана «Разобрать». Все — ADMIN: экран работает с глобальным
 * каталогом продуктов, а не с данными конкретного похода.
 *
 * <b>Почему прогон — POST, а не GET.</b> Он может писать в кэш маппинга, а GET
 * с побочными эффектами ломает кэширование и ожидания клиентов. Чтение отчёта
 * без записи осталось на GET ({@code /resolution?writeCache=false}).
 */
@RestController
@RequestMapping("/api/v1/admin/resolution")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class ResolutionController {

    private final RecipeResolutionService resolutionService;

    /**
     * Запустить разбор.
     *
     * @param writeCache писать ли точные совпадения в кэш (по умолчанию да)
     */
    @PostMapping("/run")
    public ResponseEntity<ResolutionReport> run(
            @RequestParam(name = "writeCache", defaultValue = "true") boolean writeCache) {
        return ResponseEntity.ok(resolutionService.run(writeCache));
    }

    /** Прочитать отчёт без записи в кэш. */
    @GetMapping
    public ResponseEntity<ResolutionReport> report() {
        return ResponseEntity.ok(resolutionService.run(false));
    }

    /** Только цифры «решено N из M» — для бейджа. */
    @GetMapping("/summary")
    public ResponseEntity<ResolutionSummary> summary() {
        return ResponseEntity.ok(resolutionService.summary());
    }

    /**
     * k1697: решения по названиям (REJECTED / DEFERRED) для локальной БД
     * клиента. Отдельный ресурс, а не поля отчёта: решение живёт дольше прогона и
     * синкается между устройствами. k2484: TASTE убран («по вкусу» = 0),
     * старые строки БД читаются, но клиенту не отдаются.
     */
    @GetMapping("/decisions")
    public ResponseEntity<List<DecisionView>> decisions() {
        return ResponseEntity.ok(resolutionService.decisions());
    }

    /** Сохранить решение; повтор с тем же значением идемпотентен (upsert). */
    @PutMapping("/decisions")
    public ResponseEntity<DecisionView> setDecision(@Valid @RequestBody DecisionRequest body) {
        // Строка на границе (ADR 18: контроллер не отдаёт JPA-сущности, включая
        // вложенный enum сущности) → доменное значение внутри.
        return ResponseEntity.ok(resolutionService.setDecision(
                body.nameNorm(), body.externalName(),
                ResolutionDecision.Decision.valueOf(body.decision())));
    }

    /** Снять решение — «вернуть в работу». Повтор не падает. */
    @DeleteMapping("/decisions")
    public ResponseEntity<Void> clearDecision(
            @RequestParam String nameNorm,
            @RequestParam ResolutionDecision.Decision decision) {
        resolutionService.clearDecision(nameNorm, decision);
        return ResponseEntity.noContent().build();
    }

    /**
     * Применить решение человека: связать внешнее имя с продуктом.
     * Тело: { externalName, nameNorm?, ingredientId }.
     */
    @PostMapping("/apply")
    public ResponseEntity<Map<String, Object>> apply(@Valid @RequestBody ApplyRequest body) {
        var mapping = resolutionService.applyResolution(
                body.externalName(), body.nameNorm(), body.ingredientId(), IngredientMapping.Source.MANUAL);
        return ResponseEntity.ok(Map.of(
                "id", mapping.getId(),
                "nameNorm", mapping.getNameNorm(),
                "ingredientId", mapping.getIngredient().getId(),
                "ingredientName", mapping.getIngredient().getName()
        ));
    }

    public record ApplyRequest(
            @NotBlank String externalName,
            String nameNorm,
            @NotNull Long ingredientId
    ) {}

    public record DecisionRequest(
            @NotBlank String externalName,
            String nameNorm,
            @NotBlank
            @Pattern(regexp = "REJECTED|DEFERRED",
                    message = "decision must be REJECTED or DEFERRED")
            String decision
    ) {}
}
