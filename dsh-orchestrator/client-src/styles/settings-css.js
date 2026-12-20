// S6 · Настройки - стили страниц 06-settings, 06b-roles-soul и 06c-roles-history макета
// provisions/orchestrator-panel-app плюс недостающие примитивы app.css (перенесены 1:1).
// Все селекторы скоупятся корнем .orch-settings: панель не красит чужой DSH UI.
// Токены (--bg, --surface, --text, --fs-body, ...) приходят от .orch-panel-root в shell.jsx.
export default `@scope (.orch-settings) {
  :scope {
    /* иконки app.css макета: в shell.jsx объявлена только часть */
    --ic-cpu: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='7' y='7' width='10' height='10' rx='2'/%3E%3Cpath d='M4 9h3M4 15h3M17 9h3M17 15h3M9 4v3M15 4v3M9 17v3M15 17v3'/%3E%3C/svg%3E");
    --ic-key: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='15' r='4'/%3E%3Cpath d='M11 12l9-9M17 4l3 3M14 7l2 2'/%3E%3C/svg%3E");
    --ic-board: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Cpath d='M9 4v16M15 4v16'/%3E%3C/svg%3E");
    --ic-layers: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E");
    --ic-flag: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4M5 4h11l-2 4 2 4H5'/%3E%3C/svg%3E");
    --ic-bolt: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M13 2L4 14h7l-1 8 9-12h-7l1-8z'/%3E%3C/svg%3E");
    --ic-activity: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12h4l2.5-7 5 14 2.5-7h4'/%3E%3C/svg%3E");
    --ic-database: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cellipse cx='12' cy='5' rx='8' ry='3'/%3E%3Cpath d='M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'/%3E%3C/svg%3E");
    --ic-user: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='4'/%3E%3Cpath d='M4 21c0-4 3.5-6 8-6s8 2 8 6'/%3E%3C/svg%3E");
    --ic-check: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
    --ic-plus: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E");
    --ic-trash: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'/%3E%3C/svg%3E");
    --ic-lock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E");
    --ic-alert: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E");
    --ic-arrow-down: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 5v14M6 13l6 6 6-6'/%3E%3C/svg%3E");
    --ic-arrow-left: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12H5M11 18l-6-6 6-6'/%3E%3C/svg%3E");
    --ic-arrow-right: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E");
    --ic-upload: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 16V4M7 9l5-5 5 5M4 20h16'/%3E%3C/svg%3E");
    --ic-eye: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E");
    --ic-refresh: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E");
    --ic-copy: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='9' y='9' width='12' height='12' rx='2'/%3E%3Cpath d='M5 15V5a2 2 0 0 1 2-2h10'/%3E%3C/svg%3E");
    --ic-clock: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E");
    --ic-play: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E");
    --ic-journal: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M8 6h12M8 12h12M8 18h12'/%3E%3Ccircle cx='4' cy='6' r='1'/%3E%3Ccircle cx='4' cy='12' r='1'/%3E%3Ccircle cx='4' cy='18' r='1'/%3E%3C/svg%3E");
    --ic-shield: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z'/%3E%3C/svg%3E");
    --ic-x: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E");

    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-sans);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
  }

  .i-cpu { --icon: var(--ic-cpu); }
  .i-key { --icon: var(--ic-key); }
  .i-board { --icon: var(--ic-board); }
  .i-layers { --icon: var(--ic-layers); }
  .i-flag { --icon: var(--ic-flag); }
  .i-bolt { --icon: var(--ic-bolt); }
  .i-activity { --icon: var(--ic-activity); }
  .i-database { --icon: var(--ic-database); }
  .i-user { --icon: var(--ic-user); }
  .i-check { --icon: var(--ic-check); }
  .i-plus { --icon: var(--ic-plus); }
  .i-trash { --icon: var(--ic-trash); }
  .i-lock { --icon: var(--ic-lock); }
  .i-alert { --icon: var(--ic-alert); }
  .i-arrow-down { --icon: var(--ic-arrow-down); }
  .i-arrow-left { --icon: var(--ic-arrow-left); }
  .i-arrow-right { --icon: var(--ic-arrow-right); }
  .i-upload { --icon: var(--ic-upload); }
  .i-eye { --icon: var(--ic-eye); }
  .i-refresh { --icon: var(--ic-refresh); }
  .i-copy { --icon: var(--ic-copy); }
  .i-clock { --icon: var(--ic-clock); }
  .i-play { --icon: var(--ic-play); }
  .i-journal { --icon: var(--ic-journal); }
  .i-shield { --icon: var(--ic-shield); }
  .i-x, .i-close { --icon: var(--ic-x); }
/* Кнопки */

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: var(--r-card);
  font-family: var(--font-sans);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.btn .i {
  --sz: 16px;
}

.btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
}

.btn:active {
  transform: scale(0.98);
}

.btn-primary {
  background: var(--accent-fill);
  border-color: var(--accent-fill);
  color: var(--accent-contrast);
}

.btn-primary:hover {
  background: var(--accent-fill-hover);
  border-color: var(--accent-fill-hover);
}

.btn-secondary {
  background: var(--surface);
  border-color: var(--border);
  color: var(--text);
}

.btn-secondary:hover {
  background: var(--surface-2);
  border-color: var(--border-strong);
}

.btn-ghost {
  background: transparent;
  border-color: transparent;
  color: var(--text-muted);
}

.btn-ghost:hover {
  background: var(--surface-2);
  border-color: transparent;
  color: var(--text);
}

.btn-ghost-danger {
  border-color: transparent;
  background: transparent;
  color: var(--danger-ink);
}

.btn-ghost-danger:hover {
  border-color: transparent;
  background: var(--danger-soft);
  color: var(--danger-ink);
}

.btn-danger {
  background: var(--danger-fill);
  border-color: var(--danger-fill);
  color: var(--danger-contrast);
}

.btn-danger:hover {
  background: var(--danger-fill-hover);
  border-color: var(--danger-fill-hover);
}

.btn-sm {
  height: 28px;
  padding: 0 10px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
}

.btn-sm .i {
  --sz: 14px;
}

.btn[disabled],
.is-disabled {
  opacity: 0.4;
  pointer-events: none;
  cursor: not-allowed;
}

.btn-icon {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 1px solid transparent;
  border-radius: var(--r-icon);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition:
    background var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.btn-icon .i {
  --sz: 16px;
}

.btn-icon:hover {
  background: var(--surface-2);
  color: var(--text);
}

.btn-icon:active {
  transform: scale(0.92);
}

/* Поля и поиск */

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 500;
  color: var(--text-dim);
}

.input,
.select,
.textarea {
  width: 100%;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  color: var(--text);
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.input,
.select {
  height: 32px;
  padding: 0 10px;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}

.textarea {
  min-height: 72px;
  padding: 8px 10px;
  resize: vertical;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}

.input::placeholder,
.textarea::placeholder {
  color: var(--text-muted);
  opacity: 1;
}

.input:hover,
.select:hover,
.textarea:hover {
  border-color: var(--border-strong);
}

.input:focus,
.select:focus,
.textarea:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}

.input[readonly] {
  background: var(--bg);
  color: var(--text-dim);
}

.input-sm {
  height: 28px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  padding: 0 8px;
}

.select-wrap {
  position: relative;
  min-width: 0;
}

.select-wrap .i {
  position: absolute;
  top: 50%;
  right: 9px;
  --sz: 14px;
  transform: translateY(-50%);
  color: var(--text-muted);
  pointer-events: none;
}

.select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 28px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  cursor: pointer;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.search > .i-search {
  position: absolute;
  left: 9px;
  --sz: 14px;
  color: var(--text-muted);
  pointer-events: none;
}

.search .input {
  padding-left: 29px;
  padding-right: 8px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
}

.search .input:not(:placeholder-shown) {
  padding-right: 28px;
}

.search .input::-webkit-search-cancel-button {
  display: none;
}

.search-clear {
  position: absolute;
  right: 2px;
  display: none;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--r-icon);
  color: var(--text-muted);
}

.search-clear:hover {
  background: var(--surface-2);
  color: var(--text);
}

.search .input:not(:placeholder-shown) + .search-clear {
  display: grid;
}

/* Переключатели, чекбоксы */

.switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  color: var(--text);
  cursor: pointer;
  user-select: none;
}

.switch > input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  margin: 0;
}

.switch-track {
  position: relative;
  flex: none;
  width: 36px;
  height: 20px;
  border: 1px solid var(--border);
  border-radius: var(--r-pill);
  background: var(--surface-2);
  transition:
    background var(--dur-switch) var(--ease-out),
    border-color var(--dur-switch) var(--ease-out);
}

.switch-track::after {
  content: "";
  position: absolute;
  top: 1px;
  left: 1px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--switch-knob);
  box-shadow: var(--shadow-sm);
  transition: transform var(--dur-switch) var(--ease-spring);
}

.switch > input:checked + .switch-track {
  border-color: var(--accent);
  background: var(--accent);
}

.switch > input:checked + .switch-track::after {
  transform: translateX(16px);
}

.switch > input:focus-visible + .switch-track {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.switch > input:disabled + .switch-track {
  opacity: 0.4;
}

.cb {
  display: inline-grid;
  place-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  margin: 0;
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid var(--border-strong);
  border-radius: 4px;
  background-color: var(--surface);
  cursor: pointer;
  transition:
    background-color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
}

.cb:checked {
  border-color: var(--accent-fill);
  background-color: var(--accent-fill);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
  background-position: center;
  background-repeat: no-repeat;
  background-size: 12px 12px;
}

.cb:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Чипы, бейджи */

.count-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--r-chip);
  background: var(--surface-2);
  color: var(--text-dim);
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.c-badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--r-chip);
  background: var(--surface-2);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--fs-micro);
  line-height: 1;
  font-weight: 600;
  white-space: nowrap;
}

.type-chip {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--r-chip);
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 600;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.type-chip[data-type="feat"] { background: var(--type-feat-bg); color: var(--type-feat-ink); }
.type-chip[data-type="bug"] { background: var(--type-bug-bg); color: var(--type-bug-ink); }
.type-chip[data-type="process"] { background: var(--type-process-bg); color: var(--type-process-ink); }
.type-chip[data-type="ci"] { background: var(--type-ci-bg); color: var(--type-ci-ink); }
.type-chip[data-type="docs"] { background: var(--type-docs-bg); color: var(--type-docs-ink); }
.type-chip[data-type="tech"] { background: var(--type-tech-bg); color: var(--type-tech-ink); }

.crit {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
}

.crit-dot {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 50%;
  background: var(--crit-p3);
}

.crit-dot[data-priority="P0"] { background: var(--crit-p0); }
.crit-dot[data-priority="P1"] { background: var(--crit-p1); }
.crit-dot[data-priority="P2"] { background: var(--crit-p2); }
.crit-dot[data-priority="P3"] { background: var(--crit-p3); }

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

.av {
  display: inline-grid;
  place-items: center;
  width: var(--av, 28px);
  height: var(--av, 28px);
  flex: none;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--text);
  font-size: var(--fs-micro);
  line-height: 1;
  font-weight: 600;
  user-select: none;
}

.av--accent {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.av-ring {
  display: inline-grid;
  place-items: center;
  width: var(--av, 28px);
  height: var(--av, 28px);
  flex: none;
  border-radius: 50%;
  background: conic-gradient(var(--accent) 0 70%, var(--surface-2) 70% 100%);
}

.av-ring > .av {
  width: calc(var(--av, 28px) - 4px);
  height: calc(var(--av, 28px) - 4px);
}

.av-ring.is-running {
  animation: st-pulse var(--dur-pulse) ease-in-out infinite;
}

/* Уведомления, тултипы */
.seg {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  background: var(--surface-2);
}

.seg button {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--r-icon);
  color: var(--text-dim);
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  font-weight: 500;
  white-space: nowrap;
  transition:
    background var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out);
}

.seg button:hover {
  color: var(--text);
}

.seg button.is-active {
  border-color: var(--border);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-sm);
}

.md-editor {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--r-card);
  background: var(--surface);
  transition:
    border-color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.md-editor:focus-within {
  border-color: var(--accent);
  box-shadow: var(--focus-ring);
}

.md-toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 36px;
  padding: 0 6px;
  border-bottom: 1px solid var(--border);
  background: var(--bg);
}

.md-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: var(--r-icon);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: var(--fs-small);
  line-height: 1;
  font-weight: 600;
}

.md-btn .i {
  --sz: 14px;
}

.md-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.md-hint {
  margin-left: auto;
  padding-right: 6px;
  color: var(--text-muted);
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
}

.md-reset {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  margin-left: 6px;
  padding: 0 8px;
  border-radius: var(--r-icon);
  color: var(--text-muted);
  font-family: inherit;
  font-size: var(--fs-small);
  line-height: var(--lh-small);
  font-weight: 500;
}

.md-reset:hover {
  background: var(--surface-2);
  color: var(--text);
}

.md-reset .i {
  --sz: 13px;
}

.md-save {
  margin-left: 6px;
  height: 28px;
  padding: 0 9px;
  font-size: var(--fs-micro);
  line-height: var(--lh-micro);
}

.md-save .i {
  --sz: 12px;
}

.md-area {
  display: block;
  width: 100%;
  height: 200px;
  padding: 10px 12px;
  border: 0;
  outline: 0;
  resize: none;
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: var(--fs-mono);
  line-height: 20px;
}
.modal-head-left {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .modal-sub {
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .settings-nav {
      flex: none;
      width: 216px;
      overflow-y: auto;
      padding: 12px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .set-nav {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .set-nav-item {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding: 0 10px;
      border-radius: var(--r-icon);
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      white-space: nowrap;
      transition:
        background var(--dur-fast) var(--ease-out),
        color var(--dur-fast) var(--ease-out);
    }

    .set-nav-item .i {
      --sz: 16px;
      color: var(--text-muted);
    }

    .set-nav-item:hover {
      background: var(--surface-2);
    }

    [data-state="models"] .set-nav-item[data-nav="models"],
    [data-state="access"] .set-nav-item[data-nav="access"],
    [data-state="board"] .set-nav-item[data-nav="board"],
    [data-state="flow"] .set-nav-item[data-nav="flow"],
    [data-state="release"] .set-nav-item[data-nav="release"],
    [data-state="automation"] .set-nav-item[data-nav="automation"],
    [data-state="notifications"] .set-nav-item[data-nav="notifications"],
    [data-state="experiments"] .set-nav-item[data-nav="experiments"],
    [data-state="data"] .set-nav-item[data-nav="data"] {
      background: var(--accent-soft);
      color: var(--accent-ink);
      font-weight: 500;
    }

    [data-state="models"] .set-nav-item[data-nav="models"] .i,
    [data-state="access"] .set-nav-item[data-nav="access"] .i,
    [data-state="board"] .set-nav-item[data-nav="board"] .i,
    [data-state="flow"] .set-nav-item[data-nav="flow"] .i,
    [data-state="release"] .set-nav-item[data-nav="release"] .i,
    [data-state="automation"] .set-nav-item[data-nav="automation"] .i,
    [data-state="notifications"] .set-nav-item[data-nav="notifications"] .i,
    [data-state="experiments"] .set-nav-item[data-nav="experiments"] .i,
    [data-state="data"] .set-nav-item[data-nav="data"] .i {
      color: currentColor;
    }

    .settings-content {
      flex: 1;
      min-width: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 20px 24px 24px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .set-pane {
      display: none;
    }

    [data-state="models"] .set-pane[data-pane="models"],
    [data-state="access"] .set-pane[data-pane="access"],
    [data-state="board"] .set-pane[data-pane="board"],
    [data-state="flow"] .set-pane[data-pane="flow"],
    [data-state="release"] .set-pane[data-pane="release"],
    [data-state="automation"] .set-pane[data-pane="automation"],
    [data-state="notifications"] .set-pane[data-pane="notifications"],
    [data-state="experiments"] .set-pane[data-pane="experiments"],
    [data-state="data"] .set-pane[data-pane="data"] {
      display: block;
    }

    .set-head {
      margin-bottom: 16px;
    }

    .set-head h2 {
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .set-head p {
      margin-top: 4px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .model-head,
    .model-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 56px 64px 80px 28px;
      gap: 8px;
      align-items: center;
    }

    .model-head {
      padding-bottom: 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .model-head span:nth-child(2),
    .model-head span:nth-child(3),
    .model-head span:nth-child(4) {
      text-align: center;
    }

    .model-row {
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }

    .model-row .switch {
      justify-self: center;
    }

    .model-count-input {
      padding: 0 4px;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }

    .model-chip {
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      height: 28px;
      padding: 0 8px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--r-chip);
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .bool {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      justify-self: center;
    }

    .bool .i {
      --sz: 14px;
    }

    .bool.is-on {
      border-radius: 50%;
      background: var(--success-soft);
      color: var(--success);
    }

    .bool.is-off {
      color: var(--text-muted);
    }

    .model-count {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      text-align: center;
    }

    .model-delete {
      justify-self: end;
    }
    .models-actions {
      margin-top: 12px;
    }

    .models-summary {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .models-summary-label {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .models-summary-value {
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .models-summary-note {
      margin-left: auto;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .dsh-catalog {
      max-width: 560px;
      margin-top: 18px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .dsh-catalog-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .dsh-provider {
      margin-top: 10px;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .dsh-model {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 5px 0;
      border-top: 1px solid var(--border);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .dsh-model-name {
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .dsh-model-flag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .dsh-model-flag.is-in {
      color: var(--success-ink);
    }

    .dsh-model-flag .i {
      --sz: 12px;
    }

    .dsh-catalog .field-hint {
      margin-top: 8px;
    }

    .models-warning {
      margin-top: 10px;
    }

    .form-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
    }

    .field-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .unit-input {
      position: relative;
    }

    .unit-input .input {
      padding-right: 32px;
      font-variant-numeric: tabular-nums;
    }

    .unit-input > span {
      position: absolute;
      top: 50%;
      right: 9px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      pointer-events: none;
      transform: translateY(-50%);
    }

    .password-field {
      position: relative;
    }

    .password-field .input {
      padding-right: 40px;
    }

    .password-eye {
      position: absolute;
      top: 50%;
      right: 2px;
      transform: translateY(-50%);
    }

    .access-field {
      max-width: 520px;
    }

    .access-encrypt {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      max-width: 520px;
      margin-top: 16px;
    }

    .access-check {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 16px;
    }

    .access-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--success-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .access-card {
      max-width: 560px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
    }

    .access-card + .access-card {
      margin-top: 12px;
    }

    .access-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .access-card-head .option-desc {
      margin-top: 2px;
    }

    .access-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 12px;
      margin-top: 12px;
    }

    .access-flag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 24px;
      color: var(--success-ink);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-variant-numeric: tabular-nums;
    }

    .access-storage {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 34px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .access-token-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      max-width: 360px;
      margin-top: 12px;
    }

    .access-token-field {
      max-width: 460px;
      margin-top: 12px;
    }

    .access-token-row .field-label {
      margin: 0;
    }

    .access-card .access-check {
      margin-top: 12px;
    }

    .access-card .field-hint {
      margin-top: 8px;
    }

    .hint-lock {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-top: 8px;
    }

    .hint-lock .i {
      --sz: 12px;
      flex: none;
    }

    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--success);
    }

    .theme-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: start;
      margin-top: 16px;
    }

    .theme-row .field {
      gap: 6px;
    }

    .theme-row .seg {
      justify-self: start;
    }

    .checks-head,
    .check-row {
      display: grid;
      grid-template-columns: 36px 104px minmax(0, 1fr) 78px 104px 28px;
      gap: 8px;
      align-items: center;
    }

    .checks-head {
      padding-bottom: 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .check-row {
      padding: 8px 0;
      border-top: 1px solid var(--border);
    }

    .check-row .switch {
      min-height: 28px;
    }

    .check-row .btn-icon {
      justify-self: end;
    }

    .dense {
      height: 32px;
      padding: 0 8px;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .cmd-input {
      font-family: var(--font-mono);
      font-size: var(--fs-small);
    }

    .checks-add {
      margin-top: 12px;
    }

    .release-provider {
      max-width: 360px;
      margin-top: 16px;
    }

    .release-extra {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 190px;
      gap: 16px;
      align-items: start;
      margin-top: 16px;
    }

    .option-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 0;
      border-bottom: 1px solid var(--border);
    }

    .option-row.no-line {
      padding-top: 0;
      border-bottom: 0;
    }

    .option-row.align-center {
      align-items: center;
    }

    .option-row .switch {
      margin-top: 1px;
    }

    .option-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 500;
    }

    .option-desc {
      margin-top: 2px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .automation-list .option-row:first-child {
      padding-top: 0;
    }

    .session-field {
      max-width: 220px;
      margin-top: 16px;
    }

    .matrix {
      width: 100%;
      table-layout: auto;
    }

    .matrix th {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 500;
      text-align: left;
    }

    .matrix thead th {
      padding: 0 0 6px;
    }

    .matrix thead th:not(:first-child) {
      width: 64px;
      text-align: center;
    }

    .matrix tbody th {
      padding: 8px 8px 8px 0;
      border-top: 1px solid var(--border);
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 400;
    }

    .matrix td {
      padding: 4px 0;
      border-top: 1px solid var(--border);
      text-align: center;
    }

    .matrix-label {
      position: relative;
      display: grid;
      place-items: center;
      width: 44px;
      height: 36px;
      margin: 0 auto;
      border-radius: var(--r-icon);
      cursor: pointer;
    }

    .matrix-label:hover {
      background: var(--bg);
    }

    .matrix-input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }

    .matrix-box {
      display: grid;
      place-items: center;
      width: 16px;
      height: 16px;
      flex: none;
      border: 1px solid var(--border-strong);
      border-radius: 4px;
      background-color: var(--surface);
      pointer-events: none;
      transition:
        background-color var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .matrix-input:checked + .matrix-box {
      border-color: var(--accent-fill);
      background-color: var(--accent-fill);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E");
      background-position: center;
      background-repeat: no-repeat;
      background-size: 12px 12px;
    }

    .matrix-input:focus-visible + .matrix-box {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .sound-row {
      display: flex;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
    }

    .sound-row .seg {
      justify-self: start;
    }

    .sound-listen {
      height: 28px;
    }

    .matrix-hint {
      margin-top: 10px;
    }

    .db-path {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 560px;
    }

    .db-path .input {
      flex: 1;
      font-family: var(--font-mono);
      font-size: var(--fs-small);
    }

    .storage {
      max-width: 560px;
      margin-top: 18px;
    }

    .storage-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 6px;
    }

    .storage-size {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .storage-bar {
      height: 8px;
      overflow: hidden;
      border-radius: var(--r-pill);
      background: var(--surface-2);
    }

    .storage-bar > i {
      display: block;
      width: 83%;
      height: 100%;
      border-radius: inherit;
      background: var(--warning);
    }

    .retention-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      max-width: 560px;
      margin-top: 16px;
    }

    .storage-hint {
      margin-top: 6px;
    }

    .col-settings {
      max-width: 560px;
      margin-top: 18px;
    }

    .col-settings-head,
    .col-settings-row {
      display: grid;
      grid-template-columns: 150px 150px minmax(0, 1fr);
      gap: 12px;
      align-items: center;
    }

    .col-settings-head {
      padding-bottom: 5px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .col-settings-row {
      padding: 5px 0;
      border-top: 1px solid var(--border);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .col-settings-row .col-id {
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
    }

    .col-settings-row .input {
      height: 28px;
      font-size: var(--fs-small);
    }

    .sandbox-field {
      max-width: 460px;
      margin-top: 16px;
    }

    .automation-row {
      margin-top: 16px;
    }

    .data-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 20px;
    }

    .data-note {
      max-width: 560px;
      margin-top: 12px;
    }

    .modal-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .modal-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .flow-presets {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 16px;
      align-items: start;
    }

    .flow-preset {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .flow-preset-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .flow-preset-title {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .flow-preset .tag {
      height: 18px;
      padding: 0 5px;
      font-size: var(--fs-micro);
      line-height: 18px;
    }

    .flow-stages {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .flow-stage {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
      color: var(--text);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .flow-stage strong {
      font-weight: 600;
    }

    .flow-stage-arrow {
      color: var(--text-muted);
    }

    .flow-stage-meta {
      color: var(--text-muted);
    }

    .flow-subhead {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin: 4px 0 6px;
    }

    .flow-subhead h3 {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .flow-subhead span {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .type-head,
    .type-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 52px 124px 64px 72px 28px;
      gap: 8px;
      align-items: center;
    }

    .type-head {
      padding-bottom: 5px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .type-head span:nth-child(2),
    .type-head span:nth-child(4),
    .type-head span:nth-child(5) {
      text-align: center;
    }

    .type-row {
      padding: 6px 0;
      border-top: 1px solid var(--border);
    }

    .type-row .input,
    .type-row .select {
      height: 28px;
      font-size: var(--fs-small);
    }

    .type-color {
      width: 32px;
      height: 28px;
      padding: 2px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      cursor: pointer;
    }

    .type-row .switch {
      justify-self: center;
    }

    .flow-actions {
      margin-top: 12px;
    }

    .exp-weights,
    .exp-fields {
      display: grid;
      gap: 12px;
    }

    .exp-weights {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .exp-fields {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      margin-top: 14px;
    }

    .exp-block-title {
      margin-top: 16px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .exp-table-wrap {
      margin-top: 8px;
      overflow-x: auto;
    }

    .exp-table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .exp-table th {
      padding: 0 6px 6px 0;
      border-bottom: 1px solid var(--border);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 500;
      text-align: left;
      white-space: nowrap;
    }

    .exp-table td {
      padding: 7px 6px 7px 0;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }

    .exp-table td.exp-id,
    .exp-table td.exp-lever {
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      color: var(--text-muted);
    }

    .exp-table td.exp-dates {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      white-space: nowrap;
    }

    .exp-state {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 6px;
      border-radius: var(--r-chip);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      white-space: nowrap;
    }

    .exp-state.is-running {
      background: var(--accent-soft);
      color: var(--accent-ink);
    }

    .exp-state.is-adopted {
      background: var(--success-soft);
      color: var(--success-ink);
    }

    .exp-state.is-reverted {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .exp-ci {
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .exp-prereg {
      margin-top: 10px;
    }

    .exp-prereg summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 36px;
      padding: 0 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      cursor: pointer;
      list-style: none;
    }

    .exp-prereg summary::-webkit-details-marker {
      display: none;
    }

    .exp-prereg-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 400;
    }

    .exp-prereg-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 16px;
      margin: 0;
      padding: 12px;
      border: 1px solid var(--border);
      border-top: 0;
      border-radius: 0 0 var(--r-card) var(--r-card);
      background: var(--bg);
    }

    .exp-prereg-grid > div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .exp-prereg-grid dt {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .exp-prereg-grid dd {
      margin: 0;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      overflow-wrap: anywhere;
    }

    .exp-prereg-grid code {
      color: var(--text);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
.rs-head-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .rs-back {
      height: 28px;
      padding: 0 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .rs-back:hover {
      color: var(--text);
    }

    .rs-body {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }

    .rs-cols {
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr) 272px;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }

    .rs-roles {
      min-width: 0;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 12px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .rs-roles-head {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }

    .rs-kicker {
      color: var(--text-dim);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .rs-role-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .role-item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      width: 100%;
      padding: 8px;
      border: 1px solid transparent;
      border-radius: var(--r-card);
      background: transparent;
      color: var(--text);
      text-align: left;
      cursor: pointer;
      transition:
        background var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .role-item:hover {
      background: var(--surface-2);
    }

    [data-state="default"] .role-item[data-role="coder"],
    [data-state="empty"] .role-item[data-role="tester"] {
      border-color: var(--accent-soft);
      background: var(--accent-soft);
    }

    .role-top {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .role-icon {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      flex: none;
      border-radius: var(--r-icon);
      background: var(--surface-2);
      color: var(--text-muted);
      transition:
        background var(--dur-fast) var(--ease-out),
        color var(--dur-fast) var(--ease-out);
    }

    .role-icon .i {
      --sz: 14px;
    }

    [data-state="default"] .role-item[data-role="coder"] .role-icon,
    [data-state="empty"] .role-item[data-role="tester"] .role-icon {
      background: var(--surface);
      color: var(--accent-ink);
    }

    .role-name {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      white-space: nowrap;
    }

    .role-badges {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .role-badge {
      display: inline-flex;
      align-items: center;
      height: 18px;
      padding: 0 5px;
      border: 1px solid var(--border);
      border-radius: var(--r-chip);
      background: var(--surface);
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .role-badge.is-empty {
      border-color: transparent;
      background: var(--warning-soft);
      color: var(--warning-ink);
    }

    .role-count {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }

    .rs-main {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 16px;
      background: var(--surface);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .rs-main-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 8px;
      flex: none;
    }

    .rs-role-title {
      margin-top: 2px;
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .role-name-empty {
      display: none;
    }

    [data-state="empty"] .role-name-default {
      display: none;
    }

    [data-state="empty"] .role-name-empty {
      display: inline;
    }

    .rs-editor {
      display: flex;
      flex-direction: column;
      height: 320px;
      flex: none;
    }

    .rs-editor .md-area {
      flex: 1;
      height: auto;
      min-height: 0;
      line-height: 20px;
    }

    .soul-empty {
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 320px;
      flex: none;
      padding: 24px;
      border: 1px dashed var(--border-strong);
      border-radius: var(--r-card);
      background: var(--bg);
      text-align: center;
    }

    [data-state="empty"] .rs-editor-wrap {
      display: none;
    }

    [data-state="empty"] .soul-empty {
      display: flex;
    }

    .soul-empty-icon {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--surface-2);
      color: var(--text-muted);
    }

    .soul-empty-icon .i {
      --sz: 20px;
    }

    .soul-empty-text {
      max-width: 32ch;
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 500;
    }

    .rs-main-hint {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .rs-feed {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      padding: 12px;
      border-left: 1px solid var(--border);
      background: var(--surface);
    }

    .rs-feed-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: none;
    }

    .rs-feed-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
      white-space: nowrap;
    }

    .feed-count-empty {
      display: none;
    }

    [data-state="empty"] .feed-count-default {
      display: none;
    }

    [data-state="empty"] .feed-count-empty {
      display: inline-flex;
    }

    .insert-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
      min-height: 0;
      overflow-x: hidden;
      overflow-y: auto;
      padding-right: 2px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .insert-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
    }

    .insert-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .insert-author {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
      white-space: nowrap;
    }

    .insert-time {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
    }

    .insert-remove {
      margin-left: auto;
      height: 24px;
      padding: 0 4px;
      border-radius: var(--r-chip);
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .insert-remove:hover {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .insert-text {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      overflow-wrap: anywhere;
    }

    .insert-text .code {
      font-size: var(--fs-small);
    }

    .insert-empty {
      display: none;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 16px;
      border: 1px dashed var(--border-strong);
      border-radius: var(--r-card);
      background: var(--bg);
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      text-align: center;
    }

    .insert-empty .i {
      --sz: 20px;
    }

    [data-state="empty"] .insert-list {
      display: none;
    }

    [data-state="empty"] .insert-empty {
      display: flex;
    }

    .insert-add {
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex: none;
      padding-top: 10px;
      border-top: 1px solid var(--border);
    }

    .rs-field-label {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 500;
    }

    .insert-input {
      display: block;
      width: 100%;
      min-height: 56px;
      padding: 8px 10px;
      resize: none;
      border: 1px solid var(--border);
      border-radius: var(--r-icon);
      outline: 0;
      background: var(--surface);
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }

    .insert-input::placeholder {
      color: var(--text-muted);
    }

    .insert-input:focus {
      border-color: var(--accent);
      box-shadow: var(--focus-ring);
    }

    .insert-add-row {
      display: flex;
      justify-content: flex-end;
    }

    .brief-preview {
      flex: none;
      border-top: 1px solid var(--border);
      background: var(--bg);
    }

    .brief-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 40px;
      padding: 0 16px;
      list-style: none;
      cursor: pointer;
      user-select: none;
    }

    .brief-summary::-webkit-details-marker {
      display: none;
    }

    .brief-summary:hover {
      background: var(--surface-2);
    }

    .brief-summary-main {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .brief-title {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
    }

    .brief-meta {
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
    }

    .brief-meta-empty {
      display: none;
    }

    [data-state="empty"] .brief-meta-default {
      display: none;
    }

    [data-state="empty"] .brief-meta-empty {
      display: inline;
    }

    .brief-chevron {
      --sz: 16px;
      color: var(--text-muted);
      transition: transform var(--dur-switch) var(--ease-out);
    }

    .brief-preview[open] .brief-chevron {
      transform: rotate(180deg);
    }

    .brief-body {
      padding: 0 16px 12px;
    }

    .brief-flow {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
      gap: 8px;
      align-items: stretch;
    }

    .brief-flow-empty {
      display: none;
    }

    [data-state="empty"] .brief-flow-default {
      display: none;
    }

    [data-state="empty"] .brief-flow-empty {
      display: grid;
    }

    .brief-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
    }

    .brief-label {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
    }

    .brief-text {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .brief-arrow {
      align-self: center;
      color: var(--text-muted);
    }

    .brief-arrow .i {
      --sz: 16px;
    }

    .rs-history {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      cursor: pointer;
      list-style: none;
    }

    .rs-history::-webkit-details-marker {
      display: none;
    }

    .rs-history .i {
      --sz: 14px;
    }

    .rs-history-drop {
      position: relative;
    }

    .rs-history-drop:not([open]) .rs-history-pop {
      display: none;
    }

    .rs-history-pop {
      position: absolute;
      left: 0;
      bottom: calc(100% + 8px);
      z-index: 60;
      width: 380px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      box-shadow: var(--shadow-lg);
    }

    .rs-history-pop-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .rs-history-pop-head .link {
      display: inline-flex;
      align-items: center;
      min-height: 24px;
      font-weight: 500;
    }

    .rs-snapshot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 0;
      border-bottom: 1px solid var(--border);
    }

    .rs-snapshot:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }

    .rs-snapshot-main {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .rs-snapshot-ver {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .rs-snapshot-meta {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .rs-snapshot .btn {
      flex: none;
      height: 24px;
      padding: 0 7px;
      font-size: var(--fs-micro);
    }
.hist-head-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .hist-back {
      height: 28px;
      padding: 0 6px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }

    .hist-back:hover {
      color: var(--text);
    }

    .hist-body {
      display: grid;
      grid-template-columns: 280px minmax(0, 1fr);
      flex: 1;
      min-height: 0;
    }

    .hist-list {
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      padding: 16px 16px 16px 24px;
      border-right: 1px solid var(--border);
      background: var(--bg);
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .hist-kicker {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .hist-list-head {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .hist-role {
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: 600;
    }

    .hist-list-hint {
      margin-top: 6px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-items {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 12px;
    }

    .hist-item {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
      padding: 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--surface);
      color: var(--text);
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition:
        background var(--dur-fast) var(--ease-out),
        border-color var(--dur-fast) var(--ease-out);
    }

    .hist-item:hover {
      border-color: var(--border-strong);
    }

    .hist-item.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .hist-version {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .hist-meta {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .hist-summary {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-item.is-selected .hist-meta,
    .hist-item.is-selected .hist-summary {
      color: var(--text-dim);
    }

    .hist-detail {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      min-height: 0;
      overflow-y: auto;
      padding: 20px 24px;
      scrollbar-width: thin;
      scrollbar-color: var(--border-strong) transparent;
    }

    .hist-detail-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .hist-title {
      margin-top: 4px;
      color: var(--text);
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }

    .hist-sub {
      margin-top: 4px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
    }

    .hist-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .hist-section-title {
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: 600;
    }

    .hist-diff {
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--r-card);
      background: var(--bg);
      font-family: var(--font-mono);
      font-size: var(--fs-micro);
      line-height: 20px;
    }

    .hist-line {
      display: flex;
      gap: 8px;
      padding: 1px 10px;
      color: var(--text);
      white-space: pre-wrap;
    }

    .hist-line.is-del {
      background: var(--danger-soft);
      color: var(--danger-ink);
    }

    .hist-line.is-add {
      background: var(--success-soft);
      color: var(--success-ink);
    }

    .hist-sign {
      flex: none;
      width: 10px;
      color: inherit;
      font-weight: 600;
      user-select: none;
    }

    .hist-line code {
      font: inherit;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .hist-same {
      padding: 10px 12px;
      border: 1px dashed var(--border);
      border-radius: var(--r-card);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-detail-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: auto;
      padding-top: 4px;
    }

    .hist-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

    .hist-foot-hint {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }

  /* ---------- страница настроек вместо модалки макета ---------- */
  .settings-layout {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--r-panel);
    background: var(--surface);
  }

  .settings-nav {
    flex: none;
    min-height: 0;
  }

  .settings-content {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .settings-content.is-route {
    padding: 0;
    overflow: hidden;
  }

  .settings-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    flex-wrap: wrap;
    padding: 8px 16px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }

  .settings-foot .modal-hint {
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  [data-state="all"] .set-nav-item[data-nav="all"],
  [data-state="soul"] .set-nav-item[data-nav="soul"],
  [data-state="soul-history"] .set-nav-item[data-nav="soul"] {
    background: var(--accent-soft);
    color: var(--accent-ink);
    font-weight: 500;
  }

  [data-state="all"] .set-nav-item[data-nav="all"] .i,
  [data-state="soul"] .set-nav-item[data-nav="soul"] .i,
  [data-state="soul-history"] .set-nav-item[data-nav="soul"] .i {
    color: currentColor;
  }

  [data-state="all"] .set-pane[data-pane="all"] {
    display: block;
  }

  .settings-route-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .settings-route-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .settings-route-title {
    color: var(--text);
    font-size: var(--fs-h2);
    line-height: var(--lh-h2);
    font-weight: 600;
  }

  .settings-route-sub {
    color: var(--text-muted);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
  }

  /* ---------- реестр «Все настройки» (Settings.tsx макета) ---------- */
  .setall { display: flex; flex-direction: column; gap: var(--s3); min-width: 0; }
  .setall-head h2 { margin: 0; color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .setall-head p { margin: 4px 0 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .setall-toolbar { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .setall-search { flex: 1; min-width: 180px; }
  .setall-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .setall-group { border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
  .setall-group-title { display: flex; align-items: center; gap: var(--s2); margin: 0; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--surface-2); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .setall-group-title .count-chip { margin-left: auto; }
  .setall-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--border); }
  .setall-row:first-of-type { border-top: 0; }
  .setall-row.has-error { box-shadow: inset 3px 0 0 var(--danger); }
  .setall-row-head { display: flex; align-items: baseline; gap: var(--s2); justify-content: space-between; }
  .setall-key { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); font-weight: 600; overflow-wrap: anywhere; }
  .setall-kind { flex: none; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-desc { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .setall-control { display: flex; align-items: center; gap: var(--s2); min-width: 0; max-width: 100%; }
  .setall-control .input, .setall-control .select { flex: 1; min-width: 0; }
  .setall-unit { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
  .setall-unit .input { flex: 1; min-width: 0; }
  .setall-unit span { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
  .setall-default { margin: 0; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-default code { font-family: var(--font-mono); }
  .setall-actions { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .setall-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .setall-secret { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; flex: 1; min-width: 0; }
  .setall-secret-value { color: var(--text); font-family: var(--font-mono); font-size: var(--fs-mono); }
  .setall-secret-value.is-empty { color: var(--text-muted); }
  .setall-secret .input { flex: 1 1 220px; min-width: 0; }
  .setall-state { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; margin: 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); color: var(--text-muted); font-size: var(--fs-small); }
  .setall-state.is-error { border-color: var(--danger); color: var(--danger-ink); }
  .setall-empty { margin: 0; padding: 16px 12px; border: 1px dashed var(--border); border-radius: var(--r-card); color: var(--text-muted); font-size: var(--fs-small); text-align: center; }
  .setall-notice { margin: 0; color: var(--success-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }

  /* ---------- общие куски формы S6 ---------- */
  .set-dirty { color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .set-error-text { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .set-json { width: 100%; min-height: 88px; padding: 8px 10px; resize: vertical; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .set-json:focus { outline: none; border-color: var(--accent); box-shadow: var(--focus-ring); }
  .set-json[aria-invalid="true"] { border-color: var(--danger); }
  .set-value { margin: 0; padding: 8px 10px; overflow: auto; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 16px; max-height: 160px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .set-row-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .set-models { display: flex; flex-direction: column; gap: 4px; min-width: 0; max-width: 100%; overflow-x: auto; }
  .set-model-row { display: grid; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid var(--border); }
  .set-model-head { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); border-top: 0; }
  .set-model-name { font-family: var(--font-mono); font-size: var(--fs-small); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .set-inline-switch { justify-self: center; }
  .set-pane-note { margin-top: 10px; }
  .set-seg-field { justify-self: start; }
  .set-mono { font-family: var(--font-mono); }
  .set-muted { color: var(--text-muted); }
  .set-warn { color: var(--warning-ink); }

  /* ---------- тост и подтверждение ---------- */
  .set-toast { position: fixed; right: 20px; bottom: 20px; z-index: 300; display: inline-flex; align-items: center; gap: 8px; max-width: min(460px, calc(100vw - 40px)); padding: 10px 14px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); box-shadow: var(--shadow-lg); color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); }
  .set-toast.is-success { border-color: var(--success); color: var(--success-ink); }
  .set-toast.is-error { border-color: var(--danger); color: var(--danger-ink); }
  .set-toast .i { --sz: 14px; flex: none; }

  .set-confirm-backdrop { position: fixed; inset: 0; z-index: 310; background: var(--overlay); }
  .set-confirm { position: fixed; top: 50%; left: 50%; z-index: 320; display: flex; flex-direction: column; gap: 10px; width: min(440px, calc(100vw - 32px)); padding: 16px; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }
  .set-confirm h2 { color: var(--text); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; }
  .set-confirm p { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
  .set-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }

  /* ---------- экран настроек в панели: состояния и мелочи ---------- */
  .settings-content .orch-states { height: auto; flex: 1; min-height: 0; overflow: visible; padding: 0; gap: 8px; background: transparent; }
  .settings-state-view { display: flex; flex-direction: column; }
  .set-group { margin-top: 16px; }
  .set-group:first-of-type { margin-top: 12px; }
  .setall-compact { max-width: 420px; }
  .settings-content.is-sidebar { padding: 12px; }
  .rs-body > .brief-preview { margin-top: 8px; }
  .hist-detail .hist-back { align-self: flex-start; }

  /* ---------- k5955: читаемые строки, уровни и фолды реестра ---------- */
  .set-pane { max-width: 980px; }

  .set-tier-summary { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .set-tier-chip { display: inline-flex; align-items: baseline; gap: 4px; padding: 2px 8px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
  .set-tier-chip b { color: var(--text); font-variant-numeric: tabular-nums; }
  .set-tier-chip.is-manual { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  .set-tier-chip.is-manual b { color: var(--accent-ink); }
  .set-tier-chip.is-muted { color: var(--text-dim); }

  .setall-row { gap: 8px; padding: 14px 16px; }
  .setall-row.is-derived, .setall-row.is-alias { background: var(--bg); }
  .setall-row .tag { color: var(--text-dim); }
  .setall-row.is-deprecated { background: var(--surface-2); }
  .setall-row.is-derived .setall-key, .setall-row.is-alias .setall-key, .setall-row.is-deprecated .setall-key { color: var(--text-dim); }
  .setall-row-head { align-items: flex-start; gap: 12px; }
  .setall-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .setall-key { font-size: 13px; line-height: 18px; }
  .setall-code { color: var(--text-dim); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: var(--lh-micro); overflow-wrap: anywhere; }
  .setall-badges { display: flex; align-items: center; justify-content: flex-end; gap: 4px; flex-wrap: wrap; }
  .setall-badge { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
  .setall-badge.is-manual { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
  .setall-badge.is-panel { border-color: var(--accent); color: var(--accent-ink); }
  .setall-badge.is-alias { border-color: var(--warning); color: var(--warning-ink); }
  .setall-badge.is-derived { background: var(--surface-2); }
  .setall-badge.is-deprecated { border-color: var(--warning); background: var(--warning-soft); color: var(--warning-ink); }
  .setall-badge.is-source { font-family: var(--font-mono); }

  .setall-desc { color: var(--text-dim); font-size: var(--fs-small); line-height: 18px; overflow-wrap: anywhere; }

  .setall-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px 18px; min-width: 0; margin: 2px 0 0; padding-top: 8px; border-top: 1px dashed var(--border); }
  .setall-fact { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .setall-fact dt { color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
  .setall-fact dd { margin: 0; color: var(--text); font-size: var(--fs-small); line-height: 18px; overflow-wrap: anywhere; }
  .setall-fact dd.set-mono { font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 17px; }

  .setall-effective { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; margin: 0; padding: 6px 10px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); }
  .setall-effective code { color: var(--text); font-family: var(--font-mono); }

  .setall-lock { display: flex; align-items: flex-start; gap: 6px; margin: 0; color: var(--warning-ink); font-size: var(--fs-small); line-height: 18px; overflow-wrap: anywhere; }
  .setall-lock .i { --sz: 14px; flex: none; margin-top: 2px; }
  .setall-value { display: block; flex: 1 1 auto; width: 100%; margin: 0; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); color: var(--text-dim); font-family: var(--font-mono); font-size: var(--fs-micro); line-height: 16px; white-space: pre-wrap; overflow-wrap: anywhere; }

  .setall-fold { border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); overflow: hidden; }
  .setall-fold-summary { display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 14px; border: 0; background: var(--surface-2); color: inherit; font-family: inherit; text-align: left; cursor: pointer; }
  .setall-fold-summary:hover { background: var(--border); }
  .setall-fold-title { flex: none; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
  .setall-fold-note { min-width: 0; overflow: hidden; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); text-overflow: ellipsis; white-space: nowrap; }
  .setall-fold-chev { --sz: 16px; margin-left: auto; flex: none; color: var(--text-muted); transition: transform var(--dur-fast) var(--ease-out); }
  .setall-fold.is-open .setall-fold-chev { transform: rotate(180deg); }
  .setall-fold-body { display: flex; flex-direction: column; gap: 10px; padding: 10px; }
  .setall-fold-hint { max-width: 84ch; margin: 0; padding: 8px 10px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-small); line-height: 18px; }
  .setall-fold.is-deprecated .setall-fold-summary { background: var(--warning-soft); }
  .setall-fold.is-deprecated .setall-fold-title { color: var(--warning-ink); }
  .setall-fold.is-deprecated .setall-fold-note { color: var(--warning-ink); }
  .setall-subgroup { display: flex; flex-direction: column; gap: 6px; }
  .setall-subgroup-title { display: flex; align-items: center; gap: 8px; margin: 0; padding: 2px; color: var(--text-dim); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
  .setall-subgroup-title .count-chip { margin-left: auto; }

  .setall-filters { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .setall-filter { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text-dim); font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; }
  .setall-filter:hover { border-color: var(--border-strong); color: var(--text); }
  .setall-filter.is-active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); font-weight: 500; }
  .setall-filter .count-chip { font-variant-numeric: tabular-nums; }

  @media (max-width: 720px) {
    .settings-layout { flex-direction: column; }
    .settings-nav { width: auto; padding: 8px; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--border); }
    .set-nav { flex-direction: row; }
    .set-nav-item { flex: none; }
    .settings-content { padding: 14px; }
    .setall-row-head { flex-direction: column; }
    .setall-badges { justify-content: flex-start; }
    .setall-fold-note { display: none; }
  }

}
`
