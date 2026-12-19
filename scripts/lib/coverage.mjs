/**
 * k4222: срез покрытия - считать только файлы из среза, порог perFile тот же.
 * Чистые функции без CLI: разбор glob'ов, отбор файлов отчёта и аргументы прогона.
 */

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

/** Путь в одном виде: слэши вперёд, без ведущего ./ (git и json-summary расходятся на Windows). */
export function normalizePath(filePath) {
  return String(filePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/** Glob в RegExp: ** пересекает каталоги, * и ? - внутри одного сегмента. */
export function globToRegExp(glob) {
  const source = normalizePath(glob);
  let out = '';
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '*') {
      if (source[i + 1] === '*') {
        i += 1;
        if (source[i + 1] === '/') {
          i += 1;
          out += '(?:.*/)?';
        } else {
          out += '.*';
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp('^' + out + '$');
}

export function matchGlob(glob, filePath) {
  return globToRegExp(glob).test(normalizePath(filePath));
}

/**
 * Развернуть glob'ы в реальные файлы (кандидаты - git ls-files).
 * Ненайденный glob - ошибка входа: пустой срез молча выглядел бы зелёным.
 */
export function expandFiles(globs, candidates) {
  const out = [];
  for (const glob of globs) {
    const matched = (candidates ?? []).filter((file) => matchGlob(glob, file));
    if (!matched.length) throw new Error('glob не совпал ни с одним файлом: ' + glob);
    for (const file of matched) if (!out.includes(file)) out.push(file);
  }
  return out;
}

export function isTestFile(filePath) {
  return TEST_FILE.test(normalizePath(filePath));
}

/** Порог lines из vitest.config.ts - тот же, что проверяет perFile в полном прогоне. */
export function linesThreshold(configText) {
  const match = String(configText ?? '').match(/thresholds:\s*\{[^}]*?\blines:\s*(\d+(?:\.\d+)?)/s);
  return match ? Number(match[1]) : null;
}

/** Запись json-summary относится к цели: путь отчёта оканчивается относительным путём цели. */
export function pathMatches(entryPath, target) {
  const entry = normalizePath(entryPath);
  const wanted = normalizePath(target);
  return entry === wanted || entry.endsWith('/' + wanted);
}

/** Строковое покрытие по файлам отчёта: [{file, covered, total, pct}]. */
export function perFileLines(summary) {
  return Object.entries(summary ?? {})
    .filter(([file]) => file !== 'total')
    .map(([file, data]) => {
      const covered = Number(data?.lines?.covered) || 0;
      const total = Number(data?.lines?.total) || 0;
      return { file: normalizePath(file), covered, total, pct: total ? Math.round((covered / total) * 1000) / 10 : null };
    });
}

/** Красный список perFile: файл ниже порога или его нет в отчёте. */
export function perFileProblems(summary, threshold, targets) {
  const entries = perFileLines(summary);
  const problems = [];
  for (const target of targets) {
    const entry = entries.find((item) => pathMatches(item.file, target));
    if (!entry || entry.pct == null) {
      problems.push(normalizePath(target) + ': нет данных покрытия (порог ' + threshold + '%)');
    } else if (entry.pct < threshold) {
      problems.push(normalizePath(target) + ': ' + entry.pct + '% < ' + threshold + '% (' + entry.covered + '/' + entry.total + ' строк)');
    }
  }
  return problems;
}

/** Аргументы scoped-прогона: только связанные тесты и только файлы среза в покрытии. */
export function scopeVitestArgs(files, reportsDirectory) {
  return [
    'related',
    ...files,
    '--coverage',
    ...files.map((file) => '--coverage.include=' + normalizePath(file)),
    '--coverage.reporter=json-summary',
    '--coverage.reportsDirectory=' + normalizePath(reportsDirectory),
    '--passWithNoTests',
  ];
}

/** «Affected N of M test files» из вывода vitest - для отчёта о срезе. */
export function parseAffected(output) {
  const match = String(output ?? '').match(/Affected\s+(\d+)\s+of\s+(\d+)\s+test files/);
  return match ? { affected: Number(match[1]), total: Number(match[2]) } : null;
}
