// k4008: критические тесты полного DOM-дифа (tree-diff) и CLI-совместимости full-diff.
// Запуск: node --test scripts/parity/lib/tree-diff.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { compareTrees, formatScorecard, sameStyleValue } from './tree-diff.mjs';

const el = (idx, overrides = {}) => ({
  idx, parent: -1, tag: 'div', id: '', cls: '', attrs: {},
  styles: { display: 'block' }, text: '',
  rect: { x: 0, y: 0, w: 10, h: 10 },
  pseudo: { before: null, after: null }, svgPaths: 0, role: '',
  ...overrides,
});
const tree = (elements, { controls = [], scroll = { overflowX: false }, brokenImages = [] } = {}) => ({
  elements, controls, scroll, brokenImages,
});
const control = (idx, overrides = {}) => ({
  idx, tag: 'button', cls: 'btn', id: '', text: 'Ок', ariaLabel: '', placeholder: '',
  type: '', href: '', role: '', disabled: false, checked: false, selected: '', dataAttrs: {},
  ...overrides,
});

describe('tree-diff: структура (missing = FAIL, extra в отчёт)', () => {
  it('совпадающие деревья: все узлы matched, 0 missing/extra, totalProblems 0', () => {
    const mock = tree([el(0, { tag: 'body' }), el(1, { tag: 'div', cls: 'phone' })]);
    const app = tree([el(0, { tag: 'body' }), el(1, { tag: 'div', cls: 'phone' })]);
    const sc = compareTrees(mock, app);
    assert.equal(sc.structure.total, 2);
    assert.equal(sc.structure.matched, 2);
    assert.equal(sc.structure.missing, 0);
    assert.equal(sc.structure.extra, 0);
    assert.equal(sc.styles.mismatched, 0);
    assert.equal(sc.totalProblems, 0);
    const text = formatScorecard(sc);
    assert.match(text, /structure: matched 2\/2, missing 0, extra 0/);
  });

  it('элемент макета без пары в приложении = missing (FAIL)', () => {
    const mock = tree([el(0, { tag: 'h1', cls: 'title', text: 'Настройки' }), el(1, { tag: 'button', cls: 'btn', text: 'Ок' })]);
    const app = tree([el(0, { tag: 'h1', cls: 'title', text: 'Настройки' })]);
    const sc = compareTrees(mock, app);
    assert.equal(sc.structure.matched, 1);
    assert.equal(sc.structure.missing, 1);
    assert.deepEqual(sc.structure.missingList, ['button.btn']);
    assert.equal(sc.totalProblems, 1);
  });

  it('лишний элемент приложения попадает в extra', () => {
    const mock = tree([el(0, { tag: 'h1', cls: 'title', text: 'Настройки' })]);
    const app = tree([
      el(0, { tag: 'h1', cls: 'title', text: 'Настройки' }),
      el(1, { tag: 'a', cls: 'dock-item', text: 'Ещё' }),
    ]);
    const sc = compareTrees(mock, app);
    assert.equal(sc.structure.matched, 1);
    assert.equal(sc.structure.missing, 0);
    assert.equal(sc.structure.extra, 1);
    assert.deepEqual(sc.structure.extraList, ['a.dock-item']);
  });

  it('глобальное выравнивание не ломается обёртками shell и #root', () => {
    const mock = tree([
      el(0, { tag: 'body' }),
      el(1, { tag: 'div', cls: 'phone' }),
      el(2, { tag: 'span', cls: 'label', text: 'Имя' }),
    ]);
    const app = tree([
      el(0, { tag: 'body' }),
      el(1, { tag: 'div', cls: 'shell' }),
      el(2, { tag: 'div', cls: 'phone' }),
      el(3, { tag: 'span', cls: 'label', text: 'Имя' }),
    ]);
    const sc = compareTrees(mock, app);
    assert.equal(sc.structure.matched, 3);
    assert.equal(sc.structure.missing, 0);
    assert.equal(sc.structure.extra, 1);
    assert.deepEqual(sc.structure.extraList, ['div.shell']);
  });

  it('явный шум (noisePatterns) исключает узел и его из подсчёта', () => {
    const mock = tree([el(0, { cls: 'card' }), el(1, { cls: 'dynamic' })]);
    const app = tree([el(0, { cls: 'card' }), el(1, { cls: 'dynamic', text: '3 ждут' })]);
    const sc = compareTrees(mock, app, { noisePatterns: ['dynamic'] });
    assert.equal(sc.structure.total, 1);
    assert.equal(sc.structure.matched, 1);
    assert.equal(sc.structure.extra, 0);
  });
});

describe('tree-diff: стили считаются по свойствам с допусками', () => {
  it('sameStyleValue: геометрия ±1px, цвета/фоны/шрифты нормализуются', () => {
    assert.equal(sameStyleValue('width', '10px', '11px'), true);
    assert.equal(sameStyleValue('width', '10px', '12px'), false);
    assert.equal(sameStyleValue('color', 'rgb(1, 2, 3)', 'rgba(1,2,3,1)'), true);
    assert.equal(sameStyleValue('color', 'rgb(1, 2, 3)', 'rgb(1, 2, 4)'), false);
    assert.equal(sameStyleValue('fontFamily', '"Manrope", sans-serif', 'Manrope, sans-serif'), true);
    assert.equal(sameStyleValue('lineHeight', '1.4', '1.45'), true);
    assert.equal(sameStyleValue('lineHeight', '1.4', '1.6'), false);
    assert.equal(sameStyleValue('backgroundImage', 'url("a/bg.png")', 'url(bg.png)'), true);
  });

  it('расхождения считаются по свойствам: width ловится, color/0.5px — нет', () => {
    const mock = tree([el(0, { cls: 'card', styles: { width: '10px', color: 'rgb(1, 2, 3)', paddingTop: '4px' } })]);
    const app = tree([el(0, { cls: 'card', styles: { width: '12px', color: 'rgba(1,2,3,1)', paddingTop: '4.5px' } })]);
    const sc = compareTrees(mock, app);
    assert.equal(sc.styles.mismatched, 1);
    assert.equal(sc.styles.rows.length, 1);
    assert.equal(sc.styles.rows[0].prop, 'width');
    assert.equal(sc.styles.rows[0].mock, '10px');
    assert.equal(sc.styles.rows[0].app, '12px');
    assert.equal(sc.styles.compared >= 3, true);
    assert.match(formatScorecard(sc), /styles: compared \d+ props, mismatched 1 \(/);
  });

  it('сдвиг элемента ловится по rect: 3px — mismatch, сдвиг в пределах ±1px — нет', () => {
    const mock = tree([el(0, { cls: 'card', rect: { x: 10, y: 20, w: 100, h: 40 } })]);
    const shifted3 = tree([el(0, { cls: 'card', rect: { x: 13, y: 20, w: 100, h: 40 } })]);
    const sc3 = compareTrees(mock, shifted3);
    assert.equal(sc3.styles.mismatched, 1);
    assert.equal(sc3.styles.rows.length, 1);
    assert.equal(sc3.styles.rows[0].prop, 'rect.x');
    assert.equal(sc3.styles.rows[0].mock, '10');
    assert.equal(sc3.styles.rows[0].app, '13');
    assert.equal(sc3.totalProblems, 1);
    const shifted1 = tree([el(0, { cls: 'card', rect: { x: 11, y: 21, w: 99, h: 41 } })]);
    const sc1 = compareTrees(mock, shifted1);
    assert.equal(sc1.styles.mismatched, 0);
    assert.equal(sc1.totalProblems, 0);
    const movedY = tree([el(0, { cls: 'card', rect: { x: 10, y: 23, w: 100, h: 40 } })]);
    assert.equal(compareTrees(mock, movedY).styles.rows[0].prop, 'rect.y');
  });

  it('текст (после нормализации пробелов) и атрибуты сравниваются', () => {
    const mock = tree([el(0, { text: 'Иван  Петров', attrs: { 'aria-label': 'Назад', href: 'm-more.html' } })]);
    const app = tree([el(0, { text: 'Иван Петров', attrs: { 'aria-label': 'Назад', href: 'more' } })]);
    const sc = compareTrees(mock, app);
    const props = sc.styles.rows.map((r) => r.prop);
    assert.equal(props.includes('text'), false);
    assert.equal(props.includes('@href'), true);
    assert.equal(props.includes('@@'), false);
  });

  it('перепись контролов: missing/extra, text и attr расхождения', () => {
    const mock = tree([], { controls: [
      control(0, { text: 'Изменить' }),
      control(1, { tag: 'input', type: 'text', placeholder: 'Имя', text: '' }),
    ] });
    const app = tree([], { controls: [
      control(0, { text: 'Сохранить' }),
      control(1, { tag: 'input', type: 'text', placeholder: 'ФИО', text: '' }),
      control(2, { tag: 'a', text: 'Выйти' }),
    ] });
    const sc = compareTrees(mock, app);
    assert.equal(sc.controls.missing.length, 0);
    assert.equal(sc.controls.extra.length, 1);
    assert.equal(sc.controls.textMismatches.length, 2);
    assert.equal(sc.controls.attrMismatches.length, 1);
    assert.equal(sc.controls.attrMismatches[0].prop, 'placeholder');
    assert.equal(sc.controls.matched, 2);
  });
});

describe('tree-diff: scorecard и диагностика', () => {
  it('formatScorecard печатает все обязательные блоки, pixel — информационно', () => {
    const mock = tree([el(0)]);
    const app = tree([el(0)], { brokenImages: [{ kind: 'img', src: 'x.png' }], scroll: { overflowX: true } });
    const sc = compareTrees(mock, app, { diagnostics: { consoleErrors: ['boom'] } });
    sc.pixel = { percent: 1.23, diffPath: '/tmp/diff.png' };
    const text = formatScorecard(sc);
    assert.match(text, /^structure: matched 1\/1/m);
    assert.match(text, /styles: compared/);
    assert.match(text, /controls: mock 0 \/ app 0/);
    assert.match(text, /console errors: 1/);
    assert.match(text, /broken images\/fonts: 1/);
    assert.match(text, /horizontal scroll: app ДА/);
    assert.match(text, /pixel diff: 1.23% \(информационно\)/);
    assert.match(text, /boom/);
  });
});

describe('full-diff: старые map/text режимы не изменились', () => {
  const cli = path.resolve(process.cwd(), 'scripts/parity/full-diff.mjs');
  it('--list-screens печатает оба режима map и text', () => {
    const res = spawnSync(process.execPath, [cli, '--list-screens'], { encoding: 'utf8', timeout: 30000 });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /settings-m\s+mode=map/);
    assert.match(res.stdout, /mode=text/);
  });
  it('неизвестный экран — exit 2 с прежним сообщением', () => {
    const res = spawnSync(process.execPath, [cli, '--screen', 'no-such-screen-xyz'], { encoding: 'utf8', timeout: 30000 });
    assert.equal(res.status, 2);
    assert.match(res.stderr, /Неизвестный экран/);
  });
});
