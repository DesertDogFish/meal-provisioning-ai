package com.provision.controller;

import com.provision.dto.recipe.RecipeCategoryDto;
import com.provision.service.RecipeCategoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * k698: справочник категорий блюд. Чтение — всем аутентифицированным (как
 * {@code GET /recipes}); CRUD категорий пока не нужен: категории создаются
 * неявно при сохранении рецепта и только из миграции.
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class RecipeCategoryController {

    private final RecipeCategoryService recipeCategoryService;

    @GetMapping("/recipe-categories")
    public List<RecipeCategoryDto> list() {
        return recipeCategoryService.list();
    }
}
