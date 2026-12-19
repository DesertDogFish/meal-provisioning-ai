import { describe, it, it } from 'node:test';
import { expect } from '../../support/expect.mjs';

import { classifyTest, findStubTests, importsOf, parseAllowlist, specBase, testModuleBase } from '../../../lib/guard/guard-test-stub.mjs';

describe('guard-test-stub: тест обязан импортировать свой модуль', () => {
  it('база модуля из имени теста', () => {
    expect(testModuleBase('src/components/AddMealModal.parity.test.tsx')).toBe('AddMealModal');
    expect(testModuleBase('src/pages/useTripDetail.stage.test.tsx')).toBe('useTripDetail');
    expect(testModuleBase('scripts/brief-env.test.mjs')).toBe('brief-env');
  });

  it('импорты: static, export-from, require, dynamic; type-only помечается', () => {
    const src = [
      "import { render } from '@testing-library/react';",
      "import type { Recipe } from '../types';",
      "import AddMealModal from './AddMealModal';",
      "export { helper } from './helper';",
      "const x = require('./legacy.cjs');",
      "const m = await import('./dynamic-mod');",
    ].join('\n');
    const got = importsOf(src);
    expect(got).toContainEqual({ spec: '../types', typeOnly: true });
    expect(got).toContainEqual({ spec: './AddMealModal', typeOnly: false });
    expect(got).toContainEqual({ spec: './helper', typeOnly: false });
    expect(got).toContainEqual({ spec: './legacy.cjs', typeOnly: false });
    expect(got).toContainEqual({ spec: './dynamic-mod', typeOnly: false });
  });

  it('многострочный import и side-effect import не теряются', () => {
    const src = [
      "import {",
      "  decide,",
      "  mergeBought,",
      "} from '../sync/mergePolicy';",
      "import './setup';",
    ].join('\n');
    const got = importsOf(src);
    expect(got).toContainEqual({ spec: '../sync/mergePolicy', typeOnly: false });
    expect(got).toContainEqual({ spec: './setup', typeOnly: false });
  });

  it('specBase снимает расширение и каталог', () => {
    expect(specBase('../components/AddMealModal.tsx')).toBe('AddMealModal');
    expect(specBase('src/api/client')).toBe('client');
  });

  it('stub: тест грузит только библиотеки, ничего из проекта', () => {
    const r = classifyTest({ file: 'src/components/Foo.test.tsx', source: "import { it } from 'vitest';\nimport { render } from '@testing-library/react';" });
    expect(r.kind).toBe('stub');
    expect(r.base).toBe('Foo');
  });

  it('ok: модуль импортирован по имени, в том числе динамически', () => {
    expect(classifyTest({ file: 'src/components/Foo.test.tsx', source: "import Foo from './Foo';" }).kind).toBe('ok');
    expect(classifyTest({ file: 'src/components/Foo.test.tsx', source: "const { Foo } = await import('../components/Foo');" }).kind).toBe('ok');
  });

  it('type-only импорт не считается: код модуля не исполняется', () => {
    const r = classifyTest({ file: 'src/components/Foo.test.tsx', source: "import type { FooProps } from './Foo';" });
    expect(r.kind).toBe('stub');
    expect(r.local).toEqual([]);
  });

  it('suspect: локальные импорты есть, но не тот модуль', () => {
    const r = classifyTest({ file: 'src/pages/Foo.test.tsx', source: "import Bar from '../components/Bar';" });
    expect(r.kind).toBe('suspect');
    expect(r.matched).toEqual([]);
  });

  it('allowlist понижает stub/suspect и не трогает ok', () => {
    const allowed = parseAllowlist('src/components/Foo.test.tsx # интеграционный\n\nsrc/pages/Bar.test.tsx');
    expect(classifyTest({ file: 'src/components/Foo.test.tsx', source: '', allowed }).kind).toBe('allowed');
    expect(classifyTest({ file: 'src/components/Baz.test.tsx', source: '', allowed }).kind).toBe('stub');
    expect(classifyTest({ file: 'src/components/Foo.test.tsx', source: "import Foo from './Foo';", allowed }).kind).toBe('ok');
  });

  it('findStubTests отбрасывает ok и сохраняет порядок', () => {
    const rows = findStubTests([
      { file: 'src/a/A.test.ts', source: "import A from './A';" },
      { file: 'src/b/B.test.ts', source: '' },
      { file: 'src/c/C.test.ts', source: "import D from './D';" },
    ]);
    expect(rows.map((r) => r.kind)).toEqual(['stub', 'suspect']);
    expect(rows.map((r) => r.base)).toEqual(['B', 'C']);
  });
});
