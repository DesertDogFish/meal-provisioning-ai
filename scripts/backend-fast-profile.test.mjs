import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// k3285 (срез 2): PR-гейт fast обязан отсекать интеграционные тесты по штатному тегу
// integration, а не по именам файлов. @Tag("integration") объявлен на @ContainerSuite
// и наследуется базами IntegrationTestBase / EconomicConsistencyTestBase.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

function fastProfileBlock(pom) {
  const match = pom.match(/<profile>\s*<id>fast<\/id>[\s\S]*?<\/profile>/);
  expect(match, 'в backend/pom.xml есть профиль fast').not.toBeNull();
  return match[0];
}

describe('k3285: backend fast-профиль', () => {
  it('исключает интеграционные тесты по тегу integration, а не по именам файлов', () => {
    const fast = fastProfileBlock(read('backend/pom.xml'));
    expect(fast).toContain('<excludedGroups>integration</excludedGroups>');
    expect(fast).not.toContain('<excludes>');
    expect(fast).not.toContain('**/*IntegrationTest.java');
    expect(fast).not.toContain('**/*SmokeTest.java');
  });

  it('@ContainerSuite несёт @Tag("integration") и @Inherited', () => {
    const suite = read('backend/src/test/java/com/provision/integration/ContainerSuite.java');
    expect(suite).toContain('@Tag("integration")');
    expect(suite).toContain('@Inherited');
  });

  it('интеграционные базы помечены @ContainerSuite (наследуют @Tag integration)', () => {
    for (const base of ['IntegrationTestBase', 'EconomicConsistencyTestBase']) {
      const source = read(`backend/src/test/java/com/provision/integration/${base}.java`);
      expect(source, base).toContain('@ContainerSuite');
      expect(source, base).toContain(`abstract class ${base}`);
    }
  });
});
