// k5980: деньги/правила/миграции - продуктовые точки правды из настроек, а не литералы бандла.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { reviewPolicy, riskyPaths } from './review-policy.mjs';

const PRODUCT = {
  moneyPaths: ['src/money.ts', 'scripts/review/money.mjs'],
  rulePaths: ['scripts/rules.mjs'],
  migrationPath: 'backend/src/main/resources/db/migration/',
};

describe('review-policy: продуктовые точки правды', () => {
  it('деньги, правила и миграции совпадают; обычные и процессные пути - нет', () => {
    assert.deepEqual(
      riskyPaths(['src/money.ts', 'scripts/rules.mjs', 'backend/src/main/resources/db/migration/V1__init.sql', 'src/other.ts', 'scripts/guard.mjs'], PRODUCT),
      ['src/money.ts', 'scripts/rules.mjs', 'backend/src/main/resources/db/migration/V1__init.sql'],
    );
  });

  it('пустая настройка ничего не помечает (0), полная - все совпадения (N)', () => {
    const files = ['src/money.ts', 'scripts/rules.mjs'];
    assert.deepEqual(riskyPaths(files, { moneyPaths: [], rulePaths: [], migrationPath: '' }), []);
    assert.deepEqual(riskyPaths(files, PRODUCT), files);
  });

  it('путь миграции без завершающего слэша всё равно матчит каталог', () => {
    assert.deepEqual(riskyPaths(['backend/src/main/resources/db/migration/V2.sql'], { migrationPath: 'backend/src/main/resources/db/migration' }), ['backend/src/main/resources/db/migration/V2.sql']);
  });

  it('смена настройки меняет вердикт ревью: денежный файл требует ревью и при мелком срезе', () => {
    const small = { changedLines: 3, reviewMinLines: 10 };
    assert.equal(reviewPolicy({ changedLines: 3, files: ['src/other.ts'], settings: { ...small, ...PRODUCT } }).required, false);
    const policy = reviewPolicy({ changedLines: 3, files: ['src/money.ts'], settings: { ...small, ...PRODUCT } });
    assert.equal(policy.required, true);
    assert.match(policy.reasons.join('; '), /деньги|гейты/);
  });
});
