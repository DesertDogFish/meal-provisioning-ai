// k5897 · Экран улучшений (/improvements) - стили панели.
// Все селекторы скоупятся корнем .orch-improvements: панель не красит чужой UI.
// Токены --orch-* приходят от .orch-panel-root в shell.jsx (в тестах - фолбэки).
export default `
@scope (.orch-improvements) {
  :scope {
    --imp-bg: var(--orch-bg, #F7F8FA);
    --imp-surface: var(--orch-surface, #FFFFFF);
    --imp-surface-2: var(--orch-surface-2, #F1F3F6);
    --imp-text: var(--orch-text, #1B1F24);
    --imp-muted: var(--orch-muted, #6B7280);
    --imp-dim: var(--orch-dim, #5E6672);
    --imp-border: var(--orch-border, #E5E7EB);
    --imp-border-strong: var(--orch-border-strong, #D2D7DE);
    --imp-accent: var(--orch-accent, #2F6FED);
    --imp-accent-soft: var(--orch-accent-soft, #E8F0FF);
    --imp-accent-ink: var(--orch-accent-ink, #1D4FBF);
    --imp-success: var(--orch-success, #16A34A);
    --imp-warning: var(--orch-warning, #D97706);
    --imp-danger: var(--orch-danger, #DC2626);
    --imp-radius: var(--orch-radius, 14px);
    --imp-radius-card: var(--orch-radius-md, 10px);
    --imp-radius-sm: var(--orch-radius-sm, 6px);
    --imp-font: var(--orch-font, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);

    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
    background: var(--imp-bg);
    color: var(--imp-text);
    font: 14px/20px var(--imp-font);
  }

  *, *::before, *::after { box-sizing: border-box; }
  h1, h2, h3, p, dl, dd, dt { margin: 0; }
  button, select { font: inherit; color: inherit; }

  .imp-page { display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0; padding: 20px 24px 24px; overflow: auto; }
  .imp-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .imp-head h1 { font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; }
  .eyebrow { color: var(--imp-dim); font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .imp-sub { margin-top: 2px; color: var(--imp-muted); font-size: 12px; line-height: 16px; }
  .imp-summary { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .imp-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border: 1px solid var(--imp-border); border-radius: var(--imp-radius-sm); background: var(--imp-surface); color: var(--imp-muted); font-size: 12px; line-height: 16px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .imp-chip[data-summary="inject"] { border-color: var(--imp-accent-soft); background: var(--imp-accent-soft); color: var(--imp-accent-ink); }
  .imp-chip-x { display: inline-grid; place-items: center; width: 16px; height: 16px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--imp-muted); cursor: pointer; line-height: 1; }
  .imp-chip-x:hover { background: var(--imp-surface-2); color: var(--imp-text); }

  .imp-tabs { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; border-bottom: 1px solid var(--imp-border); }
  .imp-tab { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 10px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--imp-muted); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; }
  .imp-tab:hover { color: var(--imp-text); }
  .imp-tab.is-active { border-bottom-color: var(--imp-accent); color: var(--imp-accent-ink); }
  .imp-tab-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--imp-surface-2); color: var(--imp-muted); font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; }

  .orch-states.imp-state { flex: 1; min-height: 0; height: auto; padding: 0; background: transparent; color: var(--imp-text); font: inherit; }
  .imp-body { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .imp-window { color: var(--imp-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .imp-note { color: var(--imp-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
  .imp-empty { color: var(--imp-muted); font-size: 13px; line-height: 18px; }
  .imp-warn { padding: 8px 10px; border: 1px solid var(--imp-warning); border-left-width: 4px; border-radius: var(--imp-radius-sm); background: color-mix(in srgb, var(--imp-warning) 14%, transparent); color: var(--imp-text); font-size: 12px; line-height: 16px; }

  .imp-filters { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
  .imp-field { display: inline-flex; flex-direction: column; gap: 4px; color: var(--imp-muted); font-size: 12px; line-height: 16px; }
  .imp-field select { height: 30px; padding: 0 24px 0 8px; border: 1px solid var(--imp-border-strong); border-radius: var(--imp-radius-sm); background: var(--imp-surface); color: var(--imp-text); font-size: 13px; }

  .imp-list { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .imp-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px 14px; border: 1px solid var(--imp-border); border-radius: var(--imp-radius-card); background: var(--imp-surface); }
  .imp-card.is-highlight, .imp-rule.is-highlight { border-color: var(--imp-accent); box-shadow: 0 0 0 2px var(--imp-accent-soft); }
  .imp-card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
  .imp-card-id { color: var(--imp-muted); font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .imp-card-title { flex: 1 1 180px; min-width: 0; color: var(--imp-text); font-size: 14px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }
  .imp-badge { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border: 1px solid var(--imp-border); border-radius: 10px; background: var(--imp-surface-2); color: var(--imp-muted); font-size: 11px; line-height: 14px; font-weight: 600; white-space: nowrap; }
  .imp-badge[data-tone="accent"] { border-color: var(--imp-accent-soft); background: var(--imp-accent-soft); color: var(--imp-accent-ink); }
  .imp-badge[data-status="active"], .imp-badge[data-status="confirmed"] { border-color: color-mix(in srgb, var(--imp-success) 35%, transparent); background: color-mix(in srgb, var(--imp-success) 14%, transparent); color: var(--imp-success); }
  .imp-badge[data-status="reverted"], .imp-badge[data-status="archived"] { border-color: var(--imp-border-strong); background: var(--imp-surface-2); color: var(--imp-dim); }
  .imp-score { margin-left: auto; color: var(--imp-muted); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }

  .imp-meta { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 6px 14px; margin: 0; }
  .imp-meta > div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .imp-meta dt { color: var(--imp-dim); font-size: 11px; line-height: 14px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
  .imp-meta dd { color: var(--imp-text); font-size: 12px; line-height: 17px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .imp-ref { color: var(--imp-muted); }
  .imp-link { color: var(--imp-accent-ink); text-decoration: underline; text-underline-offset: 2px; }
  .imp-epitaph { padding: 8px 10px; border-left: 3px solid var(--imp-border-strong); border-radius: 4px; background: var(--imp-surface-2); color: var(--imp-muted); font-size: 12px; line-height: 17px; overflow-wrap: anywhere; }
  .imp-rule-text { color: var(--imp-text); font-size: 13px; line-height: 19px; overflow-wrap: anywhere; }

  .imp-section { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .imp-section-title { color: var(--imp-text); font-size: 15px; line-height: 22px; font-weight: 600; }
  .imp-sub-title { margin-top: 4px; color: var(--imp-muted); font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
  .imp-budget-line { color: var(--imp-text); font-size: 13px; line-height: 18px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }

  .imp-table-wrap { overflow-x: auto; border: 1px solid var(--imp-border); border-radius: var(--imp-radius-card); background: var(--imp-surface); }
  .imp-table { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 17px; }
  .imp-table th { padding: 8px 10px; border-bottom: 1px solid var(--imp-border); color: var(--imp-muted); font-weight: 500; text-align: left; white-space: nowrap; }
  .imp-table td { padding: 8px 10px; border-bottom: 1px solid var(--imp-border); color: var(--imp-text); vertical-align: top; }
  .imp-table tbody tr:last-child td { border-bottom: 0; }
  .imp-row.is-repeatable { background: color-mix(in srgb, var(--imp-accent) 6%, transparent); }
  .imp-title { display: block; font-weight: 600; }
  .imp-id { display: inline-block; margin-right: 6px; color: var(--imp-muted); font-size: 11px; }
  .imp-num { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .imp-actions { display: flex; flex-wrap: wrap; gap: 4px; }

  .imp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 10px; border: 1px solid var(--imp-border-strong); border-radius: var(--imp-radius-sm); background: var(--imp-surface); color: var(--imp-text); font-size: 12px; line-height: 16px; font-weight: 500; white-space: nowrap; cursor: pointer; }
  .imp-btn:hover { background: var(--imp-surface-2); }
  .imp-btn-sm { height: 24px; padding: 0 8px; font-size: 11px; }
  .imp-btn-ghost { border-color: var(--imp-border); background: transparent; color: var(--imp-muted); }
  .imp-btn-ghost:hover { color: var(--imp-text); }
}
`;
