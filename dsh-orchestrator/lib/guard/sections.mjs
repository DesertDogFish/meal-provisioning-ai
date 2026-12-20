/**
 * k5805: секции guard для фильтра guard_check({section}) и отчётов.
 * Один маппинг rule -> section; правило без секции попадает в process,
 * поэтому новое правило не теряется из выдачи.
 */
export const RULE_SECTION = Object.freeze({
  // доска и потоки
  'доска': 'board',
  'WIP': 'board',
  'процессный-WIP': 'board',
  'ревью-первым': 'board',
  'диспетч': 'board',
  'закрытие': 'board',
  'дрейф': 'board',
  // журналы и метрики
  'итерации': 'journals',
  'метрика': 'journals',
  'ретро': 'journals',
  // гипотезы и знания
  'гипотезы': 'hypotheses',
  'теории': 'hypotheses',
  'инжект': 'hypotheses',
  'практики': 'hypotheses',
  'улучшения': 'process',
  // агенты и пул
  'агенты': 'agents',
  'пул': 'agents',
  'ревью': 'agents',
  'простой': 'agents',
  // доставка
  'ci': 'delivery',
  'пуш': 'delivery',
  // гигиена проекта
  'дерево': 'hygiene',
  'задачи': 'hygiene',
  'тесты': 'hygiene',
  'хуки': 'hygiene',
  'фидбек': 'hygiene',
  'флейки': 'hygiene',
  'dashboard-missing': 'hygiene',
  // k5993: устаревший сгенерированный отчёт спеки - гигиена файлов проекта
  'спека': 'hygiene',
  'waivers': 'hygiene',
  'process-budget': 'hygiene',
  'инжект-бюджет': 'hygiene',
  'бюджеты': 'hygiene',
  // k5949: учтённые обходы при включённой ручке - процессная проблема, не гигиена файлов
  'обход': 'process',
});

/** Секции в стабильном порядке для enum инструмента. */
export const GUARD_SECTIONS = Object.freeze(['board', 'journals', 'hypotheses', 'agents', 'delivery', 'hygiene', 'process']);

/** Секция правила; неизвестное правило - process (не теряем из выдачи). */
export function sectionForRule(rule) {
  return RULE_SECTION[rule] ?? 'process';
}
