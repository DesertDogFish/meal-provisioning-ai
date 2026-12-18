// Каталог моделей профиля DSH: группировка по провайдерам, фильтр и честные отказы.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ERROR_CODES, ModelToolError, createModelTools } from './models.mjs';

const isCode = (code) => (error) => error instanceof ModelToolError && error.code === code;

const toolsFor = (entries) => createModelTools({ catalog: async () => entries });

describe('model_catalog', () => {
  it('группирует модели по провайдерам, сохраняя порядок каталога', async () => {
    const result = await toolsFor(['sub/subq-savant-1.4', 'sub/subq-flash', 'flash/deepseek-v4']).modelCatalog({});

    assert.deepEqual(result, {
      ok: true,
      providers: [
        { provider: 'sub', models: [{ id: 'subq-savant-1.4' }, { id: 'subq-flash' }] },
        { provider: 'flash', models: [{ id: 'deepseek-v4' }] },
      ],
    });
    assert.equal('supportsImages' in result.providers[0].models[0], false);
  });

  it('provider фильтрует выдачу, незнакомый провайдер - пустой список', async () => {
    const tools = toolsFor(['sub/a', 'flash/b']);

    assert.deepEqual((await tools.modelCatalog({ provider: 'flash' })).providers, [
      { provider: 'flash', models: [{ id: 'b' }] },
    ]);
    assert.deepEqual((await tools.modelCatalog({ provider: 'ghost' })).providers, []);
  });

  it('объекты каталога дают supportsImages, строки - нет', async () => {
    const result = await toolsFor([
      { model: 'sub/a', supportsImages: true },
      { provider: 'flash', id: 'b' },
      'sub/c',
    ]).modelCatalog({});

    assert.deepEqual(result.providers, [
      { provider: 'sub', models: [{ id: 'a', supportsImages: true }, { id: 'c' }] },
      { provider: 'flash', models: [{ id: 'b', supportsImages: false }] },
    ]);
  });

  it('пустой каталог - CONFIG: «моделей нет» не выдаётся за пустой список', async () => {
    await assert.rejects(toolsFor([]).modelCatalog({}), isCode(ERROR_CODES.CONFIG));
  });

  it('сбой или кривой каталог - CONFIG с подсказкой про llm', async () => {
    const broken = createModelTools({ catalog: async () => { throw new Error('llm offline'); } });
    const failure = await broken.modelCatalog({}).catch((error) => error);

    assert.ok(failure instanceof ModelToolError);
    assert.equal(failure.code, ERROR_CODES.CONFIG);
    assert.match(failure.message, /llm/);
    await assert.rejects(toolsFor(['no-slash']).modelCatalog({}), isCode(ERROR_CODES.CONFIG));
    await assert.rejects(toolsFor([{ id: 'x' }]).modelCatalog({}), isCode(ERROR_CODES.CONFIG));
    await assert.rejects(createModelTools({ catalog: async () => null }).modelCatalog({}), isCode(ERROR_CODES.CONFIG));
  });

  it('provider: не строка или пустая строка - INVALID_ARGUMENT', async () => {
    const tools = toolsFor(['sub/a']);

    await assert.rejects(tools.modelCatalog({ provider: 42 }), isCode(ERROR_CODES.INVALID_ARGUMENT));
    await assert.rejects(tools.modelCatalog({ provider: '   ' }), isCode(ERROR_CODES.INVALID_ARGUMENT));
  });

  it('без функции каталога инструмент не создаётся - CONFIG', () => {
    assert.throws(() => createModelTools({}), isCode(ERROR_CODES.CONFIG));
    assert.throws(() => createModelTools({ catalog: ['sub/a'] }), isCode(ERROR_CODES.CONFIG));
  });
});
