-- A1 (аудит 2026-12): soft-delete не должен оставлять «призраков» в данных, которые
-- раньше удалялись каскадом вместе со строкой каталога.
--
-- Жёсткое удаление ingredients/recipes запускало ON DELETE CASCADE у дочерних таблиц.
-- Теперь строка каталога остаётся (tombstone для /catalog/changes), поэтому тот же
-- каскад выполняем явно при первом UPDATE deleted_at. Семантика прежняя: RESTRICT-связи
-- (recipe_ingredients, trip_meals, trip_manual_items) по-прежнему блокируют удаление
-- в сервисе, а CASCADE-дети удаляются.
CREATE OR REPLACE FUNCTION cascade_soft_delete_children() RETURNS trigger AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        IF TG_TABLE_NAME = 'ingredients' THEN
            DELETE FROM ingredient_aliases WHERE ingredient_id = NEW.id;
            DELETE FROM ingredient_categories WHERE ingredient_id = NEW.id;
            DELETE FROM ingredient_mapping WHERE ingredient_id = NEW.id;
            DELETE FROM ingredient_prices WHERE ingredient_id = NEW.id;
            DELETE FROM trip_checklist_actual_qty WHERE ingredient_id = NEW.id;
            DELETE FROM trip_checklist_bought WHERE ingredient_id = NEW.id;
            DELETE FROM trip_ingredient_substitutions
                WHERE from_ingredient_id = NEW.id OR to_ingredient_id = NEW.id;
            DELETE FROM trip_price_overrides WHERE ingredient_id = NEW.id;
            DELETE FROM trip_shopping_exclusions WHERE ingredient_id = NEW.id;
        ELSIF TG_TABLE_NAME = 'recipes' THEN
            DELETE FROM recipe_ingredients WHERE recipe_id = NEW.id;
            DELETE FROM trip_ingredient_substitutions WHERE recipe_id = NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_soft_delete_children_ingredients ON ingredients;
CREATE TRIGGER trg_soft_delete_children_ingredients
    AFTER UPDATE OF deleted_at ON ingredients
    FOR EACH ROW EXECUTE FUNCTION cascade_soft_delete_children();

DROP TRIGGER IF EXISTS trg_soft_delete_children_recipes ON recipes;
CREATE TRIGGER trg_soft_delete_children_recipes
    AFTER UPDATE OF deleted_at ON recipes
    FOR EACH ROW EXECUTE FUNCTION cascade_soft_delete_children();
