// k6023: бюджет процесса - файл продукта, читается только через product.scriptsDir.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';

import { withProjectRoot } from '../../project-root.mjs';
import { openStore } from '../../store/index.mjs';
import { loadProcessBudget, processBudgetFile, processBudgetLabel } from './process-budget.mjs';

const dirs = [];
function temp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'process-budget-'));
  dirs.push(dir);
  return dir;
}
function write(root, file, value) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), JSON.stringify(value), 'utf8');
}
function storeAt(root) {
  return openStore({ file: path.join(root, '.dsh', 'orchestrator.db') });
}
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop(), { recursive: true, force: true });
});

describe('бюджет процесса через product.scriptsDir', () => {
  it('настроенный каталог продукта: файл ищется там, а не в scripts/', () => {
    const root = temp();
    const store = storeAt(root);
    try { store.settings.set('product.scriptsDir', 'tools/scripts'); } finally { store.close(); }
    write(root, 'tools/scripts/process-budget.json', { doneLimit: 7 });
    withProjectRoot(root, () => {
      assert.equal(processBudgetFile(), path.join(root, 'tools', 'scripts', 'process-budget.json'));
      assert.equal(processBudgetLabel(), 'tools/scripts/process-budget.json');
      assert.equal(loadProcessBudget().doneLimit, 7);
    });
  });

  it('изоляция (пустой scriptsDir): бюджет продукта не читается даже при файле в scripts/', () => {
    const root = temp();
    const store = storeAt(root);
    try { store.settings.set('product.scriptsDir', ''); } finally { store.close(); }
    write(root, 'scripts/process-budget.json', { doneLimit: 99 });
    withProjectRoot(root, () => {
      assert.equal(processBudgetFile(), null);
      assert.equal(processBudgetLabel(), 'process-budget.json');
      assert.deepEqual(loadProcessBudget(), {});
    });
  });

  it('дефолт бандла: scripts/process-budget.json читается, битый JSON - пустой бюджет', () => {
    const root = temp();
    write(root, 'scripts/process-budget.json', { doneLimit: 5 });
    withProjectRoot(root, () => assert.equal(loadProcessBudget().doneLimit, 5));
    fs.writeFileSync(path.join(root, 'scripts', 'process-budget.json'), '{битый', 'utf8');
    withProjectRoot(root, () => assert.deepEqual(loadProcessBudget(), {}));
  });
});
