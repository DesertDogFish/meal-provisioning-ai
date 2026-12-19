// k5922: общие фикстуры scripts-тестов - переиспользуемый каталог и рантайм-подмножество
// проекта. Реализация одна в dsh-orchestrator/testlib/fixtures.mjs, чтобы scripts- и
// dsh-orchestrator-тесты не копировали разное.
import {
  copyScriptsFixture as copyRuntimeScriptsFixture,
  scriptsProjectFixture,
  projectFixture,
} from '../../dsh-orchestrator/testlib/fixtures.mjs';
import { openFixtureSlot } from '../../dsh-orchestrator/testlib/fixture-dir.mjs';

const ROOT = process.cwd();

export function copyScriptsFixture(dir, files = []) {
  return copyRuntimeScriptsFixture(dir, files, { root: ROOT });
}

export function openScriptsFixture({ id = import.meta.url, files = [], build = null } = {}) {
  return scriptsProjectFixture({ root: ROOT, id, files, build });
}

export function openProjectFixture({ id = import.meta.url } = {}) {
  return projectFixture({ root: ROOT, id });
}

export { openFixtureSlot };
