import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// k3285 (срез 2, k4107): PR-гейт fast обязан отсекать интеграционные тесты по штатному
// тегу integration, а не по именам файлов. Тег объявлен ровно на @ContainerSuite
// и наследуется базами IntegrationTestBase / EconomicConsistencyTestBase.
// Здесь же исполняемый инвариант: КАЖДЫЙ источник, поднимающий общий PostgreSQL/
// Testcontainers, обязан получить тег (сам или от базы), иначе он молча вернётся в fast.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

const TEST_SRC = 'backend/src/test/java';
const INTEGRATION = TEST_SRC + '/com/provision/integration';
const SUITE_FILE = INTEGRATION + '/ContainerSuite.java';
const CONTAINER_REF = /SharedPostgres|LocalPgFallback|@Testcontainers|@Container\b|PostgreSQLContainer/;
// Инфраструктура, которая сама работает с контейнером/локальным PostgreSQL, а не является тестом.
const INFRA_FILES = new Set([
  SUITE_FILE,
  INTEGRATION + '/ContainerSuiteExtension.java',
  INTEGRATION + '/LocalPgFallback.java',
  INTEGRATION + '/SharedPostgres.java',
]);

const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
let sourcesCache = null;
/** Все java-файлы тестового дерева без комментариев: в Javadoc @ContainerSuite не считается. */
function testSources() {
  if (sourcesCache) return sourcesCache;
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir + '/' + entry.name;
      if (entry.isDirectory()) walk(rel);
      else if (entry.name.endsWith('.java')) files.push({ file: rel, source: stripComments(read(rel)) });
    }
  };
  walk(TEST_SRC);
  sourcesCache = files;
  return files;
}

/** Верхнеуровневое объявление класса: имя, abstract, прямой предок (простое имя). */
function classDecl(source) {
  const match = source.match(/\n(?:public\s+)?(abstract\s+)?(?:final\s+)?class\s+(\w+)(?:<[^>]*>)?(?:\s+extends\s+([\w.]+))?/);
  if (!match) return null;
  return { abstract: Boolean(match[1]), name: match[2], parent: match[3] ? match[3].split('.').pop() : null };
}

function profileBlock(pom, id) {
  const OPEN = '<profile>';
  const CLOSE = '</profile>';
  const idTag = '<id>' + id + '</id>';
  let block = null;
  for (let at = pom.indexOf(OPEN); at !== -1 && block === null; at = pom.indexOf(OPEN, at + OPEN.length)) {
    const end = pom.indexOf(CLOSE, at);
    if (end === -1) break;
    const candidate = pom.slice(at, end + CLOSE.length);
    if (candidate.slice(OPEN.length).trimStart().startsWith(idTag)) block = candidate;
  }
  expect(block, 'в backend/pom.xml есть профиль ' + id).not.toBeNull();
  return block;
}

function surefireBlock(pom) {
  const at = pom.indexOf('maven-surefire-plugin');
  expect(at, 'в backend/pom.xml есть maven-surefire-plugin').toBeGreaterThan(-1);
  return pom.slice(pom.lastIndexOf('<plugin>', at), pom.indexOf('</plugin>', at));
}

/** Граф наследования тестовых классов: простое имя -> объявление + прямой тег. */
function classGraph(sources) {
  const graph = new Map();
  for (const { file, source } of sources) {
    const decl = classDecl(source);
    if (!decl) continue;
    if (graph.has(decl.name)) {
      throw new Error('два класса с именем ' + decl.name + ': ' + graph.get(decl.name).file + ' и ' + file);
    }
    graph.set(decl.name, {
      ...decl,
      file,
      direct: /@ContainerSuite\b/.test(source) || /@Tag\(\s*"integration"\s*\)/.test(source),
    });
  }
  const tagged = (name, seen = new Set()) => {
    const cls = graph.get(name);
    if (!cls) return false;
    if (cls.direct) return true;
    if (!cls.parent || seen.has(name)) return false;
    seen.add(name);
    return tagged(cls.parent, seen);
  };
  return { graph, tagged };
}

describe('k3285: backend fast-профиль', () => {
  it('fast исключает по тегу integration, а не по именам файлов', () => {
    const fast = profileBlock(read('backend/pom.xml'), 'fast');
    expect(fast).toContain('<excludedGroups>integration</excludedGroups>');
    expect(fast).not.toContain('<excludes>');
    expect(fast).not.toContain('**/*IntegrationTest.java');
    expect(fast).not.toContain('**/*SmokeTest.java');
  });

  it('mock отсекает тот же тег: фильтр fast и mock не расходится', () => {
    const pom = read('backend/pom.xml');
    const fast = profileBlock(pom, 'fast');
    const mock = profileBlock(pom, 'mock');
    const filter = (block) => block.match(/<excludedGroups>([^<]+)<\/excludedGroups>/)?.[1] ?? null;
    expect(filter(mock)).toBe('integration');
    expect(filter(mock)).toBe(filter(fast));
    for (const [id, block] of [['fast', fast], ['mock', mock]]) {
      for (const named of ['<excludes>', '<includes>', '<groups>']) {
        expect(block, id + ': ' + named).not.toContain(named);
      }
    }
    // именной фильтр не должен вернуться и через дефолтную конфигурацию surefire
    const defaultSurefire = surefireBlock(pom);
    for (const named of ['<excludes>', '<includes>', '<groups>']) {
      expect(defaultSurefire, 'default surefire: ' + named).not.toContain(named);
    }
  });

  it('тег integration объявлен ровно в одном месте - на @ContainerSuite', () => {
    const holders = testSources()
      .filter(({ source }) => /@Tag\(\s*"integration"\s*\)/.test(source))
      .map(({ file }) => file);
    expect(holders, 'прямой @Tag("integration") разрешён только на @ContainerSuite').toEqual([SUITE_FILE]);
  });

  it('@ContainerSuite несёт тег и @Inherited с рабочими предпосылками', () => {
    const suite = read(SUITE_FILE);
    for (const required of ['@Tag("integration")', '@Inherited', '@Retention(RetentionPolicy.RUNTIME)', '@Target(ElementType.TYPE)']) {
      expect(suite, required).toContain(required);
    }
  });

  it('интеграционные базы - abstract-классы с @ContainerSuite (не интерфейсы)', () => {
    for (const base of ['IntegrationTestBase', 'EconomicConsistencyTestBase']) {
      const source = read(INTEGRATION + '/' + base + '.java');
      expect(source, base).toContain('@ContainerSuite');
      // @Inherited не работает через интерфейсы: база обязана быть классом
      expect(source, base).toMatch(new RegExp('abstract\\s+class\\s+' + base + '\\b'));
    }
  });

  it('каждый источник с общим PostgreSQL/Testcontainers получает тег напрямую или от базы', () => {
    const sources = testSources();
    const { tagged } = classGraph(sources);
    const offenders = [];
    let containerSources = 0;
    for (const { file, source } of sources) {
      if (!CONTAINER_REF.test(source) || INFRA_FILES.has(file)) continue;
      containerSources++;
      const decl = classDecl(source);
      if (!decl) offenders.push(file + ': не разобрано объявление класса');
      else if (!tagged(decl.name)) offenders.push(file + ': ' + decl.name + ' работает с БД без @ContainerSuite');
    }
    expect(offenders).toEqual([]);
    expect(containerSources, 'скан не пустой (не зелёный по случайности)').toBeGreaterThan(50);
  });

  it('наследники баз и осознанные исключения закреплены', () => {
    const econ = testSources().filter(({ file }) => /\/EconomicConsistency\w+Test\.java$/.test(file));
    expect(econ.length, 'EconomicConsistency*-тесты найдены').toBeGreaterThan(0);
    for (const { file, source } of econ) {
      expect(classDecl(source)?.parent, file).toBe('EconomicConsistencyTestBase');
    }
    expect(read(TEST_SRC + '/com/provision/smoke/DockerStackSmokeTest.java'), 'DockerStackSmokeTest').toContain('@ContainerSuite');
  });
});
