/// <reference types="vitest/globals" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { StageTabBar, parseStage, STAGES } from './StageTabBar';
import type { StageId } from './StageTabBar';

const done = (v: boolean): Record<StageId, boolean> => ({ menu: v, shopping: v, store: v, checks: v, ready: v });

/**
 * UX-осмотр 31.10 (подзадача 5, KB-33): на мобильном было ТРИ интерактивных
 * переключателя этапов — верхний степпер, протёкший на mobile десктопный `.seg`
 * и нижний таб-бар (плюс чипы готовности в bottom-sheet). Единственная мобильная
 * навигация этапов — нижний `stage-bar`; верхний степпер удалён как дубль:
 * прогресс этапов показывают бейджи таб-бара (мини-степпер полосы сводки
 * удалён вместе с TripSummaryPanel — k1677).
 * Решение зафиксировано в DESIGN_MIGRATION.md (R11).
 */
describe('StageTabBar — 4 этапа воркфлоу (подзадача 2, 30.10.2026)', () => {
  it('4 этапа в таб-баре, активный помечен классом active и aria-current=step', () => {
    render(<StageTabBar stage="store" onStage={() => {}} done={done(false)} />);
    for (const s of STAGES) {
      expect(screen.getByTestId(`stage-bar-${s.id}`)).toBeTruthy();
    }
    const active = screen.getByTestId('stage-bar-store');
    expect(active.getAttribute('aria-current')).toBe('step');
    // класс `.active` — по нему макетный активный сегмент (.dock b[data-cur="1"])
    // красится и его находит гейт паритета (роль dock-active).
    expect(active.className).toContain('active');
    // активный ровно один: у остальных нет ни класса, ни aria-current
    for (const s of STAGES.filter((x) => x.id !== 'store')) {
      const btn = screen.getByTestId(`stage-bar-${s.id}`);
      expect(btn.className).not.toContain('active');
      expect(btn.getAttribute('aria-current')).toBeNull();
    }
  });

  it('KB-33: степпера-дубля больше нет — ровно одна nav и 5 кнопок (redesign п.5: +⑤)', () => {
    const { container } = render(<StageTabBar stage="store" onStage={() => {}} done={done(false)} />);
    expect(screen.queryByTestId('stage-stepper')).toBeNull();
    expect(screen.queryByTestId('stage-step-menu')).toBeNull();
    expect(container.querySelectorAll('.stage-stepper')).toHaveLength(0);
    const navs = container.querySelectorAll('nav');
    expect(navs).toHaveLength(1);
    expect(navs[0].querySelectorAll('button')).toHaveLength(5);
  });

  it('тап по этапу зовёт onStage', () => {
    const onStage = vi.fn();
    render(<StageTabBar stage="menu" onStage={onStage} done={done(false)} />);
    fireEvent.click(screen.getByTestId('stage-bar-checks'));
    expect(onStage).toHaveBeenCalledWith('checks');
    fireEvent.click(screen.getByTestId('stage-bar-shopping'));
    expect(onStage).toHaveBeenCalledWith('shopping');
  });

  it('k1157: у табов нет галочек-статусов и номеров', () => {
    render(<StageTabBar stage="checks" onStage={() => {}} done={{ ...done(true), checks: false }} />);
    expect(screen.getByTestId('stage-bar-menu').textContent).not.toContain('✓');
    expect(screen.getByTestId('stage-bar-checks').textContent).not.toContain('4');
    expect(screen.getByTestId('stage-bar-checks').getAttribute('aria-label')).toContain('Этап 4');
  });

  it('parseStage: старые id вкладок и мусорные значения маппятся в этапы', () => {
    expect(parseStage('menu')).toBe('menu');
    expect(parseStage('dayShopping')).toBe('shopping');
    expect(parseStage('person')).toBe('shopping');
    expect(parseStage('checklist')).toBe('store');
    expect(parseStage('overrides')).toBe('checks');
    expect(parseStage(null)).toBe('menu');
    expect(parseStage('garbage')).toBe('menu');
  });
});

// trip-workflow-redesign п.1: этап ② переименован «Закупка» → «Проверка»
// (id/URL `shopping` НЕ меняются — только пользовательская подпись).
describe('StageTabBar — k1157: этап ② «Состав»', () => {
  it('STAGES: id shopping подписан «Состав»; «Проверка»/«Закупка» ушли', () => {
    expect(STAGES.find(s => s.id === 'shopping')?.label).toBe('Состав');
    render(<StageTabBar stage="shopping" onStage={() => {}} done={done(false)} />);
    expect(screen.queryByText('Закупка')).toBeNull();
    expect(screen.queryByText('Проверка')).toBeNull();
    expect(screen.getByText('Состав')).toBeTruthy();
  });
});

// trip-workflow-redesign п.5: пятый этап воркфлоу — ⑤ «Поход готов» (ready).
describe('StageTabBar — redesign п.5: пятый этап', () => {
  it('stage-bar содержит 5 этапов, ⑤ подписан «Итог»', () => {
    expect(STAGES).toHaveLength(5);
    render(<StageTabBar stage="ready" onStage={() => {}} done={{ menu: true, shopping: true, store: true, checks: true, ready: true }} />);
    expect(screen.getByTestId('stage-bar-ready').getAttribute('aria-label')).toContain('Итог');
    expect(screen.getByTestId('stage-bar-ready').getAttribute('aria-current')).toBe('step');
  });

  it('k2450: у активного этапа нет класса done — «здесь» и «пройдено» не совмещаются', () => {
    render(<StageTabBar stage="ready" onStage={() => {}} done={done(true)} />);
    const btn = screen.getByTestId('stage-bar-ready');
    expect(btn.className).toContain('active');
    expect(btn.className).not.toContain('done');
    // пройденные неактивные этапы статус сохраняют
    expect(screen.getByTestId('stage-bar-checks').className).toContain('done');
  });

  it('k2450: у подтверждённого этапа в мобильном доке только color — без фона, рамки и черты', () => {
    const raw = readFileSync(resolve(process.cwd(), 'src/styles/trip-mobile-a.css'), 'utf8');
    const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, sel, body]) => ({ sel: sel.trim(), body }))
      .filter((r) => /\.stage-bar__btn/.test(r.sel) && /\.done/.test(r.sel));
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) {
      expect(r.sel, `псевдоэлемент у ${r.sel}`).not.toContain('::after');
      expect(r.body, `фон/рамка у ${r.sel}`).not.toMatch(/(^|[;\s])(background|border(-(top|bottom|left|right))?)\s*:/);
    }
  });

  it('parseStage("ready") → ready; прежние маппинги сохранены', () => {
    expect(parseStage('ready')).toBe('ready');
    expect(parseStage('checklist')).toBe('store');
  });
});
