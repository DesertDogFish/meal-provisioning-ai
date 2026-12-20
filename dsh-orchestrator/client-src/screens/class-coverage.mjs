/**
 * Общий разбор классов для тестов полноты CSS: className из JSX и селекторы из CSS.
 */

/**
 * CSS-классы из JSX-исходника: строки className, включая тернарники и шаблоны.
 * Значения сравнений (`status === 'running'`) и обрывки конкатенации (`is-` + state)
 * не считаются: первое - не класс, второе стилизуется префиксом.
 */
export function usedClasses(source) {
  const classes = new Set()
  const marker = /className=/g
  let match
  while ((match = marker.exec(source))) {
    let index = marker.lastIndex
    while (index < source.length && /\s/.test(source[index])) index++
    let expression
    if (source[index] === '{') {
      let depth = 0
      let end = index
      for (; end < source.length; end++) {
        if (source[end] === '{') depth++
        else if (source[end] === '}' && --depth === 0) break
      }
      expression = source.slice(index + 1, end)
      marker.lastIndex = end
    } else {
      const quote = source[index]
      const end = source.indexOf(quote, index + 1)
      expression = source.slice(index, end + 1)
      marker.lastIndex = end
    }
    // Шаблон раскрывается в плоский текст: литеральные куски остаются, ${...} выпадает.
    const flat = expression
      .replace(/`([^`]*)`/g, (_, body) => body.replace(/\$\{[^}]*\}/g, ' '))
      .replace(/[!=]==?\s*'[^']*'/g, ' ')
      .replace(/[!=]==?\s*"[^"]*"/g, ' ')
      .replace(/'[^']*'\s*[!=]==?/g, ' ')
      .replace(/"[^"]*"\s*[!=]==?/g, ' ')
    for (const literal of flat.match(/'([^']*)'|"([^"]*)"/g) ?? []) {
      for (const token of literal.slice(1, -1).split(/\s+/)) {
        if (token && !token.startsWith('-') && !token.endsWith('-')) classes.add(token)
      }
    }
  }
  return classes
}

/** CSS-классы из таблицы стилей: только селекторы, комментарии не считаются стилем. */
export function cssClasses(css) {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  return new Set([...withoutComments.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]))
}
