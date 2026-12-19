/** k2169: текст pre-commit хука и его чистые части (для тестов). */

export const COMMIT_TYPES = ['feat', 'fix', 'refactor', 'test', 'docs', 'chore', 'ci', 'perf'];
export const MAX_SUBJECT_LENGTH = 100;
// Scope как в CI: [a-z0-9._/-]+ - k-id проходит, заглавные буквы и пробелы нет.
export const COMMIT_SUBJECT_RE = new RegExp(`^(${COMMIT_TYPES.join('|')})(\\([a-z0-9._/-]+\\))?!?: .+$`);
export const COMMIT_FORMAT_EXAMPLE = 'fix(k2457): плавный бегунок в этапах похода';

/** Первая содержательная строка сообщения: пустые строки и git-комментарии пропускаются. */
export function commitSubject(message) {
  const line = String(message ?? '')
    .split(/\r?\n/)
    .find((l) => l.trim() && !l.trimStart().startsWith('#'));
  return (line ?? '').trim();
}

/**
 * k2564: проверка заголовка коммита. null - всё в порядке, иначе текст ошибки с примером.
 * Длину считаем в code points: «100 символов» в CI, а не UTF-16 единицы.
 */
export function commitSubjectProblem(message) {
  const subject = commitSubject(message);
  if (!subject) return 'пустое сообщение коммита: нужен заголовок, например ' + COMMIT_FORMAT_EXAMPLE;
  if (!COMMIT_SUBJECT_RE.test(subject)) {
    return `Заголовок не соответствует Conventional Commits: "${subject}"`;
  }
  const length = [...subject].length;
  if (length > MAX_SUBJECT_LENGTH) {
    return `Заголовок длиннее ${MAX_SUBJECT_LENGTH} символов: ${length}`;
  }
  return null;
}

/** Из списка изменённых путей - только сид-файлы библиотеки блюд. */
export function changedSeedFiles(paths = []) {
  return paths.filter((p) => /^scripts\/dish-library\/recipes-.*\.json$/.test(String(p)));
}

export function hookBody() {
  return `#!/bin/sh
# Установлено scripts/install-hooks.mjs: коммит только при чистом guard.
# process-14.12: staged ⊆ файлы карточки (только продуктовые пути; override — DSH_OWNER_COMMIT_REASON).
node scripts/check-staged-scope.mjs || {
  echo ""
  echo "staged вне scope карточки - коммит запрещён (см. подсказку выше)."
  exit 1
}
node scripts/guard.mjs --strict --pre-commit || {
  echo ""
  echo "guard НЕ чист - коммит запрещён. Разберись с замечаниями выше."
  echo "--no-verify не является разрешённым обходом: причина и план починки обязаны быть в файле задачи, а CI всё равно поймает."
  exit 1
}
# k5889: продуктовые проверки (lint, покрытие, зависимости, дубли) — только когда staged затрагивает продукт.
# Правка бандла/процесса (dsh-orchestrator/**, scripts/, docs/, tasks/) продукт не трогает и эти гейты не зовёт.
staged_product=$(git diff --cached --name-only --diff-filter=ACM | grep -E '^(src|backend|e2e)/' || true)
if [ -n "$staged_product" ]; then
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
      echo "покрытие ниже baseline или отчёт старше последнего коммита в src/ - коммит запрещён (npm run test:coverage обновит числа)."
      exit 1
    }
  fi
  node scripts/dep-budget.mjs || {
    echo ""
    echo "нарушений зависимостей больше бюджета - коммит запрещён (бюджет можно только уменьшать)."
    exit 1
  }
  # process-14.12: дубли (jscpd) — только когда коммит трогает продуктовые пути: полный скан дорог.
  node scripts/dup-budget.mjs || {
    echo ""
    echo "дублирование выше бюджета - коммит запрещён (вынеси общее в хелпер)."
    exit 1
  }
fi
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

/**
 * process-14.12: pre-push — быстрые проверки, которые CI делает ПОСЛЕ пуша.
 * Причина: пуш упал на «New files in src/utils|api|components are missing from
 * coverage.include (BL-34 R5)» — локально это никто не запускал до отправки.
 */
export function prePushHookBody() {
  return `#!/bin/sh
# Установлено scripts/install-hooks.mjs: проверки перед push (как CI, без ожидания CI).
node scripts/check-coverage-include.mjs || {
  echo ""
  echo "новые файлы src/utils|api|components не в coverage.include (BL-34 R5) - push запрещён."
  echo "Добавь их в coverage.include в vitest.config.ts или (legacy) в scripts/coverage-include-legacy.txt."
  exit 1
}
node scripts/guard.mjs --strict --ci || {
  echo ""
  echo "guard --strict --ci НЕ чист - push запрещён: CI job Process Guard упадёт так же."
  exit 1
}
`;
}

/** Маркер хуков плагина: hook_install пишет его в тело первым комментарием (k5866). */
const PLUGIN_HOOK_MARKER = '# dsh-orchestrator';

/**
 * k4612 (#14): установленный хук должен быть от генератора, а pre-commit - с --pre-commit.
 * Старый pre-commit зовёт guard без флага, и пуш-правило блокирует локальный коммит
 * (дедлок «нельзя закоммитить доску, пока не пушил»). null - хук в порядке.
 *
 * k5866: хуки ставит и плагин (hook_install): его тело помечено PLUGIN_HOOK_MARKER и зовёт
 * CLI пакета, где pre-commit уже идёт с --pre-commit. Маркер install-hooks.mjs нужен только
 * старым хукам - удалить, когда их снимут.
 */
export function hookBodyProblem(name, body) {
  const text = String(body ?? '');
  if (text.includes(PLUGIN_HOOK_MARKER)) {
    return text.includes('hook ' + name) ? null : `${name}: хук плагина не зовёт CLI пакета для этого хука`;
  }
  if (!text.includes('scripts/install-hooks.mjs')) return `${name} не установлен или не от генератора`;
  if (name === 'pre-commit' && !/guard\.mjs --strict --pre-commit/.test(text)) {
    return 'pre-commit старой версии: guard без --pre-commit (пуш-гейт блокирует локальный коммит)';
  }
  return null;
}

/** k2564: текст commit-msg хука - заголовок проверяется до записи коммита, а не после пуша. */
export function commitMsgHookBody() {
  return `#!/bin/sh
# Установлено scripts/install-hooks.mjs (k2564): заголовок коммита по Conventional Commits.
node scripts/check-commit-msg.mjs "$1" || exit 1
`;
}
