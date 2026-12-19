// 5A.14 · страница каркаса S1 (/shell): стили макета provisions/orchestrator-panel-app
// (styles/app.css: .frame-panel, .frame-head, .frame-tags, .frame-slot, .tag, иконка layers).
// Селекторы скоупятся корнем .orch-shell-design: панель не красит чужой DSH UI.
// Токены (--surface, --border, --fs-h1, --r-card, ...) приходят от .orch-panel-root в shell.jsx.
export default `
@scope (.orch-shell-design) {
  :scope {
    --ic-layers: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E");
  }

  .frame-panel { padding: 16px; gap: 16px; }

  h1, h2, p { margin: 0; }
  .i-layers { --icon: var(--ic-layers); }

  .frame-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .frame-head h1 {
    margin-top: 4px;
    font-size: var(--fs-h1);
    line-height: var(--lh-h1);
    font-weight: 600;
  }

  .frame-head p {
    max-width: 65ch;
    margin-top: 4px;
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  .frame-tags {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border: 1px solid var(--border);
    border-radius: var(--r-chip);
    background: transparent;
    color: var(--text-muted);
    font-size: var(--fs-micro);
    line-height: var(--lh-micro);
    white-space: nowrap;
  }

  .frame-slot {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px;
    border: 1px dashed var(--border-strong);
    border-radius: var(--r-card);
    background-color: var(--surface);
    background-image: radial-gradient(circle, var(--border) 1px, transparent 1px);
    background-size: 24px 24px;
    text-align: center;
  }

  .frame-slot-icon {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent-ink);
  }

  .frame-slot-icon .i { --sz: 22px; }

  .frame-slot-title {
    font-size: var(--fs-h2);
    line-height: var(--lh-h2);
    font-weight: 600;
  }

  .frame-slot-text {
    max-width: 52ch;
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }
}
`
