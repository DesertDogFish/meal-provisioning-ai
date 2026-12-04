package com.provision.controller;

import com.provision.service.importcsv.RecipeImportService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Задача recipe-import-sources, подзадача 5: REST импорта рецептов со страниц.
 *
 * Один эндпоинт, а не три из плана задачи: «прогресс» и «очередь» не понадобились —
 * импорт синхронный и по одному URL занимает секунды, а очередь тамбура уже
 * отдаёт существующий {@code GET /admin/staging}. Добавлять эндпоинты «на будущее»
 * значит заводить код, который никто не вызывает.
 */
@RestController
@RequestMapping("/api/v1/admin/import/recipes")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class RecipeImportWebController {

    private final RecipeImportService importService;

    /** Тело: {"urls": ["https://..."]}. */
    public record ImportRequest(List<String> urls) {}

    @PostMapping
    public RecipeImportService.ImportRun importFromUrls(@RequestBody ImportRequest request) {
        List<String> urls = request == null || request.urls() == null ? List.of() : request.urls();
        return importService.importUrls(urls);
    }
}
