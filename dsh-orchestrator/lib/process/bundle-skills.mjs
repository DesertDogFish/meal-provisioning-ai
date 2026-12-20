/**
 * k5978: процессные скилы живут в бандле, а не в каталоге проекта.
 *
 * Один реестр отвечает на два вопроса:
 * 1) какие процессные скилы отдаёт бандл (instructions/<name>/SKILL.md — их видит
 *    skill-filesystem через customSkillDirs пресета) и что каждый из них даёт;
 * 2) какие проектные (доменные) скилы доступны необязательно — только если в настройке
 *    product.skillsDir задан каталог и в нём реально есть файлы. В чистом репозитории
 *    без такого каталога бриф не получает ни одной висячей ссылки.
 */
import fs from 'node:fs';
import path from 'node:path';

import { BUNDLE_ROOT, productSkillsDir } from '../runtime-paths.mjs';

/** Процессные скилы бандла: имя = каталог instructions/<имя>/SKILL.md. */
export const BUNDLE_SKILLS = Object.freeze({
  'dsh-orchestrator': 'полный режим оркестратора: доска, флоу, пул, итерация, гейты',
  'principles': 'как принимать решения: врата, числа, одна точка правды, данные владельца',
  'kanban-workflow': 'карточка — единственный вход; колонки, флоу, декомпозиция, роли потоков',
  'coding-rules': 'R1–R12 и чистый код: тест до кода для бага, слои, размер, отчёт',
  'fix-bug': 'red→green: воспроизвести, падающий тест, минимальный фикс, регресс',
  'test-task': 'критичные тесты сейчас, остальное покрытие — отдельной карточкой',
  'create-task': 'как завести карточку с целью, критерием, границами и оценкой',
  'close-task': 'закрытие карточки и формат отчёта с числами',
  'subagent-brief': 'бриф потока через spawn_request/brief_set и приёмка отчёта',
  'retro': 'ретро итерации: факты, урок в правило, штатное закрытие iteration_close',
  'research-tools': 'как искать и оценивать инструменты, скилы и зависимости',
});

/** Корень инструкций пакета: его сканирует skill-filesystem (customSkillDirs). */
export const INSTRUCTIONS_ROOT = path.join(BUNDLE_ROOT, 'instructions');

/** Путь SKILL.md процессного скила бандла; неизвестное имя — ошибка, а не тихий пропуск. */
export function bundleSkillFile(name) {
  if (!Object.hasOwn(BUNDLE_SKILLS, name)) throw new TypeError('неизвестный процессный скил бандла: ' + String(name));
  return path.join(INSTRUCTIONS_ROOT, name, 'SKILL.md');
}

/** Имена процессных скилов бандла, у которых реально есть SKILL.md (для проверок). */
export function installedBundleSkills() {
  return Object.keys(BUNDLE_SKILLS).filter((name) => fs.existsSync(bundleSkillFile(name)));
}

/** Строки брифа: имя скила и одна строка о том, зачем он. Порядок сохраняем, дубли убираем. */
export function renderBundleSkillLines(names = []) {
  return [...new Set(names)].filter((name) => Object.hasOwn(BUNDLE_SKILLS, name))
    .map((name) => '- `' + name + '` (скил бандла) — ' + BUNDLE_SKILLS[name]);
}

/**
 * Проектные скилы из настроенного каталога: только существующие файлы, без README.
 * Нет каталога / пустая настройка / каталог пуст — пустой список, а не выдуманные пути.
 */
export function listProductSkills({ root = process.cwd(), settings } = {}) {
  const dir = productSkillsDir({ root, settings });
  if (!dir) return [];
  const base = path.resolve(root, dir);
  let entries;
  try {
    if (!fs.statSync(base).isDirectory()) return [];
    entries = fs.readdirSync(base, { withFileTypes: true });
  } catch { return []; }
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.md') && entry.name.toLowerCase() !== 'readme.md') {
      files.push(path.join(base, entry.name));
    } else if (entry.isDirectory() && fs.existsSync(path.join(base, entry.name, 'SKILL.md'))) {
      files.push(path.join(base, entry.name, 'SKILL.md'));
    }
  }
  return files.map((file) => {
    const rel = path.relative(root, file);
    return (rel.startsWith('..') || path.isAbsolute(rel) ? file : rel).split(path.sep).join('/');
  }).sort();
}

/** Одна необязательная строка для ролевого блока/брифа; пусто — если проектных скилов нет. */
export function renderProjectSkillsLine(options = {}) {
  const files = listProductSkills(options);
  if (!files.length) return '';
  return '- Проектные скилы (домен проекта, опционально): ' + files.map((file) => '`' + file + '`').join(', ')
    + ' — читай нужный по теме; бандл их не заменяет.';
}
