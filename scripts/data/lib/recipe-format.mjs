/**
 * Форматирование готовых текстов и контроль их длины.
 *
 * Границы задачи: 3–6 пунктов, 300–900 символов. Если текст выпадает из
 * границ, это дефект генератора, а не повод обрезать его «на середине».
 */
import { plur } from './recipe-text.mjs';

export function cupForms(n) {
  return n + ' ' + plur(n, 'блюдо', 'блюда', 'блюд');
}

/** Длина текста инструкции в символах (как её считает хранилище). */
export function textLength(text) {
  return text.length;
}

/** Проверка одного текста: 3–6 пунктов, 300–900 символов. Возвращает список нарушений. */
export function problemsOf(text) {
  const issues = [];
  const steps = text.split('\n').filter((line) => line.trim());
  if (steps.length < 3) issues.push('пунктов < 3');
  if (steps.length > 6) issues.push('пунктов > 6');
  if (text.length < 300) issues.push('длина ' + text.length + ' < 300');
  if (text.length > 900) issues.push('длина ' + text.length + ' > 900');
  return issues;
}
