/** k2169: текст pre-commit хука и его чистые части (для тестов). */

/** Из списка изменённых путей - только сид-файлы библиотеки блюд. */
export function changedSeedFiles(paths = []) {
  return paths.filter((p) => /^scripts\/dish-library\/recipes-.*\.json$/.test(String(p)));
}

export function hookBody() {
  return `#!/bin/sh
# Установлено scripts/install-hooks.mjs: коммит только при чистом guard.
node scripts/guard.mjs --strict || {
  echo ""
  echo "guard НЕ чист - коммит запрещён. Разберись с замечаниями выше."
  echo "Осознанный обход: git commit --no-verify (только для аварийной починки самого guard)."
  exit 1
}
node scripts/lint-budget.mjs || {
  echo ""
  echo "линт-бюджет превышен - коммит запрещён."
  echo "Обход --no-verify запрещён как норма: красный бюджет закрывается долгом под карточкой:"
  echo "  node scripts/lint-budget.mjs --debt <k-id> --rule <правило> --files <файлы> --reason '<причина>' [--until YYYY-MM-DD]"
  exit 1
}
# k2209: покрытие проверяем по последнему локальному прогону, если он есть (полный прогон в хуке слишком дорог).
if [ -f coverage/coverage-summary.json ]; then
  node scripts/coverage-gate.mjs || {
    echo ""
    echo "покрытие ниже baseline - коммит запрещён (npm run test:coverage обновит числа)."
    exit 1
  }
fi
node scripts/dep-budget.mjs || {
  echo ""
  echo "нарушений зависимостей больше бюджета - коммит запрещён (бюджет можно только уменьшать)."
  exit 1
}
# k2169: изменённые сид-файлы библиотеки блюд прогоняются через валидатор.
changed_seeds=$(git diff --cached --name-only --diff-filter=ACM | grep -E '^scripts/dish-library/recipes-.*[.]json$' || true)
if [ -n "$changed_seeds" ]; then
  if [ ! -f tmp/catalog.json ]; then
    echo "предупреждение: нет tmp/catalog.json - валидатор сида пропущен (node scripts/backend.mjs ensure)."
  else
    for f in $changed_seeds; do
      node scripts/dish-library/validate-seed.mjs --seed "$f" --catalog tmp/catalog.json || {
        echo "сид $f не проходит валидатор - коммит запрещён."
        exit 1
      }
    done
  fi
fi
`;
}
