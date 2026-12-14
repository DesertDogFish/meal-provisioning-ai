-- k2926: «Любимые блюда» — персональная отметка блюда пользователем.
-- Каталог общий, отметка личная: составной ключ (user_id, recipe_id) и есть
-- «одна отметка на человека и блюдо» (повторный PUT не плодит строк).
-- ON DELETE CASCADE: удаление пользователя или физическое удаление блюда
-- убирает отметки. Мягкое удаление (recipes.deleted_at) сюда не относится —
-- такие блюда отсекает @SQLRestriction в выборках.
CREATE TABLE recipe_favorites (
    user_id    BIGINT NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    recipe_id  BIGINT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, recipe_id)
);

CREATE INDEX idx_recipe_favorites_user ON recipe_favorites(user_id);
