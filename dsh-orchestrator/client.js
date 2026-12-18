window.__ModuleLoader__.load({
  id: "@local/dsh-orchestrator",
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
    (function () { var style = document.createElement('style'); style.setAttribute('data-dsh-plugin', "@local/dsh-orchestrator"); style.textContent = "@scope (.orch-panel-root){.state-stack{flex-direction:column;gap:12px;min-width:0;display:flex}.state-skeleton{flex-direction:column;gap:8px;min-width:0;padding:8px;display:flex}.state-skeleton.is-board{grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;display:grid}.state-skeleton.is-lines{padding:16px}.sk{background:var(--surface-2);border-radius:4px;height:8px;animation:1.6s ease-in-out infinite sk-pulse;display:block}.sk-line{width:100%}.sk-title{width:86%;height:10px}.sk-title.short{width:58%}.sk-id{width:34px;height:10px}.sk-chip{border-radius:var(--r-chip);width:24px;height:18px}.sk-pill{border-radius:var(--r-chip);width:26px;height:16px}.sk-w20{width:20%}.sk-w30{width:30%}.sk-w40{width:40%}.sk-w60{width:60%}.sk-w70{width:70%}.sk-w80{width:80%}.sk-col{border:1px solid var(--border);border-radius:var(--r-card);background:var(--bg);flex-direction:column;gap:8px;padding:8px;display:flex}.sk-col-head{align-items:center;gap:6px;height:28px;display:flex}.sk-card{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);flex-direction:column;gap:6px;min-height:84px;padding:10px 12px;display:flex}.sk-top{align-items:center;gap:6px;height:18px;display:flex}.sk-top .sk-pill{margin-left:auto}.sk-meta{align-items:center;gap:6px;margin-top:auto;display:flex}.sk-av{border-radius:50%;flex:none;width:14px;height:14px}.sk-card:nth-child(2) .sk{animation-delay:.15s}.sk-card:nth-child(3) .sk{animation-delay:.3s}@keyframes sk-pulse{0%,to{opacity:1}50%{opacity:.45}}.state-body{flex-direction:column;gap:12px;min-height:0;padding:16px;display:flex}.state-body.is-center{text-align:center;justify-content:center;align-items:center}.state-title{color:var(--text);font-size:var(--fs-h2);line-height:var(--lh-h2);text-wrap:balance;font-weight:600}.state-text{max-width:36ch;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);text-wrap:pretty}.state-hint{color:var(--text-dim)}.state-note{color:var(--text-muted);font-size:var(--fs-small);padding:12px 16px}.error-icon{background:var(--danger-soft);width:44px;height:44px;color:var(--danger);border-radius:50%;flex:none;place-items:center;display:grid}.error-icon.is-empty{background:var(--surface-2);color:var(--text-muted)}.error-icon .i{--sz:22px}.error-actions{flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;margin-top:6px;display:flex}.offline-bar{border:1px solid var(--warning);border-radius:var(--r-card);background:var(--warning-soft);color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);border-left-width:4px;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;display:flex}.offline-bar.is-error{border-color:var(--danger);background:var(--danger-soft)}.offline-bar>.i{--sz:16px;color:var(--warning);flex:none}.offline-bar.is-error>.i{color:var(--danger)}.offline-bar span{flex:150px;min-width:0}.offline-bar .btn{flex:none}.raw-host,.raw-host>div{display:contents}.board-card{flex-direction:column;display:flex}.board-card .task-card{width:100%}.epic-order-actions{flex-direction:column;gap:2px;margin-left:4px;display:flex}.epic-order-actions .btn-icon{width:22px;height:22px}.epic-order-actions .btn-icon .i{--sz:12px}.epic-add{align-self:flex-start;margin-top:4px}.d1-epic-child-card{cursor:pointer}.d1-epic-child-card:hover{border-color:var(--border-strong)}.drawer-host .drawer{animation:d3-drawer-in var(--dur-drawer) var(--ease-drawer)}.drawer-host .backdrop{animation:d3-fade var(--dur-backdrop) var(--ease-out)}@keyframes d3-drawer-in{0%{transform:translate(100%)}to{transform:none}}@keyframes d3-fade{0%{opacity:0}to{opacity:1}}.raw-host .table-scroll{overflow-x:auto}.nc-modal.release-modal{height:auto;max-height:90vh}.nc-modal.confirm-modal{width:460px;height:auto;max-height:80vh}.nc-modal .modal-actions{align-items:center;gap:8px;display:flex}.nc-modal .modal-sub{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small)}.modal-head-left{flex-wrap:wrap;align-items:baseline;gap:10px;display:flex}.release-id-preview{border:1px dashed var(--border);border-radius:var(--r-chip);background:var(--bg);font-family:var(--font-mono);font-size:var(--fs-mono);padding:6px 10px;display:inline-block}:scope,:scope[data-theme=light]{--lightningcss-light:initial;--lightningcss-dark: ;color-scheme:light;--bg:#f7f8fa;--surface:#fff;--surface-2:#f1f3f6;--text:#1b1f24;--text-muted:#6b7280;--text-dim:#5e6672;--border:#e5e7eb;--border-strong:#d2d7de;--accent:#2f6fed;--accent-soft:#e8f0ff;--accent-ink:#1d4fbf;--accent-fill:#2f6fed;--accent-fill-hover:#2a63d4;--accent-contrast:#fff;--success:#16a34a;--warning:#d97706;--danger:#dc2626;--success-soft:#dcfce7;--warning-soft:#fef3c7;--danger-soft:#fee2e2;--success-ink:#166534;--warning-ink:#92400e;--danger-ink:#991b1b;--danger-fill:#dc2626;--danger-fill-hover:#b91c1c;--danger-contrast:#fff;--st-running:var(--success);--st-suspended:var(--text-muted);--st-blocked:var(--warning);--st-waiting:var(--text-muted);--st-done:var(--success);--st-failed:var(--danger);--type-feat-strip:#86efac;--type-feat-bg:#dcfce7;--type-feat-ink:#166534;--type-bug-strip:#fca5a5;--type-bug-bg:#fee2e2;--type-bug-ink:#991b1b;--type-process-strip:#93c5fd;--type-process-bg:#dbeafe;--type-process-ink:#1e40af;--type-ci-strip:#fdba74;--type-ci-bg:#ffedd5;--type-ci-ink:#9a3412;--type-docs-strip:#d1d5db;--type-docs-bg:#f3f4f6;--type-docs-ink:#374151;--type-tech-strip:#c4b5fd;--type-tech-bg:#ede9fe;--type-tech-ink:#5b21b6;--crit-p0:#dc2626;--crit-p1:#d97706;--crit-p2:#eab308;--crit-p3:#9ca3af;--epic-mint:#a7f3d0cc;--epic-blue:#bfdbfecc;--epic-yellow:#fde68acc;--epic-pink:#fbcfe8cc;--epic-violet:#ddd6fecc;--epic-orange:#fed7aacc;--col-bg:var(--bg);--overlay:#00000059;--tooltip-bg:#111827;--tooltip-fg:#f9fafb;--switch-knob:#fff;--shadow-sm:0 1px 2px #1018280d;--shadow-md:0 4px 12px #10182814;--shadow-lg:0 12px 32px #10182829;--shadow-toast:0 8px 24px #0000002e;--shadow-drawer:-12px 0 40px #1018282e;--shadow-modal:0 24px 64px #1018283d;--focus-ring:0 0 0 3px #2f6fed38;--font-sans:system-ui, \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif;--font-mono:ui-monospace, \"Cascadia Code\", \"SFMono-Regular\", Consolas, \"Liberation Mono\", monospace;--fs-h1:20px;--lh-h1:28px;--fs-h2:16px;--lh-h2:24px;--fs-body:14px;--lh-body:20px;--fs-small:12px;--lh-small:16px;--fs-micro:12px;--lh-micro:16px;--fs-mono:13px;--lh-mono:18px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--r-icon:8px;--r-chip:6px;--r-card:10px;--r-panel:14px;--r-drawer:20px;--r-pill:999px;--dur-fast:.12s;--dur-switch:.2s;--dur-card:.22s;--dur-stack:.26s;--dur-drawer:.26s;--dur-backdrop:.18s;--dur-toast:.2s;--ease-out:cubic-bezier(.22, .61, .36, 1);--ease-drawer:cubic-bezier(.2, .9, .3, 1);--ease-spring:cubic-bezier(.34, 1.56, .64, 1);--dur-pulse:1.6s;--dur-breathe:2s;--dur-sway:1.2s}:scope[data-theme=dark]{--lightningcss-light: ;--lightningcss-dark:initial;color-scheme:dark;--bg:#0b0d10;--surface:#14171c;--surface-2:#1b1f26;--text:#e6e8eb;--text-muted:#9aa3ae;--text-dim:#aab2bd;--border:#232830;--border-strong:#343c47;--accent:#4c8dff;--accent-soft:#16233b;--accent-ink:#8fb6ff;--accent-fill:#2f6fed;--accent-fill-hover:#2a63d4;--accent-contrast:#fff;--success:#4ade80;--warning:#fbbf24;--danger:#f87171;--success-soft:#4ade801f;--warning-soft:#fbbf241f;--danger-soft:#f871711f;--success-ink:#86efac;--warning-ink:#fcd34d;--danger-ink:#fca5a5;--danger-fill:#dc2626;--danger-fill-hover:#b91c1c;--danger-contrast:#fff;--st-running:var(--success);--st-suspended:var(--text-muted);--st-blocked:var(--warning);--st-waiting:var(--text-muted);--st-done:var(--success);--st-failed:var(--danger);--type-feat-strip:#86efac59;--type-feat-bg:#86efac24;--type-feat-ink:#86efac;--type-bug-strip:#fca5a559;--type-bug-bg:#fca5a51f;--type-bug-ink:#fca5a5;--type-process-strip:#93c5fd59;--type-process-bg:#93c5fd24;--type-process-ink:#93c5fd;--type-ci-strip:#fdba7459;--type-ci-bg:#fdba7424;--type-ci-ink:#fdba74;--type-docs-strip:#d1d5db59;--type-docs-bg:#d1d5db1f;--type-docs-ink:#d1d5db;--type-tech-strip:#c4b5fd59;--type-tech-bg:#c4b5fd24;--type-tech-ink:#c4b5fd;--col-bg:var(--bg);--overlay:#00000073;--tooltip-bg:#111827;--tooltip-fg:#f9fafb;--switch-knob:#f4f6f9;--shadow-sm:0 1px 2px #00000047;--shadow-md:0 4px 12px #00000059;--shadow-lg:0 12px 32px #0000008c;--shadow-toast:0 8px 24px #00000073;--shadow-drawer:-16px 0 48px #00000080;--shadow-modal:0 24px 64px #0009;--focus-ring:0 0 0 3px #4c8dff47}:scope{--ic-search:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M20 20l-3.2-3.2'/%3E%3C/svg%3E\");--ic-bell:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 8a6 6 0 0 0-12 0c0 6-2.5 6.5-2.5 8.5h17C20.5 14.5 18 14 18 8z'/%3E%3Cpath d='M10 20a2 2 0 0 0 4 0'/%3E%3C/svg%3E\");--ic-chev-down:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E\");--ic-chev-left:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M15 6l-6 6 6 6'/%3E%3C/svg%3E\");--ic-chev-right:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9 6l6 6-6 6'/%3E%3C/svg%3E\");--ic-x:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E\");--ic-plus:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E\");--ic-filter:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 6h16M7 12h10M10 18h4'/%3E%3C/svg%3E\");--ic-sliders:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 7h9M17 7h3M4 17h3M11 17h9'/%3E%3Ccircle cx='15' cy='7' r='2'/%3E%3Ccircle cx='7' cy='17' r='2'/%3E%3C/svg%3E\");--ic-board:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Cpath d='M9 4v16M15 4v16'/%3E%3C/svg%3E\");--ic-chart:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M4 20h16M7 16v-5M12 16V7M17 16v-8'/%3E%3C/svg%3E\");--ic-journal:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Cpath d='M8 6h12M8 12h12M8 18h12'/%3E%3Ccircle cx='4' cy='6' r='1'/%3E%3Ccircle cx='4' cy='12' r='1'/%3E%3Ccircle cx='4' cy='18' r='1'/%3E%3C/svg%3E\");--ic-folder:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z'/%3E%3C/svg%3E\");--ic-more:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='black'%3E%3Ccircle cx='5' cy='12' r='1.4'/%3E%3Ccircle cx='12' cy='12' r='1.4'/%3E%3Ccircle cx='19' cy='12' r='1.4'/%3E%3C/svg%3E\");--ic-arrow-left:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12H5M11 18l-6-6 6-6'/%3E%3C/svg%3E\");--ic-arrow-right:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12h14M13 6l6 6-6 6'/%3E%3C/svg%3E\");--ic-arrow-up:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 19V5M6 11l6-6 6 6'/%3E%3C/svg%3E\");--ic-arrow-down:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 5v14M6 13l6 6 6-6'/%3E%3C/svg%3E\");--ic-expand:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5'/%3E%3C/svg%3E\");--ic-lock:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='11' width='16' height='10' rx='2'/%3E%3Cpath d='M8 11V7a4 4 0 0 1 8 0v4'/%3E%3C/svg%3E\");--ic-pause:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.6' stroke-linecap='round'%3E%3Cpath d='M9 5v14M15 5v14'/%3E%3C/svg%3E\");--ic-stop:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linejoin='round'%3E%3Crect x='5' y='5' width='14' height='14' rx='2'/%3E%3C/svg%3E\");--ic-clock:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E%3C/svg%3E\");--ic-check:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E\");--ic-alert:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9.5 17h-19L12 3zM12 9v5'/%3E%3Cpath d='M12 17.5h.01'/%3E%3C/svg%3E\");--ic-play:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 5l11 7-11 7V5z'/%3E%3C/svg%3E\");--ic-commit:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='3.5'/%3E%3Cpath d='M2 12h6.5M15.5 12H22'/%3E%3C/svg%3E\");--ic-message:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z'/%3E%3C/svg%3E\");--ic-paperclip:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10.5 18.5a2 2 0 0 1-3-3L15 8'/%3E%3C/svg%3E\");--ic-upload:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 16V4M7 9l5-5 5 5M4 20h16'/%3E%3C/svg%3E\");--ic-trash:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'/%3E%3C/svg%3E\");--ic-eye:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E\");--ic-eye-off:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 3l18 18M10.6 5.2A11 11 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3.2 4.3M6.4 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2'/%3E%3C/svg%3E\");--ic-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Ccircle cx='8.5' cy='9.5' r='1.5'/%3E%3Cpath d='M21 15l-5-5L5 20'/%3E%3C/svg%3E\");--ic-refresh:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'/%3E%3C/svg%3E\");--ic-panel-right:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Cpath d='M15 4v16'/%3E%3C/svg%3E\");--ic-inbox:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 13l2.5-8h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5zM4 13h5l1.5 2.5h3L15 13h5'/%3E%3C/svg%3E\");--ic-key:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='15' r='4'/%3E%3Cpath d='M11 12l9-9M17 4l3 3M14 7l2 2'/%3E%3C/svg%3E\");--ic-cpu:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='7' y='7' width='10' height='10' rx='2'/%3E%3Cpath d='M4 9h3M4 15h3M17 9h3M17 15h3M9 4v3M15 4v3M9 17v3M15 17v3'/%3E%3C/svg%3E\");--ic-bolt:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M13 2L4 14h7l-1 8 9-12h-7l1-8z'/%3E%3C/svg%3E\");--ic-database:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cellipse cx='12' cy='5' rx='8' ry='3'/%3E%3Cpath d='M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'/%3E%3C/svg%3E\");--ic-flag:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 21V4M5 4h11l-2 4 2 4H5'/%3E%3C/svg%3E\");--ic-shield:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z'/%3E%3C/svg%3E\");--ic-calendar:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='5' width='18' height='16' rx='2'/%3E%3Cpath d='M8 3v4M16 3v4M3 10h18'/%3E%3C/svg%3E\");--ic-user:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='8' r='4'/%3E%3Cpath d='M4 21c0-4 3.5-6 8-6s8 2 8 6'/%3E%3C/svg%3E\");--ic-tag:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 13l-7 7-9-9V4h7l9 9z'/%3E%3Ccircle cx='7.5' cy='7.5' r='1.2'/%3E%3C/svg%3E\");--ic-copy:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='9' y='9' width='12' height='12' rx='2'/%3E%3Cpath d='M5 15V5a2 2 0 0 1 2-2h10'/%3E%3C/svg%3E\");--ic-activity:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12h4l2.5-7 5 14 2.5-7h4'/%3E%3C/svg%3E\");--ic-layers:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5'/%3E%3C/svg%3E\");--ic-link:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2'/%3E%3Cpath d='M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2'/%3E%3C/svg%3E\");--ic-grip:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'/%3E%3C/svg%3E\");--ic-run:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='8.5' stroke-dasharray='40 14' transform='rotate(-90 12 12)'/%3E%3Ccircle cx='12' cy='12' r='2.6' fill='black' stroke='none'/%3E%3C/svg%3E\")}*,:before,:after{box-sizing:border-box}:scope{height:100%}:scope{font-family:var(--font-sans);font-size:var(--fs-body);line-height:var(--lh-body);color:var(--text);background:var(--bg);-webkit-font-smoothing:antialiased;text-rendering:optimizelegibility;margin:0}h1,h2,h3,h4,p,figure{margin:0}ol,ul{margin:0;padding:0;list-style:none}a{color:inherit;text-decoration:none}button{color:inherit;font:inherit;cursor:pointer;background:0 0;border:0;padding:0}input,select,textarea{font:inherit;color:inherit}img,svg{display:block}table{border-collapse:collapse;width:100%}::selection{background:var(--accent-soft);color:var(--text)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.sr-only{clip:rect(0, 0, 0, 0);white-space:nowrap;border:0;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;position:absolute!important}.mono{font-family:var(--font-mono);font-size:var(--fs-mono);line-height:var(--lh-mono)}.num{font-variant-numeric:tabular-nums}.muted{color:var(--text-muted)}.eyebrow{font-size:var(--fs-micro);line-height:var(--lh-micro);letter-spacing:.08em;text-transform:uppercase;color:var(--text-dim);font-weight:600}.link{color:var(--accent-ink);font-weight:500;text-decoration:none}.link:hover{text-underline-offset:2px;text-decoration:underline}.code{background:var(--surface-2);color:var(--text);font-family:var(--font-mono);border-radius:4px;padding:1px 5px;font-size:12px;line-height:18px;display:inline-block}.i{--sz:16px;width:var(--sz);height:var(--sz);-webkit-mask:var(--icon) center / contain no-repeat;-webkit-mask:var(--icon) center / contain no-repeat;mask:var(--icon) center / contain no-repeat;background-color:currentColor;flex:none;display:inline-block}.i-search{--icon:var(--ic-search)}.i-bell{--icon:var(--ic-bell)}.i-chev-down{--icon:var(--ic-chev-down)}.i-chev-left{--icon:var(--ic-chev-left)}.i-chev-right{--icon:var(--ic-chev-right)}.i-x{--icon:var(--ic-x)}.i-plus{--icon:var(--ic-plus)}.i-filter{--icon:var(--ic-filter)}.i-sliders{--icon:var(--ic-sliders)}.i-board{--icon:var(--ic-board)}.i-chart{--icon:var(--ic-chart)}.i-journal{--icon:var(--ic-journal)}.i-folder{--icon:var(--ic-folder)}.i-more{--icon:var(--ic-more)}.i-arrow-left{--icon:var(--ic-arrow-left)}.i-arrow-right{--icon:var(--ic-arrow-right)}.i-arrow-up{--icon:var(--ic-arrow-up)}.i-arrow-down{--icon:var(--ic-arrow-down)}.i-expand{--icon:var(--ic-expand)}.i-lock{--icon:var(--ic-lock)}.i-pause{--icon:var(--ic-pause)}.i-clock{--icon:var(--ic-clock)}.i-check{--icon:var(--ic-check)}.i-alert{--icon:var(--ic-alert)}.i-play{--icon:var(--ic-play)}.i-commit{--icon:var(--ic-commit)}.i-message{--icon:var(--ic-message)}.i-paperclip{--icon:var(--ic-paperclip)}.i-upload{--icon:var(--ic-upload)}.i-trash{--icon:var(--ic-trash)}.i-eye{--icon:var(--ic-eye)}.i-eye-off{--icon:var(--ic-eye-off)}.i-image{--icon:var(--ic-image)}.i-refresh{--icon:var(--ic-refresh)}.i-panel-right{--icon:var(--ic-panel-right)}.i-inbox{--icon:var(--ic-inbox)}.i-key{--icon:var(--ic-key)}.i-cpu{--icon:var(--ic-cpu)}.i-bolt{--icon:var(--ic-bolt)}.i-database{--icon:var(--ic-database)}.i-flag{--icon:var(--ic-flag)}.i-shield{--icon:var(--ic-shield)}.i-calendar{--icon:var(--ic-calendar)}.i-user{--icon:var(--ic-user)}.i-tag{--icon:var(--ic-tag)}.i-copy{--icon:var(--ic-copy)}.i-activity{--icon:var(--ic-activity)}.i-layers{--icon:var(--ic-layers)}.i-link{--icon:var(--ic-link)}.i-grip{--icon:var(--ic-grip)}.status-i{--sz:14px}.status-i--lg{--sz:20px}.status-i[data-status=running]{--icon:var(--ic-refresh);color:var(--st-running);transform-origin:50%;animation:1.4s linear infinite st-spin}.status-i[data-status=suspended]{--icon:var(--ic-pause);color:var(--st-suspended)}.status-i[data-status=blocked]{--icon:var(--ic-lock);color:var(--st-blocked);animation:st-sway var(--dur-sway) ease-in-out infinite}.status-i[data-status=waiting]{--icon:var(--ic-clock);color:var(--st-waiting);animation:st-breathe var(--dur-breathe) ease-in-out infinite}.status-i[data-status=done]{--icon:var(--ic-check);color:var(--st-done)}.status-i[data-status=failed]{--icon:var(--ic-x);color:var(--st-failed);animation:.32s ease-out st-shake}@keyframes st-spin{to{transform:rotate(360deg)}}@keyframes st-pulse{0%,to{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.9)}}@keyframes st-breathe{0%,to{opacity:1}50%{opacity:.5}}@keyframes st-sway{0%,to{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}@keyframes st-shake{0%,to{transform:translate(0)}20%{transform:translate(-2px)}40%{transform:translate(2px)}60%{transform:translate(-1px)}80%{transform:translate(1px)}}.panel-full{background:var(--bg);flex-direction:column;width:100%;min-width:1024px;height:100vh;min-height:720px;display:flex;overflow:hidden}.content-wrap{min-height:0;padding:var(--s4);flex-direction:column;flex:1;display:flex}.surface-panel{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-panel);flex-direction:column;flex:1;min-height:0;display:flex;overflow:hidden}.stage{background:var(--surface-2);justify-content:center;align-items:center;min-height:100vh;padding:24px;display:flex}.stage--bg{background:var(--bg)}.btn{border-radius:var(--r-card);height:32px;font-family:var(--font-sans);font-size:var(--fs-body);line-height:var(--lh-body);white-space:nowrap;cursor:pointer;transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);border:1px solid #0000;justify-content:center;align-items:center;gap:6px;padding:0 12px;font-weight:500;display:inline-flex}.btn .i{--sz:16px}.btn:hover{border-color:var(--border-strong);background:var(--surface-2)}.btn:active{transform:scale(.98)}.btn-primary{background:var(--accent-fill);border-color:var(--accent-fill);color:var(--accent-contrast)}.btn-primary:hover{background:var(--accent-fill-hover);border-color:var(--accent-fill-hover)}.btn-secondary{background:var(--surface);border-color:var(--border);color:var(--text)}.btn-secondary:hover{background:var(--surface-2);border-color:var(--border-strong)}.btn-ghost{color:var(--text-muted);background:0 0;border-color:#0000}.btn-ghost:hover{background:var(--surface-2);color:var(--text);border-color:#0000}.btn-ghost-danger{color:var(--danger-ink);background:0 0;border-color:#0000}.btn-ghost-danger:hover{background:var(--danger-soft);color:var(--danger-ink);border-color:#0000}.btn-danger{background:var(--danger-fill);border-color:var(--danger-fill);color:var(--danger-contrast)}.btn-danger:hover{background:var(--danger-fill-hover);border-color:var(--danger-fill-hover)}.btn-sm{height:28px;font-size:var(--fs-small);line-height:var(--lh-small);padding:0 10px}.btn-sm .i{--sz:14px}.btn[disabled],.is-disabled{opacity:.4;pointer-events:none;cursor:not-allowed}.btn-icon{border-radius:var(--r-icon);width:28px;height:28px;color:var(--text-muted);cursor:pointer;transition:background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);background:0 0;border:1px solid #0000;flex:none;place-items:center;display:inline-grid}.btn-icon .i{--sz:16px}.btn-icon:hover{background:var(--surface-2);color:var(--text)}.btn-icon:active{transform:scale(.92)}.field{flex-direction:column;gap:4px;min-width:0;display:flex}.field-label{font-size:var(--fs-micro);line-height:var(--lh-micro);color:var(--text-dim);font-weight:500}.input,.select,.textarea{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-card);width:100%;min-width:0;color:var(--text);transition:border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out)}.input,.select{height:32px;font-size:var(--fs-body);line-height:var(--lh-body);padding:0 10px}.textarea{resize:vertical;min-height:72px;font-size:var(--fs-body);line-height:var(--lh-body);padding:8px 10px}.input::placeholder,.textarea::placeholder{color:var(--text-muted);opacity:1}.input:hover,.select:hover,.textarea:hover{border-color:var(--border-strong)}.input:focus,.select:focus,.textarea:focus{border-color:var(--accent);box-shadow:var(--focus-ring);outline:none}.input[readonly]{background:var(--bg);color:var(--text-dim)}.input-sm{height:28px;font-size:var(--fs-small);line-height:var(--lh-small);padding:0 8px}.select-wrap{min-width:0;position:relative}.select-wrap .i{--sz:14px;color:var(--text-muted);pointer-events:none;position:absolute;top:50%;right:9px;transform:translateY(-50%)}.select{appearance:none;font-size:var(--fs-small);line-height:var(--lh-small);cursor:pointer;padding-right:28px}.search{align-items:center;min-width:0;display:flex;position:relative}.search>.i-search{--sz:14px;color:var(--text-muted);pointer-events:none;position:absolute;left:9px}.search .input{font-size:var(--fs-small);line-height:var(--lh-small);padding-left:29px;padding-right:8px}.search .input:not(:placeholder-shown){padding-right:28px}.search .input::-webkit-search-cancel-button{display:none}.search-clear{border-radius:var(--r-icon);width:26px;height:26px;color:var(--text-muted);place-items:center;display:none;position:absolute;right:2px}.search-clear:hover{background:var(--surface-2);color:var(--text)}.search .input:not(:placeholder-shown)+.search-clear{display:grid}.switch{min-height:28px;font-size:var(--fs-small);line-height:var(--lh-small);color:var(--text);cursor:pointer;-webkit-user-select:none;user-select:none;align-items:center;gap:8px;display:inline-flex;position:relative}.switch>input{opacity:0;width:1px;height:1px;margin:0;position:absolute}.switch-track{border:1px solid var(--border);border-radius:var(--r-pill);background:var(--surface-2);width:36px;height:20px;transition:background var(--dur-switch) var(--ease-out), border-color var(--dur-switch) var(--ease-out);flex:none;position:relative}.switch-track:after{content:\"\";background:var(--switch-knob);width:16px;height:16px;box-shadow:var(--shadow-sm);transition:transform var(--dur-switch) var(--ease-spring);border-radius:50%;position:absolute;top:1px;left:1px}.switch>input:checked+.switch-track{border-color:var(--accent);background:var(--accent)}.switch>input:checked+.switch-track:after{transform:translate(16px)}.switch>input:focus-visible+.switch-track{outline:2px solid var(--accent);outline-offset:2px}.switch>input:disabled+.switch-track{opacity:.4}.cb{appearance:none;border:1px solid var(--border-strong);background-color:var(--surface);cursor:pointer;width:16px;height:16px;transition:background-color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);border-radius:4px;flex:none;place-content:center;margin:0;display:inline-grid}.cb:checked{border-color:var(--accent-fill);background-color:var(--accent-fill);background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E\");background-position:50%;background-repeat:no-repeat;background-size:12px 12px}.cb:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.count-chip{border-radius:var(--r-chip);background:var(--surface-2);height:20px;color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;white-space:nowrap;align-items:center;padding:0 6px;font-weight:600;display:inline-flex}.c-badge{border-radius:var(--r-chip);background:var(--surface-2);height:18px;color:var(--text);font-family:var(--font-mono);font-size:var(--fs-micro);white-space:nowrap;align-items:center;padding:0 5px;font-weight:600;line-height:1;display:inline-flex}.type-chip{border-radius:var(--r-chip);height:20px;font-size:var(--fs-micro);line-height:var(--lh-micro);letter-spacing:.01em;white-space:nowrap;align-items:center;padding:0 6px;font-weight:600;display:inline-flex}.type-chip[data-type=feat]{background:var(--type-feat-bg);color:var(--type-feat-ink)}.type-chip[data-type=bug]{background:var(--type-bug-bg);color:var(--type-bug-ink)}.type-chip[data-type=process]{background:var(--type-process-bg);color:var(--type-process-ink)}.type-chip[data-type=ci]{background:var(--type-ci-bg);color:var(--type-ci-ink)}.type-chip[data-type=docs]{background:var(--type-docs-bg);color:var(--type-docs-ink)}.type-chip[data-type=tech]{background:var(--type-tech-bg);color:var(--type-tech-ink)}.crit{font-size:var(--fs-micro);line-height:var(--lh-micro);color:var(--text);white-space:nowrap;align-items:center;gap:4px;font-weight:600;display:inline-flex}.crit-dot{background:var(--crit-p3);border-radius:50%;flex:none;width:8px;height:8px}.crit-dot[data-priority=P0]{background:var(--crit-p0)}.crit-dot[data-priority=P1]{background:var(--crit-p1)}.crit-dot[data-priority=P2]{background:var(--crit-p2)}.crit-dot[data-priority=P3]{background:var(--crit-p3)}.tag{border:1px solid var(--border);border-radius:var(--r-chip);height:18px;color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap;background:0 0;align-items:center;padding:0 6px;display:inline-flex}.av{width:var(--av,28px);height:var(--av,28px);background:var(--surface-2);color:var(--text);font-size:var(--fs-micro);-webkit-user-select:none;user-select:none;border-radius:50%;flex:none;place-items:center;font-weight:600;line-height:1;display:inline-grid}.av--accent{background:var(--accent-soft);color:var(--accent-ink)}.av-ring{width:var(--av,28px);height:var(--av,28px);background:conic-gradient(var(--accent) 0 70%, var(--surface-2) 70% 100%);border-radius:50%;flex:none;place-items:center;display:inline-grid}.av-ring>.av{width:calc(var(--av,28px) - 4px);height:calc(var(--av,28px) - 4px)}.av-ring.is-running{animation:st-pulse var(--dur-pulse) ease-in-out infinite}.tip{position:relative}.tip:after{content:attr(data-tip);z-index:80;background:var(--tooltip-bg);color:var(--tooltip-fg);font-size:var(--fs-small);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);border-radius:8px;padding:6px 10px;font-weight:400;line-height:16px;position:absolute;bottom:calc(100% + 8px);left:50%;transform:translate(-50%,2px)}.tip:before{content:\"\";z-index:81;border:4px solid #0000;border-top-color:var(--tooltip-bg);opacity:0;pointer-events:none;width:0;height:0;transition:opacity var(--dur-fast) var(--ease-out);position:absolute;bottom:calc(100% + 4px);left:50%;transform:translate(-50%)}.tip:hover:after,.tip:hover:before,.tip:focus-visible:after,.tip:focus-visible:before{opacity:1;transform:translate(-50%)}.notif-center{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-panel);width:360px;max-width:100%;box-shadow:var(--shadow-toast);overflow:hidden}.notif-head{border-bottom:1px solid var(--border);justify-content:space-between;align-items:center;gap:8px;height:44px;padding:0 8px 0 14px;display:flex}.notif-title{font-size:var(--fs-body);line-height:var(--lh-body);font-weight:600}.notif-readall{border-radius:var(--r-icon);height:28px;color:var(--accent-ink);font-size:var(--fs-small);line-height:var(--lh-small);transition:background var(--dur-fast) var(--ease-out);align-items:center;padding:0 8px;display:inline-flex}.notif-readall:hover{background:var(--accent-soft)}.notif-list{flex-direction:column;padding:4px;display:flex}.notif-item{border-radius:var(--r-card);transition:background var(--dur-fast) var(--ease-out);align-items:flex-start;gap:10px;padding:8px 10px;display:flex;position:relative}.notif-item:hover{background:var(--bg)}.notif-icon{background:var(--surface-2);width:28px;height:28px;color:var(--text-muted);border-radius:50%;flex:none;place-items:center;display:grid}.notif-icon .i{--sz:14px}.notif-icon.is-danger{background:var(--danger-soft);color:var(--danger)}.notif-icon.is-warning{background:var(--warning-soft);color:var(--warning)}.notif-icon.is-success{background:var(--success-soft);color:var(--success)}.notif-icon.is-accent{background:var(--accent-soft);color:var(--accent-ink)}.notif-body{flex-direction:column;flex:1;gap:1px;min-width:0;padding-right:12px;display:flex}.notif-text{font-size:var(--fs-small);line-height:var(--lh-small);color:var(--text)}.notif-time{font-size:var(--fs-micro);line-height:var(--lh-micro);color:var(--text-muted)}.notif-dot{background:var(--accent);border-radius:50%;width:6px;height:6px;position:absolute;top:14px;right:10px}.toast{border:1px solid var(--border);border-left:4px solid var(--tone,var(--accent));border-radius:var(--r-panel);background:var(--surface);width:360px;max-width:100%;box-shadow:var(--shadow-toast);color:var(--text);flex-direction:column;gap:8px;padding:12px 12px 10px 14px;display:flex;position:relative}.toast--danger{--tone:var(--danger)}.toast--warning{--tone:var(--warning)}.toast--success{--tone:var(--success)}.toast--accent{--tone:var(--accent)}.toast-head{align-items:flex-start;gap:8px;padding-right:24px;display:flex}.toast-icon{--sz:18px;color:var(--tone,var(--accent));margin-top:1px}.toast-title{font-size:var(--fs-body);line-height:var(--lh-body);font-weight:600}.toast-close{border-radius:var(--r-icon);width:24px;height:24px;color:var(--text-muted);place-items:center;display:grid;position:absolute;top:8px;right:8px}.toast-close:hover{background:var(--surface-2);color:var(--text)}.toast-row{justify-content:space-between;align-items:center;gap:8px;display:flex}.toast-text{-webkit-line-clamp:2;min-width:0;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);-webkit-box-orient:vertical;flex:160px;display:-webkit-box;overflow:hidden}.toast-actions{flex:none;align-items:center;gap:2px;display:flex}.toast-actions .btn{border-radius:var(--r-icon);height:28px;font-size:var(--fs-small);line-height:var(--lh-small);padding:0 8px}.toast-actions .btn-accent{color:var(--accent-ink)}.board{flex-direction:column;flex:1;min-height:0;display:flex}.toolbar{border-bottom:1px solid var(--border);background:var(--surface);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;min-height:48px;padding:8px 12px;display:flex}.toolbar-left,.toolbar-right{flex-wrap:wrap;align-items:center;gap:12px;min-width:0;display:flex}.toolbar-right{justify-content:flex-end}.lever{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;align-items:center;gap:8px;display:inline-flex}.lever .switch{color:var(--text)}.release-lever{gap:6px}.release-lever .select-wrap{width:112px}.release-lever .select{height:28px;font-size:var(--fs-small);line-height:var(--lh-small);padding:0 26px 0 8px}.stop-btn{height:28px;font-size:var(--fs-small);gap:4px;padding:0 8px}.stop-btn .i{--sz:14px;color:var(--danger)}.stop-btn:hover{border-color:var(--danger);background:var(--danger-soft);color:var(--danger-ink)}.stop-btn:hover .i{color:inherit}.stop-btn.is-active{border-color:var(--danger);background:var(--danger-soft);color:var(--danger-ink)}.stop-btn.is-active .i{color:inherit}.scope-line{border-bottom:1px solid var(--border);background:var(--surface);min-height:28px;color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);flex:none;align-items:center;gap:6px;padding:6px 12px;display:flex}.scope-line .scope-dot{background:var(--warning);border-radius:50%;flex:none;width:6px;height:6px}.seg{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface-2);align-items:center;height:32px;padding:2px;display:inline-flex}.seg button{border-radius:var(--r-icon);height:26px;color:var(--text-dim);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;transition:background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);border:1px solid #0000;align-items:center;padding:0 10px;font-weight:500;display:inline-flex}.seg button:hover{color:var(--text)}.seg button.is-active{border-color:var(--border);background:var(--surface);color:var(--text);box-shadow:var(--shadow-sm)}.tool-chip{border:1px solid var(--border);border-radius:var(--r-chip);background:var(--surface);height:28px;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);align-items:center;gap:6px;padding:0 8px;display:inline-flex}.tool-chip .dot{background:var(--border-strong);border-radius:50%;flex:none;width:6px;height:6px}.tool-chip:hover{border-color:var(--border-strong)}.tool-chip.is-on{background:var(--accent-soft);color:var(--accent-ink);border-color:#0000;font-weight:500}.tool-chip.is-on .dot{background:var(--accent)}.toolbar-search{flex:0 220px;width:220px;min-width:170px}.filter-btn{gap:6px}.filter-count{border-radius:var(--r-pill);background:var(--accent-soft);min-width:18px;height:18px;color:var(--accent-ink);font-size:var(--fs-micro);place-items:center;padding:0 5px;font-weight:600;line-height:18px;display:inline-grid}.filters-bar{border-bottom:1px solid var(--border);background:var(--bg);flex-wrap:wrap;align-items:center;gap:8px;min-height:40px;padding:6px 12px;display:flex}.filter-chip{border:1px solid var(--border);border-radius:var(--r-chip);background:var(--surface);height:28px;color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;align-items:center;gap:2px;padding:0 4px 0 8px;display:inline-flex}.filter-chip button{width:24px;height:24px;color:var(--text-muted);border-radius:4px;place-items:center;display:grid}.filter-chip button:hover{background:var(--surface-2);color:var(--text)}.filter-reset{border-radius:var(--r-icon);height:28px;color:var(--accent-ink);font-size:var(--fs-small);line-height:var(--lh-small);padding:0 8px;font-weight:500}.filter-reset:hover{background:var(--accent-soft)}.filter-pop{position:relative}.filter-pop>summary{list-style:none}.filter-pop>summary::-webkit-details-marker{display:none}.filter-pop[open]>summary{border-color:var(--border-strong);background:var(--surface-2)}.filter-panel{z-index:40;border:1px solid var(--border);border-radius:var(--r-panel);background:var(--surface);width:560px;max-width:calc(100vw - 24px);box-shadow:var(--shadow-lg);padding:16px;position:absolute;top:calc(100% + 8px);right:0}.filter-pop:not([open])>.filter-panel{display:none}.filter-panel-head{justify-content:space-between;align-items:center;gap:8px;display:flex}.filter-panel-title{color:var(--text);font-size:var(--fs-h2);line-height:var(--lh-h2);font-weight:600}.filter-panel-note{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums}.filter-panel-hint{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);margin-top:4px}.filter-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px;display:grid}.filter-field--wide{grid-column:span 2}.filter-range{align-items:center;gap:6px;display:flex}.filter-range .input{min-width:0}.filter-range-sep{color:var(--text-muted)}.filter-switches{flex-wrap:wrap;gap:12px;margin-top:12px;display:flex}.filter-switch{min-height:28px;font-size:var(--fs-small)}.filter-panel-actions{justify-content:space-between;align-items:center;gap:8px;margin-top:16px;display:flex}.board-scroll{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex:1;min-height:0;padding:12px;overflow:auto hidden}.board-viewport{flex:1;min-height:0;display:flex;position:relative}.board-viewport .board-scroll{min-width:0;padding-left:52px;padding-right:52px}.board-arrow{z-index:4;border:1px solid var(--border);background:color-mix(in srgb, var(--surface) 92%, transparent);width:36px;height:36px;color:var(--text);box-shadow:var(--shadow-md);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);cursor:pointer;transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);border-radius:50%;place-items:center;display:grid;position:absolute;top:50%;transform:translateY(-50%)}.board-arrow--prev{left:10px}.board-arrow--next{right:10px}.board-arrow .i{--sz:18px}.board-arrow:hover:not(:disabled){border-color:var(--border-strong);background:var(--surface)}.board-arrow:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.board-arrow:disabled{opacity:.32;cursor:default}.board-arrow[hidden]{display:none}.columns{align-items:stretch;gap:8px;width:max-content;min-width:100%;height:100%;display:flex}.column{flex-direction:column;flex:none;min-height:0;display:flex}.col-triage{width:240px}.col-standard{width:280px}.column[data-col=done],.column[data-col=archive]{width:240px}.col-head{align-items:center;gap:6px;min-height:36px;padding:0 2px 6px;display:flex}.col-name{color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body);white-space:nowrap;font-weight:600}.col-wip{color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;white-space:nowrap}.col-add{border-radius:var(--r-icon);width:28px;height:28px;color:var(--text-muted);flex:none;place-items:center;margin-left:auto;display:grid}.col-add:hover{background:var(--surface-2);color:var(--text)}.col-toggle{opacity:0;pointer-events:none;width:1px;height:1px;margin:0;position:absolute}.col-fold{border-radius:var(--r-icon);width:28px;height:28px;color:var(--text-muted);cursor:pointer;flex:none;place-items:center;display:grid}.col-fold:hover{background:var(--surface-2);color:var(--text)}.col-fold .i{--sz:16px}.pre-actions{flex-wrap:wrap;align-items:center;gap:4px;padding:0 2px 8px;display:flex}.pre-actions .btn{height:24px;font-size:var(--fs-micro);line-height:var(--lh-micro);gap:4px;padding:0 6px}.pre-actions .btn .i{--sz:12px}#col-triage:not(:checked)~.columns .column[data-col=triage],#col-todo:not(:checked)~.columns .column[data-col=todo],#col-inprogress:not(:checked)~.columns .column[data-col=inprogress],#col-review:not(:checked)~.columns .column[data-col=review],#col-testing:not(:checked)~.columns .column[data-col=testing],#col-prerelease:not(:checked)~.columns .column[data-col=prerelease],#col-done:not(:checked)~.columns .column[data-col=done],#col-archive:not(:checked)~.columns .column[data-col=archive],#col-triage:checked~.columns .col-collapsed[data-col=triage],#col-todo:checked~.columns .col-collapsed[data-col=todo],#col-inprogress:checked~.columns .col-collapsed[data-col=inprogress],#col-review:checked~.columns .col-collapsed[data-col=review],#col-testing:checked~.columns .col-collapsed[data-col=testing],#col-prerelease:checked~.columns .col-collapsed[data-col=prerelease],#col-done:checked~.columns .col-collapsed[data-col=done],#col-archive:checked~.columns .col-collapsed[data-col=archive]{display:none}.col-body{border:1px solid var(--border);border-radius:var(--r-card);background:var(--col-bg);scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex-direction:column;flex:1;gap:8px;min-height:0;padding:8px;display:flex;overflow:hidden auto}.col-collapsed{border:1px solid var(--border);border-radius:var(--r-card);background:var(--col-bg);width:40px;height:100%;color:var(--text-muted);transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);flex-direction:column;flex:none;align-items:center;gap:8px;padding:10px 0;display:flex}.col-collapsed:hover{border-color:var(--border-strong);background:var(--surface-2);color:var(--text)}.col-collapsed-n{border:1px solid var(--border);border-radius:var(--r-chip);background:var(--surface);min-width:22px;height:20px;color:var(--text);font-size:var(--fs-micro);font-variant-numeric:tabular-nums;place-items:center;padding:0 4px;font-weight:600;line-height:20px;display:inline-grid}.col-collapsed-label{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);letter-spacing:.02em;writing-mode:vertical-rl;font-weight:600}.col-collapsed-chevron{--sz:12px;color:var(--text-muted)}.col-collapsed:hover .col-collapsed-chevron{color:var(--text)}.col-end{width:1px;min-height:0}.panel-footer{border-top:1px solid var(--border);background:var(--surface);flex:none;justify-content:space-between;align-items:center;gap:12px;height:40px;padding:0 12px;display:flex}.footer-meta{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;flex-wrap:wrap;align-items:center;gap:6px;display:flex}.footer-meta .sep{color:var(--text-muted)}.footer-guard{align-items:center;gap:4px;display:inline-flex}.footer-guard .i{--sz:13px;color:var(--success)}.footer-agents{color:var(--text-muted)}@media (width<=1180px){.footer-agents,.footer-agents-sep{display:none}}.frame-panel{gap:16px;padding:16px}.frame-head{flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:16px;display:flex}.frame-head h1{font-size:var(--fs-h1);line-height:var(--lh-h1);margin-top:4px;font-weight:600}.frame-head p{max-width:65ch;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);margin-top:4px}.frame-tags{flex-wrap:wrap;align-items:center;gap:6px;display:flex}.frame-slot{border:1px dashed var(--border-strong);border-radius:var(--r-card);background-color:var(--surface);background-image:radial-gradient(circle, var(--border) 1px, transparent 1px);text-align:center;background-size:24px 24px;flex-direction:column;flex:1;justify-content:center;align-items:center;gap:10px;min-height:0;padding:24px;display:flex}.frame-slot-icon{background:var(--accent-soft);width:44px;height:44px;color:var(--accent-ink);border-radius:12px;place-items:center;display:grid}.frame-slot-icon .i{--sz:22px}.frame-slot-title{font-size:var(--fs-h2);line-height:var(--lh-h2);font-weight:600}.frame-slot-text{max-width:52ch;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small)}.backdrop{z-index:40;background:var(--overlay);position:fixed;inset:0}.page-under{position:fixed;inset:0;overflow:hidden}.under-frame{background:var(--bg);pointer-events:none;border:0;width:100%;height:100%;display:block}.drawer{z-index:50;background:var(--surface);border-radius:var(--r-drawer) 0 0 var(--r-drawer);width:720px;max-width:100vw;box-shadow:var(--shadow-drawer);transition:transform var(--dur-drawer) var(--ease-drawer);flex-direction:column;display:flex;position:fixed;top:0;bottom:0;right:0;overflow:hidden}.drawer-head{flex:none;padding:16px 20px 0 24px;position:relative}.drawer-close{position:absolute;top:14px;right:14px}.drawer-top{flex-wrap:wrap;align-items:center;gap:8px;min-height:28px;padding-right:34px;display:flex}.drawer-id{color:var(--text-muted);font-family:var(--font-mono);font-size:var(--fs-mono);line-height:var(--lh-mono)}.drawer-title{-webkit-line-clamp:2;max-width:64ch;font-size:var(--fs-h2);line-height:var(--lh-h2);text-wrap:balance;-webkit-box-orient:vertical;margin-top:10px;font-weight:600;display:-webkit-box;overflow:hidden}.drawer-meta{border-top:1px solid var(--border);border-bottom:1px solid var(--border);grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 16px;margin-top:12px;padding:12px 0;display:grid}.meta-item{flex-direction:column;gap:2px;min-width:0;display:flex}.meta-label{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro)}.meta-value{min-width:0;color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);align-items:center;gap:6px;display:flex}.meta-value .mono{font-size:var(--fs-small);line-height:var(--lh-small)}.meta-value .link{align-items:center;max-width:100%;min-height:24px;display:inline-flex}.meta-value .truncate{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}.meta-value--stack{flex-direction:column;align-items:flex-start;gap:4px}.agent-identity{align-items:center;gap:6px;min-width:0;display:flex}.agent-live{border-radius:var(--r-chip);background:var(--surface-2);max-width:100%;min-height:20px;color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);text-overflow:ellipsis;white-space:nowrap;align-items:center;gap:4px;padding:1px 6px;display:inline-flex;overflow:hidden}.agent-live-dot{background:var(--success);border-radius:50%;flex:none;width:6px;height:6px}.meta-links{flex-wrap:wrap;row-gap:2px}.meta-links .link{min-height:24px;color:var(--accent-ink);font-size:var(--fs-small);align-items:center;gap:4px;display:inline-flex}.meta-links .link .i{--sz:12px;color:var(--text-muted)}.meta-value .av-ring,.meta-value .av{--av:22px}.meta-tags{flex-wrap:wrap;grid-column:1/-1;align-items:center;gap:6px;display:flex}.meta-tags .meta-label{margin-right:2px}.nav-pair{align-items:center;gap:2px;display:inline-flex}.nav-pair .btn-icon{width:24px;height:24px}.nav-pair .btn-icon.is-disabled{color:var(--text-muted);cursor:not-allowed}.nav-pair .btn-icon.is-disabled:hover{background:0 0}.nav-pair .btn-icon .i{--sz:14px}.drawer-tabs{border-bottom:1px solid var(--border);align-items:stretch;gap:18px;height:40px;margin-top:14px;display:flex}.drawer-tab{height:40px;color:var(--text-muted);font-size:var(--fs-body);line-height:var(--lh-body);white-space:nowrap;transition:color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);border-bottom:2px solid #0000;align-items:center;gap:6px;margin-bottom:-1px;display:inline-flex}.tab-dirty{background:var(--warning);border-radius:50%;flex:none;width:6px;height:6px}.drawer-tab:hover{color:var(--text)}[data-state=description] .drawer-tab[data-tab=description],[data-state=comments] .drawer-tab[data-tab=comments],[data-state=history] .drawer-tab[data-tab=history],[data-state=attachments] .drawer-tab[data-tab=attachments],[data-state=attachments-empty] .drawer-tab[data-tab=attachments]{border-color:var(--accent);color:var(--text);font-weight:500}.drawer-body{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex:1;min-height:0;padding:16px 24px 20px;overflow:hidden auto}.drawer-pane{display:none}[data-state=description] .pane-description,[data-state=comments] .pane-comments,[data-state=history] .pane-history,[data-state=attachments] .pane-attachments,[data-state=attachments-empty] .pane-attachments{display:block}[data-state=comments] .drawer-body{flex-direction:column;display:flex;overflow:hidden}[data-state=comments] .pane-comments{flex-direction:column;flex:1;min-height:0;display:flex}[data-state=comments] .comment-list{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex:1;min-height:0;padding-right:2px;overflow:hidden auto}[data-state=comments] .composer{flex:none;margin-top:10px}.attach-filled{display:none}[data-state=attachments] .attach-filled{display:block}.attach-empty{border:1px dashed var(--border-strong);border-radius:var(--r-card);background:var(--bg);text-align:center;flex-direction:column;justify-content:center;align-items:center;gap:10px;min-height:240px;padding:28px 16px;display:none}[data-state=attachments-empty] .attach-empty{display:flex}.attach-empty .i-upload{--sz:26px;color:var(--text-muted)}.attach-empty-title{font-size:var(--fs-body);line-height:var(--lh-body);font-weight:500}.attach-empty-text{max-width:40ch;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small)}.drawer-foot{border-top:1px solid var(--border);background:var(--surface);flex:none;justify-content:space-between;align-items:center;gap:8px;min-height:64px;padding:12px 24px;display:flex}.drawer-foot-group{flex-wrap:wrap;align-items:center;gap:8px;display:flex}.md-editor{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);transition:border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);overflow:hidden}.md-editor:focus-within{border-color:var(--accent);box-shadow:var(--focus-ring)}.md-toolbar{border-bottom:1px solid var(--border);background:var(--bg);align-items:center;gap:2px;height:36px;padding:0 6px;display:flex}.md-btn{border-radius:var(--r-icon);width:28px;height:28px;color:var(--text-muted);font-family:var(--font-mono);font-size:var(--fs-small);place-items:center;font-weight:600;line-height:1;display:inline-grid}.md-btn .i{--sz:14px}.md-btn:hover{background:var(--surface-2);color:var(--text)}.md-hint{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);margin-left:auto;padding-right:6px}.md-reset{border-radius:var(--r-icon);height:28px;color:var(--text-muted);font-family:inherit;font-size:var(--fs-small);line-height:var(--lh-small);align-items:center;gap:4px;margin-left:6px;padding:0 8px;font-weight:500;display:inline-flex}.md-reset:hover{background:var(--surface-2);color:var(--text)}.md-reset .i{--sz:13px}.md-save{height:28px;font-size:var(--fs-micro);line-height:var(--lh-micro);margin-left:6px;padding:0 9px}.md-save .i{--sz:12px}.md-area{resize:none;background:var(--surface);width:100%;height:200px;color:var(--text);font-family:var(--font-mono);font-size:var(--fs-mono);border:0;outline:0;padding:10px 12px;line-height:20px;display:block}.comment{border-bottom:1px solid var(--border);align-items:flex-start;gap:10px;padding:14px 0;display:flex}.comment:first-child{padding-top:0}.comment-body{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}.comment-head{flex-wrap:wrap;align-items:center;gap:8px;display:flex}.comment-author{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);font-weight:600}.comment-time{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro)}.comment-required{border-radius:var(--r-chip);background:var(--warning-soft);height:18px;color:var(--warning-ink);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap;align-items:center;padding:0 6px;font-weight:500;display:inline-flex}.comment-read{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap;margin-left:auto}.comment-text{max-width:65ch;color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body)}.composer{border:1px solid var(--border);border-radius:var(--r-card);background:var(--bg);margin-top:14px;padding:10px}.composer-label{color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);margin-bottom:6px;display:block}.composer-area{resize:none;border:1px solid var(--border);border-radius:var(--r-icon);background:var(--surface);width:100%;min-height:56px;color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body);outline:0;padding:8px 10px;display:block}.composer-area::placeholder{color:var(--text-muted)}.composer-area:focus{border-color:var(--accent);box-shadow:var(--focus-ring)}.composer-row{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;display:flex}.composer-count{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;margin-left:auto}.timeline{flex-direction:column;display:flex}.timeline-item{gap:10px;padding-bottom:16px;display:flex;position:relative}.timeline-item:last-child{padding-bottom:0}.timeline-item:not(:last-child):before{content:\"\";background:var(--border);width:1px;position:absolute;top:28px;bottom:0;left:14px}.timeline-icon{z-index:1;background:var(--surface-2);width:28px;height:28px;color:var(--text-muted);border-radius:50%;flex:none;place-items:center;display:grid;position:relative}.timeline-icon .i{--sz:14px}.timeline-item.t-ok .timeline-icon{background:var(--success-soft);color:var(--success)}.timeline-item.t-accent .timeline-icon{background:var(--accent-soft);color:var(--accent-ink)}.timeline-item.t-warn .timeline-icon{background:var(--warning-soft);color:var(--warning)}.timeline-item.t-danger .timeline-icon{background:var(--danger-soft);color:var(--danger)}.timeline-body{flex-direction:column;gap:2px;min-width:0;padding-top:3px;display:flex}.timeline-text{color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body)}.timeline-time{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro)}.attach-head{justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;display:flex}.attach-count{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small)}.attach-grid{flex-wrap:wrap;gap:8px;margin-bottom:12px;display:flex}.thumb{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface-2);width:96px;height:96px;position:relative;overflow:hidden}.thumb svg{width:100%;height:100%}.thumb-remove{border:1px solid var(--border);border-radius:var(--r-icon);background:var(--surface);width:24px;height:24px;color:var(--text-muted);place-items:center;display:grid;position:absolute;top:4px;right:4px}.thumb-remove .i{--sz:12px}.thumb-remove:hover{color:var(--text)}.dropzone{border:1px dashed var(--border-strong);border-radius:var(--r-card);background:var(--bg);min-height:96px;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);text-align:center;flex-direction:column;justify-content:center;align-items:center;gap:4px;padding:12px;display:flex}.dropzone .i{--sz:20px;margin-bottom:2px}.dropzone strong{color:var(--text);font-weight:500}.attach-limit{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);margin-top:8px}.modal-backdrop{z-index:40;background:var(--overlay);position:fixed;inset:0}.modal{z-index:50;background:var(--surface);border:1px solid var(--border);border-radius:var(--r-panel);width:960px;max-width:calc(100vw - 32px);height:720px;max-height:100vh;box-shadow:var(--shadow-modal);flex-direction:column;display:flex;position:fixed;top:50%;left:50%;overflow:hidden;transform:translate(-50%,-50%)}.modal-head{border-bottom:1px solid var(--border);flex:none;justify-content:space-between;align-items:center;gap:12px;height:56px;padding:0 16px 0 24px;display:flex}.modal-title{font-size:var(--fs-h1);line-height:var(--lh-h1);font-weight:600}.modal-body{flex:1;min-height:0;display:flex}.modal-foot{border-top:1px solid var(--border);background:var(--surface);flex:none;justify-content:space-between;align-items:center;gap:12px;height:64px;padding:0 24px;display:flex}.notice{border-radius:var(--r-card);background:var(--surface-2);color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);align-items:flex-start;gap:8px;padding:10px 12px;display:flex}.notice .i{--sz:16px;margin-top:0}.notice--warning{background:var(--warning-soft);color:var(--warning-ink)}.notice--danger{background:var(--danger-soft);color:var(--danger-ink)}.notice--success{background:var(--success-soft);color:var(--success-ink)}.notice--accent{background:var(--accent-soft);color:var(--accent-ink)}.divider{background:var(--border);height:1px}@property --tc-angle{syntax:\"<angle>\";inherits:false;initial-value:0deg}@keyframes tc-border-run{to{--tc-angle:360deg}}@keyframes tc-blocked-glow{0%,to{box-shadow:0 0 8px color-mix(in srgb, var(--danger) 8%, transparent)}50%{box-shadow:0 0 15px color-mix(in srgb, var(--danger) 18%, transparent)}}.task-card[data-status=running] .task-card__surface:after{content:\"\";z-index:2;border-radius:calc(var(--r-card) + 2px);background:conic-gradient(from var(--tc-angle), transparent 0deg, transparent 300deg, color-mix(in srgb, var(--accent) 35%, transparent) 322deg, var(--accent) 342deg, transparent 358deg);-webkit-mask-composite:xor;filter:drop-shadow(0 0 3px color-mix(in srgb, var(--accent) 55%, transparent));pointer-events:none;padding:2px;animation:2.6s linear infinite tc-border-run;position:absolute;inset:-2px;-webkit-mask-image:linear-gradient(#000 0 0),linear-gradient(#000 0 0);mask-image:linear-gradient(#000 0 0),linear-gradient(#000 0 0);-webkit-mask-position:0 0,0 0;mask-position:0 0,0 0;-webkit-mask-size:auto,auto;mask-size:auto,auto;-webkit-mask-repeat:repeat,repeat;mask-repeat:repeat,repeat;-webkit-mask-clip:content-box,border-box;mask-clip:content-box,border-box;-webkit-mask-origin:content-box,border-box;mask-origin:content-box,border-box;-webkit-mask-composite:xor;mask-composite:exclude;-webkit-mask-source-type:auto,auto;mask-mode:match-source,match-source}.pre-actions .btn[aria-pressed=true]{border-color:var(--danger);background:var(--danger-soft);color:var(--danger-ink)}.pre-actions .btn[aria-pressed=true] .i{color:inherit}.journal-live.is-paused .live-dot{background:var(--text-muted);animation:none}.journal-live.is-paused .live-status{color:var(--text-muted)}.ui-toast{z-index:10000;border:1px solid var(--border);background:var(--text);max-width:min(420px,100vw - 32px);color:var(--surface);box-shadow:var(--shadow-lg);font-size:var(--fs-small);line-height:var(--lh-small);opacity:0;pointer-events:none;transition:opacity var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);border-radius:999px;padding:8px 14px;position:fixed;bottom:24px;left:50%;transform:translate(-50%,8px)}.ui-toast.is-on{opacity:1;transform:translate(-50%)}@media (prefers-reduced-motion:reduce){*,:before,:after{scroll-behavior:auto!important;transition-duration:.001ms!important;animation-duration:.001ms!important;animation-iteration-count:1!important}}:is(.task-card:has(.tc-stack-n:empty) .tc-layers,.task-card:has(.tc-stack-n:empty) .tc-stack),.task-card .tc-unread:empty{display:none}.sb-stage{background:var(--surface-2);padding:0 24px}.sidebar{border:1px solid var(--border);border-radius:var(--r-panel);background:var(--surface);width:380px;max-width:100%;height:900px;max-height:100vh;box-shadow:var(--shadow-md);flex-direction:column;display:flex;overflow:hidden}.sb-head{border-bottom:1px solid var(--border);flex:none;justify-content:space-between;align-items:center;gap:8px;height:48px;padding:0 10px 0 12px;display:flex}.sb-head-left{align-items:center;gap:8px;min-width:0;display:flex}.sb-release{border:1px solid var(--border);border-radius:var(--r-chip);background:var(--surface-2);height:22px;color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;white-space:nowrap;flex:none;align-items:center;padding:0 6px;display:inline-flex}.sb-pool{align-items:center;gap:8px;min-width:0;display:flex}.sb-pool-label{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;font-variant-numeric:tabular-nums;font-weight:600}.sb-pool-group{cursor:default;align-items:center;gap:4px;min-width:0;display:inline-flex}.sb-pool-name{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap}.pdots{align-items:center;gap:2px;display:inline-flex}.pd{border:1px solid var(--border-strong);background:0 0;border-radius:50%;flex:none;width:6px;height:6px;display:inline-block}.pd.on{border-color:var(--accent);background:var(--accent)}.sb-open{height:28px;color:var(--accent-ink);font-size:var(--fs-small);line-height:var(--lh-small);flex:none;padding:0 8px}.sb-open:hover{color:var(--accent-ink)}.sb-main{flex:1;gap:8px;min-height:0;padding:8px 10px;display:flex;position:relative}.sb-board{scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex:1;min-width:0;padding-right:2px;overflow:hidden auto}.sb-strip{border:1px solid var(--border);border-radius:var(--r-icon);background:var(--bg);width:28px;color:var(--text-muted);transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);flex-direction:column;flex:none;align-items:center;gap:8px;padding:10px 0;display:flex}.sb-strip:hover{border-color:var(--border-strong);background:var(--surface-2);color:var(--text)}.sb-strip-left{align-self:stretch}.sb-strip-n{border:1px solid var(--border);border-radius:var(--r-chip);background:var(--surface);min-width:22px;height:20px;color:var(--text);font-size:var(--fs-micro);font-variant-numeric:tabular-nums;place-items:center;padding:0 4px;font-weight:600;line-height:20px;display:inline-grid}.sb-strip-label{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);letter-spacing:.02em;writing-mode:vertical-rl;font-weight:600}.sb-strip-chevron{--sz:12px;color:var(--text-muted)}.sb-strip:hover .sb-strip-chevron{color:var(--text)}.sb-strips-right{flex-direction:column;flex:none;gap:8px;width:28px;display:flex}.sb-strips-right .sb-strip{flex:1;height:auto}.sb-group+.sb-group{margin-top:10px}.sb-group-head{align-items:center;gap:6px;min-height:32px;padding:0 2px 6px;display:flex}.sb-group-name{color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body);white-space:nowrap;font-weight:600}.sb-group-wip{color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);font-variant-numeric:tabular-nums;white-space:nowrap}.sb-cards{flex-direction:column;gap:8px;display:flex}.sb-foot{border-top:1px solid var(--border);background:var(--surface);flex:none;justify-content:flex-start;align-items:center;gap:8px;height:48px;padding:0 10px;display:flex}.sb-levers{align-items:center;gap:2px;display:inline-flex}.sb-levers .btn-icon{width:28px;height:28px}.sb-levers .btn-icon.is-on,.sb-levers .btn-icon.is-on:hover{background:var(--accent-soft);color:var(--accent-ink)}.sb-levers .btn-icon.is-off{color:var(--text-muted)}.sb-levers .btn-icon.is-danger,.sb-levers .btn-icon.is-danger:hover{background:var(--danger-soft);color:var(--danger-ink)}.sb-scrim{z-index:10;background:var(--overlay);display:none;position:absolute;inset:0}.sb-flyout{z-index:20;border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);width:280px;box-shadow:var(--shadow-lg);flex-direction:column;display:none;position:absolute;top:8px;bottom:8px;overflow:hidden}.sb-flyout-left{left:10px}.sb-flyout-right{right:10px}.sb-flyout-head{border-bottom:1px solid var(--border);flex:none;justify-content:space-between;align-items:center;gap:8px;min-height:40px;padding:4px 6px 4px 12px;display:flex}.sb-flyout-title{min-width:0;color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body);align-items:center;gap:6px;font-weight:600;display:flex}.sb-flyout-tabs{border-bottom:1px solid var(--border);flex:none;align-items:center;gap:4px;padding:6px 8px;display:flex}.sb-flyout-tab{border-radius:var(--r-icon);height:28px;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);align-items:center;gap:6px;padding:0 8px;font-weight:500;display:inline-flex}.sb-flyout-tab:hover{background:var(--surface-2);color:var(--text)}.sb-flyout-tab .count-chip{height:20px}[data-state=done] .sb-flyout-tab[data-tab=done],[data-state=archive] .sb-flyout-tab[data-tab=archive]{background:var(--accent-soft);color:var(--accent-ink)}.sb-flyout-body{background:var(--bg);scrollbar-width:thin;scrollbar-color:var(--border-strong) transparent;flex:1;min-height:0;padding:8px;overflow-y:auto}.sb-flyout-list{flex-direction:column;gap:8px;display:flex}.sb-list-archive,[data-state=archive] .sb-list-done{display:none}[data-state=archive] .sb-list-archive{display:flex}.sb-flyout-foot{border-top:1px solid var(--border);background:var(--surface);flex:none;padding:6px 8px}.sb-flyout-collapse{border-radius:var(--r-icon);height:28px;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);justify-content:center;align-items:center;gap:6px;font-weight:500;display:flex}.sb-flyout-collapse:hover{background:var(--surface-2);color:var(--text)}.sb-flyout-collapse .i{--sz:14px}[data-state=triage] .sb-scrim,[data-state=done] .sb-scrim,[data-state=archive] .sb-scrim{display:block}[data-state=triage] .sb-flyout-left,[data-state=done] .sb-flyout-right,[data-state=archive] .sb-flyout-right{display:flex}[data-state=triage] .sb-board,[data-state=triage] .sb-strip-left,[data-state=triage] .sb-strips-right,[data-state=done] .sb-board,[data-state=done] .sb-strip-left,[data-state=done] .sb-strips-right,[data-state=archive] .sb-board,[data-state=archive] .sb-strip-left,[data-state=archive] .sb-strips-right{visibility:hidden}:scope{--ic-sun:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='4'/%3E%3Cpath d='M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'/%3E%3C/svg%3E\");--ic-moon:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'/%3E%3C/svg%3E\")}.i-sun{--icon:var(--ic-sun)}.i-moon{--icon:var(--ic-moon)}.i-stop{--icon:var(--ic-stop)}.app-header .btn-icon{color:var(--text-muted)}.app-header .btn-icon:hover{background:var(--surface-2);color:var(--text)}.app-header .btn-icon.is-on{background:var(--accent-soft);color:var(--accent-ink)}#board-view[hidden],#sidebar-view[hidden],#placeholder-view[hidden],.stop-line[hidden],.filters-bar[hidden],.filter-count[hidden]{display:none}.lever-label{color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small)}.d1-stop.is-danger,.d1-stop.is-danger:hover{background:var(--danger-soft);color:var(--danger-ink)}.release-line{border-bottom:1px solid var(--border);background:var(--surface);min-height:32px;color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);flex-wrap:wrap;align-items:center;gap:8px;padding:6px 12px;display:flex}.d1-release-dot{background:var(--border-strong);border-radius:50%;flex:none;width:8px;height:8px}.d1-release-dot.is-release{background:var(--accent)}.stop-line{border-bottom:1px solid var(--danger);background:var(--danger-soft);color:var(--danger-ink);font-size:var(--fs-small);line-height:var(--lh-small);align-items:center;gap:8px;padding:6px 12px;display:flex}.stop-line .i{--sz:14px}.d1-col-actions{align-items:center;gap:4px;padding:0 2px 6px;display:flex}.d1-col-actions .btn{border-radius:var(--r-icon);min-width:0;height:28px;font-size:var(--fs-small);flex:1;padding:0 8px}.d1-col-actions .btn-icon{border:1px solid var(--border);flex:none;width:28px;height:28px}.d1-col-actions .btn-icon.is-danger{background:var(--danger-soft);color:var(--danger);border-color:#0000}.d1-frozen{border:1px dashed var(--warning);border-radius:var(--r-chip);background:var(--warning-soft);color:var(--warning-ink);font-size:var(--fs-micro);line-height:var(--lh-micro);align-items:center;gap:6px;margin:0 2px 6px;padding:4px 8px;display:flex}.d1-frozen .i{--sz:12px}.d1-filter-groups{flex-direction:column;gap:14px;margin-top:14px;display:flex}.d1-filter-group{border:0;margin:0;padding:0}.d1-filter-group legend{padding:0}.d1-filter-opts{flex-wrap:wrap;gap:6px 14px;margin-top:6px;display:flex}.d1-opt{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);cursor:pointer;align-items:center;gap:6px;display:inline-flex}.task-card{cursor:grab;-webkit-user-select:none;user-select:none}.task-card:active{cursor:grabbing}.task-card.is-dragging{opacity:.35}.d1-drop-line{background:var(--accent);height:2px;box-shadow:0 0 0 2px var(--accent-soft);border-radius:2px;flex:none;margin:-3px 2px}.col-body.is-drop{border-color:var(--accent);background:var(--accent-soft)}.sb-cards.is-drop,.sb-flyout-list.is-drop{outline:1px dashed var(--accent);outline-offset:2px;border-radius:var(--r-card);background:var(--accent-soft)}.d1-epic{flex-direction:column;display:flex}.d1-epic-children-inner{flex-direction:column;gap:6px;padding:8px 0 2px 18px;display:flex;position:relative}.d1-epic.is-opening .d1-epic-children-inner{animation:d1-epic-in var(--dur-stack) var(--ease-spring)}@keyframes d1-epic-in{0%{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}.d1-epic-children-inner:before{content:\"\";background:var(--border);width:1px;position:absolute;top:14px;bottom:6px;left:9px}.d1-epic-child{align-items:flex-start;display:flex;position:relative}.d1-order{z-index:2;border:2px solid var(--surface);background:var(--accent-soft);width:20px;height:20px;color:var(--accent-ink);font-size:var(--fs-micro);border-radius:50%;place-items:center;font-weight:600;line-height:1;display:grid;position:absolute;top:8px;left:-18px}.d1-order.is-locked{background:var(--surface-2);color:var(--text-muted)}.d1-order .i{--sz:10px}.d1-epic-child-card{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);flex-direction:column;flex:1;gap:2px;min-width:0;padding:7px 10px;display:flex}.d1-epic-child.is-locked .d1-epic-child-card{background:var(--bg)}.d1-child-top{align-items:center;gap:6px;min-width:0;display:flex}.d1-child-top .tc-id{color:var(--text-muted);font-family:var(--font-mono);font-size:var(--fs-micro);line-height:var(--lh-micro)}.d1-child-top .status-i{--sz:13px}.d1-child-col{color:var(--text-dim);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap;margin-left:auto}.d1-child-title{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);text-overflow:ellipsis;white-space:nowrap;font-weight:600;overflow:hidden}.d1-epic-child.is-locked .d1-child-title{color:var(--text-muted)}.d1-lock{color:var(--warning);position:absolute;bottom:6px;right:8px}.d1-lock .i{--sz:12px}.s7-stage{border:1px solid var(--border);border-radius:var(--r-panel);background:var(--surface-2);flex:1;justify-content:center;align-items:center;min-height:0;padding:16px;display:flex;overflow:hidden}.s7-stage .sidebar{height:100%;max-height:100%}.sb-release{border-bottom:1px solid var(--border);color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);flex:none;align-items:center;gap:6px;padding:6px 12px;display:flex}.sb-release .i{--sz:12px;color:var(--accent)}.sb-release-scope{margin-left:auto}.sb-levers .btn-icon.is-danger,.sb-levers .btn-icon.is-danger:hover{background:var(--danger-soft);color:var(--danger)}.toast-stack{z-index:120;pointer-events:none;flex-direction:column;align-items:flex-end;gap:8px;max-width:calc(100vw - 32px);display:flex;position:fixed;bottom:16px;right:16px}.toast-stack .toast{pointer-events:auto;animation:d1-toast-in var(--dur-toast) var(--ease-out)}@keyframes d1-toast-in{0%{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}.app-header{border-bottom:1px solid var(--border);background:var(--surface);flex:none;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:16px;height:56px;padding:0 16px;display:grid}.app-header .app-brand{border-radius:8px;justify-self:start;align-items:center;gap:10px;min-width:0;display:inline-flex}.app-header .app-brand-mark{background:var(--accent-soft);width:28px;height:28px;color:var(--accent-ink);border-radius:8px;flex:none;place-items:center;display:grid}.app-header .app-brand-mark svg{width:18px;height:18px}.app-header .app-brand-name{color:var(--text);font-size:var(--fs-h2);line-height:var(--lh-h2);white-space:nowrap;font-weight:600}.app-header .app-tabs{align-self:stretch;align-items:stretch;gap:4px;height:56px;display:flex}.app-header .app-tab{height:56px;color:var(--text-muted);font-size:var(--fs-body);line-height:var(--lh-body);white-space:nowrap;transition:color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);border-bottom:2px solid #0000;align-items:center;margin-bottom:-1px;padding:0 12px;display:inline-flex}.app-header .app-tab:hover{color:var(--text)}.app-header .app-tabs[data-active=board] .t-board,.app-header .app-tabs[data-active=agents] .t-agents,.app-header .app-tabs[data-active=releases] .t-releases,.app-header .app-tabs[data-active=metrics] .t-metrics,.app-header .app-tabs[data-active=journal] .t-journal,.app-header .app-tabs[data-active=settings] .t-settings{border-color:var(--accent);color:var(--text);font-weight:600}.app-header .app-header-right{justify-content:flex-end;justify-self:end;align-items:center;gap:8px;min-width:0;display:flex}.app-header .app-project{border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);min-width:0;max-width:220px;height:32px;color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);transition:background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);align-items:center;gap:6px;padding:0 8px;display:inline-flex}.app-header .app-project:hover{border-color:var(--border-strong);background:var(--surface-2)}.app-header .app-project .i-folder{--sz:14px;color:var(--text-muted)}.app-header .app-project .i-chev-down{--sz:12px;color:var(--text-muted)}.app-header .app-project-name{text-overflow:ellipsis;white-space:nowrap;min-width:0;font-weight:500;overflow:hidden}.app-header .app-bell{border-radius:var(--r-icon);width:28px;height:28px;color:var(--text-muted);transition:background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);place-items:center;display:grid;position:relative}.app-header .app-bell:hover{background:var(--surface-2);color:var(--text)}.app-header .app-bell .i-bell{--sz:18px}.app-header .app-bell-count{border:2px solid var(--surface);border-radius:var(--r-pill);background:var(--accent-fill);min-width:16px;height:16px;color:var(--accent-contrast);font-size:var(--fs-micro);place-items:center;padding:0 4px;font-weight:600;line-height:1;display:grid;position:absolute;top:-4px;right:-4px}.app-header .app-avatar{border:1px solid var(--border);background:var(--accent-soft);width:28px;height:28px;color:var(--accent-ink);font-size:var(--fs-micro);border-radius:50%;flex:none;place-items:center;font-weight:600;line-height:1;display:grid}.app-header .app-avatar:hover{border-color:var(--border-strong)}.app-header .app-profile{position:relative}.app-header .app-profile>summary{cursor:pointer;list-style:none}.app-header .app-profile>summary::-webkit-details-marker{display:none}.app-header .app-profile[open]>summary{border-color:var(--border-strong);box-shadow:var(--focus-ring)}.app-header .app-profile-menu{z-index:60;border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);width:248px;box-shadow:var(--shadow-lg);flex-direction:column;gap:4px;padding:12px;display:flex;position:absolute;top:calc(100% + 8px);right:0}.app-header .app-profile:not([open]) .app-profile-menu{display:none}.app-header .app-profile-id{border-bottom:1px solid var(--border);align-items:center;gap:8px;margin-bottom:4px;padding:2px 4px 10px;display:flex}.app-header .app-profile-meta{flex-direction:column;gap:2px;min-width:0;display:flex}.app-header .app-profile-meta strong{color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);font-weight:600}.app-header .app-profile-meta span{color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.app-header .app-profile-link{border-radius:var(--r-icon);min-height:32px;color:var(--text);font-size:var(--fs-small);line-height:var(--lh-small);align-items:center;gap:8px;padding:0 8px;display:flex}.app-header .app-profile-link:hover{background:var(--surface-2)}.app-header .app-profile-link .i{--sz:16px;color:var(--text-muted)}.app-header .app-profile-foot{border-top:1px solid var(--border);color:var(--text-muted);font-size:var(--fs-micro);line-height:var(--lh-micro);margin-top:4px;padding:8px 8px 2px}.task-card{border-radius:var(--r-card);width:100%;color:var(--text);transition:transform var(--dur-fast) var(--ease-out);outline:none;display:block;position:relative}.task-card:has(.tc-stack-n:not(:empty)){margin-top:8px}:is(.task-card:has(.tc-stack-n:empty) .tc-layers,.task-card:has(.tc-stack-n:empty) .tc-stack),.task-card .tc-unread:empty{display:none}.task-card:hover{transform:translateY(-1px)}.task-card:active{transform:scale(.99)}.task-card:focus-visible .task-card__surface{outline:2px solid var(--accent);outline-offset:2px}.task-card .task-card__surface{z-index:1;border:2px solid var(--border);border-radius:var(--r-card);background:var(--surface);min-height:84px;transition:border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out);flex-direction:column;gap:6px;padding:10px 10px 10px 14px;display:flex;position:relative}.task-card .task-card__surface:before{content:\"\";background:var(--strip,var(--border-strong));border-radius:0 3px 3px 0;width:6px;position:absolute;top:8px;bottom:8px;left:0}.task-card:hover .task-card__surface{border-color:var(--border-strong)}.task-card[data-type=feat]{--strip:var(--type-feat-strip)}.task-card[data-type=bug]{--strip:var(--type-bug-strip)}.task-card[data-type=process]{--strip:var(--type-process-strip)}.task-card[data-type=ci]{--strip:var(--type-ci-strip)}.task-card[data-type=docs]{--strip:var(--type-docs-strip)}.task-card[data-type=tech]{--strip:var(--type-tech-strip)}.task-card[data-epic] .task-card__surface{border-width:4px;padding-right:6px}.task-card[data-epic=mint] .task-card__surface{border-color:var(--epic-mint)}.task-card[data-epic=blue] .task-card__surface{border-color:var(--epic-blue)}.task-card[data-epic=yellow] .task-card__surface{border-color:var(--epic-yellow)}.task-card[data-epic=pink] .task-card__surface{border-color:var(--epic-pink)}.task-card[data-epic=violet] .task-card__surface{border-color:var(--epic-violet)}.task-card[data-epic=orange] .task-card__surface{border-color:var(--epic-orange)}.task-card[data-epic][data-epic-role=child] .task-card__surface{box-shadow:none;border-style:dashed;border-width:3px}.task-card[data-status=running] .task-card__surface{background:color-mix(in srgb, var(--success) 4%, var(--surface))}.task-card[data-status=blocked] .task-card__surface{border-color:color-mix(in srgb, var(--danger) 12%, var(--border));background:color-mix(in srgb, var(--danger) 6%, var(--surface));box-shadow:0 0 8px color-mix(in srgb, var(--danger) 8%, transparent);animation:2.4s ease-in-out infinite tc-blocked-glow}.task-card[data-status=blocked] .tc-id,.task-card[data-status=blocked] .tc-time,.task-card[data-status=blocked] .tc-c{color:var(--text-dim)}.task-card[data-epic=mint] .tc-layer{border-color:var(--epic-mint)}.task-card[data-epic=blue] .tc-layer{border-color:var(--epic-blue)}.task-card[data-epic=yellow] .tc-layer{border-color:var(--epic-yellow)}.task-card[data-epic=pink] .tc-layer{border-color:var(--epic-pink)}.task-card[data-epic=violet] .tc-layer{border-color:var(--epic-violet)}.task-card[data-epic=orange] .tc-layer{border-color:var(--epic-orange)}.task-card .tc-layers{z-index:0;pointer-events:none;height:20px;position:absolute;top:-8px;left:14px;right:14px}.task-card .tc-layer{border:1px solid var(--border-strong);border-radius:var(--r-card);background:var(--surface);height:20px;position:absolute;left:0;right:0}.task-card .tc-layer.l1{top:4px}.task-card .tc-layer.l2{top:0}.task-card .tc-top{align-items:center;gap:6px;min-width:0;height:18px;display:flex}.task-card:has(.tc-stack-n:not(:empty)) .tc-top{padding-right:30px}.task-card .tc-id{color:var(--text-muted);font-family:var(--font-mono);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap}.task-card .tc-crit{color:var(--text);font-size:var(--fs-micro);line-height:var(--lh-micro);white-space:nowrap;align-items:center;gap:4px;font-weight:600;display:inline-flex}.task-card .tc-crit-dot{background:var(--crit-p3);border-radius:50%;flex:none;width:8px;height:8px}.task-card[data-priority=P0] .tc-crit-dot{background:var(--crit-p0)}.task-card[data-priority=P1] .tc-crit-dot{background:var(--crit-p1)}.task-card[data-priority=P2] .tc-crit-dot{background:var(--crit-p2)}.task-card[data-priority=P3] .tc-crit-dot{background:var(--crit-p3)}.task-card .tc-c{border-radius:var(--r-chip);background:var(--surface-2);height:18px;color:var(--text);font-family:var(--font-mono);font-size:var(--fs-micro);white-space:nowrap;align-items:center;margin-left:auto;padding:0 5px;font-weight:600;line-height:1;display:inline-flex}.task-card .tc-title{-webkit-line-clamp:2;color:var(--text);font-size:var(--fs-body);line-height:var(--lh-body);letter-spacing:-.005em;overflow-wrap:anywhere;-webkit-box-orient:vertical;font-weight:600;display:-webkit-box;overflow:hidden}.task-card .tc-meta{min-width:0;min-height:18px;color:var(--text-muted);font-size:var(--fs-small);line-height:var(--lh-small);white-space:nowrap;align-items:center;gap:4px;margin-top:auto;display:flex}.task-card .tc-status{--sz:14px}.task-card .tc-agent{color:var(--text);text-overflow:ellipsis;font-weight:500;overflow:hidden}.task-card .tc-time{color:var(--text-muted);font-variant-numeric:tabular-nums;flex:none}.task-card .tc-unread{border-radius:var(--r-chip);background:var(--accent-soft);height:18px;color:var(--accent-ink);font-size:var(--fs-micro);align-items:center;margin-left:auto;padding:0 5px;font-weight:500;line-height:18px;display:inline-flex}.task-card .tc-stack{width:26px;height:24px;position:absolute;top:7px;right:8px}.task-card .tc-stack-layer{border:1px solid var(--border-strong);background:var(--surface);border-radius:3px;width:12px;height:14px;position:absolute}.task-card .tc-stack-layer.a{top:8px;left:0}.task-card .tc-stack-layer.b{top:5px;left:4px}.task-card .tc-stack-layer.c{top:2px;left:8px}.task-card .tc-stack-n{border:2px solid var(--surface);border-radius:var(--r-pill);background:var(--accent-fill);min-width:16px;height:16px;color:var(--accent-contrast);font-size:var(--fs-micro);place-items:center;padding:0 3px;font-weight:600;line-height:1;display:grid;position:absolute;bottom:-1px;right:-2px}#root,c-app-header,c-task-card,.app-screen{display:contents}\n/*$vite$:1*/}"; document.head.appendChild(style); })();
    Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:`Module`}});var e=Object.create,t=Object.defineProperty,n=Object.getOwnPropertyDescriptor,r=Object.getOwnPropertyNames,i=Object.getPrototypeOf,a=Object.prototype.hasOwnProperty,o=(e,t,n)=>()=>{if(n)throw n[0];try{return e&&(t=e(e=0)),t}catch(e){throw n=[e],e}},s=(e,n)=>{let r=Object.setPrototypeOf({},null);for(var i in e)t(r,i,{get:e[i],enumerable:!0});return n&1||t(r,Symbol.toStringTag,{value:`Module`}),n&2?r:Object.preventExtensions(r)},c=(e,i,o,s)=>{if(i&&typeof i==`object`||typeof i==`function`)for(let c of r(i))!a.call(e,c)&&c!==o&&(s=n(i,c),t(e,c,{get:s&&s.get&&!s.configurable?s.get:()=>i[c],enumerable:!s||s.enumerable}));return e},l=(n,r,o)=>(o=n==null?{}:e(i(n)),c(r||!n||!n.__esModule||!a.call(n,`default`)?t(o,`default`,{value:n,enumerable:!0}):o,n));let u=require("react"),d=require("react/jsx-runtime"),f=require("react-dom"),p=require("react-dom/client");u=l(u,1);var m=/^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i,h=/^[\\/]{2}/;function g(e,t){return t+e.replace(/\\/g,`/`)}function _(e){return typeof e==`object`&&!!e&&`pathname`in e&&`search`in e&&`hash`in e&&`state`in e&&`key`in e}function v(e={}){let{initialEntries:t=[`/`],initialIndex:n,v5Compat:r=!1}=e,i;i=t.map((e,t)=>u(e,typeof e==`string`?null:e.state,t===0?`default`:void 0,typeof e==`string`?void 0:e.mask));let a=c(n??i.length-1),o=`POP`,s=null;function c(e){return Math.min(Math.max(e,0),i.length-1)}function l(){return i[a]}function u(e,t=null,n,r){let a=S(i?l().pathname:`/`,e,t,n,r);return b(a.pathname.charAt(0)===`/`,`relative pathnames are not supported in memory history: ${JSON.stringify(e)}`),a}function d(e){return typeof e==`string`?e:C(e)}return{get index(){return a},get action(){return o},get location(){return l()},createHref:d,createURL(e){return new URL(d(e),`http://localhost`)},encodeLocation(e){let t=typeof e==`string`?w(e):e;return{pathname:t.pathname||``,search:t.search||``,hash:t.hash||``}},push(e,t){o=`PUSH`;let n=_(e)?e:u(e,t);a+=1,i.splice(a,i.length,n),r&&s&&s({action:o,location:n,delta:1})},replace(e,t){o=`REPLACE`;let n=_(e)?e:u(e,t);i[a]=n,r&&s&&s({action:o,location:n,delta:0})},go(e){o=`POP`;let t=c(a+e),n=i[t];a=t,s&&s({action:o,location:n,delta:e})},listen(e){return s=e,()=>{s=null}}}}function y(e,t){if(e===!1||e==null)throw Error(t)}function b(e,t){if(!e){typeof console<`u`&&console.warn(t);try{throw Error(t)}catch{}}}function x(){return Math.random().toString(36).substring(2,10)}function S(e,t,n=null,r,i){return{pathname:typeof e==`string`?e:e.pathname,search:``,hash:``,...typeof t==`string`?w(t):t,state:n,key:t&&t.key||r||x(),mask:i}}function C({pathname:e=`/`,search:t=``,hash:n=``}){return t&&t!==`?`&&(e+=t.charAt(0)===`?`?t:`?`+t),n&&n!==`#`&&(e+=n.charAt(0)===`#`?n:`#`+n),e}function w(e){let t={};if(e){let n=e.indexOf(`#`);n>=0&&(t.hash=e.substring(n),e=e.substring(0,n));let r=e.indexOf(`?`);r>=0&&(t.search=e.substring(r),e=e.substring(0,r)),e&&(t.pathname=e)}return t}var T=new URL(`http://localhost`);function E(e){if(e.createURL)return e.createURL(`/`);try{return new URL(e.createHref(`/`),T)}catch{return T}}function D(e,t){return e.origin===t.origin&&(e.origin!==`null`||e.protocol===t.protocol&&e.host===t.host)}function O(e,t){if(e.startsWith(`//`))return!0;let n=t.protocol.toLowerCase();return e.toLowerCase().startsWith(n)?t.host===``||e.slice(n.length).startsWith(`//`):!1}function k(e){let t=e.replace(/[\t\n\r]/g,``),n=0;for(;t.charCodeAt(n)<=32;)n++;if(t=t.slice(n),!m.test(t))return;let r;try{r=new URL(e,T)}catch{return}if(!O(e,r))throw Error(`External navigation is not allowed`)}function ee(e,t,n,r){let i=null;try{i=e==null?null:new URL(e,n)}catch{}let a=new URL(t,n),o=i!=null&&!D(i,n),s=!D(a,n);if(r===`reject`){if(o||s)throw Error(`External navigation is not allowed`)}else if(s&&(i==null||!O(e,i)||!D(i,a)))throw Error(`External navigation is not allowed`)}function te(e,t,n=`/`){return ne(e,t,n,!1)}function ne(e,t,n,r,i){let a=N((typeof t==`string`?w(t):t).pathname||`/`,n);if(a==null)return null;let o=i??A(e),s=null,c=ve(a);for(let e=0;s==null&&e<o.length;++e)s=me(o[e],c,r);return s}function A(e){let t=re(e);return ae(t),t}function re(e,t=[],n=[],r=``,i=!1){let a=(e,a,o=i,s)=>{let c={relativePath:s===void 0?e.path||``:s,caseSensitive:e.caseSensitive===!0,childrenIndex:a,route:e};if(c.relativePath.startsWith(`/`)){if(!c.relativePath.startsWith(r)&&o)return;y(c.relativePath.startsWith(r),`Absolute route path "${c.relativePath}" nested under path "${r}" is not valid. An absolute child route path must start with the combined path of all its parent routes.`),c.relativePath=c.relativePath.slice(r.length)}let l=P([r,c.relativePath]),u=n.concat(c);e.children&&e.children.length>0&&(y(e.index!==!0,`Index routes must not have child routes. Please remove all child routes from route path "${l}".`),re(e.children,t,u,l,o)),(e.path!=null||e.index)&&t.push({path:l,score:fe(l,e.index),routesMeta:u.map((e,t)=>{let[n,r]=M(e.relativePath,e.caseSensitive,t===u.length-1);return{...e,matcher:n,compiledParams:r}})})};return e.forEach((e,t)=>{if(e.path===``||!e.path?.includes(`?`))a(e,t);else for(let n of ie(e.path))a(e,t,!0,n)}),t}function ie(e){let t=e.split(`/`);if(t.length===0)return[];let[n,...r]=t,i=n.endsWith(`?`),a=n.replace(/\?$/,``);if(r.length===0)return i?[a,``]:[a];let o=ie(r.join(`/`)),s=[];return s.push(...o.map(e=>e===``?a:[a,e].join(`/`))),i&&s.push(...o),s.map(t=>e.startsWith(`/`)&&t===``?`/`:t)}function ae(e){e.sort((e,t)=>e.score===t.score?pe(e.routesMeta.map(e=>e.childrenIndex),t.routesMeta.map(e=>e.childrenIndex)):t.score-e.score)}var oe=/^:[\w-]+$/,j=3,se=2,ce=1,le=10,ue=-2,de=e=>e===`*`;function fe(e,t){let n=e.split(`/`),r=n.length;return n.some(de)&&(r+=ue),t&&(r+=se),n.filter(e=>!de(e)).reduce((e,t)=>e+(oe.test(t)?j:t===``?ce:le),r)}function pe(e,t){return e.length===t.length&&e.slice(0,-1).every((e,n)=>e===t[n])?e[e.length-1]-t[t.length-1]:0}function me(e,t,n=!1){let{routesMeta:r}=e,i={},a=`/`,o=[];for(let e=0;e<r.length;++e){let s=r[e],c=e===r.length-1,l=a===`/`?t:t.slice(a.length)||`/`,u={path:s.relativePath,caseSensitive:s.caseSensitive,end:c},d=s.matcher&&s.compiledParams?_e(u,l,s.matcher,s.compiledParams):ge(u,l),f=s.route;if(!d&&c&&n&&!r[r.length-1].route.index&&(d=ge({path:s.relativePath,caseSensitive:s.caseSensitive,end:!1},l)),!d)return null;Object.assign(i,d.params),o.push({params:i,pathname:P([a,d.pathname]),pathnameBase:De(P([a,d.pathnameBase])),route:f}),d.pathnameBase!==`/`&&(a=P([a,d.pathnameBase]))}return o}var he=12;function ge(e,t){typeof e==`string`&&(e={path:e,caseSensitive:!1,end:!0});let{path:n}=e,r=0;for(let e=n.indexOf(`?`);e!==-1;e=n.indexOf(`?`,e+1))if(++r>he)throw Error(`Path pattern ${JSON.stringify(n)} exceeds the limit of ${he} optional segments.`);let[i,a]=M(n,e.caseSensitive,e.end);return _e(e,t,i,a)}function _e(e,t,n,r){let i=t.match(n);if(!i)return null;let a=i[0],o=Ee(a,1),s=i.slice(1);return{params:r.reduce((e,{paramName:t,isOptional:n},r)=>{if(t===`*`){let e=s[r]||``;o=Ee(a.slice(0,a.length-e.length),1)}let i=s[r];return e[t]=n&&!i?void 0:(i||``).replace(/%2F/g,`/`),e},{}),pathname:a,pathnameBase:o,pattern:e}}function M(e,t=!1,n=!0){b(e===`*`||!e.endsWith(`*`)||e.endsWith(`/*`),`Route path "${e}" will be treated as if it were "${e.replace(/\*$/,`/*`)}" because the \`*\` character must always follow a \`/\` in the pattern. To get rid of this warning, please change the route path to "${e.replace(/\*$/,`/*`)}".`);let r=[],i=`^`+e.replace(/\/*\*?$/,``).replace(/^\/*/,`/`).replace(/[\\.*+^${}|()[\]]/g,`\\$&`).replace(/\/:([\w-]+)(\?)?/g,(e,t,n,i,a)=>{if(r.push({paramName:t,isOptional:n!=null}),n){let t=a.charAt(i+e.length);return t&&t!==`/`?`/([^\\/]*)`:`(?:/([^\\/]*))?`}return`/([^\\/]+)`}).replace(/\/([\w-]+)\?(\/|$)/g,`(/$1)?$2`);return e.endsWith(`*`)?(r.push({paramName:`*`}),i+=e===`*`||e===`/*`?`(.*)$`:`(?:\\/(.+)|\\/*)$`):n?i+=`\\/*$`:e!==``&&e!==`/`&&(i+=`(?:(?=\\/|$))`),[new RegExp(i,t?void 0:`i`),r]}function ve(e){try{return e.split(`/`).map(e=>decodeURIComponent(e).replace(/\//g,`%2F`)).join(`/`)}catch(t){return b(!1,`The URL path "${e}" could not be decoded because it is a malformed URL segment. This is probably due to a bad percent encoding (${t}).`),e}}function N(e,t){if(t===`/`)return e;if(!e.toLowerCase().startsWith(t.toLowerCase()))return null;let n=t.endsWith(`/`)?t.length-1:t.length,r=e.charAt(n);return r&&r!==`/`?null:e.slice(n)||`/`}function ye(e,t=`/`){let{pathname:n,search:r=``,hash:i=``}=typeof e==`string`?w(e):e,a;return n?(n=Te(n),a=n.startsWith(`/`)||n.startsWith(`\\`)?be(n.substring(1),`/`):be(n,t)):a=t,{pathname:a,search:Oe(r),hash:ke(i)}}function be(e,t){let n=Ee(t).split(`/`);return e.split(`/`).forEach(e=>{e===`..`?n.length>1&&n.pop():e!==`.`&&n.push(e)}),n.length>1?n.join(`/`):`/`}function xe(e,t,n,r){return`Cannot include a '${e}' character in a manually specified \`to.${t}\` field [${JSON.stringify(r)}].  Please separate it out to the \`to.${n}\` field. Alternatively you may provide the full path as a string in <Link to="..."> and the router will parse it for you.`}function Se(e){return e.filter((e,t)=>t===0||e.route.path&&e.route.path.length>0)}function Ce(e){let t=Se(e);return t.map((e,n)=>n===t.length-1?e.pathname:e.pathnameBase)}function we(e,t,n,r=!1){let i;typeof e==`string`?i=w(e):(i={...e},y(!i.pathname||!i.pathname.includes(`?`),xe(`?`,`pathname`,`search`,i)),y(!i.pathname||!i.pathname.includes(`#`),xe(`#`,`pathname`,`hash`,i)),y(!i.search||!i.search.includes(`#`),xe(`#`,`search`,`hash`,i)));let a=e===``||i.pathname===``,o=a?`/`:i.pathname,s;if(o==null)s=n;else{let e=t.length-1;if(!r&&o.startsWith(`..`)){let t=o.split(`/`);for(;t[0]===`..`;)t.shift(),--e;i.pathname=t.join(`/`)}s=e>=0?t[e]:`/`}let c=ye(i,s),l=o&&o!==`/`&&o.endsWith(`/`),u=(a||o===`.`)&&n.endsWith(`/`);return!c.pathname.endsWith(`/`)&&(l||u)&&(c.pathname+=`/`),c}var Te=e=>e.replace(/[\\/]{2,}/g,`/`),P=e=>Te(e.join(`/`));function Ee(e,t=0){let n=e.length;for(;n>t&&e.charCodeAt(n-1)===47;)n--;return n===e.length?e:e.slice(0,n)}var De=e=>Ee(e).replace(/^\/*/,`/`),Oe=e=>!e||e===`?`?``:e.startsWith(`?`)?e:`?`+e,ke=e=>!e||e===`#`?``:e.startsWith(`#`)?e:`#`+e,Ae=class{constructor(e,t,n,r=!1){this.status=e,this.statusText=t||``,this.internal=r,n instanceof Error?(this.data=n.toString(),this.error=n):this.data=n}};function je(e){return e!=null&&typeof e.status==`number`&&typeof e.statusText==`string`&&typeof e.internal==`boolean`&&`data`in e}function Me(e){return P(e.map(e=>e.route.path).filter(Boolean))||`/`}var Ne=typeof window<`u`&&window.document!==void 0&&window.document.createElement!==void 0;function Pe(e,t){let n=e;if(typeof n!=`string`||!m.test(n))return{absoluteURL:void 0,isExternal:!1,to:n};let r=n,i=!1;if(Ne)try{let e=new URL(window.location.href),r=h.test(n)?new URL(g(n,e.protocol)):new URL(n),a=N(r.pathname,t);r.origin===e.origin&&a!=null?n=a+r.search+r.hash:i=!0}catch{b(!1,`<Link to="${n}"> contains an invalid URL which will probably break when clicked - please update to a valid URL path.`)}return{absoluteURL:r,isExternal:i,to:n}}Object.getOwnPropertyNames(Object.prototype).sort().join(`\0`);var Fe=[`POST`,`PUT`,`PATCH`,`DELETE`];new Set(Fe);var Ie=[`GET`,...Fe];new Set(Ie);var Le=[`about:`,`blob:`,`chrome:`,`chrome-untrusted:`,`content:`,`data:`,`devtools:`,`file:`,`filesystem:`,`javascript:`];function Re(e){try{return Le.includes(new URL(e).protocol)}catch{return!1}}var F=u.createContext(null);F.displayName=`DataRouter`;var ze=u.createContext(null);ze.displayName=`DataRouterState`;var Be=u.createContext(!1);function Ve(){return u.useContext(Be)}var He=u.createContext({isTransitioning:!1});He.displayName=`ViewTransition`;var Ue=u.createContext(new Map);Ue.displayName=`Fetchers`;var We=u.createContext(null);We.displayName=`Await`;var I=u.createContext(null);I.displayName=`Navigation`;var Ge=u.createContext(null);Ge.displayName=`Location`;var L=u.createContext({outlet:null,matches:[],isDataRoute:!1});L.displayName=`Route`;var Ke=u.createContext(null);Ke.displayName=`RouteError`;var qe=`REACT_ROUTER_ERROR`,Je=`REDIRECT`,Ye=`ROUTE_ERROR_RESPONSE`;function Xe(e){if(e.startsWith(`${qe}:${Je}:{`))try{let t=JSON.parse(e.slice(28));if(typeof t==`object`&&t&&typeof t.status==`number`&&typeof t.statusText==`string`&&typeof t.location==`string`&&typeof t.reloadDocument==`boolean`&&typeof t.replace==`boolean`)return t}catch{}}function Ze(e){if(e.startsWith(`${qe}:${Ye}:{`))try{let t=JSON.parse(e.slice(40));if(typeof t==`object`&&t&&typeof t.status==`number`&&typeof t.statusText==`string`)return new Ae(t.status,t.statusText,t.data)}catch{}}function Qe(e,{relative:t}={}){y($e(),`useHref() may be used only in the context of a <Router> component.`);let{basename:n,navigator:r}=u.useContext(I),{hash:i,pathname:a,search:o}=st(e,{relative:t}),s=a;return n!==`/`&&(s=a===`/`?n:P([n,a])),r.createHref({pathname:s,search:o,hash:i})}function $e(){return u.useContext(Ge)!=null}function R(){return y($e(),`useLocation() may be used only in the context of a <Router> component.`),u.useContext(Ge).location}var et=`You should call navigate() in a React.useEffect(), not when your component is first rendered.`;function tt(e){u.useContext(I).static||u.useLayoutEffect(e)}function nt(){let{isDataRoute:e}=u.useContext(L);return e?wt():rt()}function rt(){y($e(),`useNavigate() may be used only in the context of a <Router> component.`);let e=u.useContext(F),{basename:t,navigator:n}=u.useContext(I),{matches:r}=u.useContext(L),{pathname:i}=R(),a=JSON.stringify(Ce(r)),o=u.useRef(!1);return tt(()=>{o.current=!0}),u.useCallback((r,s={})=>{if(b(o.current,et),!o.current)return;if(typeof r==`number`){n.go(r);return}let c=we(r,JSON.parse(a),i,s.relative===`path`);e==null&&t!==`/`&&(c.pathname=c.pathname===`/`?t:P([t,c.pathname])),ee(typeof r==`string`?r:C(r),n.createHref(c),E(n),`reject`),(s.replace?n.replace:n.push)(c,s.state,s)},[t,n,a,i,e])}var it=u.createContext(null);function at(e){let t=u.useContext(L).outlet;return u.useMemo(()=>t&&u.createElement(it.Provider,{value:e},t),[t,e])}function ot(){let{matches:e}=u.useContext(L);return e[e.length-1]?.params??{}}function st(e,{relative:t}={}){let{matches:n}=u.useContext(L),{pathname:r}=R(),i=JSON.stringify(Ce(n));return u.useMemo(()=>we(e,JSON.parse(i),r,t===`path`),[e,i,r,t])}function ct(e,t){return lt(e,t)}function lt(e,t,n){y($e(),`useRoutes() may be used only in the context of a <Router> component.`);let{navigator:r}=u.useContext(I),{matches:i}=u.useContext(L),a=i[i.length-1],o=a?a.params:{},s=a?a.pathname:`/`,c=a?a.pathnameBase:`/`,l=a&&a.route;{let e=l&&l.path||``;Et(s,!l||e.endsWith(`*`)||e.endsWith(`*?`),`You rendered descendant <Routes> (or called \`useRoutes()\`) at "${s}" (under <Route path="${e}">) but the parent route path has no trailing "*". This means if you navigate deeper, the parent won't match anymore and therefore the child routes will never render.
    
    Please change the parent <Route path="${e}"> to <Route path="${e===`/`?`*`:`${e}/*`}">.`)}let d=R(),f;if(t){let e=typeof t==`string`?w(t):t;y(c===`/`||e.pathname?.startsWith(c),`When overriding the location using \`<Routes location>\` or \`useRoutes(routes, location)\`, the location pathname must begin with the portion of the URL pathname that was matched by all parent routes. The current pathname base is "${c}" but pathname "${e.pathname}" was given in the \`location\` prop.`),f=e}else f=d;let p=f.pathname||`/`,m=p;if(c!==`/`){let e=c.replace(/^\//,``).split(`/`);m=`/`+p.replace(/^\//,``).split(`/`).slice(e.length).join(`/`)}let h=n&&n.state.matches.length?n.state.matches.map(e=>Object.assign(e,{route:n.manifest[e.route.id]||e.route})):te(e,{pathname:m});b(l||h!=null,`No routes matched location "${f.pathname}${f.search}${f.hash}" `),b(h==null||h[h.length-1].route.element!==void 0||h[h.length-1].route.Component!==void 0||h[h.length-1].route.lazy!==void 0,`Matched leaf route at location "${f.pathname}${f.search}${f.hash}" does not have an element or Component. This means it will render an <Outlet /> with a null value by default resulting in an "empty" page.`);let g=gt(h&&h.map(e=>Object.assign({},e,{params:Object.assign({},o,e.params),pathname:P([c,r.encodeLocation?r.encodeLocation(e.pathname.replace(/%/g,`%25`).replace(/\?/g,`%3F`).replace(/#/g,`%23`)).pathname:e.pathname]),pathnameBase:e.pathnameBase===`/`?c:P([c,r.encodeLocation?r.encodeLocation(e.pathnameBase.replace(/%/g,`%25`).replace(/\?/g,`%3F`).replace(/#/g,`%23`)).pathname:e.pathnameBase])})),i,n);return t&&g?u.createElement(Ge.Provider,{value:{location:{pathname:`/`,search:``,hash:``,state:null,key:`default`,mask:void 0,...f},navigationType:`POP`}},g):g}function ut(){let e=Ct(),t=je(e)?`${e.status} ${e.statusText}`:e instanceof Error?e.message:JSON.stringify(e),n=e instanceof Error?e.stack:null,r=`rgba(200,200,200, 0.5)`,i={padding:`0.5rem`,backgroundColor:r},a={padding:`2px 4px`,backgroundColor:r},o=null;return console.error(`Error handled by React Router default ErrorBoundary:`,e),o=u.createElement(u.Fragment,null,u.createElement(`p`,null,`💿 Hey developer 👋`),u.createElement(`p`,null,`You can provide a way better UX than this when your app throws errors by providing your own `,u.createElement(`code`,{style:a},`ErrorBoundary`),` or`,` `,u.createElement(`code`,{style:a},`errorElement`),` prop on your route.`)),u.createElement(u.Fragment,null,u.createElement(`h2`,null,`Unexpected Application Error!`),u.createElement(`h3`,{style:{fontStyle:`italic`}},t),n?u.createElement(`pre`,{style:i},n):null,o)}var dt=u.createElement(ut,null),ft=class extends u.Component{constructor(e){super(e),this.state={location:e.location,revalidation:e.revalidation,error:e.error}}static getDerivedStateFromError(e){return{error:e}}static getDerivedStateFromProps(e,t){return t.location!==e.location||t.revalidation!==`idle`&&e.revalidation===`idle`?{error:e.error,location:e.location,revalidation:e.revalidation}:{error:e.error===void 0?t.error:e.error,location:t.location,revalidation:e.revalidation||t.revalidation}}componentDidCatch(e,t){this.props.onError?this.props.onError(e,t):console.error(`React Router caught the following error during render`,e)}render(){let e=this.state.error;if(this.context&&typeof e==`object`&&e&&`digest`in e&&typeof e.digest==`string`){let t=Ze(e.digest);t&&(e=t)}let t=e===void 0?this.props.children:u.createElement(L.Provider,{value:this.props.routeContext},u.createElement(Ke.Provider,{value:e,children:this.props.component}));return this.context?u.createElement(mt,{error:e},t):t}};ft.contextType=Be;var pt=new WeakMap;function mt({children:e,error:t}){let{basename:n,navigator:r}=u.useContext(I);if(typeof t==`object`&&t&&`digest`in t&&typeof t.digest==`string`){let e=Xe(t.digest);if(e){let i=pt.get(t);if(i)throw i;let a=Pe(e.location,n),o=a.absoluteURL||a.to;if(ee(e.location,o,E(r),`allow-explicit`),Re(o))throw Error(`Invalid redirect location`);if(Ne&&!pt.get(t)){if(a.isExternal||e.reloadDocument)window.location.href=o;else{let n=Promise.resolve().then(()=>window.__reactRouterDataRouter.navigate(a.to,{replace:e.replace}));throw pt.set(t,n),n}}return u.createElement(`meta`,{httpEquiv:`refresh`,content:`0;url=${o}`})}}return e}function ht({routeContext:e,match:t,children:n}){let r=u.useContext(F);return r&&r.static&&r.staticContext&&(t.route.errorElement||t.route.ErrorBoundary)&&(r.staticContext._deepestRenderedBoundaryId=t.route.id),u.createElement(L.Provider,{value:e},n)}function gt(e,t=[],n){let r=n?.state;if(e==null){if(!r)return null;if(r.errors)e=r.matches;else if(t.length===0&&!r.initialized&&r.matches.length>0)e=r.matches;else return null}let i=e,a=r?.errors;if(a!=null){let e=i.findIndex(e=>e.route.id&&a?.[e.route.id]!==void 0);y(e>=0,`Could not find a matching route for errors on route IDs: ${Object.keys(a).join(`,`)}`),i=i.slice(0,Math.min(i.length,e+1))}let o=!1,s=-1;if(n&&r){o=r.renderFallback;for(let e=0;e<i.length;e++){let t=i[e];if((t.route.HydrateFallback||t.route.hydrateFallbackElement)&&(s=e),t.route.id){let{loaderData:e,errors:a}=r,c=t.route.loader&&!e.hasOwnProperty(t.route.id)&&(!a||a[t.route.id]===void 0);if(t.route.lazy||c){n.isStatic&&(o=!0),i=s>=0?i.slice(0,s+1):[i[0]];break}}}}let c=n?.onError,l=r&&c?(e,t)=>{c(e,{location:r.location,params:r.matches?.[0]?.params??{},pattern:Me(r.matches),errorInfo:t})}:void 0;return i.reduceRight((e,n,c)=>{let d,f=!1,p=null,m=null;r&&(d=a&&n.route.id?a[n.route.id]:void 0,p=n.route.errorElement||dt,o&&(s<0&&c===0?(Et(`route-fallback`,!1,"No `HydrateFallback` element provided to render during initial hydration"),f=!0,m=null):s===c&&(f=!0,m=n.route.hydrateFallbackElement||null)));let h=t.concat(i.slice(0,c+1)),g=()=>{let t;return t=d?p:f?m:n.route.Component?u.createElement(n.route.Component,null):n.route.element?n.route.element:e,u.createElement(ht,{match:n,routeContext:{outlet:e,matches:h,isDataRoute:r!=null},children:t})};return r&&(n.route.ErrorBoundary||n.route.errorElement||c===0)?u.createElement(ft,{location:r.location,revalidation:r.revalidation,component:p,error:d,children:g(),routeContext:{outlet:null,matches:h,isDataRoute:!0},onError:l}):g()},null)}function _t(e){return`${e} must be used within a data router.  See https://reactrouter.com/en/main/routers/picking-a-router.`}function vt(e){let t=u.useContext(F);return y(t,_t(e)),t}function yt(e){let t=u.useContext(ze);return y(t,_t(e)),t}function bt(e){let t=u.useContext(L);return y(t,_t(e)),t}function xt(e){let t=bt(e),n=t.matches[t.matches.length-1];return y(n.route.id,`${e} can only be used on routes that contain a unique "id"`),n.route.id}function St(){return xt(`useRouteId`)}function Ct(){let e=u.useContext(Ke),t=yt(`useRouteError`),n=xt(`useRouteError`);return e===void 0?t.errors?.[n]:e}function wt(){let{router:e}=vt(`useNavigate`),t=xt(`useNavigate`),n=u.useRef(!1);return tt(()=>{n.current=!0}),u.useCallback(async(r,i={})=>{b(n.current,et),n.current&&(typeof r==`number`?await e.navigate(r):await e.navigate(r,{fromRouteId:t,...i}))},[e,t])}var Tt={};function Et(e,t,n){!t&&!Tt[e]&&(Tt[e]=!0,b(!1,n))}u.memo(Dt);function Dt({routes:e,manifest:t,future:n,state:r,isStatic:i,onError:a}){return lt(e,void 0,{manifest:t,state:r,isStatic:i,onError:a,future:n})}function Ot({basename:e,children:t,initialEntries:n,initialIndex:r,useTransitions:i}){let a=u.useRef();a.current??=v({initialEntries:n,initialIndex:r,v5Compat:!0});let o=a.current,[s,c]=u.useState({action:o.action,location:o.location}),l=u.useCallback(e=>{i===!1?c(e):u.startTransition(()=>c(e))},[i]);return u.useLayoutEffect(()=>o.listen(l),[o,l]),u.createElement(jt,{basename:e,children:t,location:s.location,navigationType:s.action,navigator:o,useTransitions:i})}function kt({to:e,replace:t,state:n,relative:r}){y($e(),`<Navigate> may be used only in the context of a <Router> component.`);let{static:i,navigator:a}=u.useContext(I);b(!i,`<Navigate> must not be used on the initial render in a <StaticRouter>. This is a no-op, but you should modify your code so the <Navigate> is only ever rendered in response to some user interaction or state change.`);let{matches:o}=u.useContext(L),{pathname:s}=R(),c=nt(),l=we(e,Ce(o),s,r===`path`);ee(typeof e==`string`?e:C(e),a.createHref(l),E(a),`reject`);let d=JSON.stringify(l);return u.useEffect(()=>{c(JSON.parse(d),{replace:t,state:n,relative:r})},[c,d,r,t,n]),null}function At(e){return at(e.context)}function z(e){y(!1,`A <Route> is only ever to be used as the child of <Routes> element, never rendered directly. Please wrap your <Route> in a <Routes>.`)}function jt({basename:e=`/`,children:t=null,location:n,navigationType:r=`POP`,navigator:i,static:a=!1,useTransitions:o}){y(!$e(),`You cannot render a <Router> inside another <Router>. You should never have more than one in your app.`);let s=e.replace(/^\/*/,`/`),c=u.useMemo(()=>({basename:s,navigator:i,static:a,useTransitions:o,future:{}}),[s,i,a,o]);typeof n==`string`&&(n=w(n));let{pathname:l=`/`,search:d=``,hash:f=``,state:p=null,key:m=`default`,mask:h}=n,g=u.useMemo(()=>{let e=N(l,s);return e==null?null:{location:{pathname:e,search:d,hash:f,state:p,key:m,mask:h},navigationType:r}},[s,l,d,f,p,m,r,h]);return b(g!=null,`<Router basename="${s}"> is not able to match the URL "${l}${d}${f}" because it does not start with the basename, so the <Router> won't render anything.`),g==null?null:u.createElement(I.Provider,{value:c},u.createElement(Ge.Provider,{children:t,value:g}))}function Mt({children:e,location:t}){return ct(Nt(e),t)}u.Component;function Nt(e,t=[]){let n=[];return u.Children.forEach(e,(e,r)=>{if(!u.isValidElement(e))return;let i=[...t,r];if(e.type===u.Fragment){n.push.apply(n,Nt(e.props.children,i));return}y(e.type===z,`[${typeof e.type==`string`?e.type:e.type.name}] is not a <Route> component. All component children of <Routes> must be a <Route> or <React.Fragment>`),y(!e.props.index||!e.props.children,`An index route cannot have child routes.`);let a={id:e.props.id||i.join(`-`),caseSensitive:e.props.caseSensitive,element:e.props.element,Component:e.props.Component,index:e.props.index,path:e.props.path,middleware:e.props.middleware,loader:e.props.loader,action:e.props.action,hydrateFallbackElement:e.props.hydrateFallbackElement,HydrateFallback:e.props.HydrateFallback,errorElement:e.props.errorElement,ErrorBoundary:e.props.ErrorBoundary,hasErrorBoundary:e.props.hasErrorBoundary===!0||e.props.ErrorBoundary!=null||e.props.errorElement!=null,shouldRevalidate:e.props.shouldRevalidate,handle:e.props.handle,lazy:e.props.lazy};e.props.children&&(a.children=Nt(e.props.children,i)),n.push(a)}),n}var Pt=`get`,Ft=`application/x-www-form-urlencoded`;function It(e){return typeof HTMLElement<`u`&&e instanceof HTMLElement}function Lt(e){return It(e)&&e.tagName.toLowerCase()===`button`}function Rt(e){return It(e)&&e.tagName.toLowerCase()===`form`}function zt(e){return It(e)&&e.tagName.toLowerCase()===`input`}function Bt(e){return!!(e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)}function Vt(e,t){return e.button===0&&(!t||t===`_self`)&&!Bt(e)}function Ht(e=``){return new URLSearchParams(typeof e==`string`||Array.isArray(e)||e instanceof URLSearchParams?e:Object.keys(e).reduce((t,n)=>{let r=e[n];return t.concat(Array.isArray(r)?r.map(e=>[n,e]):[[n,r]])},[]))}function Ut(e,t){let n=Ht(e);return t&&t.forEach((e,r)=>{n.has(r)||t.getAll(r).forEach(e=>{n.append(r,e)})}),n}var Wt=null;function Gt(){if(Wt===null)try{new FormData(document.createElement(`form`),0),Wt=!1}catch{Wt=!0}return Wt}var Kt=new Set([`application/x-www-form-urlencoded`,`multipart/form-data`,`text/plain`]);function qt(e){return e!=null&&!Kt.has(e)?(b(!1,`"${e}" is not a valid \`encType\` for \`<Form>\`/\`<fetcher.Form>\` and will default to "${Ft}"`),null):e}function Jt(e,t){let n,r,i,a,o;if(Rt(e)){let o=e.getAttribute(`action`);r=o?N(o,t):null,n=e.getAttribute(`method`)||Pt,i=qt(e.getAttribute(`enctype`))||Ft,a=new FormData(e)}else if(Lt(e)||zt(e)&&(e.type===`submit`||e.type===`image`)){let o=e.form;if(o==null)throw Error(`Cannot submit a <button> or <input type="submit"> without a <form>`);let s=e.getAttribute(`formaction`)||o.getAttribute(`action`);if(r=s?N(s,t):null,n=e.getAttribute(`formmethod`)||o.getAttribute(`method`)||Pt,i=qt(e.getAttribute(`formenctype`))||qt(o.getAttribute(`enctype`))||Ft,a=new FormData(o,e),!Gt()){let{name:t,type:n,value:r}=e;if(n===`image`){let e=t?`${t}.`:``;a.append(`${e}x`,`0`),a.append(`${e}y`,`0`)}else t&&a.append(t,r)}}else if(It(e))throw Error(`Cannot submit element that is not <form>, <button>, or <input type="submit|image">`);else n=Pt,r=null,i=Ft,o=e;return a&&i===`text/plain`&&(o=a,a=void 0),{action:r,method:n.toLowerCase(),encType:i,formData:a,body:o}}Object.getOwnPropertyNames(Object.prototype).sort().join(`\0`);function Yt(e,t){if(e===!1||e==null)throw Error(t)}function Xt(e,t,n,r){let i=typeof e==`string`?new URL(e,typeof window>`u`?`server://singlefetch/`:window.location.origin):e;return i.pathname=n?i.pathname.endsWith(`/`)?`${i.pathname}_.${r}`:`${i.pathname}.${r}`:i.pathname===`/`?`_root.${r}`:t&&N(i.pathname,t)===`/`?`${Ee(t)}/_root.${r}`:`${Ee(i.pathname)}.${r}`,i}async function Zt(e,t){if(e.id in t)return t[e.id];try{let n=await import(e.module);return t[e.id]=n,n}catch(t){return console.error(`Error loading route module \`${e.module}\`, reloading page...`),console.error(t),window.__reactRouterContext&&window.__reactRouterContext.isSpaMode,window.location.reload(),new Promise(()=>{})}}function Qt(e){return e!=null&&typeof e.page==`string`}function $t(e){return e==null?!1:e.href==null?e.rel===`preload`&&typeof e.imageSrcSet==`string`&&typeof e.imageSizes==`string`:typeof e.rel==`string`&&typeof e.href==`string`}async function en(e,t,n){return on((await Promise.all(e.map(async e=>{let r=t.routes[e.route.id];if(r){let e=await Zt(r,n);return e.links?e.links():[]}return[]}))).flat(1).filter($t).filter(e=>e.rel===`stylesheet`||e.rel===`preload`).map(e=>e.rel===`stylesheet`?{...e,rel:`prefetch`,as:`style`}:{...e,rel:`prefetch`}))}function tn(e,t,n,r,i,a){let o=(e,t)=>!n[t]||e.route.id!==n[t].route.id,s=(e,t)=>n[t].pathname!==e.pathname||n[t].route.path?.endsWith(`*`)&&n[t].params[`*`]!==e.params[`*`];return a===`assets`?t.filter((e,t)=>o(e,t)||s(e,t)):a===`data`?t.filter((t,a)=>{let c=r.routes[t.route.id];if(!c||!c.hasLoader)return!1;if(o(t,a)||s(t,a))return!0;if(t.route.shouldRevalidate){let r=t.route.shouldRevalidate({currentUrl:new URL(i.pathname+i.search+i.hash,window.origin),currentParams:n[0]?.params||{},nextUrl:new URL(e,window.origin),nextParams:t.params,defaultShouldRevalidate:!0});if(typeof r==`boolean`)return r}return!0}):[]}function nn(e,t,{includeHydrateFallback:n}={}){return rn(e.map(e=>{let r=t.routes[e.route.id];if(!r)return[];let i=[r.module];return r.clientActionModule&&(i=i.concat(r.clientActionModule)),r.clientLoaderModule&&(i=i.concat(r.clientLoaderModule)),n&&r.hydrateFallbackModule&&(i=i.concat(r.hydrateFallbackModule)),r.imports&&(i=i.concat(r.imports)),i}).flat(1))}function rn(e){return[...new Set(e)]}function an(e){let t={},n=Object.keys(e).sort();for(let r of n)t[r]=e[r];return t}function on(e,t){let n=new Set,r=new Set(t);return e.reduce((e,i)=>{if(t&&!Qt(i)&&i.as===`script`&&i.href&&r.has(i.href))return e;let a=JSON.stringify(an(i));return n.has(a)||(n.add(a),e.push({key:a,link:i})),e},[])}function sn(){let e=u.useContext(F);return Yt(e,`You must render this element inside a <DataRouterContext.Provider> element`),e}function cn(){let e=u.useContext(ze);return Yt(e,`You must render this element inside a <DataRouterStateContext.Provider> element`),e}var ln=u.createContext(void 0);ln.displayName=`FrameworkContext`;function un(){let e=u.useContext(ln);return Yt(e,`You must render this element inside a <HydratedRouter> element`),e}function dn(e,t){let n=u.useContext(ln),[r,i]=u.useState(!1),[a,o]=u.useState(!1),{onFocus:s,onBlur:c,onMouseEnter:l,onMouseLeave:d,onTouchStart:f}=t,p=u.useRef(null);u.useEffect(()=>{if(e===`render`&&o(!0),e===`viewport`){let e=new IntersectionObserver(e=>{e.forEach(e=>{o(e.isIntersecting)})},{threshold:.5});return p.current&&e.observe(p.current),()=>{e.disconnect()}}},[e]),u.useEffect(()=>{if(r){let e=setTimeout(()=>{o(!0)},100);return()=>{clearTimeout(e)}}},[r]);let m=()=>{i(!0)},h=()=>{i(!1),o(!1)};return n?e===`intent`?[a,p,{onFocus:fn(s,m),onBlur:fn(c,h),onMouseEnter:fn(l,m),onMouseLeave:fn(d,h),onTouchStart:fn(f,m)}]:[a,p,{}]:[!1,p,{}]}function fn(e,t){return n=>{e&&e(n),n.defaultPrevented||t(n)}}function pn({page:e,...t}){let n=Ve(),{nonce:r}=un(),{router:i}=sn(),a=u.useMemo(()=>te(i.routes,e,i.basename),[i.routes,e,i.basename]);return a?(t.nonce==null&&r&&(t={...t,nonce:r}),n?u.createElement(hn,{page:e,matches:a,...t}):u.createElement(gn,{page:e,matches:a,...t})):null}function mn(e){let{manifest:t,routeModules:n}=un(),[r,i]=u.useState([]);return u.useEffect(()=>{let r=!1;return en(e,t,n).then(e=>{r||i(e)}),()=>{r=!0}},[e,t,n]),r}function hn({page:e,matches:t,...n}){let r=R(),{future:i}=un(),{basename:a}=sn(),o=u.useMemo(()=>{if(e===r.pathname+r.search+r.hash)return[];let n=Xt(e,a,i.v8_trailingSlashAwareDataRequests,`rsc`),o=!1,s=[];for(let e of t)typeof e.route.shouldRevalidate==`function`?o=!0:s.push(e.route.id);return o&&s.length>0&&n.searchParams.set(`_routes`,s.join(`,`)),[n.pathname+n.search]},[a,i.v8_trailingSlashAwareDataRequests,e,r,t]);return u.createElement(u.Fragment,null,o.map(e=>u.createElement(`link`,{key:e,rel:`prefetch`,as:`fetch`,href:e,...n})))}function gn({page:e,matches:t,...n}){let r=R(),{future:i,manifest:a,routeModules:o}=un(),{basename:s}=sn(),{loaderData:c,matches:l}=cn(),d=u.useMemo(()=>tn(e,t,l,a,r,`data`),[e,t,l,a,r]),f=u.useMemo(()=>tn(e,t,l,a,r,`assets`),[e,t,l,a,r]),p=u.useMemo(()=>{if(e===r.pathname+r.search+r.hash)return[];let n=new Set,l=!1;if(t.forEach(e=>{let t=a.routes[e.route.id];t&&t.hasLoader&&(!d.some(t=>t.route.id===e.route.id)&&e.route.id in c&&o[e.route.id]?.shouldRevalidate||t.hasClientLoader?l=!0:n.add(e.route.id))}),n.size===0)return[];let u=Xt(e,s,i.v8_trailingSlashAwareDataRequests,`data`);return l&&n.size>0&&u.searchParams.set(`_routes`,t.filter(e=>n.has(e.route.id)).map(e=>e.route.id).join(`,`)),[u.pathname+u.search]},[s,i.v8_trailingSlashAwareDataRequests,c,r,a,d,t,e,o]),m=u.useMemo(()=>nn(f,a),[f,a]),h=mn(f);return u.createElement(u.Fragment,null,p.map(e=>u.createElement(`link`,{key:e,rel:`prefetch`,as:`fetch`,href:e,...n})),m.map(e=>u.createElement(`link`,{key:e,rel:`modulepreload`,href:e,...n})),h.map(({key:e,link:t})=>u.createElement(`link`,{key:e,nonce:n.nonce,...t,crossOrigin:t.crossOrigin??n.crossOrigin})))}function _n(...e){return t=>{e.forEach(e=>{typeof e==`function`?e(t):e!=null&&(e.current=t)})}}u.Component;var vn=typeof window<`u`&&window.document!==void 0&&window.document.createElement!==void 0;try{vn&&(window.__reactRouterVersion=`7.18.7`)}catch{}var B=u.forwardRef(function({onClick:e,discover:t=`render`,prefetch:n=`none`,relative:r,reloadDocument:i,replace:a,mask:o,state:s,target:c,to:l,preventScrollReset:d,viewTransition:f,defaultShouldRevalidate:p,...h},g){let{basename:_,navigator:v,useTransitions:y}=u.useContext(I),b=typeof l==`string`&&m.test(l),x=Pe(l,_);l=x.to;let S=Qe(l,{relative:r}),C=R(),w=null;if(o){let e=we(o,[],C.mask?C.mask.pathname:`/`,!0);_!==`/`&&(e.pathname=e.pathname===`/`?_:P([_,e.pathname])),w=v.createHref(e)}let[T,E,D]=dn(n,h),O=Cn(l,{replace:a,mask:o,state:s,target:c,preventScrollReset:d,relative:r,viewTransition:f,defaultShouldRevalidate:p,useTransitions:y});function ee(t){e&&e(t),t.defaultPrevented||O(t)}let te=!(x.isExternal||i),ne=(te?w:void 0)||x.absoluteURL||S;k(ne);let A=u.createElement(`a`,{...h,...D,href:ne,onClick:te?ee:e,ref:_n(g,E),target:c,"data-discover":!b&&t===`render`?`true`:void 0});return T&&!b?u.createElement(u.Fragment,null,A,u.createElement(pn,{page:S})):A});B.displayName=`Link`;var yn=u.forwardRef(function({"aria-current":e=`page`,caseSensitive:t=!1,className:n=``,end:r=!1,style:i,to:a,viewTransition:o,children:s,...c},l){let d=st(a,{relative:c.relative}),f=R(),p=u.useContext(ze),{navigator:m,basename:h}=u.useContext(I),g=p!=null&&kn(d)&&o===!0,_=m.encodeLocation?m.encodeLocation(d).pathname:d.pathname,v=f.pathname,y=p&&p.navigation&&p.navigation.location?p.navigation.location.pathname:null;t||(v=v.toLowerCase(),y=y?y.toLowerCase():null,_=_.toLowerCase()),y&&h&&(y=N(y,h)||y);let b=_!==`/`&&_.endsWith(`/`)?_.length-1:_.length,x=v===_||!r&&v.startsWith(_)&&v.charAt(b)===`/`,S=y!=null&&(y===_||!r&&y.startsWith(_)&&y.charAt(_.length)===`/`),C={isActive:x,isPending:S,isTransitioning:g},w=x?e:void 0,T;T=typeof n==`function`?n(C):[n,x?`active`:null,S?`pending`:null,g?`transitioning`:null].filter(Boolean).join(` `);let E=typeof i==`function`?i(C):i;return u.createElement(B,{...c,"aria-current":w,className:T,ref:l,style:E,to:a,viewTransition:o},typeof s==`function`?s(C):s)});yn.displayName=`NavLink`;var bn=u.forwardRef(({discover:e=`render`,fetcherKey:t,navigate:n,reloadDocument:r,replace:i,state:a,method:o=Pt,action:s,onSubmit:c,relative:l,preventScrollReset:d,viewTransition:f,defaultShouldRevalidate:p,...h},g)=>{let{useTransitions:_}=u.useContext(I),v=Dn(),y=On(s,{relative:l}),b=o.toLowerCase()===`get`?`get`:`post`,x=typeof s==`string`&&m.test(s);return u.createElement(`form`,{ref:g,method:b,action:y,onSubmit:r?c:e=>{if(c&&c(e),e.defaultPrevented)return;e.preventDefault();let r=e.nativeEvent.submitter,s=r?.getAttribute(`formmethod`)||o,m=()=>v(r||e.currentTarget,{fetcherKey:t,method:s,navigate:n,replace:i,state:a,relative:l,preventScrollReset:d,viewTransition:f,defaultShouldRevalidate:p});_&&n!==!1?u.startTransition(()=>m()):m()},...h,"data-discover":!x&&e===`render`?`true`:void 0})});bn.displayName=`Form`;function xn(e){return`${e} must be used within a data router.  See https://reactrouter.com/en/main/routers/picking-a-router.`}function Sn(e){let t=u.useContext(F);return y(t,xn(e)),t}function Cn(e,{target:t,replace:n,mask:r,state:i,preventScrollReset:a,relative:o,viewTransition:s,defaultShouldRevalidate:c,useTransitions:l}={}){let d=nt(),f=R(),p=st(e,{relative:o});return u.useCallback(m=>{if(Vt(m,t)){m.preventDefault();let t=n===void 0?C(f)===C(p):n,h=()=>d(e,{replace:t,mask:r,state:i,preventScrollReset:a,relative:o,viewTransition:s,defaultShouldRevalidate:c});l?u.startTransition(()=>h()):h()}},[f,d,p,n,r,i,t,e,a,o,s,c,l])}function wn(e){b(typeof URLSearchParams<`u`,"You cannot use the `useSearchParams` hook in a browser that does not support the URLSearchParams API. If you need to support Internet Explorer 11, we recommend you load a polyfill such as https://github.com/ungap/url-search-params.");let t=u.useRef(Ht(e)),n=u.useRef(!1),r=R(),i=u.useMemo(()=>Ut(r.search,n.current?null:t.current),[r.search]),a=nt();return[i,u.useCallback((e,t)=>{let r=Ht(typeof e==`function`?e(new URLSearchParams(i)):e);n.current=!0,a(`?`+r,t)},[a,i])]}var Tn=0,En=()=>`__${String(++Tn)}__`;function Dn(){let{router:e}=Sn(`useSubmit`),{basename:t}=u.useContext(I),n=St(),r=e.fetch,i=e.navigate;return u.useCallback(async(e,a={})=>{let{action:o,method:s,encType:c,formData:l,body:u}=Jt(e,t);if(a.navigate===!1){let e=a.fetcherKey||En();await r(e,n,a.action||o,{defaultShouldRevalidate:a.defaultShouldRevalidate,preventScrollReset:a.preventScrollReset,formData:l,body:u,formMethod:a.method||s,formEncType:a.encType||c,flushSync:a.flushSync})}else await i(a.action||o,{defaultShouldRevalidate:a.defaultShouldRevalidate,preventScrollReset:a.preventScrollReset,formData:l,body:u,formMethod:a.method||s,formEncType:a.encType||c,replace:a.replace,state:a.state,fromRouteId:n,flushSync:a.flushSync,viewTransition:a.viewTransition})},[r,i,t,n])}function On(e,{relative:t}={}){let{basename:n}=u.useContext(I),r=u.useContext(L);y(r,`useFormAction must be used inside a RouteContext`);let[i]=r.matches.slice(-1),a={...st(e||`.`,{relative:t})},o=R();if(e==null){a.search=o.search;let e=new URLSearchParams(a.search),t=e.getAll(`index`);if(t.some(e=>e===``)){e.delete(`index`),t.filter(e=>e).forEach(t=>e.append(`index`,t));let n=e.toString();a.search=n?`?${n}`:``}}(!e||e===`.`)&&i.route.index&&(a.search=a.search?a.search.replace(/^\?/,`?index&`):`?index`),n!==`/`&&(a.pathname=a.pathname===`/`?n:P([n,a.pathname]));let s=C(a);return k(s),s}function kn(e,{relative:t}={}){let n=u.useContext(He);y(n!=null,"`useViewTransitionState` must be used within `react-router-dom`'s `RouterProvider`.  Did you accidentally import `RouterProvider` from `react-router`?");let{basename:r}=Sn(`useViewTransitionState`),i=st(e,{relative:t});if(!n.isTransitioning)return!1;let a=N(n.currentLocation.pathname,r)||n.currentLocation.pathname,o=N(n.nextLocation.pathname,r)||n.nextLocation.pathname;return ge(i.pathname,o)!=null||ge(i.pathname,a)!=null}var An=new Set([`offline`,`timeout`,`rate_limited`,`server`]),V=class extends Error{code;hint;serverCode;details;retryable;constructor(e){super(e.message,{cause:e.cause}),this.name=`ToolError`,this.code=e.code,this.hint=e.hint,this.serverCode=e.serverCode,this.details=e.details,this.retryable=An.has(e.code)}};function jn(e){return e instanceof V}function Mn(e){return jn(e)&&e.code===`offline`}function Nn(e){return jn(e)?e:e instanceof Error?new V({code:`unknown`,message:e.message,cause:e}):new V({code:`unknown`,message:String(e)})}function Pn(e){let t=Nn(e);return t.hint?t.message+` - `+t.hint:t.message}function Fn(e){switch(e){case`CARD_NOT_FOUND`:case`NOT_FOUND`:case`RELEASE_NOT_FOUND`:case`COMMENT_NOT_FOUND`:return`not_found`;case`FORBIDDEN`:case`UNAUTHORIZED`:case`NEEDS_OWNER_PERMISSION`:return`forbidden`;case`NEEDS_OWNER_INSTRUCTION`:return`needs_owner_instruction`;case`NEEDS_DECISION`:return`needs_decision`;case`VALIDATION`:case`INVALID_ARGUMENT`:case`BAD_REQUEST`:case`SETTING_UNKNOWN`:case`MOVE_REJECTED`:case`NEEDS_CONFIRM`:return`validation`;case`CONFLICT`:case`CONCURRENT_MODIFICATION`:case`RELEASE_BLOCKED`:case`RELEASE_NOT_LOCKED`:case`RELEASE_CHECKS_RED`:case`RELEASE_SCOPE_BUSY`:return`conflict`;case`RATE_LIMITED`:return`rate_limited`;case`INTERNAL`:case`SERVER_ERROR`:return`server`;default:return`unknown`}}function In(e){let t={};for(let[n,r]of Object.entries(e))r!==void 0&&(t[n]=r);return t}function H(e){return new V({code:Fn(e.code),message:e.message,hint:e.hint,serverCode:e.code,details:In(e)})}function Ln(e=`Нет связи с плагином оркестратора`,t){return new V({code:`offline`,message:e,cause:t})}function U(e){return new V({code:`malformed`,message:e})}var Rn=[`C1`,`C2`,`C3`,`C4`,`C5`],zn={C1:8,C2:12,C3:21,C4:30,C5:40},Bn={C1:`рутина`,C2:`локальная логика`,C3:`стыковка слоёв`,C4:`архитектура и нагрузка`,C5:`R&D: только декомпозиция`};function Vn(e){return typeof e==`string`&&Rn.includes(e)}function Hn(e,t=zn){return t[e]}function Un(e,t){return`~`+Hn(e,t)+` мин · `+Bn[e]}function Wn(e){return e.reduce((e,t)=>e+(Number.isFinite(t.count)?t.count:0),0)}function Gn(e){return Math.max(0,e.limit-e.inProgress)}function Kn(e,t=null){let n={childRows:{}};return e.estimate||(n.estimate=`Оценка обязательна: выбери C1-C5`),e.streams.find(e=>!Number.isInteger(e.count)||e.count<1)?n.streams=`Потоков в строке - целое ≥ 1`:t&&Wn(e.streams)>t.limit&&(n.streams=`Потоков `+Wn(e.streams)+` больше WIP `+t.limit+` (свободно `+Gn(t)+`)`),e.outcome!==`keep`&&(e.children.length||(n.children=`Добавь хотя бы одну дочернюю карточку`),e.children.forEach((e,t)=>{let r={};e.title.trim()||(r.title=`Заголовок обязателен`),e.note.trim()||(r.note=`Кратко - одной строкой`),Object.keys(r).length&&(n.childRows[t]=r)})),e.outcome===`keep`&&!e.reason?.trim()&&(n.reason=`Причина обязательна: почему карточка остаётся в Triage`),n}function qn(e){return!!(e.estimate||e.streams||e.children||e.reason)||Object.keys(e.childRows).length>0}function Jn(e){if(e.estimate)return e.estimate;if(e.streams)return e.streams;if(e.children)return e.children;let t=Object.values(e.childRows)[0];return t?.title?t.title:t?.note?t.note:e.reason?e.reason:`Разбор не принят: проверь поля`}function Yn(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Xn(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function Zn(e){if(!Yn(e))throw U(`Карточка Triage - не объект`);let t=e.id;if(typeof t!=`string`||!t)throw U(`У карточки Triage нет id`);return{id:t,title:typeof e.title==`string`?e.title:``,column:typeof e.column==`string`?e.column:`triage`,priority:typeof e.priority==`string`?e.priority:`P2`,size:Vn(e.size)?e.size:null,estimateMin:typeof e.estimateMin==`number`&&Number.isFinite(e.estimateMin)?e.estimateMin:null,reason:typeof e.reason==`string`&&e.reason?e.reason:null}}function Qn(e){if(!Yn(e))throw U(`Ответ card_triage_plan без WIP`);if(typeof e.limit!=`number`||!Number.isFinite(e.limit))throw U(`В WIP нет лимита`);return{limit:e.limit,inProgress:Xn(e.inProgress,0)}}function $n(e){if(!Yn(e))throw U(`Модель пула - не объект`);let t=e.id;if(typeof t!=`string`||!t)throw U(`У модели пула нет id`);return{id:t,label:typeof e.label==`string`?e.label:t,workers:Xn(e.workers,1),free:Xn(e.free,0)}}function er(e){if(!Array.isArray(e))throw U(`Ответ card_triage_plan без пула моделей`);return e.map($n)}function tr(e){let t={...zn};if(!Yn(e))return t;for(let n of Rn){let r=e[n];typeof r==`number`&&Number.isFinite(r)&&r>0&&(t[n]=r)}return t}function nr(e){if(e===void 0)return[];if(!Array.isArray(e))throw U(`Потоки разбора - не список`);return e.map((e,t)=>{if(!Yn(e))throw U(`Поток разбора - не объект`);let n=e.model;if(typeof n!=`string`||!n)throw U(`У потока нет модели`);return{id:typeof e.id==`string`&&e.id?e.id:`s`+(t+1),model:n,count:Xn(e.count,1)}})}function rr(e){if(e===void 0)return[];if(!Array.isArray(e))throw U(`Дочерние карточки разбора - не список`);return e.map(e=>{if(!Yn(e))throw U(`Дочерняя карточка разбора - не объект`);if(typeof e.title!=`string`)throw U(`У дочерней карточки разбора нет заголовка`);return{title:e.title,note:typeof e.note==`string`?e.note:``,estimate:Vn(e.estimate)?e.estimate:`C2`}})}function ir(e){let t=Zn(e.card),n=Qn(e.wip),r=er(e.models),i=tr(e.baseMinutes),a=Yn(e.draft)?e.draft:{};return{card:t,wip:n,models:r,baseMinutes:i,draft:{cardId:t.id,estimate:Vn(a.estimate)?a.estimate:t.size,streams:nr(a.streams),children:rr(a.children),rationale:typeof a.rationale==`string`?a.rationale:``}}}function ar(e){let t=e.cardId,n=e.outcome,r=e.column;if(typeof t!=`string`||!t)throw U(`Ответ card_triage_apply без cardId`);if(n!==`todo`&&n!==`keep`)throw U(`Ответ card_triage_apply без исхода`);if(r!==`todo`&&r!==`triage`)throw U(`Ответ card_triage_apply без колонки`);if(n===`todo`!=(r===`todo`))throw U(`Исход card_triage_apply не сходится с колонкой`);let i=e.event;if(typeof i!=`number`)throw U(`Ответ card_triage_apply без события`);return{cardId:t,outcome:n,column:r,estimateMin:Xn(e.estimateMin,0),commentId:typeof e.commentId==`string`?e.commentId:``,eventId:i,message:typeof e.message==`string`?e.message:``}}function or(e=hr()){return{async plan(t){let n=await e.call(`card_triage_plan`,{cardId:t});if(!n.ok)throw H(n);return ir(n)},async apply(t){let n=Kn(t,null);if(qn(n))throw new V({code:`validation`,message:Jn(n)});let r=await e.call(`card_triage_apply`,t);if(!r.ok)throw H(r);return ar(r)}}}function sr(e,t={}){return{id:e,title:`Карточка `+e,column:`triage`,priority:`P2`,size:null,estimateMin:null,reason:null,...t}}var cr=sr(`k5265`,{title:`Панель: Triage - разбор карточки`}),lr={limit:3,inProgress:1},ur=[{id:`savant`,label:`Savant 1.4`,workers:1,free:1},{id:`flash`,label:`Flash 4.1`,workers:2,free:1}];function dr(e){return JSON.parse(JSON.stringify(e))}function fr(e){return JSON.parse(JSON.stringify(e))}function pr(e={}){return{ok:!0,...e}}function mr(e,t,n){let r={ok:!1,code:e,message:t};return n&&(r.hint=n),r}function hr(e={}){let t=e.seed??{},n={cards:fr(t.cards??[cr]),wip:fr(t.wip??lr),models:fr(t.models??ur),baseMinutes:fr(t.baseMinutes??zn),applied:[],nextEvent:1,nextComment:1},r=new Map,i=[],a=e=>n.cards.find(t=>t.id===e),o={card_triage_plan:e=>{let t=a(e.cardId);return t?pr({card:dr(t),wip:dr(n.wip),models:dr(n.models),baseMinutes:dr(n.baseMinutes),draft:dr({cardId:t.id,estimate:t.size,streams:[],children:[],rationale:``})}):mr(`NOT_FOUND`,`Карточки `+e.cardId+` нет на доске`,`card_find покажет известные карточки`)},card_triage_apply:e=>{let t=a(e.cardId);if(!t)return mr(`NOT_FOUND`,`Карточки `+e.cardId+` нет на доске`,`card_find покажет известные карточки`);if(t.column!==`triage`)return mr(`CONFLICT`,`Карточка `+t.id+` уже не в Triage (`+t.column+`)`,`Разбор применяется к карточке в Triage`);let r=Kn(e,n.wip);if(qn(r))return mr(`VALIDATION`,Jn(r),`Поля разбора: оценка, потоки, дочерние`);let i=Hn(e.estimate,n.baseMinutes),o=n.nextEvent++,s=`c`+n.nextComment++;return n.applied.push(fr(e)),t.size=e.estimate,t.estimateMin=i,e.outcome===`todo`?(t.column=`todo`,t.reason=null,pr({cardId:t.id,outcome:`todo`,column:`todo`,estimateMin:i,commentId:s,event:o,message:`Разбор применён: `+t.id+` → Todo · `+e.estimate+` · ~`+i+` мин`})):(t.reason=e.reason?.trim()??``,pr({cardId:t.id,outcome:`keep`,column:`triage`,estimateMin:i,commentId:s,event:o,message:`Оставлено в Triage: `+t.id+` · причина записана`}))}};return{call:async(e,t)=>{i.push({name:e,args:t});let n=r.get(e)?.shift();if(n)throw n;return o[e](t)},calls(){return i},failNext(e,t){let n=r.get(e)??[];n.push(t),r.set(e,n)},snapshot(){return fr(n)}}}var gr={"01-shell.html":`/01-shell`,"02-board.html":`/02-board`,"02-board-dark.html":`/02-board-dark`,"03-card-drawer.html":`/03-card-drawer`,"03-card-drawer-dark.html":`/03-card-drawer-dark`,"04-metrics.html":`/04-metrics`,"05-journal.html":`/05-journal`,"06-settings.html":`/06-settings`,"06b-roles-soul.html":`/06b-roles-soul`,"06b-roles-soul-dark.html":`/06b-roles-soul-dark`,"06c-roles-history.html":`/06c-roles-history`,"06c-roles-history-dark.html":`/06c-roles-history-dark`,"07-sidebar.html":`/07-sidebar`,"08-notifications.html":`/08-notifications`,"09-epic-stack.html":`/09-epic-stack`,"10-states.html":`/10-states`,"11-new-card.html":`/11-new-card`,"12-tick-report.html":`/12-tick-report`,"13-model-wizard.html":`/13-model-wizard`,"index.html":`/`,"card.html":`/card`};function _r(e,t){if(!e)return t;let n=e;for(let[e,t]of Object.entries(gr))n=n.split(e).join(t);return n}function vr({href:e,type:t=`feat`,priority:n=`P2`,status:r=`waiting`,epic:i=``,epicRole:a=``,id:o,title:s,size:c=`C1`,reason:l=``,agent:u,time:f,unread:p=``,stack:m=``,onOpen:h,onDragStart:g,onDragEnd:_,dragging:v=!1}){return(0,d.jsxs)(`a`,{className:`task-card`+(v?` is-dragging`:``),href:_r(e,`/03-card-drawer`),draggable:!!g,onDragStart:g,onDragEnd:_,onClick:h?e=>{e.preventDefault(),h()}:void 0,"data-type":t,"data-priority":n,"data-status":r,"data-epic":i,"data-epic-role":a,"aria-label":`${o}: ${s}`,children:[(0,d.jsxs)(`span`,{className:`tc-layers`,"aria-hidden":`true`,children:[(0,d.jsx)(`i`,{className:`tc-layer l2`}),(0,d.jsx)(`i`,{className:`tc-layer l1`})]}),(0,d.jsxs)(`span`,{className:`task-card__surface`,children:[(0,d.jsxs)(`span`,{className:`tc-top`,children:[(0,d.jsx)(`span`,{className:`tc-id`,children:o}),(0,d.jsxs)(`span`,{className:`tc-crit`,children:[(0,d.jsx)(`i`,{className:`tc-crit-dot`,"aria-hidden":`true`}),n]}),(0,d.jsx)(`span`,{className:`tc-c`,children:c})]}),(0,d.jsx)(`span`,{className:`tc-title`,children:s}),(0,d.jsxs)(`span`,{className:`tc-meta`,children:[(0,d.jsx)(`i`,{className:`i status-i tc-status`,"data-status":r,role:`img`,"aria-label":`Статус: ${r}`,title:l||void 0}),(0,d.jsx)(`span`,{className:`tc-agent`,children:u}),(0,d.jsx)(`span`,{className:`tc-time`,children:f}),(0,d.jsx)(`span`,{className:`tc-unread`,children:p})]}),(0,d.jsxs)(`span`,{className:`tc-stack`,"aria-hidden":`true`,children:[(0,d.jsx)(`i`,{className:`tc-stack-layer a`}),(0,d.jsx)(`i`,{className:`tc-stack-layer b`}),(0,d.jsx)(`i`,{className:`tc-stack-layer c`}),(0,d.jsx)(`span`,{className:`tc-stack-n`,children:m})]})]})]})}var yr=[`feat`,`bug`,`process`,`ci`,`docs`,`tech`],br=[`P0`,`P1`,`P2`,`P3`],xr=[`C1`,`C2`,`C3`,`C4`,`C5`],Sr=[{id:`triage`,key:`triage`,title:`Triage`,wip:null},{id:`todo`,key:`todo`,title:`Todo`,wip:6},{id:`in_progress`,key:`inprogress`,title:`In Progress`,wip:3},{id:`review`,key:`review`,title:`Review`,wip:4},{id:`testing`,key:`testing`,title:`Testing`,wip:4},{id:`pre_release`,key:`prerelease`,title:`Pre-release`,wip:2},{id:`done`,key:`done`,title:`Done`,wip:20},{id:`archive`,key:`archive`,title:`Archive`,wip:null}],Cr=[`todo`,`in_progress`,`review`,`testing`,`pre_release`],wr={C1:8,C2:12,C3:21,C4:30,C5:40},Tr=[{id:`k4702`,columnId:`triage`,type:`bug`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-3o`,estimate:8,title:`Поиск: падает на пустом запросе`},{id:`k4705`,columnId:`triage`,type:`docs`,priority:`P3`,size:`C1`,status:`waiting`,agent:`lead`,estimate:5,title:`README: описать флоу карточки`},{id:`k4708`,columnId:`triage`,type:`bug`,priority:`P1`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:10,title:`Drawer не открывается на 1024 px`},{id:`k4710`,columnId:`triage`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-3o`,estimate:8,title:`Тултип: не показывать на тач`},{id:`k4712`,columnId:`triage`,type:`docs`,priority:`P3`,size:`C1`,status:`waiting`,agent:`lead`,estimate:6,title:`Журнал: примеры событий`},{id:`k4618`,columnId:`todo`,type:`feat`,priority:`P1`,size:`C5`,status:`suspended`,agent:`lead`,estimate:40,title:`EPIC: оркестратор как плагин`,epic:`mint`,epicRole:`parent`,release:`rel-17.12`,tags:[`ui`,`store`,`flow`]},{id:`k4688`,columnId:`todo`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:14,title:`Колонка Done: свёрнутый режим`,release:`rel-17.12`},{id:`k4709`,columnId:`todo`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:18,title:`Эпик: расписать срезы`,release:`rel-17.12`},{id:`k4687`,columnId:`in_progress`,type:`feat`,priority:`P1`,size:`C3`,status:`running`,agent:`coder-1m`,estimate:21,title:`Флоу + store: событие двигает карточку`,epic:`mint`,epicRole:`child`,unread:2,release:`rel-17.12`,tags:[`ui`,`store`,`flow`]},{id:`k4657`,columnId:`in_progress`,type:`process`,priority:`P0`,size:`C2`,status:`blocked`,agent:`coder-2j`,estimate:35,title:`Ретраи и сбои провайдера`,release:`rel-17.11`,reason:`blocked — 3 сбоя провайдера подряд`},{id:`k4691`,columnId:`in_progress`,type:`tech`,priority:`P2`,size:`C1`,status:`waiting`,agent:`coder-2l`,estimate:12,title:`Pool: убрать MAX_POOL`,epic:`mint`,epicRole:`child`,release:`rel-17.12`},{id:`k4694`,columnId:`review`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:18,title:`Тестовые фикстуры: 30 падений`,release:`rel-17.12`},{id:`k4696`,columnId:`review`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:9,title:`ADR: владелец стека эпика`,release:`rel-17.12`},{id:`k4692`,columnId:`review`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`coder-2l`,estimate:11,title:`ADR: пул и модели`,release:`rel-17.12`},{id:`k4697`,columnId:`testing`,type:`ci`,priority:`P1`,size:`C3`,status:`running`,agent:`coder-2l`,estimate:26,title:`E2E: сценарий эпика`,release:`rel-17.12`},{id:`k4698`,columnId:`testing`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:12,title:`Проверка ретраев на стенде`,release:`rel-17.12`},{id:`k4701`,columnId:`testing`,type:`ci`,priority:`P2`,size:`C2`,status:`running`,agent:`coder-2j`,estimate:19,title:`E2E: пустой Triage`,epic:`mint`,epicRole:`child`,release:`rel-17.12`},{id:`k4700`,columnId:`pre_release`,type:`feat`,priority:`P1`,size:`C4`,status:`done`,agent:`lead`,estimate:30,title:`Релиз 1.4: выкладка панели`,release:`rel-17.12`},{id:`k4690`,columnId:`done`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`lead`,estimate:10,title:`CI: зелёный прогон после мержа`},{id:`k4664`,columnId:`done`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:13,title:`Метрики: округление k`},{id:`k4576`,columnId:`done`,type:`process`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-3o`,estimate:8,title:`Скрипт: отчёт по итерациям`},{id:`k4644`,columnId:`done`,type:`docs`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:6,title:`README: быстрый старт`},{id:`k4638`,columnId:`done`,type:`feat`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:16,title:`Колонка Done: сворачивание`},{id:`k4627`,columnId:`done`,type:`process`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-3o`,estimate:5,title:`Скрипт: чек-лист релиза`},{id:`k4602`,columnId:`done`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:12,title:`CI: кэш для playwright`},{id:`k4596`,columnId:`done`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:14,title:`Поиск: пустой запрос`},{id:`k4589`,columnId:`done`,type:`feat`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:9,title:`Метрики: пустое состояние`},{id:`k4581`,columnId:`done`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`lead`,estimate:7,title:`ADR: пул и лимиты`},{id:`k4603`,columnId:`archive`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:9,title:`Поиск: регистр в запросе`},{id:`k4598`,columnId:`archive`,type:`feat`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:11,title:`Стрип Triage: подсветка`},{id:`k4591`,columnId:`archive`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`lead`,estimate:8,title:`ADR: хранение метрик`},{id:`k4587`,columnId:`archive`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:14,title:`CI: кэш зависимостей`},{id:`k4580`,columnId:`archive`,type:`process`,priority:`P1`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:12,title:`Пул: лимит на модель`},{id:`k4574`,columnId:`archive`,type:`bug`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-2j`,estimate:7,title:`Drawer: фокус на заголовке`},{id:`k4562`,columnId:`archive`,type:`feat`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-1m`,estimate:15,title:`Карточка: бейдж непрочитанных`},{id:`k4555`,columnId:`archive`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:10,title:`Журнал: фильтр по агенту`},{id:`k4549`,columnId:`archive`,type:`docs`,priority:`P3`,size:`C1`,status:`done`,agent:`lead`,estimate:6,title:`Runbook: откат релиза`},{id:`k4541`,columnId:`archive`,type:`ci`,priority:`P1`,size:`C3`,status:`done`,agent:`coder-3o`,estimate:20,title:`CI: matrix по Node`}],Er=[{id:``,label:`Канбан`,locked:!1,scope:0},{id:`rel-17.12`,label:`rel-17.12`,locked:!0,scope:6},{id:`rel-17.11`,label:`rel-17.11`,locked:!0,scope:9}],Dr={k4618:[{cardId:`k4687`,order:1},{cardId:`k4691`,order:2},{cardId:`k4701`,order:3}]},Or=[{id:`n1`,kind:`danger`,text:`CI на ПР красный — k4687`,time:`2 мин назад`,read:!1,cardId:`k4687`},{id:`n2`,kind:`warning`,text:`Нужно решение: k4618`,time:`9 мин назад`,read:!1,cardId:`k4618`},{id:`n3`,kind:`success`,text:`k4694 завершена`,time:`43 мин назад`,read:!1,cardId:`k4694`},{id:`n4`,kind:`accent`,text:`k4687 перешла в Review`,time:`1 ч назад`,read:!0,cardId:`k4687`},{id:`n5`,kind:`accent`,text:`Пул: Flash 4.1 освободился`,time:`2 ч назад`,read:!0}],kr={total:3,busy:2,models:[{name:`Flash`,label:`Flash 4.1`,count:2,busy:2},{name:`Savant`,label:`Savant 1.4`,count:1,busy:0}]},Ar=[`lead`,`coder-1m`,`coder-3o`,`coder-2l`,`coder-2j`,`coder-2u`,`coder-2p`,`coder-2q`];function jr(e){return`k`+(e.reduce((e,t)=>{let n=Number(String(t.id).replace(/^k/,``));return Number.isFinite(n)?Math.max(e,n):e},0)+1)}function Mr(){let e={};for(let t of Sr)e[t.id]=t.id===`done`||t.id===`archive`;return{cards:Tr,releases:Er,activeRelease:``,mode:`kanban`,intake:!0,manual:!1,stopped:!1,auto:{push:!0,merge:!0,retries:!0,failover:!1},search:``,typeFilter:null,collapsed:e,epicOpen:{},epicChildren:Dr,prerelease:{stage:`idle`,blocked:!1},drawerCardId:null,modal:null,confirm:null,toasts:[],nextToast:1,notifications:Or}}function W(e,t,n,r,i={}){let a={id:e.nextToast,kind:t,title:n,text:r,...i};return{...e,nextToast:e.nextToast+1,toasts:[...e.toasts,a].slice(-4)}}function Nr(e,t,n){return t.columnId===n?null:t.columnId===`archive`?{kind:`block`,text:`Из Archive карточку вернуть нельзя`}:n===`archive`&&t.columnId!==`done`?{kind:`block`,text:`Archive только из Done`}:!e.intake&&t.columnId===`triage`?{kind:`block`,text:`Приём из Triage закрыт`}:e.stopped&&n===`in_progress`?{kind:`block`,text:`Стоп включён: этапы не берут новые карточки`}:e.prerelease.blocked&&n===`pre_release`?{kind:`block`,text:`Мержи заблокированы: скоуп заморожен`}:e.activeRelease&&Cr.includes(n)&&t.release!==e.activeRelease?{kind:`block`,text:`Вне скоупа релиза `+e.activeRelease}:n===`done`?{kind:`confirm`,text:`manual_override: перенести `+t.id+` в Done?`}:null}function Pr(e,t,n,r){let i=e.cards.filter(e=>e.id!==t.id),a=i.filter(e=>e.columnId===n),o=r?a.findIndex(e=>e.id===r):-1,s=o>=0?o:a.length,c={...t,columnId:n},l=i.filter(e=>e.columnId!==n),u=[...a.slice(0,s),c,...a.slice(s)],d=Sr.flatMap(e=>e.id===n?u:l.filter(t=>t.columnId===e.id));return{...e,cards:d}}function Fr(e,t){switch(t.type){case`move-request`:{let n=e.cards.find(e=>e.id===t.cardId);if(!n)return e;let r=Nr(e,n,t.to);return r?.kind===`block`?W(e,`warning`,`Перенос заблокирован`,r.text):r?.kind===`confirm`?{...e,confirm:{kind:`move`,cardId:n.id,to:t.to,beforeId:t.beforeId}}:Pr(e,n,t.to,t.beforeId)}case`move`:{let n=e.cards.find(e=>e.id===t.cardId);return n?Pr(e,n,t.to,t.beforeId):e}case`add-card`:{let n=[...e.cards,t.card];if(!t.epicId)return W({...e,cards:n},`success`,`Карточка создана`,t.card.id+` · `+t.card.title);let r=e.epicChildren[t.epicId]??[],i={...e.epicChildren,[t.epicId]:[...r,{cardId:t.card.id,order:r.length+1}]};return W({...e,cards:n,epicChildren:i},`success`,`Дочерняя карточка создана`,t.card.id+` · ордер `+(r.length+1))}case`set-release`:return{...e,activeRelease:t.id,mode:t.id?`release`:`kanban`,prerelease:{...e.prerelease,stage:`idle`}};case`set-mode`:return{...e,mode:t.mode,activeRelease:t.mode===`kanban`?``:e.activeRelease};case`toggle-intake`:return W({...e,intake:!e.intake},`accent`,e.intake?`Приём из Triage закрыт`:`Приём из Triage открыт`);case`toggle-manual`:return W({...e,manual:!e.manual},`accent`,e.manual?`Ручной режим выключен`:`Ручной режим включён`,e.manual?void 0:`Релизные действия спросят подтверждение`);case`toggle-stop`:return W({...e,stopped:!e.stopped},e.stopped?`success`:`warning`,e.stopped?`Стоп снят`:`Стоп включён`,e.stopped?`Этапы снова берут карточки`:`Этапы не берут новые карточки`);case`toggle-auto`:{let n=!e.auto[t.key],r={push:`Авто-пуш`,merge:`Авто-мерж ПР`,retries:`Авто-ретраи`,failover:`Failover модели`};return W({...e,auto:{...e.auto,[t.key]:n}},`accent`,r[t.key],n?`включено`:`выключено`)}case`set-search`:return{...e,search:t.value};case`set-type-filter`:return{...e,typeFilter:t.value};case`toggle-column`:return{...e,collapsed:{...e.collapsed,[t.key]:!e.collapsed[t.key]}};case`toggle-epic`:return{...e,epicOpen:{...e.epicOpen,[t.cardId]:!e.epicOpen[t.cardId]}};case`reorder-epic`:{let n=e.epicChildren[t.epicId]??[],r=n.findIndex(e=>e.cardId===t.cardId),i=r+t.dir;if(r<0||i<0||i>=n.length)return e;let a=[...n];return[a[r],a[i]]=[a[i],a[r]],W({...e,epicChildren:{...e.epicChildren,[t.epicId]:a.map((e,t)=>({...e,order:t+1}))}},`success`,`Ордер эпика изменён`,t.cardId+` → позиция `+(i+1))}case`create-release`:return e.releases.some(e=>e.id===t.release.id&&e.id)?W(e,`warning`,`Релиз уже есть`,t.release.label):W({...e,releases:[...e.releases,t.release],activeRelease:t.activate?t.release.id:e.activeRelease,mode:t.activate?`release`:e.mode,prerelease:{stage:`idle`,blocked:!1}},`success`,`Релиз создан`,t.release.label+(t.release.locked?` · скоуп закреплён`:` · скоуп не закреплён`));case`pre-action`:{let t=e.releases.find(t=>t.id===e.activeRelease),n=e.prerelease;if(!t)return{...e,modal:{kind:`release`}};if(n.blocked)return W(e,`warning`,`Мержи заблокированы`,`Сними блокировку мержей`);if(!t.locked)return W(e,`warning`,`Скоуп не закреплён`,`Закрепи скоуп релиза, чтобы запустить проверки`);if(n.stage===`idle`)return W({...e,prerelease:{...n,stage:`checks-running`}},`accent`,`Проверки запущены`,`tests · guard · lint на релизной ветке`);if(n.stage===`checks-running`)return W(e,`accent`,`Проверки идут`,`Дождись результата`);if(n.stage===`checks-green`)return e.manual?{...e,confirm:{kind:`push`}}:W({...e,prerelease:{...n,stage:`pushed`}},`accent`,`Релиз залит`,t.label+` → origin`);if(n.stage===`pushed`)return W({...e,prerelease:{...n,stage:`pr`}},`accent`,`ПР создан`,`PR #42 · `+t.label+` → dev`);if(n.stage===`pr`){if(e.auto.merge)return W(e,`warning`,`Авто-мерж ПР включён`,`Выключи авто-мерж, чтобы смержить вручную`);let r=e.cards.map(e=>e.columnId===`pre_release`&&(!t.id||e.release===t.id)?{...e,columnId:`done`,status:`done`}:e);return W({...e,cards:r,prerelease:{...n,stage:`merged`}},`success`,`Релиз смержен`,`PR #42 merged · карточки → Done`)}return W(e,`success`,`Релиз уже смержен`,`Создай следующий релиз`)}case`checks-green`:return e.prerelease.stage===`checks-running`?W({...e,prerelease:{...e.prerelease,stage:`checks-green`}},`success`,`Проверки зелёные`,`tests 1200 passed / 0 failed · guard ok · lint ok`):e;case`toggle-merges`:{let t=!e.prerelease.blocked;return W({...e,prerelease:{...e.prerelease,blocked:t}},t?`warning`:`success`,t?`Мержи заблокированы`:`Мержи разблокированы`,t?`Скоуп релиза заморожен до снятия блокировки`:`Можно пушить и мержить релиз`)}case`open-card`:return{...e,drawerCardId:t.id};case`close-card`:return{...e,drawerCardId:null};case`open-modal`:return{...e,modal:t.modal};case`close-modal`:return{...e,modal:null};case`confirm-no`:return{...e,confirm:null};case`confirm-yes`:{let t=e.confirm;if(!t)return e;if(t.kind===`move`){let n=e.cards.find(e=>e.id===t.cardId);return W({...n?Pr(e,n,t.to,t.beforeId):e,confirm:null},`accent`,`Done подтверждён`,t.cardId+` · manual_override`)}let n=e.releases.find(t=>t.id===e.activeRelease);return W({...e,confirm:null,prerelease:{...e.prerelease,stage:`pushed`}},`accent`,`Релиз залит`,(n?.label??`release`)+` → origin (ручной режим подтверждён)`)}case`toast`:return W(e,t.kind,t.title,t.text,{cardId:t.cardId,actions:t.actions});case`dismiss-toast`:return{...e,toasts:e.toasts.filter(e=>e.id!==t.id)};case`read-notifications`:return{...e,notifications:e.notifications.map(e=>({...e,read:!0}))};case`read-notification`:return{...e,notifications:e.notifications.map(e=>e.id===t.id?{...e,read:!0}:e)};case`notify`:return{...e,notifications:[t.notification,...e.notifications].slice(0,50)};default:return e}}var Ir=(0,u.createContext)(null);function Lr({children:e}){let[t,n]=(0,u.useReducer)(Fr,void 0,Mr);(0,u.useEffect)(()=>{if(t.prerelease.stage!==`checks-running`)return;let e=window.setTimeout(()=>n({type:`checks-green`}),900);return()=>window.clearTimeout(e)},[t.prerelease.stage]);let r=(0,u.useMemo)(()=>({state:t,move:(e,t,r)=>n({type:`move-request`,cardId:e,to:t,beforeId:r}),addCard:(e,t)=>n({type:`add-card`,card:e,epicId:t}),setRelease:e=>n({type:`set-release`,id:e}),setMode:e=>n({type:`set-mode`,mode:e}),toggleIntake:()=>n({type:`toggle-intake`}),toggleManual:()=>n({type:`toggle-manual`}),toggleStop:()=>n({type:`toggle-stop`}),toggleAuto:e=>n({type:`toggle-auto`,key:e}),setSearch:e=>n({type:`set-search`,value:e}),setTypeFilter:e=>n({type:`set-type-filter`,value:e}),toggleColumn:e=>n({type:`toggle-column`,key:e}),toggleEpic:e=>n({type:`toggle-epic`,cardId:e}),reorderEpic:(e,t,r)=>n({type:`reorder-epic`,epicId:e,cardId:t,dir:r}),createRelease:(e,t)=>n({type:`create-release`,release:e,activate:t}),preAction:()=>n({type:`pre-action`}),toggleMerges:()=>n({type:`toggle-merges`}),openCard:e=>n({type:`open-card`,id:e}),closeCard:()=>n({type:`close-card`}),openNewCard:(e,t)=>n({type:`open-modal`,modal:{kind:`new-card`,columnId:e,epicId:t}}),openReleaseModal:()=>n({type:`open-modal`,modal:{kind:`release`}}),closeModal:()=>n({type:`close-modal`}),confirmYes:()=>n({type:`confirm-yes`}),confirmNo:()=>n({type:`confirm-no`}),toast:(e,t,r,i)=>n({type:`toast`,kind:e,title:t,text:r,...i}),dismissToast:e=>n({type:`dismiss-toast`,id:e}),readNotifications:()=>n({type:`read-notifications`}),readNotification:e=>n({type:`read-notification`,id:e}),notify:e=>n({type:`notify`,notification:e})}),[t]);return(0,d.jsx)(Ir.Provider,{value:r,children:e})}function G(){let e=(0,u.useContext)(Ir);if(!e)throw Error(`usePanel: компонент вне PanelProvider`);return e}function Rr(e,t,n){if(t===0)return{locked:!1};let r=e[t-1],i=n.find(e=>e.id===r.cardId);return i?i.columnId===`pre_release`||i.columnId===`done`?{locked:!1}:{locked:!0,reason:`Доступно после перехода `+r.cardId+` в Pre-release`}:{locked:!0,reason:`Предыдущей карточки нет на доске`}}function zr(e){return Sr.find(t=>t.id===e)?.title??e}function Br({card:e}){let{state:t,toggleEpic:n,reorderEpic:r,openCard:i,openNewCard:a}=G(),o=t.epicChildren[e.id]??[],s=!!t.epicOpen[e.id];return(0,d.jsxs)(`div`,{className:`d1-epic`+(s?` is-open is-opening`:``),children:[(0,d.jsx)(vr,{id:e.id,type:e.type,priority:e.priority,size:e.size,status:e.status,agent:e.agent,time:`~`+e.estimate+` мин`,title:e.title,epic:e.epic,epicRole:e.epicRole,stack:String(o.length),reason:e.reason,onOpen:()=>n(e.id)}),s?(0,d.jsx)(`div`,{className:`d1-epic-children`,children:(0,d.jsxs)(`div`,{className:`d1-epic-children-inner`,children:[o.map((n,a)=>{let s=t.cards.find(e=>e.id===n.cardId);if(!s)return null;let c=Rr(o,a,t.cards);return(0,d.jsxs)(`div`,{className:`d1-epic-child`+(c.locked?` is-locked`:``),children:[(0,d.jsx)(`span`,{className:`d1-order`+(c.locked?` is-locked`:``),"aria-hidden":`true`,children:c.locked?(0,d.jsx)(`i`,{className:`i i-lock`}):n.order}),(0,d.jsxs)(`div`,{className:`d1-epic-child-card`,role:`button`,tabIndex:0,onClick:()=>i(s.id),onKeyDown:e=>{(e.key===`Enter`||e.key===` `)&&(e.preventDefault(),i(s.id))},children:[(0,d.jsxs)(`div`,{className:`d1-child-top`,children:[(0,d.jsx)(`span`,{className:`tc-id`,children:s.id}),(0,d.jsx)(`i`,{className:`i status-i`,"data-status":s.status,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`d1-child-col`,children:zr(s.columnId)})]}),(0,d.jsx)(`span`,{className:`d1-child-title`,children:s.title}),c.locked?(0,d.jsx)(`span`,{className:`d1-lock`,title:c.reason,children:(0,d.jsx)(`i`,{className:`i i-lock`})}):null]}),(0,d.jsxs)(`div`,{className:`epic-order-actions`,children:[(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Поднять `+s.id+` в ордере`,disabled:a===0,onClick:()=>r(e.id,n.cardId,-1),children:(0,d.jsx)(`i`,{className:`i i-arrow-up`,"aria-hidden":`true`})}),(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Опустить `+s.id+` в ордере`,disabled:a===o.length-1,onClick:()=>r(e.id,n.cardId,1),children:(0,d.jsx)(`i`,{className:`i i-arrow-down`,"aria-hidden":`true`})})]})]},n.cardId)}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm epic-add`,type:`button`,onClick:()=>a(`todo`,e.id),children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Дочерняя карточка`]})]})}):null]})}function Vr(e,t,n,r,i){if(!t)return{label:`Создать релиз`,icon:`i-plus`,disabled:!1};if(r)return{label:`Мержи заблокированы`,icon:`i-lock`,disabled:!0,tip:`Сними блокировку мержей`};if(!n)return{label:`Проверить релиз`,icon:`i-check`,disabled:!0,tip:`Доступно после фиксации скоупа`};switch(e){case`idle`:return{label:`Проверить релиз`,icon:`i-check`,disabled:!1,tip:`tests · guard · lint на релизной ветке`};case`checks-running`:return{label:`Проверяю…`,icon:`i-clock`,disabled:!0,tip:`Проверки идут`};case`checks-green`:return{label:`Залить`,icon:`i-arrow-up`,disabled:!1,tip:`Пуш релизной ветки в origin`};case`pushed`:return{label:`Создать ПР`,icon:`i-link`,disabled:!1,tip:`ПР релизной ветки в dev`};case`pr`:return{label:`Смержить ПР`,icon:`i-check`,disabled:i,tip:i?`Авто-мерж включён`:`Слить ПР в dev`};case`merged`:return{label:`Релиз смержен`,icon:`i-check`,disabled:!0,tip:`Создай следующий релиз`};default:return{label:`Проверить релиз`,icon:`i-check`,disabled:!1}}}function Hr(){let{state:e,preAction:t,toggleMerges:n,openReleaseModal:r}=G(),i=e.releases.find(t=>t.id===e.activeRelease),a=Vr(e.prerelease.stage,!!i,!!i?.locked,e.prerelease.blocked,e.auto.merge);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`div`,{className:`d1-col-actions`,children:[(0,d.jsxs)(`button`,{className:`btn btn-sm `+(a.disabled?`btn-secondary`:`btn-primary`),type:`button`,onClick:t,disabled:a.disabled,title:a.tip,children:[(0,d.jsx)(`i`,{className:`i `+a.icon,"aria-hidden":`true`}),a.label]}),(0,d.jsx)(`button`,{className:`btn-icon tip`+(e.prerelease.blocked?` is-danger`:``),type:`button`,"aria-pressed":e.prerelease.blocked,"data-tip":e.prerelease.blocked?`Разблокировать мержи`:`Заблокировать мержи`,"aria-label":e.prerelease.blocked?`Разблокировать мержи`:`Заблокировать мержи`,onClick:n,children:(0,d.jsx)(`i`,{className:`i i-lock`,"aria-hidden":`true`})})]}),e.prerelease.blocked?(0,d.jsxs)(`div`,{className:`d1-frozen`,children:[(0,d.jsx)(`i`,{className:`i i-lock`,"aria-hidden":`true`}),`Скоуп заморожен: мержи заблокированы`]}):null,i?null:(0,d.jsx)(`div`,{className:`d1-col-actions`,children:(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:r,children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Создать релиз`]})})]})}function Ur({column:e,cards:t,dnd:n}){let{state:r,openCard:i,openNewCard:a}=G(),o=n.drop?.columnId===e.id;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`section`,{className:`column `+(e.id===`triage`?`col-triage`:`col-standard`),"data-col":e.key,"aria-label":e.title,children:[(0,d.jsxs)(`div`,{className:`col-head`,children:[(0,d.jsx)(`span`,{className:`col-name`,children:e.title}),(0,d.jsx)(`span`,{className:`count-chip`,children:t.length}),e.wip==null?null:(0,d.jsxs)(`span`,{className:`col-wip`,children:[t.length,` / `,e.wip]}),(0,d.jsx)(`button`,{className:`col-add`,type:`button`,onClick:()=>a(e.id),"aria-label":`Добавить карточку в `+e.title,children:(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`})}),(0,d.jsx)(`label`,{className:`col-fold`,htmlFor:`col-`+e.key,title:`Свернуть колонку `+e.title,"aria-label":`Свернуть колонку `+e.title,children:(0,d.jsx)(`i`,{className:`i i-chev-left`,"aria-hidden":`true`})})]}),e.id===`pre_release`?(0,d.jsx)(Hr,{}):null,(0,d.jsxs)(`div`,{className:`col-body`+(o?` is-drop`:``),onDragOver:t=>{t.preventDefault(),n.onColumnDragOver(e.id)},onDragLeave:t=>n.onColumnDragLeave(e.id,t),onDrop:t=>{t.preventDefault(),n.onColumnDrop(e.id)},children:[t.map(t=>(0,d.jsxs)(u.Fragment,{children:[o&&n.drop?.beforeId===t.id?(0,d.jsx)(`div`,{className:`d1-drop-line`}):null,(0,d.jsx)(`div`,{className:`board-card`,onDragOver:r=>{r.preventDefault(),r.stopPropagation(),n.onCardDragOver(e.id,t.id)},children:r.epicChildren[t.id]?(0,d.jsx)(Br,{card:t}):(0,d.jsx)(vr,{id:t.id,type:t.type,priority:t.priority,size:t.size,status:t.status,agent:t.agent,time:`~`+t.estimate+` мин`,title:t.title,epic:t.epic,epicRole:t.epicRole,reason:t.reason,unread:t.unread?t.unread+` непрочитанных`:``,onOpen:()=>i(t.id),onDragStart:n.onCardDragStart(t.id),onDragEnd:n.onCardDragEnd,dragging:n.draggingId===t.id})})]},t.id)),o&&n.drop?.beforeId===null?(0,d.jsx)(`div`,{className:`d1-drop-line`}):null]})]}),(0,d.jsxs)(`label`,{className:`col-collapsed`,"data-col":e.key,htmlFor:`col-`+e.key,title:`Развернуть колонку `+e.title,"aria-label":`Развернуть `+e.title+`, `+t.length+` карточек`,children:[(0,d.jsx)(`span`,{className:`col-collapsed-n`,children:t.length}),(0,d.jsx)(`span`,{className:`col-collapsed-label`,children:e.title}),(0,d.jsx)(`i`,{className:`i i-chev-right col-collapsed-chevron`,"aria-hidden":`true`})]})]})}var Wr=[{key:`push`,label:`Авто-пуш`},{key:`merge`,label:`Авто-мерж ПР`},{key:`retries`,label:`Авто-ретраи`},{key:`failover`,label:`Failover модели`}];function Gr(){let{state:e,setRelease:t,setMode:n,toggleIntake:r,toggleManual:i,toggleStop:a,toggleAuto:o,setSearch:s,setTypeFilter:c,openReleaseModal:l}=G(),f=(0,u.useRef)(null);return(0,d.jsxs)(`div`,{className:`toolbar`,children:[(0,d.jsxs)(`div`,{className:`toolbar-left`,children:[(0,d.jsxs)(`label`,{className:`lever release-lever`,children:[(0,d.jsx)(`span`,{className:`lever-label`,children:`Релиз`}),(0,d.jsxs)(`span`,{className:`select-wrap`,children:[(0,d.jsx)(`select`,{className:`select`,"aria-label":`Активный релиз`,value:e.activeRelease,onChange:e=>t(e.target.value),children:e.releases.map(e=>(0,d.jsx)(`option`,{value:e.id,children:e.label},e.id||`kanban`))}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`lever`,children:[(0,d.jsx)(`span`,{className:`lever-label`,children:`Режим`}),(0,d.jsxs)(`div`,{className:`seg`,role:`group`,"aria-label":`Режим работы`,children:[(0,d.jsx)(`button`,{type:`button`,className:e.mode===`kanban`?`is-active`:``,"aria-pressed":e.mode===`kanban`,onClick:()=>n(`kanban`),children:`Канбан`}),(0,d.jsx)(`button`,{type:`button`,className:e.mode===`release`?`is-active`:``,"aria-pressed":e.mode===`release`,onClick:()=>n(`release`),children:`Релиз`})]})]}),(0,d.jsxs)(`label`,{className:`switch`,children:[(0,d.jsx)(`input`,{type:`checkbox`,checked:e.intake,onChange:r,"aria-label":`Приём из Triage открыт`}),(0,d.jsx)(`span`,{className:`switch-track`}),(0,d.jsx)(`span`,{children:`Приём из Triage`})]}),(0,d.jsxs)(`label`,{className:`switch`,children:[(0,d.jsx)(`input`,{type:`checkbox`,checked:e.manual,onChange:i,"aria-label":`Ручной режим`}),(0,d.jsx)(`span`,{className:`switch-track`}),(0,d.jsx)(`span`,{children:`Ручной режим`})]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm stop-btn`+(e.stopped?` is-active`:``),type:`button`,"aria-pressed":e.stopped,title:`Этапы не берут новые карточки`,onClick:a,children:[(0,d.jsx)(`i`,{className:`i i-stop`,"aria-hidden":`true`}),`Стоп`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:l,children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Создать релиз`]})]}),(0,d.jsxs)(`div`,{className:`toolbar-right`,children:[Wr.map(t=>(0,d.jsxs)(`button`,{className:`tool-chip`+(e.auto[t.key]?` is-on`:``),type:`button`,"aria-pressed":e.auto[t.key],onClick:()=>o(t.key),children:[(0,d.jsx)(`span`,{className:`dot`}),t.label]},t.key)),(0,d.jsxs)(`div`,{className:`search toolbar-search`,children:[(0,d.jsx)(`i`,{className:`i i-search`,"aria-hidden":`true`}),(0,d.jsx)(`input`,{className:`input`,type:`search`,placeholder:`Поиск по id, тексту, агенту…`,"aria-label":`Поиск по карточкам`,value:e.search,onChange:e=>s(e.target.value)}),e.search?(0,d.jsx)(`button`,{className:`search-clear`,type:`button`,"aria-label":`Очистить поиск`,onClick:()=>s(``),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}):null]}),(0,d.jsxs)(`details`,{className:`filter-pop`,ref:f,children:[(0,d.jsxs)(`summary`,{className:`btn btn-secondary filter-btn`,children:[(0,d.jsx)(`i`,{className:`i i-filter`,"aria-hidden":`true`}),`Фильтры`,e.typeFilter?(0,d.jsx)(`span`,{className:`filter-count`,children:`1`}):null]}),(0,d.jsxs)(`div`,{className:`filter-panel`,role:`group`,"aria-label":`Фильтры доски`,children:[(0,d.jsxs)(`div`,{className:`filter-panel-head`,children:[(0,d.jsx)(`h2`,{className:`filter-panel-title`,children:`Фильтры`}),(0,d.jsxs)(`span`,{className:`filter-panel-note`,children:[`Активно: `,+!!e.typeFilter]})]}),(0,d.jsx)(`p`,{className:`filter-panel-hint`,children:`Показываются карточки, подходящие под все условия.`}),(0,d.jsx)(`div`,{className:`d1-filter-groups`,children:(0,d.jsxs)(`fieldset`,{className:`d1-filter-group`,children:[(0,d.jsx)(`legend`,{className:`field-label`,children:`Тип`}),(0,d.jsx)(`div`,{className:`d1-filter-opts`,children:yr.map(t=>(0,d.jsxs)(`label`,{className:`d1-opt`,children:[(0,d.jsx)(`input`,{className:`cb`,type:`checkbox`,checked:e.typeFilter===t,onChange:()=>c(e.typeFilter===t?null:t)}),(0,d.jsx)(`span`,{children:t})]},t))})]})}),(0,d.jsxs)(`div`,{className:`filter-panel-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>c(null),children:`Сбросить всё`}),(0,d.jsx)(`button`,{className:`btn btn-primary btn-sm`,type:`button`,onClick:()=>{f.current&&(f.current.open=!1)},children:`Применить`})]})]})]})]})]})}var Kr={"01-shell":{route:`/01-shell`,title:`Каркас панели · Оркестратор`,theme:`light`,state:``,html:`<div class="panel-full">
        <c-app-header active="board"></c-app-header>
    
        <main class="content-wrap">
          <section class="surface-panel frame-panel" aria-labelledby="frame-title">
            <div class="frame-head">
              <div>
                <span class="eyebrow">S1 · каркас панели</span>
                <h1 id="frame-title">Область контента</h1>
                <p>Шапка 56 px, табы по центру. Контент лежит на поверхности с радиусом 14 px и отступом 16 px от края панели — сюда подключается выбранная вкладка.</p>
              </div>
              <div class="frame-tags" aria-label="Параметры каркаса">
                <span class="tag">1440 × 900</span>
                <span class="tag">мин. 1024 × 720</span>
                <span class="tag">surface · 14</span>
              </div>
            </div>
    
            <div class="frame-slot">
              <span class="frame-slot-icon" aria-hidden="true"><i class="i i-layers"></i></span>
              <h2 class="frame-slot-title">Слот выбранной вкладки</h2>
              <p class="frame-slot-text">Доска, метрики, журнал и настройки открываются здесь. Под табами — общий контейнер, фон панели остаётся <span class="mono">bg</span>.</p>
            </div>
          </section>
        </main>
      </div>`,css:``},"02-board":{route:`/02-board`,title:`Доска · Оркестратор`,theme:`light`,state:``,html:`<div class="panel-full">
        <c-app-header active="board"></c-app-header>
    
        <main class="content-wrap">
          <section class="surface-panel board" aria-label="Доска оркестратора">
            <div class="toolbar">
              <div class="toolbar-left">
                <label class="lever release-lever">
                  <span class="lever-label">Релиз</span>
                  <span class="select-wrap">
                    <select class="select" aria-label="Активный релиз">
                      <option selected>rel-17.12</option>
                      <option>rel-17.05</option>
                      <option>Без релиза</option>
                    </select>
                    <i class="i i-chev-down" aria-hidden="true"></i>
                  </span>
                </label>
                <div class="lever">
                  <span class="lever-label">Режим</span>
                  <div class="seg" role="group" aria-label="Режим работы">
                    <button type="button" class="is-active" aria-pressed="true">Канбан</button>
                    <button type="button" aria-pressed="false">Релиз</button>
                  </div>
                </div>
                <label class="switch">
                  <input type="checkbox" checked aria-label="Приём из Triage открыт">
                  <span class="switch-track"></span>
                  <span>Приём из Triage</span>
                </label>
                <label class="switch">
                  <input type="checkbox" aria-label="Ручной режим">
                  <span class="switch-track"></span>
                  <span>Ручной режим</span>
                </label>
                <button class="btn btn-secondary btn-sm stop-btn is-active" type="button" aria-pressed="true" title="Этапы не берут новые карточки">
                  <i class="i i-stop" aria-hidden="true"></i>
                  Стоп
                </button>
              </div>
    
              <div class="toolbar-right">
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-пуш</button>
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-мерж ПР</button>
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-ретраи</button>
                <button class="tool-chip" type="button" aria-pressed="false"><span class="dot"></span>Failover модели</button>
    
                <div class="search toolbar-search">
                  <i class="i i-search" aria-hidden="true"></i>
                  <input class="input" type="search" placeholder="Поиск по id, тексту, агенту…" aria-label="Поиск по карточкам">
                  <button class="search-clear" type="button" aria-label="Очистить поиск"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <details class="filter-pop">
                  <summary class="btn btn-secondary filter-btn">
                    <i class="i i-filter" aria-hidden="true"></i>
                    Фильтры
                    <span class="filter-count">2</span>
                  </summary>
                  <div class="filter-panel" role="group" aria-label="Фильтры доски">
                    <div class="filter-panel-head">
                      <h2 class="filter-panel-title">Фильтры</h2>
                      <span class="filter-panel-note">Активно: 2</span>
                    </div>
                    <p class="filter-panel-hint">Показываются карточки, подходящие под все условия.</p>
                                    <div class="filter-grid">
                                      <div class="field">
                                        <label class="field-label" for="flt-column">Колонка</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-column">
                                            <option selected>Все</option>
                                            <option>Triage</option>
                                            <option>Todo</option>
                                            <option>In Progress</option>
                                            <option>Review</option>
                                            <option>Testing</option>
                                            <option>Pre-release</option>
                                            <option>Done</option>
                                            <option>Archive</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-status">Статус</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-status">
                                            <option selected>Любой</option>
                                            <option>running</option>
                                            <option>suspended</option>
                                            <option>blocked</option>
                                            <option>waiting</option>
                                            <option>done</option>
                                            <option>failed</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-type">Тип</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-type">
                                            <option selected>Все типы</option>
                                            <option>feat</option>
                                            <option>bug</option>
                                            <option>process</option>
                                            <option>ci</option>
                                            <option>docs</option>
                                            <option>tech</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-priority">Приоритет</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-priority">
                                            <option selected>Любой</option>
                                            <option>P0</option>
                                            <option>P1</option>
                                            <option>P2</option>
                                            <option>P3</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-complexity">Сложность</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-complexity">
                                            <option selected>Любая</option>
                                            <option>C1</option>
                                            <option>C2</option>
                                            <option>C3</option>
                                            <option>C4</option>
                                            <option>C5</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-agent">Агент</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-agent">
                                            <option selected>Все агенты</option>
                                            <option>lead</option>
                                            <option>coder-1m</option>
                                            <option>coder-3o</option>
                                            <option>coder-2l</option>
                                            <option>coder-2j</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-model">Модель</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-model">
                                            <option selected>Все модели</option>
                                            <option>DeepSeek Flash 4.1</option>
                                            <option>Savant 1.4</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-release">Релиз</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-release">
                                            <option>Все релизы</option>
                                            <option selected>rel-17.12</option>
                                            <option>rel-17.05</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-tag">Тег</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-tag">
                                            <option selected>Все теги</option>
                                            <option>ui</option>
                                            <option>store</option>
                                            <option>flow</option>
                                            <option>journal</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-parent">Родитель</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-parent">
                                            <option selected>Все</option>
                                            <option>k4618 · оркестратор как плагин</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field filter-field--wide">
                                        <span class="field-label" id="flt-period-label">Период</span>
                                        <div class="filter-range" role="group" aria-labelledby="flt-period-label">
                                          <input class="input" type="date" value="2026-12-11" aria-label="Период с">
                                          <span class="filter-range-sep">—</span>
                                          <input class="input" type="date" value="2026-12-17" aria-label="Период по">
                                        </div>
                                      </div>
                                    </div>
                                    <div class="filter-switches" aria-label="Дополнительные условия">
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Есть непрочитанные комментарии"><span class="switch-track"></span><span>Есть непрочитанные</span></label>
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Есть вложения"><span class="switch-track"></span><span>С вложениями</span></label>
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Дедлайн прошёл"><span class="switch-track"></span><span>Просрочено</span></label>
                    </div>
                    <div class="filter-panel-actions">
                      <button class="btn btn-secondary btn-sm" type="button">Сбросить всё</button>
                      <button class="btn btn-primary btn-sm" type="button">Применить</button>
                    </div>
                  </div>
                </details>
              </div>
            </div>
    
            <div class="scope-line" aria-label="Статус релиза">
              <span class="scope-dot" aria-hidden="true"></span>
              <span>rel-17.12</span><span class="sep">·</span>
              <span>скоуп не закреплён (в Pre-release 1/2)</span><span class="sep">·</span>
              <span>проверки не запускались</span>
            </div>
    
            <div class="filters-bar" aria-label="Активные фильтры">
              <span class="filter-chip">Релиз: rel-17.12 <button type="button" aria-label="Убрать фильтр «Релиз: rel-17.12»"><i class="i i-x" aria-hidden="true"></i></button></span>
              <span class="filter-chip">Период: 11.12–17.12 <button type="button" aria-label="Убрать фильтр «Период: 11.12–17.12»"><i class="i i-x" aria-hidden="true"></i></button></span>
              <button class="filter-reset" type="button">Сброс</button>
            </div>
    
            <div class="board-viewport">
            <div class="board-scroll" id="board-scroll" aria-label="Колонки доски, прокрутка по горизонтали">
                      <input class="col-toggle" type="checkbox" id="col-triage" aria-label="Показывать колонку Triage">
                      <input class="col-toggle" type="checkbox" id="col-todo" checked aria-label="Показывать колонку Todo">
                      <input class="col-toggle" type="checkbox" id="col-inprogress" checked aria-label="Показывать колонку In Progress">
                      <input class="col-toggle" type="checkbox" id="col-review" checked aria-label="Показывать колонку Review">
                      <input class="col-toggle" type="checkbox" id="col-testing" checked aria-label="Показывать колонку Testing">
                      <input class="col-toggle" type="checkbox" id="col-prerelease" checked aria-label="Показывать колонку Pre-release">
                      <input class="col-toggle" type="checkbox" id="col-done" aria-label="Показывать колонку Done">
                      <input class="col-toggle" type="checkbox" id="col-archive" aria-label="Показывать колонку Archive">
                      <div class="columns">
                        <section class="column col-triage" data-col="triage" aria-label="Triage">
                          <div class="col-head">
                            <span class="col-name">Triage</span>
                            <span class="count-chip">5</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Triage"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-triage" title="Свернуть колонку Triage" aria-label="Свернуть колонку Triage"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4702" type="bug" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Поиск: падает на пустом запросе"></c-task-card>
                            <c-task-card id="k4705" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~5 мин" title="README: описать флоу карточки"></c-task-card>
                            <c-task-card id="k4708" type="bug" priority="P1" size="C2" status="waiting" agent="coder-1m" time="~10 мин" title="Drawer не открывается на 1024 px"></c-task-card>
                            <c-task-card id="k4710" type="feat" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Тултип: не показывать на тач"></c-task-card>
                            <c-task-card id="k4712" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~6 мин" title="Журнал: примеры событий"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="triage" for="col-triage" title="Развернуть колонку Triage" aria-label="Развернуть Triage, 5 карточек">
                          <span class="col-collapsed-n">5</span>
                          <span class="col-collapsed-label">Triage</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="todo" aria-label="Todo">
                          <div class="col-head">
                            <span class="col-name">Todo</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 6</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Todo"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-todo" title="Свернуть колонку Todo" aria-label="Свернуть колонку Todo"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4618" type="feat" priority="P1" size="C5" status="suspended" agent="lead" time="~40 мин" reason="suspended — stop" epic="mint" stack="3" title="EPIC: оркестратор как плагин"></c-task-card>
                            <c-task-card id="k4688" type="feat" priority="P2" size="C2" status="waiting" agent="coder-1m" time="~14 мин" title="Колонка Done: свёрнутый режим"></c-task-card>
                            <c-task-card id="k4709" type="feat" priority="P2" size="C2" status="waiting" agent="coder-1m" time="~18 мин" title="Эпик: расписать срезы"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="todo" for="col-todo" title="Развернуть колонку Todo" aria-label="Развернуть Todo, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Todo</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="inprogress" aria-label="In Progress">
                          <div class="col-head">
                            <span class="col-name">In Progress</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 3</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в In Progress"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-inprogress" title="Свернуть колонку In Progress" aria-label="Свернуть колонку In Progress"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4687" type="feat" priority="P1" size="C3" status="running" agent="coder-1m" time="~21 мин" epic="mint" epicRole="child" unread="2 непрочитанных" title="Флоу + store: событие двигает карточку"></c-task-card>
                            <c-task-card id="k4657" type="process" priority="P0" size="C2" status="blocked" agent="coder-2j" time="~35 мин" reason="blocked — 3 сбоя провайдера подряд" title="Ретраи и сбои провайдера"></c-task-card>
                            <c-task-card id="k4691" type="tech" priority="P2" size="C1" status="waiting" agent="coder-2l" time="~12 мин" epic="mint" epicRole="child" title="Pool: убрать MAX_POOL"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="inprogress" for="col-inprogress" title="Развернуть колонку In Progress" aria-label="Развернуть In Progress, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">In Progress</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="review" aria-label="Review">
                          <div class="col-head">
                            <span class="col-name">Review</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 4</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Review"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-review" title="Свернуть колонку Review" aria-label="Свернуть колонку Review"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4694" type="process" priority="P2" size="C2" status="done" agent="coder-3o" time="~18 мин" title="Тестовые фикстуры: 30 падений"></c-task-card>
                            <c-task-card id="k4696" type="docs" priority="P2" size="C1" status="done" agent="coder-1m" time="~9 мин" title="ADR: владелец стека эпика"></c-task-card>
                            <c-task-card id="k4692" type="docs" priority="P2" size="C1" status="done" agent="coder-2l" time="~11 мин" title="ADR: пул и модели"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="review" for="col-review" title="Развернуть колонку Review" aria-label="Развернуть Review, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Review</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="testing" aria-label="Testing">
                          <div class="col-head">
                            <span class="col-name">Testing</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 4</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Testing"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-testing" title="Свернуть колонку Testing" aria-label="Свернуть колонку Testing"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4697" type="ci" priority="P1" size="C3" status="running" agent="coder-2l" time="~26 мин" title="E2E: сценарий эпика"></c-task-card>
                            <c-task-card id="k4698" type="process" priority="P2" size="C2" status="done" agent="coder-3o" time="~12 мин" title="Проверка ретраев на стенде"></c-task-card>
                            <c-task-card id="k4701" type="ci" priority="P2" size="C2" status="running" agent="coder-2j" time="~19 мин" epic="mint" epicRole="child" title="E2E: пустой Triage"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="testing" for="col-testing" title="Развернуть колонку Testing" aria-label="Развернуть Testing, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Testing</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="prerelease" aria-label="Pre-release">
                          <div class="col-head">
                            <span class="col-name">Pre-release</span>
                            <span class="count-chip">1</span>
                            <span class="col-wip">1 / 2</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Pre-release"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-prerelease" title="Свернуть колонку Pre-release" aria-label="Свернуть колонку Pre-release"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="pre-actions" role="group" aria-label="Действия релиза в Pre-release">
                            <button class="btn btn-secondary btn-sm" type="button" disabled title="Доступно после фиксации скоупа"><i class="i i-check" aria-hidden="true"></i>Проверить</button>
                            <button class="btn btn-secondary btn-sm" type="button" disabled title="Доступно после зелёных проверок"><i class="i i-arrow-up" aria-hidden="true"></i>Залить</button>
                            <button class="btn btn-secondary btn-sm" type="button" aria-pressed="false"><i class="i i-lock" aria-hidden="true"></i>Заблокировать мержи</button>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4700" type="feat" priority="P1" size="C4" status="done" agent="lead" time="~30 мин" title="Релиз 1.4: выкладка панели"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="prerelease" for="col-prerelease" title="Развернуть колонку Pre-release" aria-label="Развернуть Pre-release, 1 карточек">
                          <span class="col-collapsed-n">1</span>
                          <span class="col-collapsed-label">Pre-release</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="done" aria-label="Done">
                          <div class="col-head">
                            <span class="col-name">Done</span>
                            <span class="count-chip">10</span>
                            <span class="col-wip">10 / 20</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Done"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-done" title="Свернуть колонку Done" aria-label="Свернуть колонку Done"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4690" type="ci" priority="P2" size="C2" status="done" agent="lead" time="~10 мин" title="CI: зелёный прогон после мержа"></c-task-card>
                            <c-task-card id="k4664" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~13 мин" title="Метрики: округление k"></c-task-card>
                            <c-task-card id="k4576" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~8 мин" title="Скрипт: отчёт по итерациям"></c-task-card>
                            <c-task-card id="k4644" type="docs" priority="P3" size="C1" status="done" agent="coder-1m" time="~6 мин" title="README: быстрый старт"></c-task-card>
                            <c-task-card id="k4638" type="feat" priority="P2" size="C2" status="done" agent="coder-2l" time="~16 мин" title="Колонка Done: сворачивание"></c-task-card>
                            <c-task-card id="k4627" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~5 мин" title="Скрипт: чек-лист релиза"></c-task-card>
                            <c-task-card id="k4602" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~12 мин" title="CI: кэш для playwright"></c-task-card>
                            <c-task-card id="k4596" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~14 мин" title="Поиск: пустой запрос"></c-task-card>
                            <c-task-card id="k4589" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~9 мин" title="Метрики: пустое состояние"></c-task-card>
                            <c-task-card id="k4581" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~7 мин" title="ADR: пул и лимиты"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="done" for="col-done" title="Развернуть колонку Done" aria-label="Развернуть Done, 10 карточек">
                          <span class="col-collapsed-n">10</span>
                          <span class="col-collapsed-label">Done</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="archive" aria-label="Archive">
                          <div class="col-head">
                            <span class="col-name">Archive</span>
                            <span class="count-chip">14</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Archive"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-archive" title="Свернуть колонку Archive" aria-label="Свернуть колонку Archive"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card id="k4603" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~9 мин" title="Поиск: регистр в запросе"></c-task-card>
                            <c-task-card id="k4598" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~11 мин" title="Стрип Triage: подсветка"></c-task-card>
                            <c-task-card id="k4591" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~8 мин" title="ADR: хранение метрик"></c-task-card>
                            <c-task-card id="k4587" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~14 мин" title="CI: кэш зависимостей"></c-task-card>
                            <c-task-card id="k4580" type="process" priority="P1" size="C2" status="done" agent="coder-3o" time="~12 мин" title="Пул: лимит на модель"></c-task-card>
                            <c-task-card id="k4574" type="bug" priority="P3" size="C1" status="done" agent="coder-2j" time="~7 мин" title="Drawer: фокус на заголовке"></c-task-card>
                            <c-task-card id="k4562" type="feat" priority="P2" size="C2" status="done" agent="coder-1m" time="~15 мин" title="Карточка: бейдж непрочитанных"></c-task-card>
                            <c-task-card id="k4555" type="process" priority="P2" size="C2" status="done" agent="coder-2l" time="~10 мин" title="Журнал: фильтр по агенту"></c-task-card>
                            <c-task-card id="k4549" type="docs" priority="P3" size="C1" status="done" agent="lead" time="~6 мин" title="Runbook: откат релиза"></c-task-card>
                            <c-task-card id="k4541" type="ci" priority="P1" size="C3" status="done" agent="coder-3o" time="~20 мин" title="CI: matrix по Node"></c-task-card>
                            <c-task-card id="k4533" type="tech" priority="P2" size="C1" status="done" agent="coder-2j" time="~8 мин" title="Pool: убрать legacy-ключ"></c-task-card>
                            <c-task-card id="k4527" type="bug" priority="P2" size="C2" status="done" agent="coder-1m" time="~12 мин" title="Колонка: скролл на 1024"></c-task-card>
                            <c-task-card id="k4519" type="feat" priority="P3" size="C1" status="done" agent="coder-3o" time="~9 мин" title="Тост: закрытие по Esc"></c-task-card>
                            <c-task-card id="k4512" type="process" priority="P3" size="C1" status="done" agent="lead" time="~5 мин" title="Метрики: подпись доверия"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="archive" for="col-archive" title="Развернуть колонку Archive" aria-label="Развернуть Archive, 14 карточек">
                          <span class="col-collapsed-n">14</span>
                          <span class="col-collapsed-label">Archive</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
                      </div>
                    </div>
                    <button class="board-arrow board-arrow--prev" type="button" aria-label="Прокрутить доску влево" title="Влево" aria-controls="board-scroll" disabled><i class="i i-chev-left" aria-hidden="true"></i></button>
                    <button class="board-arrow board-arrow--next" type="button" aria-label="Прокрутить доску вправо" title="Вправо" aria-controls="board-scroll"><i class="i i-chev-right" aria-hidden="true"></i></button>
                  </div>
    
            <footer class="panel-footer">
              <div class="footer-meta">
                <span>карточек 42</span><span class="sep">·</span>
                <span>в работе 3</span><span class="sep">·</span>
                <span>пул 2/3</span><span class="sep">·</span>
                <span class="footer-guard"><i class="i i-shield" aria-hidden="true"></i>guard ok</span>
                <span class="sep footer-agents-sep">·</span>
                <span class="footer-agents">агенты: coder-1m идёт (edit, сейчас) · coder-2j висит 12 мин</span>
              </div>
              <a class="btn btn-secondary btn-sm" href="/12-tick-report">
                <i class="i i-activity" aria-hidden="true"></i>
                Отчёт тика
              </a>
            </footer>
          </section>
        </main>
      </div>`,css:``},"02-board-dark":{route:`/02-board-dark`,title:`Доска — тёмная тема · Оркестратор`,theme:`dark`,state:``,html:`<div class="panel-full">
        <c-app-header active="board"></c-app-header>
    
        <main class="content-wrap">
          <section class="surface-panel board" aria-label="Доска оркестратора">
            <div class="toolbar">
              <div class="toolbar-left">
                <label class="lever release-lever">
                  <span class="lever-label">Релиз</span>
                  <span class="select-wrap">
                    <select class="select" aria-label="Активный релиз">
                      <option selected>rel-17.12</option>
                      <option>rel-17.05</option>
                      <option>Без релиза</option>
                    </select>
                    <i class="i i-chev-down" aria-hidden="true"></i>
                  </span>
                </label>
                <div class="lever">
                  <span class="lever-label">Режим</span>
                  <div class="seg" role="group" aria-label="Режим работы">
                    <button type="button" class="is-active" aria-pressed="true">Канбан</button>
                    <button type="button" aria-pressed="false">Релиз</button>
                  </div>
                </div>
                <label class="switch">
                  <input type="checkbox" checked aria-label="Приём из Triage открыт">
                  <span class="switch-track"></span>
                  <span>Приём из Triage</span>
                </label>
                <label class="switch">
                  <input type="checkbox" aria-label="Ручной режим">
                  <span class="switch-track"></span>
                  <span>Ручной режим</span>
                </label>
                <button class="btn btn-secondary btn-sm stop-btn is-active" type="button" aria-pressed="true" title="Этапы не берут новые карточки">
                  <i class="i i-stop" aria-hidden="true"></i>
                  Стоп
                </button>
              </div>
    
              <div class="toolbar-right">
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-пуш</button>
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-мерж ПР</button>
                <button class="tool-chip is-on" type="button" aria-pressed="true"><span class="dot"></span>Авто-ретраи</button>
                <button class="tool-chip" type="button" aria-pressed="false"><span class="dot"></span>Failover модели</button>
    
                <div class="search toolbar-search">
                  <i class="i i-search" aria-hidden="true"></i>
                  <input class="input" type="search" placeholder="Поиск по id, тексту, агенту…" aria-label="Поиск по карточкам">
                  <button class="search-clear" type="button" aria-label="Очистить поиск"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <details class="filter-pop">
                  <summary class="btn btn-secondary filter-btn">
                    <i class="i i-filter" aria-hidden="true"></i>
                    Фильтры
                    <span class="filter-count">2</span>
                  </summary>
                  <div class="filter-panel" role="group" aria-label="Фильтры доски">
                    <div class="filter-panel-head">
                      <h2 class="filter-panel-title">Фильтры</h2>
                      <span class="filter-panel-note">Активно: 2</span>
                    </div>
                    <p class="filter-panel-hint">Показываются карточки, подходящие под все условия.</p>
                                    <div class="filter-grid">
                                      <div class="field">
                                        <label class="field-label" for="flt-column">Колонка</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-column">
                                            <option selected>Все</option>
                                            <option>Triage</option>
                                            <option>Todo</option>
                                            <option>In Progress</option>
                                            <option>Review</option>
                                            <option>Testing</option>
                                            <option>Pre-release</option>
                                            <option>Done</option>
                                            <option>Archive</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-status">Статус</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-status">
                                            <option selected>Любой</option>
                                            <option>running</option>
                                            <option>suspended</option>
                                            <option>blocked</option>
                                            <option>waiting</option>
                                            <option>done</option>
                                            <option>failed</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-type">Тип</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-type">
                                            <option selected>Все типы</option>
                                            <option>feat</option>
                                            <option>bug</option>
                                            <option>process</option>
                                            <option>ci</option>
                                            <option>docs</option>
                                            <option>tech</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-priority">Приоритет</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-priority">
                                            <option selected>Любой</option>
                                            <option>P0</option>
                                            <option>P1</option>
                                            <option>P2</option>
                                            <option>P3</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-complexity">Сложность</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-complexity">
                                            <option selected>Любая</option>
                                            <option>C1</option>
                                            <option>C2</option>
                                            <option>C3</option>
                                            <option>C4</option>
                                            <option>C5</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-agent">Агент</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-agent">
                                            <option selected>Все агенты</option>
                                            <option>lead</option>
                                            <option>coder-1m</option>
                                            <option>coder-3o</option>
                                            <option>coder-2l</option>
                                            <option>coder-2j</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-model">Модель</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-model">
                                            <option selected>Все модели</option>
                                            <option>DeepSeek Flash 4.1</option>
                                            <option>Savant 1.4</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-release">Релиз</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-release">
                                            <option>Все релизы</option>
                                            <option selected>rel-17.12</option>
                                            <option>rel-17.05</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-tag">Тег</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-tag">
                                            <option selected>Все теги</option>
                                            <option>ui</option>
                                            <option>store</option>
                                            <option>flow</option>
                                            <option>journal</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field">
                                        <label class="field-label" for="flt-parent">Родитель</label>
                                        <div class="select-wrap">
                                          <select class="select" id="flt-parent">
                                            <option selected>Все</option>
                                            <option>k4618 · оркестратор как плагин</option>
                                          </select>
                                          <i class="i i-chev-down" aria-hidden="true"></i>
                                        </div>
                                      </div>
                                      <div class="field filter-field--wide">
                                        <span class="field-label" id="flt-period-label">Период</span>
                                        <div class="filter-range" role="group" aria-labelledby="flt-period-label">
                                          <input class="input" type="date" value="2026-12-11" aria-label="Период с">
                                          <span class="filter-range-sep">—</span>
                                          <input class="input" type="date" value="2026-12-17" aria-label="Период по">
                                        </div>
                                      </div>
                                    </div>
                                    <div class="filter-switches" aria-label="Дополнительные условия">
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Есть непрочитанные комментарии"><span class="switch-track"></span><span>Есть непрочитанные</span></label>
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Есть вложения"><span class="switch-track"></span><span>С вложениями</span></label>
                      <label class="switch filter-switch"><input type="checkbox" aria-label="Дедлайн прошёл"><span class="switch-track"></span><span>Просрочено</span></label>
                    </div>
                    <div class="filter-panel-actions">
                      <button class="btn btn-secondary btn-sm" type="button">Сбросить всё</button>
                      <button class="btn btn-primary btn-sm" type="button">Применить</button>
                    </div>
                  </div>
                </details>
              </div>
            </div>
    
            <div class="scope-line" aria-label="Статус релиза">
              <span class="scope-dot" aria-hidden="true"></span>
              <span>rel-17.12</span><span class="sep">·</span>
              <span>скоуп не закреплён (в Pre-release 1/2)</span><span class="sep">·</span>
              <span>проверки не запускались</span>
            </div>
    
            <div class="filters-bar" aria-label="Активные фильтры">
              <span class="filter-chip">Релиз: rel-17.12 <button type="button" aria-label="Убрать фильтр «Релиз: rel-17.12»"><i class="i i-x" aria-hidden="true"></i></button></span>
              <span class="filter-chip">Период: 11.12–17.12 <button type="button" aria-label="Убрать фильтр «Период: 11.12–17.12»"><i class="i i-x" aria-hidden="true"></i></button></span>
              <button class="filter-reset" type="button">Сброс</button>
            </div>
    
            <div class="board-viewport">
            <div class="board-scroll" id="board-scroll" aria-label="Колонки доски, прокрутка по горизонтали">
                      <input class="col-toggle" type="checkbox" id="col-triage" aria-label="Показывать колонку Triage">
                      <input class="col-toggle" type="checkbox" id="col-todo" checked aria-label="Показывать колонку Todo">
                      <input class="col-toggle" type="checkbox" id="col-inprogress" checked aria-label="Показывать колонку In Progress">
                      <input class="col-toggle" type="checkbox" id="col-review" checked aria-label="Показывать колонку Review">
                      <input class="col-toggle" type="checkbox" id="col-testing" checked aria-label="Показывать колонку Testing">
                      <input class="col-toggle" type="checkbox" id="col-prerelease" checked aria-label="Показывать колонку Pre-release">
                      <input class="col-toggle" type="checkbox" id="col-done" aria-label="Показывать колонку Done">
                      <input class="col-toggle" type="checkbox" id="col-archive" aria-label="Показывать колонку Archive">
                      <div class="columns">
                        <section class="column col-triage" data-col="triage" aria-label="Triage">
                          <div class="col-head">
                            <span class="col-name">Triage</span>
                            <span class="count-chip">5</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Triage"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-triage" title="Свернуть колонку Triage" aria-label="Свернуть колонку Triage"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4702" type="bug" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Поиск: падает на пустом запросе"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4705" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~5 мин" title="README: описать флоу карточки"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4708" type="bug" priority="P1" size="C2" status="waiting" agent="coder-1m" time="~10 мин" title="Drawer не открывается на 1024 px"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4710" type="feat" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Тултип: не показывать на тач"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4712" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~6 мин" title="Журнал: примеры событий"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="triage" for="col-triage" title="Развернуть колонку Triage" aria-label="Развернуть Triage, 5 карточек">
                          <span class="col-collapsed-n">5</span>
                          <span class="col-collapsed-label">Triage</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="todo" aria-label="Todo">
                          <div class="col-head">
                            <span class="col-name">Todo</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 6</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Todo"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-todo" title="Свернуть колонку Todo" aria-label="Свернуть колонку Todo"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4618" type="feat" priority="P1" size="C5" status="suspended" agent="lead" time="~40 мин" reason="suspended — stop" epic="mint" stack="3" title="EPIC: оркестратор как плагин"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4688" type="feat" priority="P2" size="C2" status="waiting" agent="coder-1m" time="~14 мин" title="Колонка Done: свёрнутый режим"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4709" type="feat" priority="P2" size="C2" status="waiting" agent="coder-1m" time="~18 мин" title="Эпик: расписать срезы"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="todo" for="col-todo" title="Развернуть колонку Todo" aria-label="Развернуть Todo, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Todo</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="inprogress" aria-label="In Progress">
                          <div class="col-head">
                            <span class="col-name">In Progress</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 3</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в In Progress"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-inprogress" title="Свернуть колонку In Progress" aria-label="Свернуть колонку In Progress"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4687" type="feat" priority="P1" size="C3" status="running" agent="coder-1m" time="~21 мин" epic="mint" epicRole="child" unread="2 непрочитанных" title="Флоу + store: событие двигает карточку"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4657" type="process" priority="P0" size="C2" status="blocked" agent="coder-2j" time="~35 мин" reason="blocked — 3 сбоя провайдера подряд" title="Ретраи и сбои провайдера"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4691" type="tech" priority="P2" size="C1" status="waiting" agent="coder-2l" time="~12 мин" epic="mint" epicRole="child" title="Pool: убрать MAX_POOL"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="inprogress" for="col-inprogress" title="Развернуть колонку In Progress" aria-label="Развернуть In Progress, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">In Progress</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="review" aria-label="Review">
                          <div class="col-head">
                            <span class="col-name">Review</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 4</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Review"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-review" title="Свернуть колонку Review" aria-label="Свернуть колонку Review"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4694" type="process" priority="P2" size="C2" status="done" agent="coder-3o" time="~18 мин" title="Тестовые фикстуры: 30 падений"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4696" type="docs" priority="P2" size="C1" status="done" agent="coder-1m" time="~9 мин" title="ADR: владелец стека эпика"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4692" type="docs" priority="P2" size="C1" status="done" agent="coder-2l" time="~11 мин" title="ADR: пул и модели"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="review" for="col-review" title="Развернуть колонку Review" aria-label="Развернуть Review, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Review</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="testing" aria-label="Testing">
                          <div class="col-head">
                            <span class="col-name">Testing</span>
                            <span class="count-chip">3</span>
                            <span class="col-wip">3 / 4</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Testing"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-testing" title="Свернуть колонку Testing" aria-label="Свернуть колонку Testing"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4697" type="ci" priority="P1" size="C3" status="running" agent="coder-2l" time="~26 мин" title="E2E: сценарий эпика"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4698" type="process" priority="P2" size="C2" status="done" agent="coder-3o" time="~12 мин" title="Проверка ретраев на стенде"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4701" type="ci" priority="P2" size="C2" status="running" agent="coder-2j" time="~19 мин" epic="mint" epicRole="child" title="E2E: пустой Triage"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="testing" for="col-testing" title="Развернуть колонку Testing" aria-label="Развернуть Testing, 3 карточек">
                          <span class="col-collapsed-n">3</span>
                          <span class="col-collapsed-label">Testing</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="prerelease" aria-label="Pre-release">
                          <div class="col-head">
                            <span class="col-name">Pre-release</span>
                            <span class="count-chip">1</span>
                            <span class="col-wip">1 / 2</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Pre-release"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-prerelease" title="Свернуть колонку Pre-release" aria-label="Свернуть колонку Pre-release"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="pre-actions" role="group" aria-label="Действия релиза в Pre-release">
                            <button class="btn btn-secondary btn-sm" type="button" disabled title="Доступно после фиксации скоупа"><i class="i i-check" aria-hidden="true"></i>Проверить</button>
                            <button class="btn btn-secondary btn-sm" type="button" disabled title="Доступно после зелёных проверок"><i class="i i-arrow-up" aria-hidden="true"></i>Залить</button>
                            <button class="btn btn-secondary btn-sm" type="button" aria-pressed="false"><i class="i i-lock" aria-hidden="true"></i>Заблокировать мержи</button>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4700" type="feat" priority="P1" size="C4" status="done" agent="lead" time="~30 мин" title="Релиз 1.4: выкладка панели"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="prerelease" for="col-prerelease" title="Развернуть колонку Pre-release" aria-label="Развернуть Pre-release, 1 карточек">
                          <span class="col-collapsed-n">1</span>
                          <span class="col-collapsed-label">Pre-release</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="done" aria-label="Done">
                          <div class="col-head">
                            <span class="col-name">Done</span>
                            <span class="count-chip">10</span>
                            <span class="col-wip">10 / 20</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Done"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-done" title="Свернуть колонку Done" aria-label="Свернуть колонку Done"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4690" type="ci" priority="P2" size="C2" status="done" agent="lead" time="~10 мин" title="CI: зелёный прогон после мержа"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4664" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~13 мин" title="Метрики: округление k"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4576" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~8 мин" title="Скрипт: отчёт по итерациям"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4644" type="docs" priority="P3" size="C1" status="done" agent="coder-1m" time="~6 мин" title="README: быстрый старт"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4638" type="feat" priority="P2" size="C2" status="done" agent="coder-2l" time="~16 мин" title="Колонка Done: сворачивание"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4627" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~5 мин" title="Скрипт: чек-лист релиза"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4602" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~12 мин" title="CI: кэш для playwright"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4596" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~14 мин" title="Поиск: пустой запрос"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4589" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~9 мин" title="Метрики: пустое состояние"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4581" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~7 мин" title="ADR: пул и лимиты"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="done" for="col-done" title="Развернуть колонку Done" aria-label="Развернуть Done, 10 карточек">
                          <span class="col-collapsed-n">10</span>
                          <span class="col-collapsed-label">Done</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
            
                        <section class="column col-standard" data-col="archive" aria-label="Archive">
                          <div class="col-head">
                            <span class="col-name">Archive</span>
                            <span class="count-chip">14</span>
                            <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Archive"><i class="i i-plus" aria-hidden="true"></i></a>
                            <label class="col-fold" for="col-archive" title="Свернуть колонку Archive" aria-label="Свернуть колонку Archive"><i class="i i-chev-left" aria-hidden="true"></i></label>
                          </div>
                          <div class="col-body">
                            <c-task-card href="/03-card-drawer-dark" id="k4603" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~9 мин" title="Поиск: регистр в запросе"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4598" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~11 мин" title="Стрип Triage: подсветка"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4591" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~8 мин" title="ADR: хранение метрик"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4587" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~14 мин" title="CI: кэш зависимостей"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4580" type="process" priority="P1" size="C2" status="done" agent="coder-3o" time="~12 мин" title="Пул: лимит на модель"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4574" type="bug" priority="P3" size="C1" status="done" agent="coder-2j" time="~7 мин" title="Drawer: фокус на заголовке"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4562" type="feat" priority="P2" size="C2" status="done" agent="coder-1m" time="~15 мин" title="Карточка: бейдж непрочитанных"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4555" type="process" priority="P2" size="C2" status="done" agent="coder-2l" time="~10 мин" title="Журнал: фильтр по агенту"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4549" type="docs" priority="P3" size="C1" status="done" agent="lead" time="~6 мин" title="Runbook: откат релиза"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4541" type="ci" priority="P1" size="C3" status="done" agent="coder-3o" time="~20 мин" title="CI: matrix по Node"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4533" type="tech" priority="P2" size="C1" status="done" agent="coder-2j" time="~8 мин" title="Pool: убрать legacy-ключ"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4527" type="bug" priority="P2" size="C2" status="done" agent="coder-1m" time="~12 мин" title="Колонка: скролл на 1024"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4519" type="feat" priority="P3" size="C1" status="done" agent="coder-3o" time="~9 мин" title="Тост: закрытие по Esc"></c-task-card>
                            <c-task-card href="/03-card-drawer-dark" id="k4512" type="process" priority="P3" size="C1" status="done" agent="lead" time="~5 мин" title="Метрики: подпись доверия"></c-task-card>
                          </div>
                        </section>
                        <label class="col-collapsed" data-col="archive" for="col-archive" title="Развернуть колонку Archive" aria-label="Развернуть Archive, 14 карточек">
                          <span class="col-collapsed-n">14</span>
                          <span class="col-collapsed-label">Archive</span>
                          <i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i>
                        </label>
                      </div>
                    </div>
                    <button class="board-arrow board-arrow--prev" type="button" aria-label="Прокрутить доску влево" title="Влево" aria-controls="board-scroll" disabled><i class="i i-chev-left" aria-hidden="true"></i></button>
                    <button class="board-arrow board-arrow--next" type="button" aria-label="Прокрутить доску вправо" title="Вправо" aria-controls="board-scroll"><i class="i i-chev-right" aria-hidden="true"></i></button>
                  </div>
    
            <footer class="panel-footer">
              <div class="footer-meta">
                <span>карточек 42</span><span class="sep">·</span>
                <span>в работе 3</span><span class="sep">·</span>
                <span>пул 2/3</span><span class="sep">·</span>
                <span class="footer-guard"><i class="i i-shield" aria-hidden="true"></i>guard ok</span>
                <span class="sep footer-agents-sep">·</span>
                <span class="footer-agents">агенты: coder-1m идёт (edit, сейчас) · coder-2j висит 12 мин</span>
              </div>
              <a class="btn btn-secondary btn-sm" href="/12-tick-report">
                <i class="i i-activity" aria-hidden="true"></i>
                Отчёт тика
              </a>
            </footer>
          </section>
        </main>
      </div>`,css:``},"03-card-drawer":{route:`/03-card-drawer`,title:`Карточка k4687 · Оркестратор`,theme:`light`,state:`description`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под оверлеем" tabindex="-1"></iframe>
      </div>
    
      <div class="backdrop" aria-hidden="true"></div>
    
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div class="drawer-head">
          <a class="btn-icon drawer-close" href="/02-board" aria-label="Закрыть карточку" title="Есть несохранённые правки — при закрытии спросит подтверждение"><i class="i i-x" aria-hidden="true"></i></a>
    
          <div class="drawer-top">
            <span class="drawer-id">k4687</span>
            <span class="type-chip" data-type="feat">feat</span>
            <span class="crit"><i class="crit-dot" data-priority="P1" aria-hidden="true"></i>P1</span>
            <span class="c-badge">C3</span>
            <i class="i status-i status-i--lg" data-status="running" role="img" aria-label="Статус: running"></i>
          </div>
    
          <h1 class="drawer-title" id="drawer-title">Флоу + store: событие двигает карточку</h1>
    
          <div class="drawer-meta">
            <div class="meta-item">
              <span class="meta-label">Агент</span>
              <span class="meta-value meta-value--stack">
                <span class="agent-identity">
                  <span class="av-ring is-running" aria-hidden="true"><span class="av">1m</span></span>
                  <span class="truncate">coder-1m</span>
                </span>
                <span class="agent-live"><span class="agent-live-dot" aria-hidden="true"></span>running · edit · 12 мин назад</span>
              </span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Модель</span>
              <span class="meta-value">DeepSeek Flash 4.1</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Релиз</span>
              <span class="meta-value"><span class="mono">1.4.0</span></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Родитель</span>
              <span class="meta-value"><a class="link" href="/09-epic-stack"><span class="mono">k4618</span><span class="truncate"> · оркестратор как плагин</span></a></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Прогноз</span>
              <span class="meta-value">~21 мин <span class="muted">· k 10.2</span></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Дедлайн</span>
              <span class="meta-value"><time datetime="2026-12-19">19.12.2026</time></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Ссылки</span>
              <span class="meta-value meta-links">
                <a class="link" href="#commit"><i class="i i-commit" aria-hidden="true"></i><span class="mono">a1f3c2e</span></a>
                <a class="link" href="#pr"><i class="i i-link" aria-hidden="true"></i>ПР #4821</a>
              </span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Соседние</span>
              <span class="meta-value">
                <span class="nav-pair">
                  <span class="btn-icon is-disabled" role="img" title="Предыдущая карточка недоступна: не в Pre-release" aria-label="Предыдущая карточка недоступна"><i class="i i-lock" aria-hidden="true"></i></span>
                  <a class="btn-icon" href="?state=description" aria-label="Следующая карточка"><i class="i i-arrow-right" aria-hidden="true"></i></a>
                </span>
              </span>
            </div>
            <div class="meta-tags">
              <span class="meta-label">Теги</span>
              <span class="tag">ui</span>
              <span class="tag">store</span>
              <span class="tag">flow</span>
            </div>
          </div>
    
          <nav class="drawer-tabs" aria-label="Разделы карточки">
            <a class="drawer-tab" data-tab="description" href="?state=description">Описание<span class="tab-dirty" role="img" aria-label="Есть несохранённые правки"></span></a>
            <a class="drawer-tab" data-tab="comments" href="?state=comments">Комментарии</a>
            <a class="drawer-tab" data-tab="history" href="?state=history">История</a>
            <a class="drawer-tab" data-tab="attachments" href="?state=attachments">Вложения</a>
          </nav>
        </div>
    
        <div class="drawer-body">
          <section class="drawer-pane pane-description" aria-label="Описание">
            <div class="md-editor">
              <div class="md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
                <button class="md-btn" type="button" aria-label="Жирный">B</button>
                <button class="md-btn" type="button" aria-label="Курсив">I</button>
                <button class="md-btn" type="button" aria-label="Код">&lt;/&gt;</button>
                <button class="md-btn" type="button" aria-label="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                <button class="md-btn" type="button" aria-label="Ссылка"><i class="i i-link" aria-hidden="true"></i></button>
                <span class="md-hint">Markdown · 9 строк</span>
                <button class="md-reset" type="button"><i class="i i-refresh" aria-hidden="true"></i>Сбросить</button>
                <a class="btn btn-primary btn-sm md-save" href="?state=description"><i class="i i-check" aria-hidden="true"></i>Сохранить описание</a>
              </div>
              <textarea class="md-area" aria-label="Описание карточки" spellcheck="false">## Что меняем
    - \`card.moved\` двигает карточку между колонками
    - store сохраняет позицию после перезагрузки
    - зона DnD подсвечивается \`accent-soft\`
    
    ## Как проверить
    1. Перетащить k4687 из In Progress в Review
    2. Обновить панель — карточка на месте
    3. Вернуть карточку в In Progress, если статус не running</textarea>
            </div>
          </section>
    
          <section class="drawer-pane pane-comments" aria-label="Комментарии">
            <div class="comment-list">
              <article class="comment">
                <span class="av av--accent" aria-hidden="true">LD</span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">lead</span>
                    <span class="comment-time">41 мин назад</span>
                    <span class="comment-required">обязательный к прочтению</span>
                    <span class="comment-read">прочитано 3/3</span>
                  </div>
                  <p class="comment-text">DnD-подсветка зоны только <span class="code">accent-soft</span>, без изменения фона колонки. Проверить на 1024 px.</p>
                </div>
              </article>
    
              <article class="comment">
                <span class="av-ring is-running" aria-hidden="true"><span class="av">1m</span></span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">coder-1m</span>
                    <span class="comment-time">20 мин назад</span>
                  </div>
                  <p class="comment-text">Перенёс k4687 в Review. CI по ветке зелёный, t_code — 22 мин. Жду проверку на 1024 px.</p>
                </div>
              </article>
    
              <article class="comment">
                <span class="av av--accent" aria-hidden="true">LD</span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">lead</span>
                    <span class="comment-time">12 мин назад</span>
                    <span class="comment-required">обязательный к прочтению</span>
                    <span class="comment-read">прочитано 2/3</span>
                  </div>
                  <p class="comment-text">В Review не мержим до зелёного CI по main. Если найдёте расхождение с планом — верните карточку в In Progress.</p>
                </div>
              </article>
            </div>
    
            <div class="composer">
              <label class="composer-label" for="comment-new">Новый комментарий</label>
              <textarea class="composer-area" id="comment-new" placeholder="Написать комментарий…" maxlength="2000"></textarea>
              <div class="composer-row">
                <label class="switch">
                  <input type="checkbox" checked>
                  <span class="switch-track"></span>
                  <span>Требует прочтения</span>
                </label>
                <span class="composer-count">0/2000</span>
                <button class="btn btn-secondary btn-sm" type="button" disabled>Отправить</button>
              </div>
            </div>
          </section>
    
          <section class="drawer-pane pane-history" aria-label="История">
            <ol class="timeline">
              <li class="timeline-item t-ok">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-check"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">CI: прогон <span class="mono">#4821</span> зелёный · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:32 · ci</span>
                </div>
              </li>
              <li class="timeline-item t-ok">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-commit"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Коммит <span class="code">a1f3c2e</span> — «store: card.moved» · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:28 · coder-1m</span>
                </div>
              </li>
              <li class="timeline-item t-accent">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Переход Todo → In Progress · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:12 · lead</span>
                </div>
              </li>
              <li class="timeline-item">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-clock"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Замер t_code — 22 мин · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">13:55 · lead</span>
                </div>
              </li>
              <li class="timeline-item">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-play"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Агент coder-1m взял карточку</p>
                  <span class="timeline-time">13:40 · coder-1m</span>
                </div>
              </li>
              <li class="timeline-item t-accent">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-plus"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Карточка создана из эпика <a class="link" href="/09-epic-stack">k4618</a></p>
                  <span class="timeline-time">13:32 · lead</span>
                </div>
              </li>
            </ol>
          </section>
    
          <section class="drawer-pane pane-attachments" aria-label="Вложения">
            <div class="attach-filled">
              <div class="attach-head">
                <span class="attach-count">3 из 10 файлов</span>
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i> Добавить</button>
              </div>
    
              <div class="attach-grid">
                <div class="thumb" title="board.png · 248 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect width="96" height="16" fill="var(--surface)"/>
                    <rect x="6" y="5" width="20" height="6" rx="3" fill="var(--accent-soft)"/>
                    <rect x="36" y="6" width="10" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="6" width="10" height="4" rx="2" fill="var(--border)"/>
                    <rect x="6" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="11" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="11" y="36" width="15" height="17" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="11" y="58" width="15" height="14" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="12" y="38" width="3" height="13" rx="1.5" fill="var(--type-feat-strip)"/>
                    <rect x="36" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="41" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="41" y="36" width="15" height="19" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="42" y="38" width="3" height="15" rx="1.5" fill="var(--type-process-strip)"/>
                    <rect x="41" y="60" width="15" height="15" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="66" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="71" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="71" y="36" width="15" height="16" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="72" y="38" width="3" height="12" rx="1.5" fill="var(--type-ci-strip)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл board.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <div class="thumb" title="chart.png · 96 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect x="8" y="14" width="80" height="68" rx="6" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="14" y="22" width="26" height="4" rx="2" fill="var(--border)"/>
                    <path d="M14 62 L28 52 L40 57 L52 44 L64 48 L82 32" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                    <circle cx="82" cy="32" r="2.5" fill="var(--accent)"/>
                    <rect x="14" y="70" width="8" height="6" rx="2" fill="var(--accent-soft)"/>
                    <rect x="26" y="68" width="8" height="8" rx="2" fill="var(--accent-soft)"/>
                    <rect x="38" y="71" width="8" height="5" rx="2" fill="var(--accent-soft)"/>
                    <rect x="50" y="66" width="8" height="10" rx="2" fill="var(--accent-soft)"/>
                    <rect x="62" y="73" width="8" height="3" rx="1.5" fill="var(--accent-soft)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл chart.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <div class="thumb" title="drawer.png · 132 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect width="96" height="96" fill="var(--overlay)"/>
                    <path d="M44 0 H96 V96 H44 Z" fill="var(--surface)"/>
                    <rect x="50" y="10" width="30" height="5" rx="2.5" fill="var(--border)"/>
                    <rect x="50" y="21" width="40" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="50" y="31" width="38" height="18" rx="3" fill="var(--bg)"/>
                    <rect x="50" y="55" width="38" height="1" fill="var(--border)"/>
                    <rect x="50" y="62" width="30" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="70" width="24" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="82" width="16" height="7" rx="3" fill="var(--accent-soft)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл drawer.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
              </div>
    
              <div class="dropzone">
                <i class="i i-upload" aria-hidden="true"></i>
                <span><strong>Перетащи файлы сюда</strong> · или нажми «Добавить»</span>
              </div>
              <p class="attach-limit">до 10 файлов, 5 МБ каждый</p>
            </div>
    
            <div class="attach-empty">
              <i class="i i-upload" aria-hidden="true"></i>
              <p class="attach-empty-title">Картинок нет — перетащи сюда</p>
              <p class="attach-empty-text">PNG, JPG или SVG. Можно добавить до 10 файлов, 5 МБ каждый.</p>
              <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i> Добавить</button>
            </div>
          </section>
        </div>
    
        <footer class="drawer-foot">
          <div class="drawer-foot-group">
            <button class="btn btn-secondary" type="button"><i class="i i-arrow-left" aria-hidden="true"></i> Вернуть</button>
          </div>
          <div class="drawer-foot-group">
            <a class="btn btn-primary" href="/02-board"><i class="i i-check" aria-hidden="true"></i> Принять</a>
          </div>
        </footer>
      </aside>`,css:``},"03-card-drawer-dark":{route:`/03-card-drawer-dark`,title:`Карточка k4687 — тёмная тема · Оркестратор`,theme:`dark`,state:`description`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board-dark" title="Доска под оверлеем" tabindex="-1"></iframe>
      </div>
    
      <div class="backdrop" aria-hidden="true"></div>
    
      <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div class="drawer-head">
          <a class="btn-icon drawer-close" href="/02-board-dark" aria-label="Закрыть карточку" title="Есть несохранённые правки — при закрытии спросит подтверждение"><i class="i i-x" aria-hidden="true"></i></a>
    
          <div class="drawer-top">
            <span class="drawer-id">k4687</span>
            <span class="type-chip" data-type="feat">feat</span>
            <span class="crit"><i class="crit-dot" data-priority="P1" aria-hidden="true"></i>P1</span>
            <span class="c-badge">C3</span>
            <i class="i status-i status-i--lg" data-status="running" role="img" aria-label="Статус: running"></i>
          </div>
    
          <h1 class="drawer-title" id="drawer-title">Флоу + store: событие двигает карточку</h1>
    
          <div class="drawer-meta">
            <div class="meta-item">
              <span class="meta-label">Агент</span>
              <span class="meta-value meta-value--stack">
                <span class="agent-identity">
                  <span class="av-ring is-running" aria-hidden="true"><span class="av">1m</span></span>
                  <span class="truncate">coder-1m</span>
                </span>
                <span class="agent-live"><span class="agent-live-dot" aria-hidden="true"></span>running · edit · 12 мин назад</span>
              </span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Модель</span>
              <span class="meta-value">DeepSeek Flash 4.1</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Релиз</span>
              <span class="meta-value"><span class="mono">1.4.0</span></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Родитель</span>
              <span class="meta-value"><a class="link" href="/09-epic-stack"><span class="mono">k4618</span><span class="truncate"> · оркестратор как плагин</span></a></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Прогноз</span>
              <span class="meta-value">~21 мин <span class="muted">· k 10.2</span></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Дедлайн</span>
              <span class="meta-value"><time datetime="2026-12-19">19.12.2026</time></span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Ссылки</span>
              <span class="meta-value meta-links">
                <a class="link" href="#commit"><i class="i i-commit" aria-hidden="true"></i><span class="mono">a1f3c2e</span></a>
                <a class="link" href="#pr"><i class="i i-link" aria-hidden="true"></i>ПР #4821</a>
              </span>
            </div>
            <div class="meta-item">
              <span class="meta-label">Соседние</span>
              <span class="meta-value">
                <span class="nav-pair">
                  <span class="btn-icon is-disabled" role="img" title="Предыдущая карточка недоступна: не в Pre-release" aria-label="Предыдущая карточка недоступна"><i class="i i-lock" aria-hidden="true"></i></span>
                  <a class="btn-icon" href="?state=description" aria-label="Следующая карточка"><i class="i i-arrow-right" aria-hidden="true"></i></a>
                </span>
              </span>
            </div>
            <div class="meta-tags">
              <span class="meta-label">Теги</span>
              <span class="tag">ui</span>
              <span class="tag">store</span>
              <span class="tag">flow</span>
            </div>
          </div>
    
          <nav class="drawer-tabs" aria-label="Разделы карточки">
            <a class="drawer-tab" data-tab="description" href="?state=description">Описание<span class="tab-dirty" role="img" aria-label="Есть несохранённые правки"></span></a>
            <a class="drawer-tab" data-tab="comments" href="?state=comments">Комментарии</a>
            <a class="drawer-tab" data-tab="history" href="?state=history">История</a>
            <a class="drawer-tab" data-tab="attachments" href="?state=attachments">Вложения</a>
          </nav>
        </div>
    
        <div class="drawer-body">
          <section class="drawer-pane pane-description" aria-label="Описание">
            <div class="md-editor">
              <div class="md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
                <button class="md-btn" type="button" aria-label="Жирный">B</button>
                <button class="md-btn" type="button" aria-label="Курсив">I</button>
                <button class="md-btn" type="button" aria-label="Код">&lt;/&gt;</button>
                <button class="md-btn" type="button" aria-label="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                <button class="md-btn" type="button" aria-label="Ссылка"><i class="i i-link" aria-hidden="true"></i></button>
                <span class="md-hint">Markdown · 9 строк</span>
                <button class="md-reset" type="button"><i class="i i-refresh" aria-hidden="true"></i>Сбросить</button>
                <a class="btn btn-primary btn-sm md-save" href="?state=description"><i class="i i-check" aria-hidden="true"></i>Сохранить описание</a>
              </div>
              <textarea class="md-area" aria-label="Описание карточки" spellcheck="false">## Что меняем
    - \`card.moved\` двигает карточку между колонками
    - store сохраняет позицию после перезагрузки
    - зона DnD подсвечивается \`accent-soft\`
    
    ## Как проверить
    1. Перетащить k4687 из In Progress в Review
    2. Обновить панель — карточка на месте
    3. Вернуть карточку в In Progress, если статус не running</textarea>
            </div>
          </section>
    
          <section class="drawer-pane pane-comments" aria-label="Комментарии">
            <div class="comment-list">
              <article class="comment">
                <span class="av av--accent" aria-hidden="true">LD</span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">lead</span>
                    <span class="comment-time">41 мин назад</span>
                    <span class="comment-required">обязательный к прочтению</span>
                    <span class="comment-read">прочитано 3/3</span>
                  </div>
                  <p class="comment-text">DnD-подсветка зоны только <span class="code">accent-soft</span>, без изменения фона колонки. Проверить на 1024 px.</p>
                </div>
              </article>
    
              <article class="comment">
                <span class="av-ring is-running" aria-hidden="true"><span class="av">1m</span></span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">coder-1m</span>
                    <span class="comment-time">20 мин назад</span>
                  </div>
                  <p class="comment-text">Перенёс k4687 в Review. CI по ветке зелёный, t_code — 22 мин. Жду проверку на 1024 px.</p>
                </div>
              </article>
    
              <article class="comment">
                <span class="av av--accent" aria-hidden="true">LD</span>
                <div class="comment-body">
                  <div class="comment-head">
                    <span class="comment-author">lead</span>
                    <span class="comment-time">12 мин назад</span>
                    <span class="comment-required">обязательный к прочтению</span>
                    <span class="comment-read">прочитано 2/3</span>
                  </div>
                  <p class="comment-text">В Review не мержим до зелёного CI по main. Если найдёте расхождение с планом — верните карточку в In Progress.</p>
                </div>
              </article>
            </div>
    
            <div class="composer">
              <label class="composer-label" for="comment-new">Новый комментарий</label>
              <textarea class="composer-area" id="comment-new" placeholder="Написать комментарий…" maxlength="2000"></textarea>
              <div class="composer-row">
                <label class="switch">
                  <input type="checkbox" checked>
                  <span class="switch-track"></span>
                  <span>Требует прочтения</span>
                </label>
                <span class="composer-count">0/2000</span>
                <button class="btn btn-secondary btn-sm" type="button" disabled>Отправить</button>
              </div>
            </div>
          </section>
    
          <section class="drawer-pane pane-history" aria-label="История">
            <ol class="timeline">
              <li class="timeline-item t-ok">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-check"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">CI: прогон <span class="mono">#4821</span> зелёный · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:32 · ci</span>
                </div>
              </li>
              <li class="timeline-item t-ok">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-commit"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Коммит <span class="code">a1f3c2e</span> — «store: card.moved» · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:28 · coder-1m</span>
                </div>
              </li>
              <li class="timeline-item t-accent">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Переход Todo → In Progress · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">14:12 · lead</span>
                </div>
              </li>
              <li class="timeline-item">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-clock"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Замер t_code — 22 мин · <a class="link" href="?state=description">k4687</a></p>
                  <span class="timeline-time">13:55 · lead</span>
                </div>
              </li>
              <li class="timeline-item">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-play"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Агент coder-1m взял карточку</p>
                  <span class="timeline-time">13:40 · coder-1m</span>
                </div>
              </li>
              <li class="timeline-item t-accent">
                <span class="timeline-icon" aria-hidden="true"><i class="i i-plus"></i></span>
                <div class="timeline-body">
                  <p class="timeline-text">Карточка создана из эпика <a class="link" href="/09-epic-stack">k4618</a></p>
                  <span class="timeline-time">13:32 · lead</span>
                </div>
              </li>
            </ol>
          </section>
    
          <section class="drawer-pane pane-attachments" aria-label="Вложения">
            <div class="attach-filled">
              <div class="attach-head">
                <span class="attach-count">3 из 10 файлов</span>
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i> Добавить</button>
              </div>
    
              <div class="attach-grid">
                <div class="thumb" title="board.png · 248 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect width="96" height="16" fill="var(--surface)"/>
                    <rect x="6" y="5" width="20" height="6" rx="3" fill="var(--accent-soft)"/>
                    <rect x="36" y="6" width="10" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="6" width="10" height="4" rx="2" fill="var(--border)"/>
                    <rect x="6" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="11" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="11" y="36" width="15" height="17" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="11" y="58" width="15" height="14" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="12" y="38" width="3" height="13" rx="1.5" fill="var(--type-feat-strip)"/>
                    <rect x="36" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="41" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="41" y="36" width="15" height="19" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="42" y="38" width="3" height="15" rx="1.5" fill="var(--type-process-strip)"/>
                    <rect x="41" y="60" width="15" height="15" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="66" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="71" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="71" y="36" width="15" height="16" rx="3" fill="var(--bg)" stroke="var(--border)"/>
                    <rect x="72" y="38" width="3" height="12" rx="1.5" fill="var(--type-ci-strip)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл board.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <div class="thumb" title="chart.png · 96 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect x="8" y="14" width="80" height="68" rx="6" fill="var(--surface)" stroke="var(--border)"/>
                    <rect x="14" y="22" width="26" height="4" rx="2" fill="var(--border)"/>
                    <path d="M14 62 L28 52 L40 57 L52 44 L64 48 L82 32" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                    <circle cx="82" cy="32" r="2.5" fill="var(--accent)"/>
                    <rect x="14" y="70" width="8" height="6" rx="2" fill="var(--accent-soft)"/>
                    <rect x="26" y="68" width="8" height="8" rx="2" fill="var(--accent-soft)"/>
                    <rect x="38" y="71" width="8" height="5" rx="2" fill="var(--accent-soft)"/>
                    <rect x="50" y="66" width="8" height="10" rx="2" fill="var(--accent-soft)"/>
                    <rect x="62" y="73" width="8" height="3" rx="1.5" fill="var(--accent-soft)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл chart.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <div class="thumb" title="drawer.png · 132 КБ">
                  <svg viewBox="0 0 96 96" aria-hidden="true">
                    <rect width="96" height="96" fill="var(--bg)"/>
                    <rect width="96" height="96" fill="var(--overlay)"/>
                    <path d="M44 0 H96 V96 H44 Z" fill="var(--surface)"/>
                    <rect x="50" y="10" width="30" height="5" rx="2.5" fill="var(--border)"/>
                    <rect x="50" y="21" width="40" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/>
                    <rect x="50" y="31" width="38" height="18" rx="3" fill="var(--bg)"/>
                    <rect x="50" y="55" width="38" height="1" fill="var(--border)"/>
                    <rect x="50" y="62" width="30" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="70" width="24" height="4" rx="2" fill="var(--border)"/>
                    <rect x="50" y="82" width="16" height="7" rx="3" fill="var(--accent-soft)"/>
                  </svg>
                  <button class="thumb-remove" type="button" aria-label="Удалить файл drawer.png"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
              </div>
    
              <div class="dropzone">
                <i class="i i-upload" aria-hidden="true"></i>
                <span><strong>Перетащи файлы сюда</strong> · или нажми «Добавить»</span>
              </div>
              <p class="attach-limit">до 10 файлов, 5 МБ каждый</p>
            </div>
    
            <div class="attach-empty">
              <i class="i i-upload" aria-hidden="true"></i>
              <p class="attach-empty-title">Картинок нет — перетащи сюда</p>
              <p class="attach-empty-text">PNG, JPG или SVG. Можно добавить до 10 файлов, 5 МБ каждый.</p>
              <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i> Добавить</button>
            </div>
          </section>
        </div>
    
        <footer class="drawer-foot">
          <div class="drawer-foot-group">
            <button class="btn btn-secondary" type="button"><i class="i i-arrow-left" aria-hidden="true"></i> Вернуть</button>
          </div>
          <div class="drawer-foot-group">
            <a class="btn btn-primary" href="/02-board-dark"><i class="i i-check" aria-hidden="true"></i> Принять</a>
          </div>
        </footer>
      </aside>`,css:``},"04-metrics":{route:`/04-metrics`,title:`Метрики · Оркестратор`,theme:`light`,state:`default`,html:`<div class="panel-full">
        <c-app-header active="metrics"></c-app-header>
    
        <main class="content-wrap">
          <section class="surface-panel" aria-label="Метрики проекта">
            <div class="dash">
              <div class="dash-head">
                <div>
                  <h1>Метрики</h1>
                  <p class="dash-sub">meal-provisioning · последние 20 итераций · обновлено 14:32</p>
                </div>
                <div class="seg" role="group" aria-label="Период метрик">
                  <button type="button" class="is-active" aria-pressed="true">7 дней</button>
                  <button type="button" aria-pressed="false">30 дней</button>
                  <button type="button" aria-pressed="false">90 дней</button>
                </div>
              </div>
    
              <div class="kpi-grid">
                <article class="kpi">
                  <span class="kpi-label">t_code, медиана</span>
                  <span class="kpi-value">22 <span class="unit">мин</span></span>
                  <span class="kpi-foot"><span class="kpi-delta is-good"><i class="i i-arrow-down" aria-hidden="true"></i>8%</span><span>к прошлой неделе</span></span>
                </article>
                <article class="kpi">
                  <span class="kpi-label">t_review, медиана</span>
                  <span class="kpi-value">3 <span class="unit">мин</span></span>
                  <span class="kpi-foot"><span class="kpi-delta is-flat">0%</span><span>без изменений</span></span>
                </article>
                <article class="kpi">
                  <span class="kpi-label">Ошибка прогноза</span>
                  <span class="kpi-value">43<span class="unit">%</span></span>
                  <span class="kpi-foot"><span class="kpi-delta is-bad"><i class="i i-arrow-up" aria-hidden="true"></i>6 п.п.</span><span>по 20 итерациям</span></span>
                </article>
                <article class="kpi">
                  <span class="kpi-label">k, калибровка</span>
                  <span class="kpi-value">10.2</span>
                  <span class="kpi-foot">глобальный · C1–C5 8.4–12.4</span>
                </article>
                <article class="kpi">
                  <span class="kpi-label">Flow efficiency</span>
                  <span class="kpi-value">41<span class="unit">%</span></span>
                  <span class="kpi-foot"><span class="kpi-delta is-good"><i class="i i-arrow-up" aria-hidden="true"></i>4 п.п.</span><span>план / факт</span></span>
                </article>
                <article class="kpi">
                  <span class="kpi-label">Throughput</span>
                  <span class="kpi-value">6<span class="unit">/день</span></span>
                  <span class="kpi-foot"><span class="kpi-delta is-bad"><i class="i i-arrow-down" aria-hidden="true"></i>1</span><span>за 7 дней</span></span>
                </article>
              </div>
    
              <div class="charts-row">
                <article class="metric-card">
                  <div class="metric-head">
                    <h3>Цикл-тайм по итерациям</h3>
                    <span class="legend">
                      <span class="legend-item"><span class="legend-swatch"></span>цикл-тайм, мин</span>
                      <span class="legend-item"><span class="legend-dash"></span>цель 30</span>
                    </span>
                  </div>
                  <div class="plot" role="img" aria-label="Цикл-тайм по итерациям 45–55: от 22 до 31 минуты, последнее значение 24 минуты при цели 30">
                    <span class="y-label" style="bottom: 0%">0</span>
                    <span class="y-label" style="bottom: 25%">10</span>
                    <span class="y-label" style="bottom: 50%">20</span>
                    <span class="y-label" style="bottom: 75%">30</span>
                    <span class="y-label" style="bottom: 100%">40</span>
                    <i class="plot-grid" style="bottom: 0%"></i>
                    <i class="plot-grid" style="bottom: 25%"></i>
                    <i class="plot-grid" style="bottom: 50%"></i>
                    <i class="plot-grid" style="bottom: 75%"></i>
                    <i class="plot-grid" style="bottom: 100%"></i>
                    <i class="plot-target" style="bottom: 75%"></i>
                    <svg class="plot-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <path class="area" d="M0,32.5 L10,40 L20,35 L30,22.5 L40,37.5 L50,42.5 L60,30 L70,45 L80,37.5 L90,42.5 L100,40 L100,100 L0,100 Z"></path>
                      <polyline class="line" points="0,32.5 10,40 20,35 30,22.5 40,37.5 50,42.5 60,30 70,45 80,37.5 90,42.5 100,40"></polyline>
                    </svg>
                  </div>
                  <div class="x-labels" aria-hidden="true">
                    <span>45</span><span>47</span><span>49</span><span>51</span><span>53</span><span>55</span>
                  </div>
                </article>
    
                <article class="metric-card">
                  <div class="metric-head">
                    <h3>Ошибка по C</h3>
                    <span class="metric-sub">ошибка, %</span>
                  </div>
                  <div class="plot" role="img" aria-label="Ошибка прогноза по C: C1 — 28 процентов, C2 — 35, C3 — 43, C4 — 49, C5 — 57">
                    <span class="y-label" style="bottom: 0%">0</span>
                    <span class="y-label" style="bottom: 33.333%">20</span>
                    <span class="y-label" style="bottom: 66.667%">40</span>
                    <span class="y-label" style="bottom: 100%">60</span>
                    <i class="plot-grid" style="bottom: 0%"></i>
                    <i class="plot-grid" style="bottom: 33.333%"></i>
                    <i class="plot-grid" style="bottom: 66.667%"></i>
                    <i class="plot-grid" style="bottom: 100%"></i>
                    <div class="bars">
                      <div class="bar-col"><span class="bar-val" style="--h: 46.7%; bottom: calc(46.7% + 3px)">28%</span><div class="bar" style="--h: 46.7%"></div></div>
                      <div class="bar-col"><span class="bar-val" style="--h: 58.3%; bottom: calc(58.3% + 3px)">35%</span><div class="bar" style="--h: 58.3%"></div></div>
                      <div class="bar-col"><span class="bar-val" style="--h: 71.7%; bottom: calc(71.7% + 3px)">43%</span><div class="bar" style="--h: 71.7%"></div></div>
                      <div class="bar-col"><span class="bar-val" style="--h: 81.7%; bottom: calc(81.7% + 3px)">49%</span><div class="bar" style="--h: 81.7%"></div></div>
                      <div class="bar-col"><span class="bar-val" style="--h: 95%; bottom: calc(95% + 3px)">57%</span><div class="bar" style="--h: 95%"></div></div>
                    </div>
                  </div>
                  <div class="bar-x" aria-hidden="true">
                    <span>C1</span><span>C2</span><span>C3</span><span>C4</span><span>C5</span>
                  </div>
                </article>
              </div>
    
              <div class="bottom-row">
                <article class="metric-card table-card">
                  <div class="metric-head">
                    <h3>Последние 20 итераций</h3>
                    <span class="metric-sub">20 из 20 · 2 модели</span>
                  </div>
                  <div class="table-scroll">
                    <table class="iter-table">
                      <thead>
                        <tr>
                          <th scope="col">id</th>
                          <th scope="col">C</th>
                          <th scope="col" class="ta-r">оценка</th>
                          <th scope="col" class="ta-r">факт</th>
                          <th scope="col" class="ta-r">Δ%</th>
                          <th scope="col">модель</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4694</a></td><td>C2</td><td class="ta-r">14</td><td class="ta-r">11</td><td class="ta-r delta-good">−21%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4691</a></td><td>C1</td><td class="ta-r">16</td><td class="ta-r">18</td><td class="ta-r delta-bad">+13%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4657</a></td><td>C2</td><td class="ta-r">12</td><td class="ta-r">19</td><td class="ta-r delta-bad">+58%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4687</a></td><td>C3</td><td class="ta-r">21</td><td class="ta-r">24</td><td class="ta-r delta-bad">+14%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4688</a></td><td>C2</td><td class="ta-r">24</td><td class="ta-r">22</td><td class="ta-r delta-good">−8%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4690</a></td><td>C2</td><td class="ta-r">9</td><td class="ta-r">9</td><td class="ta-r delta-flat">0%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4692</a></td><td>C3</td><td class="ta-r">30</td><td class="ta-r">34</td><td class="ta-r delta-bad">+13%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4678</a></td><td>C1</td><td class="ta-r">8</td><td class="ta-r">7</td><td class="ta-r delta-good">−13%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4671</a></td><td>C4</td><td class="ta-r">28</td><td class="ta-r">26</td><td class="ta-r delta-good">−7%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4664</a></td><td>C2</td><td class="ta-r">15</td><td class="ta-r">17</td><td class="ta-r delta-bad">+13%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4650</a></td><td>C5</td><td class="ta-r">40</td><td class="ta-r">44</td><td class="ta-r delta-bad">+10%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4638</a></td><td>C3</td><td class="ta-r">20</td><td class="ta-r">18</td><td class="ta-r delta-good">−10%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4631</a></td><td>C1</td><td class="ta-r">10</td><td class="ta-r">12</td><td class="ta-r delta-bad">+20%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4627</a></td><td>C2</td><td class="ta-r">13</td><td class="ta-r">13</td><td class="ta-r delta-flat">0%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4620</a></td><td>C4</td><td class="ta-r">26</td><td class="ta-r">31</td><td class="ta-r delta-bad">+19%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4618</a></td><td>C5</td><td class="ta-r">35</td><td class="ta-r">33</td><td class="ta-r delta-good">−6%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4611</a></td><td>C2</td><td class="ta-r">11</td><td class="ta-r">14</td><td class="ta-r delta-bad">+27%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4605</a></td><td>C3</td><td class="ta-r">22</td><td class="ta-r">21</td><td class="ta-r delta-good">−5%</td><td class="model">Flash 4.1</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4598</a></td><td>C1</td><td class="ta-r">9</td><td class="ta-r">8</td><td class="ta-r delta-good">−11%</td><td class="model">Savant 1.4</td></tr>
                        <tr><td class="mono"><a class="iter-id" href="/03-card-drawer">k4590</a></td><td>C2</td><td class="ta-r">16</td><td class="ta-r">15</td><td class="ta-r delta-good">−6%</td><td class="model">Flash 4.1</td></tr>
                      </tbody>
                    </table>
                  </div>
                </article>
    
                <div class="bottom-side">
                  <article class="metric-card">
                    <div class="metric-head">
                      <h3>start_lag vs работа</h3>
                      <span class="metric-sub">медиана, мин</span>
                    </div>
    
                    <div class="spark-row">
                      <div class="spark-side">
                        <span class="spark-label"><span class="spark-dot is-lag"></span>start_lag</span>
                        <span class="spark-value">4 <span class="unit">мин</span></span>
                      </div>
                      <svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label="start_lag падает с 7 до 4 минут">
                        <polyline class="spark-line is-lag" points="0,7 16,12 32,10 48,16 64,12 80,18 100,24"></polyline>
                      </svg>
                    </div>
    
                    <div class="spark-row">
                      <div class="spark-side">
                        <span class="spark-label"><span class="spark-dot"></span>работа</span>
                        <span class="spark-value">18 <span class="unit">мин</span></span>
                      </div>
                      <svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label="Время работы растёт с 12 до 18 минут">
                        <polyline class="spark-line is-work" points="0,28 16,24 32,26 48,18 64,20 80,14 100,8"></polyline>
                      </svg>
                    </div>
                  </article>
    
                  <article class="metric-card">
                    <div class="metric-head">
                      <h3>Калибровка</h3>
                      <span class="metric-sub">k по модели × C</span>
                    </div>
                    <table class="calib-table">
                      <thead>
                        <tr>
                          <th scope="col">модель</th>
                          <th scope="col">C1</th>
                          <th scope="col">C2</th>
                          <th scope="col">C3</th>
                          <th scope="col">C4</th>
                          <th scope="col">C5</th>
                          <th scope="col">доверие</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td class="model">Flash 4.1</td>
                          <td>8.4</td><td>9.6</td><td>10.8</td><td>11.7</td><td>12.4</td>
                          <td><span class="trust"><span class="trust-bar"><i style="width: 78%"></i></span>78%</span></td>
                        </tr>
                        <tr>
                          <td class="model">Savant 1.4</td>
                          <td>7.9</td><td>9.1</td><td>10.2</td><td>11.0</td><td>11.8</td>
                          <td><span class="trust"><span class="trust-bar"><i style="width: 64%"></i></span>64%</span></td>
                        </tr>
                      </tbody>
                    </table>
                    <div class="calib-foot">глобальный k — 10.2 · доверие 71%</div>
                    <div class="calib-error" role="alert">
                      <i class="i i-alert" aria-hidden="true"></i>
                      <div class="calib-error-copy">
                        <strong>Калибровка недоступна</strong>
                        <p>Сервис метрик не ответил. Остальные блоки продолжают работать.</p>
                      </div>
                      <button class="btn btn-secondary btn-sm" type="button"><i class="i i-refresh" aria-hidden="true"></i>Повторить</button>
                    </div>
                  </article>
                </div>
              </div>
    
              <section class="exp-section" aria-label="Эксперименты">
                <div class="exp-head">
                  <div>
                    <h2>Эксперименты</h2>
                    <p class="exp-sub">Идущие, последние решения и бюджет ошибок</p>
                  </div>
                  <span class="exp-count">2 идут</span>
                </div>
    
                <div class="exp-grid">
                  <article class="metric-card exp-card">
                    <div class="metric-head">
                      <h3>maxSessionMinutes</h3>
                      <span class="exp-status is-running">идёт</span>
                    </div>
                    <div class="exp-arms">
                      <span class="exp-arm">A <strong>6</strong></span>
                      <span class="exp-arm">B <strong>7</strong></span>
                    </div>
                    <div class="exp-effect">
                      <span class="exp-effect-value">−24%</span>
                      <span class="exp-ci">CI [−41%, −6%]</span>
                    </div>
                    <p class="exp-meta">вместо 30 мин · с 12.12</p>
                  </article>
    
                  <article class="metric-card exp-card">
                    <div class="metric-head">
                      <h3>tickIntervalSec</h3>
                      <span class="exp-status is-running">идёт</span>
                    </div>
                    <div class="exp-arms">
                      <span class="exp-arm">A <strong>5</strong></span>
                      <span class="exp-arm">B <strong>6</strong></span>
                    </div>
                    <div class="exp-effect">
                      <span class="exp-effect-value">−8%</span>
                      <span class="exp-ci">CI [−19%, +4%]</span>
                    </div>
                    <p class="exp-meta">вместо 15 с · с 15.12</p>
                  </article>
    
                  <article class="metric-card exp-card">
                    <div class="metric-head">
                      <h3>Бюджет ошибок</h3>
                      <span class="metric-sub">красные / окно</span>
                    </div>
                    <div class="exp-budget"><strong>4</strong><span>/ 3 · за 20 карточек</span></div>
                    <div class="exp-bar" role="img" aria-label="Бюджет ошибок превышен: 4 красных события при пороге 3"><i style="width: 100%"></i></div>
                    <p class="exp-meta">порог 3 · 4 красных события</p>
                  </article>
                </div>
    
                <div class="exp-decisions" aria-label="Последние решения по экспериментам">
                  <span class="exp-decision"><i class="i i-check" aria-hidden="true"></i>maxContextTokens — принят 14.12</span>
                  <span class="exp-decision is-reverted"><i class="i i-x" aria-hidden="true"></i>reviewWipLimit — откачен 12.12</span>
                </div>
              </section>
            </div>
          </section>
        </main>
      </div>`,css:`.dash {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          gap: 12px;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 16px 20px 20px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .dash-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
    
        .dash-head h1 {
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          letter-spacing: -0.01em;
        }
    
        .dash-sub {
          margin-top: 2px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 12px;
        }
    
        .kpi {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-height: 92px;
          padding: 10px 12px;
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .kpi-label {
          color: var(--text-dim);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .kpi-value {
          display: flex;
          align-items: baseline;
          gap: 4px;
          color: var(--text);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .kpi-value .unit {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
        }
    
        .kpi-foot {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-wrap: wrap;
          margin-top: auto;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
        }
    
        .kpi-delta {
          display: inline-flex;
          align-items: center;
          gap: 1px;
          font-weight: 600;
        }
    
        .kpi-delta .i {
          --sz: 12px;
        }
    
        .is-good { color: var(--success-ink); }
        .is-bad { color: var(--danger-ink); }
        .is-flat { color: var(--text-muted); }
    
        .charts-row {
          display: grid;
          grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
          gap: 12px;
          align-items: stretch;
        }
    
        .metric-card {
          display: flex;
          flex-direction: column;
          gap: 8px;
          min-width: 0;
          padding: 12px 14px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--surface);
        }
    
        .metric-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
          min-height: 20px;
        }
    
        .metric-head h3 {
          color: var(--text);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
          font-weight: 600;
        }
    
        .metric-sub {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          white-space: nowrap;
        }
    
        .legend {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .legend-item {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;
        }
    
        .legend-swatch {
          display: inline-block;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: var(--accent);
        }
    
        .legend-dash {
          display: inline-block;
          width: 16px;
          height: 0;
          border-top: 1px dashed var(--border-strong);
        }
    
        .plot {
          position: relative;
          height: 150px;
          margin: 8px 0 0 28px;
        }
    
        .plot-svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          overflow: visible;
        }
    
        .plot-grid {
          position: absolute;
          right: 0;
          left: 0;
          height: 1px;
          background: var(--border);
        }
    
        .plot-target {
          position: absolute;
          right: 0;
          left: 0;
          height: 0;
          border-top: 1px dashed var(--border-strong);
        }
    
        .y-label {
          position: absolute;
          right: calc(100% + 8px);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          white-space: nowrap;
          transform: translateY(50%);
          font-variant-numeric: tabular-nums;
        }
    
        .line {
          fill: none;
          stroke: var(--accent);
          stroke-width: 2;
          stroke-linecap: round;
          stroke-linejoin: round;
          vector-effect: non-scaling-stroke;
        }
    
        .area {
          fill: var(--accent-soft);
          opacity: 0.55;
        }
    
        .x-labels {
          display: flex;
          justify-content: space-between;
          margin-left: 28px;
          padding-top: 6px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
        }
    
        .bars {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: flex-end;
          justify-content: space-around;
          gap: 12px;
          padding: 0 4px;
        }
    
        .bar-col {
          position: relative;
          display: flex;
          align-items: flex-end;
          justify-content: center;
          height: 100%;
          flex: 1;
          max-width: 36px;
        }
    
        .bar {
          width: 100%;
          height: var(--h);
          min-height: 2px;
          border-radius: 4px 4px 0 0;
          background: var(--accent);
        }
    
        .bar-val {
          position: absolute;
          bottom: calc(var(--h) + 3px);
          left: 50%;
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
          white-space: nowrap;
          transform: translateX(-50%);
          font-variant-numeric: tabular-nums;
        }
    
        .bar-x {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 12px;
          margin-left: 28px;
          padding: 6px 4px 0;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          text-align: center;
        }
    
        .bottom-row {
          display: grid;
          grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
          gap: 12px;
          align-items: start;
        }
    
        .table-card {
          gap: 10px;
        }
    
        .table-scroll {
          max-height: 258px;
          overflow-x: hidden;
          overflow-y: auto;
          border: 1px solid var(--border);
          border-radius: var(--r-icon);
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .iter-table {
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .iter-table th {
          position: sticky;
          top: 0;
          z-index: 1;
          padding: 7px 10px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
          color: var(--text-muted);
          font-weight: 500;
          text-align: left;
          white-space: nowrap;
        }
    
        .iter-table td {
          padding: 7px 10px;
          border-bottom: 1px solid var(--border);
          color: var(--text);
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
    
        .iter-table tbody tr:last-child td {
          border-bottom: 0;
        }
    
        .iter-table .ta-r,
        .iter-table th.ta-r {
          text-align: right;
        }
    
        .iter-table .model {
          color: var(--text-muted);
        }
    
        .iter-id {
          display: inline-flex;
          align-items: center;
          min-height: 24px;
          color: var(--accent-ink);
          font-family: var(--font-mono);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .iter-id:hover {
          text-decoration: underline;
          text-underline-offset: 2px;
        }
    
        .delta-bad { color: var(--danger-ink); font-weight: 500; }
        .delta-good { color: var(--success-ink); font-weight: 500; }
        .delta-flat { color: var(--text-muted); }
    
        .bottom-side {
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
        }
    
        .spark-row {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 40px;
        }
    
        .spark-row + .spark-row {
          padding-top: 8px;
          border-top: 1px solid var(--border);
        }
    
        .spark-side {
          display: flex;
          flex-direction: column;
          width: 98px;
          flex: none;
        }
    
        .spark-label {
          display: flex;
          align-items: center;
          gap: 5px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          white-space: nowrap;
        }
    
        .spark-dot {
          width: 6px;
          height: 6px;
          flex: none;
          border-radius: 50%;
          background: var(--accent);
        }
    
        .spark-dot.is-lag {
          background: var(--warning);
        }
    
        .spark-value {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
    
        .spark-value .unit {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
        }
    
        .spark {
          width: 100%;
          height: 36px;
          overflow: visible;
          flex: 1;
        }
    
        .spark-line {
          fill: none;
          stroke-width: 2;
          stroke-linecap: round;
          stroke-linejoin: round;
          vector-effect: non-scaling-stroke;
        }
    
        .spark-line.is-work { stroke: var(--accent); }
        .spark-line.is-lag { stroke: var(--warning); }
    
        .calib-table {
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .calib-table th {
          padding: 0 4px 6px;
          color: var(--text-muted);
          font-weight: 500;
          text-align: right;
          white-space: nowrap;
        }
    
        .calib-table th:first-child,
        .calib-table td:first-child {
          padding-left: 0;
          text-align: left;
        }
    
        .calib-table th:last-child,
        .calib-table td:last-child {
          padding-right: 0;
        }
    
        .calib-table td {
          padding: 6px 4px;
          border-top: 1px solid var(--border);
          color: var(--text);
          text-align: right;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
    
        .calib-table .model {
          color: var(--text);
          font-weight: 500;
        }
    
        .trust {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          justify-content: flex-end;
        }
    
        .trust-bar {
          display: inline-block;
          width: 42px;
          height: 4px;
          overflow: hidden;
          border-radius: var(--r-pill);
          background: var(--surface-2);
        }
    
        .trust-bar i {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: var(--accent);
        }
    
        .calib-foot {
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px solid var(--border);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
        }
    
        .calib-error {
          display: none;
          align-items: flex-start;
          gap: 10px;
          margin-top: 4px;
        }
    
        .calib-error > .i {
          --sz: 16px;
          flex: none;
          margin-top: 1px;
          color: var(--danger);
        }
    
        .calib-error-copy {
          min-width: 0;
        }
    
        .calib-error strong {
          display: block;
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
        }
    
        .calib-error p {
          margin-top: 2px;
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }
    
        .calib-error .btn {
          flex: none;
          margin-left: auto;
        }
    
        [data-state="error"] .calib-table,
        [data-state="error"] .calib-foot {
          display: none;
        }
    
        [data-state="error"] .calib-error {
          display: flex;
        }
    
        .exp-section {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
    
        .exp-head {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
    
        .exp-head h2 {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
        }
    
        .exp-sub {
          margin-top: 2px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .exp-count {
          display: inline-flex;
          align-items: center;
          height: 20px;
          padding: 0 7px;
          border-radius: var(--r-chip);
          background: var(--accent-soft);
          color: var(--accent-ink);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-weight: 600;
          white-space: nowrap;
        }
    
        .exp-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          align-items: stretch;
        }
    
        .exp-card {
          gap: 8px;
        }
    
        .exp-status {
          display: inline-flex;
          align-items: center;
          height: 20px;
          padding: 0 6px;
          border-radius: var(--r-chip);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-weight: 600;
          white-space: nowrap;
        }
    
        .exp-status.is-running {
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .exp-arms {
          display: flex;
          align-items: center;
          gap: 8px;
        }
    
        .exp-arm {
          display: inline-flex;
          align-items: baseline;
          gap: 4px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
        }
    
        .exp-arm strong {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
        }
    
        .exp-effect {
          display: flex;
          align-items: baseline;
          gap: 6px;
          flex-wrap: wrap;
          margin-top: 2px;
        }
    
        .exp-effect-value {
          color: var(--success-ink);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .exp-ci {
          color: var(--text-muted);
          font-family: var(--font-mono);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-variant-numeric: tabular-nums;
        }
    
        .exp-meta {
          margin-top: auto;
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }
    
        .exp-budget {
          display: flex;
          align-items: baseline;
          gap: 6px;
          margin-top: 2px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .exp-budget strong {
          color: var(--danger-ink);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .exp-bar {
          height: 6px;
          overflow: hidden;
          border-radius: var(--r-pill);
          background: var(--surface-2);
        }
    
        .exp-bar i {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: var(--danger);
        }
    
        .exp-decisions {
          display: flex;
          align-items: center;
          gap: 8px 16px;
          flex-wrap: wrap;
          padding: 10px 12px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--surface);
        }
    
        .exp-decision {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .exp-decision .i {
          --sz: 13px;
          color: var(--success);
        }
    
        .exp-decision.is-reverted .i {
          color: var(--danger);
        }
    
        @media (max-width: 1200px) {
          .kpi-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
    
          .bottom-row {
            grid-template-columns: minmax(0, 1fr);
          }
    
          .bottom-side {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            align-items: start;
          }
    
          .exp-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }`},"05-journal":{route:`/05-journal`,title:`Журнал · Оркестратор`,theme:`light`,state:``,html:`<div class="panel-full">
        <c-app-header active="journal"></c-app-header>
    
        <main class="content-wrap">
          <section class="surface-panel journal" aria-label="Журнал событий оркестратора">
            <div class="journal-filters">
              <div class="field">
                <label class="field-label" for="j-type">Тип события</label>
                <div class="select-wrap">
                  <select class="select" id="j-type">
                    <option>Все типы</option>
                    <option>Переход</option>
                    <option>Замер</option>
                    <option>Коммит</option>
                    <option>CI</option>
                    <option>Комментарий</option>
                    <option>Создание</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="j-card">Карточка</label>
                <div class="select-wrap">
                  <select class="select" id="j-card">
                    <option>Все карточки</option>
                    <option>k4687</option>
                    <option>k4694</option>
                    <option>k4657</option>
                    <option>k4618</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="j-agent">Агент</label>
                <div class="select-wrap">
                  <select class="select" id="j-agent">
                    <option>Все агенты</option>
                    <option>lead</option>
                    <option>coder-1m</option>
                    <option>coder-3o</option>
                    <option>coder-2l</option>
                    <option>ci</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="j-period">Период</label>
                <div class="select-wrap">
                  <select class="select" id="j-period">
                    <option>За 2 дня</option>
                    <option>Сегодня</option>
                    <option>7 дней</option>
                    <option>30 дней</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field field-search">
                <label class="field-label" for="j-search">Поиск</label>
                <div class="search">
                  <i class="i i-search" aria-hidden="true"></i>
                  <input class="input" type="search" id="j-search" placeholder="Поиск по id, тексту, агенту…">
                  <button class="search-clear" type="button" aria-label="Очистить поиск"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
              </div>
            </div>
    
            <div class="journal-live" aria-label="Живая лента">
              <span class="live-status"><span class="live-dot" aria-hidden="true"></span>live</span>
              <button class="btn btn-secondary btn-sm" type="button"><i class="i i-pause" aria-hidden="true"></i>Пауза</button>
              <button class="btn btn-ghost btn-sm j-new" type="button">+3 новых</button>
            </div>
    
            <div class="journal-scroll" aria-label="Лента событий">
              <div class="day-head">
                <h2>Сегодня</h2>
                <span>17 декабря · 8 событий</span>
              </div>
    
              <ol class="journal-list">
                <li class="j-row">
                  <span class="j-icon is-success" aria-hidden="true"><i class="i i-check"></i></span>
                  <p class="j-text">CI: прогон <span class="mono">#4821</span> зелёный</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">система</span><span class="j-agent">ci</span>
                  <time class="j-time" datetime="14:32">14:32</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-commit"></i></span>
                  <p class="j-text">Коммит <span class="code">a1f3c2e</span> — «store: card.moved»</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">агент</span><span class="j-agent">coder-1m</span>
                  <time class="j-time" datetime="14:28">14:28</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                  <p class="j-text">Переход Todo → In Progress</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">агент</span><span class="j-agent">coder-1m</span>
                  <time class="j-time" datetime="14:12">14:12</time>
                </li>
                <li class="j-row">
                  <span class="j-icon" aria-hidden="true"><i class="i i-clock"></i></span>
                  <p class="j-text">Замер t_code — 22 мин</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="13:55">13:55</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-warning" aria-hidden="true"><i class="i i-message"></i></span>
                  <p class="j-text">Комментарий: «В Review не мержим до зелёного CI»</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="13:40">13:40</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-plus"></i></span>
                  <p class="j-text">Карточка создана из эпика k4618</p>
                  <a class="j-card" href="/03-card-drawer">k4687</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="13:32">13:32</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-danger" aria-hidden="true"><i class="i i-alert"></i></span>
                  <p class="j-text">CI на ПР <span class="mono">#4819</span> красный: 2 упавших теста</p>
                  <a class="j-card" href="/02-board">k4657</a>
                  <span class="j-actor">система</span><span class="j-agent">ci</span>
                  <time class="j-time" datetime="12:04">12:04</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                  <p class="j-text">Переход In Progress → Review</p>
                  <a class="j-card" href="/02-board">k4694</a>
                  <span class="j-actor">агент</span><span class="j-agent">coder-3o</span>
                  <time class="j-time" datetime="11:50">11:50</time>
                </li>
              </ol>
    
              <div class="day-head">
                <h2>Вчера</h2>
                <span>16 декабря · 4 события</span>
              </div>
    
              <ol class="journal-list">
                <li class="j-row">
                  <span class="j-icon is-success" aria-hidden="true"><i class="i i-check"></i></span>
                  <p class="j-text">Переход Review → Done</p>
                  <a class="j-card" href="/02-board">k4690</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="18:20">18:20</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-commit"></i></span>
                  <p class="j-text">Коммит <span class="code">7d0c9a1</span> — «test fixtures»</p>
                  <a class="j-card" href="/02-board">k4694</a>
                  <span class="j-actor">агент</span><span class="j-agent">coder-3o</span>
                  <time class="j-time" datetime="17:05">17:05</time>
                </li>
                <li class="j-row">
                  <span class="j-icon is-accent" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                  <p class="j-text">Переход Triage → Todo</p>
                  <a class="j-card" href="/03-card-drawer">k4691</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="15:48">15:48</time>
                </li>
                <li class="j-row">
                  <span class="j-icon" aria-hidden="true"><i class="i i-clock"></i></span>
                  <p class="j-text">Замер t_review — 3 мин</p>
                  <a class="j-card" href="/02-board">k4694</a>
                  <span class="j-actor">lead</span><span class="j-agent">lead</span>
                  <time class="j-time" datetime="11:15">11:15</time>
                </li>
              </ol>
    
              <div class="feed-more">
                <span class="feed-hint">Прокрутите вверх, чтобы загрузить старые</span>
                <span class="feed-count">Показано 12 из 128</span>
              </div>
            </div>
          </section>
        </main>
      </div>`,css:`.journal {
          flex: 1;
          min-height: 0;
        }
    
        .journal-filters {
          display: flex;
          align-items: flex-end;
          gap: 12px;
          flex: none;
          flex-wrap: wrap;
          padding: 12px 14px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }
    
        .journal-filters .field {
          width: 150px;
        }
    
        .journal-filters .field-search {
          flex: 1 1 220px;
          width: auto;
          min-width: 200px;
        }
    
        .journal-live {
          display: flex;
          align-items: center;
          gap: 8px;
          flex: none;
          padding: 8px 14px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }
    
        .live-status {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .live-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--success);
        }
    
        .j-new {
          margin-left: auto;
          min-height: 24px;
          height: 24px;
          padding: 0 7px;
          border-radius: var(--r-chip);
          background: var(--accent-soft);
          color: var(--accent-ink);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-weight: 600;
        }
    
        .journal-scroll {
          flex: 1;
          min-height: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 0 14px 16px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .day-head {
          position: sticky;
          top: 0;
          z-index: 2;
          display: flex;
          align-items: baseline;
          gap: 8px;
          padding: 12px 2px 8px;
          border-bottom: 1px solid var(--border);
          background: var(--surface);
        }
    
        .day-head h2 {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
        }
    
        .day-head span {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .j-row {
          display: grid;
          grid-template-columns: 28px minmax(0, 1fr) 76px 68px 104px 44px;
          align-items: center;
          gap: 10px;
          padding: 10px 2px;
          border-bottom: 1px solid var(--border);
          transition: background var(--dur-fast) var(--ease-out);
        }
    
        .j-row:hover {
          background: var(--bg);
        }
    
        .j-icon {
          display: grid;
          place-items: center;
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: var(--surface-2);
          color: var(--text-muted);
        }
    
        .j-icon .i {
          --sz: 14px;
        }
    
        .j-icon.is-success { background: var(--success-soft); color: var(--success); }
        .j-icon.is-accent { background: var(--accent-soft); color: var(--accent-ink); }
        .j-icon.is-warning { background: var(--warning-soft); color: var(--warning); }
        .j-icon.is-danger { background: var(--danger-soft); color: var(--danger); }
    
        .j-text {
          min-width: 0;
          color: var(--text);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
          overflow-wrap: anywhere;
        }
    
        .j-text .code {
          font-size: var(--fs-small);
        }
    
        .j-text .mono {
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .j-card {
          display: inline-flex;
          align-items: center;
          min-height: 24px;
          color: var(--accent-ink);
          font-family: var(--font-mono);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
          white-space: nowrap;
        }
    
        .j-card:hover {
          text-decoration: underline;
          text-underline-offset: 2px;
        }
    
        .j-actor {
          min-width: 0;
          overflow: hidden;
          color: var(--text-dim);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          text-overflow: ellipsis;
          white-space: nowrap;
        }
    
        .j-agent {
          min-width: 0;
          overflow: hidden;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          text-overflow: ellipsis;
          white-space: nowrap;
        }
    
        .j-time {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          text-align: right;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
    
        .feed-more {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          padding: 14px 2px 0;
        }
    
        .feed-count {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
        }
    
        .feed-hint {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        @media (max-width: 1100px) {
          .journal-filters .field {
            width: 140px;
          }
    
          .j-row {
            grid-template-columns: 28px minmax(0, 1fr) 68px 58px 84px 40px;
            gap: 8px;
          }
        }`},"06-settings":{route:`/06-settings`,title:`Настройки · Оркестратор`,theme:`light`,state:`models`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под оверлеем" tabindex="-1"></iframe>
      </div>
    
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="modal-head">
          <div class="modal-head-left">
            <h1 class="modal-title" id="settings-title">Настройки</h1>
            <p class="modal-sub">Оркестратор · meal-provisioning</p>
          </div>
          <a class="btn-icon" href="/02-board" aria-label="Закрыть настройки"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="modal-body">
          <nav class="settings-nav" aria-label="Разделы настроек">
            <div class="set-nav">
              <a class="set-nav-item" data-nav="models" href="?state=models"><i class="i i-cpu" aria-hidden="true"></i>Модели и лимиты</a>
              <a class="set-nav-item" data-nav="access" href="?state=access"><i class="i i-key" aria-hidden="true"></i>Доступ</a>
              <a class="set-nav-item" data-nav="board" href="?state=board"><i class="i i-board" aria-hidden="true"></i>Доска</a>
              <a class="set-nav-item" data-nav="flow" href="?state=flow"><i class="i i-layers" aria-hidden="true"></i>Флоу и типы</a>
              <a class="set-nav-item" data-nav="release" href="?state=release"><i class="i i-flag" aria-hidden="true"></i>Релиз и проверки</a>
              <a class="set-nav-item" data-nav="automation" href="?state=automation"><i class="i i-bolt" aria-hidden="true"></i>Автоматизация</a>
              <a class="set-nav-item" data-nav="notifications" href="?state=notifications"><i class="i i-bell" aria-hidden="true"></i>Уведомления</a>
              <a class="set-nav-item" data-nav="experiments" href="?state=experiments"><i class="i i-activity" aria-hidden="true"></i>Эксперименты</a>
              <a class="set-nav-item" data-nav="data" href="?state=data"><i class="i i-database" aria-hidden="true"></i>Данные</a>
              <a class="set-nav-item" data-nav="roles" href="/06b-roles-soul"><i class="i i-user" aria-hidden="true"></i>Роли и Соул</a>
            </div>
          </nav>
    
          <div class="settings-content">
            <section class="set-pane" data-pane="models" aria-label="Модели и лимиты">
              <div class="set-head">
                <h2>Модели и лимиты</h2>
                <p>Пул воркеров: модели, число слотов и TTL. Значения можно править.</p>
              </div>
    
              <div class="model-head" aria-hidden="true">
                <span>Модель</span>
                <span>Картинки</span>
                <span>Слотов</span>
                <span>TTL, мин</span>
                <span></span>
              </div>
    
              <div class="model-row">
                <span class="model-chip">deepseek-flash-4.1</span>
                <label class="switch"><input type="checkbox" checked aria-label="Поддерживает изображения"><span class="switch-track"></span></label>
                <input class="input input-sm num model-count-input" type="number" min="1" max="8" value="2" aria-label="Количество слотов deepseek-flash-4.1">
                <div class="unit-input">
                  <input class="input input-sm num" type="number" min="1" value="30" aria-label="TTL в минутах для deepseek-flash-4.1">
                  <span>мин</span>
                </div>
                <button class="btn-icon model-delete" type="button" aria-label="Удалить модель deepseek-flash-4.1"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="model-row">
                <span class="model-chip">subq-savant-1.4</span>
                <label class="switch"><input type="checkbox" aria-label="Не поддерживает изображения"><span class="switch-track"></span></label>
                <input class="input input-sm num model-count-input" type="number" min="1" max="8" value="1" aria-label="Количество слотов subq-savant-1.4">
                <div class="unit-input">
                  <input class="input input-sm num" type="number" min="1" value="45" aria-label="TTL в минутах для subq-savant-1.4">
                  <span>мин</span>
                </div>
                <button class="btn-icon model-delete" type="button" aria-label="Удалить модель subq-savant-1.4"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="models-actions">
                <a class="btn btn-secondary btn-sm" href="/13-model-wizard"><i class="i i-plus" aria-hidden="true"></i>Добавить модель</a>
              </div>
    
              <div class="models-summary">
                <span class="models-summary-label">Слотов в пуле</span>
                <span class="models-summary-value">3</span>
                <span class="models-summary-note">порог WIP 3</span>
              </div>
    
              <div class="dsh-catalog">
                <div class="dsh-catalog-head">
                  <span>Доступно в профиле DSH</span>
                  <span class="tag">read-only</span>
                </div>
                <div class="dsh-provider">opencode-go</div>
                <div class="dsh-model">
                  <span class="dsh-model-name">deepseek-v4.1-flash</span>
                  <span class="dsh-model-flag is-in"><i class="i i-check" aria-hidden="true"></i>в allowedModels</span>
                </div>
                <div class="dsh-model">
                  <span class="dsh-model-name">deepseek-v4.1-pro</span>
                  <span class="dsh-model-flag">нет в allowedModels</span>
                </div>
                <div class="dsh-provider">subq</div>
                <div class="dsh-model">
                  <span class="dsh-model-name">savant-1.4</span>
                  <span class="dsh-model-flag is-in"><i class="i i-check" aria-hidden="true"></i>в allowedModels</span>
                </div>
                <p class="field-hint">Каталог профиля DSH; плагин сам файл профиля не правит.</p>
              </div>
            </section>
    
            <section class="set-pane" data-pane="access" aria-label="Доступ">
              <div class="set-head">
                <h2>Доступ</h2>
                <p>Git-токен и доступ к данным. В UI показываются только флаги и источник секрета.</p>
              </div>
    
              <div class="access-card">
                <div class="access-card-head">
                  <div>
                    <div class="option-title">Git-токен</div>
                    <p class="option-desc">Чтение и запись репозитория.</p>
                  </div>
                  <span class="access-flag"><span class="status-dot" aria-hidden="true"></span>установлен</span>
                </div>
    
                <div class="access-grid">
                  <div class="field">
                    <span class="field-label">Источник секрета</span>
                    <div class="seg" role="group" aria-label="Источник Git-токена">
                      <button type="button" class="is-active" aria-pressed="true">env</button>
                      <button type="button" aria-pressed="false">файл</button>
                      <button type="button" aria-pressed="false">не задан</button>
                    </div>
                  </div>
                  <div class="field">
                    <span class="field-label">Хранение</span>
                    <div class="access-storage">
                      <span>Зашифровать</span>
                      <label class="switch"><input type="checkbox" checked aria-label="Зашифровать Git-токен"><span class="switch-track"></span></label>
                    </div>
                  </div>
                </div>
    
                <div class="field access-token-field">
                  <label class="field-label" for="git-token">Новый Git-токен</label>
                  <div class="password-field">
                    <input class="input" id="git-token" type="password" placeholder="Токен уже установлен — введи новый, чтобы заменить" autocomplete="off" spellcheck="false">
                    <button class="btn-icon password-eye" type="button" aria-label="Показать введённый токен"><i class="i i-eye" aria-hidden="true"></i></button>
                  </div>
                  <span class="field-hint">Текущее значение не показывается; поле нужно только для замены.</span>
                </div>
    
                <div class="access-check">
                  <button class="btn btn-secondary" type="button"><i class="i i-refresh" aria-hidden="true"></i>Проверить</button>
                  <span class="access-status"><span class="status-dot" aria-hidden="true"></span>Токен действителен · доступ к репозиторию есть</span>
                </div>
    
                <p class="field-hint">Значение токена и его хэш не отдаются в UI — только флаг и источник.</p>
              </div>
    
              <div class="access-card">
                <div class="access-card-head">
                  <div>
                    <div class="option-title">Доступ к данным</div>
                    <p class="option-desc">Авторизация для API плагина.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="dataAuth: доступ к данным"><span class="switch-track"></span></label>
                </div>
    
                <div class="access-token-row">
                  <span class="field-label">tokenSet</span>
                  <span class="access-flag"><span class="status-dot" aria-hidden="true"></span>задан</span>
                </div>
              </div>
            </section>
    
            <section class="set-pane" data-pane="board" aria-label="Доска">
              <div class="set-head">
                <h2>Доска</h2>
                <p>Что показывать на доске и как выглядит интерфейс.</p>
              </div>
    
              <div class="form-row">
                <div class="field">
                  <label class="field-label" for="done-limit">Лимит Done</label>
                  <input class="input" id="done-limit" type="number" min="1" value="20">
                  <span class="field-hint">Сколько завершённых карточек держать на доске.</span>
                </div>
                <div class="field">
                  <label class="field-label" for="archive-threshold">Архив: порог, дней</label>
                  <input class="input" id="archive-threshold" type="number" min="1" value="14">
                  <span class="field-hint">После порога карточка уходит в архив.</span>
                </div>
              </div>
    
              <div class="theme-row">
                <div class="field">
                  <span class="field-label">Тема</span>
                  <div class="seg" role="group" aria-label="Тема">
                    <button type="button" aria-pressed="false">Светлая</button>
                    <button type="button" aria-pressed="false">Тёмная</button>
                    <button type="button" class="is-active" aria-pressed="true">Системная</button>
                  </div>
                </div>
                <div class="field">
                  <span class="field-label">Плотность</span>
                  <div class="seg" role="group" aria-label="Плотность">
                    <button type="button" class="is-active" aria-pressed="true">Комфортная</button>
                    <button type="button" aria-pressed="false">Компактная</button>
                  </div>
                </div>
              </div>
    
              <div class="col-settings">
                <div class="col-settings-head" aria-hidden="true">
                  <span>Колонка</span>
                  <span>id</span>
                  <span>WIP-лимит</span>
                </div>
                <div class="col-settings-row">
                  <span>Triage</span><span class="col-id">triage</span>
                  <input class="input" type="number" min="0" value="6" aria-label="WIP-лимит колонки Triage">
                </div>
                <div class="col-settings-row">
                  <span>Todo</span><span class="col-id">todo</span>
                  <input class="input" type="number" min="0" value="6" aria-label="WIP-лимит колонки Todo">
                </div>
                <div class="col-settings-row">
                  <span>In Progress</span><span class="col-id">in_progress</span>
                  <input class="input" type="number" min="0" value="3" aria-label="WIP-лимит колонки In Progress">
                </div>
                <div class="col-settings-row">
                  <span>Review</span><span class="col-id">review</span>
                  <input class="input" type="number" min="0" value="4" aria-label="WIP-лимит колонки Review">
                </div>
                <div class="col-settings-row">
                  <span>Testing</span><span class="col-id">testing</span>
                  <input class="input" type="number" min="0" value="4" aria-label="WIP-лимит колонки Testing">
                </div>
                <div class="col-settings-row">
                  <span>Pre-release</span><span class="col-id">pre_release</span>
                  <input class="input" type="number" min="0" value="2" aria-label="WIP-лимит колонки Pre-release">
                </div>
                <div class="col-settings-row">
                  <span>Done</span><span class="col-id">done</span>
                  <input class="input" type="number" min="0" value="20" aria-label="WIP-лимит колонки Done">
                </div>
                <div class="col-settings-row">
                  <span>Archive</span><span class="col-id">archive</span>
                  <input class="input" type="number" min="0" value="0" aria-label="WIP-лимит колонки Archive">
                </div>
                <p class="field-hint">WIP-лимит — мягкий: превышение только предупреждает, но не блокирует.</p>
              </div>
            </section>
    
            <section class="set-pane" data-pane="flow" aria-label="Флоу и типы">
              <div class="set-head">
                <h2>Флоу и типы</h2>
                <p>Пресеты этапов и редактор типов карточек.</p>
              </div>
    
              <div class="flow-presets">
                <article class="flow-preset">
                  <div class="flow-preset-head">
                    <span class="flow-preset-title">lite</span>
                    <span class="tag">read-only</span>
                  </div>
                  <div class="flow-stages">
                    <div class="flow-stage"><strong>implement</strong><span class="flow-stage-arrow">→</span><span>In Progress</span><span class="flow-stage-meta">код</span></div>
                    <div class="flow-stage"><strong>report</strong><span class="flow-stage-arrow">→</span><span>Review</span><span class="flow-stage-meta">отчёт</span></div>
                  </div>
                </article>
                <article class="flow-preset">
                  <div class="flow-preset-head">
                    <span class="flow-preset-title">standard</span>
                    <span class="tag">read-only</span>
                  </div>
                  <div class="flow-stages">
                    <div class="flow-stage"><strong>implement</strong><span class="flow-stage-arrow">→</span><span>In Progress</span><span class="flow-stage-meta">код</span></div>
                    <div class="flow-stage"><strong>tests</strong><span class="flow-stage-arrow">→</span><span>Testing</span><span class="flow-stage-meta">проверки</span></div>
                    <div class="flow-stage"><strong>report</strong><span class="flow-stage-arrow">→</span><span>Review</span><span class="flow-stage-meta">отчёт</span></div>
                  </div>
                </article>
                <article class="flow-preset">
                  <div class="flow-preset-head">
                    <span class="flow-preset-title">full</span>
                    <span class="tag">read-only</span>
                  </div>
                  <div class="flow-stages">
                    <div class="flow-stage"><strong>plan</strong><span class="flow-stage-arrow">→</span><span>Todo</span><span class="flow-stage-meta">апрув</span></div>
                    <div class="flow-stage"><strong>implement</strong><span class="flow-stage-arrow">→</span><span>In Progress</span><span class="flow-stage-meta">код</span></div>
                    <div class="flow-stage"><strong>tests</strong><span class="flow-stage-arrow">→</span><span>Testing</span><span class="flow-stage-meta">проверки</span></div>
                    <div class="flow-stage"><strong>gates</strong><span class="flow-stage-arrow">→</span><span>Pre-release</span><span class="flow-stage-meta">гейт</span></div>
                    <div class="flow-stage"><strong>report</strong><span class="flow-stage-arrow">→</span><span>Review</span><span class="flow-stage-meta">отчёт</span></div>
                  </div>
                </article>
              </div>
    
              <div class="flow-subhead">
                <h3>Типы карточек</h3>
                <span>цвет, пресет, Testing и картинки</span>
              </div>
    
              <div class="type-head" aria-hidden="true">
                <span>Тип</span>
                <span>Цвет</span>
                <span>Пресет</span>
                <span>Testing</span>
                <span>Картинки</span>
                <span></span>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="feat" aria-label="Имя типа feat">
                <input class="type-color" type="color" value="#86EFAC" aria-label="Цвет типа feat">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа feat">
                    <option>lite</option>
                    <option>standard</option>
                    <option selected>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" checked aria-label="Testing для типа feat"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" checked aria-label="Картинки для типа feat"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип feat"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="bug" aria-label="Имя типа bug">
                <input class="type-color" type="color" value="#FCA5A5" aria-label="Цвет типа bug">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа bug">
                    <option>lite</option>
                    <option selected>standard</option>
                    <option>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" checked aria-label="Testing для типа bug"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" aria-label="Картинки для типа bug"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип bug"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="process" aria-label="Имя типа process">
                <input class="type-color" type="color" value="#93C5FD" aria-label="Цвет типа process">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа process">
                    <option>lite</option>
                    <option selected>standard</option>
                    <option>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" aria-label="Testing для типа process"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" aria-label="Картинки для типа process"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип process"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="ci" aria-label="Имя типа ci">
                <input class="type-color" type="color" value="#FDBA74" aria-label="Цвет типа ci">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа ci">
                    <option selected>lite</option>
                    <option>standard</option>
                    <option>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" aria-label="Testing для типа ci"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" aria-label="Картинки для типа ci"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип ci"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="docs" aria-label="Имя типа docs">
                <input class="type-color" type="color" value="#D1D5DB" aria-label="Цвет типа docs">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа docs">
                    <option selected>lite</option>
                    <option>standard</option>
                    <option>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" aria-label="Testing для типа docs"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" aria-label="Картинки для типа docs"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип docs"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="type-row">
                <input class="input" type="text" value="tech" aria-label="Имя типа tech">
                <input class="type-color" type="color" value="#A78BFA" aria-label="Цвет типа tech">
                <div class="select-wrap">
                  <select class="select" aria-label="Пресет флоу для типа tech">
                    <option>lite</option>
                    <option selected>standard</option>
                    <option>full</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <label class="switch"><input type="checkbox" checked aria-label="Testing для типа tech"><span class="switch-track"></span></label>
                <label class="switch"><input type="checkbox" aria-label="Картинки для типа tech"><span class="switch-track"></span></label>
                <button class="btn-icon" type="button" aria-label="Удалить тип tech"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="flow-actions">
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Добавить тип</button>
              </div>
            </section>
    
            <section class="set-pane" data-pane="release" aria-label="Релиз и проверки">
              <div class="set-head">
                <h2>Релиз и проверки</h2>
                <p>Проверки, которые должны пройти до перехода карточки в Pre-release.</p>
                <p class="field-hint hint-lock"><i class="i i-lock" aria-hidden="true"></i>Проверки меняет владелец и оркестратор по явной команде из чата; агент — только предлагает.</p>
              </div>
    
              <div class="checks-head" aria-hidden="true">
                <span>Обяз.</span>
                <span>Проверка</span>
                <span>Команда</span>
                <span>Таймаут</span>
                <span>when</span>
                <span></span>
              </div>
    
              <div class="check-row">
                <label class="switch"><input type="checkbox" checked aria-label="Обязательная проверка lint"><span class="switch-track"></span></label>
                <input class="input dense" type="text" value="lint" aria-label="Название проверки lint">
                <input class="input dense cmd-input" type="text" value="npm run lint" aria-label="Команда проверки lint" spellcheck="false">
                <div class="unit-input"><input class="input dense num" type="number" min="1" value="5" aria-label="Таймаут проверки lint в минутах"><span>мин</span></div>
                <div class="select-wrap">
                  <select class="select dense" aria-label="when для проверки lint">
                    <option selected>pre-push</option>
                    <option>post-merge</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <button class="btn-icon" type="button" aria-label="Удалить проверку lint"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="check-row">
                <label class="switch"><input type="checkbox" checked aria-label="Обязательная проверка frontend-tests"><span class="switch-track"></span></label>
                <input class="input dense" type="text" value="frontend-tests" aria-label="Название проверки frontend-tests">
                <input class="input dense cmd-input" type="text" value="npm test -- --run" aria-label="Команда проверки frontend-tests" spellcheck="false">
                <div class="unit-input"><input class="input dense num" type="number" min="1" value="10" aria-label="Таймаут проверки frontend-tests в минутах"><span>мин</span></div>
                <div class="select-wrap">
                  <select class="select dense" aria-label="when для проверки frontend-tests">
                    <option selected>pre-push</option>
                    <option>post-merge</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <button class="btn-icon" type="button" aria-label="Удалить проверку frontend-tests"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="check-row">
                <label class="switch"><input type="checkbox" checked aria-label="Обязательная проверка guard"><span class="switch-track"></span></label>
                <input class="input dense" type="text" value="guard" aria-label="Название проверки guard">
                <input class="input dense cmd-input" type="text" value="node scripts/guard.mjs --strict" aria-label="Команда проверки guard" spellcheck="false">
                <div class="unit-input"><input class="input dense num" type="number" min="1" value="3" aria-label="Таймаут проверки guard в минутах"><span>мин</span></div>
                <div class="select-wrap">
                  <select class="select dense" aria-label="when для проверки guard">
                    <option selected>pre-push</option>
                    <option>post-merge</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <button class="btn-icon" type="button" aria-label="Удалить проверку guard"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="check-row">
                <label class="switch"><input type="checkbox" aria-label="Обязательная проверка e2e"><span class="switch-track"></span></label>
                <input class="input dense" type="text" value="e2e" aria-label="Название проверки e2e">
                <input class="input dense cmd-input" type="text" value="npx playwright test" aria-label="Команда проверки e2e" spellcheck="false">
                <div class="unit-input"><input class="input dense num" type="number" min="1" value="20" aria-label="Таймаут проверки e2e в минутах"><span>мин</span></div>
                <div class="select-wrap">
                  <select class="select dense" aria-label="when для проверки e2e">
                    <option>pre-push</option>
                    <option selected>post-merge</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <button class="btn-icon" type="button" aria-label="Удалить проверку e2e"><i class="i i-trash" aria-hidden="true"></i></button>
              </div>
    
              <div class="checks-add">
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Добавить</button>
              </div>
    
              <div class="field release-provider">
                <label class="field-label" for="release-provider">Провайдер</label>
                <div class="select-wrap">
                  <select class="select" id="release-provider">
                    <option selected>Авто: GitHub при токене</option>
                    <option>manual</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
                <span class="field-hint">Авто выбирает GitHub, если токен задан; иначе manual.</span>
              </div>
    
              <div class="release-extra">
                <div class="option-row no-line align-center">
                  <div>
                    <div class="option-title">Авто-пуш</div>
                    <p class="option-desc">Пушить срез после зелёных проверок.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Авто-пуш"><span class="switch-track"></span></label>
                </div>
                <div class="field">
                  <label class="field-label" for="ci-timeout">Таймаут CI, мин</label>
                  <div class="unit-input"><input class="input" id="ci-timeout" type="number" min="1" value="25"><span>мин</span></div>
                </div>
              </div>
    
              <div class="release-extra">
                <div class="option-row no-line align-center">
                  <div>
                    <div class="option-title">Авто-мерж ПР</div>
                    <p class="option-desc">Мержить ПР после зелёного CI и approve.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Авто-мерж ПР"><span class="switch-track"></span></label>
                </div>
                <div class="field">
                  <label class="field-label" for="block-remind">Напоминание блокировки, мин</label>
                  <div class="unit-input"><input class="input" id="block-remind" type="number" min="1" value="15"><span>мин</span></div>
                </div>
              </div>
            </section>
    
            <section class="set-pane" data-pane="automation" aria-label="Автоматизация">
              <div class="set-head">
                <h2>Автоматизация</h2>
                <p>Что оркестратор делает без участия человека.</p>
              </div>
    
              <div class="automation-list">
                <div class="option-row">
                  <div>
                    <div class="option-title">Авто-мерж ПР</div>
                    <p class="option-desc">Мержить ПР после зелёного CI и approve.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Авто-мерж ПР"><span class="switch-track"></span></label>
                </div>
                <div class="option-row">
                  <div>
                    <div class="option-title">Авто-ретраи</div>
                    <p class="option-desc">Повторять упавшие проверки до двух раз.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Авто-ретраи"><span class="switch-track"></span></label>
                </div>
                <div class="option-row">
                  <div>
                    <div class="option-title">Failover моделей</div>
                    <p class="option-desc">Переводить карточку на резервную модель при сбое провайдера.</p>
                  </div>
                  <label class="switch"><input type="checkbox" aria-label="Failover моделей"><span class="switch-track"></span></label>
                </div>
                <div class="option-row">
                  <div>
                    <div class="option-title">Агент не меняет настройки</div>
                    <p class="option-desc">Воркеры могут только предложить изменение.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Агент не меняет настройки"><span class="switch-track"></span></label>
                </div>
                <div class="option-row">
                  <div>
                    <div class="option-title">Оркестратор меняет настройки по моей команде</div>
                    <p class="option-desc">Только по явной команде из чата; выключено — оркестратор тоже только предлагает.</p>
                  </div>
                  <label class="switch"><input type="checkbox" checked aria-label="Оркестратор меняет настройки по моей команде"><span class="switch-track"></span></label>
                </div>
              </div>
    
              <div class="field sandbox-field">
                <span class="field-label">sandboxWrite</span>
                <div class="seg" role="group" aria-label="sandboxWrite">
                  <button type="button" aria-pressed="false">Полный доступ</button>
                  <button type="button" class="is-active" aria-pressed="true">С подтверждением</button>
                  <button type="button" aria-pressed="false">Только чтение</button>
                </div>
              </div>
    
              <div class="form-row automation-row">
                <div class="field">
                  <label class="field-label" for="session-minutes">Максимальная сессия, мин</label>
                  <input class="input" id="session-minutes" type="number" min="1" value="45">
                  <span class="field-hint">maxSessionMinutes. После лимита сессия закрывается.</span>
                </div>
                <div class="field">
                  <label class="field-label" for="context-tokens">Контекст, токенов</label>
                  <input class="input" id="context-tokens" type="number" min="1" value="32000">
                  <span class="field-hint">maxContextTokens.</span>
                </div>
              </div>
    
              <div class="form-row automation-row">
                <div class="field">
                  <label class="field-label" for="tick-interval">Интервал тика, сек</label>
                  <input class="input" id="tick-interval" type="number" min="1" value="15">
                </div>
                <div class="field">
                  <label class="field-label" for="suspended-remind">Напоминание suspended, мин</label>
                  <input class="input" id="suspended-remind" type="number" min="1" value="20">
                </div>
              </div>
    
              <div class="form-row automation-row">
                <div class="field">
                  <label class="field-label" for="error-budget-pct">Бюджет ошибок, % красных</label>
                  <input class="input" id="error-budget-pct" type="number" min="0" max="100" value="5">
                </div>
                <div class="field">
                  <label class="field-label" for="error-budget-window">Окно ошибок, карточек</label>
                  <input class="input" id="error-budget-window" type="number" min="1" value="20">
                </div>
              </div>
            </section>
    
            <section class="set-pane" data-pane="notifications" aria-label="Уведомления">
              <div class="set-head">
                <h2>Уведомления</h2>
                <p>Какие события и по каким каналам приходят. Строка — событие, столбец — канал.</p>
              </div>
    
              <table class="matrix">
                <thead>
                  <tr>
                    <th scope="col">Событие</th>
                    <th scope="col">Чат</th>
                    <th scope="col">Тост</th>
                    <th scope="col">Звук</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">CI на ПР красный</th>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="CI на ПР красный — чат"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="CI на ПР красный — тост"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="CI на ПР красный — звук"><span class="matrix-box" aria-hidden="true"></span></label></td>
                  </tr>
                  <tr>
                    <th scope="row">Нужно решение</th>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Нужно решение — чат"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Нужно решение — тост"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" aria-label="Нужно решение — звук"><span class="matrix-box" aria-hidden="true"></span></label></td>
                  </tr>
                  <tr>
                    <th scope="row">Карточка завершена</th>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Карточка завершена — чат"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" aria-label="Карточка завершена — тост"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" aria-label="Карточка завершена — звук"><span class="matrix-box" aria-hidden="true"></span></label></td>
                  </tr>
                  <tr>
                    <th scope="row">Эпик заблокирован</th>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Эпик заблокирован — чат"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Эпик заблокирован — тост"><span class="matrix-box" aria-hidden="true"></span></label></td>
                    <td><label class="matrix-label"><input class="matrix-input" type="checkbox" checked aria-label="Эпик заблокирован — звук"><span class="matrix-box" aria-hidden="true"></span></label></td>
                  </tr>
                </tbody>
              </table>
    
              <div class="sound-row">
                <div class="field">
                  <span class="field-label">Звук уведомления</span>
                  <div class="seg" role="group" aria-label="Звук уведомления">
                    <button type="button" aria-pressed="false">Щелчок</button>
                    <button type="button" class="is-active" aria-pressed="true">Уву</button>
                    <button type="button" aria-pressed="false">Без</button>
                  </div>
                </div>
                <button class="btn btn-ghost btn-sm sound-listen" type="button"><i class="i i-play" aria-hidden="true"></i>Прослушать</button>
              </div>
              <p class="matrix-hint field-hint">Звук играет, только если для события включён канал «Звук».</p>
            </section>
    
            <section class="set-pane" data-pane="experiments" aria-label="Эксперименты">
              <div class="set-head">
                <h2>Эксперименты</h2>
                <p>Веса боли, параметры запуска и журнал экспериментов.</p>
              </div>
    
              <div class="exp-block-title">Веса боли</div>
              <div class="exp-weights">
                <div class="field">
                  <label class="field-label" for="exp-w-tcode">t_code</label>
                  <input class="input" id="exp-w-tcode" type="number" step="0.1" value="1.0">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-w-treview">t_review</label>
                  <input class="input" id="exp-w-treview" type="number" step="0.1" value="0.6">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-w-error">ошибка</label>
                  <input class="input" id="exp-w-error" type="number" step="0.1" value="0.8">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-w-flow">flow efficiency</label>
                  <input class="input" id="exp-w-flow" type="number" step="0.1" value="0.4">
                </div>
              </div>
    
              <div class="exp-block-title">Параметры</div>
              <div class="exp-fields">
                <div class="field">
                  <label class="field-label" for="exp-concurrent">maxConcurrent</label>
                  <input class="input" id="exp-concurrent" type="number" min="1" value="2">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-stop-cards">nStop карточек</label>
                  <input class="input" id="exp-stop-cards" type="number" min="1" value="12">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-stop-events">nStop событий</label>
                  <input class="input" id="exp-stop-events" type="number" min="1" value="40">
                </div>
                <div class="field">
                  <label class="field-label" for="exp-kill">kill-критерий</label>
                  <div class="unit-input">
                    <input class="input" id="exp-kill" type="number" min="0" max="100" value="10">
                    <span>%</span>
                  </div>
                </div>
                <div class="field">
                  <label class="field-label" for="exp-calibration">окно калибровки</label>
                  <div class="unit-input">
                    <input class="input" id="exp-calibration" type="number" min="1" value="20">
                    <span>карточек</span>
                  </div>
                </div>
              </div>
    
              <div class="exp-block-title">Журнал экспериментов</div>
              <div class="exp-table-wrap">
                <table class="exp-table" aria-label="Журнал экспериментов">
                  <thead>
                    <tr>
                      <th scope="col">id</th>
                      <th scope="col">рычаг</th>
                      <th scope="col">статус</th>
                      <th scope="col">эффект, CI</th>
                      <th scope="col">даты</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td class="exp-id">E-12</td>
                      <td class="exp-lever">maxSessionMinutes</td>
                      <td><span class="exp-state is-running">идёт</span></td>
                      <td>−24% <span class="exp-ci">[−41%, −6%]</span></td>
                      <td class="exp-dates">12.12.2026 →</td>
                    </tr>
                    <tr>
                      <td class="exp-id">E-11</td>
                      <td class="exp-lever">tickIntervalSec</td>
                      <td><span class="exp-state is-running">идёт</span></td>
                      <td>−8% <span class="exp-ci">[−19%, +4%]</span></td>
                      <td class="exp-dates">15.12.2026 →</td>
                    </tr>
                    <tr>
                      <td class="exp-id">E-10</td>
                      <td class="exp-lever">maxContextTokens</td>
                      <td><span class="exp-state is-adopted">принят</span></td>
                      <td>−6% <span class="exp-ci">[−12%, −1%]</span></td>
                      <td class="exp-dates">04.12–14.12</td>
                    </tr>
                    <tr>
                      <td class="exp-id">E-09</td>
                      <td class="exp-lever">reviewWipLimit</td>
                      <td><span class="exp-state is-reverted">откачен</span></td>
                      <td>+3% <span class="exp-ci">[−4%, +10%]</span></td>
                      <td class="exp-dates">01.12–12.12</td>
                    </tr>
                  </tbody>
                </table>
              </div>
    
              <details class="exp-prereg">
                <summary>
                  <span>Предрегистрация E-12</span>
                  <span class="exp-prereg-hint">flagKey · priors · decisionRule</span>
                </summary>
                <dl class="exp-prereg-grid">
                  <div>
                    <dt>ruleId</dt>
                    <dd><code>max-session-minutes</code></dd>
                  </div>
                  <div>
                    <dt>flagKey</dt>
                    <dd><code>agents.maxSessionMinutes</code></dd>
                  </div>
                  <div>
                    <dt>priors</dt>
                    <dd>baseline 30 · ожидаем −15%</dd>
                  </div>
                  <div>
                    <dt>decisionRule</dt>
                    <dd>nStopCards 12 · nStopEvents 40 · kill 10%</dd>
                  </div>
                </dl>
              </details>
            </section>
    
            <section class="set-pane" data-pane="data" aria-label="Данные">
              <div class="set-head">
                <h2>Данные</h2>
                <p>Где лежит база оркестратора и сколько места она занимает.</p>
              </div>
    
              <div class="field">
                <label class="field-label" for="db-path">Путь БД</label>
                <div class="db-path">
                  <input class="input" id="db-path" type="text" value="~/.dsh/plugins/orchestrator/board.db" readonly>
                  <button class="btn-icon" type="button" aria-label="Скопировать путь к базе"><i class="i i-copy" aria-hidden="true"></i></button>
                </div>
              </div>
    
              <div class="storage">
                <div class="storage-head">
                  <span class="field-label">Размер базы</span>
                  <span class="storage-size">0,83 ГБ из 1 ГБ</span>
                </div>
                <div class="storage-bar" role="img" aria-label="Занято 0,83 гигабайта из 1, 83 процента"><i></i></div>
                <p class="storage-hint field-hint">Занято 83% · warn 700 МБ · prune 900 МБ</p>
              </div>
    
              <div class="retention-row">
                <div class="field">
                  <label class="field-label" for="retention-events">События, дней</label>
                  <input class="input" id="retention-events" type="number" min="1" value="180">
                </div>
                <div class="field">
                  <label class="field-label" for="retention-measurements">Замеры, дней</label>
                  <input class="input" id="retention-measurements" type="number" min="1" value="365">
                </div>
                <div class="field">
                  <label class="field-label" for="retention-prune-to">Prune до, МБ</label>
                  <div class="unit-input">
                    <input class="input" id="retention-prune-to" type="number" min="1" value="600">
                    <span>МБ</span>
                  </div>
                </div>
              </div>
    
              <div class="data-actions">
                <button class="btn btn-secondary" type="button"><i class="i i-arrow-down" aria-hidden="true"></i>Экспорт</button>
                <button class="btn btn-danger" type="button"><i class="i i-trash" aria-hidden="true"></i>Prune…</button>
                <button class="btn btn-secondary" type="button"><i class="i i-database" aria-hidden="true"></i>Backup сейчас</button>
                <button class="btn btn-secondary" type="button"><i class="i i-refresh" aria-hidden="true"></i>Восстановить…</button>
              </div>
              <p class="field-hint hint-lock"><i class="i i-lock" aria-hidden="true"></i>Backup, Prune и восстановление — только владелец.</p>
              <div class="notice notice--warning data-note">
                <i class="i i-alert" aria-hidden="true"></i>
                <div>Prune удалит 12 архивных карточек старше 180 дней и освободит ~160 МБ. Действие необратимо.</div>
              </div>
            </section>
          </div>
        </div>
    
        <div class="modal-foot">
          <span class="modal-hint">Изменения применяются после сохранения</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/02-board">Отмена</a>
            <a class="btn btn-primary" href="/02-board"><i class="i i-check" aria-hidden="true"></i>Сохранить</a>
          </div>
        </div>
      </div>`,css:`.modal-head-left {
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
        }`},"07-sidebar":{route:`/07-sidebar`,title:`Боковая панель · Оркестратор`,theme:`light`,state:`collapsed`,html:`<main class="stage sb-stage">
        <aside class="sidebar" aria-label="Оркестратор — боковая панель">
          <header class="sb-head">
            <div class="sb-head-left">
              <div class="sb-pool" aria-label="Пул: занято 2 из 3">
                <span class="sb-pool-label">Пул 2/3</span>
                <span class="sb-pool-group tip" data-tip="Flash 4.1 — занято 2 из 2">
                  <span class="sb-pool-name">Flash</span>
                  <span class="pdots" aria-hidden="true"><i class="pd on"></i><i class="pd on"></i></span>
                </span>
                <span class="sb-pool-group tip" data-tip="Savant 1.4 — занято 0 из 1">
                  <span class="sb-pool-name">Savant</span>
                  <span class="pdots" aria-hidden="true"><i class="pd"></i></span>
                </span>
              </div>
              <span class="sb-release tip" data-tip="Активный релиз: rel-17.12">rel-17.12</span>
            </div>
            <a class="btn btn-ghost sb-open" href="/02-board"><i class="i i-expand" aria-hidden="true"></i>Открыть полную</a>
          </header>
    
          <div class="sb-main">
            <a class="sb-strip sb-strip-left tip" href="?state=triage" data-tip="Открыть Triage — 5 карточек" aria-label="Открыть Triage, 5 карточек">
              <span class="sb-strip-n">5</span>
              <span class="sb-strip-label">Triage</span>
              <i class="i i-chev-right sb-strip-chevron" aria-hidden="true"></i>
            </a>
    
            <div class="sb-board" aria-label="Центральные колонки доски">
              <section class="sb-group" aria-label="In Progress">
                <div class="sb-group-head">
                  <span class="sb-group-name">In Progress</span>
                  <span class="count-chip">3</span>
                  <span class="sb-group-wip">3 / 3</span>
                  <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в In Progress"><i class="i i-plus" aria-hidden="true"></i></a>
                </div>
                <div class="sb-cards">
                  <c-task-card id="k4687" type="feat" priority="P1" size="C3" status="running" agent="coder-1m" time="~21 мин" title="Флоу + store: событие двигает карточку" epic="mint" epicRole="child"></c-task-card>
                  <c-task-card id="k4657" type="process" priority="P0" size="C2" status="blocked" agent="coder-2j" time="~35 мин" title="Ретраи и сбои провайдера"></c-task-card>
                  <c-task-card id="k4691" type="tech" priority="P2" size="C1" status="waiting" agent="coder-2l" time="~12 мин" title="Pool: убрать MAX_POOL" epic="mint" epicRole="child"></c-task-card>
                </div>
              </section>
    
              <section class="sb-group" aria-label="Review">
                <div class="sb-group-head">
                  <span class="sb-group-name">Review</span>
                  <span class="count-chip">3</span>
                  <span class="sb-group-wip">3 / 4</span>
                  <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Review"><i class="i i-plus" aria-hidden="true"></i></a>
                </div>
                <div class="sb-cards">
                  <c-task-card id="k4694" type="process" priority="P2" size="C2" status="done" agent="coder-3o" time="~18 мин" title="Тестовые фикстуры: 30 падений"></c-task-card>
                </div>
              </section>
    
              <section class="sb-group" aria-label="Testing">
                <div class="sb-group-head">
                  <span class="sb-group-name">Testing</span>
                  <span class="count-chip">3</span>
                  <span class="sb-group-wip">3 / 4</span>
                  <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Testing"><i class="i i-plus" aria-hidden="true"></i></a>
                </div>
                <div class="sb-cards">
                  <c-task-card id="k4697" type="ci" priority="P1" size="C3" status="running" agent="coder-2l" time="~26 мин" title="E2E: сценарий эпика"></c-task-card>
                </div>
              </section>
    
              <section class="sb-group" aria-label="Pre-release">
                <div class="sb-group-head">
                  <span class="sb-group-name">Pre-release</span>
                  <span class="count-chip">1</span>
                  <span class="sb-group-wip">1 / 2</span>
                  <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Pre-release"><i class="i i-plus" aria-hidden="true"></i></a>
                </div>
                <div class="sb-cards">
                  <c-task-card id="k4700" type="feat" priority="P1" size="C4" status="done" agent="lead" time="~30 мин" title="Релиз 1.4: выкладка панели"></c-task-card>
                </div>
              </section>
            </div>
    
            <div class="sb-strips-right">
              <a class="sb-strip tip" href="?state=done" data-tip="Открыть Done — 10 карточек" aria-label="Открыть Done, 10 карточек">
                <span class="sb-strip-n">10</span>
                <span class="sb-strip-label">Done</span>
                <i class="i i-chev-left sb-strip-chevron" aria-hidden="true"></i>
              </a>
              <a class="sb-strip tip" href="?state=archive" data-tip="Открыть Archive — 14 карточек" aria-label="Открыть Archive, 14 карточек">
                <span class="sb-strip-n">14</span>
                <span class="sb-strip-label">Archive</span>
                <i class="i i-chev-left sb-strip-chevron" aria-hidden="true"></i>
              </a>
            </div>
            <a class="sb-scrim" href="?state=collapsed" tabindex="-1" aria-hidden="true"></a>
    
            <aside class="sb-flyout sb-flyout-left" aria-label="Triage">
              <div class="sb-flyout-head">
                <span class="sb-flyout-title">Triage <span class="count-chip">5</span></span>
                <a class="btn-icon" href="?state=collapsed" aria-label="Свернуть Triage"><i class="i i-x" aria-hidden="true"></i></a>
              </div>
              <div class="sb-flyout-body">
                <div class="sb-flyout-list">
                    <c-task-card id="k4702" type="bug" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Поиск: падает на пустом запросе"></c-task-card>
                    <c-task-card id="k4705" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~5 мин" title="README: описать флоу карточки"></c-task-card>
                    <c-task-card id="k4708" type="bug" priority="P1" size="C2" status="waiting" agent="coder-1m" time="~10 мин" title="Drawer не открывается на 1024 px"></c-task-card>
                    <c-task-card id="k4710" type="feat" priority="P2" size="C2" status="waiting" agent="coder-3o" time="~8 мин" title="Тултип: не показывать на тач"></c-task-card>
                    <c-task-card id="k4712" type="docs" priority="P3" size="C1" status="waiting" agent="lead" time="~6 мин" title="Журнал: примеры событий"></c-task-card>
                </div>
              </div>
              <div class="sb-flyout-foot">
                <a class="sb-flyout-collapse" href="?state=collapsed"><i class="i i-arrow-left" aria-hidden="true"></i>Свернуть</a>
              </div>
            </aside>
    
            <aside class="sb-flyout sb-flyout-right" aria-label="Done и Archive">
              <div class="sb-flyout-head">
                <span class="sb-flyout-title">Done / Archive</span>
                <a class="btn-icon" href="?state=collapsed" aria-label="Свернуть Done и Archive"><i class="i i-x" aria-hidden="true"></i></a>
              </div>
              <nav class="sb-flyout-tabs" aria-label="Готовые и архив">
                <a class="sb-flyout-tab" data-tab="done" href="?state=done">Done <span class="count-chip">10</span></a>
                <a class="sb-flyout-tab" data-tab="archive" href="?state=archive">Archive <span class="count-chip">14</span></a>
              </nav>
              <div class="sb-flyout-body">
                <div class="sb-flyout-list sb-list-done">
                    <c-task-card id="k4690" type="ci" priority="P2" size="C2" status="done" agent="lead" time="~10 мин" title="CI: зелёный прогон после мержа"></c-task-card>
                    <c-task-card id="k4664" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~13 мин" title="Метрики: округление k"></c-task-card>
                    <c-task-card id="k4644" type="docs" priority="P3" size="C1" status="done" agent="coder-1m" time="~6 мин" title="README: быстрый старт"></c-task-card>
                    <c-task-card id="k4638" type="feat" priority="P2" size="C2" status="done" agent="coder-2l" time="~16 мин" title="Колонка Done: сворачивание"></c-task-card>
                    <c-task-card id="k4627" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~5 мин" title="Скрипт: чек-лист релиза"></c-task-card>
                    <c-task-card id="k4602" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~12 мин" title="CI: кэш для playwright"></c-task-card>
                    <c-task-card id="k4596" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~14 мин" title="Поиск: пустой запрос"></c-task-card>
                    <c-task-card id="k4589" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~9 мин" title="Метрики: пустое состояние"></c-task-card>
                    <c-task-card id="k4581" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~7 мин" title="ADR: пул и лимиты"></c-task-card>
                    <c-task-card id="k4576" type="process" priority="P3" size="C1" status="done" agent="coder-3o" time="~8 мин" title="Скрипт: отчёт по итерациям"></c-task-card>
                </div>
                <div class="sb-flyout-list sb-list-archive">
                    <c-task-card id="k4603" type="bug" priority="P2" size="C2" status="done" agent="coder-2j" time="~9 мин" title="Поиск: регистр в запросе"></c-task-card>
                    <c-task-card id="k4598" type="feat" priority="P3" size="C1" status="done" agent="coder-1m" time="~11 мин" title="Стрип Triage: подсветка"></c-task-card>
                    <c-task-card id="k4591" type="docs" priority="P2" size="C1" status="done" agent="lead" time="~8 мин" title="ADR: хранение метрик"></c-task-card>
                    <c-task-card id="k4587" type="ci" priority="P2" size="C2" status="done" agent="coder-2l" time="~14 мин" title="CI: кэш зависимостей"></c-task-card>
                    <c-task-card id="k4580" type="process" priority="P1" size="C2" status="done" agent="coder-3o" time="~12 мин" title="Пул: лимит на модель"></c-task-card>
                    <c-task-card id="k4574" type="bug" priority="P3" size="C1" status="done" agent="coder-2j" time="~7 мин" title="Drawer: фокус на заголовке"></c-task-card>
                    <c-task-card id="k4562" type="feat" priority="P2" size="C2" status="done" agent="coder-1m" time="~15 мин" title="Карточка: бейдж непрочитанных"></c-task-card>
                    <c-task-card id="k4555" type="process" priority="P2" size="C2" status="done" agent="coder-2l" time="~10 мин" title="Журнал: фильтр по агенту"></c-task-card>
                    <c-task-card id="k4549" type="docs" priority="P3" size="C1" status="done" agent="lead" time="~6 мин" title="Runbook: откат релиза"></c-task-card>
                    <c-task-card id="k4541" type="ci" priority="P1" size="C3" status="done" agent="coder-3o" time="~20 мин" title="CI: matrix по Node"></c-task-card>
                    <c-task-card id="k4533" type="tech" priority="P2" size="C1" status="done" agent="coder-2j" time="~8 мин" title="Pool: убрать legacy-ключ"></c-task-card>
                    <c-task-card id="k4527" type="bug" priority="P2" size="C2" status="done" agent="coder-1m" time="~12 мин" title="Колонка: скролл на 1024"></c-task-card>
                    <c-task-card id="k4519" type="feat" priority="P3" size="C1" status="done" agent="coder-3o" time="~9 мин" title="Тост: закрытие по Esc"></c-task-card>
                    <c-task-card id="k4512" type="process" priority="P3" size="C1" status="done" agent="lead" time="~5 мин" title="Метрики: подпись доверия"></c-task-card>
                </div>
              </div>
              <div class="sb-flyout-foot">
                <a class="sb-flyout-collapse" href="?state=collapsed"><i class="i i-arrow-right" aria-hidden="true"></i>Свернуть</a>
              </div>
            </aside>
          </div>
    
          <footer class="sb-foot">
            <div class="sb-levers">
              <button class="btn-icon tip is-on" type="button" data-tip="Режим: Канбан" aria-label="Режим: Канбан"><i class="i i-board" aria-hidden="true"></i></button>
              <button class="btn-icon tip is-on" type="button" data-tip="Приём из Triage: открыт" aria-label="Приём из Triage: открыт"><i class="i i-inbox" aria-hidden="true"></i></button>
              <button class="btn-icon tip is-off" type="button" data-tip="Ручной режим: выключен" aria-label="Ручной режим: выключен"><i class="i i-user" aria-hidden="true"></i></button>
              <button class="btn-icon tip is-danger" type="button" data-tip="Стоп: этапы не берут новые карточки" aria-label="Стоп: этапы не берут новые карточки"><i class="i i-stop" aria-hidden="true"></i></button>
            </div>
          </footer>
        </aside>
      </main>`,css:`.sb-stage {
          padding: 0 24px;
          background: var(--surface-2);
        }
    
        .sidebar {
          display: flex;
          flex-direction: column;
          width: 380px;
          max-width: 100%;
          height: 900px;
          max-height: 100vh;
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-panel);
          background: var(--surface);
          box-shadow: var(--shadow-md);
        }
    
        .sb-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex: none;
          height: 48px;
          padding: 0 10px 0 12px;
          border-bottom: 1px solid var(--border);
        }
    
        .sb-head-left {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
    
        .sb-release {
          display: inline-flex;
          align-items: center;
          flex: none;
          height: 22px;
          padding: 0 6px;
          border: 1px solid var(--border);
          border-radius: var(--r-chip);
          background: var(--surface-2);
          color: var(--text-dim);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
    
        .sb-pool {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
    
        .sb-pool-label {
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
    
        .sb-pool-group {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          min-width: 0;
          cursor: default;
        }
    
        .sb-pool-name {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          white-space: nowrap;
        }
    
        .pdots {
          display: inline-flex;
          align-items: center;
          gap: 2px;
        }
    
        .pd {
          display: inline-block;
          width: 6px;
          height: 6px;
          flex: none;
          border: 1px solid var(--border-strong);
          border-radius: 50%;
          background: transparent;
        }
    
        .pd.on {
          border-color: var(--accent);
          background: var(--accent);
        }
    
        .sb-open {
          flex: none;
          height: 28px;
          padding: 0 8px;
          color: var(--accent-ink);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .sb-open:hover {
          color: var(--accent-ink);
        }
    
        .sb-main {
          position: relative;
          display: flex;
          flex: 1;
          min-height: 0;
          gap: 8px;
          padding: 8px 10px;
        }
    
        .sb-board {
          flex: 1;
          min-width: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding-right: 2px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .sb-strip {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          flex: none;
          width: 28px;
          padding: 10px 0;
          border: 1px solid var(--border);
          border-radius: var(--r-icon);
          background: var(--bg);
          color: var(--text-muted);
          transition:
            background var(--dur-fast) var(--ease-out),
            border-color var(--dur-fast) var(--ease-out),
            color var(--dur-fast) var(--ease-out);
        }
    
        .sb-strip:hover {
          border-color: var(--border-strong);
          background: var(--surface-2);
          color: var(--text);
        }
    
        .sb-strip-left {
          align-self: stretch;
        }
    
        .sb-strip-n {
          display: inline-grid;
          place-items: center;
          min-width: 22px;
          height: 20px;
          padding: 0 4px;
          border: 1px solid var(--border);
          border-radius: var(--r-chip);
          background: var(--surface);
          color: var(--text);
          font-size: var(--fs-micro);
          line-height: 20px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .sb-strip-label {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
          letter-spacing: 0.02em;
          writing-mode: vertical-rl;
        }
    
        .sb-strip-chevron {
          --sz: 12px;
          color: var(--text-muted);
        }
    
        .sb-strip:hover .sb-strip-chevron {
          color: var(--text);
        }
    
        .sb-strips-right {
          display: flex;
          flex-direction: column;
          gap: 8px;
          flex: none;
          width: 28px;
        }
    
        .sb-strips-right .sb-strip {
          flex: 1;
          height: auto;
        }
    
        .sb-group + .sb-group {
          margin-top: 10px;
        }
    
        .sb-group-head {
          display: flex;
          align-items: center;
          gap: 6px;
          min-height: 32px;
          padding: 0 2px 6px;
        }
    
        .sb-group-name {
          color: var(--text);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
          font-weight: 600;
          white-space: nowrap;
        }
    
        .sb-group-wip {
          color: var(--text-dim);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
    
        .sb-cards {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
    
        .sb-foot {
          display: flex;
          align-items: center;
          justify-content: flex-start;
          gap: 8px;
          flex: none;
          height: 48px;
          padding: 0 10px;
          border-top: 1px solid var(--border);
          background: var(--surface);
        }
    
        .sb-levers {
          display: inline-flex;
          align-items: center;
          gap: 2px;
        }
    
        .sb-levers .btn-icon {
          width: 28px;
          height: 28px;
        }
    
        .sb-levers .btn-icon.is-on {
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .sb-levers .btn-icon.is-on:hover {
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .sb-levers .btn-icon.is-off {
          color: var(--text-muted);
        }
    
        .sb-levers .btn-icon.is-danger {
          background: var(--danger-soft);
          color: var(--danger-ink);
        }
    
        .sb-levers .btn-icon.is-danger:hover {
          background: var(--danger-soft);
          color: var(--danger-ink);
        }
    
        .sb-scrim {
          position: absolute;
          inset: 0;
          z-index: 10;
          display: none;
          background: var(--overlay);
        }
    
        .sb-flyout {
          position: absolute;
          top: 8px;
          bottom: 8px;
          z-index: 20;
          display: none;
          flex-direction: column;
          width: 280px;
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--surface);
          box-shadow: var(--shadow-lg);
        }
    
        .sb-flyout-left {
          left: 10px;
        }
    
        .sb-flyout-right {
          right: 10px;
        }
    
        .sb-flyout-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex: none;
          min-height: 40px;
          padding: 4px 6px 4px 12px;
          border-bottom: 1px solid var(--border);
        }
    
        .sb-flyout-title {
          display: flex;
          align-items: center;
          gap: 6px;
          min-width: 0;
          color: var(--text);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
          font-weight: 600;
        }
    
        .sb-flyout-tabs {
          display: flex;
          align-items: center;
          gap: 4px;
          flex: none;
          padding: 6px 8px;
          border-bottom: 1px solid var(--border);
        }
    
        .sb-flyout-tab {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 28px;
          padding: 0 8px;
          border-radius: var(--r-icon);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
        }
    
        .sb-flyout-tab:hover {
          background: var(--surface-2);
          color: var(--text);
        }
    
        .sb-flyout-tab .count-chip {
          height: 20px;
        }
    
        [data-state="done"] .sb-flyout-tab[data-tab="done"],
        [data-state="archive"] .sb-flyout-tab[data-tab="archive"] {
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .sb-flyout-body {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 8px;
          background: var(--bg);
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .sb-flyout-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
    
        .sb-list-archive {
          display: none;
        }
    
        [data-state="archive"] .sb-list-done {
          display: none;
        }
    
        [data-state="archive"] .sb-list-archive {
          display: flex;
        }
    
        .sb-flyout-foot {
          flex: none;
          padding: 6px 8px;
          border-top: 1px solid var(--border);
          background: var(--surface);
        }
    
        .sb-flyout-collapse {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          height: 28px;
          border-radius: var(--r-icon);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
        }
    
        .sb-flyout-collapse:hover {
          background: var(--surface-2);
          color: var(--text);
        }
    
        .sb-flyout-collapse .i {
          --sz: 14px;
        }
    
        [data-state="triage"] .sb-scrim,
        [data-state="done"] .sb-scrim,
        [data-state="archive"] .sb-scrim {
          display: block;
        }
    
        [data-state="triage"] .sb-flyout-left,
        [data-state="done"] .sb-flyout-right,
        [data-state="archive"] .sb-flyout-right {
          display: flex;
        }
    
        [data-state="triage"] .sb-board,
        [data-state="triage"] .sb-strip-left,
        [data-state="triage"] .sb-strips-right,
        [data-state="done"] .sb-board,
        [data-state="done"] .sb-strip-left,
        [data-state="done"] .sb-strips-right,
        [data-state="archive"] .sb-board,
        [data-state="archive"] .sb-strip-left,
        [data-state="archive"] .sb-strips-right {
          visibility: hidden;
        }`},"08-notifications":{route:`/08-notifications`,title:`Уведомления · Оркестратор`,theme:`light`,state:``,html:`<main class="notif-page">
        <div class="notif-wrap">
          <header class="notif-page-head">
            <span class="eyebrow">S8 · уведомления</span>
            <h1>Уведомления</h1>
            <p>Тост, чат-строка и центр уведомлений.</p>
          </header>
    
          <div class="notif-grid">
            <section class="spec-col" aria-label="Чат-строки">
              <div class="spec-label">Чат-строки</div>
              <div class="chat-surface">
                <div class="chat-line is-success"><i class="i i-check" aria-hidden="true"></i><span>k4694 завершена · 43 мин</span></div>
                <div class="chat-line is-warning"><i class="i i-alert" aria-hidden="true"></i><span>нужно решение: k4618</span></div>
              </div>
            </section>
    
            <div class="notif-col">
              <section aria-label="Центр уведомлений">
                <div class="spec-label">Центр уведомлений</div>
                <div class="notif-center">
                  <div class="notif-head">
                    <span class="notif-title">Уведомления</span>
                    <button class="notif-readall" type="button">Прочитать все</button>
                  </div>
                  <div class="notif-list">
                    <a class="notif-item" href="/03-card-drawer">
                      <span class="notif-icon is-danger" aria-hidden="true"><i class="i i-alert"></i></span>
                      <span class="notif-body">
                        <span class="notif-text">CI на ПР красный — k4687</span>
                        <span class="notif-time">2 мин назад</span>
                      </span>
                      <span class="notif-dot" aria-label="Непрочитанное"></span>
                    </a>
                    <a class="notif-item" href="/09-epic-stack">
                      <span class="notif-icon is-warning" aria-hidden="true"><i class="i i-alert"></i></span>
                      <span class="notif-body">
                        <span class="notif-text">Нужно решение: k4618</span>
                        <span class="notif-time">9 мин назад</span>
                      </span>
                      <span class="notif-dot" aria-label="Непрочитанное"></span>
                    </a>
                    <a class="notif-item" href="/02-board">
                      <span class="notif-icon is-success" aria-hidden="true"><i class="i i-check"></i></span>
                      <span class="notif-body">
                        <span class="notif-text">k4694 завершена</span>
                        <span class="notif-time">43 мин назад</span>
                      </span>
                    </a>
                    <a class="notif-item" href="/03-card-drawer">
                      <span class="notif-icon is-accent" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                      <span class="notif-body">
                        <span class="notif-text">k4687 перешла в Review</span>
                        <span class="notif-time">1 ч назад</span>
                      </span>
                    </a>
                    <a class="notif-item" href="/02-board">
                      <span class="notif-icon is-accent" aria-hidden="true"><i class="i i-activity"></i></span>
                      <span class="notif-body">
                        <span class="notif-text">Пул: Flash 4.1 освободился</span>
                        <span class="notif-time">2 ч назад</span>
                      </span>
                    </a>
                  </div>
                </div>
              </section>
    
              <section aria-label="Тост">
                <div class="spec-label">Тост</div>
                <div class="toast toast--danger" role="status">
                  <button class="toast-close" type="button" aria-label="Закрыть уведомление"><i class="i i-x" aria-hidden="true"></i></button>
                  <div class="toast-head">
                    <i class="i i-alert toast-icon" aria-hidden="true"></i>
                    <span class="toast-title">CI на ПР красный</span>
                  </div>
                  <div class="toast-row">
                    <span class="toast-text">k4687 — открой карточку</span>
                    <span class="toast-actions">
                      <a class="btn btn-ghost btn-accent" href="/03-card-drawer">Открыть</a>
                      <button class="btn btn-ghost" type="button">Скрыть</button>
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </main>`,css:`.notif-page {
          min-height: 100vh;
          padding: 32px 24px;
          background: var(--bg);
        }
    
        .notif-wrap {
          width: 100%;
          max-width: 1100px;
          margin: 0 auto;
        }
    
        .notif-page-head {
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin-bottom: 24px;
        }
    
        .notif-page-head h1 {
          color: var(--text);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          letter-spacing: -0.01em;
        }
    
        .notif-page-head p {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .notif-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 360px;
          align-items: start;
          gap: 48px;
        }
    
        .spec-col {
          min-width: 0;
        }
    
        .spec-label {
          margin-bottom: 8px;
          color: var(--text-dim);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
    
        .chat-surface {
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-panel);
          background: var(--surface);
        }
    
        .chat-line {
          display: flex;
          align-items: center;
          gap: 8px;
          min-height: 44px;
          padding: 0 14px;
          font-size: var(--fs-body);
          line-height: var(--lh-body);
        }
    
        .chat-line + .chat-line {
          border-top: 1px solid var(--border);
        }
    
        .chat-line .i {
          --sz: 16px;
          flex: none;
        }
    
        .chat-line.is-success {
          color: var(--success-ink);
        }
    
        .chat-line.is-warning {
          color: var(--warning-ink);
        }
    
        .notif-col {
          display: flex;
          flex-direction: column;
          gap: 20px;
          min-width: 0;
        }
    
        .notif-item {
          position: relative;
        }
    
        @media (max-width: 960px) {
          .notif-grid {
            grid-template-columns: minmax(0, 1fr);
            gap: 24px;
          }
        }`},"09-epic-stack":{route:`/09-epic-stack`,title:`Стек эпика · Оркестратор`,theme:`light`,state:``,html:`<main class="epic-page">
        <div class="epic-spec">
          <div class="epic-copy">
            <span class="eyebrow">S9 · стек эпика</span>
            <h1>Раскрытый стек</h1>
            <p>Карточка-стопка в колонке Todo. Три слоя со смещением 4 px; по клику стек раскрывается вниз, дочерние карточки идут по ордеру.</p>
    
            <ul class="order-legend">
              <li>
                <span class="order-badge is-static" aria-hidden="true">1</span>
                <div><strong>k4687 · доступна</strong><span class="legend-note">первая в ордере</span></div>
              </li>
              <li>
                <span class="order-badge is-static" aria-hidden="true">2</span>
                <div><strong>k4691 · доступна</strong><span class="legend-note">предыдущая в работе</span></div>
              </li>
              <li class="legend-locked">
                <span class="order-badge is-static is-locked" aria-hidden="true"><i class="i i-lock" style="--sz: 12px"></i></span>
                <div><strong>k4701 · закрыта</strong><span class="legend-note">k4691 ещё не в Pre-release</span></div>
              </li>
            </ul>
          </div>
    
          <section class="column col-standard epic-column" aria-label="Todo">
            <div class="col-head">
              <span class="col-name">Todo</span>
              <span class="count-chip">3</span>
              <span class="col-wip">3 / 6</span>
              <a class="col-add" href="/11-new-card" aria-label="Добавить карточку в Todo"><i class="i i-plus" aria-hidden="true"></i></a>
            </div>
            <div class="col-body epic-col-body">
              <div class="epic-stack">
                <c-task-card id="k4618" type="feat" priority="P1" size="C5" status="suspended" agent="lead" time="~40 мин" title="EPIC: оркестратор как плагин" epic="mint" stack="3"></c-task-card>
    
                <div class="stack-children">
                  <div class="stack-child">
                    <span class="order-badge" aria-hidden="true">1</span>
                    <c-task-card id="k4687" type="feat" priority="P1" size="C3" status="running" agent="coder-1m" time="~21 мин" title="Флоу + store: событие двигает карточку" epic="mint" epicRole="child"></c-task-card>
                  </div>
                  <div class="stack-child">
                    <span class="order-badge" aria-hidden="true">2</span>
                    <c-task-card id="k4691" type="tech" priority="P2" size="C1" status="waiting" agent="coder-2l" time="~12 мин" title="Pool: убрать MAX_POOL" epic="mint" epicRole="child"></c-task-card>
                  </div>
                  <div class="stack-child is-locked">
                    <span class="order-badge is-locked" aria-hidden="true">3</span>
                    <c-task-card id="k4701" type="feat" priority="P1" size="C2" status="waiting" agent="coder-3o" time="~12 мин" title="Drawer: мета и prev/next" epic="mint" epicRole="child"></c-task-card>
                    <span class="lock-mark" title="Доступно после перехода k4691 в Pre-release" aria-hidden="true"><i class="i i-lock"></i></span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>`,css:`.epic-page {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 100vh;
          padding: 32px 24px;
          background: var(--surface-2);
        }
    
        .epic-spec {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 280px;
          align-items: center;
          gap: 64px;
          width: 100%;
          max-width: 980px;
        }
    
        .epic-copy {
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
        }
    
        .epic-copy h1 {
          color: var(--text);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          letter-spacing: -0.01em;
        }
    
        .epic-copy p {
          max-width: 48ch;
          color: var(--text-dim);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
        }
    
        .order-legend {
          display: flex;
          flex-direction: column;
          gap: 10px;
          margin-top: 8px;
        }
    
        .order-legend li {
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
    
        .order-legend strong {
          display: block;
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
        }
    
        .order-legend .legend-note {
          display: block;
          color: var(--text-dim);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .order-legend .legend-locked strong {
          color: var(--text-dim);
        }
    
        .epic-column {
          justify-self: end;
        }
    
        .epic-col-body {
          flex: none;
          height: auto;
          overflow: visible;
        }
    
        .epic-stack {
          display: flex;
          flex-direction: column;
          max-height: 420px;
          overflow-x: hidden;
          overflow-y: auto;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .stack-children {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: 8px;
          padding-left: 18px;
        }
    
        .stack-children::before {
          content: "";
          position: absolute;
          top: -6px;
          bottom: 26px;
          left: 9px;
          width: 1px;
          background: var(--border);
        }
    
        .stack-child {
          position: relative;
        }
    
        .order-badge {
          position: absolute;
          top: 8px;
          left: 0;
          z-index: 2;
          display: grid;
          place-items: center;
          width: 22px;
          height: 22px;
          border: 2px solid var(--surface);
          border-radius: 50%;
          background: var(--accent-soft);
          color: var(--accent-ink);
          font-size: var(--fs-small);
          line-height: 1;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .order-badge.is-static {
          position: static;
          flex: none;
        }
    
        .order-badge.is-locked {
          background: var(--surface-2);
          color: var(--text-dim);
        }
    
        .lock-mark {
          position: absolute;
          right: 10px;
          bottom: 10px;
          z-index: 3;
          display: grid;
          place-items: center;
          width: 22px;
          height: 22px;
          border: 1px solid var(--border);
          border-radius: 50%;
          background: var(--surface);
          color: var(--warning);
        }
    
        .lock-mark .i {
          --sz: 12px;
        }
    
        .stack-child.is-locked > a {
          --text: var(--text-dim);
          --text-muted: var(--text-dim);
          --surface: var(--bg);
          --surface-2: var(--bg);
          pointer-events: none;
        }
    
        .stack-child.is-locked .status-i {
          animation: none;
        }
    
        @media (max-width: 900px) {
          .epic-spec {
            grid-template-columns: minmax(0, 1fr);
            gap: 24px;
          }
    
          .epic-column {
            justify-self: start;
          }
        }`},"10-states":{route:`/10-states`,title:`Служебные состояния · Оркестратор`,theme:`light`,state:``,html:`<main class="states-page">
        <header class="states-head">
          <span class="eyebrow">S10 · служебные состояния</span>
          <h1>Служебные состояния</h1>
          <p>Загрузка, пусто, ошибка и нет связи с плагином для доски, Triage и метрик.</p>
        </header>
    
        <div class="states-grid">
          <section class="state-panel" aria-label="Загрузка">
            <div class="state-label">Загрузка</div>
            <div class="state-body" role="status" aria-busy="true" aria-label="Загрузка доски. Скелетоны карточек.">
              <div class="sk-col" aria-hidden="true">
                <div class="sk-col-head">
                  <span class="sk sk-id"></span>
                  <span class="sk sk-pill"></span>
                  <span class="sk sk-w30"></span>
                </div>
                <div class="sk-card">
                  <div class="sk-top"><span class="sk sk-id"></span><span class="sk sk-chip"></span><span class="sk sk-pill"></span></div>
                  <span class="sk sk-title"></span>
                  <span class="sk sk-title short"></span>
                  <div class="sk-meta"><span class="sk sk-av"></span><span class="sk sk-w30"></span><span class="sk sk-w20"></span></div>
                </div>
                <div class="sk-card">
                  <div class="sk-top"><span class="sk sk-id"></span><span class="sk sk-chip"></span><span class="sk sk-pill"></span></div>
                  <span class="sk sk-title"></span>
                  <span class="sk sk-title short"></span>
                  <div class="sk-meta"><span class="sk sk-av"></span><span class="sk sk-w40"></span><span class="sk sk-w20"></span></div>
                </div>
                <div class="sk-card">
                  <div class="sk-top"><span class="sk sk-id"></span><span class="sk sk-chip"></span><span class="sk sk-pill"></span></div>
                  <span class="sk sk-title"></span>
                  <span class="sk sk-title short"></span>
                  <div class="sk-meta"><span class="sk sk-av"></span><span class="sk sk-w30"></span><span class="sk sk-w20"></span></div>
                </div>
                <div class="sk-card">
                  <div class="sk-top"><span class="sk sk-id"></span><span class="sk sk-chip"></span><span class="sk sk-pill"></span></div>
                  <span class="sk sk-title"></span>
                  <span class="sk sk-title short"></span>
                  <div class="sk-meta"><span class="sk sk-av"></span><span class="sk sk-w40"></span><span class="sk sk-w20"></span></div>
                </div>
              </div>
            </div>
          </section>
    
          <section class="state-panel" aria-label="Пусто">
            <div class="state-label">Пусто</div>
            <div class="state-body is-center">
              <svg class="empty-art" viewBox="0 0 160 112" role="img" aria-label="Пустой лоток с карточками">
                <ellipse cx="80" cy="99" rx="52" ry="6" fill="var(--surface-2)"/>
                <g transform="rotate(-7 58 54)">
                  <rect x="44" y="24" width="36" height="46" rx="7" fill="var(--type-feat-bg)" stroke="var(--type-feat-strip)"/>
                  <rect x="50" y="32" width="16" height="4" rx="2" fill="var(--surface)"/>
                  <rect x="50" y="40" width="22" height="4" rx="2" fill="var(--surface)" opacity=".85"/>
                  <rect x="50" y="48" width="18" height="4" rx="2" fill="var(--surface)" opacity=".7"/>
                </g>
                <g transform="rotate(7 104 54)">
                  <rect x="84" y="22" width="36" height="46" rx="7" fill="var(--type-ci-bg)" stroke="var(--type-ci-strip)"/>
                  <rect x="90" y="30" width="18" height="4" rx="2" fill="var(--surface)"/>
                  <rect x="90" y="38" width="22" height="4" rx="2" fill="var(--surface)" opacity=".85"/>
                  <rect x="90" y="46" width="14" height="4" rx="2" fill="var(--surface)" opacity=".7"/>
                </g>
                <rect x="60" y="30" width="42" height="48" rx="8" fill="var(--accent-soft)" stroke="var(--accent-soft)"/>
                <rect x="67" y="39" width="20" height="4" rx="2" fill="var(--surface)"/>
                <rect x="67" y="47" width="28" height="4" rx="2" fill="var(--surface)" opacity=".85"/>
                <rect x="67" y="55" width="16" height="4" rx="2" fill="var(--surface)" opacity=".7"/>
                <path d="M30 64 H64 L72 76 H88 L96 64 H130 V88 A10 10 0 0 1 120 98 H40 A10 10 0 0 1 30 88 Z" fill="var(--surface)" stroke="var(--border-strong)" stroke-width="1.5" stroke-linejoin="round"/>
                <path d="M30 64 H64 L72 76 H88 L96 64 H130" fill="none" stroke="var(--border)" stroke-width="1.5" stroke-linejoin="round"/>
              </svg>
              <h2 class="state-title">Разбирать нечего</h2>
              <p class="state-text">В Triage нет новых карточек. Приём из Triage открыт — как только появится задача, она окажется здесь.</p>
              <a class="btn btn-primary" href="/11-new-card"><i class="i i-plus" aria-hidden="true"></i>Создать карточку</a>
            </div>
          </section>
    
          <section class="state-panel" aria-label="Ошибка">
            <div class="state-label">Ошибка</div>
            <div class="state-body is-center">
              <span class="error-icon" aria-hidden="true"><i class="i i-alert"></i></span>
              <h2 class="state-title">Не удалось загрузить доску</h2>
              <p class="state-text">Сервис оркестратора не отвечает. Карточки не потеряны — проверьте соединение и повторите попытку.</p>
              <div class="error-actions">
                <button class="btn btn-primary" type="button"><i class="i i-refresh" aria-hidden="true"></i>Повторить</button>
                <button class="btn btn-secondary" type="button">Показать лог</button>
              </div>
            </div>
          </section>
          <section class="state-panel" aria-label="Нет связи">
            <div class="state-label">Нет связи</div>
            <div class="state-body">
              <div class="offline-wrap">
                <div class="offline-bar" role="status">
                  <i class="i i-alert" aria-hidden="true"></i>
                  <span>Нет связи с плагином — данные могли устареть</span>
                  <button class="btn btn-secondary btn-sm" type="button"><i class="i i-refresh" aria-hidden="true"></i>Повторить</button>
                </div>
                <div class="offline-snapshot" aria-hidden="true">
                  <div class="offline-col">
                    <span class="offline-col-title">In Progress</span>
                    <span class="offline-card"></span>
                    <span class="offline-card"></span>
                  </div>
                  <div class="offline-col">
                    <span class="offline-col-title">Review</span>
                    <span class="offline-card"></span>
                  </div>
                </div>
                <p class="offline-note">Доска остаётся по последнему снимку; изменения недоступны до восстановления связи.</p>
              </div>
            </div>
          </section>
        </div>
    
        <div class="inline-states">
          <div class="inline-item">
            <span class="inline-label">Вложения · пусто</span>
            <div class="inline-card">
              <div class="inline-drop" aria-hidden="true"><i class="i i-upload"></i></div>
              <div class="inline-copy">
                <h3>Картинок нет — перетащи сюда</h3>
                <p>PNG, JPG или SVG · до 10 файлов, 5 МБ каждый</p>
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Добавить</button>
              </div>
            </div>
          </div>
    
          <div class="inline-item">
            <span class="inline-label">Метрика · пусто</span>
            <div class="inline-card">
              <div class="inline-icon" aria-hidden="true"><i class="i i-chart"></i></div>
              <div class="inline-copy">
                <h3>нет данных: нужен замер</h3>
                <p>Метрика появится после первой закрытой итерации с замером t_code и t_review.</p>
              </div>
            </div>
          </div>
        </div>
      </main>`,css:`.states-page {
          display: flex;
          flex-direction: column;
          gap: 16px;
          height: 100vh;
          min-height: 720px;
          overflow: hidden;
          padding: 24px;
          background: var(--bg);
        }
    
        .states-head {
          display: flex;
          flex-direction: column;
          gap: 4px;
          flex: none;
        }
    
        .states-head h1 {
          color: var(--text);
          font-size: var(--fs-h1);
          line-height: var(--lh-h1);
          font-weight: 600;
          letter-spacing: -0.01em;
        }
    
        .states-head p {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .states-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          flex: 1;
          min-height: 0;
        }
    
        .state-panel {
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 0;
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-panel);
          background: var(--surface);
        }
    
        .state-label {
          display: flex;
          align-items: center;
          gap: 8px;
          flex: none;
          height: 40px;
          padding: 0 16px;
          border-bottom: 1px solid var(--border);
          color: var(--text-dim);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
    
        .state-body {
          display: flex;
          flex: 1;
          flex-direction: column;
          gap: 12px;
          min-height: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 16px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .state-body.is-center {
          align-items: center;
          justify-content: center;
          text-align: center;
        }
    
        /* Загрузка */
    
        .sk-col {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding: 8px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .sk-col-head {
          display: flex;
          align-items: center;
          gap: 6px;
          height: 28px;
        }
    
        .sk-card {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-height: 84px;
          padding: 10px 12px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--surface);
        }
    
        .sk {
          display: block;
          height: 8px;
          border-radius: 4px;
          background: var(--surface-2);
          animation: sk-pulse 1.6s ease-in-out infinite;
        }
    
        .sk-line { width: 100%; }
        .sk-title { width: 86%; height: 10px; }
        .sk-title.short { width: 58%; }
        .sk-id { width: 34px; height: 10px; }
        .sk-chip { width: 24px; height: 18px; border-radius: var(--r-chip); }
        .sk-pill { width: 26px; height: 16px; border-radius: var(--r-chip); }
    
        .sk-top {
          display: flex;
          align-items: center;
          gap: 6px;
          height: 18px;
        }
    
        .sk-top .sk-pill {
          margin-left: auto;
        }
    
        .sk-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: auto;
        }
    
        .sk-av {
          width: 14px;
          height: 14px;
          flex: none;
          border-radius: 50%;
        }
    
        .sk-w20 { width: 20%; }
        .sk-w30 { width: 30%; }
        .sk-w40 { width: 40%; }
        .sk-w60 { width: 60%; }
        .sk-w70 { width: 70%; }
        .sk-w80 { width: 80%; }
    
        .sk-card:nth-child(2) .sk { animation-delay: 0.15s; }
        .sk-card:nth-child(3) .sk { animation-delay: 0.3s; }
        .sk-card:nth-child(4) .sk { animation-delay: 0.45s; }
    
        @keyframes sk-pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.45; }
        }
    
        /* Пусто и ошибка */
    
        .empty-art {
          width: 156px;
          height: auto;
          flex: none;
          margin-bottom: 4px;
        }
    
        .state-title {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
          text-wrap: balance;
        }
    
        .state-text {
          max-width: 36ch;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          text-wrap: pretty;
        }
    
        .state-body .btn {
          margin-top: 4px;
        }
    
        .error-icon {
          display: grid;
          place-items: center;
          width: 44px;
          height: 44px;
          flex: none;
          border-radius: 50%;
          background: var(--danger-soft);
          color: var(--danger);
        }
    
        .error-icon .i {
          --sz: 22px;
        }
    
        .error-actions {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 6px;
        }
    
        /* Встроенные пустые состояния */
    
        .inline-states {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
          flex: none;
        }
    
        .inline-item {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-width: 0;
        }
    
        .inline-label {
          color: var(--text-dim);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
    
        .inline-card {
          display: flex;
          align-items: center;
          gap: 14px;
          min-width: 0;
          padding: 12px 14px;
          border: 1px solid var(--border);
          border-radius: var(--r-panel);
          background: var(--surface);
        }
    
        .inline-drop,
        .inline-icon {
          display: grid;
          place-items: center;
          width: 72px;
          height: 72px;
          flex: none;
          border-radius: var(--r-card);
        }
    
        .inline-drop {
          border: 1px dashed var(--border-strong);
          background: var(--bg);
          color: var(--text-muted);
        }
    
        .inline-icon {
          background: var(--surface-2);
          color: var(--text-muted);
        }
    
        .inline-drop .i,
        .inline-icon .i {
          --sz: 22px;
        }
    
        .inline-copy {
          min-width: 0;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 2px;
        }
    
        .inline-copy h3 {
          color: var(--text);
          font-size: var(--fs-body);
          line-height: var(--lh-body);
          font-weight: 600;
        }
    
        .inline-copy p {
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .inline-copy .btn {
          margin-top: 6px;
        }
    
        /* Нет связи с плагином */
    
        .offline-wrap {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
    
        .offline-bar {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          padding: 10px 12px;
          border: 1px solid var(--warning);
          border-left-width: 4px;
          border-radius: var(--r-card);
          background: var(--warning-soft);
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .offline-bar > .i {
          --sz: 16px;
          flex: none;
          color: var(--warning);
        }
    
        .offline-bar span {
          flex: 1 1 150px;
          min-width: 0;
        }
    
        .offline-bar .btn {
          flex: none;
        }
    
        .offline-snapshot {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
    
        .offline-col {
          min-width: 0;
          padding: 8px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .offline-col-title {
          display: block;
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-weight: 600;
        }
    
        .offline-card {
          display: block;
          height: 34px;
          margin-top: 6px;
          border: 1px solid var(--border);
          border-radius: 6px;
          background: var(--surface);
        }
    
        .offline-note {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }`},"06b-roles-soul":{route:`/06b-roles-soul`,title:`Роли и Соул · Оркестратор`,theme:`light`,state:`default`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под настройками" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="rs-title">
        <div class="modal-head">
          <div class="rs-head-left">
            <a class="btn btn-ghost btn-sm rs-back" href="/06-settings"><i class="i i-arrow-left" aria-hidden="true"></i>Настройки</a>
            <h1 class="modal-title" id="rs-title">Роли и Соул</h1>
          </div>
          <a class="btn-icon" href="/02-board" aria-label="Закрыть настройки"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="rs-body">
          <div class="rs-cols">
            <aside class="rs-roles" aria-label="Роли">
              <div class="rs-roles-head">
                <span class="rs-kicker">Роли</span>
                <span class="count-chip">4</span>
              </div>
              <div class="rs-role-list">
                <button class="role-item" type="button" data-role="coder">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-cpu"></i></span><span class="role-name">Кодер</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">3 вставки</span></span>
                </button>
                <button class="role-item" type="button" data-role="reviewer">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-eye"></i></span><span class="role-name">Ревьюер</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">1 вставка</span></span>
                </button>
                <button class="role-item" type="button" data-role="tester">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-shield"></i></span><span class="role-name">Тестировщик</span></span>
                  <span class="role-badges"><span class="role-badge is-empty">Соул пуст</span><span class="role-count">0 вставок</span></span>
                </button>
                <button class="role-item" type="button" data-role="orchestrator">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-user"></i></span><span class="role-name">Оркестратор</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">2 вставки</span></span>
                </button>
              </div>
            </aside>
    
            <section class="rs-main" aria-label="Соул владельца">
              <div class="rs-main-head">
                <div>
                  <div class="rs-kicker">Соул владельца</div>
                  <h2 class="rs-role-title"><span class="role-name-default">Кодер</span><span class="role-name-empty">Тестировщик</span></h2>
                </div>
                <span class="tag">Markdown</span>
              </div>
    
              <div class="rs-editor-wrap">
                <div class="md-editor rs-editor">
                  <div class="md-toolbar" role="toolbar" aria-label="Форматирование Соула">
                    <button class="md-btn" type="button" aria-label="Жирный">B</button>
                    <button class="md-btn" type="button" aria-label="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                    <button class="md-btn" type="button" aria-label="Код">&lt;/&gt;</button>
                    <button class="md-btn" type="button" aria-label="Предпросмотр"><i class="i i-eye" aria-hidden="true"></i></button>
                  </div>
                  <textarea class="md-area" aria-label="Соул владельца — Кодер" spellcheck="false">## Роль
    Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.
    
    ## Правила
    - Сначала прочитай карточку и её файл задачи
    - Не коммить в main; работай в своём worktree
    - Если план не помещается в заход — верни карточку в Triage
    - В отчёте: что изменил, чем проверил, что осталось
    
    ## Стиль
    Пиши коротко и по делу. Не меняй чужие файлы.</textarea>
                </div>
              </div>
    
              <div class="soul-empty" role="status">
                <span class="soul-empty-icon" aria-hidden="true"><i class="i i-user"></i></span>
                <p class="soul-empty-text">Соул роли пуст — агент получит только инжект</p>
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Написать Соул</button>
              </div>
    
              <p class="rs-main-hint">Порядок в итоговом брифе: Соул → вставки → инжект → задание.</p>
            </section>
    
            <aside class="rs-feed" aria-label="Вставки оркестратора">
              <div class="rs-feed-head">
                <span class="rs-feed-title">Вставки оркестратора</span>
                <span class="count-chip feed-count-default">3</span>
                <span class="count-chip feed-count-empty">0</span>
              </div>
    
              <div class="insert-list">
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">lead</span>
                    <span class="insert-time">12 мин назад</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">Не трогай чужие миграции и <span class="code">pom.xml</span> без явной задачи.</p>
                </article>
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">lead</span>
                    <span class="insert-time">2 ч назад</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">Два падения — вернуть карточку с логом, не ретраить.</p>
                </article>
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">владелец</span>
                    <span class="insert-time">вчера</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">UI-карточки — только моделям с картинками.</p>
                </article>
              </div>
    
              <div class="insert-empty" role="status">
                <i class="i i-layers" aria-hidden="true"></i>
                <span>Вставок пока нет — добавьте первую.</span>
              </div>
    
              <div class="insert-add">
                <label class="rs-field-label" for="insert-text">Добавить вставку</label>
                <textarea class="insert-input" id="insert-text" placeholder="Короткое правило для роли…" spellcheck="false"></textarea>
                <div class="insert-add-row">
                  <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Добавить</button>
                </div>
              </div>
            </aside>
          </div>
    
          <details class="brief-preview" open>
            <summary class="brief-summary">
              <span class="brief-summary-main">
                <span class="brief-title">Предпросмотр итогового брифа</span>
                <span class="brief-meta brief-meta-default">4 части · 612 знаков</span>
                <span class="brief-meta brief-meta-empty">2 части · 148 знаков</span>
              </span>
              <i class="i i-chev-down brief-chevron" aria-hidden="true"></i>
            </summary>
            <div class="brief-body">
              <div class="brief-flow brief-flow-default">
                <section class="brief-block">
                  <span class="brief-label">Соул</span>
                  <p class="brief-text">Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Вставки</span>
                  <p class="brief-text">3 вставки: чужие миграции не трогать; два падения — вернуть карточку; UI — только моделям с картинками.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Инжект</span>
                  <p class="brief-text">Правила проекта: карточка → план → апрув → код → отчёт → тесты.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Задание</span>
                  <p class="brief-text">k4687 · Флоу + store: событие двигает карточку.</p>
                </section>
              </div>
    
              <div class="brief-flow brief-flow-empty">
                <section class="brief-block">
                  <span class="brief-label">Соул</span>
                  <p class="brief-text">не задан</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Вставки</span>
                  <p class="brief-text">0 вставок</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Инжект</span>
                  <p class="brief-text">Правила проекта: карточка → план → апрув → код → отчёт → тесты.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Задание</span>
                  <p class="brief-text">k4687 · Флоу + store: событие двигает карточку.</p>
                </section>
              </div>
            </div>
          </details>
        </div>
    
        <div class="modal-foot">
          <details class="rs-history-drop">
            <summary class="link rs-history"><i class="i i-clock" aria-hidden="true"></i>История версий</summary>
            <div class="rs-history-pop">
              <div class="rs-history-pop-head">
                <span>Снапшоты</span>
                <a class="link" href="/06c-roles-history">Открыть полностью</a>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v12 <span class="tag">текущая</span></span>
                  <span class="rs-snapshot-meta">владелец · 17.12.2026, 14:20</span>
                </div>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v11</span>
                  <span class="rs-snapshot-meta">lead · 16.12.2026, 19:20</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v10</span>
                  <span class="rs-snapshot-meta">lead · 16.12.2026, 18:05</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v9</span>
                  <span class="rs-snapshot-meta">lead · 15.12.2026, 11:40</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
            </div>
          </details>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/06-settings">Отмена</a>
            <button class="btn btn-primary" type="button"><i class="i i-check" aria-hidden="true"></i>Сохранить</button>
          </div>
        </div>
      </div>`,css:`.rs-head-left {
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
        }`},"06b-roles-soul-dark":{route:`/06b-roles-soul-dark`,title:`Роли и Соул — тёмная тема · Оркестратор`,theme:`dark`,state:`default`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board-dark" title="Доска под настройками" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="rs-title">
        <div class="modal-head">
          <div class="rs-head-left">
            <a class="btn btn-ghost btn-sm rs-back" href="/06-settings"><i class="i i-arrow-left" aria-hidden="true"></i>Настройки</a>
            <h1 class="modal-title" id="rs-title">Роли и Соул</h1>
          </div>
          <a class="btn-icon" href="/02-board-dark" aria-label="Закрыть настройки"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="rs-body">
          <div class="rs-cols">
            <aside class="rs-roles" aria-label="Роли">
              <div class="rs-roles-head">
                <span class="rs-kicker">Роли</span>
                <span class="count-chip">4</span>
              </div>
              <div class="rs-role-list">
                <button class="role-item" type="button" data-role="coder">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-cpu"></i></span><span class="role-name">Кодер</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">3 вставки</span></span>
                </button>
                <button class="role-item" type="button" data-role="reviewer">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-eye"></i></span><span class="role-name">Ревьюер</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">1 вставка</span></span>
                </button>
                <button class="role-item" type="button" data-role="tester">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-shield"></i></span><span class="role-name">Тестировщик</span></span>
                  <span class="role-badges"><span class="role-badge is-empty">Соул пуст</span><span class="role-count">0 вставок</span></span>
                </button>
                <button class="role-item" type="button" data-role="orchestrator">
                  <span class="role-top"><span class="role-icon" aria-hidden="true"><i class="i i-user"></i></span><span class="role-name">Оркестратор</span></span>
                  <span class="role-badges"><span class="role-badge">Соул владельца</span><span class="role-count">2 вставки</span></span>
                </button>
              </div>
            </aside>
    
            <section class="rs-main" aria-label="Соул владельца">
              <div class="rs-main-head">
                <div>
                  <div class="rs-kicker">Соул владельца</div>
                  <h2 class="rs-role-title"><span class="role-name-default">Кодер</span><span class="role-name-empty">Тестировщик</span></h2>
                </div>
                <span class="tag">Markdown</span>
              </div>
    
              <div class="rs-editor-wrap">
                <div class="md-editor rs-editor">
                  <div class="md-toolbar" role="toolbar" aria-label="Форматирование Соула">
                    <button class="md-btn" type="button" aria-label="Жирный">B</button>
                    <button class="md-btn" type="button" aria-label="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                    <button class="md-btn" type="button" aria-label="Код">&lt;/&gt;</button>
                    <button class="md-btn" type="button" aria-label="Предпросмотр"><i class="i i-eye" aria-hidden="true"></i></button>
                  </div>
                  <textarea class="md-area" aria-label="Соул владельца — Кодер" spellcheck="false">## Роль
    Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.
    
    ## Правила
    - Сначала прочитай карточку и её файл задачи
    - Не коммить в main; работай в своём worktree
    - Если план не помещается в заход — верни карточку в Triage
    - В отчёте: что изменил, чем проверил, что осталось
    
    ## Стиль
    Пиши коротко и по делу. Не меняй чужие файлы.</textarea>
                </div>
              </div>
    
              <div class="soul-empty" role="status">
                <span class="soul-empty-icon" aria-hidden="true"><i class="i i-user"></i></span>
                <p class="soul-empty-text">Соул роли пуст — агент получит только инжект</p>
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Написать Соул</button>
              </div>
    
              <p class="rs-main-hint">Порядок в итоговом брифе: Соул → вставки → инжект → задание.</p>
            </section>
    
            <aside class="rs-feed" aria-label="Вставки оркестратора">
              <div class="rs-feed-head">
                <span class="rs-feed-title">Вставки оркестратора</span>
                <span class="count-chip feed-count-default">3</span>
                <span class="count-chip feed-count-empty">0</span>
              </div>
    
              <div class="insert-list">
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">lead</span>
                    <span class="insert-time">12 мин назад</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">Не трогай чужие миграции и <span class="code">pom.xml</span> без явной задачи.</p>
                </article>
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">lead</span>
                    <span class="insert-time">2 ч назад</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">Два падения — вернуть карточку с логом, не ретраить.</p>
                </article>
                <article class="insert-card">
                  <div class="insert-meta">
                    <span class="insert-author">владелец</span>
                    <span class="insert-time">вчера</span>
                    <button class="insert-remove" type="button">убрать</button>
                  </div>
                  <p class="insert-text">UI-карточки — только моделям с картинками.</p>
                </article>
              </div>
    
              <div class="insert-empty" role="status">
                <i class="i i-layers" aria-hidden="true"></i>
                <span>Вставок пока нет — добавьте первую.</span>
              </div>
    
              <div class="insert-add">
                <label class="rs-field-label" for="insert-text">Добавить вставку</label>
                <textarea class="insert-input" id="insert-text" placeholder="Короткое правило для роли…" spellcheck="false"></textarea>
                <div class="insert-add-row">
                  <button class="btn btn-secondary btn-sm" type="button"><i class="i i-plus" aria-hidden="true"></i>Добавить</button>
                </div>
              </div>
            </aside>
          </div>
    
          <details class="brief-preview" open>
            <summary class="brief-summary">
              <span class="brief-summary-main">
                <span class="brief-title">Предпросмотр итогового брифа</span>
                <span class="brief-meta brief-meta-default">4 части · 612 знаков</span>
                <span class="brief-meta brief-meta-empty">2 части · 148 знаков</span>
              </span>
              <i class="i i-chev-down brief-chevron" aria-hidden="true"></i>
            </summary>
            <div class="brief-body">
              <div class="brief-flow brief-flow-default">
                <section class="brief-block">
                  <span class="brief-label">Соул</span>
                  <p class="brief-text">Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Вставки</span>
                  <p class="brief-text">3 вставки: чужие миграции не трогать; два падения — вернуть карточку; UI — только моделям с картинками.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Инжект</span>
                  <p class="brief-text">Правила проекта: карточка → план → апрув → код → отчёт → тесты.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Задание</span>
                  <p class="brief-text">k4687 · Флоу + store: событие двигает карточку.</p>
                </section>
              </div>
    
              <div class="brief-flow brief-flow-empty">
                <section class="brief-block">
                  <span class="brief-label">Соул</span>
                  <p class="brief-text">не задан</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Вставки</span>
                  <p class="brief-text">0 вставок</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Инжект</span>
                  <p class="brief-text">Правила проекта: карточка → план → апрув → код → отчёт → тесты.</p>
                </section>
                <span class="brief-arrow" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <section class="brief-block">
                  <span class="brief-label">Задание</span>
                  <p class="brief-text">k4687 · Флоу + store: событие двигает карточку.</p>
                </section>
              </div>
            </div>
          </details>
        </div>
    
        <div class="modal-foot">
          <details class="rs-history-drop">
            <summary class="link rs-history"><i class="i i-clock" aria-hidden="true"></i>История версий</summary>
            <div class="rs-history-pop">
              <div class="rs-history-pop-head">
                <span>Снапшоты</span>
                <a class="link" href="/06c-roles-history-dark">Открыть полностью</a>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v12 <span class="tag">текущая</span></span>
                  <span class="rs-snapshot-meta">владелец · 17.12.2026, 14:20</span>
                </div>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v11</span>
                  <span class="rs-snapshot-meta">lead · 16.12.2026, 19:20</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v10</span>
                  <span class="rs-snapshot-meta">lead · 16.12.2026, 18:05</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
              <div class="rs-snapshot">
                <div class="rs-snapshot-main">
                  <span class="rs-snapshot-ver">v9</span>
                  <span class="rs-snapshot-meta">lead · 15.12.2026, 11:40</span>
                </div>
                <button class="btn btn-secondary" type="button">Восстановить</button>
              </div>
            </div>
          </details>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/06-settings">Отмена</a>
            <button class="btn btn-primary" type="button"><i class="i i-check" aria-hidden="true"></i>Сохранить</button>
          </div>
        </div>
      </div>`,css:`.rs-head-left {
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
        }`},"06c-roles-history":{route:`/06c-roles-history`,title:`История версий · Оркестратор`,theme:`light`,state:``,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под настройками" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="hist-title">
        <div class="modal-head">
          <div class="hist-head-left">
            <a class="btn btn-ghost btn-sm hist-back" href="/06b-roles-soul"><i class="i i-arrow-left" aria-hidden="true"></i>Роли и Соул</a>
            <h1 class="modal-title" id="hist-title">История версий</h1>
          </div>
          <a class="btn-icon" href="/06b-roles-soul" aria-label="Закрыть историю версий"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="hist-body">
          <aside class="hist-list" aria-label="Версии роли Кодер">
            <div class="hist-list-head">
              <span class="hist-kicker">Роль</span>
              <span class="hist-role">Кодер</span>
              <span class="tag">3 вставки</span>
            </div>
            <p class="hist-list-hint">Выберите версию, чтобы посмотреть изменения.</p>
    
            <div class="hist-items">
              <button class="hist-item" type="button">
                <span class="hist-version">v12 <span class="tag">текущая</span></span>
                <span class="hist-meta">17.12.2026, 14:20 · владелец</span>
                <span class="hist-summary">Вставка про UI-карточки</span>
              </button>
              <button class="hist-item is-selected" type="button" aria-current="true">
                <span class="hist-version">v11</span>
                <span class="hist-meta">16.12.2026, 19:20 · lead</span>
                <span class="hist-summary">Уточнили границы среза и правило про чужие файлы</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v10</span>
                <span class="hist-meta">16.12.2026, 18:05 · lead</span>
                <span class="hist-summary">Правило про два падения</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v9</span>
                <span class="hist-meta">15.12.2026, 11:40 · lead</span>
                <span class="hist-summary">Первая версия Соула Кодера</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v8</span>
                <span class="hist-meta">14.12.2026, 16:10 · владелец</span>
                <span class="hist-summary">Импорт правил из инжекта</span>
              </button>
            </div>
          </aside>
    
          <section class="hist-detail" aria-label="Изменения версии v11">
            <div class="hist-detail-head">
              <div>
                <div class="hist-kicker">Версия v11</div>
                <h2 class="hist-title">Уточнили границы среза</h2>
                <p class="hist-sub">16.12.2026, 19:20 · lead</p>
              </div>
              <span class="tag">Соул и вставки</span>
            </div>
    
            <section class="hist-section" aria-label="Изменения Соула">
              <h3 class="hist-section-title">Соул</h3>
              <div class="hist-diff" role="group" aria-label="Диф Соула версии v11">
                <div class="hist-line"><span class="hist-sign"></span><code>## Роль</code></div>
                <div class="hist-line is-del"><span class="hist-sign">−</span><code>Ты — кодер оркестратора. Делаешь срез по карточке.</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.</code></div>
                <div class="hist-line"><span class="hist-sign"></span><code>## Правила</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>- Не меняй чужие файлы</code></div>
                <div class="hist-line"><span class="hist-sign"></span><code>## Стиль</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>Пиши коротко и по делу.</code></div>
              </div>
            </section>
    
            <section class="hist-section" aria-label="Изменения вставок">
              <h3 class="hist-section-title">Вставки</h3>
              <div class="hist-same">Версия v11 не меняла вставки — их две, как в v10.</div>
            </section>
    
            <div class="hist-detail-foot">
              <span class="hist-hint">Восстановление создаст новую версию — текущая не пропадёт.</span>
              <div class="modal-actions">
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-copy" aria-hidden="true"></i>Сравнить с текущей</button>
                <button class="btn btn-primary btn-sm" type="button"><i class="i i-refresh" aria-hidden="true"></i>Восстановить</button>
              </div>
            </div>
          </section>
        </div>
    
        <div class="modal-foot">
          <span class="hist-foot-hint">Версии хранятся 30 дней · восстановление обратимо</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/06b-roles-soul">Закрыть</a>
          </div>
        </div>
      </div>`,css:`.hist-head-left {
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
        }`},"06c-roles-history-dark":{route:`/06c-roles-history-dark`,title:`История версий — тёмная тема · Оркестратор`,theme:`dark`,state:``,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board-dark" title="Доска под настройками" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="hist-title">
        <div class="modal-head">
          <div class="hist-head-left">
            <a class="btn btn-ghost btn-sm hist-back" href="/06b-roles-soul-dark"><i class="i i-arrow-left" aria-hidden="true"></i>Роли и Соул</a>
            <h1 class="modal-title" id="hist-title">История версий</h1>
          </div>
          <a class="btn-icon" href="/06b-roles-soul-dark" aria-label="Закрыть историю версий"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="hist-body">
          <aside class="hist-list" aria-label="Версии роли Кодер">
            <div class="hist-list-head">
              <span class="hist-kicker">Роль</span>
              <span class="hist-role">Кодер</span>
              <span class="tag">3 вставки</span>
            </div>
            <p class="hist-list-hint">Выберите версию, чтобы посмотреть изменения.</p>
    
            <div class="hist-items">
              <button class="hist-item" type="button">
                <span class="hist-version">v12 <span class="tag">текущая</span></span>
                <span class="hist-meta">17.12.2026, 14:20 · владелец</span>
                <span class="hist-summary">Вставка про UI-карточки</span>
              </button>
              <button class="hist-item is-selected" type="button" aria-current="true">
                <span class="hist-version">v11</span>
                <span class="hist-meta">16.12.2026, 19:20 · lead</span>
                <span class="hist-summary">Уточнили границы среза и правило про чужие файлы</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v10</span>
                <span class="hist-meta">16.12.2026, 18:05 · lead</span>
                <span class="hist-summary">Правило про два падения</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v9</span>
                <span class="hist-meta">15.12.2026, 11:40 · lead</span>
                <span class="hist-summary">Первая версия Соула Кодера</span>
              </button>
              <button class="hist-item" type="button">
                <span class="hist-version">v8</span>
                <span class="hist-meta">14.12.2026, 16:10 · владелец</span>
                <span class="hist-summary">Импорт правил из инжекта</span>
              </button>
            </div>
          </aside>
    
          <section class="hist-detail" aria-label="Изменения версии v11">
            <div class="hist-detail-head">
              <div>
                <div class="hist-kicker">Версия v11</div>
                <h2 class="hist-title">Уточнили границы среза</h2>
                <p class="hist-sub">16.12.2026, 19:20 · lead</p>
              </div>
              <span class="tag">Соул и вставки</span>
            </div>
    
            <section class="hist-section" aria-label="Изменения Соула">
              <h3 class="hist-section-title">Соул</h3>
              <div class="hist-diff" role="group" aria-label="Диф Соула версии v11">
                <div class="hist-line"><span class="hist-sign"></span><code>## Роль</code></div>
                <div class="hist-line is-del"><span class="hist-sign">−</span><code>Ты — кодер оркестратора. Делаешь срез по карточке.</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>Ты — кодер оркестратора. Делаешь небольшой срез по карточке и не выходишь за её рамки.</code></div>
                <div class="hist-line"><span class="hist-sign"></span><code>## Правила</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>- Не меняй чужие файлы</code></div>
                <div class="hist-line"><span class="hist-sign"></span><code>## Стиль</code></div>
                <div class="hist-line is-add"><span class="hist-sign">+</span><code>Пиши коротко и по делу.</code></div>
              </div>
            </section>
    
            <section class="hist-section" aria-label="Изменения вставок">
              <h3 class="hist-section-title">Вставки</h3>
              <div class="hist-same">Версия v11 не меняла вставки — их две, как в v10.</div>
            </section>
    
            <div class="hist-detail-foot">
              <span class="hist-hint">Восстановление создаст новую версию — текущая не пропадёт.</span>
              <div class="modal-actions">
                <button class="btn btn-secondary btn-sm" type="button"><i class="i i-copy" aria-hidden="true"></i>Сравнить с текущей</button>
                <button class="btn btn-primary btn-sm" type="button"><i class="i i-refresh" aria-hidden="true"></i>Восстановить</button>
              </div>
            </div>
          </section>
        </div>
    
        <div class="modal-foot">
          <span class="hist-foot-hint">Версии хранятся 30 дней · восстановление обратимо</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/06b-roles-soul-dark">Закрыть</a>
          </div>
        </div>
      </div>`,css:`.hist-head-left {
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
        }`},"11-new-card":{route:`/11-new-card`,title:`Новая карточка · Оркестратор`,theme:`light`,state:``,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под формой создания карточки" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal nc-modal" role="dialog" aria-modal="true" aria-labelledby="nc-modal-title">
        <div class="modal-head">
          <h1 class="modal-title" id="nc-modal-title">Новая карточка</h1>
          <a class="btn-icon" href="/02-board" aria-label="Закрыть форму"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="nc-body">
          <form class="nc-form" id="new-card-form">
            <div class="field">
              <label class="field-label" for="new-card-title">Заголовок</label>
              <input class="input" id="new-card-title" type="text" value="Фильтр по агенту в журнале" required>
            </div>
    
            <div class="field">
              <span class="field-label" id="new-card-type-label">Тип</span>
              <div class="type-picker" role="radiogroup" aria-labelledby="new-card-type-label">
                <label class="type-option"><input type="radio" name="new-card-type" value="feat" checked><span class="type-chip" data-type="feat">feat</span></label>
                <label class="type-option"><input type="radio" name="new-card-type" value="bug"><span class="type-chip" data-type="bug">bug</span></label>
                <label class="type-option"><input type="radio" name="new-card-type" value="process"><span class="type-chip" data-type="process">process</span></label>
                <label class="type-option"><input type="radio" name="new-card-type" value="ci"><span class="type-chip" data-type="ci">ci</span></label>
                <label class="type-option"><input type="radio" name="new-card-type" value="docs"><span class="type-chip" data-type="docs">docs</span></label>
                <label class="type-option"><input type="radio" name="new-card-type" value="tech"><span class="type-chip" data-type="tech">tech</span></label>
              </div>
            </div>
    
            <div class="nc-grid nc-grid--2">
              <div class="field">
                <span class="field-label" id="new-card-prio-label">Критичность</span>
                <div class="prio-picker" role="radiogroup" aria-labelledby="new-card-prio-label">
                  <label class="prio-option"><input type="radio" name="new-card-prio" value="P0"><span class="prio-chip"><i class="crit-dot" data-priority="P0" aria-hidden="true"></i>P0</span></label>
                  <label class="prio-option"><input type="radio" name="new-card-prio" value="P1"><span class="prio-chip"><i class="crit-dot" data-priority="P1" aria-hidden="true"></i>P1</span></label>
                  <label class="prio-option"><input type="radio" name="new-card-prio" value="P2" checked><span class="prio-chip"><i class="crit-dot" data-priority="P2" aria-hidden="true"></i>P2</span></label>
                  <label class="prio-option"><input type="radio" name="new-card-prio" value="P3"><span class="prio-chip"><i class="crit-dot" data-priority="P3" aria-hidden="true"></i>P3</span></label>
                </div>
              </div>
    
              <div class="field">
                <span class="field-label" id="new-card-size-label">Сложность</span>
                <div class="seg" role="group" aria-labelledby="new-card-size-label">
                  <button type="button" aria-pressed="false">C1</button>
                  <button type="button" class="is-active" aria-pressed="true">C2</button>
                  <button type="button" aria-pressed="false">C3</button>
                  <button type="button" aria-pressed="false">C4</button>
                  <button type="button" aria-pressed="false">C5</button>
                </div>
              </div>
            </div>
    
            <div class="nc-grid nc-grid--3">
              <div class="field">
                <label class="field-label" for="new-card-column">Колонка</label>
                <div class="select-wrap">
                  <select class="select" id="new-card-column">
                    <option selected>Triage</option>
                    <option>Todo</option>
                    <option>In Progress</option>
                    <option>Review</option>
                    <option>Testing</option>
                    <option>Pre-release</option>
                    <option>Done</option>
                    <option>Archive</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="new-card-agent">Агент</label>
                <div class="select-wrap">
                  <select class="select" id="new-card-agent">
                    <option selected>Авто (по пулу)</option>
                    <option>lead</option>
                    <option>coder-1m</option>
                    <option>coder-3o</option>
                    <option>coder-2l</option>
                    <option>coder-2j</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="new-card-model">Модель</label>
                <div class="select-wrap">
                  <select class="select" id="new-card-model">
                    <option selected>DeepSeek Flash 4.1</option>
                    <option>Savant 1.4</option>
                    <option>Авто</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
            </div>
    
            <div class="nc-grid nc-grid--epic">
              <div class="field">
                <label class="field-label" for="new-card-epic">Эпик</label>
                <div class="select-wrap">
                  <select class="select" id="new-card-epic">
                    <option selected>Без эпика</option>
                    <option>k4618 · оркестратор как плагин</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="new-card-order">№ в эпике</label>
                <input class="input" id="new-card-order" type="number" min="1" placeholder="—">
              </div>
    
              <div class="field">
                <label class="field-label" for="new-card-release">Релиз</label>
                <input class="input" id="new-card-release" type="text" value="1.4.0">
              </div>
            </div>
    
            <div class="field">
              <label class="field-label" for="new-card-tags">Теги</label>
              <input class="input" id="new-card-tags" type="text" value="ui, journal" placeholder="через запятую">
            </div>
    
            <div class="field">
              <label class="field-label" for="new-card-desc">Описание</label>
              <div class="md-editor nc-editor">
                <div class="md-toolbar" role="toolbar" aria-label="Форматирование описания">
                  <button class="md-btn" type="button" aria-label="Жирный">B</button>
                  <button class="md-btn" type="button" aria-label="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                  <button class="md-btn" type="button" aria-label="Код">&lt;/&gt;</button>
                  <button class="md-btn" type="button" aria-label="Предпросмотр"><i class="i i-eye" aria-hidden="true"></i></button>
                </div>
                <textarea class="md-area" id="new-card-desc" aria-label="Описание карточки" spellcheck="false">## Что нужно
    Добавить в журнал фильтр по агенту.
    
    Проверка: выбрать coder-1m — остаются только его события; сброс возвращает всю ленту.</textarea>
              </div>
            </div>
          </form>
        </div>
    
        <div class="modal-foot">
          <span class="nc-foot-hint">Карточка получит id и появится на доске.</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/02-board">Отмена</a>
            <button class="btn btn-primary" type="button"><i class="i i-plus" aria-hidden="true"></i>Создать карточку</button>
          </div>
        </div>
      </div>`,css:`.nc-modal {
          width: 640px;
        }
    
        .nc-body {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 20px 24px 24px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .nc-form {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
    
        .nc-grid {
          display: grid;
          gap: 12px;
        }
    
        .nc-grid--2 {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
    
        .nc-grid--3 {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
    
        .nc-grid--epic {
          grid-template-columns: 1.2fr 0.4fr 0.6fr;
        }
    
        .type-picker,
        .prio-picker {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          min-height: 32px;
        }
    
        .type-option,
        .prio-option {
          position: relative;
          display: inline-flex;
          cursor: pointer;
        }
    
        .type-option input,
        .prio-option input {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          margin: 0;
          opacity: 0;
          cursor: pointer;
        }
    
        .type-option .type-chip {
          display: inline-flex;
          align-items: center;
          height: 28px;
          padding: 0 10px;
          border: 1px solid transparent;
          font-size: var(--fs-micro);
          pointer-events: none;
        }
    
        .type-option input:checked + .type-chip,
        .prio-option input:checked + .prio-chip {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }
    
        .type-option input:focus-visible + .type-chip,
        .prio-option input:focus-visible + .prio-chip {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }
    
        .prio-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 28px;
          padding: 0 8px;
          border: 1px solid var(--border);
          border-radius: var(--r-icon);
          background: var(--surface);
          color: var(--text);
          font-size: var(--fs-micro);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          pointer-events: none;
        }
    
        .prio-option input:checked + .prio-chip {
          border-color: transparent;
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .nc-editor .md-area {
          height: 124px;
        }
    
        .nc-foot-hint {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }`},"12-tick-report":{route:`/12-tick-report`,title:`Отчёт тика · Оркестратор`,theme:`light`,state:``,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/02-board" title="Доска под отчётом тика" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal tr-modal" role="dialog" aria-modal="true" aria-labelledby="tr-title">
        <div class="modal-head">
          <h1 class="modal-title" id="tr-title">Отчёт тика</h1>
          <a class="btn-icon" href="/02-board" aria-label="Закрыть отчёт тика"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="tr-body">
          <div class="tr-summary">
            <div class="tr-fact">
              <span class="tr-kicker">Тик</span>
              <strong>#128</strong>
            </div>
            <div class="tr-fact">
              <span class="tr-kicker">Время</span>
              <strong>14:30–14:32</strong>
            </div>
            <div class="tr-fact">
              <span class="tr-kicker">Длительность</span>
              <strong>1 мин 40 с</strong>
            </div>
          </div>
    
          <div class="tr-chips">
            <span class="tr-chip is-ok"><i class="i i-shield" aria-hidden="true"></i>guard ok</span>
            <span class="tr-chip"><i class="i i-layers" aria-hidden="true"></i>пул 2/3</span>
            <span class="tr-chip"><i class="i i-check" aria-hidden="true"></i>ошибок 0</span>
          </div>
    
          <section class="tr-section" aria-label="Что сделано за тик">
            <h2 class="tr-section-title">Что сделано</h2>
            <div class="tr-events">
              <div class="tr-event">
                <span class="tr-event-icon" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <span class="tr-event-text">
                  <span class="tr-event-main">k4687 переведена в In Progress</span>
                  <span class="tr-event-meta">coder-1m · 14:31</span>
                </span>
              </div>
              <div class="tr-event">
                <span class="tr-event-icon" aria-hidden="true"><i class="i i-arrow-right"></i></span>
                <span class="tr-event-text">
                  <span class="tr-event-main">k4694 взята в Review</span>
                  <span class="tr-event-meta">coder-3o · 14:30</span>
                </span>
              </div>
              <div class="tr-event">
                <span class="tr-event-icon is-ok" aria-hidden="true"><i class="i i-check"></i></span>
                <span class="tr-event-text">
                  <span class="tr-event-main">CI #4821 по k4687 — зелёный</span>
                  <span class="tr-event-meta">2 проверки · 14:32</span>
                </span>
              </div>
              <div class="tr-event">
                <span class="tr-event-icon" aria-hidden="true"><i class="i i-flag"></i></span>
                <span class="tr-event-text">
                  <span class="tr-event-main">k4700 переведена в Pre-release</span>
                  <span class="tr-event-meta">lead · 14:29</span>
                </span>
              </div>
            </div>
          </section>
    
          <div class="tr-cols">
            <section class="tr-section" aria-label="Проверки тика">
              <h2 class="tr-section-title">Проверки</h2>
              <div class="tr-list">
                <span class="tr-check"><i class="i i-check" aria-hidden="true"></i>guard ok</span>
                <span class="tr-check"><i class="i i-check" aria-hidden="true"></i>CI #4821 зелёный</span>
                <span class="tr-check"><i class="i i-check" aria-hidden="true"></i>новых ошибок нет</span>
              </div>
            </section>
    
            <section class="tr-section" aria-label="Следующие шаги">
              <h2 class="tr-section-title">Дальше</h2>
              <p class="tr-next">Ждём ревью k4694. k4657 всё ещё заблокирована провайдером — нужен следующий ретрай.</p>
            </section>
          </div>
        </div>
    
        <div class="modal-foot">
          <span class="tr-foot-hint">Отчёт собран по событиям журнала за тик.</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/02-board">Закрыть</a>
            <a class="btn btn-primary" href="/05-journal">Открыть журнал</a>
          </div>
        </div>
      </div>`,css:`.tr-modal {
          width: 660px;
        }
    
        .tr-body {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 20px 24px 24px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .tr-summary {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          padding: 12px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .tr-fact {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
    
        .tr-kicker {
          color: var(--text-dim);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
    
        .tr-fact strong {
          color: var(--text);
          font-size: var(--fs-h2);
          line-height: var(--lh-h2);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .tr-fact:last-child strong {
          font-size: var(--fs-body);
          line-height: var(--lh-h2);
        }
    
        .tr-chips {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
          margin-top: 10px;
        }
    
        .tr-chip {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 28px;
          padding: 0 8px;
          border: 1px solid var(--border);
          border-radius: var(--r-chip);
          background: var(--surface);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
    
        .tr-chip .i {
          --sz: 13px;
        }
    
        .tr-chip.is-ok {
          border-color: transparent;
          background: var(--success-soft);
          color: var(--success-ink);
        }
    
        .tr-section {
          margin-top: 18px;
        }
    
        .tr-section-title {
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 600;
        }
    
        .tr-events {
          display: flex;
          flex-direction: column;
          gap: 2px;
          margin-top: 8px;
          border-top: 1px solid var(--border);
        }
    
        .tr-event {
          display: flex;
          gap: 10px;
          align-items: flex-start;
          padding: 10px 0;
          border-bottom: 1px solid var(--border);
        }
    
        .tr-event-icon {
          display: grid;
          place-items: center;
          width: 24px;
          height: 24px;
          flex: none;
          border-radius: var(--r-icon);
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        .tr-event-icon .i {
          --sz: 13px;
        }
    
        .tr-event-icon.is-ok {
          background: var(--success-soft);
          color: var(--success-ink);
        }
    
        .tr-event-text {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
    
        .tr-event-main {
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .tr-event-meta {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
          font-variant-numeric: tabular-nums;
        }
    
        .tr-cols {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          gap: 20px;
        }
    
        .tr-list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: 8px;
        }
    
        .tr-check {
          display: flex;
          align-items: center;
          gap: 6px;
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .tr-check .i {
          --sz: 14px;
          color: var(--success);
        }
    
        .tr-next {
          margin-top: 8px;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .tr-foot-hint {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }`},"13-model-wizard":{route:`/13-model-wizard`,title:`Добавить модель в пул · Оркестратор`,theme:`light`,state:`model`,html:`<div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" src="/06-settings?state=models" title="Настройки под мастером добавления модели" tabindex="-1"></iframe>
      </div>
      <div class="modal-backdrop" aria-hidden="true"></div>
    
      <div class="modal mzw-modal" role="dialog" aria-modal="true" aria-labelledby="mzw-title">
        <div class="modal-head">
          <h1 class="modal-title" id="mzw-title">Добавить модель в пул</h1>
          <a class="btn-icon" href="/06-settings?state=models" aria-label="Закрыть мастер"><i class="i i-x" aria-hidden="true"></i></a>
        </div>
    
        <div class="modal-body mzw-body">
          <nav class="mzw-steps" aria-label="Шаги мастера">
            <a class="mzw-step" data-step="model" href="?state=model"><span class="mzw-num" aria-hidden="true">1</span>Модель</a>
            <a class="mzw-step" data-step="check" href="?state=check"><span class="mzw-num" aria-hidden="true">2</span>Проверка</a>
            <a class="mzw-step" data-step="slots" href="?state=slots"><span class="mzw-num" aria-hidden="true">3</span>Слоты</a>
          </nav>
    
          <section class="mzw-content" data-step="model" aria-label="Шаг 1. Модель">
            <p class="mzw-lead">Выбери провайдера из профиля DSH и модель из его каталога. Если каталог не отдан runtime, можно ввести <span class="mono">provider/model-id</span> вручную.</p>
    
            <div class="mzw-grid">
              <div class="field">
                <label class="field-label" for="mzw-provider">Провайдер</label>
                <div class="select-wrap">
                  <select class="select" id="mzw-provider">
                    <option selected>opencode-go</option>
                    <option>subq</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
    
              <div class="field">
                <label class="field-label" for="mzw-model">id модели</label>
                <div class="select-wrap">
                  <select class="select" id="mzw-model">
                    <option selected>deepseek-v4.1-pro</option>
                    <option>deepseek-v4.1-flash</option>
                  </select>
                  <i class="i i-chev-down" aria-hidden="true"></i>
                </div>
              </div>
            </div>
    
            <label class="mzw-check">
              <input type="checkbox" checked aria-label="Модель понимает картинки">
              <span class="mzw-check-box" aria-hidden="true"></span>
              <span>понимает картинки</span>
            </label>
    
            <p class="field-hint">Если модель уже в <span class="mono">allowedModels</span> профиля, мастер после проверки сразу перейдёт к шагу «Слоты».</p>
          </section>
    
          <section class="mzw-content" data-step="check" aria-label="Шаг 2. Проверка профиля DSH">
            <div class="mzw-summary">
              <div class="mzw-summary-main">
                <span class="mzw-summary-label">Выбранная модель</span>
                <span class="mzw-summary-model">opencode-go/deepseek-v4.1-pro</span>
              </div>
              <span class="tag">нет в allowedModels</span>
            </div>
    
            <div class="mzw-banner">
              <i class="i i-alert" aria-hidden="true"></i>
              <div><strong>Модель не зарегистрирована в профиле DSH: спавн её не увидит.</strong>Добавь запись провайдера и строку в allowedModels. Плагин сам файл профиля не правит.</div>
            </div>
    
            <div class="mzw-code-card">
              <div class="mzw-code-head"><span>cordis.patch.yml</span><span>сниппет</span></div>
              <pre class="mzw-code">providers:
      opencode-go:
        id: opencode-go
        contextWindow: 200000
        maxTokens: 8192
        input: [text, image]
    allowedModels:
      - opencode-go/deepseek-v4.1-pro</pre>
            </div>
    
            <div class="mzw-code-actions">
              <button class="btn btn-secondary" type="button"><i class="i i-copy" aria-hidden="true"></i>Скопировать сниппет</button>
              <button class="btn btn-ghost" type="button"><i class="i i-expand" aria-hidden="true"></i>Открыть файл профиля</button>
            </div>
    
            <div class="mzw-status">
              <span class="field-label">Статус в пуле</span>
              <span class="tag">неактивна: нет в профиле</span>
            </div>
    
            <p class="field-hint">Можно добавить в пул сразу — статус unregistered. Тик раз в минуту перепроверит каталог после правки конфига и перезапуска DSH; когда модель появится, она станет active без повторных действий.</p>
          </section>
    
          <section class="mzw-content" data-step="slots" aria-label="Шаг 3. Слоты">
            <div class="mzw-summary">
              <div class="mzw-summary-main">
                <span class="mzw-summary-label">Модель</span>
                <span class="mzw-summary-model">opencode-go/deepseek-v4.1-pro</span>
              </div>
              <span class="tag">unregistered</span>
            </div>
    
            <div class="mzw-grid">
              <div class="field">
                <label class="field-label" for="mzw-count">count</label>
                <input class="input" id="mzw-count" type="number" min="1" max="8" value="1">
              </div>
              <div class="field">
                <label class="field-label" for="mzw-maxworkers">maxWorkers</label>
                <input class="input" id="mzw-maxworkers" type="number" min="1" max="8" value="1">
              </div>
            </div>
    
            <div class="mzw-preview">
              <div class="mzw-preview-head"><span>Итоговый пул</span><span>WIP</span></div>
              <div class="mzw-preview-row"><span class="mono">deepseek-v4.1-flash</span><span class="count">× 2 · 2</span></div>
              <div class="mzw-preview-row"><span class="mono">savant-1.4</span><span class="count">× 1 · 1</span></div>
              <div class="mzw-preview-row"><span class="mono">deepseek-v4.1-pro</span><span class="count">× 1 · 1</span></div>
              <div class="mzw-preview-total"><span>Слотов 4 · сумма WIP 4</span><span>порог 3</span></div>
            </div>
    
            <div class="notice notice--warning">
              <i class="i i-alert" aria-hidden="true"></i>
              <div>Сумма WIP 4 выше порога 3 — оркестратор будет предупреждать, но не блокировать работу.</div>
            </div>
    
            <p class="field-hint">Модель добавится как unregistered; удаление из пула модель из профиля DSH не удаляет.</p>
          </section>
        </div>
    
        <div class="modal-foot mzw-foot" data-foot="model">
          <span class="mzw-foot-hint">Шаг 1 из 3 · профиль DSH</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="/06-settings?state=models">Отмена</a>
            <a class="btn btn-primary" href="?state=check">Проверить</a>
          </div>
        </div>
    
        <div class="modal-foot mzw-foot" data-foot="check">
          <span class="mzw-foot-hint">Шаг 2 из 3 · проверка каталога</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="?state=model">Назад</a>
            <a class="btn btn-primary" href="?state=slots">Далее</a>
          </div>
        </div>
    
        <div class="modal-foot mzw-foot" data-foot="slots">
          <span class="mzw-foot-hint">Шаг 3 из 3 · слоты</span>
          <div class="modal-actions">
            <a class="btn btn-secondary" href="?state=check">Назад</a>
            <a class="btn btn-primary" href="/06-settings?state=models">Добавить в пул</a>
          </div>
        </div>
      </div>`,css:`.mzw-modal {
          width: 720px;
        }
    
        .mzw-body {
          flex: 1;
          flex-direction: column;
          min-height: 0;
          overflow-x: hidden;
          overflow-y: auto;
          padding: 20px 24px 24px;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
    
        .mzw-steps {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 18px;
        }
    
        .mzw-step {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
          min-height: 40px;
          padding: 6px 8px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          font-weight: 500;
          text-decoration: none;
        }
    
        .mzw-step:hover {
          border-color: var(--border-strong);
          color: var(--text);
        }
    
        .mzw-num {
          display: grid;
          place-items: center;
          width: 22px;
          height: 22px;
          flex: none;
          border: 1px solid var(--border);
          border-radius: 50%;
          font-family: var(--font-mono);
          font-size: var(--fs-micro);
          line-height: 1;
        }
    
        [data-state="model"] .mzw-step[data-step="model"],
        [data-state="check"] .mzw-step[data-step="check"],
        [data-state="slots"] .mzw-step[data-step="slots"] {
          border-color: var(--accent);
          background: var(--accent-soft);
          color: var(--accent-ink);
        }
    
        [data-state="model"] .mzw-step[data-step="model"] .mzw-num,
        [data-state="check"] .mzw-step[data-step="check"] .mzw-num,
        [data-state="slots"] .mzw-step[data-step="slots"] .mzw-num {
          border-color: transparent;
          background: var(--accent);
          color: var(--accent-contrast);
        }
    
        [data-state="check"] .mzw-step[data-step="model"] .mzw-num,
        [data-state="slots"] .mzw-step[data-step="model"] .mzw-num,
        [data-state="slots"] .mzw-step[data-step="check"] .mzw-num {
          border-color: transparent;
          background: var(--success-soft);
          color: var(--success-ink);
        }
    
        .mzw-content {
          display: none;
          flex-direction: column;
          gap: 14px;
        }
    
        [data-state="model"] .mzw-content[data-step="model"],
        [data-state="check"] .mzw-content[data-step="check"],
        [data-state="slots"] .mzw-content[data-step="slots"] {
          display: flex;
        }
    
        .mzw-lead {
          max-width: 64ch;
          color: var(--text-muted);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .mzw-content > .field-hint {
          max-width: 64ch;
        }
    
        .mzw-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
    
        .mzw-check {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          min-height: 28px;
          align-self: flex-start;
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          cursor: pointer;
        }
    
        .mzw-check input {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          margin: 0;
          opacity: 0;
          cursor: pointer;
        }
    
        .mzw-check-box {
          width: 16px;
          height: 16px;
          flex: none;
          border: 1px solid var(--border-strong);
          border-radius: 4px;
          background: var(--surface);
        }
    
        .mzw-check input:checked + .mzw-check-box {
          border-color: var(--accent);
          background: var(--accent);
        }
    
        .mzw-check input:focus-visible + .mzw-check-box {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }
    
        .mzw-summary {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          padding: 10px 12px;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .mzw-summary-main {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
    
        .mzw-summary-label {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }
    
        .mzw-summary-model {
          color: var(--text);
          font-family: var(--font-mono);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
          overflow-wrap: anywhere;
        }
    
        .mzw-banner {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          padding: 12px;
          border: 1px solid var(--warning);
          border-left-width: 4px;
          border-radius: var(--r-card);
          background: var(--warning-soft);
          color: var(--text);
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .mzw-banner .i {
          --sz: 16px;
          flex: none;
          color: var(--warning);
        }
    
        .mzw-banner strong {
          display: block;
          margin-bottom: 2px;
          font-weight: 600;
        }
    
        .mzw-code-card {
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--bg);
        }
    
        .mzw-code-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 8px 12px;
          border-bottom: 1px solid var(--border);
          color: var(--text-muted);
          font-family: var(--font-mono);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }
    
        .mzw-code {
          margin: 0;
          padding: 12px;
          overflow-x: auto;
          color: var(--text);
          font-family: var(--font-mono);
          font-size: var(--fs-micro);
          line-height: 1.6;
          white-space: pre;
        }
    
        .mzw-code-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
    
        .mzw-status {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          max-width: 420px;
          padding: 8px 0;
          border-top: 1px solid var(--border);
          border-bottom: 1px solid var(--border);
        }
    
        .mzw-preview {
          overflow: hidden;
          border: 1px solid var(--border);
          border-radius: var(--r-card);
          background: var(--surface);
        }
    
        .mzw-preview-head,
        .mzw-preview-row,
        .mzw-preview-total {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 8px 12px;
          font-size: var(--fs-small);
          line-height: var(--lh-small);
        }
    
        .mzw-preview-head {
          border-bottom: 1px solid var(--border);
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }
    
        .mzw-preview-row {
          border-bottom: 1px solid var(--border);
        }
    
        .mzw-preview-row .mono {
          overflow-wrap: anywhere;
        }
    
        .mzw-preview-row .count {
          color: var(--text-muted);
          font-variant-numeric: tabular-nums;
        }
    
        .mzw-preview-total {
          background: var(--bg);
          color: var(--text);
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
    
        .mzw-foot {
          display: none;
        }
    
        [data-state="model"] .mzw-foot[data-foot="model"],
        [data-state="check"] .mzw-foot[data-foot="check"],
        [data-state="slots"] .mzw-foot[data-foot="slots"] {
          display: flex;
        }
    
        .mzw-foot-hint {
          color: var(--text-muted);
          font-size: var(--fs-micro);
          line-height: var(--lh-micro);
        }`}};function K({screenKey:e}){let t=Kr[e].css;return t?(0,d.jsx)(`style`,{children:t}):null}function qr(){let{state:e,confirmYes:t,confirmNo:n}=G(),r=e.confirm;if(!r)return null;let i=r.kind===`move`?`Перенос в Done`:`Ручной режим`,a=r.kind===`move`?`manual_override: перенести `+r.cardId+` в Done?`:`Залить релизную ветку в origin без авто-пуша?`;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`11-new-card`}),(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:n}),(0,d.jsxs)(`div`,{className:`modal nc-modal confirm-modal`,role:`alertdialog`,"aria-modal":`true`,"aria-labelledby":`d3-confirm-title`,children:[(0,d.jsx)(`div`,{className:`modal-head`,children:(0,d.jsx)(`h1`,{className:`modal-title`,id:`d3-confirm-title`,children:i})}),(0,d.jsxs)(`div`,{className:`nc-body`,children:[(0,d.jsx)(`p`,{children:a}),(0,d.jsx)(`p`,{className:`muted`,children:r.kind===`move`?`Done - финальная колонка: перенос требует подтверждения владельца/оркестратора.`:`Авто-пуш выключен: подтверди пуш вручную.`})]}),(0,d.jsx)(`div`,{className:`modal-foot`,children:(0,d.jsxs)(`div`,{className:`modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:n,children:`Отмена`}),(0,d.jsxs)(`button`,{className:`btn btn-primary`,type:`button`,onClick:t,children:[(0,d.jsx)(`i`,{className:`i i-check`,"aria-hidden":`true`}),`Подтвердить`]})]})})]})]})}function Jr(){let{state:e,closeModal:t,addCard:n,toast:r}=G(),i=e.modal?.kind===`new-card`?e.modal:void 0,[a,o]=(0,u.useState)(``),[s,c]=(0,u.useState)(`feat`),[l,f]=(0,u.useState)(`P2`),[p,m]=(0,u.useState)(`C2`),[h,g]=(0,u.useState)(i?.columnId??`triage`),[_,v]=(0,u.useState)(`lead`),[y,b]=(0,u.useState)(i?.epicId??``),[x,S]=(0,u.useState)(e.activeRelease),[C,w]=(0,u.useState)(``),[T,E]=(0,u.useState)(`## Что нужно
    
    ## Как проверить
    `),D=e.cards.filter(t=>e.epicChildren[t.id]);function O(){let i=a.trim();i?(n({id:jr(e.cards),columnId:h,type:s,priority:l,size:p,status:`waiting`,agent:_,estimate:wr[p],title:i,epic:y?`mint`:void 0,epicRole:y?`child`:void 0,release:x||void 0,tags:C.split(`,`).map(e=>e.trim()).filter(Boolean),description:T},y||void 0),t()):r(`warning`,`Нужен заголовок`,`Заполни поле «Заголовок»`)}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`11-new-card`}),(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:t}),(0,d.jsxs)(`div`,{className:`modal nc-modal`,role:`dialog`,"aria-modal":`true`,"aria-labelledby":`d3-new-card-title`,children:[(0,d.jsxs)(`div`,{className:`modal-head`,children:[(0,d.jsx)(`h1`,{className:`modal-title`,id:`d3-new-card-title`,children:`Новая карточка`}),(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Закрыть форму`,onClick:t,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})})]}),(0,d.jsx)(`div`,{className:`nc-body`,children:(0,d.jsxs)(`form`,{className:`nc-form`,onSubmit:e=>{e.preventDefault(),O()},children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-title`,children:`Заголовок`}),(0,d.jsx)(`input`,{className:`input`,id:`d3-nc-title`,type:`text`,value:a,onChange:e=>o(e.target.value),placeholder:`Коротко: что и зачем`,required:!0})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`span`,{className:`field-label`,children:`Тип`}),(0,d.jsx)(`div`,{className:`type-picker`,role:`radiogroup`,"aria-label":`Тип карточки`,children:yr.map(e=>(0,d.jsxs)(`label`,{className:`type-option`,children:[(0,d.jsx)(`input`,{type:`radio`,name:`d3-nc-type`,checked:s===e,onChange:()=>c(e)}),(0,d.jsx)(`span`,{className:`type-chip`,"data-type":e,children:e})]},e))})]}),(0,d.jsxs)(`div`,{className:`nc-grid nc-grid--2`,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`span`,{className:`field-label`,children:`Критичность`}),(0,d.jsx)(`div`,{className:`prio-picker`,role:`radiogroup`,"aria-label":`Критичность`,children:br.map(e=>(0,d.jsxs)(`label`,{className:`prio-option`,children:[(0,d.jsx)(`input`,{type:`radio`,name:`d3-nc-prio`,checked:l===e,onChange:()=>f(e)}),(0,d.jsxs)(`span`,{className:`prio-chip`,children:[(0,d.jsx)(`i`,{className:`crit-dot`,"data-priority":e,"aria-hidden":`true`}),e]})]},e))})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`span`,{className:`field-label`,children:`Сложность`}),(0,d.jsx)(`div`,{className:`seg`,role:`group`,"aria-label":`Сложность`,children:xr.map(e=>(0,d.jsx)(`button`,{type:`button`,className:p===e?`is-active`:``,"aria-pressed":p===e,onClick:()=>m(e),children:e},e))})]})]}),(0,d.jsxs)(`div`,{className:`nc-grid nc-grid--3`,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-column`,children:`Колонка`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsx)(`select`,{className:`select`,id:`d3-nc-column`,value:h,onChange:e=>g(e.target.value),children:Sr.map(e=>(0,d.jsx)(`option`,{value:e.id,children:e.title},e.id))}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-agent`,children:`Агент`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsx)(`select`,{className:`select`,id:`d3-nc-agent`,value:_,onChange:e=>v(e.target.value),children:Ar.map(e=>(0,d.jsx)(`option`,{children:e},e))}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-release`,children:`Релиз`}),(0,d.jsx)(`input`,{className:`input`,id:`d3-nc-release`,type:`text`,value:x,onChange:e=>S(e.target.value),placeholder:`Без релиза`})]})]}),(0,d.jsxs)(`div`,{className:`nc-grid nc-grid--2`,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-epic`,children:`Эпик`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsxs)(`select`,{className:`select`,id:`d3-nc-epic`,value:y,onChange:e=>b(e.target.value),children:[(0,d.jsx)(`option`,{value:``,children:`Без эпика`}),D.map(e=>(0,d.jsxs)(`option`,{value:e.id,children:[e.id,` · `,e.title]},e.id))]}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-tags`,children:`Теги`}),(0,d.jsx)(`input`,{className:`input`,id:`d3-nc-tags`,type:`text`,value:C,onChange:e=>w(e.target.value),placeholder:`через запятую`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-nc-desc`,children:`Описание`}),(0,d.jsxs)(`div`,{className:`md-editor nc-editor`,children:[(0,d.jsx)(`div`,{className:`md-toolbar`,role:`toolbar`,"aria-label":`Форматирование описания`,children:(0,d.jsx)(`span`,{className:`md-hint`,children:`Markdown`})}),(0,d.jsx)(`textarea`,{className:`md-area`,id:`d3-nc-desc`,"aria-label":`Описание карточки`,spellCheck:!1,value:T,onChange:e=>E(e.target.value)})]})]})]})}),(0,d.jsxs)(`div`,{className:`modal-foot`,children:[(0,d.jsx)(`span`,{className:`nc-foot-hint`,children:`Карточка получит id и появится на доске.`}),(0,d.jsxs)(`div`,{className:`modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:t,children:`Отмена`}),(0,d.jsxs)(`button`,{className:`btn btn-primary`,type:`button`,onClick:O,children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Создать карточку`]})]})]})]})]})}function Yr(e){let t=e.trim().replace(/^release\//,``).replace(/[^A-Za-z0-9._-]/g,`-`);return t?t.startsWith(`rel-`)?t:`rel-`+t:``}function Xr(){let{state:e,closeModal:t,createRelease:n,toast:r}=G(),[i,a]=(0,u.useState)(`release/rel-18.12`),[o,s]=(0,u.useState)(`dev`),[c,l]=(0,u.useState)(!0),f=Yr(i),p=e.cards.filter(e=>e.columnId===`pre_release`).length;function m(){f?(n({id:f,label:f,locked:c,scope:Math.max(1,p)},!0),t()):r(`warning`,`Нужна ветка релиза`,`Укажи имя релизной ветки`)}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`11-new-card`}),(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:t}),(0,d.jsxs)(`div`,{className:`modal nc-modal release-modal`,role:`dialog`,"aria-modal":`true`,"aria-labelledby":`d3-release-title`,children:[(0,d.jsxs)(`div`,{className:`modal-head`,children:[(0,d.jsxs)(`div`,{className:`modal-head-left`,children:[(0,d.jsx)(`h1`,{className:`modal-title`,id:`d3-release-title`,children:`Создать релиз`}),(0,d.jsx)(`p`,{className:`modal-sub`,children:`Оркестратор · meal-provisioning`})]}),(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Закрыть`,onClick:t,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})})]}),(0,d.jsx)(`div`,{className:`nc-body`,children:(0,d.jsxs)(`form`,{className:`nc-form`,onSubmit:e=>{e.preventDefault(),m()},children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-rel-branch`,children:`Релизная ветка`}),(0,d.jsx)(`input`,{className:`input`,id:`d3-rel-branch`,type:`text`,value:i,onChange:e=>a(e.target.value)})]}),(0,d.jsxs)(`div`,{className:`nc-grid nc-grid--2`,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`d3-rel-base`,children:`Базовая ветка`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsxs)(`select`,{className:`select`,id:`d3-rel-base`,value:o,onChange:e=>s(e.target.value),children:[(0,d.jsx)(`option`,{value:`dev`,children:`dev`}),(0,d.jsx)(`option`,{value:`main`,children:`main`})]}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`span`,{className:`field-label`,children:`id релиза`}),(0,d.jsx)(`span`,{className:`mono release-id-preview`,children:f||`—`})]})]}),(0,d.jsxs)(`label`,{className:`switch`,children:[(0,d.jsx)(`input`,{type:`checkbox`,checked:c,onChange:()=>l(!c)}),(0,d.jsx)(`span`,{className:`switch-track`}),(0,d.jsxs)(`span`,{children:[`Закрепить скоуп сразу (Pre-release карточек: `,p,`)`]})]}),(0,d.jsxs)(`p`,{className:`notice`,children:[(0,d.jsx)(`i`,{className:`i i-flag`,"aria-hidden":`true`}),`Создание релиза переключит доску в режим «Релиз» на ветке `,f||`—`,` от `,o,`. Скоуп закрепляется кнопкой в строке статуса; до закрепления проверки не запускаются.`]})]})}),(0,d.jsxs)(`div`,{className:`modal-foot`,children:[(0,d.jsx)(`span`,{className:`nc-foot-hint`,children:`Релиз появится в свитчере доски.`}),(0,d.jsxs)(`div`,{className:`modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:t,children:`Отмена`}),(0,d.jsxs)(`button`,{className:`btn btn-primary`,type:`button`,onClick:m,children:[(0,d.jsx)(`i`,{className:`i i-flag`,"aria-hidden":`true`}),`Создать релиз`]})]})]})]})]})}var Zr={setTimeout:(e,t)=>globalThis.setTimeout(e,t),clearTimeout:e=>globalThis.clearTimeout(e)};function Qr(e,t){let n=new Set,r=[],i=t,a=0;for(let t of[...e].sort((e,t)=>e.id-t.id))n.has(t.id)||i!==null&&t.id<=i?a+=1:(n.add(t.id),r.push(t),i=t.id);return{applied:r,cursor:i,duplicates:a}}function $r(e){return e===void 0?{status:`loading`}:{status:`loading`,lastData:e}}function ei(e){return{status:`ready`,data:e}}function ti(e){return e?{status:`empty`,reason:e}:{status:`empty`}}function ni(e,t){let n={status:`error`,error:Nn(e)};return t!==void 0&&(n.lastData=t),n}function ri(e){if(e.status===`ready`)return e.data;if(e.status!==`empty`)return e.lastData}function ii(e,t){switch(t.type){case`start`:return $r(ri(e));case`success`:return ei(t.data);case`empty`:return ti(t.reason);case`error`:return ni(t.error,ri(e))}}function ai(e){return Array.isArray(e)&&e.length===0}function oi(e,t,n={}){let[r,i]=(0,u.useState)(()=>$r()),[a,o]=(0,u.useState)(0),s=(0,u.useRef)(e);s.current=e;let c=(0,u.useRef)(n.emptyWhen??ai);c.current=n.emptyWhen??ai;let l=n.enabled??!0;return(0,u.useEffect)(()=>{if(!l)return;let e=!1;return i(e=>ii(e,{type:`start`})),s.current().then(t=>{e||i(ii($r(),c.current(t)?{type:`empty`}:{type:`success`,data:t}))},t=>{e||i(e=>ii(e,{type:`error`,error:t}))}),()=>{e=!0}},[l,a,...t]),{state:r,reload:(0,u.useCallback)(()=>o(e=>e+1),[])}}var si={list:[`sk-w80`,`sk-w60`,`sk-w70`,`sk-w40`],table:[`sk-w80`,`sk-w70`,`sk-w80`,`sk-w60`,`sk-w70`,`sk-w40`]};function ci({onRetry:e}){return(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:e,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Повторить`]})}function li({variant:e=`list`}){return e===`board`?(0,d.jsx)(`div`,{className:`state-skeleton is-board`,role:`status`,"aria-busy":`true`,"aria-label":`Загрузка доски`,children:[0,1,2].map(e=>(0,d.jsxs)(`div`,{className:`sk-col`,"aria-hidden":`true`,children:[(0,d.jsxs)(`div`,{className:`sk-col-head`,children:[(0,d.jsx)(`span`,{className:`sk sk-id`}),(0,d.jsx)(`span`,{className:`sk sk-pill`}),(0,d.jsx)(`span`,{className:`sk sk-w30`})]}),[0,1].map(e=>(0,d.jsxs)(`div`,{className:`sk-card`,children:[(0,d.jsxs)(`div`,{className:`sk-top`,children:[(0,d.jsx)(`span`,{className:`sk sk-id`}),(0,d.jsx)(`span`,{className:`sk sk-chip`}),(0,d.jsx)(`span`,{className:`sk sk-pill`})]}),(0,d.jsx)(`span`,{className:`sk sk-title`}),(0,d.jsx)(`span`,{className:`sk sk-title short`}),(0,d.jsxs)(`div`,{className:`sk-meta`,children:[(0,d.jsx)(`span`,{className:`sk sk-av`}),(0,d.jsx)(`span`,{className:`sk sk-w30`}),(0,d.jsx)(`span`,{className:`sk sk-w20`})]})]},e))]},e))}):(0,d.jsx)(`div`,{className:`state-skeleton is-lines`,role:`status`,"aria-busy":`true`,"aria-label":`Загрузка`,children:si[e].map((e,t)=>(0,d.jsx)(`span`,{className:`sk sk-line `+e,"aria-hidden":`true`},e+`-`+t))})}function ui({error:e,onRetry:t,onShowLog:n}){return(0,d.jsxs)(`div`,{className:`state-body is-center`,children:[(0,d.jsx)(`span`,{className:`error-icon`,"aria-hidden":`true`,children:(0,d.jsx)(`i`,{className:`i i-alert`})}),(0,d.jsx)(`h2`,{className:`state-title`,children:`Не удалось загрузить данные`}),(0,d.jsx)(`p`,{className:`state-text`,children:e.message}),e.hint?(0,d.jsx)(`p`,{className:`state-text state-hint`,children:e.hint}):null,(0,d.jsxs)(`div`,{className:`error-actions`,children:[t?(0,d.jsxs)(`button`,{className:`btn btn-primary`,type:`button`,onClick:t,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Повторить`]}):null,n?(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:n,children:`Показать лог`}):null]})]})}function di({error:e,onRetry:t,onShowLog:n}){return(0,d.jsxs)(`div`,{className:`offline-bar is-error`,role:`alert`,children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsxs)(`span`,{children:[`Не удалось обновить: `,e.message]}),t?(0,d.jsx)(ci,{onRetry:t}):null,n?(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:n,children:`Лог`}):null]})}function fi({onRetry:e}){return(0,d.jsxs)(`div`,{className:`offline-bar`,role:`status`,children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{children:`Нет связи с плагином - данные могли устареть, изменения недоступны`}),e?(0,d.jsx)(ci,{onRetry:e}):null]})}function pi({copy:e,reason:t}){return(0,d.jsxs)(`div`,{className:`state-body is-center`,children:[(0,d.jsx)(`span`,{className:`error-icon is-empty`,"aria-hidden":`true`,children:(0,d.jsx)(`i`,{className:`i i-inbox`})}),(0,d.jsx)(`h2`,{className:`state-title`,children:e?.title??`Здесь пока пусто`}),e?.text?(0,d.jsx)(`p`,{className:`state-text`,children:e.text}):null,t?(0,d.jsx)(`p`,{className:`state-text state-hint`,children:t}):null,e?.action]})}function mi({state:e,onRetry:t,onShowLog:n,empty:r,skeleton:i=`list`,children:a}){switch(e.status){case`ready`:return(0,d.jsx)(d.Fragment,{children:a(e.data)});case`loading`:return(0,d.jsx)(li,{variant:i});case`empty`:return(0,d.jsx)(pi,{copy:r,reason:e.reason});case`offline`:return(0,d.jsxs)(`div`,{className:`state-stack`,children:[(0,d.jsx)(fi,{onRetry:t}),e.lastData===void 0?(0,d.jsx)(`p`,{className:`state-note`,children:`Данные не загружены - покажу их, как только появится связь.`}):a(e.lastData)]});case`error`:return e.lastData===void 0?(0,d.jsx)(ui,{error:e.error,onRetry:t,onShowLog:n}):(0,d.jsxs)(`div`,{className:`state-stack`,children:[(0,d.jsx)(di,{error:e.error,onRetry:t,onShowLog:n}),a(e.lastData)]})}}var hi=`
    .triage-flyout { width: 460px; }
    .triage-form { display: flex; flex-direction: column; gap: 12px; }
    .triage-card { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
    .triage-card-id { color: var(--accent-ink); font-weight: 600; }
    .triage-card-title { flex: 1 1 100%; margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
    .triage-fieldset { margin: 0; padding: 0; border: 0; }
    .triage-block { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); }
    .triage-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .triage-block-title { margin: 0; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
    .triage-meta { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
    .triage-meta.is-over { color: var(--danger-ink); font-weight: 600; }
    .triage-rows { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .triage-row { display: flex; align-items: center; gap: 6px; }
    .triage-row .select { flex: 1 1 auto; min-width: 0; }
    .triage-count { width: 64px; flex: none; }
    .triage-child { display: flex; flex-direction: column; gap: 4px; padding: 6px 8px; border: 1px dashed var(--border); border-radius: var(--r-card); }
    .triage-child-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .triage-order { display: inline-grid; place-items: center; min-width: 18px; height: 18px; border-radius: var(--r-pill); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); font-weight: 600; }
    .triage-child-foot { display: flex; align-items: center; gap: 6px; }
    .triage-child-foot .select { flex: 0 1 190px; }
    .triage-textarea { min-height: 64px; resize: vertical; }
    .triage-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
    .triage-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .triage-alert { display: flex; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--r-card); font-size: var(--fs-small); line-height: var(--lh-small); }
    .triage-alert.is-error { border-color: var(--danger); background: var(--danger-soft); color: var(--danger-ink); }
    .triage-alert.is-ok { border-color: var(--success); background: var(--success-soft); color: var(--success-ink); }
    .triage-alert p { margin: 0; }
    .triage-alert-title { font-weight: 600; }
    `;function gi(e){let t=new Set(e.map(e=>e.id)),n=e.length+1;for(;t.has(`s`+n);)n+=1;return`s`+n}function _i(e){return Rn.map(t=>(0,d.jsxs)(`option`,{value:t,children:[t,` · ~`,e[t],` мин`]},t))}function vi({value:e,baseMinutes:t,onChange:n,error:r}){return(0,d.jsxs)(`fieldset`,{className:`field triage-fieldset`,children:[(0,d.jsx)(`legend`,{className:`field-label`,children:`Оценка сложности`}),(0,d.jsx)(`div`,{className:`seg`,role:`group`,"aria-label":`Оценка C1-C5`,children:Rn.map(t=>(0,d.jsx)(`button`,{type:`button`,className:e===t?`is-active`:``,"aria-pressed":e===t,onClick:()=>n(t),children:t},t))}),(0,d.jsx)(`p`,{className:`field-hint`,"aria-live":`polite`,children:e?`Прогноз `+Un(e,t):`Оценка обязательна: прогноз появится после выбора`}),r?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:r}):null]})}function yi({streams:e,models:t,wip:n,onChange:r,error:i}){let a=Wn(e),o=(t,n)=>r(e.map((e,r)=>r===t?{...e,...n}:e)),s=t=>r(e.filter((e,n)=>n!==t));return(0,d.jsxs)(`section`,{className:`triage-block`,"aria-label":`Потоки`,children:[(0,d.jsxs)(`div`,{className:`triage-block-head`,children:[(0,d.jsx)(`h3`,{className:`triage-block-title`,children:`Потоки`}),(0,d.jsxs)(`span`,{className:`triage-meta`+(a>n.limit?` is-over`:``),children:[a,` из WIP `,n.limit,` · свободно `,Gn(n)]})]}),e.length?(0,d.jsx)(`ul`,{className:`triage-rows`,children:e.map((e,n)=>(0,d.jsxs)(`li`,{className:`triage-row`,children:[(0,d.jsx)(`select`,{className:`select`,"aria-label":`Модель потока `+(n+1),value:e.model,onChange:e=>o(n,{model:e.target.value}),children:t.map(e=>(0,d.jsxs)(`option`,{value:e.id,children:[e.label,` · свободно `,e.free]},e.id))}),(0,d.jsx)(`input`,{className:`input triage-count`,type:`number`,min:1,step:1,"aria-label":`Воркеров в потоке `+(n+1),value:e.count,onChange:e=>o(n,{count:Number(e.target.value)})}),(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Удалить поток `+(n+1),onClick:()=>s(n),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})})]},e.id))}):(0,d.jsx)(`p`,{className:`field-hint`,children:`Потоков нет: карточка пойдёт одним потоком по умолчанию.`}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>r([...e,{id:gi(e),model:t[0]?.id??``,count:1}]),disabled:!t.length,children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Добавить поток`]}),i?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:i}):null]})}function bi({children:e,baseMinutes:t,onChange:n,errors:r}){let i=(t,r)=>n(e.map((e,n)=>n===t?{...e,...r}:e)),a=t=>n(e.filter((e,n)=>n!==t));return(0,d.jsxs)(`section`,{className:`triage-block`,"aria-label":`Дочерние карточки`,children:[(0,d.jsxs)(`div`,{className:`triage-block-head`,children:[(0,d.jsx)(`h3`,{className:`triage-block-title`,children:`Декомпозиция`}),(0,d.jsxs)(`span`,{className:`triage-meta`,children:[e.length,` дочерних`]})]}),e.length?(0,d.jsx)(`ol`,{className:`triage-rows`,children:e.map((e,n)=>{let o=r?.childRows[n];return(0,d.jsxs)(`li`,{className:`triage-child`,children:[(0,d.jsxs)(`div`,{className:`triage-child-head`,children:[(0,d.jsx)(`span`,{className:`triage-order`,children:n+1}),(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Удалить дочернюю `+(n+1),onClick:()=>a(n),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})})]}),(0,d.jsx)(`input`,{className:`input`,"aria-label":`Заголовок дочерней `+(n+1),placeholder:`Заголовок`,value:e.title,onChange:e=>i(n,{title:e.target.value})}),o?.title?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:o.title}):null,(0,d.jsx)(`input`,{className:`input`,"aria-label":`Кратко о дочерней `+(n+1),placeholder:`Кратко: что сделать`,value:e.note,onChange:e=>i(n,{note:e.target.value})}),o?.note?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:o.note}):null,(0,d.jsxs)(`div`,{className:`triage-child-foot`,children:[(0,d.jsx)(`select`,{className:`select`,"aria-label":`Оценка дочерней `+(n+1),value:e.estimate,onChange:e=>i(n,{estimate:e.target.value}),children:_i(t)}),(0,d.jsxs)(`span`,{className:`triage-meta`,children:[`~`,Hn(e.estimate,t),` мин`]})]})]},n)})}):(0,d.jsx)(`p`,{className:`field-hint`,children:`Дочерних нет: разбор без декомпозиции не применяется.`}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>n([...e,{title:``,note:``,estimate:`C2`}]),children:[(0,d.jsx)(`i`,{className:`i i-plus`,"aria-hidden":`true`}),`Добавить дочернюю`]}),r?.children?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:r.children}):null]})}function xi({plan:e,api:t,onApplied:n}){let[r,i]=(0,u.useState)(e.draft.estimate),[a,o]=(0,u.useState)(e.draft.streams),[s,c]=(0,u.useState)(e.draft.children),[l,f]=(0,u.useState)(e.draft.rationale),[p,m]=(0,u.useState)(``),[h,g]=(0,u.useState)(null),[_,v]=(0,u.useState)(null),[y,b]=(0,u.useState)(null),[x,S]=(0,u.useState)(null),C=y!==null||x!==null;async function w(i){let o=Kn({estimate:r,streams:a,children:s,reason:p,outcome:i},e.wip);if(g(o),v(null),r&&!qn(o)){b(i);try{let o=await t.apply({cardId:e.card.id,outcome:i,estimate:r,streams:a,children:s,rationale:l.trim(),...i===`keep`?{reason:p.trim()}:{}});S(o),n?.(o)}catch(e){v(Nn(e))}finally{b(null)}}}return(0,d.jsxs)(`form`,{className:`triage-form`,"aria-label":`Разбор карточки`,onSubmit:e=>{e.preventDefault(),w(`todo`)},children:[(0,d.jsxs)(`header`,{className:`triage-card`,children:[(0,d.jsx)(`span`,{className:`triage-card-id mono`,children:e.card.id}),(0,d.jsx)(`span`,{className:`tag`,children:e.card.priority}),(0,d.jsx)(`h2`,{className:`triage-card-title`,children:e.card.title||`Без названия`}),e.card.reason?(0,d.jsxs)(`p`,{className:`field-hint`,children:[`Оставлена в Triage: `,e.card.reason]}):null]}),(0,d.jsx)(vi,{value:r,baseMinutes:e.baseMinutes,onChange:i,error:h?.estimate}),(0,d.jsx)(yi,{streams:a,models:e.models,wip:e.wip,onChange:o,error:h?.streams}),(0,d.jsx)(bi,{children:s,baseMinutes:e.baseMinutes,onChange:c,errors:h}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`triage-rationale`,children:`Обоснование`}),(0,d.jsx)(`textarea`,{className:`input triage-textarea`,id:`triage-rationale`,placeholder:`Почему такая оценка, потоки и декомпозиция`,value:l,onChange:e=>f(e.target.value)})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`triage-reason`,children:`Причина, если оставить в Triage`}),(0,d.jsx)(`input`,{className:`input`,id:`triage-reason`,type:`text`,placeholder:`Чего не хватает для разбора`,value:p,onChange:e=>m(e.target.value)}),h?.reason?(0,d.jsx)(`p`,{className:`triage-error`,role:`alert`,children:h.reason}):null]}),_?(0,d.jsxs)(`div`,{className:`triage-alert is-error`,role:`alert`,children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`p`,{className:`triage-alert-title`,children:`Сервер не принял разбор`}),(0,d.jsx)(`p`,{children:_.message}),_.hint?(0,d.jsx)(`p`,{children:_.hint}):null]})]}):null,x?(0,d.jsxs)(`div`,{className:`triage-alert is-ok`,role:`status`,children:[(0,d.jsx)(`i`,{className:`i i-check`,"aria-hidden":`true`}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`p`,{className:`triage-alert-title`,children:x.outcome===`todo`?`Разбор применён: карточка в Todo`:`Карточка оставлена в Triage`}),(0,d.jsx)(`p`,{children:x.message})]})]}):null,(0,d.jsxs)(`footer`,{className:`sb-flyout-foot triage-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,disabled:C,onClick:()=>{w(`keep`)},children:y===`keep`?`Оставляю…`:`Оставить в Triage`}),(0,d.jsx)(`button`,{className:`btn btn-primary`,type:`submit`,disabled:C,children:y===`todo`?`Применяю…`:`Применить разбор`})]})]})}function Si({cardId:e,api:t,onClose:n,onApplied:r}){let i=(0,u.useMemo)(()=>t??or(),[t]),{state:a,reload:o}=oi(()=>i.plan(e),[i,e],{emptyWhen:e=>e.card.column!==`triage`});return(0,d.jsxs)(`aside`,{className:`sb-flyout sb-flyout-left triage-flyout`,"aria-label":`Разбор карточки в Triage`,children:[(0,d.jsx)(`style`,{children:hi}),(0,d.jsxs)(`div`,{className:`sb-flyout-head`,children:[(0,d.jsx)(`span`,{className:`sb-flyout-title`,children:`Разбор Triage`}),n?(0,d.jsx)(`button`,{className:`btn-icon`,type:`button`,"aria-label":`Свернуть Triage`,onClick:n,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}):null]}),(0,d.jsx)(`div`,{className:`sb-flyout-body`,children:(0,d.jsx)(mi,{state:a,onRetry:o,skeleton:`list`,empty:{title:`Карточка уже не в Triage`,text:`Разбор применяется только к карточкам колонки Triage.`},children:e=>(0,d.jsx)(xi,{plan:e,api:i,onApplied:r},e.card.id+`:`+e.card.column)})})]})}var Ci={idle:`проверки не запускались`,"checks-running":`проверки идут`,"checks-green":`проверки зелёные`,pushed:`залит, ждёт ПР`,pr:`ПР создан`,merged:`смержен`},wi=`
    .triage-mount { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
    .triage-mount .sb-flyout { display: flex; pointer-events: auto; }
    `;function Ti(){let{state:e,move:t,toggleColumn:n,addCard:r,toast:i}=G(),[a,o]=(0,u.useState)(null),[s,c]=(0,u.useState)(null),l=(0,u.useRef)(null),[f,p]=(0,u.useState)({left:0,max:0}),[m,h]=(0,u.useState)(null),g=m?.cardId??null,_=e.releases.find(t=>t.id===e.activeRelease),v=e.cards.filter(e=>e.columnId===`pre_release`&&(!_?.id||e.release===_.id)).length;(0,u.useEffect)(()=>{let e=l.current;if(!e)return;let t=()=>p({left:e.scrollLeft,max:e.scrollWidth-e.clientWidth});return t(),window.addEventListener(`resize`,t),()=>window.removeEventListener(`resize`,t)},[e.collapsed]);function y(t){if(g===t)return;let n=hr({seed:{cards:e.cards.filter(e=>e.columnId===`triage`).map(e=>({id:e.id,title:e.title,column:`triage`,priority:e.priority,size:e.size,estimateMin:e.estimate,reason:e.reason??null})),models:kr.models.map(e=>({id:e.name.toLowerCase(),label:e.label,workers:e.count,free:Math.max(0,e.count-e.busy)})),wip:{limit:Sr.find(e=>e.id===`in_progress`)?.wip??3,inProgress:e.cards.filter(e=>e.columnId===`in_progress`).length}}});h({cardId:t,api:or(n),transport:n})}let b=(0,u.useCallback)(()=>{g&&(h(null),document.querySelector(`a.task-card[aria-label^="`+g+`:"]`)?.focus())},[g]);(0,u.useEffect)(()=>{if(!g)return;let e=e=>{e.key===`Escape`&&(e.stopPropagation(),b())};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[g,b]);function x(n){if(n.outcome!==`todo`)return;let a=e.cards.find(e=>e.id===n.cardId);if(!a)return;let o=Nr(e,a,`todo`);if(o){i(`warning`,`Разбор применён, но карточка осталась в Triage`,o.text);return}let s=m?.transport.snapshot().applied.at(-1)?.children??[];t(n.cardId,`todo`);let c=Number(jr(e.cards).slice(1));s.forEach((e,t)=>{r({id:`k`+(c+t),columnId:`todo`,type:a.type,priority:a.priority,size:e.estimate,status:`waiting`,agent:a.agent,estimate:wr[e.estimate],title:e.title,description:e.note})})}function S(e){let t=e.target;if(!(t instanceof Element))return;let n=t.closest(`a.task-card`);if(!n||n.closest(`section.column`)?.getAttribute(`data-col`)!==`triage`)return;let r=(n.getAttribute(`aria-label`)??``).split(`:`)[0].trim();r&&(e.preventDefault(),e.stopPropagation(),y(r))}function C(t){let n=e.cards.filter(e=>e.columnId===t);if(e.mode===`release`&&_&&Cr.includes(t)&&(n=n.filter(e=>!e.release||e.release===_.id||e.epicRole===`parent`)),e.search){let t=e.search.toLowerCase();n=n.filter(e=>(e.id+` `+e.title+` `+e.agent).toLowerCase().includes(t))}return e.typeFilter&&(n=n.filter(t=>t.type===e.typeFilter)),n}let w={draggingId:a,drop:s,onCardDragStart:e=>t=>{t.dataTransfer.setData(`text/plain`,e),t.dataTransfer.effectAllowed=`move`,o(e)},onCardDragEnd:()=>{o(null),c(null)},onCardDragOver:(e,t)=>c({columnId:e,beforeId:t}),onColumnDragOver:e=>c(t=>t?.columnId===e?t:{columnId:e,beforeId:null}),onColumnDrop:e=>{a&&t(a,e,s?.beforeId??null),o(null),c(null)},onColumnDragLeave:(e,t)=>{t.currentTarget.contains(t.relatedTarget)||c(t=>t?.columnId===e?null:t)}},T=_?.id?_.locked?`скоуп закреплён`:`скоуп не закреплён (в Pre-release `+v+`/`+_.scope+`)`:`режим Канбан без релиза`,E=[_?.id?`Релиз: `+_.label:``,e.typeFilter?`Тип: `+e.typeFilter:``,e.search?`Поиск: `+e.search:``].filter(Boolean);return(0,d.jsxs)(`section`,{className:`surface-panel board`,"aria-label":`Доска оркестратора`,onClickCapture:S,children:[(0,d.jsx)(Gr,{}),(0,d.jsxs)(`div`,{className:`scope-line`,"aria-label":`Статус релиза`,children:[(0,d.jsx)(`span`,{className:`scope-dot`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{children:_?.label??`Канбан`}),(0,d.jsx)(`span`,{className:`sep`,children:`·`}),(0,d.jsx)(`span`,{children:T}),(0,d.jsx)(`span`,{className:`sep`,children:`·`}),(0,d.jsx)(`span`,{children:Ci[e.prerelease.stage]}),e.mode===`release`?(0,d.jsx)(`span`,{className:`tag`,children:`режим Релиз: скоуп не пополняется сам`}):null,e.prerelease.blocked?(0,d.jsx)(`span`,{className:`tag`,children:`мержи заблокированы`}):null]}),e.stopped?(0,d.jsxs)(`div`,{className:`stop-line`,children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),`Стоп включён: этапы не берут новые карточки · текущие доделывают этап и встают Suspended`]}):null,E.length?(0,d.jsx)(`div`,{className:`filters-bar`,"aria-label":`Активные фильтры`,children:E.map(e=>(0,d.jsx)(`span`,{className:`filter-chip`,children:e},e))}):null,(0,d.jsxs)(`div`,{className:`board-viewport`,children:[(0,d.jsxs)(`div`,{className:`board-scroll`,ref:l,onScroll:e=>p({left:e.currentTarget.scrollLeft,max:e.currentTarget.scrollWidth-e.currentTarget.clientWidth}),"aria-label":`Колонки доски, прокрутка по горизонтали`,children:[Sr.map(t=>(0,d.jsx)(`input`,{className:`col-toggle`,type:`checkbox`,id:`col-`+t.key,checked:!e.collapsed[t.id],onChange:()=>n(t.id),"aria-label":`Показывать колонку `+t.title},t.id)),(0,d.jsx)(`div`,{className:`columns`,children:Sr.map(e=>(0,d.jsx)(Ur,{column:e,cards:C(e.id),dnd:w},e.id))})]}),(0,d.jsx)(`button`,{className:`board-arrow board-arrow--prev`,type:`button`,"aria-label":`Прокрутить доску влево`,title:`Влево`,hidden:f.max<=2,disabled:f.left<=1,onClick:()=>l.current?.scrollBy({left:-288,behavior:`smooth`}),children:(0,d.jsx)(`i`,{className:`i i-chev-left`,"aria-hidden":`true`})}),(0,d.jsx)(`button`,{className:`board-arrow board-arrow--next`,type:`button`,"aria-label":`Прокрутить доску вправо`,title:`Вправо`,hidden:f.max<=2,disabled:f.left>=f.max-1,onClick:()=>l.current?.scrollBy({left:288,behavior:`smooth`}),children:(0,d.jsx)(`i`,{className:`i i-chev-right`,"aria-hidden":`true`})}),m?(0,d.jsxs)(`div`,{className:`triage-mount`,children:[(0,d.jsx)(`style`,{children:wi}),(0,d.jsx)(Si,{cardId:m.cardId,api:m.api,onClose:b,onApplied:x})]}):null]}),(0,d.jsxs)(`footer`,{className:`panel-footer`,children:[(0,d.jsxs)(`div`,{className:`footer-meta`,children:[(0,d.jsxs)(`span`,{children:[`карточек `,e.cards.length]}),(0,d.jsx)(`span`,{className:`sep`,children:`·`}),(0,d.jsxs)(`span`,{children:[`в работе `,e.cards.filter(e=>e.columnId===`in_progress`).length]}),(0,d.jsx)(`span`,{className:`sep`,children:`·`}),(0,d.jsxs)(`span`,{children:[`пул `,kr.busy,`/`,kr.total]}),(0,d.jsx)(`span`,{className:`sep`,children:`·`}),(0,d.jsxs)(`span`,{className:`footer-guard`,children:[(0,d.jsx)(`i`,{className:`i i-shield`,"aria-hidden":`true`}),`guard ok`]}),(0,d.jsx)(`span`,{className:`sep footer-agents-sep`,children:`·`}),(0,d.jsx)(`span`,{className:`footer-agents`,children:`агенты: coder-1m идёт (edit, сейчас) · coder-2j висит 12 мин`})]}),(0,d.jsxs)(B,{className:`btn btn-secondary btn-sm`,to:`/tick-report`,children:[(0,d.jsx)(`i`,{className:`i i-activity`,"aria-hidden":`true`}),`Отчёт тика`]})]}),e.modal?.kind===`new-card`?(0,d.jsx)(Jr,{}):null,e.modal?.kind===`release`?(0,d.jsx)(Xr,{}):null,e.confirm?(0,d.jsx)(qr,{}):null]})}function Ei({active:e=`board`}){return(0,d.jsxs)(`header`,{className:`app-header`,children:[(0,d.jsxs)(`a`,{className:`app-brand`,href:`/01-shell`,"aria-label":`Оркестратор — каркас панели`,children:[(0,d.jsx)(`span`,{className:`app-brand-mark`,"aria-hidden":`true`,children:(0,d.jsxs)(`svg`,{viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,d.jsx)(`circle`,{cx:`12`,cy:`12`,r:`2.4`}),(0,d.jsx)(`circle`,{cx:`5`,cy:`6`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`19`,cy:`6`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`5`,cy:`18`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`19`,cy:`18`,r:`1.8`}),(0,d.jsx)(`path`,{d:`M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9`})]})}),(0,d.jsx)(`span`,{className:`app-brand-name`,children:`Оркестратор`})]}),(0,d.jsxs)(`nav`,{className:`app-tabs`,"data-active":e,"aria-label":`Разделы оркестратора`,children:[(0,d.jsx)(`a`,{className:`app-tab t-board`,href:`/02-board`,children:`Доска`}),(0,d.jsx)(`a`,{className:`app-tab t-metrics`,href:`/04-metrics`,children:`Метрики`}),(0,d.jsx)(`a`,{className:`app-tab t-journal`,href:`/05-journal`,children:`Журнал`}),(0,d.jsx)(`a`,{className:`app-tab t-settings`,href:`/06-settings`,children:`Настройки`})]}),(0,d.jsxs)(`div`,{className:`app-header-right`,children:[(0,d.jsxs)(`button`,{className:`app-project`,type:`button`,"aria-label":`Проект: meal-provisioning`,children:[(0,d.jsx)(`i`,{className:`i i-folder`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`app-project-name`,children:`meal-provisioning`}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]}),(0,d.jsxs)(`a`,{className:`app-bell`,href:`/08-notifications`,"aria-label":`Уведомления, 3 непрочитанных`,children:[(0,d.jsx)(`i`,{className:`i i-bell`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`app-bell-count`,"aria-hidden":`true`,children:`3`})]}),(0,d.jsxs)(`details`,{className:`app-profile`,children:[(0,d.jsx)(`summary`,{className:`app-avatar`,"aria-label":`Профиль — DD`,children:`DD`}),(0,d.jsxs)(`div`,{className:`app-profile-menu`,children:[(0,d.jsxs)(`div`,{className:`app-profile-id`,children:[(0,d.jsx)(`span`,{className:`app-avatar`,"aria-hidden":`true`,children:`DD`}),(0,d.jsxs)(`span`,{className:`app-profile-meta`,children:[(0,d.jsx)(`strong`,{children:`Владелец`}),(0,d.jsx)(`span`,{children:`DD · meal-provisioning`})]})]}),(0,d.jsxs)(`a`,{className:`app-profile-link`,href:`/06-settings`,children:[(0,d.jsx)(`i`,{className:`i i-sliders`,"aria-hidden":`true`}),`Настройки оркестратора`]}),(0,d.jsxs)(`a`,{className:`app-profile-link`,href:`/08-notifications`,children:[(0,d.jsx)(`i`,{className:`i i-bell`,"aria-hidden":`true`}),`Уведомления`]}),(0,d.jsx)(`p`,{className:`app-profile-foot`,children:`Версия 1.0 · локальный режим`})]})]})]})]})}var Di=`orch-panel-root`;function Oi(){return document.querySelector(`.orch-panel-root`)}function ki(e,t,n){(0,u.useLayoutEffect)(()=>{let r=Oi(),i=new URLSearchParams(window.location.search),a=i.get(`theme`)||e||`light`,o=i.get(`state`)||t;r&&(r.lang=`ru`,r.dataset.theme=a,o?r.dataset.state=o:r.removeAttribute(`data-state`)),document.title=n},[e,t,n])}var Ai=s({}),ji=o((()=>{(function(){"use strict";var e=document.documentElement,t=null,n=null;function r(e,t){return(t||document).querySelector(e)}function i(e,t){return Array.prototype.slice.call((t||document).querySelectorAll(e))}function a(e,t){return e&&e.closest?e.closest(t):null}function o(e){e&&(t||(t=document.createElement(`div`),t.className=`ui-toast`,t.setAttribute(`role`,`status`),t.setAttribute(`aria-live`,`polite`),document.body.appendChild(t)),t.textContent=e,t.classList.add(`is-on`),window.clearTimeout(n),n=window.setTimeout(function(){t.classList.remove(`is-on`)},2100))}function s(){try{var t=new URL(window.location.href).searchParams.get(`state`);t&&e.setAttribute(`data-state`,t)}catch{}}function c(){s(),window.addEventListener(`popstate`,s),document.addEventListener(`click`,function(t){if(!(t.defaultPrevented||t.button!==0||t.metaKey||t.ctrlKey||t.shiftKey||t.altKey)){var n=a(t.target,`a[href]`);if(!(!n||n.target||n.hasAttribute(`download`))&&!n.classList.contains(`md-save`)){var r;try{r=new URL(n.href,window.location.href)}catch{return}if(r.origin===window.location.origin&&r.pathname===window.location.pathname&&r.searchParams.has(`state`)){t.preventDefault();var i=r.searchParams.get(`state`);e.setAttribute(`data-state`,i);try{window.history.pushState({state:i},``,r.href)}catch{}}}}})}function l(){i(`.board-viewport`).forEach(function(e){var t=r(`.board-scroll`,e),n=r(`.board-arrow--prev`,e),a=r(`.board-arrow--next`,e);if(!t||!n||!a)return;function o(){return Math.max(0,t.scrollWidth-t.clientWidth)}function s(){var e=o()>2;n.hidden=!e,a.hidden=!e,e&&(n.disabled=t.scrollLeft<=1,a.disabled=t.scrollLeft>=o()-1)}function c(){var e=i(`.column`,t).filter(function(e){return e.getBoundingClientRect().width>40})[0];return Math.max(240,Math.round((e?e.getBoundingClientRect().width:280)+8))}function l(e){var n=e*c();t.scrollBy?t.scrollBy({left:n,behavior:`smooth`}):t.scrollLeft+=n}n.addEventListener(`click`,function(){l(-1)}),a.addEventListener(`click`,function(){l(1)}),t.addEventListener(`scroll`,s,{passive:!0}),window.addEventListener(`resize`,s),document.addEventListener(`change`,function(e){e.target&&e.target.classList&&e.target.classList.contains(`col-toggle`)&&s()}),window.addEventListener(`load`,s),window.MutationObserver&&new MutationObserver(function(){s()}).observe(t,{childList:!0,subtree:!0,attributes:!0,attributeFilter:[`hidden`,`class`]}),s()})}function u(t){var n=t===`Тёмная`?`dark`:t===`Светлая`?`light`:window.matchMedia&&window.matchMedia(`(prefers-color-scheme: dark)`).matches?`dark`:`light`;e.setAttribute(`data-theme`,n);var i=r(`meta[name="color-scheme"]`);i&&i.setAttribute(`content`,n)}function d(){document.addEventListener(`click`,function(e){var t=a(e.target,`button[aria-pressed]`);if(t){var n=a(t,`.seg`);if(n)i(`button[aria-pressed]`,n).forEach(function(e){var n=e===t;e.setAttribute(`aria-pressed`,String(n)),e.classList.toggle(`is-active`,n)}),n.getAttribute(`aria-label`)===`Тема`&&u(t.textContent.trim());else{var r=t.getAttribute(`aria-pressed`)!==`true`;t.setAttribute(`aria-pressed`,String(r)),t.classList.contains(`tool-chip`)?t.classList.toggle(`is-on`,r):t.classList.contains(`is-on`)||t.classList.contains(`is-off`)?(t.classList.toggle(`is-on`,r),t.classList.toggle(`is-off`,!r)):t.classList.toggle(`is-active`,r)}}})}function f(){document.addEventListener(`click`,function(e){var t=a(e.target,`.search-clear`);if(t){var n=a(t,`.search`),s=n?r(`input`,n):null;s&&(s.value=``,s.focus(),s.dispatchEvent(new Event(`input`,{bubbles:!0})))}else{var c=a(e.target,`.filter-chip button`);if(c){var l=a(c,`.filter-chip`);l&&l.remove(),p()}else if(a(e.target,`.filter-reset`))i(`.filter-chip`).forEach(function(e){e.remove()}),p();else{var u=a(e.target,`.filter-panel-actions .btn`);if(u){var d=a(u,`.filter-panel`),f=a(u,`details`);if(u.textContent.indexOf(`Сбросить`)>=0){if(d){i(`select`,d).forEach(function(e){e.selectedIndex=0}),i(`input[type="checkbox"]`,d).forEach(function(e){e.checked=!1});var m=r(`.filter-panel-note`,d);m&&(m.textContent=`Активно: 0`)}o(`Фильтры сброшены`)}else o(`Фильтры применены`);f&&(f.open=!1)}}}})}function p(){var e=i(`.filter-chip`).length;i(`.filter-count`).forEach(function(t){t.textContent=String(e)}),i(`.filter-panel-note`).forEach(function(t){t.textContent=`Активно: `+e})}function m(){document.addEventListener(`click`,function(e){var t=a(e.target,`.notif-readall`);if(t){i(`.notif-dot`).forEach(function(e){e.hidden=!0}),t.textContent=`Прочитано`,t.disabled=!0;var n=r(`.app-bell-count`);n&&(n.hidden=!0)}else{var o=a(e.target,`.toast-close`),s=a(e.target,`.toast .btn`);if(o||s&&s.textContent.indexOf(`Скрыть`)>=0){var c=a(o||s,`.toast`);c&&(c.hidden=!0)}}})}function h(){document.addEventListener(`click`,function(e){var t=a(e.target,`.journal-live .btn`);if(t){var n=t.textContent.trim();if(!(n.indexOf(`Пауза`)<0&&n.indexOf(`Продолжить`)<0)){var i=a(t,`.journal-live`),o=i.classList.toggle(`is-paused`);t.innerHTML=o?`<i class="i i-play" aria-hidden="true"></i>Продолжить`:`<i class="i i-pause" aria-hidden="true"></i>Пауза`,t.setAttribute(`aria-pressed`,String(o));var s=r(`.live-status`,i);if(s){var c=Array.prototype.slice.call(s.childNodes).filter(function(e){return e.nodeType===3})[0];c&&(c.nodeValue=o?`пауза`:`live`)}}}})}function g(e){var t=e%10,n=e%100;return t===1&&n!==11?`строка`:t>=2&&t<=4&&(n<12||n>14)?`строки`:`строк`}function _(e,t){var n=r(`.md-hint`,e);if(n){var i=t.value.split(`
    `).length;n.textContent=`Markdown · `+i+` `+g(i)}}function v(e,t,n){var r=t.selectionStart,i=t.selectionEnd,a=t.value.slice(r,i),o=``,s=``,c=``;if(n===`Жирный`)o=`**`,s=`**`,c=`текст`;else if(n===`Курсив`)o=`*`,s=`*`,c=`текст`;else if(n===`Код`)o="`",s="`",c=`код`;else if(n===`Список`)o=`- `,c=`пункт`;else if(n===`Ссылка`)o=`[`,s=`](url)`,c=`текст`;else return;var l=o+(a||c)+s;t.setRangeText(l,r,i,`end`),t.dispatchEvent(new Event(`input`,{bubbles:!0})),t.focus(),a||t.setSelectionRange(r+o.length,r+o.length+c.length)}function y(){i(`.md-editor`).forEach(function(e){var t=r(`textarea`,e);t&&(t.dataset.initialValue=t.value,_(e,t),t.addEventListener(`input`,function(){_(e,t)}))}),document.addEventListener(`click`,function(e){var t=a(e.target,`.md-btn`);if(t){var n=a(t,`.md-editor`),s=n?r(`textarea`,n):null,c=t.getAttribute(`aria-label`)||``;if(c===`Предпросмотр`){o(`Предпросмотр Markdown`);return}s&&v(n,s,c)}else{var l=a(e.target,`.md-reset`);if(l){var u=a(l,`.md-editor`),d=u?r(`textarea`,u):null;d&&d.dataset.initialValue!==void 0&&(d.value=d.dataset.initialValue,d.dispatchEvent(new Event(`input`,{bubbles:!0})),o(`Изменения сброшены`))}else a(e.target,`.md-save`)&&(e.preventDefault(),i(`.tab-dirty`).forEach(function(e){e.hidden=!0}),o(`Описание сохранено`))}})}function b(){i(`.composer-area`).forEach(function(e){var t=a(e,`.composer`);if(!t)return;var n=r(`.composer-count`,t),i=r(`.composer-row button`,t);function s(){n&&(n.textContent=e.value.length+`/2000`),i&&(i.disabled=e.value.trim().length===0)}e.addEventListener(`input`,s),s(),i&&i.addEventListener(`click`,function(){var n=e.value.trim();if(n){var i=r(`.comment-list`,t.parentElement)||r(`.comment-list`);if(i){var a=document.createElement(`article`);a.className=`comment`;var s=document.createElement(`span`);s.className=`av av--accent`,s.setAttribute(`aria-hidden`,`true`),s.textContent=`DD`;var c=document.createElement(`div`);c.className=`comment-body`;var l=document.createElement(`div`);l.className=`comment-head`;var u=document.createElement(`span`);u.className=`comment-author`,u.textContent=`владелец`;var d=document.createElement(`span`);d.className=`comment-time`,d.textContent=`сейчас`,l.appendChild(u),l.appendChild(d);var f=document.createElement(`p`);f.className=`comment-text`,f.textContent=n,c.appendChild(l),c.appendChild(f),a.appendChild(s),a.appendChild(c),i.appendChild(a)}e.value=``,e.dispatchEvent(new Event(`input`,{bubbles:!0})),o(`Комментарий отправлен`)}})})}function x(){document.addEventListener(`click`,function(t){var n=a(t.target,`.password-eye`);if(n){var s=a(n,`.password-field`),c=s?r(`input`,s):null;if(c){var l=c.type===`password`;c.type=l?`text`:`password`,n.setAttribute(`aria-label`,l?`Скрыть введённый токен`:`Показать введённый токен`)}}else{var u=a(t.target,`.hist-item`);if(u)i(`.hist-item`).forEach(function(e){e.classList.toggle(`is-selected`,e===u),e===u?e.setAttribute(`aria-current`,`true`):e.removeAttribute(`aria-current`)});else if(a(t.target,`.sb-open`))window.location.href=`02-board.html`;else{var d=a(t.target,`.mzw-code-actions .btn`);if(d&&d.textContent.indexOf(`Скопировать`)>=0){var f=r(`.mzw-code`),p=f?f.textContent:``;navigator.clipboard&&p&&navigator.clipboard.writeText(p).catch(function(){}),o(`Сниппет скопирован`)}else{var m=a(t.target,`button`);if(m&&m.textContent.trim().indexOf(`Создать карточку`)>=0)window.location.href=/11-new-card\.html$/.test(window.location.pathname)?`02-board.html`:`11-new-card.html`;else if(a(t.target,`.calib-error .btn`))e.setAttribute(`data-state`,`default`),o(`Повторяю калибровку`);else{var h=a(t.target,`.thumb-remove`);if(h){var g=a(h,`.thumb`);g&&g.remove(),o(`Файл удалён`)}else{var _=a(t.target,`.modal-foot button.btn-primary`);if(_&&_.textContent.indexOf(`Сохранить`)>=0)o(`Сохранено`);else{var v=a(t.target,`button`);if(v&&v.textContent.trim()===`Восстановить`)o(`Версия восстановлена`);else if(a(t.target,`.access-check .btn`))o(`Токен проверен`);else{var y=a(t.target,`button`);if(y&&y.textContent.indexOf(`Открыть файл профиля`)>=0)o(`Файл профиля открывается системным редактором`);else{var b=a(t.target,`button`);if(b&&b.textContent.trim()===`Показать лог`)o(`Лог сервиса — в консоли плагина`);else{var x=a(t.target,`button`);x&&x.textContent.trim()===`Повторить`&&o(`Повторяю запрос`)}}}}}}}}}})}function S(){c(),l(),d(),f(),m(),h(),y(),b(),x()}document.readyState===`loading`?document.addEventListener(`DOMContentLoaded`,S):S()})()}));function q(e,t){return e.getAttribute(t)??void 0}function Mi(e){return(0,d.jsx)(vr,{href:q(e,`href`),type:q(e,`type`),priority:q(e,`priority`),status:q(e,`status`),epic:q(e,`epic`),epicRole:q(e,`epicRole`)??q(e,`epicrole`),id:q(e,`id`)??``,title:q(e,`title`)??``,size:q(e,`size`),reason:q(e,`reason`),agent:q(e,`agent`)??``,time:q(e,`time`)??``,unread:q(e,`unread`),stack:q(e,`stack`)})}function Ni({screen:e}){let t=(0,u.useRef)(null);return ki(e.theme,e.state,e.title),(0,u.useEffect)(()=>{let e=t.current;if(!e)return;let n=[];e.querySelectorAll(`c-app-header`).forEach(e=>{let t=(0,p.createRoot)(e);t.render((0,d.jsx)(Ei,{active:q(e,`active`)})),n.push(t)}),e.querySelectorAll(`c-task-card`).forEach(e=>{let t=(0,p.createRoot)(e);t.render(Mi(e)),n.push(t)});let r=0,i=window.setTimeout(()=>{r=window.requestAnimationFrame(()=>{Promise.resolve().then(()=>(ji(),Ai))})},0);return()=>{window.clearTimeout(i),window.cancelAnimationFrame(r),n.forEach(e=>e.unmount())}},[e]),(0,d.jsxs)(d.Fragment,{children:[e.css?(0,d.jsx)(`style`,{children:e.css}):null,(0,d.jsx)(`div`,{ref:t,className:`app-screen`,dangerouslySetInnerHTML:{__html:e.html}})]})}var Pi={"/01-shell":`/board`,"/02-board":`/board`,"/02-board-dark":`/board`,"/04-metrics":`/metrics`,"/05-journal":`/journal`,"/06-settings":`/settings`,"/06b-roles-soul":`/settings/soul`,"/06c-roles-history":`/settings/soul/history`,"/07-sidebar":`/sidebar`,"/08-notifications":`/notifications`,"/09-epic-stack":`/epic`,"/10-states":`/states`,"/11-new-card":`/new-card`,"/12-tick-report":`/tick-report`,"/13-model-wizard":`/model-wizard`};function Fi(e){let t=new DOMParser().parseFromString(e,`text/html`);t.querySelectorAll(`c-app-header, .page-under, .modal-backdrop, .backdrop, .under-frame`).forEach(e=>e.remove());let n=t.body.querySelector(`:scope > main`);if(!n)return t.body.innerHTML;if(n.classList.contains(`content-wrap`))return n.innerHTML;let r=t.createElement(`div`);return r.className=n.className,r.innerHTML=n.innerHTML,r.outerHTML}function Ii(e,t){let n=e.selectionStart,r=e.selectionEnd,i=e.value.slice(n,r),a={Жирный:[`**`,`**`,`текст`],Курсив:[`*`,`*`,`текст`],Код:["`","`",`код`],Список:[`- `,``,`пункт`],Ссылка:[`[`,`](url)`,`текст`]}[t];if(!a)return;let[o,s,c]=a;e.setRangeText(o+(i||c)+s,n,r,`end`),e.dispatchEvent(new Event(`input`,{bubbles:!0})),e.focus()}function Li({screenKey:e,state:t,transform:n,interceptHref:r,className:i}){let a=Kr[e],o=(0,u.useRef)(null),s=nt(),c=G(),l=(0,u.useMemo)(()=>{let e=Fi(a.html);return n?n(e):e},[a.html,n]),f=t??a.state;(0,u.useEffect)(()=>{let e=o.current;if(!e)return;let t=[];return e.querySelectorAll(`c-task-card`).forEach(e=>{let n=(0,p.createRoot)(e);n.render(Mi(e)),t.push(n)}),()=>t.forEach(e=>e.unmount())},[l]);function m(e){let t=o.current,n=e.target instanceof Element?e.target:null;if(!t||!n)return;let i=n.closest(`a[href]`);if(i instanceof HTMLAnchorElement&&i.classList.contains(`md-save`)){e.preventDefault(),t.querySelectorAll(`.tab-dirty`).forEach(e=>e.remove()),c.toast(`success`,`Описание сохранено`);return}if(i instanceof HTMLAnchorElement){let n=i.getAttribute(`href`)??``;if(n.startsWith(`?state=`)){e.preventDefault();let r=new URLSearchParams(n.slice(1)).get(`state`);r&&(t.dataset.state=r);return}if(n.startsWith(`/`)&&!n.startsWith(`//`)){if(e.preventDefault(),r?.(n))return;let t=n.split(`?`)[0];if(t===`/03-card-drawer`){c.openCard(`k4687`),s(`/board`);return}s(Pi[t]??`/board`);return}}let a=n.closest(`button`);if(!a)return;if(a.classList.contains(`notif-readall`)){t.querySelectorAll(`.notif-dot`).forEach(e=>e.remove()),a.textContent=`Прочитано`,a.disabled=!0,c.readNotifications();return}if(a.classList.contains(`toast-close`)||a.textContent?.trim()===`Скрыть`){a.closest(`.toast`)?.remove();return}if(a.closest(`.journal-live`)){let e=a.closest(`.journal-live`),t=e?.classList.toggle(`is-paused`);a.innerHTML=t?`<i class="i i-play" aria-hidden="true"></i>Продолжить`:`<i class="i i-pause" aria-hidden="true"></i>Пауза`,a.setAttribute(`aria-pressed`,String(!!t));let n=e?.querySelector(`.live-status`);n&&(n.textContent=t?` пауза`:` live`);return}if(a.classList.contains(`md-btn`)){let e=a.closest(`.md-editor`)?.querySelector(`textarea`);e&&Ii(e,a.getAttribute(`aria-label`)??``);return}if(a.classList.contains(`md-reset`)){let e=a.closest(`.md-editor`)?.querySelector(`textarea`);e&&(e.value=e.defaultValue,e.dispatchEvent(new Event(`input`,{bubbles:!0})),c.toast(`accent`,`Изменения сброшены`));return}if(a.classList.contains(`thumb-remove`)){a.closest(`.thumb`)?.remove(),c.toast(`accent`,`Файл удалён`);return}if(a.closest(`.composer`)){let e=a.closest(`.composer`),t=e?.querySelector(`textarea`),n=e?.parentElement?.querySelector(`.comment-list`)??document.querySelector(`.comment-list`),r=t?.value.trim();if(!t||!r||!n)return;let i=document.createElement(`article`);i.className=`comment`;let o=document.createElement(`span`);o.className=`av av--accent`,o.setAttribute(`aria-hidden`,`true`),o.textContent=`DD`;let s=document.createElement(`div`);s.className=`comment-body`;let l=document.createElement(`div`);l.className=`comment-head`;let u=document.createElement(`span`);u.className=`comment-author`,u.textContent=`владелец`;let d=document.createElement(`span`);d.className=`comment-time`,d.textContent=`сейчас`,l.append(u,d);let f=document.createElement(`p`);f.className=`comment-text`,f.textContent=r,s.append(l,f),i.append(o,s),n.append(i),t.value=``,t.dispatchEvent(new Event(`input`,{bubbles:!0})),c.toast(`success`,`Комментарий отправлен`);return}if(a.classList.contains(`password-eye`)){let e=a.closest(`.password-field`)?.querySelector(`input`);e&&(e.type=e.type===`password`?`text`:`password`);return}if(a.classList.contains(`hist-item`)){t.querySelectorAll(`.hist-item`).forEach(e=>e.classList.toggle(`is-selected`,e===a));return}if(a.textContent?.includes(`Создать карточку`)){let e=e=>t.querySelector(e)?.value??``,n=e(`#new-card-title`).trim();if(!n){c.toast(`warning`,`Нужен заголовок`,`Заполни поле «Заголовок»`);return}let r=t.querySelector(`input[name="new-card-type"]:checked`)?.value??`feat`,i=t.querySelector(`input[name="new-card-prio"]:checked`)?.value??`P2`,a=t.querySelector(`.nc-form .seg button.is-active`)?.textContent?.trim()??`C2`,o=Sr.find(t=>t.title===e(`#new-card-column`))?.id??`triage`,l=e(`#new-card-agent`),u=e(`#new-card-epic`),d=u.startsWith(`k`)?u.split(` `)[0]:``,f=e(`#new-card-release`),p=e(`#new-card-tags`).split(`,`).map(e=>e.trim()).filter(Boolean);c.addCard({id:jr(c.state.cards),columnId:o,type:r,priority:i,size:a,status:`waiting`,agent:l.startsWith(`Авто`)?`lead`:l,estimate:wr[a],title:n,release:f||void 0,tags:p,description:e(`#new-card-desc`)},d||void 0),s(`/board`);return}if(a.textContent?.trim()===`Восстановить`){c.toast(`success`,`Версия восстановлена`,`Новый снапшот в истории, старый не переписан`);return}if(a.closest(`.mzw-code-actions`)){let e=t.querySelector(`.mzw-code`)?.textContent??``;navigator.clipboard?.writeText(e),c.toast(`accent`,`Сниппет скопирован`);return}if(a.classList.contains(`calib-error`)||a.closest(`.calib-error`)){t.dataset.state=`default`,c.toast(`accent`,`Повторяю калибровку`);return}let l=a.closest(`.seg`);if(l)l.querySelectorAll(`button`).forEach(e=>{e.classList.toggle(`is-active`,e===a),e.setAttribute(`aria-pressed`,String(e===a))});else{if(a.hasAttribute(`aria-pressed`)){let e=a.getAttribute(`aria-pressed`)!==`true`;a.setAttribute(`aria-pressed`,String(e)),a.classList.toggle(`is-on`,e),a.classList.toggle(`is-active`,e)}a.classList.contains(`role-item`)&&t.querySelectorAll(`.role-item`).forEach(e=>e.classList.toggle(`is-active`,e===a))}}return(0,d.jsxs)(`div`,{className:`raw-host `+(i??``),ref:o,"data-state":f||void 0,onClick:m,children:[a.css?(0,d.jsx)(`style`,{children:a.css}):null,(0,d.jsx)(`div`,{dangerouslySetInnerHTML:{__html:l}})]})}var Ri=[`study`,`implement`,`tests`,`gates`,`report`],zi={study:`Разбор`,implement:`Код`,tests:`Тесты`,gates:`Гейты`,report:`Отчёт`};function Bi(e){return typeof e==`string`&&Ri.includes(e)}function Vi(e){return String(Math.round(e*10)/10)}function Hi(e,t){let n=e.reduce((e,t)=>Math.max(e,t.min),0);return n<=0?0:Math.round(t.min/n*100)}function Ui(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Wi(e){if(!Ui(e))throw U(`Этап замера - не объект`);let t=e.name;if(!Bi(t))throw U(`Неизвестный этап замера: `+String(t));let n=e.min;if(typeof n!=`number`||!Number.isFinite(n)||n<0)throw U(`У этапа `+t+` нет неотрицательных минут`);return{name:t,min:n}}function Gi(e){if(!Ui(e))throw U(`Замер - не объект`);let t=e.agent;if(typeof t!=`string`||!t)throw U(`У замера нет агента`);let n=e.model;if(n!==void 0&&typeof n!=`string`)throw U(`У замера `+t+` модель - не строка`);let r=e.totalMin;if(typeof r!=`number`||!Number.isFinite(r)||r<0)throw U(`У замера `+t+` нет неотрицательного итога`);let i=e.stages;if(!Array.isArray(i))throw U(`У замера `+t+` нет списка этапов`);let a=i.map(Wi);if(new Set(a.map(e=>e.name)).size!==a.length)throw U(`У замера `+t+` повторяются этапы`);a.sort((e,t)=>Ri.indexOf(e.name)-Ri.indexOf(t.name));let o=e.empty;if(typeof o!=`boolean`)throw U(`У замера `+t+` нет признака пустоты`);let s=e.open;if(typeof s!=`boolean`)throw U(`У замера `+t+` нет признака «идёт»`);return{agent:t,model:n??``,totalMin:r,stages:a,empty:o,open:s}}function Ki(e=Xi()){return{async list(t){if(!t)throw U(`card_measures: нужен cardId`);let n=await e.call(`card_measures`,{cardId:t});if(!n.ok)throw H(n);if(!Array.isArray(n.measures))throw U(`Ответ card_measures без списка замеров`);return n.measures.map(Gi)}}}var qi={k4687:[{agent:`coder-1m`,model:`DeepSeek Flash 4.1`,totalMin:7,stages:[{name:`study`,min:2},{name:`implement`,min:5}],empty:!1,open:!0},{agent:`coder-1m`,model:`DeepSeek Flash 4.1`,totalMin:21,stages:[{name:`study`,min:5},{name:`implement`,min:8},{name:`tests`,min:3},{name:`gates`,min:2},{name:`report`,min:3}],empty:!1,open:!1},{agent:`coder-1m`,model:`DeepSeek Flash 4.1`,totalMin:.3,stages:[],empty:!0,open:!1}],k4657:[{agent:`coder-2j`,model:`SubQ Savant 1.4`,totalMin:16,stages:[{name:`study`,min:6},{name:`implement`,min:4},{name:`gates`,min:6}],empty:!1,open:!1}]};function Ji(e){return JSON.parse(JSON.stringify(e))}function Yi(e={}){return{ok:!0,...e}}function Xi(e={}){let t={byCard:JSON.parse(JSON.stringify(e.seed?.byCard??qi))},n=new Map,r=[],i={card_measures:e=>Yi({cardId:e.cardId,measures:Ji(t.byCard[e.cardId]??[])})};return{call:async(e,t)=>{r.push({name:e,args:t});let a=n.get(e)?.shift();if(a)throw a;return i[e](t)},calls(){return r},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},snapshot(){return JSON.parse(JSON.stringify(t))}}}function Zi(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Qi(e){if(!Zi(e))throw U(`Событие журнала - не объект`);let{id:t,ts:n,kind:r,agent:i,actor:a,arm:o,cardId:s,payload:c}=e;if(typeof t!=`number`||!Number.isFinite(t))throw U(`У события журнала нет числового id`);if(typeof n!=`string`||!n)throw U(`У события `+t+` нет времени ts`);if(typeof r!=`string`||!r)throw U(`У события `+t+` нет типа kind`);return{id:t,ts:n,type:r,actor:typeof i==`string`&&i?i:typeof a==`string`&&a?a:`system`,arm:o===0||o===1?o:null,cardId:typeof s==`string`&&s?s:null,payload:Zi(c)?c:{}}}function $i(e){return[...e].sort((e,t)=>t.ts.localeCompare(e.ts)||t.id-e.id)}function ea(e=new Date){let t=e=>String(e).padStart(2,`0`);return e.getFullYear()+`-`+t(e.getMonth()+1)+`-`+t(e.getDate())}var ta={types:[],actor:`all`,card:`all`,from:``,to:``,search:``};function na(e,t){return t.length===0||t.includes(e.type)}function ra(e,t){return t===`all`||e.actor===t}function ia(e,t){return t===`all`||e.cardId===t}function aa(e,t,n){let r=e.ts.slice(0,10);return!(t&&r<t||n&&r>n)}function oa(e,t){let n=t.trim().toLowerCase();return!n||[e.type,e.actor,e.cardId??``,JSON.stringify(e.payload)].join(` `).toLowerCase().includes(n)}function sa(e,t){return e.filter(e=>na(e,t.types)&&ra(e,t.actor)&&ia(e,t.card)&&aa(e,t.from,t.to)&&oa(e,t.search))}function ca(e){return e.types.length>0||e.actor!==`all`||e.card!==`all`||e.from!==``||e.to!==``||e.search.trim()!==``}function la(e,t,n){let r=Math.max(1,Math.floor(n)),i=(t===null?-1:e.findIndex(e=>e.id===t))+1,a=Math.min(e.length,Math.max(r,i+r)),o=e.slice(0,a);return{events:o,nextCursor:a<e.length?o[o.length-1]?.id??null:null,total:e.length}}var J={types:`type`,actor:`actor`,card:`card`,from:`from`,to:`to`,search:`q`},ua=/^\d{4}-\d{2}-\d{2}$/;function da(e){if(!ua.test(e))return!1;let t=new Date(e+`T00:00:00Z`);return!Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===e}function fa(e){let t=new URLSearchParams;return e.types.length&&t.set(J.types,e.types.join(`,`)),e.actor!==`all`&&t.set(J.actor,e.actor),e.card!==`all`&&t.set(J.card,e.card),e.from&&t.set(J.from,e.from),e.to&&t.set(J.to,e.to),e.search.trim()&&t.set(J.search,e.search),t}function pa(e){let t=[...new Set((e.get(J.types)??``).split(`,`).map(e=>e.trim()).filter(Boolean))],n=e.get(J.from)??``,r=e.get(J.to)??``;return{types:t,actor:e.get(J.actor)||`all`,card:e.get(J.card)||`all`,from:da(n)?n:``,to:da(r)?r:``,search:e.get(J.search)??``}}var ma=50,ha=100;function ga(e=ba()){return{async loadEvents(t={}){let n=Math.max(1,Math.floor(t.pageSize??ma)),r=[],i;for(let t=0;t<ha;t+=1){let t=await e.call(`log_tail`,{...i===void 0?{}:{since:i},limit:n});if(!t.ok)throw H(t);if(!Array.isArray(t.events))throw U(`Ответ log_tail без списка events`);let a=t.events.map(Qi);if(r.push(...a),a.length<n)return r;let o=a[a.length-1];if(!o||i!==void 0&&o.id<=i)throw U(`log_tail не двигает курсор since`);i=o.id}throw U(`log_tail: больше 100 страниц без конца`)}}}function _a(e){return JSON.parse(JSON.stringify(e))}function va(e={}){return{ok:!0,...e}}function Y(e){return{id:e.id,ts:e.ts,kind:e.kind,cardId:e.cardId??null,agent:e.agent??null,model:e.model??null,actor:e.actor??(e.agent?`agent`:`system`),expId:e.expId??null,arm:e.arm??null,payload:e.payload??{},rulesVersion:`mock`}}var ya=[Y({id:108,ts:`2026-12-18T14:32:00`,kind:`ci`,cardId:`k4687`,payload:{text:`CI: прогон #4821 зелёный`,run:4821,status:`green`}}),Y({id:107,ts:`2026-12-18T14:28:00`,kind:`commit`,agent:`coder-1m`,cardId:`k4687`,payload:{text:`Коммит a1f3c2e — «store: card.moved»`,commit:`a1f3c2e`}}),Y({id:106,ts:`2026-12-18T14:12:00`,kind:`transition`,agent:`coder-1m`,cardId:`k4687`,payload:{text:`Переход Todo → In Progress`,from:`todo`,to:`in_progress`}}),Y({id:105,ts:`2026-12-18T13:55:00`,kind:`measure`,actor:`lead`,agent:`lead`,arm:1,expId:`exp-7`,cardId:`k4687`,payload:{text:`Замер t_code — 22 мин`,stage:`t_code`,minutes:22}}),Y({id:104,ts:`2026-12-18T13:40:00`,kind:`comment`,actor:`lead`,agent:`lead`,cardId:`k4687`,payload:{text:`Комментарий: «В Review не мержим до зелёного CI»`,commentId:`c91`}}),Y({id:103,ts:`2026-12-18T13:32:00`,kind:`create`,actor:`lead`,agent:`lead`,cardId:`k4687`,payload:{text:`Карточка создана из эпика k4618`,parent:`k4618`}}),Y({id:102,ts:`2026-12-18T12:04:00`,kind:`ci`,cardId:`k4657`,payload:{text:`CI на ПР #4819 красный: 2 упавших теста`,run:4819,status:`red`,failed:2}}),Y({id:101,ts:`2026-12-18T11:50:00`,kind:`transition`,agent:`coder-3o`,cardId:`k4694`,payload:{text:`Переход In Progress → Review`,from:`in_progress`,to:`review`}}),Y({id:100,ts:`2026-12-17T18:20:00`,kind:`transition`,actor:`lead`,agent:`lead`,cardId:`k4690`,payload:{text:`Переход Review → Done`,from:`review`,to:`done`}}),Y({id:99,ts:`2026-12-17T17:05:00`,kind:`commit`,agent:`coder-3o`,cardId:`k4694`,payload:{text:`Коммит 7d0c9a1 — «test fixtures»`,commit:`7d0c9a1`}}),Y({id:98,ts:`2026-12-17T15:48:00`,kind:`transition`,actor:`lead`,agent:`lead`,cardId:`k4691`,payload:{text:`Переход Triage → Todo`,from:`triage`,to:`todo`}}),Y({id:97,ts:`2026-12-17T11:15:00`,kind:`measure`,actor:`lead`,agent:`lead`,arm:0,expId:`exp-7`,cardId:`k4694`,payload:{text:`Замер t_review — 3 мин`,stage:`t_review`,minutes:3}}),Y({id:96,ts:`2026-12-16T19:02:00`,kind:`comment`,actor:`lead`,agent:`lead`,cardId:`k4691`,payload:{text:`Комментарий: «нужен отчёт с числами»`,commentId:`c87`}}),Y({id:95,ts:`2026-12-16T16:44:00`,kind:`ci`,cardId:`k4700`,payload:{text:`CI: прогон #4802 зелёный`,run:4802,status:`green`}})];function ba(e={}){let t=JSON.parse(JSON.stringify(e.seed??ya)),n=[],r=[],i=!1;return{call:async(e,a)=>{r.push({name:e,args:a});let o=n.shift();if(o)throw o;if(i)throw Ln();return va({events:_a(t.filter(e=>a.since===void 0||e.id>a.since).filter(e=>!a.kind||e.kind===a.kind).filter(e=>!a.card||e.cardId===a.card).sort((e,t)=>e.id-t.id).slice(0,a.limit??ma))})},calls(){return r},failNext(e,t){e===`log_tail`&&n.push(t)},setOffline(e){i=e},snapshot(){return{events:JSON.parse(JSON.stringify(t)),offline:i}}}}function xa(e,t){let n=e.filter(e=>t===null||e.id>t).sort((e,t)=>e.id-t.id),r=new Map;for(let e of n)r.has(e.id)||r.set(e.id,e);let i=[...r.values()],a=i[i.length-1];return{events:i,cursor:a?a.id:t,duplicates:e.length-i.length}}function Sa(e,t){return xa([...e,...t],null).events.sort((e,t)=>t.id-e.id)}function Ca(e){let t=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(e);return t?t[3]+`.`+t[2]+` `+t[4]+`:`+t[5]:e}function wa(e,t=120){let n=Object.entries(e);if(n.length===0)return`без payload`;let r=n.map(([e,t])=>e+`: `+(typeof t==`string`?t:JSON.stringify(t))).join(` · `);return r.length>t?r.slice(0,t-1)+`…`:r}function Ta(e=ba()){return{async list(t,n={}){if(!t)throw U(`cardEvents: нужен cardId`);let r=Math.max(1,Math.floor(n.limit??50)),i=n.since??null,a={card:t,limit:r,...i===null?{}:{since:i},...n.kind?{kind:n.kind}:{}},o=await e.call(`log_tail`,a);if(!o.ok)throw H(o);if(!Array.isArray(o.events))throw U(`Ответ log_tail без списка events`);let s=o.events.map(Qi),c=xa(s,i);return{events:c.events,cursor:c.cursor,hasMore:c.events.length>0&&s.length>=r}}}}var Ea=`measures`,Da=`
    [data-state="measures"] .pane-measures { display: block; }
    [data-state="measures"] .drawer-tab[data-tab="measures"] { border-color: var(--accent); color: var(--text); font-weight: 500; }
    .measures-anchor { display: contents; }
    .card-measures { display: grid; gap: 12px; }
    .card-measures-head { display: flex; align-items: center; gap: 8px; }
    .card-measures-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
    .card-measures-count { min-width: 20px; padding: 0 6px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; font-variant-numeric: tabular-nums; }
    .card-measures-reload { margin-left: auto; }
    .card-measures-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
    .card-measure { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
    .card-measure.is-open { border-color: var(--accent); }
    .card-measure.is-empty { border-style: dashed; }
    .card-measure-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .card-measure-agent { font-weight: 600; }
    .card-measure-model { color: var(--text-muted); font-size: var(--fs-small); }
    .card-measure-total { margin-left: auto; font-variant-numeric: tabular-nums; }
    .card-measure-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
    .card-measure-chip.is-open { background: var(--accent-soft); color: var(--accent-ink); }
    .card-measure-chip.is-empty { background: var(--warning-soft); color: var(--warning-ink); }
    .card-measure-stages { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
    .card-measure-stage { display: grid; grid-template-columns: 64px minmax(0, 1fr) 56px; align-items: center; gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
    .card-measure-stage-name { color: var(--text-muted); }
    .card-measure-bar { height: 8px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
    .card-measure-fill { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
    .card-measure.is-open .card-measure-fill { background: var(--success); }
    .card-measure.is-empty .card-measure-fill { background: var(--text-muted); }
    .card-measure-stage-min { color: var(--text-muted); text-align: right; font-variant-numeric: tabular-nums; }
    .card-measure-stage-empty { margin: 0; color: var(--text-muted); font-size: var(--fs-small); }
    `,Oa=`
    .event-card-link { display: inline-flex; align-items: center; min-height: 24px; padding: 0 6px; border: 0; border-radius: var(--r-chip); background: var(--surface-2); color: var(--accent-ink); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; cursor: pointer; }
    .event-card-link:hover { background: var(--accent-soft); }
    .event-card-link:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    `,ka=Oa+`
    .card-events { display: grid; gap: 12px; }
    .card-events-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .card-events-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
    .card-events-count { min-width: 20px; padding: 0 6px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; font-variant-numeric: tabular-nums; }
    .card-events-filter { margin-left: auto; }
    .card-events .timeline { margin: 0; padding: 0; }
    .card-event-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; margin-right: 8px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
    .card-event-payload { color: var(--text-muted); overflow-wrap: anywhere; }
    .card-events-more { display: flex; align-items: center; gap: 8px; }
    .card-events-cursor { color: var(--text-dim); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
    .card-events-error { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--danger); border-radius: var(--r-card); color: var(--danger); font-size: var(--fs-small); line-height: var(--lh-small); }
    `;function Aa(e,t){return n=>{let r=new DOMParser().parseFromString(n,`text/html`);r.querySelectorAll(`.drawer-id`).forEach(t=>{t.textContent=e});let i=r.querySelector(`.drawer-title`);i&&(i.textContent=t);let a=r.querySelector(`.drawer-tabs`);if(a&&!a.querySelector(`[data-tab="measures"]`)){let e=r.createElement(`a`);e.className=`drawer-tab`,e.setAttribute(`data-tab`,Ea),e.setAttribute(`href`,`?state=measures`),e.textContent=`Замеры`,a.append(e)}let o=r.querySelector(`.drawer-body`);if(o&&!o.querySelector(`[data-measures-host]`)){let e=r.createElement(`section`);e.className=`drawer-pane pane-measures`;let t=r.createElement(`div`);t.setAttribute(`data-measures-host`,``),e.append(t),o.append(e)}let s=r.querySelector(`.pane-history`);if(s&&!s.querySelector(`[data-history-host]`)){let e=r.createElement(`div`);e.setAttribute(`data-history-host`,``),s.replaceChildren(e)}return r.body.innerHTML}}function ja({measure:e}){let t=`card-measure`+(e.open?` is-open`:``)+(e.empty?` is-empty`:``);return(0,d.jsxs)(`li`,{className:t,children:[(0,d.jsxs)(`div`,{className:`card-measure-head`,children:[(0,d.jsx)(`span`,{className:`card-measure-agent`,children:e.agent}),e.model?(0,d.jsx)(`span`,{className:`card-measure-model`,children:e.model}):null,(0,d.jsxs)(`span`,{className:`card-measure-total`,children:[Vi(e.totalMin),` мин`]}),e.open?(0,d.jsx)(`span`,{className:`card-measure-chip is-open`,children:`идёт`}):null,e.empty?(0,d.jsx)(`span`,{className:`card-measure-chip is-empty`,children:`пустой (не в калибровке)`}):null]}),e.stages.length?(0,d.jsx)(`ul`,{className:`card-measure-stages`,"aria-label":`Этапы замера `+e.agent,children:e.stages.map(t=>(0,d.jsxs)(`li`,{className:`card-measure-stage`,"data-stage":t.name,children:[(0,d.jsx)(`span`,{className:`card-measure-stage-name`,children:zi[t.name]}),(0,d.jsx)(`span`,{className:`card-measure-bar`,role:`img`,"aria-label":zi[t.name]+`: `+Vi(t.min)+` мин`,children:(0,d.jsx)(`span`,{className:`card-measure-fill`,style:{width:Hi(e.stages,t)+`%`}})}),(0,d.jsxs)(`span`,{className:`card-measure-stage-min`,children:[Vi(t.min),` мин`]})]},t.name))}):(0,d.jsx)(`p`,{className:`card-measure-stage-empty`,children:`Этапы не записаны.`})]})}function Ma({cardId:e,api:t}){let n=(0,u.useMemo)(()=>t??Ki(),[t]),{state:r,reload:i}=oi(()=>n.list(e),[n,e],{emptyWhen:e=>e.length===0}),a=r.status===`ready`?r.data.length:r.status===`empty`?0:`…`;return(0,d.jsxs)(`section`,{className:`card-measures`,"aria-label":`Замеры`,children:[(0,d.jsxs)(`div`,{className:`card-measures-head`,children:[(0,d.jsx)(`h2`,{className:`card-measures-title`,children:`Замеры`}),(0,d.jsx)(`span`,{className:`card-measures-count`,children:a}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm card-measures-reload`,type:`button`,onClick:i,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]}),(0,d.jsx)(mi,{state:r,onRetry:i,skeleton:`list`,empty:{title:`Замеров нет`,text:`По карточке ещё не было замеров - секция заполнится после первой итерации.`},children:e=>(0,d.jsx)(`ul`,{className:`card-measures-list`,"aria-label":`Список замеров`,children:e.map((e,t)=>(0,d.jsx)(ja,{measure:e},e.agent+`:`+e.totalMin+`:`+t))})})]})}var X=`all`,Na={card_created:`i-plus`,card_updated:`i-arrow-right`,column_enter:`i-arrow-right`,column_leave:`i-arrow-left`,status_change:`i-clock`,flow_transition:`i-arrow-right`,comment_added:`i-message`,comment_ack:`i-check`,measure:`i-clock`,ci:`i-check`,commit:`i-commit`,push:`i-upload`};function Pa(e){return Na[e]??`i-clock`}function Fa(e,t){return[...new Set([...e,...t])].sort()}var Ia=null;function La(){let e=Ia;Ia=null,e?.isConnected&&e.focus()}function Ra({cardId:e,onOpen:t}){return(0,d.jsx)(`button`,{type:`button`,className:`event-card-link`,title:`Открыть карточку `+e,onClick:n=>{n.stopPropagation(),t(e,n.currentTarget)},onKeyDown:e=>{(e.key===`Enter`||e.key===` `)&&e.stopPropagation()},children:e})}function za(){let{state:e,openCard:t}=G(),n=nt();return(0,u.useCallback)((r,i)=>{Ia=i,e.cards.some(e=>e.id===r)?t(r):n(`/card/`+r)},[e.cards,t,n])}function Ba({event:e,onOpenCard:t}){return(0,d.jsxs)(`li`,{className:`timeline-item`,"data-kind":e.type,"data-event-id":e.id,children:[(0,d.jsx)(`span`,{className:`timeline-icon`,"aria-hidden":`true`,children:(0,d.jsx)(`i`,{className:`i `+Pa(e.type)})}),(0,d.jsxs)(`div`,{className:`timeline-body`,children:[(0,d.jsxs)(`p`,{className:`timeline-text`,children:[(0,d.jsx)(`span`,{className:`card-event-chip`,"data-kind":e.type,children:e.type}),e.cardId&&t?(0,d.jsx)(Ra,{cardId:e.cardId,onOpen:t}):null,(0,d.jsx)(`span`,{className:`card-event-payload`,children:wa(e.payload)})]}),(0,d.jsxs)(`span`,{className:`timeline-time`,children:[(0,d.jsx)(`time`,{dateTime:e.ts,children:Ca(e.ts)}),` · `,e.actor]})]})]})}var Va={status:`loading`,events:[],cursor:null,hasMore:!1,error:null,loadingMore:!1,moreError:null};function Ha({cardId:e,api:t,pageSize:n=50,onOpenCard:r}){let i=(0,u.useMemo)(()=>t??Ta(),[t]),[a,o]=(0,u.useState)(Va),[s,c]=(0,u.useState)(X),[l,f]=(0,u.useState)([]),p=(0,u.useRef)(0),m=(0,u.useCallback)(async t=>{let r=++p.current;o(Va);try{let a=await i.list(e,{limit:n,...t===X?{}:{kind:t}});if(r!==p.current)return;f(e=>Fa(e,a.events.map(e=>e.type))),o({status:a.events.length?`ready`:`empty`,events:Sa([],a.events),cursor:a.cursor,hasMore:a.hasMore,error:null,loadingMore:!1,moreError:null})}catch(e){if(r!==p.current)return;o({...Va,status:`error`,error:Nn(e)})}},[i,e,n]);(0,u.useEffect)(()=>(c(X),f([]),m(X),()=>{p.current+=1}),[m]);let h=(0,u.useCallback)(async()=>{let t=a.cursor;if(t===null||a.loadingMore)return;let r=p.current;o(e=>({...e,loadingMore:!0,moreError:null}));try{let a=await i.list(e,{since:t,limit:n,...s===X?{}:{kind:s}});if(r!==p.current)return;f(e=>Fa(e,a.events.map(e=>e.type))),o(e=>({...e,events:Sa(e.events,a.events),cursor:a.cursor??e.cursor,hasMore:a.hasMore,loadingMore:!1}))}catch(e){if(r!==p.current)return;o(t=>({...t,loadingMore:!1,moreError:Nn(e)}))}},[i,e,s,n,a.cursor,a.loadingMore]),g=a.status===`loading`?$r():a.status===`error`?ni(a.error??Error(`История не загрузилась`)):a.status===`empty`?ti(s===X?`событий нет`:`событий типа «`+s+`» нет`):ei(a.events),_=(0,u.useMemo)(()=>{let e=new Set(l);return s!==X&&e.add(s),[...e].sort()},[l,s]);return(0,d.jsxs)(`section`,{className:`card-events`,"aria-label":`История карточки`,children:[(0,d.jsxs)(`div`,{className:`card-events-head`,children:[(0,d.jsx)(`h2`,{className:`card-events-title`,children:`История`}),(0,d.jsx)(`span`,{className:`card-events-count`,children:a.events.length}),(0,d.jsx)(`div`,{className:`card-events-filter`,children:(0,d.jsxs)(`select`,{className:`select`,"aria-label":`Фильтр по типу события`,value:s,onChange:e=>{let t=e.target.value;c(t),m(t)},children:[(0,d.jsx)(`option`,{value:X,children:`Все типы`}),_.map(e=>(0,d.jsx)(`option`,{value:e,children:e},e))]})}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>void m(s),children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]}),(0,d.jsx)(mi,{state:g,onRetry:()=>void m(s),skeleton:`list`,empty:{title:`Событий нет`,text:s===X?`По карточке ещё не было событий.`:`Событий типа «`+s+`» нет.`,action:s===X?void 0:(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>{c(X),m(X)},children:`Показать все`})},children:e=>(0,d.jsxs)(d.Fragment,{children:[a.moreError?(0,d.jsxs)(`div`,{className:`card-events-error`,role:`alert`,children:[(0,d.jsxs)(`span`,{children:[`Не удалось загрузить ещё: `,a.moreError.message]}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>void h(),children:`Повторить`})]}):null,(0,d.jsx)(`ol`,{className:`timeline`,"aria-label":`Лента событий`,children:e.map(e=>(0,d.jsx)(Ba,{event:e,onOpenCard:r},e.id))}),(0,d.jsxs)(`div`,{className:`card-events-more`,children:[(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:()=>void h(),disabled:!a.hasMore||a.loadingMore,children:a.loadingMore?`Загружаю…`:a.hasMore?`Показать ещё`:`Это все события`}),a.cursor===null?null:(0,d.jsxs)(`span`,{className:`card-events-cursor`,children:[`курсор `,a.cursor]})]})]})})]})}function Ua({measuresApi:e,eventsApi:t}={}){let{state:n,closeCard:r}=G(),i=za(),a=n.cards.find(e=>e.id===n.drawerCardId),o=a?.id??``,s=a?.title??``,c=(0,u.useMemo)(()=>Aa(o,s),[o,s]),l=(0,u.useMemo)(()=>e??Ki(),[e]),p=(0,u.useMemo)(()=>t??Ta(),[t]),m=(0,u.useRef)(null),[h,g]=(0,u.useState)(null),[_,v]=(0,u.useState)(null),y=(0,u.useCallback)(()=>{r(),La()},[r]);return(0,u.useEffect)(()=>{let e=m.current;g(e?.querySelector(`[data-measures-host]`)??null),v(e?.querySelector(`[data-history-host]`)??null)},[o,c]),(0,u.useEffect)(()=>{if(!o)return;let e=m.current?.querySelector(`.drawer`);e&&(e.tabIndex=-1,e.focus())},[o]),(0,u.useEffect)(()=>{if(!o)return;let e=e=>{e.key===`Escape`&&y()};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[o,y]),a?(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`backdrop`,"aria-hidden":`true`,onClick:y}),(0,d.jsx)(`div`,{className:`measures-anchor`,ref:m,children:(0,d.jsx)(Li,{screenKey:`03-card-drawer`,state:`description`,className:`drawer-host`,transform:c,interceptHref:e=>e.startsWith(`/02-board`)?(y(),!0):!1})}),h?(0,f.createPortal)((0,d.jsx)(Ma,{cardId:o,api:l}),h):null,_?(0,f.createPortal)((0,d.jsx)(Ha,{cardId:o,api:p,onOpenCard:i}),_):null,(0,d.jsx)(`style`,{children:Da}),(0,d.jsx)(`style`,{children:ka})]}):null}var Wa=[{id:`transition`,label:`Переход`,icon:`i-arrow-right`,tone:`is-accent`},{id:`measure`,label:`Замер`,icon:`i-clock`,tone:``},{id:`commit`,label:`Коммит`,icon:`i-commit`,tone:`is-accent`},{id:`ci`,label:`CI`,icon:`i-check`,tone:`is-success`},{id:`comment`,label:`Комментарий`,icon:`i-message`,tone:`is-warning`},{id:`create`,label:`Создание`,icon:`i-plus`,tone:`is-accent`}],Ga={label:`Событие`,icon:`i-arrow-right`,tone:``};function Ka(e){return Wa.find(t=>t.id===e)??{id:e,...Ga,label:e}}function qa(e){let t=e.payload.text??e.payload.message;if(typeof t==`string`&&t.trim())return t;let n=Ka(e.type),r=Object.entries(e.payload).map(([e,t])=>e+`: `+(typeof t==`string`?t:JSON.stringify(t))).join(`, `);return r?n.label+` · `+r:n.label}function Ja(e){return e.slice(0,10)}var Ya=[`января`,`февраля`,`марта`,`апреля`,`мая`,`июня`,`июля`,`августа`,`сентября`,`октября`,`ноября`,`декабря`];function Xa(e,t){let n=new Date(e+`T00:00:00Z`),r=new Date(t+`T00:00:00Z`),i=Math.round((r.getTime()-n.getTime())/864e5);return i===0?`Сегодня`:i===1?`Вчера`:n.getUTCDate()+` `+Ya[n.getUTCMonth()]}function Za(e){return e.slice(11,16)}function Qa(e){let t=new Map;for(let n of $i(e)){let e=Ja(n.ts),r=t.get(e)??[];r.push(n),t.set(e,r)}return[...t.entries()].map(([e,t])=>({day:e,events:t}))}function $a(e){return Object.keys(e).length?JSON.stringify(e,null,2):`{}`}var eo=Oa+`
    .j-types-field { flex: 1 1 320px; width: auto; }
    .j-types { flex-wrap: wrap; }
    .j-types-empty { color: var(--text-muted); font-size: var(--fs-small); }
    .j-row { cursor: pointer; }
    .j-row:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .j-row.is-selected { background: var(--accent-soft); }
    .j-card-none { color: var(--text-dim); }
    .journal-drawer { width: 480px; }
    .j-meta { display: grid; gap: 6px; margin: 0 0 14px; }
    .j-meta div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
    .j-meta dt { color: var(--text-muted); }
    .j-meta dd { margin: 0; overflow-wrap: anywhere; }
    .j-payload-title { margin: 0 0 6px; font-size: var(--fs-small); }
    .j-payload { margin: 0; max-height: 50vh; padding: 10px 12px; overflow: auto; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); white-space: pre-wrap; word-break: break-word; }
    `;function to({api:e,incoming:t=[],pageSize:n=10,liveIntervalMs:r=4e3,today:i=ea()}){let a=za(),o=(0,u.useMemo)(()=>e??ga(),[e]),{state:s,reload:c}=oi(()=>o.loadEvents(),[o],{emptyWhen:e=>e.length===0}),[l,f]=wn(),p=(0,u.useMemo)(()=>pa(l),[l]),[m,h]=(0,u.useState)(null),[g,_]=(0,u.useState)(null),[v,y]=(0,u.useState)(!0),[b,x]=(0,u.useState)([]),[S,C]=(0,u.useState)([]),w=(0,u.useRef)(null),T=(0,u.useRef)(t);T.current=t;let E=(0,u.useRef)(v);E.current=v,(0,u.useEffect)(()=>{h(null)},[l]),(0,u.useEffect)(()=>{if(!t.length)return;let e=0,n=window.setInterval(()=>{let t=T.current[e%T.current.length];e+=1,t&&(E.current?x(e=>[t,...e]):C(e=>[t,...e]))},r);return()=>window.clearInterval(n)},[t,r]),(0,u.useEffect)(()=>{if(!g)return;let e=e=>{e.key===`Escape`&&_(null)};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[g]);let D=ri(s)??[],O=(0,u.useMemo)(()=>$i([...b,...D]),[b,D]),k=(0,u.useMemo)(()=>{let e=new Set(O.map(e=>e.type)),t=Wa.map(e=>e.id).filter(t=>e.has(t)),n=[...e].filter(e=>!t.includes(e)).sort(),r=p.types.filter(t=>!e.has(t));return[...t,...n,...r]},[O,p.types]),ee=(0,u.useMemo)(()=>{let e=new Set(O.map(e=>e.actor));return p.actor!==`all`&&e.add(p.actor),[...e].sort()},[O,p.actor]),te=(0,u.useMemo)(()=>{let e=new Set(O.map(e=>e.cardId).filter(e=>e!==null));return p.card!==`all`&&e.add(p.card),[...e].sort()},[O,p.card]),ne=(0,u.useMemo)(()=>sa(O,p),[O,p]),A=(0,u.useMemo)(()=>la(ne,m,n),[ne,m,n]),re=(0,u.useMemo)(()=>Qa(A.events),[A.events]),ie=A.events[A.events.length-1]?.id??null,ae=ca(p);function oe(e){f(fa(e),{replace:!0})}function j(e,t){oe({...p,[e]:t})}function se(e){j(`types`,p.types.includes(e)?p.types.filter(t=>t!==e):[...p.types,e])}function ce(){x(e=>[...S,...e]),C([])}function le(){v||ce(),y(e=>!e)}function ue(){A.nextCursor!==null&&h(A.nextCursor)}function de(){let e=w.current;e&&e.scrollTop<=8&&A.nextCursor!==null&&h(A.nextCursor)}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`05-journal`}),(0,d.jsx)(`style`,{children:eo}),(0,d.jsxs)(`section`,{className:`surface-panel journal`,"aria-label":`Журнал событий оркестратора`,children:[(0,d.jsxs)(`div`,{className:`journal-filters`,children:[(0,d.jsxs)(`div`,{className:`field j-types-field`,children:[(0,d.jsx)(`span`,{className:`field-label`,children:`Типы событий`}),(0,d.jsxs)(`div`,{className:`seg j-types`,role:`group`,"aria-label":`Типы событий`,children:[k.length===0?(0,d.jsx)(`span`,{className:`j-types-empty`,children:`нет событий`}):null,k.map(e=>{let t=Ka(e),n=p.types.includes(e);return(0,d.jsx)(`button`,{type:`button`,className:n?`is-active`:void 0,"aria-pressed":n,onClick:()=>se(e),children:t.label},e)})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`j-card`,children:`Карточка`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsxs)(`select`,{className:`select`,id:`j-card`,value:p.card,onChange:e=>j(`card`,e.target.value),children:[(0,d.jsx)(`option`,{value:`all`,children:`Все карточки`}),te.map(e=>(0,d.jsx)(`option`,{value:e,children:e},e))]}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`j-actor`,children:`Актор`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsxs)(`select`,{className:`select`,id:`j-actor`,value:p.actor,onChange:e=>j(`actor`,e.target.value),children:[(0,d.jsx)(`option`,{value:`all`,children:`Все акторы`}),ee.map(e=>(0,d.jsx)(`option`,{value:e,children:e},e))]}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`j-from`,children:`С даты`}),(0,d.jsx)(`input`,{className:`input`,type:`date`,id:`j-from`,value:p.from,onChange:e=>j(`from`,e.target.value)})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`j-to`,children:`По дату`}),(0,d.jsx)(`input`,{className:`input`,type:`date`,id:`j-to`,value:p.to,onChange:e=>j(`to`,e.target.value)})]}),(0,d.jsxs)(`div`,{className:`field field-search`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`j-search`,children:`Поиск`}),(0,d.jsxs)(`div`,{className:`search`,children:[(0,d.jsx)(`i`,{className:`i i-search`,"aria-hidden":`true`}),(0,d.jsx)(`input`,{className:`input`,type:`search`,id:`j-search`,placeholder:`Поиск по типу, актору, тексту…`,value:p.search,onChange:e=>j(`search`,e.target.value)}),p.search?(0,d.jsx)(`button`,{className:`search-clear`,type:`button`,"aria-label":`Очистить поиск`,onClick:()=>j(`search`,``),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}):null]})]})]}),(0,d.jsxs)(`div`,{className:`journal-live`+(v?``:` is-paused`),"aria-label":`Живая лента`,children:[(0,d.jsxs)(`span`,{className:`live-status`,children:[(0,d.jsx)(`span`,{className:`live-dot`,"aria-hidden":`true`,style:v?void 0:{background:`var(--warning)`}}),v?`live`:`пауза`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,"aria-pressed":!v,onClick:le,children:[(0,d.jsx)(`i`,{className:`i `+(v?`i-pause`:`i-play`),"aria-hidden":`true`}),v?`Пауза`:`Продолжить`]}),S.length?(0,d.jsxs)(`button`,{className:`btn btn-ghost btn-sm j-new`,type:`button`,onClick:ce,children:[`+`,S.length,` новых`]}):null]}),(0,d.jsx)(`div`,{className:`journal-scroll`,"aria-label":`Лента событий`,ref:w,onScroll:de,"data-testid":`journal-scroll`,children:(0,d.jsx)(mi,{state:s,onRetry:c,skeleton:`list`,empty:{title:`Журнал пуст`,text:`Плагин ещё не записал ни одного события.`},children:()=>ne.length?(0,d.jsxs)(d.Fragment,{children:[re.map(e=>(0,d.jsxs)(`div`,{children:[(0,d.jsxs)(`div`,{className:`day-head`,children:[(0,d.jsx)(`h2`,{children:Xa(e.day,i)}),(0,d.jsxs)(`span`,{children:[e.events.length,` событий`]})]}),(0,d.jsx)(`ol`,{className:`journal-list`,children:e.events.map(e=>{let t=Ka(e.type),n=e.cardId;return(0,d.jsxs)(`li`,{className:`j-row`+(g?.id===e.id?` is-selected`:``),tabIndex:0,"aria-label":`Событие `+e.id,onClick:()=>_(e),onKeyDown:t=>{(t.key===`Enter`||t.key===` `)&&(t.preventDefault(),_(e))},children:[(0,d.jsx)(`span`,{className:`j-icon `+t.tone,"aria-hidden":`true`,children:(0,d.jsx)(`i`,{className:`i `+t.icon})}),(0,d.jsx)(`p`,{className:`j-text`,children:qa(e)}),n?(0,d.jsx)(Ra,{cardId:n,onOpen:a}):(0,d.jsx)(`span`,{className:`j-card j-card-none`,children:`-`}),(0,d.jsx)(`span`,{className:`j-actor`,children:e.actor}),(0,d.jsxs)(`span`,{className:`j-agent`,children:[t.label,e.arm===null?``:` · arm `+e.arm]}),(0,d.jsx)(`time`,{className:`j-time`,dateTime:e.ts,children:Za(e.ts)})]},e.id)})})]},e.day)),(0,d.jsxs)(`div`,{className:`feed-more`,children:[(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:ue,disabled:A.nextCursor===null,children:A.nextCursor===null?`Старых событий нет`:`Показать ещё`}),(0,d.jsxs)(`span`,{className:`feed-count`,children:[`Показано `,A.events.length,` из `,A.total,ie===null?``:` · курсор `+ie]})]})]}):(0,d.jsxs)(`div`,{className:`empty-found`,children:[(0,d.jsx)(`p`,{className:`feed-hint`,children:`Нет событий по фильтру.`}),ae?(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>oe(ta),children:`Сбросить фильтры`}):null]})})})]}),g?(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`backdrop`,"aria-hidden":`true`,onClick:()=>_(null)}),(0,d.jsxs)(`aside`,{className:`drawer journal-drawer`,role:`dialog`,"aria-modal":`true`,"aria-label":`Событие `+g.id,children:[(0,d.jsxs)(`div`,{className:`drawer-head`,children:[(0,d.jsx)(`button`,{className:`btn-icon drawer-close`,type:`button`,"aria-label":`Закрыть`,onClick:()=>_(null),autoFocus:!0,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`drawer-top`,children:[(0,d.jsxs)(`span`,{className:`drawer-id`,children:[`#`,g.id]}),(0,d.jsx)(`span`,{className:`j-agent`,children:Ka(g.type).label})]}),(0,d.jsx)(`h2`,{className:`drawer-title`,children:qa(g)})]}),(0,d.jsxs)(`div`,{className:`drawer-body`,children:[(0,d.jsxs)(`dl`,{className:`j-meta`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Время`}),(0,d.jsx)(`dd`,{children:g.ts})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Тип`}),(0,d.jsx)(`dd`,{children:g.type})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Актор`}),(0,d.jsx)(`dd`,{children:g.actor})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Карточка`}),(0,d.jsx)(`dd`,{children:g.cardId??`-`})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Arm`}),(0,d.jsx)(`dd`,{children:g.arm===null?`-`:g.arm})]})]}),(0,d.jsx)(`h3`,{className:`j-payload-title`,children:`Payload`}),(0,d.jsx)(`pre`,{className:`j-payload`,children:$a(g.payload)})]})]})]}):null]})}function no(e){return e.kind??`без типа`}function ro(e){return e.model??`без модели`}function io(e){if(!e.length)return null;let t=[...e].sort((e,t)=>e-t),n=Math.floor(t.length/2);return t.length%2?t[n]:(t[n-1]+t[n])/2}function ao(e,t=null){let n=e.map(e=>e.durationMin).filter(e=>e!==null),r={};for(let t of e)r[no(t)]=(r[no(t)]??0)+1;return{iterations:e.length,medianMin:io(n),k:t,emptyCount:e.filter(e=>e.empty).length,byKind:r}}var oo={kind:`all`,model:`all`};function so(e,t){return e.filter(e=>(t.kind===`all`||no(e)===t.kind)&&(t.model===`all`||ro(e)===t.model))}function co(e,t,n){let r=n===`asc`?1:-1,i=e=>{switch(t){case`model`:return e.model;case`kind`:return e.kind;default:return e[t]}};return[...e].sort((e,t)=>{let n=i(e),a=i(t);if(n===null&&a===null)return e.cardId.localeCompare(t.cardId);if(n===null)return 1;if(a===null)return-1;let o=typeof n==`number`&&typeof a==`number`?n-a:String(n).localeCompare(String(a),`ru`);return o===0?e.cardId.localeCompare(t.cardId):o*r})}function lo(e,t){let n=new Map;for(let r of e){let e=t===`kind`?no(r):ro(r);n.set(e,(n.get(e)??0)+1)}return[...n.entries()].map(([e,t])=>({value:e,count:t})).sort((e,t)=>t.count-e.count||e.value.localeCompare(t.value,`ru`))}function uo(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function fo(e,t){if(e==null)return null;if(typeof e!=`number`||!Number.isFinite(e)||e<0)throw U(t+` - не неотрицательное число`);return e}function po(e,t){if(e==null)return null;if(typeof e!=`string`||!e)throw U(t+` - не непустая строка`);return e}function mo(e){if(!uo(e))throw U(`Строка итерации - не объект`);let t=e.cardId;if(typeof t!=`string`||!t)throw U(`У строки итерации нет cardId`);let n=`У итерации `+t,r=e.date;if(typeof r!=`string`||!/^\d{4}-\d{2}-\d{2}$/.test(r))throw U(n+`: date - не yyyy-mm-dd`);let i=e.empty;if(typeof i!=`boolean`)throw U(n+`: empty - не boolean`);return{cardId:t,date:r,durationMin:fo(e.durationMin,n+`: durationMin`),files:fo(e.files,n+`: files`),lines:fo(e.lines,n+`: lines`),gates:fo(e.gates,n+`: gates`),model:po(e.model,n+`: model`),kind:po(e.kind,n+`: kind`),empty:i}}function ho(e=bo()){return{async report(t={}){let n=await e.call(`metrics_report`,t);if(!n.ok)throw H(n);if(!Array.isArray(n.rows))throw U(`Ответ metrics_report без списка rows`);let r=n.rows.map(mo);return{rows:r,summary:ao(r,fo(n.k,`k калибровки`))}}}}var go=[{cardId:`k5096`,date:`2026-12-18`,durationMin:28,files:4,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5113`,date:`2026-12-18`,durationMin:17,files:2,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5118`,date:`2026-12-18`,durationMin:23,files:0,lines:null,gates:2,model:`sub/subq-savant-1.4`,kind:`process`,empty:!0},{cardId:`k5121`,date:`2026-12-18`,durationMin:24,files:3,lines:null,gates:4,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5125`,date:`2026-12-18`,durationMin:19,files:2,lines:null,gates:1,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5143`,date:`2026-12-18`,durationMin:14,files:5,lines:null,gates:3,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5130`,date:`2026-12-18`,durationMin:16,files:3,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5140`,date:`2026-12-18`,durationMin:21,files:5,lines:null,gates:5,model:`sub/subq-savant-1.4`,kind:`feat`,empty:!1},{cardId:`k5151`,date:`2026-12-18`,durationMin:8,files:1,lines:null,gates:1,model:`opencode-go/deepseek-v4.1-flash`,kind:`docs`,empty:!1},{cardId:`k5155`,date:`2026-12-18`,durationMin:7,files:1,lines:null,gates:2,model:`sub/subq-savant-1.4`,kind:`docs`,empty:!1},{cardId:`k5148`,date:`2026-12-18`,durationMin:22,files:5,lines:null,gates:8,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5159`,date:`2026-12-18`,durationMin:19,files:9,lines:null,gates:3,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5163`,date:`2026-12-18`,durationMin:17,files:3,lines:null,gates:3,model:`sub/subq-savant-1.4`,kind:`feat`,empty:!1},{cardId:`k5167`,date:`2026-12-18`,durationMin:12,files:3,lines:null,gates:1,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5175`,date:`2026-12-18`,durationMin:12,files:3,lines:null,gates:2,model:`sub/subq-savant-1.4`,kind:`feat`,empty:!1},{cardId:`k5179`,date:`2026-12-18`,durationMin:13,files:2,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1},{cardId:`k5172`,date:`2026-12-18`,durationMin:24,files:4,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`refactor`,empty:!1},{cardId:`k5187`,date:`2026-12-18`,durationMin:10,files:1,lines:null,gates:2,model:`opencode-go/deepseek-v4.1-flash`,kind:`test`,empty:!1},{cardId:`k5184`,date:`2026-12-18`,durationMin:17,files:3,lines:null,gates:2,model:`sub/subq-savant-1.4`,kind:`feat`,empty:!1},{cardId:`k5191`,date:`2026-12-18`,durationMin:16,files:3,lines:null,gates:1,model:`opencode-go/deepseek-v4.1-flash`,kind:`feat`,empty:!1}],_o=13.4;function vo(e){return JSON.parse(JSON.stringify(e))}function yo(e={}){return{ok:!0,...e}}function bo(e={}){let t={rows:JSON.parse(JSON.stringify(e.seed?.rows??go)),k:e.seed?.k===void 0?_o:e.seed.k},n=new Map,r=[];return{call:async(e,i)=>{r.push({name:e,args:i});let a=n.get(e)?.shift();if(a)throw a;return yo({rows:vo(i.last?t.rows.slice(-Math.max(1,Math.floor(i.last))):t.rows),k:t.k})},calls(){return r},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},snapshot(){return JSON.parse(JSON.stringify(t))}}}var xo=`2026-12-18`;function So(e,t){let n=new Date(e+`T00:00:00Z`);return n.setUTCDate(n.getUTCDate()+t),n.toISOString().slice(0,10)}function Co(e){if(!e.length)return null;let t=[...e].sort((e,t)=>e-t),n=Math.floor(t.length/2);return t.length%2?t[n]:(t[n-1]+t[n])/2}function wo(e,t,n=xo){let r=Date.parse(n+`T23:59:59Z`)-t*864e5;return e.filter(e=>Date.parse(e.date+`T00:00:00Z`)>=r)}function To(e){if(!e.length)return null;let t=e.reduce((e,t)=>e+Math.abs(t.factMin-t.estimateMin)/t.estimateMin*100,0);return Math.round(t/e.length)}function Eo(e){let t=Co(e.map(e=>e.factMin/e.c));return t===null?null:Math.round(t*10)/10}function Do(e){let t=e.reduce((e,t)=>e+t.factMin,0);if(!t)return null;let n=e.reduce((e,t)=>e+t.codeMin+t.reviewMin,0);return Math.round(n/t*100)}function Oo(e,t){return e.length?Math.round(e.length/t*10)/10:null}var ko=Tr.filter(e=>e.columnId===`done`||e.columnId===`archive`).map(e=>e.id),Ao=[`Flash 4.1`,`Savant 1.4`],jo={iterations:ko.map((e,t)=>{let n=Tr.find(t=>t.id===e),r=Number(n?.size?.slice(1)??2),i=n?.estimate??r*8,a=Math.round(i*(.82+t*7%9/20));return{id:e,date:So(xo,-t*4),c:r,estimateMin:i,factMin:a,codeMin:Math.round(a*.62),reviewMin:Math.max(1,Math.round(a*.12)),startLagMin:Math.max(2,7-Math.floor(t/4)),model:Ao[t%Ao.length]}}),experiments:[{id:`exp17`,lever:`maxSessionMinutes`,status:`running`,armA:6,armB:7,effectPct:-24,ciLow:-41,ciHigh:-6,since:`12.12`,meta:`вместо 30 мин · с 12.12`,budget:{red:4,threshold:3,windowCards:20}},{id:`exp18`,lever:`tickIntervalSec`,status:`running`,armA:5,armB:6,effectPct:-8,ciLow:-19,ciHigh:4,since:`15.12`,meta:`вместо 15 с · с 15.12`},{id:`exp15`,lever:`maxContextTokens`,status:`accepted`,armA:0,armB:0,effectPct:-11,ciLow:-18,ciHigh:-2,since:`14.12`,meta:`принят 14.12`},{id:`exp12`,lever:`reviewWipLimit`,status:`reverted`,armA:0,armB:0,effectPct:6,ciLow:-3,ciHigh:15,since:`12.12`,meta:`откачен 12.12`}],calibration:[{model:`Flash 4.1`,ks:[8.4,9.6,10.8,11.7,12.4],trust:78},{model:`Savant 1.4`,ks:[7.9,9.1,10.2,11,11.8],trust:64}]};function Mo(e,t=`%`){return e===null?`—`:e+t}function No(e){return e===null?`—`:String(e)}function Po(e,t=`%`){return(e>0?`+`:e<0?`−`:``)+Math.abs(e)+t}function Fo(e,t){let n=Math.max(...e,1);return e.map((r,i)=>({x:e.length===1?50:i/(e.length-1)*100,y:r/n*100,value:r,label:t[i]??String(i+1),n:1}))}function Io(e){return e.map(e=>e.x.toFixed(2)+`,`+(100-e.y).toFixed(2)).join(` `)}function Lo(e){return e.length?`M`+e.map(e=>e.x.toFixed(2)+`,`+(100-e.y).toFixed(2)).join(` L`)+` L100,100 L0,100 Z`:``}function Ro({text:e=`нет данных: нужен замер`}){return(0,d.jsx)(`p`,{className:`feed-hint`,role:`status`,children:e})}function zo({title:e,sub:t}){return(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:e}),t?(0,d.jsx)(`span`,{className:`metric-sub`,children:t}):null]})}function Bo({points:e,ariaLabel:t}){let[n,r]=(0,u.useState)(null),i=Math.max(...e.map(e=>e.value),1),a=[0,.25,.5,.75,1];return(0,d.jsxs)(`div`,{className:`plot`,role:`img`,"aria-label":t,children:[a.map(e=>(0,d.jsx)(`span`,{className:`y-label`,style:{bottom:e*100+`%`},children:Math.round(i*e)},`y`+e)),a.map(e=>(0,d.jsx)(`i`,{className:`plot-grid`,style:{bottom:e*100+`%`}},`g`+e)),(0,d.jsx)(`i`,{className:`plot-target`,style:{bottom:`75%`},"aria-hidden":`true`}),(0,d.jsxs)(`svg`,{className:`plot-svg`,viewBox:`0 0 100 100`,preserveAspectRatio:`none`,"aria-hidden":`true`,children:[(0,d.jsx)(`path`,{className:`area`,d:Lo(e)}),(0,d.jsx)(`polyline`,{className:`line`,points:Io(e)})]}),e.map(e=>(0,d.jsx)(`button`,{type:`button`,"aria-label":e.label+`: `+e.value+` мин, n=`+e.n,onMouseEnter:()=>r(e),onMouseLeave:()=>r(null),onFocus:()=>r(e),onBlur:()=>r(null),style:{position:`absolute`,left:e.x+`%`,bottom:e.y+`%`,width:16,height:16,transform:`translate(-50%, 50%)`,borderRadius:`50%`,border:`none`,background:`transparent`,cursor:`pointer`,padding:0}},e.label+e.x)),n?(0,d.jsxs)(`div`,{role:`tooltip`,style:{position:`absolute`,left:n.x+`%`,bottom:`calc(`+n.y+`% + 14px)`,transform:`translateX(-50%)`,zIndex:3,padding:`4px 8px`,border:`1px solid var(--border)`,borderRadius:`var(--r-chip)`,background:`var(--surface)`,color:`var(--text)`,whiteSpace:`nowrap`,fontSize:`var(--fs-micro)`,lineHeight:`var(--lh-micro)`,pointerEvents:`none`},children:[n.label,` · `,n.value,` мин · n=`,n.n]}):null]})}function Vo({rows:e}){let t=Math.max(...e.map(e=>e.errorPct),10),n=[0,.333,.667,1];return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`div`,{className:`plot`,role:`img`,"aria-label":`Ошибка прогноза по C: `+e.map(e=>`C`+e.c+` `+e.errorPct+`%`).join(`, `),children:[n.map(e=>(0,d.jsx)(`span`,{className:`y-label`,style:{bottom:e*100+`%`},children:Math.round(t*e)},`y`+e)),n.map(e=>(0,d.jsx)(`i`,{className:`plot-grid`,style:{bottom:e*100+`%`}},`g`+e)),(0,d.jsx)(`div`,{className:`bars`,children:e.map(e=>{let n=e.errorPct/t*100;return(0,d.jsxs)(`div`,{className:`bar-col`,children:[(0,d.jsxs)(`span`,{className:`bar-val`,style:{"--h":n+`%`,bottom:`calc(`+n+`% + 3px)`},children:[e.errorPct,`%`]}),(0,d.jsx)(`div`,{className:`bar`,style:{"--h":n+`%`}})]},e.c)})})]}),(0,d.jsx)(`div`,{className:`bar-x`,"aria-hidden":`true`,children:e.map(e=>(0,d.jsxs)(`span`,{children:[`C`,e.c]},e.c))})]})}function Ho({label:e,value:t,points:n,tone:r}){return(0,d.jsxs)(`div`,{className:`spark-row`,children:[(0,d.jsxs)(`div`,{className:`spark-side`,children:[(0,d.jsxs)(`span`,{className:`spark-label`,children:[(0,d.jsx)(`span`,{className:`spark-dot`+(r===`lag`?` is-lag`:``)}),e]}),(0,d.jsxs)(`span`,{className:`spark-value`,children:[t,` `,(0,d.jsx)(`span`,{className:`unit`,children:`мин`})]})]}),(0,d.jsx)(`svg`,{className:`spark`,viewBox:`0 0 100 36`,preserveAspectRatio:`none`,role:`img`,"aria-label":e+`: `+t+` минут`,children:(0,d.jsx)(`polyline`,{className:`spark-line`+(r===`lag`?` is-lag`:` is-work`),points:Io(n)})})]})}var Uo=`
    .live-metrics { display: flex; flex-direction: column; gap: 10px; }
    .live-kpi { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    @media (max-width: 900px) { .live-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .live-metrics .metric-head { flex-wrap: wrap; }
    .live-metrics .metric-head .btn { margin-left: auto; }
    .live-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .live-filter { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    .live-filter select { min-height: 26px; padding: 2px 6px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
    .live-filter select:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .live-spark-row { display: flex; align-items: center; gap: 10px; }
    .live-spark { flex: 1; max-width: 460px; height: 30px; }
    .live-spark-max { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
    .live-sort { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
    .live-sort:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
    .live-sort .is-sorted { color: var(--accent-ink); }
    .live-table-scroll { max-height: 320px; }
    .live-table tr.is-empty td { color: var(--text-muted); }
    .live-chip-empty { display: inline-flex; align-items: center; height: 18px; margin-left: 6px; padding: 0 5px; border-radius: var(--r-chip); background: var(--warning-soft); color: var(--warning-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
    .live-note { color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    `;function Wo(e,t=100,n=28){if(!e.length)return``;let r=Math.max(...e,1),i=e=>n-2-e/r*(n-4);if(e.length===1)return`0,`+i(e[0]).toFixed(2)+` `+t+`,`+i(e[0]).toFixed(2);let a=t/(e.length-1);return e.map((e,t)=>(t*a).toFixed(2)+`,`+i(e).toFixed(2)).join(` `)}function Go({rows:e}){let t=[...e].sort((e,t)=>e.date.localeCompare(t.date)||e.cardId.localeCompare(t.cardId)).map(e=>e.durationMin).filter(e=>e!==null);return t.length?(0,d.jsxs)(`div`,{className:`live-spark-row`,children:[(0,d.jsx)(`svg`,{className:`spark live-spark`,viewBox:`0 0 100 28`,preserveAspectRatio:`none`,role:`img`,"aria-label":`Длительность итераций: `+t.join(`, `)+` мин`,children:(0,d.jsx)(`polyline`,{className:`spark-line is-work`,points:Wo(t)})}),(0,d.jsxs)(`span`,{className:`live-spark-max`,children:[`макс `,Math.max(...t),` мин`]})]}):(0,d.jsx)(`p`,{className:`feed-hint`,role:`status`,children:`нет замеров длительности для графика`})}var Ko=[{key:`cardId`,label:`карточка`},{key:`date`,label:`дата`},{key:`durationMin`,label:`мин`,numeric:!0},{key:`files`,label:`файлов`,numeric:!0},{key:`lines`,label:`строк`,numeric:!0},{key:`gates`,label:`гейтов`,numeric:!0},{key:`model`,label:`модель`},{key:`kind`,label:`тип`}];function qo(e){return e===null?`—`:typeof e==`number`?Number.isInteger(e)?String(e):e.toFixed(1):e}function Jo({rows:e,sort:t,onSort:n}){return(0,d.jsx)(`div`,{className:`table-scroll live-table-scroll`,children:(0,d.jsxs)(`table`,{className:`iter-table live-table`,"aria-label":`Итерации metrics-report`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsx)(`tr`,{children:Ko.map(e=>(0,d.jsx)(`th`,{scope:`col`,className:e.numeric?`ta-r`:void 0,"aria-sort":t.key===e.key?t.dir===`asc`?`ascending`:`descending`:`none`,children:(0,d.jsxs)(`button`,{type:`button`,className:`live-sort`,onClick:()=>n(e.key),children:[e.label,(0,d.jsx)(`span`,{className:t.key===e.key?`is-sorted`:void 0,"aria-hidden":`true`,children:t.key===e.key?t.dir===`asc`?`↑`:`↓`:`↕`})]})},e.key))})}),(0,d.jsx)(`tbody`,{children:e.map(e=>(0,d.jsxs)(`tr`,{className:e.empty?`is-empty`:void 0,children:[(0,d.jsxs)(`td`,{className:`mono`,children:[e.cardId,e.empty?(0,d.jsx)(`span`,{className:`live-chip-empty`,title:`нулевой объём: в средние не идёт`,children:`пусто`}):null]}),(0,d.jsx)(`td`,{children:e.date}),(0,d.jsx)(`td`,{className:`ta-r`,children:qo(e.durationMin)}),(0,d.jsx)(`td`,{className:`ta-r`,children:qo(e.files)}),(0,d.jsx)(`td`,{className:`ta-r`,children:qo(e.lines)}),(0,d.jsx)(`td`,{className:`ta-r`,children:qo(e.gates)}),(0,d.jsx)(`td`,{className:`model`,children:qo(e.model)}),(0,d.jsx)(`td`,{children:qo(e.kind)})]},e.cardId))})]})})}function Yo({report:e,filters:t,onChange:n}){let r=lo(e.rows,`kind`),i=lo(e.rows,`model`),a=t.kind!==`all`||t.model!==`all`;return(0,d.jsxs)(`div`,{className:`live-filters`,role:`group`,"aria-label":`Фильтры отчёта`,children:[(0,d.jsxs)(`label`,{className:`live-filter`,children:[`тип`,(0,d.jsxs)(`select`,{"aria-label":`Фильтр по типу`,value:t.kind,onChange:e=>n({...t,kind:e.target.value}),children:[(0,d.jsxs)(`option`,{value:`all`,children:[`все · `,e.rows.length]}),r.map(e=>(0,d.jsxs)(`option`,{value:e.value,children:[e.value,` · `,e.count]},e.value))]})]}),(0,d.jsxs)(`label`,{className:`live-filter`,children:[`модель`,(0,d.jsxs)(`select`,{"aria-label":`Фильтр по модели`,value:t.model,onChange:e=>n({...t,model:e.target.value}),children:[(0,d.jsxs)(`option`,{value:`all`,children:[`все · `,e.rows.length]}),i.map(e=>(0,d.jsxs)(`option`,{value:e.value,children:[e.value,` · `,e.count]},e.value))]})]}),a?(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>n(oo),children:`Сбросить`}):null]})}function Xo({report:e,filters:t,onFilters:n,sort:r,onSort:i}){let a=(0,u.useMemo)(()=>co(so(e.rows,t),r.key,r.dir),[e.rows,t,r]),{summary:o}=e,s=o.medianMin===null?`—`:qo(o.medianMin),c=o.k===null?`—`:o.k.toFixed(1);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`div`,{className:`kpi-grid live-kpi`,role:`group`,"aria-label":`Сводка живого отчёта`,children:[(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`итераций`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:o.iterations}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`в снимке отчёта`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`медиана`}),(0,d.jsxs)(`span`,{className:`kpi-value`,children:[s,` `,(0,d.jsx)(`span`,{className:`unit`,children:`мин`})]}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`на итерацию`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`k`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:c}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`мин на C · калибровка`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`пустых`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:o.emptyCount}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`нулевой объём`})]})]}),(0,d.jsx)(Yo,{report:e,filters:t,onChange:n}),(0,d.jsx)(Go,{rows:a}),(0,d.jsxs)(`p`,{className:`live-note`,children:[`Показано `,a.length,` из `,e.rows.length,` итераций · пустые помечены и в медиану не идут`]}),a.length?(0,d.jsx)(Jo,{rows:a,sort:r,onSort:i}):(0,d.jsx)(`p`,{className:`feed-hint`,role:`status`,children:`под фильтр ничего не попало`})]})}function Zo({api:e}={}){let t=(0,u.useMemo)(()=>e??ho(),[e]),{state:n,reload:r}=oi(()=>t.report(),[t],{emptyWhen:e=>e.rows.length===0}),[i,a]=(0,u.useState)(oo),[o,s]=(0,u.useState)({key:`date`,dir:`desc`}),c=e=>s(t=>t.key===e?{key:e,dir:t.dir===`asc`?`desc`:`asc`}:{key:e,dir:`asc`});return(0,d.jsxs)(`section`,{className:`metric-card live-metrics`,"aria-label":`Живой отчёт metrics-report`,children:[(0,d.jsx)(`style`,{children:Uo}),(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:`Живой отчёт metrics-report`}),(0,d.jsx)(`span`,{className:`metric-sub`,children:`tasks/metrics-log.md · мок-транспорт`}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:r,disabled:n.status===`loading`,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]}),(0,d.jsx)(mi,{state:n,onRetry:r,skeleton:`table`,empty:{title:`Итераций нет`,text:`metrics-report не нашёл ни одной строки в tasks/metrics-log.md.`},children:e=>(0,d.jsx)(Xo,{report:e,filters:i,onFilters:a,sort:o,onSort:c})})]})}function Qo({data:e=jo,today:t=xo,calibrationError:n=!1}){let{openCard:r}=G(),[i,a]=(0,u.useState)(7),[o,s]=(0,u.useState)(n),c=(0,u.useMemo)(()=>wo(e.iterations,i,t),[e.iterations,i,t]),l=(0,u.useMemo)(()=>[...c].sort((e,t)=>e.date.localeCompare(t.date)),[c]),f=(0,u.useMemo)(()=>[...c].sort((e,t)=>t.date.localeCompare(e.date)).slice(0,20),[c]),p=Co(c.map(e=>e.codeMin)),m=Co(c.map(e=>e.reviewMin)),h=To(c),g=Eo(c),_=Do(c),v=Oo(c,i),y=Fo(l.map(e=>e.factMin),l.map(e=>e.date.slice(5))),b=Fo(l.map(e=>e.startLagMin),l.map(e=>e.date.slice(5))),x=Fo(l.map(e=>e.codeMin+e.reviewMin),l.map(e=>e.date.slice(5))),S=[1,2,3,4,5].map(e=>{let t=c.filter(t=>t.c===e);return{c:e,errorPct:t.length?Math.round(t.reduce((e,t)=>e+Math.abs(t.factMin-t.estimateMin)/t.estimateMin*100,0)/t.length):0}}).filter(e=>e.errorPct>0),C=e.experiments.filter(e=>e.status===`running`),w=e.experiments.filter(e=>e.status!==`running`),T=C.find(e=>e.budget),E=e.calibration.length?Math.round(e.calibration.reduce((e,t)=>e+t.trust,0)/e.calibration.length):null;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`04-metrics`}),(0,d.jsx)(`section`,{className:`surface-panel`,"aria-label":`Метрики проекта`,children:(0,d.jsxs)(`div`,{className:`dash`,children:[(0,d.jsxs)(`div`,{className:`dash-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h1`,{children:`Метрики`}),(0,d.jsx)(`p`,{className:`dash-sub`,children:`meal-provisioning · последние 20 итераций · мок-данные панели`})]}),(0,d.jsx)(`div`,{className:`seg`,role:`group`,"aria-label":`Период метрик`,children:[7,30,90].map(e=>(0,d.jsxs)(`button`,{type:`button`,className:i===e?`is-active`:void 0,"aria-pressed":i===e,onClick:()=>a(e),children:[e,` дней`]},e))})]}),(0,d.jsxs)(`div`,{className:`kpi-grid`,"aria-label":`Ключевые метрики`,children:[(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`t_code, медиана`}),(0,d.jsxs)(`span`,{className:`kpi-value`,children:[No(p),` `,(0,d.jsx)(`span`,{className:`unit`,children:`мин`})]}),(0,d.jsxs)(`span`,{className:`kpi-foot`,children:[`по `,c.length,` итерациям`]})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`t_review, медиана`}),(0,d.jsxs)(`span`,{className:`kpi-value`,children:[No(m),` `,(0,d.jsx)(`span`,{className:`unit`,children:`мин`})]}),(0,d.jsxs)(`span`,{className:`kpi-foot`,children:[`по `,c.length,` итерациям`]})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`Ошибка прогноза`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:Mo(h)}),(0,d.jsxs)(`span`,{className:`kpi-foot`,children:[`MAPE по `,c.length,` итерациям`]})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`k, калибровка`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:g===null?`—`:g.toFixed(1)}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`глобальный · мин на C`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`Flow efficiency`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:Mo(_)}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`работа / цикл-тайм`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`Throughput`}),(0,d.jsxs)(`span`,{className:`kpi-value`,children:[v===null?`—`:v,(0,d.jsx)(`span`,{className:`unit`,children:`/день`})]}),(0,d.jsxs)(`span`,{className:`kpi-foot`,children:[`за `,i,` дней`]})]})]}),(0,d.jsx)(Zo,{}),(0,d.jsxs)(`div`,{className:`charts-row`,children:[(0,d.jsxs)(`article`,{className:`metric-card`,children:[(0,d.jsx)(zo,{title:`Цикл-тайм по итерациям`,sub:`мин · цель 30`}),c.length?(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(Bo,{points:y,ariaLabel:`Цикл-тайм по итерациям: `+y.map(e=>e.value).join(`, `)+` минут`}),(0,d.jsx)(`div`,{className:`x-labels`,"aria-hidden":`true`,children:y.map(e=>(0,d.jsx)(`span`,{children:e.label},e.label+e.x))})]}):(0,d.jsx)(Ro,{})]}),(0,d.jsxs)(`article`,{className:`metric-card`,children:[(0,d.jsx)(zo,{title:`Ошибка по C`,sub:`ошибка, %`}),S.length?(0,d.jsx)(Vo,{rows:S}):(0,d.jsx)(Ro,{})]})]}),(0,d.jsxs)(`div`,{className:`bottom-row`,children:[(0,d.jsxs)(`article`,{className:`metric-card table-card`,children:[(0,d.jsx)(zo,{title:`Последние 20 итераций`,sub:f.length+` из 20 · `+new Set(f.map(e=>e.model)).size+` модели`}),f.length?(0,d.jsx)(`div`,{className:`table-scroll`,children:(0,d.jsxs)(`table`,{className:`iter-table`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`id`}),(0,d.jsx)(`th`,{scope:`col`,children:`C`}),(0,d.jsx)(`th`,{scope:`col`,className:`ta-r`,children:`оценка`}),(0,d.jsx)(`th`,{scope:`col`,className:`ta-r`,children:`факт`}),(0,d.jsx)(`th`,{scope:`col`,className:`ta-r`,children:`Δ%`}),(0,d.jsx)(`th`,{scope:`col`,children:`модель`})]})}),(0,d.jsx)(`tbody`,{children:f.map(e=>{let t=Math.round((e.factMin-e.estimateMin)/e.estimateMin*100);return(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`td`,{className:`mono`,children:(0,d.jsx)(`a`,{className:`iter-id`,href:`/board`,onClick:t=>{t.preventDefault(),r(e.id)},children:e.id})}),(0,d.jsxs)(`td`,{children:[`C`,e.c]}),(0,d.jsx)(`td`,{className:`ta-r`,children:e.estimateMin}),(0,d.jsx)(`td`,{className:`ta-r`,children:e.factMin}),(0,d.jsx)(`td`,{className:`ta-r `+(t>0?`delta-bad`:t<0?`delta-good`:`delta-flat`),children:Po(t)}),(0,d.jsx)(`td`,{className:`model`,children:e.model})]},e.id)})})]})}):(0,d.jsx)(Ro,{text:`нет итераций за период`})]}),(0,d.jsxs)(`div`,{className:`bottom-side`,children:[(0,d.jsxs)(`article`,{className:`metric-card`,children:[(0,d.jsx)(zo,{title:`start_lag vs работа`,sub:`медиана, мин`}),c.length?(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(Ho,{label:`start_lag`,value:Math.round(Co(c.map(e=>e.startLagMin))??0),points:b,tone:`lag`}),(0,d.jsx)(Ho,{label:`работа`,value:Math.round(Co(c.map(e=>e.codeMin+e.reviewMin))??0),points:x})]}):(0,d.jsx)(Ro,{})]}),(0,d.jsxs)(`article`,{className:`metric-card`,children:[(0,d.jsx)(zo,{title:`Калибровка`,sub:`k по модели × C`}),o?(0,d.jsxs)(`div`,{className:`calib-error`,role:`alert`,style:{display:`flex`},children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsxs)(`div`,{className:`calib-error-copy`,children:[(0,d.jsx)(`strong`,{children:`Калибровка недоступна`}),(0,d.jsx)(`p`,{children:`Сервис метрик не ответил. Остальные блоки продолжают работать.`})]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>s(!1),children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Повторить`]})]}):e.calibration.length?(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`table`,{className:`calib-table`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`модель`}),[1,2,3,4,5].map(e=>(0,d.jsxs)(`th`,{scope:`col`,children:[`C`,e]},e)),(0,d.jsx)(`th`,{scope:`col`,children:`доверие`})]})}),(0,d.jsx)(`tbody`,{children:e.calibration.map(e=>(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`td`,{className:`model`,children:e.model}),e.ks.map((e,t)=>(0,d.jsx)(`td`,{children:e.toFixed(1)},t)),(0,d.jsx)(`td`,{children:(0,d.jsxs)(`span`,{className:`trust`,children:[(0,d.jsx)(`span`,{className:`trust-bar`,children:(0,d.jsx)(`i`,{style:{width:e.trust+`%`}})}),e.trust,`%`]})})]},e.model))})]}),(0,d.jsxs)(`div`,{className:`calib-foot`,children:[`глобальный k — `,g===null?`—`:g.toFixed(1),` · доверие `,E,`%`]})]}):(0,d.jsx)(Ro,{})]})]})]}),(0,d.jsxs)(`section`,{className:`exp-section`,"aria-label":`Эксперименты`,children:[(0,d.jsxs)(`div`,{className:`exp-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h2`,{children:`Эксперименты`}),(0,d.jsx)(`p`,{className:`exp-sub`,children:`Идущие, последние решения и бюджет ошибок`})]}),(0,d.jsxs)(`span`,{className:`exp-count`,children:[C.length,` идут`]})]}),C.length?(0,d.jsxs)(`div`,{className:`exp-grid`,children:[C.map(e=>(0,d.jsxs)(`article`,{className:`metric-card exp-card`,children:[(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:e.lever}),(0,d.jsx)(`span`,{className:`exp-status is-running`,children:`идёт`})]}),(0,d.jsxs)(`div`,{className:`exp-arms`,children:[(0,d.jsxs)(`span`,{className:`exp-arm`,children:[`A `,(0,d.jsx)(`strong`,{children:e.armA})]}),(0,d.jsxs)(`span`,{className:`exp-arm`,children:[`B `,(0,d.jsx)(`strong`,{children:e.armB})]})]}),(0,d.jsxs)(`div`,{className:`exp-effect`,children:[(0,d.jsx)(`span`,{className:`exp-effect-value`,children:Po(e.effectPct)}),(0,d.jsxs)(`span`,{className:`exp-ci`,children:[`CI [`,Po(e.ciLow),`, `,Po(e.ciHigh),`]`]})]}),(0,d.jsx)(`p`,{className:`exp-meta`,children:e.meta})]},e.id)),T?.budget?(0,d.jsxs)(`article`,{className:`metric-card exp-card`,children:[(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:`Бюджет ошибок`}),(0,d.jsx)(`span`,{className:`metric-sub`,children:`красные / окно`})]}),(0,d.jsxs)(`div`,{className:`exp-budget`,children:[(0,d.jsx)(`strong`,{children:T.budget.red}),(0,d.jsxs)(`span`,{children:[`/ `,T.budget.threshold,` · за `,T.budget.windowCards,` карточек`]})]}),(0,d.jsx)(`div`,{className:`exp-bar`,role:`img`,"aria-label":`Бюджет ошибок превышен: `+T.budget.red+` красных событий при пороге `+T.budget.threshold,children:(0,d.jsx)(`i`,{style:{width:Math.min(100,T.budget.red/T.budget.threshold*100)+`%`}})}),(0,d.jsxs)(`p`,{className:`exp-meta`,children:[`порог `,T.budget.threshold,` · `,T.budget.red,` красных события`]})]}):null]}):(0,d.jsx)(Ro,{text:`Экспериментов нет - запустится по боли из журнала`}),w.length?(0,d.jsx)(`div`,{className:`exp-decisions`,"aria-label":`Последние решения по экспериментам`,children:w.map(e=>(0,d.jsxs)(`span`,{className:`exp-decision`+(e.status===`reverted`?` is-reverted`:``),children:[(0,d.jsx)(`i`,{className:`i `+(e.status===`accepted`?`i-check`:`i-x`),"aria-hidden":`true`}),e.lever,` — `,e.status===`accepted`?`принят`:`откачен`,` `,e.since]},e.id))}):null]})]})})]})}var $o=[{id:`decision_needed`,label:`Нужно решение оркестратора`,example:`нужно решение: k4618 · Pre-release`,tone:`warning`,cardId:`k4618`},{id:`ci_red`,label:`CI красный (PR / ветка)`,example:`CI на ПР красный — k4687`,tone:`danger`,cardId:`k4687`},{id:`release_ready`,label:`Релиз готов к пушу`,example:`Релиз rel-17.12 готов к пушу: проверки зелёные`,tone:`success`},{id:`provider_error`,label:`Сбой провайдера / поток встал`,example:`Провайдер исчерпал повторы: поток coder-2j встал`,tone:`danger`},{id:`agent_fail`,label:`Пересоздание агента не удалось`,example:`agent_fail: пересоздание coder-3o не удалось`,tone:`danger`},{id:`gate_failed`,label:`Релизная проверка упала`,example:`gate_failed: tests · 2 упавших теста`,tone:`warning`},{id:`card_done`,label:`Карточка завершена / переход стадии`,example:`k4694 завершена · 43 мин`,tone:`success`,cardId:`k4694`},{id:`integrate_refusal`,label:`Отказ интеграции / guard`,example:`integrate_refusal: скоуп не закреплён`,tone:`accent`}],es=Object.fromEntries($o.map(e=>[e.id,e])),ts={decision_needed:{chat:!0,toast:!0,sound:!0},ci_red:{chat:!0,toast:!0,sound:!0},release_ready:{chat:!0,toast:!0,sound:!0},provider_error:{chat:!0,toast:!0,sound:!1},agent_fail:{chat:!0,toast:!0,sound:!1},gate_failed:{chat:!0,toast:!0,sound:!1},card_done:{chat:!1,toast:!1,sound:!1},integrate_refusal:{chat:!1,toast:!1,sound:!1}},ns={matrix:ts,sound:`click`,volume:.6},rs=`panel.notifications`;function is(e){return Object.fromEntries(Object.keys(e).map(t=>[t,{...e[t]}]))}function as(e){try{let t=(e??(typeof window>`u`?null:window.localStorage))?.getItem(rs);if(!t)return{...ns,matrix:is(ts)};let n=JSON.parse(t),r=is(ts);for(let e of Object.keys(r)){let t=n.matrix?.[e];t&&(r[e]={...r[e],...t})}return{matrix:r,sound:n.sound===`uwu`||n.sound===`none`||n.sound===`click`?n.sound:ns.sound,volume:typeof n.volume==`number`?Math.min(1,Math.max(0,n.volume)):ns.volume}}catch{return{...ns,matrix:is(ts)}}}function os(e,t){try{(t??(typeof window>`u`?null:window.localStorage))?.setItem(rs,JSON.stringify(e))}catch{}}var ss=null;function cs(){if(typeof window>`u`)return null;let e=window.AudioContext??window.webkitAudioContext;return e?(ss||=new e,ss):null}function ls(e,t){if(e===`none`)return!1;let n=cs();if(!n||n.state===`suspended`)return!1;let r=n.createGain();r.gain.value=Math.min(1,Math.max(0,t))*.2,r.connect(n.destination);let i=n.createOscillator();return i.connect(r),e===`click`?(i.type=`square`,i.frequency.value=880,i.start(),i.stop(n.currentTime+.04)):(i.type=`sine`,i.frequency.setValueAtTime(620,n.currentTime),i.frequency.linearRampToValueAtTime(920,n.currentTime+.12),i.start(),i.stop(n.currentTime+.14)),!0}function us(e,t,n){return e&&t.sound&&n!==`none`}function ds(){let[e,t]=(0,u.useState)(!1);return(0,u.useEffect)(()=>{if(e)return;let n=()=>t(!0);return document.addEventListener(`pointerdown`,n,{once:!0}),document.addEventListener(`keydown`,n,{once:!0}),()=>{document.removeEventListener(`pointerdown`,n),document.removeEventListener(`keydown`,n)}},[e]),{unlocked:e,unlock:()=>t(!0)}}function fs(e,t,n){let r=es[e],i=t.matrix[e],a=n.now??Date.now();if(i.chat&&n.notify({id:`n`+a+e,kind:r.tone,text:r.example,time:`сейчас`,read:!1,cardId:r.cardId}),i.toast){let e=[...r.cardId?[{label:`Открыть`,cardId:r.cardId}]:[],{label:`Скрыть`}].slice(0,2);n.toast(r.tone,r.label,r.example,{cardId:r.cardId,actions:e})}let o=us(n.unlocked,i,t.sound);return o&&n.play(t.sound,t.volume),{chat:i.chat,toast:i.toast,sound:o}}var ps={danger:`i-alert`,warning:`i-alert`,success:`i-check`,accent:`i-activity`};function ms({onNavigate:e}){let{state:t,readNotification:n,openCard:r}=G();return(0,d.jsxs)(`div`,{className:`notif-list`,children:[t.notifications.map(t=>(0,d.jsxs)(`button`,{className:`notif-item`,type:`button`,onClick:()=>{n(t.id),t.cardId&&r(t.cardId),e?.()},style:{width:`100%`,border:`none`,background:`transparent`,textAlign:`left`,cursor:`pointer`},children:[(0,d.jsx)(`span`,{className:`notif-icon is-`+t.kind,"aria-hidden":`true`,children:(0,d.jsx)(`i`,{className:`i `+ps[t.kind]})}),(0,d.jsxs)(`span`,{className:`notif-body`,children:[(0,d.jsx)(`span`,{className:`notif-text`,children:t.text}),(0,d.jsx)(`span`,{className:`notif-time`,children:t.time})]}),t.read?null:(0,d.jsx)(`span`,{className:`notif-dot`,"aria-label":`Непрочитанное`})]},t.id)),t.notifications.length?null:(0,d.jsx)(`p`,{className:`feed-hint`,style:{padding:`10px 14px`},children:`Уведомлений нет`})]})}function hs(){let{state:e,readNotifications:t}=G(),[n,r]=(0,u.useState)(!1),i=(0,u.useRef)(null),a=e.notifications.filter(e=>!e.read).length;return(0,u.useEffect)(()=>{if(!n)return;let e=e=>{i.current?.contains(e.target)||r(!1)},t=e=>{e.key===`Escape`&&r(!1)};return document.addEventListener(`pointerdown`,e),document.addEventListener(`keydown`,t),()=>{document.removeEventListener(`pointerdown`,e),document.removeEventListener(`keydown`,t)}},[n]),(0,d.jsxs)(`div`,{ref:i,style:{position:`relative`},children:[(0,d.jsxs)(`button`,{className:`app-bell`,type:`button`,"aria-label":`Уведомления, `+a+` непрочитанных`,"aria-expanded":n,onClick:()=>r(e=>!e),children:[(0,d.jsx)(`i`,{className:`i i-bell`,"aria-hidden":`true`}),a?(0,d.jsx)(`span`,{className:`app-bell-count`,"aria-hidden":`true`,children:a}):null]}),n?(0,d.jsxs)(`div`,{className:`notif-center`,style:{position:`absolute`,top:`calc(100% + 8px)`,right:0,zIndex:100},children:[(0,d.jsxs)(`div`,{className:`notif-head`,children:[(0,d.jsx)(`span`,{className:`notif-title`,children:`Уведомления`}),(0,d.jsx)(`button`,{className:`notif-readall`,type:`button`,onClick:t,children:`Прочитать все`})]}),(0,d.jsx)(ms,{onNavigate:()=>r(!1)})]}):null]})}var gs=[{id:`click`,label:`Щелчок`},{id:`uwu`,label:`Уву`},{id:`none`,label:`Без звука`}];function _s(){let{state:e,notify:t,toast:n,readNotifications:r}=G(),[i,a]=(0,u.useState)(()=>as()),{unlocked:o,unlock:s}=ds(),[c,l]=(0,u.useState)(null),[f,p]=(0,u.useState)(!0);function m(e){a(e),os(e)}function h(e,t){m({...i,matrix:{...i.matrix,[e]:{...i.matrix[e],[t]:!i.matrix[e][t]}}})}function g(e){l(fs(e,i,{notify:t,toast:n,play:ls,unlocked:o}))}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`08-notifications`}),(0,d.jsx)(`main`,{className:`notif-page`,style:{minHeight:0},children:(0,d.jsxs)(`div`,{className:`notif-wrap`,children:[(0,d.jsxs)(`header`,{className:`notif-page-head`,children:[(0,d.jsx)(`span`,{className:`eyebrow`,children:`S8 · уведомления`}),(0,d.jsx)(`h1`,{children:`Уведомления`}),(0,d.jsx)(`p`,{children:`Тост, чат-строка и центр уведомлений: каналы задаёт матрица, звук включается после жеста.`})]}),(0,d.jsxs)(`div`,{className:`notif-grid`,children:[(0,d.jsxs)(`section`,{className:`spec-col`,"aria-label":`Матрица каналов и звук`,children:[(0,d.jsx)(`div`,{className:`spec-label`,children:`Чат-строки`}),(0,d.jsxs)(`div`,{className:`chat-surface`,style:{marginBottom:20},children:[e.notifications.slice(0,3).map(e=>(0,d.jsxs)(`div`,{className:`chat-line is-`+e.kind,children:[(0,d.jsx)(`i`,{className:`i `+ps[e.kind],"aria-hidden":`true`}),(0,d.jsx)(`span`,{children:e.text})]},e.id)),e.notifications.length?null:(0,d.jsx)(`div`,{className:`chat-line`,children:`Строк нет`})]}),(0,d.jsx)(`div`,{className:`spec-label`,children:`Матрица «событие × канал»`}),(0,d.jsxs)(`table`,{style:{width:`100%`,borderCollapse:`collapse`,fontSize:`var(--fs-small)`,lineHeight:`var(--lh-small)`},children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{style:{color:`var(--text-muted)`,textAlign:`left`},children:[(0,d.jsx)(`th`,{scope:`col`,style:{padding:`4px 6px`},children:`событие`}),(0,d.jsx)(`th`,{scope:`col`,style:{padding:`4px 6px`},children:`чат`}),(0,d.jsx)(`th`,{scope:`col`,style:{padding:`4px 6px`},children:`тост`}),(0,d.jsx)(`th`,{scope:`col`,style:{padding:`4px 6px`},children:`звук`}),(0,d.jsx)(`th`,{scope:`col`,style:{padding:`4px 6px`}})]})}),(0,d.jsx)(`tbody`,{children:$o.map(e=>(0,d.jsxs)(`tr`,{style:{borderTop:`1px solid var(--border)`},children:[(0,d.jsx)(`td`,{style:{padding:`5px 6px`},children:e.label}),[`chat`,`toast`,`sound`].map(t=>(0,d.jsx)(`td`,{style:{padding:`5px 6px`},children:(0,d.jsx)(`input`,{type:`checkbox`,"aria-label":e.label+`: `+(t===`chat`?`чат`:t===`toast`?`тост`:`звук`),checked:i.matrix[e.id][t],onChange:()=>h(e.id,t)})},t)),(0,d.jsx)(`td`,{style:{padding:`5px 6px`,textAlign:`right`},children:(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:()=>g(e.id),children:`Показать`})})]},e.id))})]}),(0,d.jsx)(`p`,{className:`feed-hint`,style:{marginTop:6},children:c?`последняя доставка: чат `+(c.chat?`да`:`нет`)+` · тост `+(c.toast?`да`:`нет`)+` · звук `+(c.sound?`да`:`нет`):`нажми «Показать» - каналы возьмутся из матрицы`}),(0,d.jsx)(`div`,{className:`spec-label`,style:{marginTop:20},children:`Звук`}),(0,d.jsxs)(`div`,{style:{display:`flex`,alignItems:`flex-end`,gap:12,flexWrap:`wrap`},children:[(0,d.jsxs)(`div`,{className:`field`,style:{width:150},children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`sound-id`,children:`Сигнал`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsx)(`select`,{className:`select`,id:`sound-id`,value:i.sound,onChange:e=>m({...i,sound:e.target.value}),children:gs.map(e=>(0,d.jsx)(`option`,{value:e.id,children:e.label},e.id))}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,style:{flex:`1 1 180px`},children:[(0,d.jsxs)(`label`,{className:`field-label`,htmlFor:`sound-volume`,children:[`Громкость `,Math.round(i.volume*100),`%`]}),(0,d.jsx)(`input`,{id:`sound-volume`,type:`range`,min:`0`,max:`1`,step:`0.1`,value:i.volume,onChange:e=>m({...i,volume:Number(e.target.value)})})]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>{s(),ls(i.sound,i.volume)},children:[(0,d.jsx)(`i`,{className:`i i-play`,"aria-hidden":`true`}),`Прослушать`]})]}),(0,d.jsx)(`p`,{className:`feed-hint`,style:{marginTop:4},children:o?`жест был: звук разрешён`:`звук молчит до первого клика - это ограничение браузера`})]}),(0,d.jsxs)(`div`,{className:`notif-col`,children:[(0,d.jsxs)(`section`,{"aria-label":`Центр уведомлений`,children:[(0,d.jsx)(`div`,{className:`spec-label`,children:`Центр уведомлений`}),(0,d.jsxs)(`div`,{className:`notif-center`,children:[(0,d.jsxs)(`div`,{className:`notif-head`,children:[(0,d.jsx)(`span`,{className:`notif-title`,children:`Уведомления`}),(0,d.jsx)(`button`,{className:`notif-readall`,type:`button`,onClick:r,children:`Прочитать все`})]}),(0,d.jsx)(ms,{})]})]}),(0,d.jsxs)(`section`,{"aria-label":`Тост`,children:[(0,d.jsx)(`div`,{className:`spec-label`,children:`Тост`}),f?(0,d.jsxs)(`div`,{className:`toast toast--danger`,role:`status`,children:[(0,d.jsx)(`button`,{className:`toast-close`,type:`button`,"aria-label":`Закрыть уведомление`,onClick:()=>p(!1),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`toast-head`,children:[(0,d.jsx)(`i`,{className:`i i-alert toast-icon`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`toast-title`,children:`CI на ПР красный`})]}),(0,d.jsxs)(`div`,{className:`toast-row`,children:[(0,d.jsx)(`span`,{className:`toast-text`,children:`k4687 — открой карточку`}),(0,d.jsx)(`span`,{className:`toast-actions`,children:(0,d.jsx)(`button`,{className:`btn btn-ghost btn-accent`,type:`button`,onClick:()=>n(`danger`,`CI на ПР красный`,`k4687 — открой карточку`,{cardId:`k4687`,actions:[{label:`Открыть`,cardId:`k4687`},{label:`Скрыть`}]}),children:`Показать тост`})})]})]}):(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>p(!0),children:`Вернуть пример тоста`})]})]})]})]})})]})}var vs=[`columns`,`labels`,`priorities`],ys={columns:`columnId`,labels:`type`,priorities:`priority`};function bs(e,t){return e[ys[t]]}function xs(e,t){return t.length===0||t.includes(e)}function Ss(e,t){return vs.every(n=>xs(bs(e,n),t[n]))}function Cs(e,t){return e.filter(e=>Ss(e,t))}function ws(e,t){return e.includes(t)?e.filter(e=>e!==t):[...e,t]}function Ts(e,t,n){return{...e,[t]:ws(e[t],n)}}function Es(){return{columns:[],labels:[],priorities:[]}}function Ds(e){return vs.some(t=>e[t].length>0)}function Os(e,t){let n=new Set;for(let r of e)n.add(bs(r,t));return[...n]}function ks(e,t){let n={};for(let r of vs){let i=Cs(e,{...t,[r]:[]}),a={};for(let t of Os(e,r))a[t]=i.filter(e=>bs(e,r)===t).length;n[r]=a}return n}function As(e,t){let n={};for(let r of vs){let i=new Set(Os(t,r));n[r]=e[r].filter(e=>i.has(e))}return n}var js={columns:`col`,labels:`label`,priorities:`priority`};function Ms(e,t){let n=new URLSearchParams(t);for(let t of vs){let r=js[t];e[t].length?n.set(r,e[t].join(`,`)):n.delete(r)}return n}function Ns(e){let t=t=>[...new Set((e.get(js[t])??``).split(`,`).map(e=>e.trim()).filter(Boolean))];return{columns:t(`columns`),labels:t(`labels`),priorities:t(`priorities`)}}var Ps=[{facet:`columns`,title:`Колонка`,order:Sr.map(e=>e.id)},{facet:`labels`,title:`Метка`,order:yr},{facet:`priorities`,title:`Приоритет`,order:br}];function Fs(e,t){let n=new Set(Os(e,t.facet));return t.order.filter(e=>n.has(e))}var Is=`
    .sb-live { display: flex; flex-direction: column; gap: 8px; width: 380px; max-width: 100%; max-height: 100vh; padding: 10px; overflow: hidden; border: 1px solid var(--border); border-radius: var(--r-panel); background: var(--surface); box-shadow: var(--shadow-md); }
    .sb-live-head { display: flex; align-items: center; gap: 8px; flex: none; min-height: 36px; }
    .sb-live-title { margin: 0; color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; white-space: nowrap; }
    .sb-live-head .count-chip { margin-right: auto; }
    .sb-live-filters { display: flex; flex-direction: column; gap: 8px; flex: none; padding: 8px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
    .sb-live-group { display: flex; flex-direction: column; gap: 4px; }
    .sb-live-group-title { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; }
    .sb-live-chips { display: flex; flex-wrap: wrap; gap: 4px; }
    .sb-filter-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-pill); background: var(--surface); color: var(--text-muted); font: inherit; font-size: var(--fs-small); line-height: var(--lh-small); cursor: pointer; transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out); }
    .sb-filter-chip:hover { border-color: var(--border-strong); color: var(--text); }
    .sb-filter-chip:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .sb-filter-chip.is-on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-ink); }
    .sb-filter-count { display: inline-grid; place-items: center; min-width: 16px; height: 16px; padding: 0 4px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-dim); font-size: var(--fs-micro); line-height: 1; font-variant-numeric: tabular-nums; }
    .sb-filter-chip.is-on .sb-filter-count { background: var(--accent-fill); color: var(--accent-contrast); }
    .sb-live-list { display: flex; flex-direction: column; gap: 10px; flex: 1; min-height: 0; padding: 2px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
    .sb-live-column { display: flex; flex-direction: column; gap: 6px; }
    .sb-live-column-head { display: flex; align-items: center; gap: 6px; padding: 0 2px; }
    .sb-live-column-name { color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
    .sb-live-cards { display: flex; flex-direction: column; gap: 8px; }
    .sb-live-empty { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 12px; text-align: center; }
    .sb-live-hint { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    `;function Ls({cards:e,title:t=`Боковая панель`}){let[n,r]=wn(),i=As(Ns(n),e),a=ks(e,i),o=Cs(e,i),s=Ds(i),c=e=>{r(Ms(e,n),{replace:!0})},l=(e,t)=>c(Ts(i,e,t)),u=()=>c(Es());return(0,d.jsxs)(`aside`,{className:`sidebar sb-live`,"aria-label":`Боковая панель оркестратора`,children:[(0,d.jsx)(`style`,{children:Is}),(0,d.jsxs)(`header`,{className:`sb-live-head`,children:[(0,d.jsx)(`h2`,{className:`sb-live-title`,children:t}),(0,d.jsx)(`span`,{className:`count-chip`,title:`Карточек после фильтра`,children:o.length}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:u,disabled:!s,children:`Сбросить`})]}),(0,d.jsx)(`div`,{className:`sb-live-filters`,"aria-label":`Фильтры карточек`,children:Ps.map(t=>{let n=Fs(e,t);return n.length?(0,d.jsxs)(`div`,{className:`sb-live-group`,role:`group`,"aria-label":`Фильтр по `+t.title.toLowerCase(),children:[(0,d.jsx)(`span`,{className:`sb-live-group-title`,children:t.title}),(0,d.jsx)(`div`,{className:`sb-live-chips`,children:n.map(e=>{let n=i[t.facet].includes(e);return(0,d.jsxs)(`button`,{type:`button`,className:`sb-filter-chip`+(n?` is-on`:``),"aria-pressed":n,"data-facet":t.facet,"data-value":e,onClick:()=>l(t.facet,e),children:[e,(0,d.jsx)(`span`,{className:`sb-filter-count`,children:a[t.facet][e]})]},e)})})]},t.facet):null})}),(0,d.jsx)(`div`,{className:`sb-live-list`,"aria-label":`Карточки`,children:o.length?Sr.map(e=>{let t=o.filter(t=>t.columnId===e.id);return t.length?(0,d.jsxs)(`div`,{className:`sb-live-column`,role:`group`,"aria-label":`Колонка `+e.title,children:[(0,d.jsxs)(`div`,{className:`sb-live-column-head`,children:[(0,d.jsx)(`span`,{className:`sb-live-column-name`,children:e.title}),(0,d.jsx)(`span`,{className:`count-chip`,children:t.length})]}),(0,d.jsx)(`div`,{className:`sb-live-cards`,children:t.map(e=>(0,d.jsx)(vr,{id:e.id,title:e.title,type:e.type,priority:e.priority,size:e.size,status:e.status,agent:e.agent,time:`~`+e.estimate+` мин`,epic:e.epic,epicRole:e.epicRole,unread:e.unread?String(e.unread):``},e.id))})]},e.id):null}):(0,d.jsxs)(`div`,{className:`sb-live-empty`,role:`status`,children:[(0,d.jsx)(`p`,{className:`sb-live-hint`,children:s?`Нет карточек по фильтру.`:`Карточек нет.`}),s?(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:u,children:`Сбросить фильтры`}):null]})})]})}function Rs(e,t){return function(){return(0,d.jsx)(Li,{screenKey:e,state:t})}}var zs=()=>(0,d.jsx)(Qo,{}),Bs=()=>(0,d.jsx)(to,{}),Vs=Rs(`06b-roles-soul`),Hs=Rs(`06c-roles-history`),Us=()=>(0,d.jsx)(_s,{});function Ws(){let{state:e}=G();return(0,d.jsx)(Ls,{cards:e.cards})}var Gs=Rs(`10-states`),Ks=Rs(`12-tick-report`),qs=Rs(`13-model-wizard`,`model`),Js=Rs(`09-epic-stack`),Ys=Rs(`11-new-card`),Xs=Rs(`01-shell`),Zs=[`triage`,`todo`,`in_progress`,`review`,`testing`,`pre_release`,`done`,`archive`];function Qs(){let e=Error(`Поиск отменён`);return e.name=`AbortError`,e}function $s(e){return typeof e==`object`&&!!e&&e.name===`AbortError`}function ec(e){if(e?.aborted)throw Qs()}function tc(e,t){let n=t.trim(),r=n?e.toLowerCase().indexOf(n.toLowerCase()):-1;return r<0?{before:e,match:``,after:``}:{before:e.slice(0,r),match:e.slice(r,r+n.length),after:e.slice(r+n.length)}}function nc(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function rc(e){if(!nc(e))throw U(`Результат поиска - не объект`);let t=e.cardId,n=e.title,r=e.column,i=e.matchType;if(typeof t!=`string`||!t)throw U(`У результата поиска нет cardId`);if(typeof n!=`string`)throw U(`У результата поиска `+t+` нет title`);if(typeof r!=`string`||!Zs.includes(r))throw U(`У результата поиска `+t+` неизвестная колонка`);if(i!==`id`&&i!==`title`)throw U(`У результата поиска `+t+` неизвестный matchType`);return{cardId:t,title:n,column:r,matchType:i}}function ic(e){return typeof e!=`number`||!Number.isFinite(e)?8:Math.max(1,Math.min(8,Math.floor(e)))}function ac(e=dc()){return{async search(t){let{query:n,signal:r}=typeof t==`string`?{query:t}:t;ec(r);let i=await e.call(`card_search`,{query:n});if(ec(r),!i.ok)throw H(i);if(!Array.isArray(i.cards))throw U(`Ответ card_search без списка карточек`);return i.cards.map(rc).slice(0,8)}}}var oc=[{cardId:`k4702`,title:`Поиск: падает на пустом запросе`,column:`triage`},{cardId:`k4705`,title:`README: описать флоу карточки`,column:`triage`},{cardId:`k4708`,title:`Drawer не открывается на 1024 px`,column:`triage`},{cardId:`k4710`,title:`Тултип: не показывать на тач`,column:`triage`},{cardId:`k4712`,title:`Журнал: примеры событий`,column:`triage`},{cardId:`k4618`,title:`EPIC: оркестратор как плагин`,column:`todo`},{cardId:`k4688`,title:`Колонка Done: свёрнутый режим`,column:`todo`},{cardId:`k4687`,title:`Флоу + store: событие двигает карточку`,column:`in_progress`},{cardId:`k4657`,title:`Ретраи и сбои провайдера`,column:`in_progress`},{cardId:`k4694`,title:`Тестовые фикстуры: 30 падений`,column:`review`},{cardId:`k4701`,title:`E2E: пустой Triage`,column:`testing`},{cardId:`k4700`,title:`Релиз 1.4: выкладка панели`,column:`pre_release`},{cardId:`k4596`,title:`Поиск: пустой запрос`,column:`done`},{cardId:`k4603`,title:`Поиск: регистр в запросе`,column:`archive`}];function sc(e,t){let n=e.cardId.toLowerCase();return n===t?0:n.startsWith(t)?1:e.title.toLowerCase().includes(t)?2:null}function cc(e,t,n=8){let r=t.trim().toLowerCase();if(!r)return[];let i=[];for(let t of e){let e=sc(t,r);e!==null&&i.push({card:t,rank:e})}return i.sort((e,t)=>e.rank-t.rank),i.slice(0,ic(n)).map(({card:e,rank:t})=>({cardId:e.cardId,title:e.title,column:e.column,matchType:t===2?`title`:`id`}))}function lc(e){return JSON.parse(JSON.stringify(e))}function uc(e={}){return{ok:!0,...e}}function dc(e={}){let t={cards:JSON.parse(JSON.stringify(e.seed?.cards??oc))},n=new Map,r=[],i={card_search:e=>{let n=typeof e.query==`string`?e.query:``;return uc({cards:lc(cc(t.cards,n,e.limit))})}};return{call:async(e,t)=>{r.push({name:e,args:t});let a=n.get(e)?.shift();if(a)throw a;return i[e](t)},calls(){return r},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},snapshot(){return JSON.parse(JSON.stringify(t))}}}var fc={triage:`Triage`,todo:`Todo`,in_progress:`In Progress`,review:`Review`,testing:`Testing`,pre_release:`Pre-release`,done:`Done`,archive:`Archive`};function pc(e,t,n){let[r,i]=(0,u.useState)([]),[a,o]=(0,u.useState)(`idle`);return(0,u.useEffect)(()=>{let r=t.trim();if(!r){i([]),o(`idle`);return}let a=new AbortController;i([]),o(`loading`);let s=window.setTimeout(()=>{e.search({query:r,signal:a.signal}).then(e=>{a.signal.aborted||(i(e.slice(0,8)),o(`ready`))},e=>{a.signal.aborted||$s(e)||(i([]),o(`error`))})},n);return()=>{window.clearTimeout(s),a.abort()}},[e,t,n]),{hits:r,status:a}}var mc={position:`relative`,flex:`0 1 200px`,minWidth:0},hc={position:`absolute`,top:`calc(100% + 6px)`,left:0,right:0,zIndex:100,minWidth:280,padding:4,border:`1px solid var(--border)`,borderRadius:`var(--r-card)`,background:`var(--surface)`,boxShadow:`var(--shadow-md)`},gc={margin:0,padding:`8px 10px`,color:`var(--text-muted)`,fontSize:`var(--fs-small)`,lineHeight:`var(--lh-small)`},_c={padding:`0 1px`,borderRadius:3,background:`var(--accent-soft)`,color:`var(--accent-ink)`};function vc(e){return{display:`flex`,flexDirection:`column`,alignItems:`flex-start`,gap:2,width:`100%`,padding:`6px 10px`,border:0,borderRadius:`var(--r-chip)`,background:e?`var(--surface-2)`:`transparent`,color:`var(--text)`,font:`inherit`,fontSize:`var(--fs-small)`,lineHeight:`var(--lh-small)`,textAlign:`left`,cursor:`pointer`}}var yc={color:`var(--text-muted)`,fontSize:`var(--fs-micro)`};function bc({text:e,query:t}){let n=tc(e,t);return n.match?(0,d.jsxs)(d.Fragment,{children:[n.before,(0,d.jsx)(`mark`,{style:_c,children:n.match}),n.after]}):e}function xc(e,t){return e+`-option-`+t}var Sc=ac();function Cc({api:e=Sc,debounceMs:t=200}){let n=nt(),{openCard:r,setSearch:i}=G(),[a,o]=(0,u.useState)(``),[s,c]=(0,u.useState)(!1),[l,f]=(0,u.useState)(0),p=(0,u.useRef)(null),m=`global-search-`+(0,u.useId)().replace(/:/g,``),{hits:h,status:g}=pc(e,a,t),_=s&&a.trim().length>0;(0,u.useEffect)(()=>{f(0)},[h]),(0,u.useEffect)(()=>{if(!s)return;let e=e=>{p.current?.contains(e.target)||c(!1)};return document.addEventListener(`pointerdown`,e),()=>document.removeEventListener(`pointerdown`,e)},[s]);function v(e){r(e.cardId),i(e.cardId),n(`/board`),o(``),c(!1)}function y(e){if(e.key===`Escape`)c(!1);else if(_&&h.length!==0){if(e.key===`ArrowDown`)e.preventDefault(),f(e=>(e+1)%h.length);else if(e.key===`ArrowUp`)e.preventDefault(),f(e=>(e-1+h.length)%h.length);else if(e.key===`Enter`){e.preventDefault();let t=h[l];t&&v(t)}}}return(0,d.jsxs)(`div`,{className:`search`,ref:p,style:mc,children:[(0,d.jsx)(`i`,{className:`i i-search`,"aria-hidden":`true`}),(0,d.jsx)(`input`,{className:`input`,type:`text`,role:`combobox`,"aria-label":`Глобальный поиск карточек`,"aria-expanded":_,"aria-controls":m,"aria-autocomplete":`list`,"aria-activedescendant":_&&h[l]?xc(m,l):void 0,placeholder:`Поиск: k-id или текст`,value:a,onChange:e=>{o(e.target.value),c(!0)},onFocus:()=>{a.trim()&&c(!0)},onKeyDown:y}),a?(0,d.jsx)(`button`,{className:`search-clear`,type:`button`,"aria-label":`Очистить поиск`,onClick:()=>{o(``),c(!1)},children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}):null,_?(0,d.jsxs)(`div`,{id:m,role:`listbox`,"aria-label":`Результаты поиска`,style:hc,children:[g===`error`?(0,d.jsx)(`p`,{style:gc,children:`поиск недоступен`}):null,g===`loading`&&h.length===0?(0,d.jsx)(`p`,{style:gc,children:`поиск…`}):null,g===`ready`&&h.length===0?(0,d.jsx)(`p`,{style:gc,children:`ничего не найдено`}):null,h.map((e,t)=>(0,d.jsxs)(`button`,{id:xc(m,t),type:`button`,role:`option`,"aria-selected":t===l,"data-card-id":e.cardId,onMouseEnter:()=>f(t),onClick:()=>v(e),style:vc(t===l),children:[(0,d.jsx)(`span`,{children:(0,d.jsx)(bc,{text:e.matchType===`id`?e.cardId:e.title,query:a})}),(0,d.jsxs)(`span`,{style:yc,children:[e.matchType===`id`?`id`:`текст`,` · `,fc[e.column]??e.column]})]},e.cardId))]}):null]})}var wc=(0,u.createContext)(null),Tc=`panel.theme`;function Ec(){try{let e=window.localStorage.getItem(Tc);if(e===`light`||e===`dark`||e===`system`)return e}catch{}return`light`}function Dc(){return window.matchMedia?.(`(prefers-color-scheme: dark)`).matches?`dark`:`light`}function Oc({children:e}){let[t,n]=(0,u.useState)(Ec),[r,i]=(0,u.useState)(Dc);(0,u.useEffect)(()=>{let e=window.matchMedia(`(prefers-color-scheme: dark)`),t=()=>i(e.matches?`dark`:`light`);return e.addEventListener(`change`,t),()=>e.removeEventListener(`change`,t)},[]);let a=t===`system`?r:t;(0,u.useEffect)(()=>{try{window.localStorage.setItem(Tc,t)}catch{}},[t]);let o=(0,u.useMemo)(()=>({choice:t,resolved:a,setChoice:n,cycle:()=>n(t===`light`?`dark`:t===`dark`?`system`:`light`)}),[t,a]);return(0,d.jsx)(`div`,{className:Di,"data-dsh-panel":`orchestrator`,"data-theme":a,children:(0,d.jsx)(wc.Provider,{value:o,children:e})})}function kc(){let e=(0,u.useContext)(wc);if(!e)throw Error(`useTheme: компонент вне ThemeProvider`);return e}function Ac(e){return e.startsWith(`/agents`)?`agents`:e.startsWith(`/releases`)?`releases`:e.startsWith(`/metrics`)?`metrics`:e.startsWith(`/journal`)?`journal`:e.startsWith(`/settings`)?`settings`:`board`}function jc(){let e=kc(),t=Ac(R().pathname),n=e.choice===`system`?`системная`:e.choice===`light`?`светлая`:`тёмная`;return(0,d.jsxs)(`header`,{className:`app-header`,children:[(0,d.jsxs)(`div`,{style:{display:`flex`,alignItems:`center`,gap:12,minWidth:0},children:[(0,d.jsxs)(B,{className:`app-brand`,to:`/board`,"aria-label":`Оркестратор — доска`,children:[(0,d.jsx)(`span`,{className:`app-brand-mark`,"aria-hidden":`true`,children:(0,d.jsxs)(`svg`,{viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:`1.8`,strokeLinecap:`round`,strokeLinejoin:`round`,children:[(0,d.jsx)(`circle`,{cx:`12`,cy:`12`,r:`2.4`}),(0,d.jsx)(`circle`,{cx:`5`,cy:`6`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`19`,cy:`6`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`5`,cy:`18`,r:`1.8`}),(0,d.jsx)(`circle`,{cx:`19`,cy:`18`,r:`1.8`}),(0,d.jsx)(`path`,{d:`M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9`})]})}),(0,d.jsx)(`span`,{className:`app-brand-name`,children:`Оркестратор`})]}),(0,d.jsx)(Cc,{})]}),(0,d.jsxs)(`nav`,{className:`app-tabs`,"data-active":t,"aria-label":`Разделы оркестратора`,children:[(0,d.jsx)(B,{className:`app-tab t-board`,to:`/board`,children:`Доска`}),(0,d.jsx)(B,{className:`app-tab t-agents`,to:`/agents`,children:`Агенты`}),(0,d.jsx)(B,{className:`app-tab t-releases`,to:`/releases`,children:`Релизы`}),(0,d.jsx)(B,{className:`app-tab t-metrics`,to:`/metrics`,children:`Метрики`}),(0,d.jsx)(B,{className:`app-tab t-journal`,to:`/journal`,children:`Журнал`}),(0,d.jsx)(B,{className:`app-tab t-settings`,to:`/settings`,children:`Настройки`})]}),(0,d.jsxs)(`div`,{className:`app-header-right`,children:[(0,d.jsxs)(`button`,{className:`app-project`,type:`button`,"aria-label":`Проект: meal-provisioning`,children:[(0,d.jsx)(`i`,{className:`i i-folder`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`app-project-name`,children:`meal-provisioning`}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]}),(0,d.jsx)(`button`,{className:`btn-icon tip`,type:`button`,"data-tip":`Тема: `+n,"aria-label":`Переключить тему (сейчас `+n+`)`,onClick:e.cycle,children:(0,d.jsx)(`i`,{className:`i `+(e.resolved===`dark`?`i-moon`:`i-sun`),"aria-hidden":`true`})}),(0,d.jsx)(B,{className:`btn-icon tip`,to:`/sidebar`,"data-tip":`Боковая панель S7`,"aria-label":`Боковая панель`,children:(0,d.jsx)(`i`,{className:`i i-panel-right`,"aria-hidden":`true`})}),(0,d.jsx)(hs,{}),(0,d.jsxs)(`details`,{className:`app-profile`,children:[(0,d.jsx)(`summary`,{className:`app-avatar`,"aria-label":`Профиль — DD`,children:`DD`}),(0,d.jsxs)(`div`,{className:`app-profile-menu`,children:[(0,d.jsxs)(`div`,{className:`app-profile-id`,children:[(0,d.jsx)(`span`,{className:`app-avatar`,"aria-hidden":`true`,children:`DD`}),(0,d.jsxs)(`span`,{className:`app-profile-meta`,children:[(0,d.jsx)(`strong`,{children:`Владелец`}),(0,d.jsx)(`span`,{children:`DD · meal-provisioning`})]})]}),(0,d.jsxs)(B,{className:`app-profile-link`,to:`/settings`,children:[(0,d.jsx)(`i`,{className:`i i-sliders`,"aria-hidden":`true`}),`Настройки оркестратора`]}),(0,d.jsxs)(B,{className:`app-profile-link`,to:`/notifications`,children:[(0,d.jsx)(`i`,{className:`i i-bell`,"aria-hidden":`true`}),`Уведомления`]}),(0,d.jsx)(`p`,{className:`app-profile-foot`,children:`Версия 1.0 · локальный режим`})]})]})]})]})}var Mc=6e5,Nc=6e3;function Pc(e){return e.kind+`|`+e.title+`|`+(e.text??``)}function Fc(e,t,n,r=Mc){let i=[];for(let a of e){let e=Pc(a),o=i.find(t=>t.key===e&&n-t.firstSeen<r);o?(o.toast=a,o.ids.push(a.id),o.count+=1):i.push({key:e,toast:a,ids:[a.id],count:1,firstSeen:t.get(a.id)??n})}return i}var Ic={accent:`i-activity`,success:`i-check`,warning:`i-alert`,danger:`i-alert`};function Lc({group:e,onDismiss:t,onOpenCard:n}){let{toast:r,count:i}=e,a=(0,u.useRef)(t);a.current=t,(0,u.useEffect)(()=>{let e=window.setTimeout(()=>a.current(),Nc);return()=>window.clearTimeout(e)},[r.id]);let o=r.actions?.length?r.actions.slice(0,2):[...r.cardId?[{label:`Открыть`,cardId:r.cardId}]:[],{label:`Скрыть`}].slice(0,2);return(0,d.jsxs)(`div`,{className:`toast toast--`+r.kind,role:`status`,children:[(0,d.jsx)(`button`,{className:`toast-close`,type:`button`,"aria-label":`Закрыть уведомление`,onClick:t,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`toast-head`,children:[(0,d.jsx)(`i`,{className:`i toast-icon `+Ic[r.kind],"aria-hidden":`true`}),(0,d.jsxs)(`span`,{className:`toast-title`,children:[r.title,i>1?(0,d.jsxs)(`span`,{style:{marginLeft:6,color:`var(--text-muted)`,fontSize:`var(--fs-micro)`,fontWeight:500},children:[`×`,i]}):null]})]}),r.text||o.length?(0,d.jsxs)(`div`,{className:`toast-row`,children:[r.text?(0,d.jsx)(`span`,{className:`toast-text`,children:r.text}):null,o.length?(0,d.jsx)(`span`,{className:`toast-actions`,children:o.map(e=>e.href?(0,d.jsx)(`a`,{className:`btn btn-ghost btn-accent`,href:e.href,children:e.label},e.label):(0,d.jsx)(`button`,{className:`btn btn-ghost`+(e.cardId?` btn-accent`:``),type:`button`,onClick:()=>{e.cardId?n(e.cardId):t()},children:e.label},e.label))}):null]}):null]})}function Rc(){let{state:e,dismissToast:t,openCard:n}=G(),r=(0,u.useRef)(new Map),i=Date.now();for(let t of e.toasts)r.current.has(t.id)||r.current.set(t.id,i);for(let t of[...r.current.keys()])e.toasts.some(e=>e.id===t)||r.current.delete(t);let a=Fc(e.toasts,r.current,i);return(0,d.jsx)(`div`,{className:`toast-stack`,"aria-live":`polite`,"aria-label":`Уведомления`,children:a.map(e=>(0,d.jsx)(Lc,{group:e,onDismiss:()=>e.ids.forEach(t),onOpenCard:n},e.toast.id))})}function zc(){let e=kc();return(0,u.useEffect)(()=>{let t=Oi();t&&(t.dataset.theme=e.resolved,t.removeAttribute(`data-state`))},[e.resolved]),(0,d.jsxs)(`div`,{className:`panel-full app-shell`,children:[(0,d.jsx)(jc,{}),(0,d.jsx)(`main`,{className:`content-wrap shell-main`,children:(0,d.jsx)(At,{})}),(0,d.jsx)(Ua,{}),(0,d.jsx)(Rc,{})]})}var Bc=[`running`,`idle`,`stale`,`dead`,`retired`],Vc={running:`идёт`,idle:`ждёт`,stale:`висит`,dead:`упал`,retired:`выведен`};function Hc(e){return typeof e==`string`&&Bc.includes(e)}function Uc(e,t=Date.now()){if(!e)return`—`;let n=Date.parse(e);if(!Number.isFinite(n))return`—`;let r=Math.floor((t-n)/6e4);if(r<1)return`только что`;if(r<60)return r+` мин назад`;let i=Math.floor(r/60);return i<24?i+` ч назад`:Math.floor(i/24)+` дн назад`}function Wc(e){if(e.ok)return e;throw H(e)}function Gc(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Kc(e){return typeof e==`string`&&e?e:null}function qc(e){if(!Gc(e))throw U(`Агент - не объект`);let{id:t,status:n}=e;if(typeof t!=`string`||!t)throw U(`У агента нет id`);if(!Hc(n))throw U(`У агента `+t+` неизвестный статус`);let r=e.arm;return{id:t,status:n,cardId:Kc(e.cardId),model:Kc(e.model),lastContactAt:Kc(e.lastContactAt),arm:r===0||r===1?r:null}}function Jc(e,t){if(!(`agent`in e))throw U(`Ответ `+t+` без агента`);return qc(e.agent)}function Yc(e=el()){return{async list(t={}){let n=Wc(await e.call(`agents_list`,t));if(!Array.isArray(n.agents))throw U(`Ответ agents_list без списка агентов`);let r=typeof n.cursor==`number`&&Number.isFinite(n.cursor)?n.cursor:0;return{agents:n.agents.map(qc),cursor:r}},actions:{async pingAgent(t){return Jc(Wc(await e.call(`agent_ping`,{id:t})),`agent_ping`)},async retireAgent(t,n){return Jc(Wc(await e.call(`agent_retire`,{id:t,reason:n})),`agent_retire`)}}}}var Xc=[{id:`lead`,status:`running`,cardId:null,model:`sub/subq-savant-1.4`,lastContactAt:`2026-12-18T04:53:00Z`,arm:null},{id:`coder-3au`,status:`running`,cardId:`k5088`,model:`sub/subq-savant-1.4`,lastContactAt:`2026-12-18T04:49:00Z`,arm:0},{id:`coder-2ag`,status:`idle`,cardId:null,model:`opencode-go/deepseek-v4.1-flash`,lastContactAt:`2026-12-18T04:20:00Z`,arm:1},{id:`coder-1m`,status:`stale`,cardId:`k5076`,model:`opencode-go/deepseek-v4.1-flash`,lastContactAt:`2026-12-18T03:40:00Z`,arm:null},{id:`reviewer-1m`,status:`dead`,cardId:`k5076`,model:`sub/subq-savant-1.4`,lastContactAt:`2026-12-18T02:15:00Z`,arm:0},{id:`coder-0x`,status:`retired`,cardId:null,model:`opencode-go/deepseek-v4.1-flash`,lastContactAt:`2026-12-17T18:20:00Z`,arm:null}];function Zc(e){return JSON.parse(JSON.stringify(e))}function Qc(e={}){return{ok:!0,...e}}function $c(e,t,n){let r={ok:!1,code:e,message:t};return n&&(r.hint=n),r}function el(e={}){let t={agents:JSON.parse(JSON.stringify(e.seed?.agents??Xc)),cursor:e.seed?.cursor??7},n=e.delayMs??0,r=new Map,i=[],a=e=>t.agents.find(t=>t.id===e),o=e=>(e.lastContactAt=new Date().toISOString(),Qc({agent:Zc(e)})),s={agents_list:e=>{let n=e.cursor;return n!=null&&(!Number.isInteger(n)||n<0)?$c(`VALIDATION`,`Курсор - целое неотрицательное число`,`Передай cursor из прошлого ответа или не передавай вовсе`):Qc({agents:Zc(t.agents),cursor:t.cursor})},agent_ping:({id:e})=>{let t=a(e);return t?t.status===`retired`?$c(`CONFLICT`,`Агент `+e+` выведен: пинг невозможен`):o(t):$c(`NOT_FOUND`,`Агент `+e+` не найден`)},agent_retire:({id:e,reason:t})=>{if(!t.trim())return $c(`VALIDATION`,`Причина ретайра обязательна`);let n=a(e);return n?n.status===`retired`?$c(`CONFLICT`,`Агент `+e+` уже выведен`):(n.status=`retired`,n.cardId=null,o(n)):$c(`NOT_FOUND`,`Агент `+e+` не найден`)}};return{call:async(e,t)=>{i.push({name:e,args:t}),n>0&&await new Promise(e=>{setTimeout(e,n)});let a=r.get(e)?.shift();if(a)throw a;return s[e](t)},calls(){return i},failNext(e,t){let n=r.get(e)??[];n.push(t),r.set(e,n)},snapshot(){return JSON.parse(JSON.stringify(t))}}}function tl(){return typeof navigator>`u`||navigator.onLine!==!1}function nl(e){let t=e.scheduler??Zr,n=e.retryBaseMs??1e3,r=e.retryMaxMs??3e4,i=e.isOnline??tl,a=e.initialCursor??null,o=`idle`,s=!1,c=0,l=null,u=null,d=(t,n)=>{(o!==t||n!==void 0)&&(o=t,e.onState?.(t,n))},f=()=>{u!==null&&(t.clearTimeout(u),u=null)},p=()=>{if(!s)return;f();let e=Math.min(n*2**(c-1),r);u=t.setTimeout(()=>{u=null,m()},e)},m=()=>{if(!s)return;f();let t=!1,n={onOpen(){!t&&s&&(c=0,d(`connected`))},onEvent(n){if(t||!s)return;let r=Qr([n],a);r.applied.length&&(a=r.cursor,e.onEvents(r.applied))},onClose(e){if(t||(t=!0,!s))return;c+=1;let n=i(),r=e??(n?void 0:Ln()),a=Mn(r)||!n;d(a?`offline`:`reconnecting`,r===void 0?void 0:Nn(r)),p()}},r;try{r=e.transport.connect(a,n)}catch(e){n.onClose(e);return}t?r.close():l={close(){t=!0,r.close()}}};return{start(){s||(s=!0,c=0,d(`connecting`),m())},stop(){s&&(s=!1,f(),l?.close(),l=null,c=0,d(`idle`))},retry(){s&&(c=0,l?.close(),l=null,m())},state:()=>o,cursor:()=>a}}function rl(e){let t=e.intervalMs??3e3,n=e.limit??200,r=e.scheduler??Zr;return{connect(i,a){let o=i,s=!0,c=null,l=()=>{s=!1,c!==null&&r.clearTimeout(c),c=null},u=e=>{s&&(c=r.setTimeout(()=>{c=null,d()},e))},d=async()=>{if(!s)return;let r;try{r=await e.source.fetch(o,n)}catch(e){if(!s)return;l(),a.onClose(e);return}if(s){a.onOpen();for(let e of r)(o===null||e.id>o)&&(o=e.id),a.onEvent(e);u(r.length>=n?0:t)}};return d(),{close:l}}}}function il(e){return typeof e==`object`&&e&&!Array.isArray(e)?e:null}function al(e){let t=il(e);if(!t)return null;let{id:n,kind:r}=t;return typeof n!=`number`||!Number.isInteger(n)||n<0||typeof r!=`string`||!r?null:t}function ol(e){let t=e.channel??`events`,n=0;return{connect(r,i){let a=e.open(),o=t+`:`+ ++n,s=!1,c=!1,l=()=>{a.onFrame=null,a.onClose=null},u=()=>{if(!s){if(s=!0,c)try{a.send({op:`unsubscribe`,id:o})}catch{}l(),a.close()}},d=e=>{s||(u(),i.onClose(e))};a.onFrame=e=>{let t=il(e);if(!s&&t&&t.id===o){if(t.op===`subscribed`)c=!0,i.onOpen();else if(t.op===`event`){let e=al(t.event);e&&i.onEvent(e)}else t.op===`error`&&d(new V({code:`server`,message:typeof t.message==`string`?t.message:`Канал отклонил подписку`}))}},a.onClose=e=>{s||(s=!0,l(),i.onClose(e))};try{a.send({op:`subscribe`,id:o,channel:t,since:r,...e.kinds?{kinds:e.kinds}:{},...e.cardId?{cardId:e.cardId}:{}})}catch(e){d(e)}return{close:u}}}}function sl(e,t,n={}){let[r,i]=(0,u.useState)(`idle`),a=(0,u.useRef)(t);a.current=t;let o=(0,u.useRef)(n);o.current=n;let s=(0,u.useRef)(null),{enabled:c=!0,initialCursor:l}=n;(0,u.useEffect)(()=>{if(!c){i(`idle`);return}let t=o.current,n=nl({transport:e,onEvents:e=>a.current(e),onState:e=>i(e),initialCursor:l,retryBaseMs:t.retryBaseMs,retryMaxMs:t.retryMaxMs,scheduler:t.scheduler,isOnline:t.isOnline});return s.current=n,n.start(),()=>{n.stop(),s.current=null}},[e,c,l]);let d=(0,u.useCallback)(()=>s.current?.retry(),[]);return{state:r,cursor:(0,u.useCallback)(()=>s.current?.cursor()??null,[]),retry:d}}function cl(e){let t=new Map;for(let n of e)t.set(n.id,n);return[...t.values()]}var ll={connect:()=>({close:()=>void 0})};function ul(e){let{enabled:t=!0,openMux:n,events:r,kinds:i,pollIntervalMs:a,initialCursor:o=null,retryBaseMs:s,retryMaxMs:c,scheduler:l,isOnline:d,onEvents:f}=e,p=(0,u.useRef)(f);p.current=f;let m=(0,u.useRef)(o),h=i?.join(`\0`)??``,g=(0,u.useMemo)(()=>n?ol({open:n,...i?{kinds:i}:{}}):null,[n,h]),_=(0,u.useMemo)(()=>{if(!r)return null;let e=rl({source:r,...a===void 0?{}:{intervalMs:a}});return{connect:(t,n)=>e.connect(m.current??t,n)}},[r,a]),v=(0,u.useCallback)(e=>{let t=[];for(let n of e)m.current!==null&&n.id<=m.current||(m.current=n.id,t.push(n));t.length&&p.current(t)},[]),y=g!==null||_!==null,b=sl(g??_??ll,v,{enabled:t&&y,initialCursor:o,retryBaseMs:s,retryMaxMs:c,scheduler:l,isOnline:d}),x=g!==null&&_!==null&&(b.state===`offline`||b.state===`reconnecting`),S=sl(_??ll,v,{enabled:t&&_!==null&&(g===null||x),initialCursor:o,retryBaseMs:s,retryMaxMs:c,scheduler:l,isOnline:d}),C=g!==null&&x&&_!==null,w=!t||!y?null:g===null||C?`polling`:`mux`,T=(0,u.useCallback)(()=>{C?S.retry():b.retry()},[C,S.retry,b.retry]),E=(0,u.useCallback)(()=>m.current,[]);return{state:C?S.state:b.state,source:w,cursor:E,retry:T}}var dl={display:`inline-flex`,alignItems:`center`,height:20,padding:`0 6px`,borderRadius:`var(--r-chip)`,fontSize:`var(--fs-micro)`,lineHeight:`var(--lh-micro)`,fontWeight:600,whiteSpace:`nowrap`},fl={muted:{background:`var(--surface-2)`,color:`var(--text-muted)`},accent:{background:`var(--accent-soft)`,color:`var(--accent-ink)`},success:{background:`var(--success-soft)`,color:`var(--success-ink)`},warning:{background:`var(--warning-soft)`,color:`var(--warning-ink)`},danger:{background:`var(--danger-soft)`,color:`var(--danger-ink)`}};function pl(e,t){if(t===null)return{label:`канал выкл`,title:`Realtime-канал не подключён`,style:{...dl,...fl.muted}};let n=t===`polling`?`поллинг`:`mux`;switch(e){case`connected`:return{label:t===`polling`?`live · поллинг`:`live`,title:`Realtime: `+n+` подключён`,style:{...dl,...fl.success}};case`connecting`:return{label:`подключение`,title:`Realtime: подключаемся (`+n+`)`,style:{...dl,...fl.accent}};case`reconnecting`:return{label:t===`polling`?`поллинг`:`переподключение`,title:`Realtime: связь потеряна, переподключаемся (`+n+`)`,style:{...dl,...fl.warning}};case`offline`:return{label:t===`polling`?`offline · поллинг`:`offline`,title:`Realtime: нет связи (`+n+`)`,style:{...dl,...fl.danger}};default:return{label:`канал выкл`,title:`Realtime-канал не запущен`,style:{...dl,...fl.muted}}}}var ml=5e3,hl=`
    .agents-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }
    .agents-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .agents-scroll { max-height: 420px; }
    .agents-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
    .agents-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
    .agents-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
    .agents-table tbody tr:last-child td { border-bottom: 0; }
    .agents-name { font-variant-numeric: tabular-nums; }
    .agents-arm { margin-left: 6px; padding: 1px 5px; border-radius: var(--r-chip); background: var(--accent-soft); color: var(--accent-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .agents-model { color: var(--text-muted); }
    .agents-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .agent-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
    .agent-status.is-running { background: var(--accent-soft); color: var(--accent-ink); }
    .agent-status.is-idle { background: var(--surface-2); color: var(--text-muted); }
    .agent-status.is-stale { background: var(--warning-soft); color: var(--warning-ink); }
    .agent-status.is-dead { background: var(--danger-soft); color: var(--danger-ink); }
    .agent-status.is-retired { background: var(--surface-2); color: var(--text-dim); }
    .agents-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }
    .agents-actions { display: flex; align-items: center; gap: 6px; }
    .agents-actions .btn { white-space: nowrap; }
    .agents-pending { margin-left: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .agents-action-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 10px; padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--r-card); background: var(--danger-soft); color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
    .agents-modal { width: 440px; max-width: calc(100vw - 32px); }
    .agents-retire-reason { min-height: 76px; resize: vertical; }
    .agents-retire-error { margin: 6px 0 0; color: var(--danger-ink); font-size: var(--fs-small); line-height: var(--lh-small); }
    .agents-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }
    `;function gl(e,t){return e.status===`ready`?{...e,data:e.data.map(e=>e.id===t.id?t:e)}:e}function _l(e){return e.agent!==null||e.kind.startsWith(`agent_`)||e.kind.startsWith(`spawn_`)}function vl(e,t,n){let[r,i]=(0,u.useState)(()=>$r()),[a,o]=(0,u.useState)(null),[s,c]=(0,u.useState)(!1),[l,d]=(0,u.useState)({}),[f,p]=(0,u.useState)(null),m=(0,u.useRef)(null),h=(0,u.useRef)(!0),g=(0,u.useRef)(!1),_=(0,u.useRef)({}),v=(0,u.useCallback)(async t=>{if(!g.current){g.current=!0,t?c(!0):i(e=>ii(e,{type:`start`}));try{let t=await e.list(m.current===null?{}:{cursor:m.current});if(!h.current||(m.current=t.cursor,o(t.cursor),Object.keys(_.current).length))return;let n=cl(t.agents);i(e=>ii(e,n.length?{type:`success`,data:n}:{type:`empty`}))}catch(e){if(!h.current)return;i(t=>ii(t,{type:`error`,error:e}))}finally{g.current=!1,h.current&&c(!1)}}},[e]),y=(0,u.useCallback)((e,t)=>{let n={..._.current};t?n[e]=t:delete n[e],_.current=n,d(n)},[]),b=(0,u.useCallback)(e=>{i(t=>gl(t,e))},[]),x=(0,u.useCallback)(async(e,t,n)=>{if(_.current[e.id])return null;p(null),y(e.id,t),b(t===`retire`?{...e,status:`retired`,cardId:null}:e);try{return b(await n()),null}catch(t){return b(e),Nn(t)}finally{y(e.id,null)}},[b,y]),S=(0,u.useCallback)(async t=>{let n=e.actions;if(!n)return;let r=await x(t,`ping`,()=>n.pingAgent(t.id));r&&p(Pn(r))},[e,x]),C=(0,u.useCallback)((t,n)=>{let r=e.actions;return r?x(t,`retire`,()=>r.retireAgent(t.id,n)):Promise.resolve(null)},[e,x]);(0,u.useEffect)(()=>(h.current=!0,v(!1),()=>{h.current=!1}),[v]);let w=(0,u.useCallback)(e=>{e.some(_l)&&v(!0)},[v]),T=ul({...n??{},enabled:!!n,onEvents:w}),E=T.state===`connected`,D=Object.keys(l).length;return(0,u.useEffect)(()=>{if(t<=0||E||D>0)return;let e=window.setInterval(()=>{v(!0)},t);return()=>window.clearInterval(e)},[v,t,E,D]),{state:r,cursor:a,refreshing:s,channel:T,reload:()=>{v(!1)},pending:l,actionError:f,dismissActionError:()=>p(null),ping:S,retire:C}}function yl(e){let t={running:0,idle:0,stale:0,dead:0,retired:0};for(let n of e)t[n.status]+=1;return t}function bl({agent:e,pending:t}){return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`span`,{className:`agent-status is-`+e.status,children:Vc[e.status]}),t===`ping`?(0,d.jsx)(`span`,{className:`agents-pending`,"aria-live":`polite`,children:`пинг…`}):null]})}function xl({agents:e,pending:t,actions:n,onPing:r,onRetire:i}){return(0,d.jsx)(`div`,{className:`table-scroll agents-scroll`,children:(0,d.jsxs)(`table`,{className:`agents-table`,"aria-label":`Агенты`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`агент`}),(0,d.jsx)(`th`,{scope:`col`,children:`статус`}),(0,d.jsx)(`th`,{scope:`col`,children:`карточка`}),(0,d.jsx)(`th`,{scope:`col`,children:`модель`}),(0,d.jsx)(`th`,{scope:`col`,children:`последний контакт`}),n?(0,d.jsx)(`th`,{scope:`col`,children:`действия`}):null]})}),(0,d.jsx)(`tbody`,{children:e.map(e=>(0,d.jsxs)(`tr`,{children:[(0,d.jsxs)(`td`,{className:`mono agents-name`,children:[e.id,e.arm===null?null:(0,d.jsxs)(`span`,{className:`agents-arm`,children:[`arm `,e.arm]})]}),(0,d.jsx)(`td`,{children:(0,d.jsx)(bl,{agent:e,pending:t[e.id]})}),(0,d.jsx)(`td`,{className:`mono`,children:e.cardId??`—`}),(0,d.jsx)(`td`,{className:`agents-model`,children:e.model??`—`}),(0,d.jsx)(`td`,{children:(0,d.jsx)(`time`,{dateTime:e.lastContactAt??void 0,title:e.lastContactAt??`контакта не было`,children:Uc(e.lastContactAt)})}),n?(0,d.jsx)(`td`,{className:`agents-actions`,children:e.status===`retired`?null:(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>r(e),disabled:!!t[e.id],"aria-busy":t[e.id]===`ping`,children:t[e.id]===`ping`?`Пинг…`:`Пинг`}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>i(e),disabled:!!t[e.id],children:`Ретайр`})]})}):null]},e.id))})]})})}function Sl({agent:e,onClose:t,onSubmit:n}){let[r,i]=(0,u.useState)(``),[a,o]=(0,u.useState)(null),[s,c]=(0,u.useState)(!1);(0,u.useEffect)(()=>{let e=e=>{e.key===`Escape`&&!s&&t()};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[s,t]);async function l(){let e=r.trim();if(!e){o(`Причина обязательна: без неё агент не выводится`);return}c(!0),o(null);let i=await n(e);c(!1),i?o(Pn(i)):t()}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:()=>{s||t()}}),(0,d.jsxs)(`div`,{className:`modal agents-modal`,role:`alertdialog`,"aria-modal":`true`,"aria-labelledby":`agents-retire-title`,children:[(0,d.jsx)(`div`,{className:`modal-head`,children:(0,d.jsx)(`h1`,{className:`modal-title`,id:`agents-retire-title`,children:`Вывести агента`})}),(0,d.jsxs)(`div`,{className:`modal-body`,children:[(0,d.jsxs)(`p`,{children:[`Агент `,(0,d.jsx)(`span`,{className:`mono`,children:e.id}),` получит статус «выведен»: строка останется в пуле, а действия станут недоступны.`]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`agents-retire-reason`,children:`Причина`}),(0,d.jsx)(`textarea`,{className:`input agents-retire-reason`,id:`agents-retire-reason`,value:r,placeholder:`Например: слот освобождён, модель больше не в пуле`,onChange:e=>{i(e.target.value),a&&o(null)},disabled:s,autoFocus:!0})]}),a?(0,d.jsx)(`p`,{className:`agents-retire-error`,role:`alert`,children:a}):null]}),(0,d.jsx)(`div`,{className:`modal-foot`,children:(0,d.jsxs)(`div`,{className:`agents-modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:t,disabled:s,children:`Отмена`}),(0,d.jsx)(`button`,{className:`btn btn-danger`,type:`button`,onClick:()=>{l()},disabled:s,"aria-busy":s,children:s?`Ретайр…`:`Ретайр`})]})})]})]})}function Cl({api:e,refreshMs:t=ml,realtime:n}={}){let r=(0,u.useMemo)(()=>e??Yc(),[e]),{state:i,cursor:a,refreshing:o,channel:s,reload:c,pending:l,actionError:f,dismissActionError:p,ping:m,retire:h}=vl(r,t,n),[g,_]=(0,u.useState)(`all`),[v,y]=(0,u.useState)(null),b=pl(s.state,s.source),x=i.status===`ready`?i.data.length+` агентов`:i.status===`empty`?`0 агентов`:`…`,S=t>0?`каждые `+Math.round(t/1e3)+` с`:`вручную`;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`04-metrics`}),(0,d.jsx)(`style`,{children:hl}),(0,d.jsx)(`section`,{className:`surface-panel`,"aria-label":`Агенты`,children:(0,d.jsxs)(`div`,{className:`dash`,children:[(0,d.jsxs)(`div`,{className:`dash-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h1`,{children:`Агенты`}),(0,d.jsxs)(`p`,{className:`dash-sub`,children:[`live-статус пула · `,x,` · обновление `,S,a===null?``:` · курсор `+a]})]}),(0,d.jsxs)(`div`,{className:`agents-toolbar`,style:{margin:0},children:[(0,d.jsx)(`span`,{role:`status`,"aria-live":`polite`,title:b.title,style:b.style,children:b.label}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:c,disabled:o,"aria-busy":o,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]})]}),(0,d.jsx)(mi,{state:i,onRetry:c,skeleton:`table`,empty:{title:`Агентов нет`,text:`Пул пуст - агент появится после старта спавна.`},children:e=>{let t=yl(e),n=g===`all`?e:e.filter(e=>e.status===g);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`agents-toolbar`,children:(0,d.jsxs)(`div`,{className:`seg`,role:`group`,"aria-label":`Фильтр по статусу`,children:[(0,d.jsxs)(`button`,{type:`button`,className:g===`all`?`is-active`:void 0,"aria-pressed":g===`all`,onClick:()=>_(`all`),children:[`все `,(0,d.jsx)(`span`,{className:`agents-count`,children:e.length})]}),Bc.map(e=>(0,d.jsxs)(`button`,{type:`button`,className:g===e?`is-active`:void 0,"aria-pressed":g===e,onClick:()=>_(e),children:[Vc[e],` `,(0,d.jsx)(`span`,{className:`agents-count`,children:t[e]})]},e))]})}),f?(0,d.jsxs)(`div`,{className:`agents-action-error`,role:`alert`,children:[(0,d.jsx)(`span`,{children:f}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:p,children:`Понятно`})]}):null,n.length?(0,d.jsx)(xl,{agents:n,pending:l,actions:r.actions,onPing:e=>{m(e)},onRetire:y}):(0,d.jsxs)(`div`,{className:`agents-filter-empty`,role:`status`,children:[(0,d.jsx)(`p`,{className:`feed-hint`,children:g===`all`?`Агентов нет`:`Нет агентов со статусом «`+Vc[g]+`»`}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>_(`all`),children:`Сбросить фильтр`})]})]})}})]})}),v?(0,d.jsx)(Sl,{agent:v,onClose:()=>y(null),onSubmit:e=>h(v,e)}):null]})}var wl=[{no:1,key:`stages.required`,variants:`обязательно / нет`,metric:`доля итераций с первого раза`,rule:`≥10 п.п.`,direction:`up`},{no:2,key:`agents.maxSessionMinutes`,variants:`60 / 45`,metric:`total_min, падения`,rule:`медиана −10% при 95% CI`,direction:`down`},{no:3,key:`review.wipLimit`,variants:`3 / 1`,metric:`queue Review, MTTR`,rule:`−20% queue`,direction:`down`},{no:4,key:`slice.maxFiles`,variants:`5 / 3`,metric:`implement_min, rounds`,rule:`меньше rounds`,direction:`down`},{no:5,key:`retry.backoff`,variants:`10/30/60 / 30/60/120`,metric:`восстановление провайдера`,rule:`меньше провалов`,direction:`down`},{no:6,key:`brief.injectLimit`,variants:`номера H / с текстом`,metric:`повторные нарушения`,rule:`−50% повторов`,direction:`down`},{no:7,key:`integrate.preCheck`,variants:`авто-список файлов / ручной`,metric:`integrate_refusal`,rule:`0 отказов по файлам`,direction:`down`},{no:8,key:`worktree.syncBeforeCommit`,variants:`да / нет`,metric:`ложные красные guard`,rule:`−80%`,direction:`down`},{no:9,key:`release.pushBy`,variants:`owner / auto`,metric:`готовность→пуш`,rule:`−50% времени`,direction:`down`},{no:10,key:`pool.maxWorkers`,variants:`1 / 3 на модель`,metric:`throughput, токены/карточка`,rule:`больше без роста токенов`,direction:`up`},{no:11,key:`agent.reuse`,variants:`переиспользовать / новый`,metric:`total_min, качество`,rule:`дешевле без падения`,direction:`down`},{no:12,key:`done.limit`,variants:`15 / 10`,metric:`откаты, потери`,rule:`0 откатов`,direction:`down`}];function Tl(e){return wl.find(t=>t.key===e)}function El(e){let[t,n]=e.variants.split(` / `);return{A:t??`текущее`,B:n??`вариант`}}var Dl=[`running`,`adopted`,`reverted`,`extended`,`set_aside`],Ol=[`adopt`,`revert`,`extend`,`set_aside`],kl={running:`идёт`,adopted:`принят`,reverted:`откачен`,extended:`продолжаем`,set_aside:`отложен`},Al={adopt:`adopt`,revert:`revert`,extend:`extend`,set_aside:`set-aside`};function jl(e){return typeof e==`string`&&Dl.includes(e)}function Ml(e){return typeof e==`string`&&Ol.includes(e)}function Nl(e){return e.windowCards>0?e.red/e.windowCards*100:0}function Pl(e){return Nl(e)>e.thresholdPct}function Fl(e){return Math.max(0,Math.min(100,e))}function Il(e){let{decisionRule:t,evaluation:n}=e,r=Math.min(n?.nA??0,n?.nB??0),i=Math.min(n?.eventsA??0,n?.eventsB??0);return{cards:r,events:i,cardsPct:t.nStopCards>0?Fl(r/t.nStopCards*100):100,eventsPct:t.nStopEvents>0?Fl(i/t.nStopEvents*100):100,reached:t.nStopCards>0&&r>=t.nStopCards||t.nStopEvents>0&&i>=t.nStopEvents}}var Ll=`−`;function Rl(e){if(e===null||!Number.isFinite(e))return`—`;let t=Math.round(e);return(t<0?Ll:t>0?`+`:``)+Math.abs(t)+`%`}function zl(e){return e?`CI [`+Rl(e[0])+`, `+Rl(e[1])+`]`:`CI [—, —]`}function Bl(e){let t=/^(\d{4})-(\d{2})-(\d{2})/.exec(e);return t?t[3]+`.`+t[2]:`—`}var Vl=[`t_code`,`t_review`,`error`,`flow_efficiency`],Hl={t_code:`t_code`,t_review:`t_review`,error:`ошибка`,flow_efficiency:`flow efficiency`},Ul={painWeights:{t_code:1,t_review:.6,error:.8,flow_efficiency:.4},maxConcurrent:2,nStopCards:15,nStopEvents:50,killCriterionPct:40,calibrationWindowCards:20,errorBudgetThresholdPct:20};function Wl(e){let t={},n=!1;for(let r of Vl){let i=e.painWeights[r];!Number.isFinite(i)||i<0?t[`painWeights.${r}`]=`Вес - число от 0`:i>0&&(n=!0)}return n||(t[`painWeights.t_code`]=`Хотя бы один вес больше нуля`),(!Number.isInteger(e.maxConcurrent)||e.maxConcurrent<1||e.maxConcurrent>10)&&(t.maxConcurrent=`Целое от 1 до 10`),!Number.isInteger(e.nStopCards)||e.nStopCards<1?t.nStopCards=`Целое ≥ 1`:e.nStopCards<15&&(!Number.isInteger(e.nStopEvents)||e.nStopEvents<50)&&(t.nStopCards=`§15.3: не меньше 15 карточек или 50 событий на руку`),(!Number.isInteger(e.nStopEvents)||e.nStopEvents<1)&&(t.nStopEvents=`Целое ≥ 1`),(!Number.isFinite(e.killCriterionPct)||e.killCriterionPct<0||e.killCriterionPct>100)&&(t.killCriterionPct=`Процент от 0 до 100`),(!Number.isInteger(e.calibrationWindowCards)||e.calibrationWindowCards<1)&&(t.calibrationWindowCards=`Целое ≥ 1`),(!Number.isFinite(e.errorBudgetThresholdPct)||e.errorBudgetThresholdPct<0||e.errorBudgetThresholdPct>100)&&(t.errorBudgetThresholdPct=`Процент от 0 до 100`),t}function Gl(e){return Object.keys(e).length>0}function Kl(e,t){return e.maxConcurrent===t.maxConcurrent&&e.nStopCards===t.nStopCards&&e.nStopEvents===t.nStopEvents&&e.killCriterionPct===t.killCriterionPct&&e.calibrationWindowCards===t.calibrationWindowCards&&e.errorBudgetThresholdPct===t.errorBudgetThresholdPct&&Vl.every(n=>e.painWeights[n]===t.painWeights[n])}function ql(e){if(e.ok)return e;throw H(e)}function Jl(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Z(e,t){return typeof e==`number`&&Number.isFinite(e)?e:t}function Yl(e){return typeof e==`number`&&Number.isFinite(e)?e:null}function Xl(e){return typeof e==`string`&&e?e:null}function Zl(e){if(!Jl(e))throw U(`Эксперимент - не объект`);let{id:t,ruleId:n,status:r}=e;if(typeof t!=`string`||!t)throw U(`У эксперимента нет id`);if(typeof n!=`string`||!n)throw U(`У эксперимента `+t+` нет ruleId`);if(!jl(r))throw U(`У эксперимента `+t+` неизвестный статус`);let i=Jl(e.decisionRule)?e.decisionRule:{},a=Jl(i.armValues)?i.armValues:{},o=Jl(e.evaluation)?e.evaluation:null,s=o&&Array.isArray(o.ciPct)?o.ciPct:[];return{id:t,ruleId:n,flagKey:typeof e.flagKey==`string`?e.flagKey:n,status:r,startedAt:typeof e.startedAt==`string`?e.startedAt:``,endedAt:Xl(e.endedAt),decisionRule:{metric:typeof i.metric==`string`?i.metric:n,direction:i.direction===`down`?`down`:`up`,thresholdPct:Z(i.thresholdPct,0),nStopCards:Z(i.nStopCards,15),nStopEvents:Z(i.nStopEvents,50),armValues:{A:a.A??null,B:a.B??null},owner:typeof i.owner==`string`?i.owner:`lead`},evaluation:o?{effectPct:Yl(o.effectPct),ciPct:[Yl(s[0]),Yl(s[1])],pPositive:Yl(o.pPositive),nA:Z(o.nA,0),nB:Z(o.nB,0),eventsA:Z(o.eventsA,0),eventsB:Z(o.eventsB,0)}:null,decision:Ml(e.decision)?e.decision:null,decisionReason:Xl(e.decisionReason),stopReason:Xl(e.stopReason)}}function Ql(e){let t=Jl(e)?e:{};return{red:Z(t.red,0),windowCards:Z(t.windowCards,0),thresholdPct:Z(t.thresholdPct,Ul.errorBudgetThresholdPct)}}var $l=[`start`,`stop`,`decision`,`settings`];function eu(e){if(!Jl(e)||typeof e.id!=`number`||typeof e.text!=`string`)throw U(`Запись журнала экспериментов битая`);let t=e.kind,n=e.actor;return{id:e.id,at:typeof e.at==`string`?e.at:``,expId:Xl(e.expId),kind:typeof t==`string`&&$l.includes(t)?t:`settings`,actor:n===`user`||n===`lead`?n:`system`,text:e.text}}function tu(e){if(!Jl(e))throw U(`Настройки экспериментов - не объект`);let t=Jl(e.painWeights)?e.painWeights:{},n={};for(let e of Vl)n[e]=Z(t[e],Ul.painWeights[e]);return{painWeights:n,maxConcurrent:Z(e.maxConcurrent,Ul.maxConcurrent),nStopCards:Z(e.nStopCards,Ul.nStopCards),nStopEvents:Z(e.nStopEvents,Ul.nStopEvents),killCriterionPct:Z(e.killCriterionPct,Ul.killCriterionPct),calibrationWindowCards:Z(e.calibrationWindowCards,Ul.calibrationWindowCards),errorBudgetThresholdPct:Z(e.errorBudgetThresholdPct,Ul.errorBudgetThresholdPct)}}function nu(e=lu()){let t=(t,n)=>e.call(t,n);return{async overview(){let e=ql(await t(`experiment_list`,{}));if(!Array.isArray(e.experiments))throw U(`Ответ experiment_list без списка экспериментов`);let n=Array.isArray(e.history)?e.history.map(eu):[];return{experiments:e.experiments.map(Zl),history:n,errorBudget:Ql(e.errorBudget)}},async settings(){return tu(ql(await t(`experiment_settings_show`,{})).settings)},async start(e){return Zl(ql(await t(`experiment_start`,e)).experiment)},async stop(e){return Zl(ql(await t(`experiment_stop`,e)).experiment)},async history(e){let n=ql(await t(`experiment_history`,e?{expId:e}:{}));if(!Array.isArray(n.entries))throw U(`Ответ experiment_history без записей`);return n.entries.map(eu)},async saveSettings(e){return tu(ql(await t(`experiment_settings_change`,{settings:e})).settings)}}}var ru=[{id:`exp17`,ruleId:`agents.maxSessionMinutes`,flagKey:`agents.maxSessionMinutes`,status:`running`,startedAt:`2026-12-12T09:00:00Z`,endedAt:null,decisionRule:{metric:`total_min, падения`,direction:`down`,thresholdPct:10,nStopCards:15,nStopEvents:50,armValues:{A:`60`,B:`45`},owner:`lead`},evaluation:{effectPct:-24,ciPct:[-41,-6],pPositive:.97,nA:6,nB:7,eventsA:22,eventsB:24},decision:null,decisionReason:null,stopReason:null},{id:`exp18`,ruleId:`review.wipLimit`,flagKey:`review.wipLimit`,status:`running`,startedAt:`2026-12-15T10:00:00Z`,endedAt:null,decisionRule:{metric:`queue Review, MTTR`,direction:`down`,thresholdPct:20,nStopCards:15,nStopEvents:50,armValues:{A:`3`,B:`1`},owner:`lead`},evaluation:{effectPct:-8,ciPct:[-19,4],pPositive:.71,nA:5,nB:6,eventsA:19,eventsB:21},decision:null,decisionReason:null,stopReason:null},{id:`exp15`,ruleId:`brief.injectLimit`,flagKey:`brief.injectLimit`,status:`adopted`,startedAt:`2026-12-04T12:00:00Z`,endedAt:`2026-12-14T18:00:00Z`,decisionRule:{metric:`повторные нарушения`,direction:`down`,thresholdPct:10,nStopCards:15,nStopEvents:50,armValues:{A:`номера H`,B:`с текстом`},owner:`lead`},evaluation:{effectPct:-6,ciPct:[-12,-1],pPositive:.99,nA:15,nB:16,eventsA:51,eventsB:52},decision:`adopt`,decisionReason:`CI не пересекает 0 в нужную сторону, порог достигнут`,stopReason:null},{id:`exp12`,ruleId:`review.wipLimit`,flagKey:`review.wipLimit`,status:`reverted`,startedAt:`2026-12-01T09:00:00Z`,endedAt:`2026-12-12T15:00:00Z`,decisionRule:{metric:`queue Review, MTTR`,direction:`down`,thresholdPct:20,nStopCards:15,nStopEvents:50,armValues:{A:`3`,B:`1`},owner:`lead`},evaluation:{effectPct:3,ciPct:[-4,10],pPositive:.42,nA:15,nB:15,eventsA:48,eventsB:49},decision:`revert`,decisionReason:`CI пересекает 0`,stopReason:null}],iu=[{id:4,at:`2026-12-15T10:00:00Z`,expId:`exp18`,kind:`start`,actor:`lead`,text:`Эксперимент exp18 запущен: review.wipLimit`},{id:3,at:`2026-12-14T18:00:00Z`,expId:`exp15`,kind:`decision`,actor:`lead`,text:`exp15: принят (adopt) - эффект −6% CI [−12%, −1%]`},{id:2,at:`2026-12-12T15:00:00Z`,expId:`exp12`,kind:`decision`,actor:`lead`,text:`exp12: откачен (revert) - CI пересекает 0`},{id:1,at:`2026-12-12T09:00:00Z`,expId:`exp17`,kind:`start`,actor:`lead`,text:`Эксперимент exp17 запущен: agents.maxSessionMinutes`}];function au(){return{experiments:JSON.parse(JSON.stringify(ru)),settings:{...Ul,painWeights:{...Ul.painWeights}},history:JSON.parse(JSON.stringify(iu)),errorBudget:{red:5,windowCards:20},nextId:19,nextHistoryId:5}}function ou(e){return JSON.parse(JSON.stringify(e))}function su(e={}){return{ok:!0,...e}}function cu(e,t,n){let r={ok:!1,code:e,message:t};return n&&(r.hint=n),r}function lu(e={}){let t=e.now??(()=>new Date().toISOString()),n={...au(),...e.seed??{}},r=JSON.parse(JSON.stringify(n)),i=new Map,a=[];function o(e){r.history.unshift({id:r.nextHistoryId++,at:t(),...e})}function s(e){return r.experiments.find(t=>t.id===e)}let c={experiment_list:()=>su({experiments:ou(r.experiments),history:ou(r.history),errorBudget:ou({red:r.errorBudget.red,windowCards:r.errorBudget.windowCards,thresholdPct:r.settings.errorBudgetThresholdPct})}),experiment_start:e=>{let n=typeof e.ruleId==`string`?e.ruleId:``,i=Tl(n);if(!i)return cu(`VALIDATION`,`Рычаг `+(n||`—`)+` не из §15.3`,`Выбери рычаг из списка: `+wl.map(e=>e.key).slice(0,4).join(`, `)+`, …`);let a=r.experiments.filter(e=>e.status===`running`);if(a.length>=r.settings.maxConcurrent)return cu(`CONFLICT`,`Лимит одновременных экспериментов: `+r.settings.maxConcurrent,`Останови один из идущих экспериментов`);if(a.some(e=>e.ruleId===i.key))return cu(`CONFLICT`,`По рычагу `+i.key+` уже идёт эксперимент`,`Останови его, чтобы запустить заново`);let s={id:`exp`+r.nextId++,ruleId:i.key,flagKey:i.key,status:`running`,startedAt:t(),endedAt:null,decisionRule:{metric:i.metric,direction:i.direction,thresholdPct:10,nStopCards:r.settings.nStopCards,nStopEvents:r.settings.nStopEvents,armValues:El(i),owner:`lead`},evaluation:null,decision:null,decisionReason:null,stopReason:null};return r.experiments.unshift(s),o({expId:s.id,kind:`start`,actor:`lead`,text:`Эксперимент `+s.id+` запущен: `+i.key}),su({experiment:ou(s),message:`Эксперимент `+s.id+` запущен: рука B на половине карточек`})},experiment_stop:e=>{let n=s(e.id);if(!n)return cu(`NOT_FOUND`,`Эксперимент `+e.id+` не найден`,`experiment_list покажет известные эксперименты`);if(n.status!==`running`)return cu(`CONFLICT`,`Эксперимент `+e.id+` уже завершён`,`Статус: `+kl[n.status]);let r=typeof e.reason==`string`?e.reason.trim():``;return r?(n.status=`reverted`,n.decision=`revert`,n.decisionReason=`остановлен вручную: `+r,n.stopReason=r,n.endedAt=t(),o({expId:n.id,kind:`stop`,actor:`user`,text:n.id+`: остановлен - `+r}),su({experiment:ou(n),message:`Эксперимент `+n.id+` остановлен`})):cu(`VALIDATION`,`Причина остановки обязательна`,`Опиши, почему останавливаем: это попадёт в журнал`)},experiment_history:e=>su({entries:ou(r.history.filter(t=>!e.expId||t.expId===e.expId).sort((e,t)=>t.id-e.id))}),experiment_settings_show:()=>su({settings:ou(r.settings)}),experiment_settings_change:e=>{let t=tu(e.settings),n=Wl(t);if(Gl(n)){let e=Object.entries(n)[0];return cu(`VALIDATION`,`Настройки экспериментов невалидны: `+(e?.[1]??`проверь поля`),`Поле `+(e?.[0]??``))}return r.settings=t,o({expId:null,kind:`settings`,actor:`user`,text:`Настройки экспериментов сохранены`}),su({settings:ou(r.settings),message:`Сохранено`})}};return{call:async(e,t)=>{a.push({name:e,args:t});let n=i.get(e)?.shift();if(n)throw n;return c[e](t)},calls(){return a},failNext(e,t){let n=i.get(e)??[];n.push(t),i.set(e,n)},snapshot(){return JSON.parse(JSON.stringify(r))}}}function uu(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}var du={adopt:`принят`,revert:`откачен`,extend:`продлён`,set_aside:`отложен`},fu=e=>Math.round(e*100)/100;function pu(e){let t=0,n=0,r=0,i=0,a=0;for(let o of e)o.decision===`adopt`?(t+=1,o.effectPct!==null&&Number.isFinite(o.effectPct)&&(i+=o.effectPct,a+=1)):o.decision===`revert`?n+=1:o.decision===`extend`&&o.stoppedAt!==null&&(r+=1);return{adopted:t,reverted:n,extended:r,avgEffect:a?fu(i/a):null}}function mu(e){if(e.ok)return e;throw H(e)}function hu(e){return typeof e==`number`&&Number.isFinite(e)?e:null}function gu(e){if(e==null)return null;let t=Array.isArray(e)?e:[],[n,r]=t;if(t.length!==2||typeof n!=`number`||!Number.isFinite(n)||typeof r!=`number`||!Number.isFinite(r))throw U(`ci строки журнала - [low, high] из двух чисел или null`);return[n,r]}function _u(e){if(!uu(e))throw U(`Строка журнала экспериментов - не объект`);let{id:t,ruleId:n,decision:r}=e;if(typeof t!=`string`||!t)throw U(`У строки журнала нет id`);if(typeof n!=`string`||!n)throw U(`У строки `+t+` нет ruleId`);if(!Ml(r))throw U(`У строки `+t+` неизвестное решение`);return{id:t,ruleId:n,decision:r,effectPct:hu(e.effectPct),ci:gu(e.ci),nCards:hu(e.nCards)??0,stoppedAt:typeof e.stoppedAt==`string`&&e.stoppedAt?e.stoppedAt:null}}function vu(e){return{adopted:hu(e.adopted)??0,reverted:hu(e.reverted)??0,extended:hu(e.extended)??0,avgEffect:hu(e.avgEffect)}}function yu(e=Cu()){return{async report(){let t=mu(await e.call(`experiment_report`,{}));if(!Array.isArray(t.records))throw U(`Ответ experiment_report без строк журнала`);let n=t.records.map(_u);return{records:n,summary:t.summary!==void 0&&uu(t.summary)?vu(t.summary):pu(n)}}}}var bu=[{id:`exp21`,ruleId:`done.limit`,decision:`set_aside`,effectPct:-2,ci:[-7,4],nCards:20,stoppedAt:`2026-12-17T09:00:00Z`},{id:`exp20`,ruleId:`pool.maxWorkers`,decision:`adopt`,effectPct:4,ci:[-2,9],nCards:18,stoppedAt:`2026-12-16T11:00:00Z`},{id:`exp15`,ruleId:`brief.injectLimit`,decision:`adopt`,effectPct:-6,ci:[-12,-1],nCards:15,stoppedAt:`2026-12-14T18:00:00Z`},{id:`exp22`,ruleId:`integrate.preCheck`,decision:`extend`,effectPct:1,ci:[-3,5],nCards:10,stoppedAt:`2026-12-13T12:00:00Z`},{id:`exp12`,ruleId:`review.wipLimit`,decision:`revert`,effectPct:3,ci:[-4,10],nCards:15,stoppedAt:`2026-12-12T15:00:00Z`},{id:`exp18`,ruleId:`review.wipLimit`,decision:`extend`,effectPct:-8,ci:[-19,4],nCards:12,stoppedAt:null}];function xu(e){return JSON.parse(JSON.stringify(e))}function Su(e){return JSON.parse(JSON.stringify(e))}function Cu(e={}){let t=xu(e.seed?.records??bu),n=[],r=[];return{async call(e,i){r.push({name:e,args:i});let a=n.shift();if(a)throw a;return{ok:!0,records:Su(t),summary:Su(pu(t))}},calls:()=>r,failNext:e=>{n.push(e)},snapshot:()=>xu(t)}}var wu=`
    .exp-head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .exp-start { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto; align-items: end; gap: 12px; margin-top: 12px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
    .exp-card-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .exp-stop { display: flex; align-items: end; gap: 8px; margin-top: 8px; }
    .exp-stop .field { flex: 1; }
    .exp-progress { display: grid; gap: 4px; margin-top: 8px; }
    .exp-progress-row { display: flex; justify-content: space-between; gap: 8px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-variant-numeric: tabular-nums; }
    .exp-progress .exp-bar { margin: 0; }
    .exp-history { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 0; }
    .exp-history li { display: grid; grid-template-columns: 64px 72px minmax(0, 1fr) auto; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid var(--border); font-size: var(--fs-small); line-height: var(--lh-small); }
    .exp-history li:first-child { border-top: 0; }
    .exp-history time, .exp-history .exp-history-kind { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
    .exp-history .exp-history-kind { text-transform: uppercase; }
    .exp-history .exp-history-actor { color: var(--text-muted); font-size: var(--fs-micro); }
    .exp-settings { display: block; }
    .exp-settings-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 16px; }
    .exp-settings-actions .modal-hint { margin-right: auto; }
    .exp-field-error { margin-top: 2px; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .exp-save-error { margin-top: 8px; }
    .exp-history-card { gap: 10px; }
    .exp-history-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap; }
    .exp-history-head h3 { color: var(--text); font-size: var(--fs-body); line-height: var(--lh-body); font-weight: 600; }
    .exp-history-kpi { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .exp-history-kpi strong { color: var(--success-ink); font-size: var(--fs-h2); line-height: var(--lh-h2); font-weight: 600; font-variant-numeric: tabular-nums; }
    .exp-history-kpi .exp-meta { margin: 0; }
    .exp-history-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 2px 0 8px; }
    .exp-history-toolbar .field-label { margin: 0; }
    .exp-history-toolbar .select-wrap { min-width: 180px; }
    .exp-history-count { color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .exp-history-table-wrap { overflow-x: auto; }
    .exp-history-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
    .exp-history-table th { padding: 0 8px 6px 0; border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 500; text-align: left; white-space: nowrap; }
    .exp-history-table td { padding: 7px 8px 7px 0; border-bottom: 1px solid var(--border); vertical-align: middle; }
    .exp-history-table tbody tr:last-child td { border-bottom: 0; }
    .exp-history-table .exp-rule { color: var(--text-muted); font-family: var(--font-mono); font-size: var(--fs-micro); }
    .exp-history-table .exp-num { text-align: right; font-variant-numeric: tabular-nums; }
    .exp-history-table .exp-date { color: var(--text-muted); font-size: var(--fs-micro); white-space: nowrap; }
    .exp-history-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
    .exp-history-chip.is-adopt { background: var(--success-soft); color: var(--success-ink); }
    .exp-history-chip.is-revert { background: var(--danger-soft); color: var(--danger-ink); }
    .exp-history-chip.is-extend { background: var(--accent-soft); color: var(--accent-ink); }
    @media (max-width: 900px) { .exp-start { grid-template-columns: 1fr; } }
    `;function Tu(e){return e.expId!==null||e.kind.startsWith(`experiment_`)}function Eu(e){return e===null?`нет данных`:Rl(e)}function Du(e){if(e.status===`running`)return``;if(e.status===`adopted`){let t=e.evaluation;return`${Rl(t?.effectPct??null)} ${zl(t?.ciPct)} · решение ${Al[e.decision??`adopt`]}`}return`причина: `+(e.decisionReason??e.stopReason??`нет данных`)}function Ou({busy:e,onStart:t,onCancel:n}){let[r,i]=(0,u.useState)(wl[0].key),[a,o]=(0,u.useState)(``),s=Tl(r);function c(e){e.preventDefault(),t(r,a.trim())}return(0,d.jsxs)(`form`,{className:`exp-start`,onSubmit:c,"aria-label":`Запустить эксперимент`,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`exp-lever`,children:`Рычаг`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsx)(`select`,{className:`select`,id:`exp-lever`,value:r,onChange:e=>i(e.target.value),children:wl.map(e=>(0,d.jsxs)(`option`,{value:e.key,children:[e.no,`. `,e.key,` · `,e.metric]},e.key))}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]})]}),(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`exp-note`,children:`Заметка`}),(0,d.jsx)(`input`,{className:`input`,id:`exp-note`,value:a,onChange:e=>o(e.target.value),placeholder:`что меняем и зачем`})]}),(0,d.jsxs)(`div`,{className:`exp-card-actions`,style:{marginTop:0},children:[(0,d.jsxs)(`button`,{className:`btn btn-primary btn-sm`,type:`submit`,disabled:e,children:[(0,d.jsx)(`i`,{className:`i i-play`,"aria-hidden":`true`}),`Запустить`]}),(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:n,children:`Отмена`})]}),s?(0,d.jsxs)(`p`,{className:`exp-meta`,style:{gridColumn:`1 / -1`},children:[`правило: `,s.rule,` · варианты: `,s.variants]}):null]})}function ku({experiment:e,busy:t,onStop:n,onCancel:r}){let[i,a]=(0,u.useState)(``);function o(t){t.preventDefault(),n(e.id,i.trim())}return(0,d.jsxs)(`form`,{className:`exp-stop`,onSubmit:o,"aria-label":`Остановить `+e.id,children:[(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`stop-`+e.id,children:`Причина остановки`}),(0,d.jsx)(`input`,{className:`input`,id:`stop-`+e.id,value:i,onChange:e=>a(e.target.value),placeholder:`почему останавливаем - попадёт в журнал`})]}),(0,d.jsx)(`button`,{className:`btn btn-danger btn-sm`,type:`submit`,disabled:t||!i.trim(),children:`Остановить эксперимент`}),(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:r,children:`Отмена`})]})}function Au({experiment:e,busy:t,onStop:n}){let[r,i]=(0,u.useState)(!1),a=Il(e),o=Tl(e.ruleId);return(0,d.jsxs)(`article`,{className:`metric-card exp-card`,"aria-label":`Эксперимент `+e.id+`: `+e.ruleId,children:[(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:e.ruleId}),(0,d.jsx)(`span`,{className:`exp-status is-running`,children:kl[e.status]})]}),(0,d.jsxs)(`p`,{className:`exp-meta`,children:[o?.metric??e.decisionRule.metric,` · n_stop `,e.decisionRule.nStopCards,` карточек / `,e.decisionRule.nStopEvents,` событий`]}),(0,d.jsxs)(`div`,{className:`exp-arms`,children:[(0,d.jsxs)(`span`,{className:`exp-arm`,children:[`A `,(0,d.jsx)(`strong`,{children:e.evaluation?.nA??0})]}),(0,d.jsxs)(`span`,{className:`exp-arm`,children:[`B `,(0,d.jsx)(`strong`,{children:e.evaluation?.nB??0})]})]}),(0,d.jsxs)(`div`,{className:`exp-effect`,children:[(0,d.jsx)(`span`,{className:`exp-effect-value`,children:Eu(e.evaluation?.effectPct??null)}),(0,d.jsx)(`span`,{className:`exp-ci`,children:zl(e.evaluation?.ciPct)})]}),(0,d.jsxs)(`div`,{className:`exp-progress`,"aria-label":`Прогресс до n_stop: `+e.id,children:[(0,d.jsxs)(`div`,{className:`exp-progress-row`,children:[(0,d.jsxs)(`span`,{children:[`карточки `,a.cards,`/`,e.decisionRule.nStopCards]}),(0,d.jsxs)(`span`,{children:[Math.round(a.cardsPct),`%`]})]}),(0,d.jsx)(`div`,{className:`exp-bar`,role:`progressbar`,"aria-valuemin":0,"aria-valuemax":100,"aria-valuenow":Math.round(a.cardsPct),"aria-label":`карточек на руку: `+a.cards+` из `+e.decisionRule.nStopCards,children:(0,d.jsx)(`i`,{style:{width:a.cardsPct+`%`}})}),(0,d.jsxs)(`div`,{className:`exp-progress-row`,children:[(0,d.jsxs)(`span`,{children:[`события `,a.events,`/`,e.decisionRule.nStopEvents]}),(0,d.jsxs)(`span`,{children:[Math.round(a.eventsPct),`%`]})]}),(0,d.jsx)(`div`,{className:`exp-bar`,role:`progressbar`,"aria-valuemin":0,"aria-valuemax":100,"aria-valuenow":Math.round(a.eventsPct),"aria-label":`событий на руку: `+a.events+` из `+e.decisionRule.nStopEvents,children:(0,d.jsx)(`i`,{style:{width:a.eventsPct+`%`}})}),a.reached?(0,d.jsx)(`p`,{className:`exp-meta`,children:`n_stop достигнут - можно принимать решение`}):null]}),r?(0,d.jsx)(ku,{experiment:e,busy:t,onStop:n,onCancel:()=>i(!1)}):(0,d.jsx)(`div`,{className:`exp-card-actions`,children:(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>i(!0),children:`Остановить`})})]})}function ju({budget:e}){let t=Nl(e),n=Pl(e);return(0,d.jsxs)(`article`,{className:`metric-card exp-card`,children:[(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:`Бюджет ошибок`}),(0,d.jsx)(`span`,{className:`metric-sub`,children:`доля красных / окно`})]}),(0,d.jsxs)(`div`,{className:`exp-budget`,children:[(0,d.jsx)(`strong`,{children:e.red}),(0,d.jsxs)(`span`,{children:[`/ `,e.windowCards,` · `,Math.round(t),`% при пороге `,e.thresholdPct,`%`]})]}),(0,d.jsx)(`div`,{className:`exp-bar`,role:`img`,"aria-label":`Бюджет ошибок: `+e.red+` красных из `+e.windowCards+`, порог `+e.thresholdPct+`%`,children:(0,d.jsx)(`i`,{style:{width:Math.min(100,t)+`%`}})}),(0,d.jsx)(`p`,{className:`exp-meta`,children:n?`порог превышен - новые эксперименты не стартуют`:`в пределах порога`})]})}function Mu({entries:e}){return(0,d.jsxs)(`article`,{className:`metric-card`,"aria-label":`История экспериментов`,children:[(0,d.jsxs)(`div`,{className:`metric-head`,children:[(0,d.jsx)(`h3`,{children:`История экспериментов`}),(0,d.jsxs)(`span`,{className:`metric-sub`,children:[e.length,` записей`]})]}),e.length?(0,d.jsx)(`ol`,{className:`exp-history`,children:e.map(e=>(0,d.jsxs)(`li`,{children:[(0,d.jsx)(`time`,{dateTime:e.at,children:Bl(e.at)}),(0,d.jsx)(`span`,{className:`exp-history-kind`,children:e.kind}),(0,d.jsx)(`span`,{children:e.text}),(0,d.jsx)(`span`,{className:`exp-history-actor`,children:e.actor})]},e.id))}):(0,d.jsx)(`p`,{className:`feed-hint`,children:`История пуста`})]})}function Nu({api:e}){let t=(0,u.useMemo)(()=>e??yu(),[e]),{state:n,reload:r}=oi(()=>t.report(),[t],{emptyWhen:e=>e.records.length===0}),[i,a]=(0,u.useState)(`all`),o=ri(n)?.summary;return(0,d.jsxs)(`article`,{className:`metric-card exp-history-card`,"aria-label":`История решений`,children:[(0,d.jsxs)(`div`,{className:`exp-history-head`,children:[(0,d.jsx)(`h3`,{children:`История решений`}),(0,d.jsxs)(`span`,{className:`exp-history-kpi`,children:[`средний эффект принятых `,(0,d.jsx)(`strong`,{children:o?Rl(o.avgEffect):`…`}),o?(0,d.jsxs)(`span`,{className:`exp-meta`,children:[`принято `,o.adopted,` · откачено `,o.reverted,` · продлено `,o.extended]}):null]})]}),(0,d.jsx)(mi,{state:n,onRetry:r,skeleton:`list`,empty:{title:`Решений пока нет`,text:`Журнал заполнится, когда петля примет первое решение по эксперименту.`},children:e=>{let t=i===`all`?e.records:e.records.filter(e=>e.decision===i);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`div`,{className:`exp-history-toolbar`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`exp-history-filter`,children:`Решение`}),(0,d.jsxs)(`div`,{className:`select-wrap`,children:[(0,d.jsxs)(`select`,{className:`select`,id:`exp-history-filter`,value:i,onChange:e=>a(e.target.value),children:[(0,d.jsx)(`option`,{value:`all`,children:`Все решения`}),Ol.map(e=>(0,d.jsx)(`option`,{value:e,children:du[e]},e))]}),(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`})]}),(0,d.jsxs)(`span`,{className:`exp-history-count`,children:[t.length,` из `,e.records.length]})]}),t.length?(0,d.jsx)(`div`,{className:`exp-history-table-wrap`,children:(0,d.jsxs)(`table`,{className:`exp-history-table`,"aria-label":`История решений по экспериментам`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`Правило`}),(0,d.jsx)(`th`,{scope:`col`,children:`Решение`}),(0,d.jsx)(`th`,{scope:`col`,children:`Эффект, CI`}),(0,d.jsx)(`th`,{scope:`col`,className:`exp-num`,children:`Карточек`}),(0,d.jsx)(`th`,{scope:`col`,children:`Дата`})]})}),(0,d.jsx)(`tbody`,{children:t.map(e=>(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`td`,{className:`exp-rule`,children:e.ruleId}),(0,d.jsx)(`td`,{children:(0,d.jsx)(`span`,{className:`exp-history-chip is-`+e.decision,children:du[e.decision]})}),(0,d.jsxs)(`td`,{children:[Rl(e.effectPct),` `,(0,d.jsx)(`span`,{className:`exp-ci`,children:zl(e.ci)})]}),(0,d.jsx)(`td`,{className:`exp-num`,children:e.nCards}),(0,d.jsx)(`td`,{className:`exp-date`,children:e.stoppedAt?Bl(e.stoppedAt):`идёт`})]},e.id))})]})}):(0,d.jsx)(`p`,{className:`exp-history-count`,children:`Нет решений с этим фильтром`})]})}})]})}function Pu({api:e,historyApi:t,realtime:n}={}){let r=(0,u.useMemo)(()=>e??nu(),[e]),{state:i,reload:a}=oi(()=>r.overview(),[r],{emptyWhen:e=>e.experiments.length===0}),[o,s]=(0,u.useState)(!1),[c,l]=(0,u.useState)(!1),[f,p]=(0,u.useState)(!1),[m,h]=(0,u.useState)(null),[g,_]=(0,u.useState)(null),v=(0,u.useRef)(0),y=(0,u.useCallback)(async()=>{let e=++v.current;try{let t=await r.overview();e===v.current&&_(t)}catch{}},[r]),b=(0,u.useCallback)(e=>{e.some(Tu)&&y()},[y]),x=ul({...n??{},enabled:!!n,onEvents:b}),S=pl(x.state,x.source),C=cl((g??ri(i))?.experiments??[]),w=C.filter(e=>e.status===`running`),T=C.filter(e=>e.status!==`running`),E=i.status===`ready`?w.length+` идут`:i.status===`empty`?`0 идут`:`…`;async function D(e){p(!0),h(null);try{return await e(),v.current+=1,_(null),a(),!0}catch(e){return h(Pn(e)),!1}finally{p(!1)}}async function O(e,t){await D(()=>r.start(t?{ruleId:e,note:t}:{ruleId:e}))&&s(!1)}async function k(e,t){await D(()=>r.stop({id:e,reason:t}))}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`04-metrics`}),(0,d.jsx)(`style`,{children:wu}),(0,d.jsxs)(`section`,{className:`exp-section`,"aria-label":`Эксперименты`,children:[(0,d.jsxs)(`div`,{className:`exp-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h2`,{children:`Эксперименты`}),(0,d.jsx)(`p`,{className:`exp-sub`,children:`Идущие, последние решения и бюджет ошибок`})]}),(0,d.jsxs)(`div`,{className:`exp-head-actions`,children:[(0,d.jsx)(`span`,{role:`status`,"aria-live":`polite`,title:S.title,style:S.style,children:S.label}),(0,d.jsx)(`span`,{className:`exp-count`,children:E}),(0,d.jsxs)(`button`,{className:`btn btn-primary btn-sm`,type:`button`,"aria-expanded":o,onClick:()=>s(e=>!e),children:[(0,d.jsx)(`i`,{className:`i i-play`,"aria-hidden":`true`}),`Запустить эксперимент`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,"aria-expanded":c,onClick:()=>l(e=>!e),children:[(0,d.jsx)(`i`,{className:`i i-clock`,"aria-hidden":`true`}),`Посмотреть историю`]})]})]}),m?(0,d.jsxs)(`div`,{className:`calib-error`,role:`alert`,style:{display:`flex`},children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsxs)(`div`,{className:`calib-error-copy`,children:[(0,d.jsx)(`strong`,{children:`Действие не выполнено`}),(0,d.jsx)(`p`,{children:m})]})]}):null,o?(0,d.jsx)(Ou,{busy:f,onStart:O,onCancel:()=>s(!1)}):null,(0,d.jsx)(mi,{state:i,onRetry:a,skeleton:`list`,empty:{title:`Экспериментов нет`,text:`Запустится по боли из журнала - или запусти вручную кнопкой выше.`},children:e=>(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`div`,{className:`exp-grid`,children:[w.map(e=>(0,d.jsx)(Au,{experiment:e,busy:f,onStop:k},e.id)),(0,d.jsx)(ju,{budget:e.errorBudget})]}),T.length?(0,d.jsx)(`div`,{className:`exp-decisions`,"aria-label":`Последние решения по экспериментам`,children:T.map(e=>(0,d.jsxs)(`span`,{className:`exp-decision`+(e.status===`reverted`?` is-reverted`:``),children:[(0,d.jsx)(`i`,{className:`i `+(e.status===`adopted`?`i-check`:`i-x`),"aria-hidden":`true`}),e.ruleId,` - `,kl[e.status],` `,Du(e)]},e.id))}):null,c?(0,d.jsx)(Mu,{entries:e.history}):null]})}),(0,d.jsx)(Nu,{api:t})]})]})}function Fu({id:e,label:t,value:n,error:r,unit:i,min:a,max:o,step:s,onChange:c}){let l=(0,d.jsx)(`input`,{className:`input`,id:e,type:`number`,min:a,max:o,step:s,value:Number.isFinite(n)?n:``,"aria-invalid":!!r,"aria-describedby":r?e+`-error`:void 0,onChange:e=>c(e.target.value)});return(0,d.jsxs)(`div`,{className:`field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:e,children:t}),i?(0,d.jsxs)(`div`,{className:`unit-input`,children:[l,(0,d.jsx)(`span`,{children:i})]}):l,r?(0,d.jsx)(`p`,{className:`exp-field-error`,id:e+`-error`,children:r}):null]})}function Iu({initial:e,client:t}){let[n,r]=(0,u.useState)(e),[i,a]=(0,u.useState)(null),[o,s]=(0,u.useState)(!1),[c,l]=(0,u.useState)(null),[f,p]=(0,u.useState)(null),m=i??n,h=Wl(m),g=!Kl(m,n),_=g&&!Gl(h)&&!o;function v(e,t){let n=t===``?NaN:Number(t);a({...m,[e]:n}),l(null)}function y(e,t){let n=t===``?NaN:Number(t);a({...m,painWeights:{...m.painWeights,[e]:n}}),l(null)}async function b(){if(_){s(!0),p(null);try{let e=await t.saveSettings(m);r(e),a(null),l(`Сохранено`)}catch(e){p(Pn(e))}finally{s(!1)}}}function x(){a(null),l(null),p(null)}return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`exp-block-title`,children:`Веса боли`}),(0,d.jsx)(`div`,{className:`exp-weights`,children:Vl.map(e=>(0,d.jsx)(Fu,{id:`exp-w-`+e,label:Hl[e],value:m.painWeights[e],error:h[`painWeights.${e}`],min:0,step:.1,onChange:t=>y(e,t)},e))}),(0,d.jsx)(`div`,{className:`exp-block-title`,children:`Параметры`}),(0,d.jsxs)(`div`,{className:`exp-fields`,children:[(0,d.jsx)(Fu,{id:`exp-concurrent`,label:`maxConcurrent`,value:m.maxConcurrent,error:h.maxConcurrent,min:1,max:10,onChange:e=>v(`maxConcurrent`,e)}),(0,d.jsx)(Fu,{id:`exp-stop-cards`,label:`nStop карточек`,value:m.nStopCards,error:h.nStopCards,min:1,onChange:e=>v(`nStopCards`,e)}),(0,d.jsx)(Fu,{id:`exp-stop-events`,label:`nStop событий`,value:m.nStopEvents,error:h.nStopEvents,min:1,onChange:e=>v(`nStopEvents`,e)}),(0,d.jsx)(Fu,{id:`exp-kill`,label:`kill-критерий`,value:m.killCriterionPct,error:h.killCriterionPct,unit:`%`,min:0,max:100,onChange:e=>v(`killCriterionPct`,e)}),(0,d.jsx)(Fu,{id:`exp-calibration`,label:`окно калибровки`,value:m.calibrationWindowCards,error:h.calibrationWindowCards,unit:`карточек`,min:1,onChange:e=>v(`calibrationWindowCards`,e)}),(0,d.jsx)(Fu,{id:`exp-budget`,label:`порог бюджета ошибок`,value:m.errorBudgetThresholdPct,error:h.errorBudgetThresholdPct,unit:`%`,min:0,max:100,onChange:e=>v(`errorBudgetThresholdPct`,e)})]}),f?(0,d.jsxs)(`div`,{className:`calib-error exp-save-error`,role:`alert`,style:{display:`flex`},children:[(0,d.jsx)(`i`,{className:`i i-alert`,"aria-hidden":`true`}),(0,d.jsxs)(`div`,{className:`calib-error-copy`,children:[(0,d.jsx)(`strong`,{children:`Не сохранено`}),(0,d.jsx)(`p`,{children:f})]})]}):null,(0,d.jsxs)(`div`,{className:`exp-settings-actions`,children:[(0,d.jsx)(`span`,{className:`modal-hint`,role:`status`,children:c??(Gl(h)?`Есть ошибки - Save заблокирован`:g?`Есть несохранённые изменения`:`Изменений нет`)}),g?(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:x,children:`Отмена`}):null,(0,d.jsx)(`button`,{className:`btn btn-primary`,type:`button`,onClick:b,disabled:!_,children:`Сохранить`})]})]})}function Lu({api:e}={}){let t=(0,u.useMemo)(()=>e??nu(),[e]),{state:n,reload:r}=oi(()=>t.settings(),[t]);return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(K,{screenKey:`06-settings`}),(0,d.jsx)(`style`,{children:wu}),(0,d.jsxs)(`section`,{className:`exp-settings`,"aria-label":`Эксперименты`,children:[(0,d.jsxs)(`div`,{className:`set-head`,children:[(0,d.jsx)(`h2`,{children:`Эксперименты`}),(0,d.jsx)(`p`,{children:`Веса боли, параметры запуска и журнал экспериментов.`})]}),(0,d.jsx)(mi,{state:n,onRetry:r,skeleton:`list`,empty:{title:`Настроек нет`,text:`Сервер вернул пустой ответ - повтори запрос.`},children:e=>(0,d.jsx)(Iu,{initial:e,client:t})})]})]})}var Ru=[`planned`,`in_progress`,`published`,`archived`],zu={planned:`запланирован`,in_progress:`в работе`,published:`опубликован`,archived:`в архиве`};function Bu(e){return typeof e==`string`&&Ru.includes(e)}var Vu={triage:`Triage`,todo:`Todo`,in_progress:`In Progress`,review:`Review`,testing:`Testing`,pre_release:`Pre-release`,done:`Done`,archive:`Archive`};function Hu(e){return Vu[e]??e}function Uu(e,t){return e.length?e.find(e=>e.id===t)??e[0]:null}function Wu(e,t,n){return{total:e.length,published:e.filter(e=>e.status===`published`).length,cards:n?t[n]?.length??0:0}}function Gu(e){if(!e)return`—`;let t=new Date(e);if(Number.isNaN(t.getTime()))return`—`;let n=String(t.getDate()).padStart(2,`0`),r=String(t.getMonth()+1).padStart(2,`0`);return n+`.`+r+`.`+t.getFullYear()}function Ku(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function qu(e,t,n){let r=e[t];if(typeof r!=`string`||!r)throw U(n+`: нет поля `+t);return r}function Ju(e,t,n){let r=e[t];if(r==null)return null;if(typeof r!=`string`||Number.isNaN(Date.parse(r)))throw U(n+`: `+t+` - не дата ISO`);return r}function Yu(e){if(!Ku(e))throw U(`Релиз - не объект`);let t=qu(e,`id`,`У релиза`),n=`У релиза `+t,r=qu(e,`version`,n),i=e.status;if(!Bu(i))throw U(n+` неизвестный статус: `+String(i));let a=e.cardCount;if(typeof a!=`number`||!Number.isInteger(a)||a<0)throw U(n+` cardCount - не целое неотрицательное число`);return{id:t,version:r,status:i,startedAt:Ju(e,`startedAt`,n),publishedAt:Ju(e,`publishedAt`,n),cardCount:a}}function Xu(e,t){if(!Ku(e))throw U(`Карточка релиза `+t+` - не объект`);let n=qu(e,`cardId`,`У карточки релиза `+t),r=e.title;if(typeof r!=`string`)throw U(`У карточки `+n+` нет title`);return{cardId:n,title:r,column:qu(e,`column`,`У карточки `+n)}}function Zu(e,t){if(!Ku(e))throw U(`Ответ releases_list без карточек релизов`);let n=new Map(t.map(e=>[e.id,e])),r={};for(let[t,i]of Object.entries(e)){let e=n.get(t);if(!e)throw U(`Карточки релиза `+t+`, которого нет в списке`);if(!Array.isArray(i))throw U(`Карточки релиза `+t+` - не массив`);let a=i.map(e=>Xu(e,t)),o=new Set;for(let e of a){if(o.has(e.cardId))throw U(`Карточка `+e.cardId+` повторяется в релизе `+t);o.add(e.cardId)}if(e.cardCount!==a.length)throw U(`У релиза `+t+` cardCount `+e.cardCount+` не сходится с карточками (`+a.length+`)`);r[t]=a}for(let e of t)if(!(e.id in r))throw U(`У релиза `+e.id+` нет списка карточек`);return r}function Qu(e=id()){return{async list(t={}){let n=await e.call(`releases_list`,t);if(!n.ok)throw H(n);if(!Array.isArray(n.releases))throw U(`Ответ releases_list без списка релизов`);let r=n.releases.map(Yu),i=new Set;for(let e of r){if(i.has(e.id))throw U(`Релиз `+e.id+` повторяется в ответе`);i.add(e.id)}return{releases:r,cards:Zu(n.cards,r)}}}}var $u={"rel-18.12":[{cardId:`k5159`,title:`Панель: экран «Релизы»`,column:`in_progress`},{cardId:`k5148`,title:`Панель: KPI релизов`,column:`review`},{cardId:`k5151`,title:`ADR 0001: SQLite - единственный писатель`,column:`pre_release`}],"rel-17.12":[{cardId:`k5096`,title:`Очередь Review: разгрузка`,column:`done`},{cardId:`k5093`,title:`Таб «Агенты» в шапке`,column:`done`}],"rel-19.12":[],"rel-16.12":[{cardId:`k4955`,title:`Маршруты настроек`,column:`archive`}]},ed=e=>({...e,cardCount:$u[e.id]?.length??0}),td=[ed({id:`rel-18.12`,version:`1.5.0`,status:`in_progress`,startedAt:`2026-12-18T06:00:00Z`,publishedAt:null}),ed({id:`rel-17.12`,version:`1.4.0`,status:`published`,startedAt:`2026-12-17T05:30:00Z`,publishedAt:`2026-12-17T15:10:00Z`}),ed({id:`rel-19.12`,version:`1.6.0`,status:`planned`,startedAt:null,publishedAt:null}),ed({id:`rel-16.12`,version:`1.3.0`,status:`archived`,startedAt:`2026-12-15T09:00:00Z`,publishedAt:`2026-12-16T10:00:00Z`})];function nd(e){return JSON.parse(JSON.stringify(e))}function rd(e={}){return{ok:!0,...e}}function id(e={}){let t={releases:JSON.parse(JSON.stringify(e.seed?.releases??td)),cards:JSON.parse(JSON.stringify(e.seed?.cards??$u))},n=new Map,r=[],i={releases_list:()=>rd({releases:nd(t.releases),cards:nd(t.cards)})};return{call:async(e,t)=>{r.push({name:e,args:t});let a=n.get(e)?.shift();if(a)throw a;return i[e](t)},calls(){return r},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},snapshot(){return JSON.parse(JSON.stringify(t))}}}var ad=`
    .release-drawer { width: 520px; }
    .release-card-drawer { width: 460px; }
    .release-drawer-meta { display: grid; gap: 6px; margin: 0 0 16px; }
    .release-drawer-meta div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
    .release-drawer-meta dt { color: var(--text-muted); }
    .release-drawer-meta dd { margin: 0; overflow-wrap: anywhere; }
    .release-drawer-subtitle { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
    .release-drawer-cards { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .release-drawer-card { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--bg); color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .release-drawer-card:hover { border-color: var(--border-strong); background: var(--surface-2); }
    .release-drawer-card:focus-visible { outline: none; box-shadow: var(--focus-ring); }
    .release-drawer-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
    .release-drawer-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .release-drawer-card .release-column { margin-left: auto; }
    `;function od({status:e}){return(0,d.jsx)(`span`,{className:`release-status is-`+e,children:zu[e]})}function sd({release:e}){return(0,d.jsxs)(`dl`,{className:`release-drawer-meta`,"aria-label":`Даты и объём релиза`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Начат`}),(0,d.jsx)(`dd`,{children:Gu(e.startedAt)})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Опубликован`}),(0,d.jsx)(`dd`,{children:Gu(e.publishedAt)})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Карточек`}),(0,d.jsx)(`dd`,{children:e.cardCount})]})]})}function cd({card:e,release:t,onClose:n}){return(0,d.jsxs)(`aside`,{className:`drawer release-card-drawer`,role:`dialog`,"aria-modal":`true`,"aria-label":`Карточка `+e.cardId,children:[(0,d.jsxs)(`div`,{className:`drawer-head`,children:[(0,d.jsx)(`button`,{className:`btn-icon drawer-close`,type:`button`,"aria-label":`Закрыть`,onClick:n,autoFocus:!0,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`drawer-top`,children:[(0,d.jsx)(`span`,{className:`drawer-id`,children:e.cardId}),(0,d.jsx)(`span`,{className:`release-column`,children:Hu(e.column)})]}),(0,d.jsx)(`h2`,{className:`drawer-title`,children:e.title||`Без названия`})]}),(0,d.jsx)(`div`,{className:`drawer-body`,children:(0,d.jsxs)(`dl`,{className:`release-drawer-meta`,"aria-label":`Параметры карточки`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Релиз`}),(0,d.jsxs)(`dd`,{children:[t.version,` · `,t.id]})]}),(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`dt`,{children:`Статус релиза`}),(0,d.jsx)(`dd`,{children:zu[t.status]})]})]})})]})}function ld({release:e,cards:t,onClose:n}){let[r,i]=(0,u.useState)(null),a=(0,u.useRef)(null),o=(0,u.useCallback)(()=>{i(null),a.current?.focus()},[]);return(0,u.useEffect)(()=>{let e=e=>{e.key===`Escape`&&(r?o():n())};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[r,o,n]),(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`backdrop`,"aria-hidden":`true`,onClick:r?o:n}),(0,d.jsx)(`style`,{children:ad}),(0,d.jsxs)(`aside`,{className:`drawer release-drawer`,role:`dialog`,"aria-modal":`true`,"aria-label":`Релиз `+e.version,children:[(0,d.jsxs)(`div`,{className:`drawer-head`,children:[(0,d.jsx)(`button`,{className:`btn-icon drawer-close`,type:`button`,"aria-label":`Закрыть`,onClick:n,autoFocus:!0,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`drawer-top`,children:[(0,d.jsx)(`span`,{className:`drawer-id`,children:e.id}),(0,d.jsx)(od,{status:e.status})]}),(0,d.jsxs)(`h2`,{className:`drawer-title`,children:[`Релиз `,e.version]})]}),(0,d.jsxs)(`div`,{className:`drawer-body`,children:[(0,d.jsx)(sd,{release:e}),(0,d.jsx)(`h3`,{className:`release-drawer-subtitle`,children:`Карточки релиза`}),t.length?(0,d.jsx)(`ul`,{className:`release-drawer-cards`,"aria-label":`Карточки релиза `+e.version,children:t.map(e=>(0,d.jsx)(`li`,{children:(0,d.jsxs)(`button`,{className:`release-drawer-card`,type:`button`,onClick:t=>{a.current=t.currentTarget,i(e)},children:[(0,d.jsx)(`span`,{className:`mono release-drawer-card-id`,children:e.cardId}),(0,d.jsx)(`span`,{className:`release-drawer-card-title`,children:e.title||`Без названия`}),(0,d.jsx)(`span`,{className:`release-column`,children:Hu(e.column)})]})},e.cardId))}):(0,d.jsx)(`p`,{className:`feed-hint`,role:`status`,children:`В релизе нет карточек.`})]})]}),r?(0,d.jsx)(cd,{card:r,release:e,onClose:o}):null]})}var ud=`
    .release-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .release-layout { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 14px; align-items: start; }
    @media (max-width: 1100px) { .release-layout { grid-template-columns: minmax(0, 1fr); } }
    .release-scroll { max-height: 360px; }
    .release-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
    .release-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
    .release-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; white-space: nowrap; }
    .release-table tbody tr:last-child td { border-bottom: 0; }
    .release-table tbody tr { cursor: pointer; }
    .release-table tbody tr:hover td { background: var(--surface-2); }
    .release-table tbody tr.is-selected td { background: var(--accent-soft); }
    .release-row { display: flex; align-items: baseline; gap: 8px; max-width: 260px; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .release-row:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
    .release-version { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
    .release-id { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
    .release-num { font-variant-numeric: tabular-nums; }
    .release-table time { color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .release-status { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
    .release-status.is-planned { background: var(--surface-2); color: var(--text-muted); }
    .release-status.is-in_progress { background: var(--accent-soft); color: var(--accent-ink); }
    .release-status.is-published { background: var(--success-soft); color: var(--success-ink); }
    .release-status.is-archived { background: var(--warning-soft); color: var(--warning-ink); }
    .release-panel { min-width: 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
    .release-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .release-panel-head h2 { margin: 0; font-size: var(--fs-h3); line-height: var(--lh-h3); }
    .release-panel-sub { margin: 4px 0 10px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    .release-cards-scroll { max-height: 300px; }
    .release-cards-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
    .release-cards-table th { padding: 6px 8px; border-bottom: 1px solid var(--border); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
    .release-cards-table td { padding: 6px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    .release-cards-table tbody tr:last-child td { border-bottom: 0; }
    .release-card-title { overflow-wrap: anywhere; }
    .release-column { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); white-space: nowrap; }
    `;function dd({kpi:e,current:t}){return(0,d.jsxs)(`div`,{className:`kpi-grid release-kpi`,role:`group`,"aria-label":`Сводка релизов`,children:[(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`всего релизов`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:e.total}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`в списке`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`опубликовано`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:e.published}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:`статус published`})]}),(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:`карточек в текущем`}),(0,d.jsx)(`span`,{className:`kpi-value`,children:e.cards}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:t?t.version+` · `+t.id:`релиз не выбран`})]})]})}function fd({releases:e,selectedId:t,onOpen:n}){return(0,d.jsx)(`div`,{className:`table-scroll release-scroll`,children:(0,d.jsxs)(`table`,{className:`release-table`,"aria-label":`Релизы`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`версия`}),(0,d.jsx)(`th`,{scope:`col`,children:`статус`}),(0,d.jsx)(`th`,{scope:`col`,children:`карточек`}),(0,d.jsx)(`th`,{scope:`col`,children:`начат`}),(0,d.jsx)(`th`,{scope:`col`,children:`опубликован`})]})}),(0,d.jsx)(`tbody`,{children:e.map(e=>(0,d.jsxs)(`tr`,{className:e.id===t?`is-selected`:void 0,onClick:t=>n(e,t.currentTarget.querySelector(`.release-row`)),children:[(0,d.jsx)(`td`,{children:(0,d.jsxs)(`button`,{className:`release-row`,type:`button`,"aria-pressed":e.id===t,onClick:t=>{t.stopPropagation(),n(e,t.currentTarget)},children:[(0,d.jsx)(`span`,{className:`release-version mono`,children:e.version}),(0,d.jsx)(`span`,{className:`release-id`,children:e.id})]})}),(0,d.jsx)(`td`,{children:(0,d.jsx)(od,{status:e.status})}),(0,d.jsx)(`td`,{className:`release-num`,children:e.cardCount}),(0,d.jsx)(`td`,{children:(0,d.jsx)(`time`,{dateTime:e.startedAt??void 0,children:Gu(e.startedAt)})}),(0,d.jsx)(`td`,{children:(0,d.jsx)(`time`,{dateTime:e.publishedAt??void 0,children:Gu(e.publishedAt)})})]},e.id))})]})})}function pd({release:e,cards:t}){return e?(0,d.jsxs)(`aside`,{className:`release-panel`,"aria-label":`Карточки релиза`,children:[(0,d.jsxs)(`div`,{className:`release-panel-head`,children:[(0,d.jsxs)(`h2`,{children:[`Карточки релиза `,e.version]}),(0,d.jsx)(od,{status:e.status})]}),(0,d.jsxs)(`p`,{className:`release-panel-sub`,children:[e.id,` · начат `,Gu(e.startedAt),` · опубликован `,Gu(e.publishedAt)]}),t.length?(0,d.jsx)(`div`,{className:`table-scroll release-cards-scroll`,children:(0,d.jsxs)(`table`,{className:`release-cards-table`,"aria-label":`Карточки релиза `+e.version,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`карточка`}),(0,d.jsx)(`th`,{scope:`col`,children:`название`}),(0,d.jsx)(`th`,{scope:`col`,children:`колонка`})]})}),(0,d.jsx)(`tbody`,{children:t.map(e=>(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`td`,{className:`mono`,children:e.cardId}),(0,d.jsx)(`td`,{className:`release-card-title`,children:e.title||`Без названия`}),(0,d.jsx)(`td`,{children:(0,d.jsx)(`span`,{className:`release-column`,children:Hu(e.column)})})]},e.cardId))})]})}):(0,d.jsx)(`p`,{className:`feed-hint`,role:`status`,children:`В релизе нет карточек.`})]}):(0,d.jsx)(`aside`,{className:`release-panel`,"aria-label":`Карточки релиза`,children:(0,d.jsx)(`p`,{className:`feed-hint`,children:`Выбери релиз, чтобы увидеть его карточки.`})})}function md({api:e}={}){let t=(0,u.useMemo)(()=>e??Qu(),[e]),{state:n,reload:r}=oi(()=>t.list(),[t],{emptyWhen:e=>e.releases.length===0}),[i,a]=(0,u.useState)(null),[o,s]=(0,u.useState)(null),c=(0,u.useRef)(null),l=n.status===`ready`?n.data.releases.length+` релизов`:n.status===`empty`?`0 релизов`:`…`;function f(e,t,n){c.current=n,a(e.id),s({release:e,cards:t})}function p(){s(null),c.current?.focus()}return(0,d.jsxs)(`section`,{className:`surface-panel`,"aria-label":`Релизы`,children:[(0,d.jsx)(K,{screenKey:`04-metrics`}),(0,d.jsx)(`style`,{children:ud}),(0,d.jsxs)(`div`,{className:`dash`,children:[(0,d.jsxs)(`div`,{className:`dash-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h1`,{children:`Релизы`}),(0,d.jsxs)(`p`,{className:`dash-sub`,children:[`список релизов и карточки релиза · `,l]})]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:r,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]}),(0,d.jsx)(mi,{state:n,onRetry:r,skeleton:`table`,empty:{title:`Релизов нет`,text:`Релиз появится, когда оркестратор его создаст.`},children:e=>{let t=Uu(e.releases,i),n=t?e.cards[t.id]:[];return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(dd,{kpi:Wu(e.releases,e.cards,t?.id??null),current:t}),(0,d.jsxs)(`div`,{className:`release-layout`,children:[(0,d.jsx)(fd,{releases:e.releases,selectedId:t?.id??null,onOpen:(t,n)=>f(t,e.cards[t.id]??[],n)}),(0,d.jsx)(pd,{release:t,cards:n})]})]})}})]}),o?(0,d.jsx)(ld,{release:o.release,cards:o.cards,onClose:p}):null]})}var hd=[`READY`,`WAIT_ITER`,`WAIT_REVIEW`,`NO_CODE`],gd=hd,_d={READY:`готово к закрытию`,WAIT_ITER:`ждёт итерации`,WAIT_REVIEW:`ждёт ревью`,NO_CODE:`без кода`};function vd(e){return typeof e==`string`&&hd.includes(e)}function yd(e){return e.hasCommit?e.hasApprove?e.hasIteration?`READY`:`WAIT_ITER`:`WAIT_REVIEW`:`NO_CODE`}function bd(e){return{...e,klass:yd(e)}}function xd(e){let t={ready:0,waitIter:0,waitReview:0,noCode:0};for(let n of e)n.klass===`READY`?t.ready+=1:n.klass===`WAIT_ITER`?t.waitIter+=1:n.klass===`WAIT_REVIEW`?t.waitReview+=1:t.noCode+=1;return t}function Sd(e){return e.hasCommit?e.hasApprove?e.hasIteration?`код, ревью и итерация на месте`:`нет строки итерации в metrics-log`:`нет approve ревьюера или waiver`:`нет коммита карточки в origin/dev`}function Cd(e){return e.hasCommit?e.hasApprove?e.hasIteration?`выполнить команду закрытия`:`закрыть итерацию`:`approve ревью или waiver «ревью:`+e.cardId+`»`:`влитый коммит с id карточки`}var wd=`review-drain: карточка уже влита в origin/dev, ревью и итерация записаны - закрываю после сверки Review`;function Td(e,t=wd){return`node scripts/card.mjs close `+e+` --retro "`+t+`"`}function Ed(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Dd(e,t,n){let r=e[t];if(typeof r!=`boolean`)throw U(`У карточки `+n+` нет поля `+t);return r}function Od(e,t){let n=e[t];if(typeof n!=`number`||!Number.isFinite(n))throw U(`В сводке Review нет числа `+t);return n}function kd(e){if(!Ed(e))throw U(`Карточка Review - не объект`);let t=e.cardId;if(typeof t!=`string`||!t)throw U(`У карточки Review нет cardId`);let n=e.klass;if(!vd(n))throw U(`У карточки `+t+` неизвестный класс: `+String(n));let r={cardId:t,title:typeof e.title==`string`?e.title:``,klass:n,hasCommit:Dd(e,`hasCommit`,t),hasApprove:Dd(e,`hasApprove`,t),hasIteration:Dd(e,`hasIteration`,t),hasComment:Dd(e,`hasComment`,t)},i=yd(r);if(n!==i)throw U(`У карточки `+t+` класс `+n+` не сходится с гейтами (`+i+`)`);return r}function Ad(e,t){if(!Ed(e))throw U(`Ответ review_queue_list без сводки`);let n={ready:Od(e,`ready`),waitIter:Od(e,`waitIter`),waitReview:Od(e,`waitReview`),noCode:Od(e,`noCode`)},r=xd(t);if(n.ready!==r.ready||n.waitIter!==r.waitIter||n.waitReview!==r.waitReview||n.noCode!==r.noCode)throw U(`Сводка review_queue_list не сходится с карточками`);return n}function jd(e=Fd()){return{async list(t={}){let n=await e.call(`review_queue_list`,t);if(!n.ok)throw H(n);if(!Array.isArray(n.cards))throw U(`Ответ review_queue_list без списка карточек`);let r=n.cards.map(kd);return{cards:r,summary:Ad(n.summary,r)}}}}var Md=[bd({cardId:`k4603`,title:`Поиск: регистр в запросе`,hasCommit:!0,hasApprove:!0,hasIteration:!0,hasComment:!0}),bd({cardId:`k4994`,title:`Отчёт review-drain: числа на живой доске`,hasCommit:!0,hasApprove:!0,hasIteration:!1,hasComment:!0}),bd({cardId:`k5088`,title:`Панель: экран «Агенты»`,hasCommit:!0,hasApprove:!1,hasIteration:!1,hasComment:!0}),bd({cardId:`k5076`,title:`ADR 0001: SQLite - единственный писатель`,hasCommit:!0,hasApprove:!1,hasIteration:!1,hasComment:!1}),bd({cardId:`k4702`,title:`Поиск: падает на пустом запросе`,hasCommit:!0,hasApprove:!1,hasIteration:!1,hasComment:!0}),bd({cardId:`k4712`,title:`Журнал: примеры событий`,hasCommit:!0,hasApprove:!0,hasIteration:!1,hasComment:!1}),bd({cardId:`k5101`,title:`Метрики: пустое состояние`,hasCommit:!1,hasApprove:!1,hasIteration:!1,hasComment:!1}),bd({cardId:`k5105`,title:`Доска: архивация Done`,hasCommit:!1,hasApprove:!1,hasIteration:!1,hasComment:!0})];function Nd(e){return JSON.parse(JSON.stringify(e))}function Pd(e={}){return{ok:!0,...e}}function Fd(e={}){let t={cards:JSON.parse(JSON.stringify(e.seed?.cards??Md))},n=new Map,r=[],i={review_queue_list:()=>Pd({cards:Nd(t.cards),summary:Nd(xd(t.cards))})};return{call:async(e,t)=>{r.push({name:e,args:t});let a=n.get(e)?.shift();if(a)throw a;return i[e](t)},calls(){return r},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},snapshot(){return JSON.parse(JSON.stringify(t))}}}var Id={"klass-asc":`класс: готовые сверху`,"klass-desc":`класс: без кода сверху`,card:`номер карточки`},Ld={READY:`можно закрыть`,WAIT_ITER:`нет строки итерации`,WAIT_REVIEW:`нужен approve`,NO_CODE:`нет коммита в origin/dev`},Rd=`
    .review-kpi { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .review-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .review-toolbar .seg { flex-wrap: wrap; }
    .review-search { flex: 1 1 220px; min-width: 220px; }
    .review-sort { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    .review-sort select { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
    .review-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .review-scroll { max-height: 420px; }
    .review-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
    .review-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
    .review-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
    .review-table tbody tr:last-child td { border-bottom: 0; }
    .review-table tbody tr:hover { background: var(--surface-2); }
    .review-card-link { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .review-card-link:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
    .review-card-link:hover .review-card-title { text-decoration: underline; }
    .review-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
    .review-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .review-klass { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
    .review-klass.is-ready { background: var(--success-soft); color: var(--success-ink); }
    .review-klass.is-wait_iter { background: var(--warning-soft); color: var(--warning-ink); }
    .review-klass.is-wait_review { background: var(--accent-soft); color: var(--accent-ink); }
    .review-klass.is-no_code { background: var(--danger-soft); color: var(--danger-ink); }
    .review-why { color: var(--text-muted); }
    .review-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }
    .review-command { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
    .review-command-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; font-size: var(--fs-small); font-weight: 600; }
    .review-command-text { margin: 0 0 6px; padding: 8px 10px; overflow-x: auto; border-radius: var(--r-chip); background: var(--surface-2); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); white-space: pre-wrap; word-break: break-word; }
    .review-drawer { width: 480px; }
    .review-gates { display: grid; gap: 6px; margin: 0 0 14px; padding: 0; list-style: none; }
    .review-gate { display: flex; align-items: center; gap: 8px; }
    .review-gate.is-ok { color: var(--success-ink); }
    .review-gate.is-missing { color: var(--danger-ink); }
    .review-gate-label { min-width: 96px; color: var(--text); font-weight: 500; }
    .review-drawer-row { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
    `;function zd(e){return gd.indexOf(e)}function Bd(e,t){let n=(e,t)=>e.cardId.localeCompare(t.cardId,`en`,{numeric:!0}),r=[...e];if(t===`card`)return r.sort(n);let i=t===`klass-asc`?1:-1;return r.sort((e,t)=>i*(zd(e.klass)-zd(t.klass))||n(e,t))}function Vd(e,t){let n=t.trim().toLowerCase();return!n||e.cardId.toLowerCase().includes(n)||e.title.toLowerCase().includes(n)}function Hd(e,t){return t===`READY`?e.ready:t===`WAIT_ITER`?e.waitIter:t===`WAIT_REVIEW`?e.waitReview:e.noCode}async function Ud(e){try{if(typeof navigator<`u`&&navigator.clipboard?.writeText)return await navigator.clipboard.writeText(e),!0}catch{}return!1}function Wd({klass:e}){return(0,d.jsx)(`span`,{className:`review-klass is-`+e.toLowerCase(),children:_d[e]})}function Gd({summary:e}){return(0,d.jsx)(`div`,{className:`kpi-grid review-kpi`,role:`group`,"aria-label":`Сводка очереди Review`,children:gd.map(t=>(0,d.jsxs)(`article`,{className:`kpi`,children:[(0,d.jsx)(`span`,{className:`kpi-label`,children:_d[t]}),(0,d.jsx)(`span`,{className:`kpi-value`,children:Hd(e,t)}),(0,d.jsx)(`span`,{className:`kpi-foot`,children:Ld[t]})]},t))})}function Kd({cards:e,onOpen:t}){return(0,d.jsx)(`div`,{className:`table-scroll review-scroll`,children:(0,d.jsxs)(`table`,{className:`review-table`,"aria-label":`Очередь Review`,children:[(0,d.jsx)(`thead`,{children:(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`th`,{scope:`col`,children:`карточка`}),(0,d.jsx)(`th`,{scope:`col`,children:`почему`}),(0,d.jsx)(`th`,{scope:`col`,children:`что нужно`})]})}),(0,d.jsx)(`tbody`,{children:e.map(e=>(0,d.jsxs)(`tr`,{children:[(0,d.jsx)(`td`,{children:(0,d.jsxs)(`button`,{className:`review-card-link`,type:`button`,onClick:()=>t(e),children:[(0,d.jsx)(`span`,{className:`review-card-id mono`,children:e.cardId}),(0,d.jsx)(`span`,{className:`review-card-title`,children:e.title||`Без названия`}),(0,d.jsx)(Wd,{klass:e.klass})]})}),(0,d.jsx)(`td`,{className:`review-why`,children:Sd(e)}),(0,d.jsx)(`td`,{children:Cd(e)})]},e.cardId))})]})})}function qd({command:e,title:t=`Команда закрытия`}){let[n,r]=(0,u.useState)(null);return(0,d.jsxs)(`div`,{className:`review-command`,children:[(0,d.jsxs)(`div`,{className:`review-command-head`,children:[(0,d.jsx)(`span`,{children:t}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:async()=>{r(await Ud(e)?`ok`:`fail`)},children:[(0,d.jsx)(`i`,{className:`i i-copy`,"aria-hidden":`true`}),n===`ok`?`Скопировано`:`Скопировать`]})]}),(0,d.jsx)(`pre`,{className:`review-command-text`,children:e}),n===`fail`?(0,d.jsx)(`p`,{className:`field-hint`,role:`alert`,children:`Не удалось скопировать - выдели команду вручную.`}):null,(0,d.jsx)(`p`,{className:`field-hint`,children:`Панель карточки не закрывает: команду выполняет оркестратор.`})]})}var Jd=[{key:`hasCommit`,label:`код`,yes:`коммит в origin/dev`,no:`нет коммита в origin/dev`},{key:`hasApprove`,label:`ревью`,yes:`approve или waiver`,no:`нет approve`},{key:`hasIteration`,label:`итерация`,yes:`строка в metrics-log`,no:`нет строки итерации`},{key:`hasComment`,label:`комментарий`,yes:`доказательство есть`,no:`нет комментария-доказательства`}];function Yd({card:e,onClose:t}){return(0,u.useEffect)(()=>{let e=e=>{e.key===`Escape`&&t()};return document.addEventListener(`keydown`,e),()=>document.removeEventListener(`keydown`,e)},[t]),(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`backdrop`,"aria-hidden":`true`,onClick:t}),(0,d.jsxs)(`aside`,{className:`drawer review-drawer`,role:`dialog`,"aria-modal":`true`,"aria-label":`Карточка `+e.cardId,children:[(0,d.jsxs)(`div`,{className:`drawer-head`,children:[(0,d.jsx)(`button`,{className:`btn-icon drawer-close`,type:`button`,"aria-label":`Закрыть`,onClick:t,autoFocus:!0,children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}),(0,d.jsxs)(`div`,{className:`drawer-top`,children:[(0,d.jsx)(`span`,{className:`drawer-id`,children:e.cardId}),(0,d.jsx)(Wd,{klass:e.klass})]}),(0,d.jsx)(`h2`,{className:`drawer-title`,children:e.title||`Без названия`})]}),(0,d.jsxs)(`div`,{className:`drawer-body`,children:[(0,d.jsx)(`ul`,{className:`review-gates`,"aria-label":`Гейты карточки`,children:Jd.map(t=>{let n=e[t.key];return(0,d.jsxs)(`li`,{className:`review-gate `+(n?`is-ok`:`is-missing`),children:[(0,d.jsx)(`i`,{className:`i `+(n?`i-check`:`i-x`),"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`review-gate-label`,children:t.label}),(0,d.jsx)(`span`,{children:n?t.yes:t.no})]},t.key)})}),(0,d.jsxs)(`p`,{className:`review-drawer-row`,children:[(0,d.jsx)(`strong`,{children:`Почему:`}),` `,Sd(e)]}),(0,d.jsxs)(`p`,{className:`review-drawer-row`,children:[(0,d.jsx)(`strong`,{children:`Что нужно:`}),` `,Cd(e)]}),e.klass===`READY`?(0,d.jsx)(qd,{command:Td(e.cardId)}):(0,d.jsx)(`p`,{className:`field-hint`,children:`Карточку закроет оркестратор: пока гейты не пройдены, команды нет.`})]})]})]})}function Xd({api:e}={}){let t=(0,u.useMemo)(()=>e??jd(),[e]),{state:n,reload:r}=oi(()=>t.list(),[t],{emptyWhen:e=>e.cards.length===0}),[i,a]=(0,u.useState)(`all`),[o,s]=(0,u.useState)(``),[c,l]=(0,u.useState)(`klass-asc`),[f,p]=(0,u.useState)(null),[m,h]=(0,u.useState)(!1),g=n.status===`ready`?n.data.cards.length+` карточек`:n.status===`empty`?`0 карточек`:`…`;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsxs)(`section`,{className:`surface-panel`,"aria-label":`Очередь Review`,children:[(0,d.jsx)(K,{screenKey:`04-metrics`}),(0,d.jsx)(`style`,{children:Rd}),(0,d.jsxs)(`div`,{className:`dash`,children:[(0,d.jsxs)(`div`,{className:`dash-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h1`,{children:`Очередь Review`}),(0,d.jsxs)(`p`,{className:`dash-sub`,children:[`разгрузка Review по review-drain · `,g]})]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:r,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Обновить`]})]}),(0,d.jsx)(mi,{state:n,onRetry:r,skeleton:`table`,empty:{title:`Очередь Review пуста`,text:`В Review нет карточек - закрывать нечего.`},children:e=>{let t=Bd(e.cards.filter(e=>i===`all`||e.klass===i).filter(e=>Vd(e,o)),c),n=e.cards.filter(e=>e.klass===`READY`).map(e=>Td(e.cardId));return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(Gd,{summary:e.summary}),(0,d.jsxs)(`div`,{className:`review-toolbar`,children:[(0,d.jsxs)(`div`,{className:`seg review-filter`,role:`group`,"aria-label":`Фильтр по классу`,children:[(0,d.jsxs)(`button`,{type:`button`,className:i===`all`?`is-active`:void 0,"aria-pressed":i===`all`,onClick:()=>a(`all`),children:[`все `,(0,d.jsx)(`span`,{className:`review-count`,children:e.cards.length})]}),hd.map(t=>(0,d.jsxs)(`button`,{type:`button`,className:i===t?`is-active`:void 0,"aria-pressed":i===t,onClick:()=>a(t),children:[_d[t],` `,(0,d.jsx)(`span`,{className:`review-count`,children:Hd(e.summary,t)})]},t))]}),(0,d.jsxs)(`div`,{className:`search review-search`,children:[(0,d.jsx)(`i`,{className:`i i-search`,"aria-hidden":`true`}),(0,d.jsx)(`input`,{className:`input`,type:`search`,placeholder:`Поиск: k-номер или название`,"aria-label":`Поиск по карточкам`,value:o,onChange:e=>s(e.target.value)}),o?(0,d.jsx)(`button`,{className:`search-clear`,type:`button`,"aria-label":`Очистить поиск`,onClick:()=>s(``),children:(0,d.jsx)(`i`,{className:`i i-x`,"aria-hidden":`true`})}):null]}),(0,d.jsxs)(`label`,{className:`review-sort`,children:[`Сортировка`,(0,d.jsx)(`select`,{value:c,"aria-label":`Сортировка`,onChange:e=>l(e.target.value),children:Object.keys(Id).map(e=>(0,d.jsx)(`option`,{value:e,children:Id[e]},e))})]}),n.length?(0,d.jsxs)(`button`,{className:`btn btn-primary btn-sm`,type:`button`,"aria-expanded":m,onClick:()=>h(e=>!e),children:[(0,d.jsx)(`i`,{className:`i i-copy`,"aria-hidden":`true`}),`Команда закрытия`]}):null]}),m&&n.length?(0,d.jsx)(qd,{command:n.join(`
    `),title:`Команда закрытия · `+n.length}):null,t.length?(0,d.jsx)(Kd,{cards:t,onOpen:p}):(0,d.jsxs)(`div`,{className:`review-filter-empty`,role:`status`,children:[(0,d.jsxs)(`p`,{className:`feed-hint`,children:[`Ничего не найдено`,i===`all`?``:`: класс «`+_d[i]+`»`,o.trim()?`, запрос «`+o.trim()+`»`:``,`.`]}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>{a(`all`),s(``)},children:`Сбросить фильтр`})]})]})}})]})]}),f?(0,d.jsx)(Yd,{card:f,onClose:()=>p(null)},f.cardId):null]})}var Zd=`<secret>`,Qd=[`boolean`,`number`,`select`,`string`,`secret`],Q=(e,t)=>({kind:`boolean`,defaultValue:e,description:t}),$=(e,t,n,r)=>({kind:`number`,defaultValue:e,description:r,min:t,max:n,integer:!0}),$d=(e,t,n,r)=>({kind:`number`,defaultValue:e,description:r,min:t,max:n}),ef=(e,t)=>({kind:`string`,defaultValue:e,description:t}),tf=(e,t,n)=>({kind:`select`,defaultValue:e,options:t,description:n}),nf=new Map([[`pool.branch`,ef(`dev`,`Ветка цикла среза: сюда интегрируются принятые срезы.`)],[`pool.slotSemantics`,tf(`exclusive`,[`exclusive`,`pair`],`Слот пула: exclusive - один кодер, pair - кодер и ревьюер одной модели.`)],[`review.wipLimit`,$(3,1,10,`Сколько карточек может быть в Review, пока новые старты кодеров запрещены.`)],[`agents.maxSessionMinutes`,$(60,1,1440,`Сколько минут живёт агент до пересоздания по TTL.`)],[`agents.maxContextTokens`,$(2e5,0,2**53-1,`Порог контекста агента, после которого сессия сворачивается.`)],[`agents.maxWorkersWarn`,$(4,1,64,`Порог предупреждения о числе кодеров на модель.`)],[`agents.stalePingMin`,$(10,1,120,`Минут без контакта с агентом до пометки «завис».`)],[`git.token`,(e=>({kind:`secret`,defaultValue:``,description:e}))(`Токен Git: нужен для чтения и записи репозитория.`)],[`board.mode`,tf(`kanban`,[`kanban`,`release`],`Режим доски: kanban - обычный, release - по релизам.`)],[`board.intakeOpen`,Q(!0,`Принимать карточки из Triage.`)],[`board.doneLimit`,$(20,0,1e3,`Сколько Done-карточек держать на доске.`)],[`board.archiveAfterDays`,$(7,0,3650,`Через сколько дней Done уходит в Archive.`)],[`board.theme`,tf(`system`,[`system`,`light`,`dark`],`Тема панели.`)],[`board.density`,tf(`comfortable`,[`comfortable`,`compact`],`Плотность интерфейса.`)],[`flow.manualMode`,Q(!1,`Останавливать переходы флоу до решения оркестратора.`)],[`release.ciTimeoutMin`,$(25,1,240,`Сколько минут ждать CI релиза.`)],[`release.pushBy`,tf(`orchestrator`,[`owner`,`orchestrator`,`auto`],`Кто пушит релиз: владелец, оркестратор или автоматически.`)],[`release.autoPush`,Q(!1,`Пушить релиз после зелёных проверок.`)],[`release.autoMergePr`,Q(!1,`Мержить ПР релиза после зелёного CI и approve.`)],[`release.blockRemindMin`,$(15,0,1440,`Как часто напоминать о заблокированных мержах.`)],[`automation.autoRetry`,Q(!0,`Повторять упавшие проверки до двух раз.`)],[`automation.failoverModels`,Q(!1,`Переводить карточку на резервную модель при сбое провайдера.`)],[`automation.sandboxWrite`,tf(`confirm`,[`full`,`confirm`,`readonly`],`Режим записи в песочнице: full, confirm или readonly.`)],[`automation.agentCannotChangeSettings`,Q(!0,`Воркеры могут только предложить изменение настроек.`)],[`automation.leadCanChangeSettings`,Q(!0,`Оркестратор меняет настройки по явной команде из чата.`)],[`automation.errorBudgetWindowCards`,$(20,5,200,`Окно бюджета ошибок, карточек.`)],[`automation.errorBudgetMaxRedPct`,$(30,1,100,`Порог красных в окне бюджета ошибок, %.`)],[`notifications.sound`,ef(`uwu`,`Звук уведомления: click, uwu или none.`)],[`notifications.volume`,$d(.5,0,1,`Громкость звука уведомлений, 0..1.`)],[`experiments.maxConcurrent`,$(2,1,16,`Сколько экспериментов идёт одновременно.`)],[`experiments.nStopCards`,$(12,1,1e3,`Сколько карточек на руку до остановки эксперимента.`)],[`experiments.nStopEvents`,$(40,1,1e4,`Сколько событий на руку до остановки эксперимента.`)],[`experiments.killCriterion`,$d(.1,0,1,`Доля ухудшения, при которой эксперимент останавливается.`)],[`experiments.calibrationWindow`,$(20,7,180,`Окно калибровки k, карточек.`)],[`stages.required`,Q(!0,`Требовать замер этапов у агента.`)],[`slice.maxFiles`,$(5,1,20,`Сколько файлов может менять один срез.`)],[`retry.backoff`,tf(`10/30/60`,[`10/30/60`,`30/60/120`],`Паузы повторов в секундах.`)],[`brief.injectLimit`,tf(`ids`,[`ids`,`full`],`Что попадает в бриф: только id (ids) или полные тексты (full).`)],[`integrate.preCheck`,Q(!0,`Гонять проверки перед интеграцией среза.`)],[`worktree.syncBeforeCommit`,Q(!0,`Синхронизировать worktree с веткой перед коммитом.`)],[`agent.reuse`,Q(!0,`Переиспользовать живого агента вместо нового на каждую карточку.`)],[`storage.maxDbBytes`,$(0x40000000,268435456,0x40000000,`Предел размера базы, байт.`)],[`storage.eventsDays`,$(180,1,3650,`Сколько дней хранить события.`)],[`storage.measurementDays`,$(365,1,3650,`Сколько дней хранить замеры.`)],[`storage.retentionDays`,$(180,0,3650,`Общая ретенция журнала событий, дней; 0 - хранить всё.`)],[`storage.pruneToMb`,$(600,0,1e6,`До какого размера чистить базу, МБ; 0 - не чистить.`)],[`tick.intervalSec`,$(15,1,3600,`Интервал тика оркестратора, секунд.`)],[`suspended.remindMin`,$(20,0,1440,`Как часто напоминать о suspended-карточках.`)],[`prev.waitRemindMin`,$(60,1,10080,`Сколько минут ждать prev-карточку перед напоминанием.`)],[`orchestration.singleOrchestrator`,Q(!0,`Один оркестратор на проект.`)],[`access.dataAuth`,Q(!1,`Требовать токен data-интерфейса даже с loopback.`)],[`agentCannotChangeSettings`,Q(!0,`Легаси-алиас automation.agentCannotChangeSettings.`)]]);function rf(e){if(e.ok)return e;throw H(e)}function af(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function of(e){return typeof e==`string`&&Qd.includes(e)}function sf(e){if(!af(e))throw U(`Ответ настройки - не объект`);let{key:t,kind:n,description:r}=e;if(typeof t!=`string`||!t)throw U(`У настройки нет ключа`);if(!of(n))throw U(`Настройка `+t+`: неизвестный тип`);if(typeof r!=`string`)throw U(`Настройка `+t+`: нет описания`);if(!(`value`in e)||!(`defaultValue`in e))throw U(`Настройка `+t+`: нет значения или дефолта`);let i={key:t,kind:n,value:e.value,defaultValue:e.defaultValue,description:r};if(e.options!==void 0){let n=e.options;if(!Array.isArray(n)||!n.every(e=>typeof e==`string`))throw U(`Настройка `+t+`: варианты выбора - не строки`);i.options=n}return i}function cf(e){let t=(t,n)=>e.call(t,n);return{async list(){let e=rf(await t(`settings_list`,{}));if(!Array.isArray(e.settings))throw U(`Ответ settings_list без массива настроек`);return e.settings.map(sf)},async set(e,n){return sf(rf(await t(`settings_set`,{key:e,value:n})).setting)}}}function lf(e={}){return{ok:!0,...e}}function uf(e,t,n,r={}){let i={ok:!1,code:e,message:t,...r};return n&&(i.hint=n),i}function df(e,t,n){switch(t.kind){case`boolean`:return typeof n==`boolean`?null:`«`+e+`»: ожидается true или false`;case`number`:return typeof n!=`number`||!Number.isFinite(n)?`«`+e+`»: ожидается число`:t.integer&&!Number.isInteger(n)?`«`+e+`»: нужно целое число`:t.min!==void 0&&n<t.min||t.max!==void 0&&n>t.max?`«`+e+`»: число `+t.min+`..`+t.max+`, получено `+n:null;case`select`:return t.options?.includes(String(n))?null:`«`+e+`»: одно из `+(t.options??[]).join(` | `);case`string`:return typeof n==`string`&&n.trim()?null:`«`+e+`»: непустая строка обязательна`;case`secret`:return n===`<secret>`?`«`+e+`»: заглушка <secret> - не значение: введи новый секрет или сбрось`:typeof n==`string`?null:`«`+e+`»: секрет - строка`}}function ff(e={}){let t=new Map;for(let[e,n]of nf)t.set(e,n.defaultValue);for(let[n,r]of Object.entries(e.values??{})){if(!nf.has(n))throw TypeError(`seed: ключа `+n+` нет в реестре`);t.set(n,r)}for(let[n,r]of Object.entries(e.secrets??{})){let e=nf.get(n);if(!e||e.kind!==`secret`)throw TypeError(`seed: `+n+` - не секрет реестра`);t.set(n,r)}let n=new Map,r=[],i=(e,n)=>{let r=t.get(e)??n.defaultValue;return n.kind===`secret`?typeof r==`string`&&r!==``?Zd:``:r},a=e=>{let t=nf.get(e);if(!t)throw TypeError(`настройки `+e+` нет в реестре`);let n={key:e,kind:t.kind,value:i(e,t),defaultValue:t.defaultValue,description:t.description};return t.options&&(n.options=[...t.options]),n},o={settings_list:()=>lf({settings:[...nf.keys()].sort().map(a)}),settings_set:e=>{let n=nf.get(e.key);if(!n)return uf(`SETTING_UNKNOWN`,`Ключ «`+e.key+`» не найден в реестре §6.6`,`settings_list() покажет всё дерево`,{field:e.key});let r=df(e.key,n,e.value);return r?uf(`VALIDATION`,r,void 0,{field:e.key}):(t.set(e.key,e.value),lf({setting:a(e.key)}))}};return{call:async(e,t)=>{r.push({name:e,args:t});let i=n.get(e)?.shift();if(i)throw i;return o[e](t)},value(e){if(!nf.has(e))throw TypeError(`настройки `+e+` нет в реестре`);return t.get(e)??null},failNext(e,t){let r=n.get(e)??[];r.push(t),n.set(e,r)},calls(){return r}}}function pf(){return cf(ff())}function mf(e){switch(e){case`boolean`:return`переключатель`;case`number`:return`число`;case`select`:return`выбор`;case`string`:return`строка`;case`secret`:return`секрет`}}function hf(e){return/(Minutes|Min)$/.test(e)?`мин`:/Sec$/.test(e)?`сек`:/Tokens$/.test(e)?`токенов`:/Days$/.test(e)?`дней`:/Pct$/.test(e)?`%`:/Bytes$/.test(e)?`байт`:/Mb$/.test(e)?`МБ`:e===`notifications.volume`||e===`experiments.killCriterion`?`доля`:``}function gf(e){return e===``?`не задан`:Array.isArray(e)||typeof e==`object`&&e?JSON.stringify(e):String(e)}function _f(e){let t=new Map;for(let n of e){let e=n.key.indexOf(`.`),r=e>0?n.key.slice(0,e):`общие`,i=t.get(r)??[];i.push(n),t.set(r,i)}return[...t.entries()].sort(([e],[t])=>e.localeCompare(t)).map(([e,t])=>({prefix:e,fields:t.sort((e,t)=>e.key.localeCompare(t.key))}))}var vf=`<secret>`,yf=`enc:v1:`;function bf(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function xf(e,t){if(!Array.isArray(e)||!e.every(e=>typeof e==`string`))throw U(`Ответ settings_health: `+t+` - не список ключей`);return e}function Sf(e,t){if(!bf(e))throw U(`unknown[`+t+`] - не объект`);let{key:n,preview:r}=e;if(typeof n!=`string`||!n)throw U(`unknown[`+t+`]: нет ключа`);if(typeof r!=`string`)throw U(`unknown[`+t+`]: нет превью значения`);return{key:n,preview:r}}function Cf(e,t){if(!bf(e))throw U(`invalid[`+t+`] - не объект`);let{key:n,error:r}=e;if(typeof n!=`string`||!n)throw U(`invalid[`+t+`]: нет ключа`);if(typeof r!=`string`||!r)throw U(`invalid[`+t+`]: нет текста ошибки`);return{key:n,error:r}}function wf(e){let{known:t,unknown:n,deprecated:r,invalid:i}=e;if(!Array.isArray(n))throw U(`Ответ settings_health без списка unknown`);if(!Array.isArray(i))throw U(`Ответ settings_health без списка invalid`);return{known:xf(t,`known`),unknown:n.map(Sf),deprecated:xf(r,`deprecated`),invalid:i.map(Cf)}}function Tf(e){return{async check(){let t=await e.call(`settings_health`,{});if(!t.ok)throw H(t);return wf(t)}}}function Ef(e,t){if(/secret|token|password/i.test(e))return vf;let n=gf(t);return n.startsWith(yf)?vf:n.length>60?n.slice(0,59)+`…`:n}var Df={known:[`board.theme`,`review.wipLimit`],unknown:[{key:`legacy.oldFlag`,value:!0},{key:`git.token`,value:`ghp_demo_secret`}],deprecated:[`agentCannotChangeSettings`],invalid:[{key:`pool.branch`,error:`settings.pool.branch: ожидается непустая строка`}]};function Of(e={}){return{ok:!0,...e}}function kf(e={}){let t=new Map,n=[],r=()=>({known:[...e.known??[]].sort((e,t)=>e.localeCompare(t)),unknown:(e.unknown??[]).map(({key:e,value:t})=>({key:e,preview:Ef(e,t)})).sort((e,t)=>e.key.localeCompare(t.key)),deprecated:[...e.deprecated??[]].sort((e,t)=>e.localeCompare(t)),invalid:[...e.invalid??[]].sort((e,t)=>e.key.localeCompare(t.key))}),i={settings_health:()=>Of(r())};return{call:async(e,r)=>{n.push({name:e,args:r});let a=t.get(e)?.shift();if(a)throw a;return i[e](r)},failNext(e,n){let r=t.get(e)??[];r.push(n),t.set(e,r)},calls(){return n}}}function Af(){return Tf(kf(Df))}var jf=`секрет: не меняется`;function Mf(e){if(e.ok)return e;throw H(e)}function Nf(e){return typeof e==`object`&&!!e&&!Array.isArray(e)}function Pf(e){if(!Nf(e))throw U(`Строка плана - не объект`);let{key:t}=e;if(typeof t!=`string`||!t)throw U(`У строки плана нет ключа`);if(!(`old`in e)||!(`new`in e))throw U(`Строка плана `+t+`: нет старого или нового значения`);return{key:t,old:e.old,new:e.new}}function Ff(e){if(!Nf(e))throw U(`Пропуск плана - не объект`);let{key:t,reason:n}=e;if(typeof t!=`string`||!t)throw U(`У пропуска плана нет ключа`);if(typeof n!=`string`||!n)throw U(`Пропуск `+t+`: нет причины`);return{key:t,reason:n}}function If(e){let{applied:t,skipped:n,unchanged:r}=e;if(!Array.isArray(t))throw U(`Ответ импорта без списка изменений`);if(!Array.isArray(n))throw U(`Ответ импорта без списка пропусков`);if(!Array.isArray(r)||!r.every(e=>typeof e==`string`))throw U(`Ответ импорта: unchanged - не список ключей`);return{applied:t.map(Pf),skipped:n.map(Ff),unchanged:r}}function Lf(e){let t={};for(let{key:n,value:r}of e){if(!n)throw new V({code:`validation`,message:`У записи переноса нет ключа`});if(Object.hasOwn(t,n))throw new V({code:`validation`,message:`Ключ «`+n+`» повторяется в плане импорта`});t[n]=r}return t}function Rf(e){return Object.keys(e).sort((e,t)=>e.localeCompare(t)).map(t=>({key:t,value:e[t]}))}function zf(e){return{async exportSettings(){let t=Mf(await e.call(`settings_export`,{}));if(!Nf(t.settings))throw U(`Ответ settings_export без объекта настроек`);return Rf(t.settings)},async importSettings(t,n={}){return If(Mf(await e.call(`settings_import`,{settings:Lf(t),dryRun:n.dryRun??!0})))}}}function Bf(e){let t;try{t=JSON.parse(e)}catch(e){throw new V({code:`validation`,message:`Файл не JSON: `+(e instanceof Error?e.message:String(e))})}if(!Nf(t))throw new V({code:`validation`,message:`Файл переноса: ожидается объект «ключ → значение»`});return Rf(t)}function Vf(e){return JSON.stringify(Lf(e),null,2)+`
    `}function Hf(e={}){return{ok:!0,...e}}function Uf(e,t,n,r={}){return{ok:!1,code:e,message:t,...n?{hint:n}:{},...r}}function Wf(e={}){let t=ff(e),n=cf(t),r=new Map,i=[],a=async()=>{let e=await n.list();return new Map(e.map(e=>[e.key,e.kind]))},o={settings_export:async()=>{let e=await n.list(),t={};for(let n of e)t[n.key]=n.kind===`secret`?Zd:n.value;return Hf({settings:t})},settings_import:async e=>{let n=await a();for(let t of Object.keys(e.settings))if(!n.has(t))return Uf(`SETTING_UNKNOWN`,`Ключ «`+t+`» не найден в реестре §6.6`,`settings_list() покажет всё дерево`,{field:t});let r=[],i=[],o=[],s=[];for(let{key:a,value:c}of Rf(e.settings)){let e=n.get(a)===`secret`;if(e&&c===`<secret>`){i.push({key:a,reason:jf});continue}let l=t.value(a);JSON.stringify(l)===JSON.stringify(c)?o.push(a):(r.push({key:a,old:e?Zd:l,new:e?Zd:c}),s.push({key:a,old:l,value:c}))}if(!e.dryRun){let e=[];for(let n of s){let r=await t.call(`settings_set`,{key:n.key,value:n.value});if(!r.ok){for(let n of e.reverse())await t.call(`settings_set`,{key:n.key,value:n.old});return r}e.push(n)}}return Hf({applied:r,skipped:i,unchanged:o})}};return{call:async(e,t)=>{i.push({name:e,args:t});let n=r.get(e)?.shift();if(n)throw n;return o[e](t)},value(e){return t.value(e)},failNext(e,t){let n=r.get(e)??[];n.push(t),r.set(e,n)},calls(){return i}}}function Gf(){return zf(Wf())}var Kf=`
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
    .setall-control { display: flex; align-items: center; gap: var(--s2); min-width: 0; }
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
    `,qf=`
    .st-transfer { display: flex; flex-direction: column; gap: var(--s2); padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--surface); }
    .st-transfer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--s2); flex-wrap: wrap; }
    .st-transfer-head h3 { margin: 0; color: var(--text); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 600; }
    .st-transfer-head p { margin: 2px 0 0; color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .st-transfer-actions { display: flex; gap: var(--s2); flex-wrap: wrap; }
    .st-transfer-error { margin: 0; color: var(--danger-ink); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    .st-transfer-modal { width: 560px; height: auto; max-height: min(640px, calc(100vh - 32px)); }
    .st-transfer-body { flex-direction: column; gap: var(--s2); padding: 16px 24px; overflow: auto; }
    .st-transfer-summary { margin: 0; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
    .st-transfer-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .st-transfer-row { display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-card); font-size: var(--fs-small); }
    .st-transfer-row.is-skip { color: var(--text-muted); }
    .st-transfer-row.is-error { border-color: var(--danger); }
    .st-transfer-row code { font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
    .st-transfer-values { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
    .st-transfer-values .is-new { color: var(--accent-ink); font-weight: 600; }
    .st-transfer-hint { margin: 0; color: var(--text-dim); font-size: var(--fs-micro); line-height: var(--lh-micro); }
    `,Jf=`
    .sh-health { display: flex; flex-direction: column; gap: var(--s2); padding: 10px 12px; border: 1px solid var(--warning); border-radius: var(--r-card); background: var(--warning-soft); }
    .sh-health.has-invalid { border-color: var(--danger); background: var(--danger-soft); }
    .sh-health-head { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
    .sh-health-toggle { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; padding: 0; border: 0; background: none; color: var(--text); text-align: left; cursor: pointer; }
    .sh-health-toggle:hover { color: var(--accent-ink); }
    .sh-health-toggle .i { --sz: 14px; flex: none; color: var(--text-muted); transition: transform var(--dur-fast) var(--ease-out); }
    .sh-health-toggle[aria-expanded="true"] .i { transform: rotate(180deg); }
    .sh-health-summary { font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); font-weight: 600; overflow-wrap: anywhere; }
    .sh-health-list { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
    .sh-health-row { display: flex; align-items: baseline; gap: var(--s2); flex-wrap: wrap; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); font-size: var(--fs-small); line-height: var(--lh-small); }
    .sh-health-kind { flex: none; padding: 0 6px; border-radius: var(--r-pill); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
    .sh-health-row[data-health="unknown"] .sh-health-kind { background: var(--warning-soft); color: var(--warning-ink); }
    .sh-health-row[data-health="invalid"] .sh-health-kind { background: var(--danger-soft); color: var(--danger-ink); }
    .sh-health-row[data-health="deprecated"] .sh-health-kind { background: var(--surface-2); color: var(--text-muted); }
    .sh-health-row code { font-family: var(--font-mono); font-size: var(--fs-mono); overflow-wrap: anywhere; }
    .sh-health-detail { color: var(--text-muted); overflow-wrap: anywhere; }
    .sh-health .btn-ghost { color: var(--text); }
    `;function Yf(e,t){return e.key in t?t[e.key]:e.value}function Xf(e,t){if(e.kind===`number`){let n=typeof t==`string`&&!t.trim()?NaN:Number(t);return!Object.is(n,e.value)}return t!==e.value}function Zf(e,t){switch(e.kind){case`boolean`:return typeof t==`boolean`?null:`Включи или выключи`;case`number`:return typeof t==`string`&&!t.trim()?`Введи число`:Number.isFinite(Number(t))?null:`Введи число`;case`select`:return e.options?.includes(String(t))?null:`Выбери значение из списка`;case`string`:return typeof t==`string`&&t.trim()?null:`Строка не может быть пустой`;case`secret`:return t===`<secret>`?`Заглушка <secret> - не секрет: введи новое значение`:typeof t==`string`&&t?null:`Введи новый секрет`}}function Qf(e,t){let n=t.trim().toLowerCase();return!n||[e.key,e.description,(e.options??[]).join(` `)].join(` `).toLowerCase().includes(n)}function $f({field:e,draft:t,dirty:n,error:r,saving:i,secretOpen:a,onChange:o,onSave:s,onReset:c,onToggleSecret:l}){let u=`setall-`+e.key.replace(/[^a-z0-9]+/gi,`-`),f=u+`-label`,p=u+`-desc`,m=u+`-error`,h=r?p+` `+m:p,g=(()=>{switch(e.kind){case`boolean`:return(0,d.jsxs)(`label`,{className:`switch`,children:[(0,d.jsx)(`input`,{id:u,type:`checkbox`,checked:t===!0,"aria-labelledby":f,"aria-describedby":h,onChange:e=>o(e.target.checked)}),(0,d.jsx)(`span`,{className:`switch-track`})]});case`number`:{let n=hf(e.key),i=(0,d.jsx)(`input`,{id:u,className:`input`,type:`number`,value:typeof t==`number`?t:String(t),"aria-labelledby":f,"aria-describedby":h,"aria-invalid":!!r,onChange:e=>o(e.target.value)});return n?(0,d.jsxs)(`div`,{className:`setall-unit`,children:[i,(0,d.jsx)(`span`,{children:n})]}):i}case`select`:return(0,d.jsx)(`select`,{id:u,className:`select`,value:String(t),"aria-labelledby":f,"aria-describedby":h,"aria-invalid":!!r,onChange:e=>o(e.target.value),children:(e.options??[]).map(e=>(0,d.jsx)(`option`,{value:e,children:e},e))});case`string`:return(0,d.jsx)(`input`,{id:u,className:`input`,type:`text`,value:String(t),"aria-labelledby":f,"aria-describedby":h,"aria-invalid":!!r,onChange:e=>o(e.target.value)});case`secret`:return(0,d.jsxs)(`div`,{className:`setall-secret`,children:[(0,d.jsx)(`code`,{className:`setall-secret-value`+(e.value===``?` is-empty`:``),children:e.value===``?`не задан`:String(e.value)}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,"aria-expanded":a,onClick:l,children:a?`Скрыть ввод`:`Задать`}),a?(0,d.jsx)(`input`,{id:u,className:`input`,type:`password`,autoComplete:`off`,spellCheck:!1,placeholder:`Новый секрет`,value:typeof t==`string`&&t!==`<secret>`?t:``,"aria-labelledby":f,"aria-describedby":h,"aria-invalid":!!r,onChange:e=>o(e.target.value)}):null]})}})();return(0,d.jsxs)(`div`,{className:`setall-row`+(r?` has-error`:``),"data-setting":e.key,children:[(0,d.jsxs)(`div`,{className:`setall-row-head`,children:[(0,d.jsx)(`span`,{className:`setall-key`,id:f,children:e.key}),(0,d.jsx)(`span`,{className:`setall-kind`,children:mf(e.kind)})]}),(0,d.jsx)(`p`,{className:`setall-desc`,id:p,children:e.description}),(0,d.jsx)(`div`,{className:`setall-control`,children:g}),(0,d.jsxs)(`p`,{className:`setall-default`,children:[`По умолчанию: `,(0,d.jsx)(`code`,{children:gf(e.defaultValue)})]}),r?(0,d.jsx)(`p`,{className:`setall-error`,id:m,role:`alert`,children:r}):null,n||r?(0,d.jsxs)(`div`,{className:`setall-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-primary btn-sm`,type:`button`,onClick:s,disabled:i,children:i?`Сохраняю…`:`Сохранить`}),(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:c,disabled:i,children:`Сбросить к дефолту`})]}):null]})}var ep=`orchestrator-settings.json`;function tp(e,t){let n=URL.createObjectURL(new Blob([t],{type:`application/json`})),r=document.createElement(`a`);r.href=n,r.download=e,document.body.appendChild(r),r.click(),r.remove(),URL.revokeObjectURL(n)}function np(e){return e===null?`∅`:gf(e)}function rp({plan:e,applying:t,onCancel:n,onApply:r}){let i=!e.result||e.result.applied.length===0||t;return(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:()=>{t||n()}}),(0,d.jsxs)(`div`,{className:`modal st-transfer-modal`,role:`dialog`,"aria-modal":`true`,"aria-labelledby":`st-transfer-title`,children:[(0,d.jsx)(`div`,{className:`modal-head`,children:(0,d.jsx)(`h2`,{className:`modal-title`,id:`st-transfer-title`,children:`Импорт настроек`})}),(0,d.jsxs)(`div`,{className:`modal-body st-transfer-body`,children:[e.result?(0,d.jsxs)(`p`,{className:`st-transfer-summary`,role:`status`,children:[`Изменится `,e.result.applied.length,`, пропущено `,e.result.skipped.length,`, без изменений `,e.result.unchanged.length,`.`]}):null,(0,d.jsxs)(`ul`,{className:`st-transfer-list`,"aria-label":`План импорта`,children:[(e.result?.applied??[]).map(t=>(0,d.jsxs)(`li`,{className:`st-transfer-row`+(e.errors[t.key]?` is-error`:``),"data-transfer-key":t.key,children:[(0,d.jsx)(`code`,{children:t.key}),(0,d.jsxs)(`span`,{className:`st-transfer-values`,children:[(0,d.jsx)(`span`,{children:np(t.old)}),`→`,(0,d.jsx)(`span`,{className:`is-new`,children:np(t.new)})]}),e.errors[t.key]?(0,d.jsx)(`p`,{className:`st-transfer-error`,role:`alert`,children:e.errors[t.key]}):null]},t.key)),(e.result?.skipped??[]).map(e=>(0,d.jsxs)(`li`,{className:`st-transfer-row is-skip`,"data-transfer-key":e.key,children:[(0,d.jsx)(`code`,{children:e.key}),(0,d.jsx)(`span`,{className:`st-transfer-values`,children:e.reason})]},e.key)),e.result===null?e.entries.map(t=>(0,d.jsxs)(`li`,{className:`st-transfer-row`+(e.errors[t.key]?` is-error`:``),"data-transfer-key":t.key,children:[(0,d.jsx)(`code`,{children:t.key}),e.errors[t.key]?(0,d.jsx)(`p`,{className:`st-transfer-error`,role:`alert`,children:e.errors[t.key]}):null]},t.key)):null]}),e.result&&e.result.unchanged.length?(0,d.jsxs)(`p`,{className:`st-transfer-hint`,children:[`Без изменений: `,e.result.unchanged.join(`, `)]}):null]}),(0,d.jsx)(`div`,{className:`modal-foot`,children:(0,d.jsxs)(`div`,{className:`modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,disabled:t,onClick:n,children:`Отмена`}),(0,d.jsx)(`button`,{className:`btn btn-primary`,type:`button`,disabled:i,onClick:r,children:t?`Применяю…`:`Применить`})]})})]})]})}function ip({tools:e,download:t=tp,onApplied:n}){let r=(0,u.useMemo)(()=>e??Gf(),[e]),i=(0,u.useRef)(null),[a,o]=(0,u.useState)(null),[s,c]=(0,u.useState)(null),[l,f]=(0,u.useState)(null),[p,m]=(0,u.useState)(null),h=async()=>{o(`export`),f(null),c(null);try{let e=await r.exportSettings();t(ep,Vf(e));let n=e.filter(e=>e.value===Zd).length;c(`Экспорт: `+e.length+` ключей`+(n?`, секретов замаскировано: `+n:``)+`.`)}catch(e){f(Pn(e))}finally{o(null)}},g=e=>{let t=Nn(e);return{field:typeof t.details?.field==`string`?t.details.field:null,message:Pn(e)}},_=async e=>{o(`plan`),f(null),c(null);let t=null;try{t=Bf(await e.text());let n=await r.importSettings(t,{dryRun:!0});m({entries:t,result:n,errors:{}})}catch(e){let{field:n,message:r}=g(e);t&&n?m({entries:t,result:null,errors:{[n]:r}}):f(r)}finally{o(null)}},v=async()=>{if(p){o(`apply`);try{let e=await r.importSettings(p.entries,{dryRun:!1});m(null),c(`Импорт: применено `+e.applied.length+`, пропущено `+e.skipped.length+`, без изменений `+e.unchanged.length+`.`),n?.()}catch(e){let{field:t,message:n}=g(e);m(e=>e&&t?{...e,errors:{...e.errors,[t]:n}}:e),t||f(n)}finally{o(null)}}};return(0,d.jsxs)(`div`,{className:`st-transfer`,"aria-label":`Перенос настроек`,children:[(0,d.jsx)(`style`,{children:qf}),(0,d.jsxs)(`div`,{className:`st-transfer-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`h3`,{children:`Перенос настроек`}),(0,d.jsx)(`p`,{children:`Секреты в экспорте маскируются; импорт сначала показывает план «было → станет».`})]}),(0,d.jsxs)(`div`,{className:`st-transfer-actions`,children:[(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,disabled:a!==null,onClick:()=>void h(),children:[(0,d.jsx)(`i`,{className:`i i-arrow-down`,"aria-hidden":`true`}),`Экспорт`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,disabled:a!==null,onClick:()=>i.current?.click(),children:[(0,d.jsx)(`i`,{className:`i i-upload`,"aria-hidden":`true`}),`Импорт`]})]})]}),(0,d.jsx)(`input`,{ref:i,className:`sr-only`,type:`file`,accept:`application/json,.json`,"aria-label":`Файл настроек для импорта`,onChange:e=>{let t=e.target.files?.[0];e.target.value=``,t&&_(t)}}),l?(0,d.jsx)(`p`,{className:`st-transfer-error`,role:`alert`,children:l}):null,s?(0,d.jsx)(`p`,{className:`setall-notice`,role:`status`,children:s}):null,p?(0,d.jsx)(rp,{plan:p,applying:a===`apply`,onCancel:()=>m(null),onApply:()=>void v()}):null]})}function ap({health:e}){let[t,n]=(0,u.useState)(!1),[r,i]=(0,u.useState)(!1),a=(0,u.useId)(),o=e.unknown.length+e.invalid.length+e.deprecated.length;if(r||o===0)return null;let s=`unknown `+e.unknown.length+` · invalid `+e.invalid.length+` · deprecated `+e.deprecated.length;return(0,d.jsxs)(`section`,{className:`sh-health`+(e.invalid.length?` has-invalid`:``),"aria-label":`Здоровье реестра настроек`,children:[(0,d.jsx)(`style`,{children:Jf}),(0,d.jsxs)(`div`,{className:`sh-health-head`,children:[(0,d.jsxs)(`button`,{className:`sh-health-toggle`,type:`button`,"aria-expanded":t,"aria-controls":a,onClick:()=>n(e=>!e),children:[(0,d.jsx)(`i`,{className:`i i-chev-down`,"aria-hidden":`true`}),(0,d.jsx)(`span`,{className:`sh-health-summary`,children:s})]}),(0,d.jsx)(`button`,{className:`btn btn-ghost btn-sm`,type:`button`,onClick:()=>i(!0),children:`Скрыть`})]}),t?(0,d.jsxs)(`ul`,{className:`sh-health-list`,id:a,"aria-label":`Проблемы реестра настроек`,children:[e.unknown.map(e=>(0,d.jsxs)(`li`,{className:`sh-health-row`,"data-health":`unknown`,children:[(0,d.jsx)(`span`,{className:`sh-health-kind`,children:`unknown`}),(0,d.jsx)(`code`,{children:e.key}),(0,d.jsx)(`span`,{className:`sh-health-detail`,children:e.preview})]},`unknown:`+e.key)),e.invalid.map(e=>(0,d.jsxs)(`li`,{className:`sh-health-row`,"data-health":`invalid`,children:[(0,d.jsx)(`span`,{className:`sh-health-kind`,children:`invalid`}),(0,d.jsx)(`code`,{children:e.key}),(0,d.jsx)(`span`,{className:`sh-health-detail`,children:e.error})]},`invalid:`+e.key)),e.deprecated.map(e=>(0,d.jsxs)(`li`,{className:`sh-health-row`,"data-health":`deprecated`,children:[(0,d.jsx)(`span`,{className:`sh-health-kind`,children:`deprecated`}),(0,d.jsx)(`code`,{children:e}),(0,d.jsx)(`span`,{className:`sh-health-detail`,children:`ключ устарел, значение больше не читается`})]},`deprecated:`+e))]}):null]})}function op({tools:e,healthTools:t}){let n=(0,u.useMemo)(()=>e??pf(),[e]),r=(0,u.useMemo)(()=>t??Af(),[t]),[i,a]=(0,u.useState)(null),[o,s]=(0,u.useState)(null),[c,l]=(0,u.useState)(0),[f,p]=(0,u.useState)(``),[m,h]=(0,u.useState)({}),[g,_]=(0,u.useState)({}),[v,y]=(0,u.useState)({}),[b,x]=(0,u.useState)({}),[S,C]=(0,u.useState)(null),[w,T]=(0,u.useState)(null);(0,u.useEffect)(()=>{let e=!1;return a(null),s(null),n.list().then(t=>{e||(a(t),h({}),_({}))},t=>{e||s(Pn(t))}),()=>{e=!0}},[n,c]),(0,u.useEffect)(()=>{let e=!1;return r.check().then(t=>{e||T(t)},()=>{e||T(null)}),()=>{e=!0}},[r,c]);let E=(0,u.useMemo)(()=>(i??[]).filter(e=>Qf(e,f)),[i,f]),D=(0,u.useMemo)(()=>_f(E),[E]),O=(e,t)=>{h(n=>({...n,[e]:t})),_(t=>{if(!(e in t))return t;let n={...t};return delete n[e],n}),C(null)},k=async e=>{let t=Yf(e,m),r=Zf(e,t);if(r){_(t=>({...t,[e.key]:r}));return}let i=e.kind===`number`?Number(t):t;y(t=>({...t,[e.key]:!0})),_(t=>{let n={...t};return delete n[e.key],n});try{let t=await n.set(e.key,i);a(e=>e?.map(e=>e.key===t.key?t:e)??[t]),h(t=>{let n={...t};return delete n[e.key],n}),x(t=>({...t,[e.key]:!1})),C(`Сохранено: `+e.key)}catch(t){_(n=>({...n,[e.key]:Pn(t)}))}finally{y(t=>({...t,[e.key]:!1}))}};return(0,d.jsxs)(`section`,{className:`setall`,"aria-label":`Все настройки`,children:[(0,d.jsx)(`style`,{children:Kf}),(0,d.jsxs)(`div`,{className:`setall-head`,children:[(0,d.jsx)(`h2`,{children:`Все настройки`}),(0,d.jsx)(`p`,{children:`Реестр §6.6: значение, тип, дефолт и описание каждого ключа. Секреты показываются заглушкой.`})]}),w?(0,d.jsx)(ap,{health:w}):null,(0,d.jsxs)(`div`,{className:`setall-toolbar`,children:[(0,d.jsx)(`input`,{className:`input setall-search`,type:`search`,placeholder:`Поиск по ключу или описанию`,"aria-label":`Поиск по настройкам`,value:f,disabled:i===null,onChange:e=>p(e.target.value)}),(0,d.jsx)(`span`,{className:`setall-count`,role:`status`,children:i===null?`…`:E.length+` из `+i.length})]}),(0,d.jsx)(ip,{onApplied:()=>l(e=>e+1)}),S?(0,d.jsx)(`p`,{className:`setall-notice`,role:`status`,children:S}):null,o?(0,d.jsxs)(`div`,{className:`setall-state is-error`,role:`alert`,children:[(0,d.jsx)(`span`,{children:o}),(0,d.jsx)(`button`,{className:`btn btn-secondary btn-sm`,type:`button`,onClick:()=>l(e=>e+1),children:`Повторить`})]}):i===null?(0,d.jsx)(`p`,{className:`setall-state`,role:`status`,children:`Загружаю настройки…`}):D.length===0?(0,d.jsxs)(`p`,{className:`setall-empty`,children:[`Ничего не найдено`,f.trim()?` по «`+f.trim()+`»`:``,`.`]}):D.map(e=>(0,d.jsxs)(`section`,{className:`setall-group`,"aria-label":`Группа `+e.prefix,children:[(0,d.jsxs)(`h3`,{className:`setall-group-title`,children:[e.prefix,(0,d.jsx)(`span`,{className:`count-chip`,children:e.fields.length})]}),e.fields.map(e=>{let t=Yf(e,m);return(0,d.jsx)($f,{field:e,draft:t,dirty:Xf(e,t),error:g[e.key],saving:v[e.key]===!0,secretOpen:b[e.key]===!0,onChange:t=>O(e.key,t),onSave:()=>void k(e),onReset:()=>O(e.key,e.defaultValue),onToggleSecret:()=>x(t=>({...t,[e.key]:!t[e.key]}))},e.key)})]},e.prefix))]})}var sp={access:`/settings/access`,experiments:`/settings/experiments`},cp=new Set(Object.values(sp));function lp(e){let t=new DOMParser().parseFromString(e,`text/html`);t.querySelectorAll(`.set-nav-item[data-nav]`).forEach(e=>{let t=sp[e.getAttribute(`data-nav`)??``];t&&e.setAttribute(`href`,t)});let n=t.querySelector(`.settings-content`);if(n){let e=t.createElement(`div`);e.dataset.settingsLive=``,n.prepend(e)}return t.body.innerHTML}function up(){let e=nt(),t=(0,u.useRef)(null),[n,r]=(0,u.useState)(null);return(0,u.useEffect)(()=>{r(t.current?.querySelector(`[data-settings-live]`)??null)},[]),(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{ref:t,children:(0,d.jsx)(Li,{screenKey:`06-settings`,state:`models`,transform:lp,interceptHref:t=>cp.has(t)?(e(t),!0):!1})}),n?(0,f.createPortal)((0,d.jsx)(op,{}),n):null]})}var dp=`X-Orchestrator-Token`;function fp(e){if(e.ok)return e;throw H(e)}function pp(e){let t=e.tokenSet,n=e.dataAuth;if(typeof t!=`boolean`||typeof n!=`boolean`)throw U(`Ответ auth-инструмента без статуса токена`);return{tokenSet:t,dataAuth:n}}function mp(e,t){let n=e.token;if(n===null&&t)return null;if(typeof n!=`string`||!n)throw U(`Ответ auth-инструмента без токена`);return n}function hp(e){let t=(t,n)=>e.call(t,n);return{async status(){return pp(fp(await t(`access_status`,{})))},async showTokenOnce(){return mp(fp(await t(`access_token_show`,{})),!0)},async reissueToken(){let e=mp(fp(await t(`access_token_reissue`,{})),!1);if(e===null)throw U(`Перевыпуск не вернул токен`);return e},async setDataAuth(e){return pp(fp(await t(`access_auth_set`,{enabled:e})))}}}var gp=0;function _p(){let e=new Uint8Array(32),t=globalThis.crypto;if(t&&typeof t.getRandomValues==`function`)t.getRandomValues(e);else{for(let t=0;t<e.length;t+=1)e[t]=(t*31+gp)%256;gp+=1}let n=``;for(let t of e)n+=String.fromCharCode(t);return btoa(n).replace(/\+/g,`-`).replace(/\//g,`_`).replace(/=+$/,``)}function vp(e={}){return{ok:!0,...e}}function yp(e,t,n){let r={ok:!1,code:e,message:t};return n&&(r.hint=n),r}function bp(e={}){let t=e.tokenSet??!1,n=e.dataAuth??!1,r=t?e.token??null:null,i=[],a=()=>({tokenSet:t,dataAuth:n}),o={access_status:()=>vp({tokenSet:t,dataAuth:n}),access_token_show:()=>t?vp({token:null,tokenSet:!0}):(r=_p(),t=!0,vp({token:r,tokenSet:!0})),access_token_reissue:()=>(r=_p(),t=!0,vp({token:r,tokenSet:!0})),access_auth_set:e=>e.enabled&&!t?yp(`TOKEN_REQUIRED`,`Сначала задай токен: иначе data-интерфейс закроется даже для loopback`,`Сгенерируй токен кнопкой «Показать один раз»`):(n=e.enabled,vp({tokenSet:t,dataAuth:n}))};return{call:async(e,t)=>(i.push({name:e,args:t}),o[e](t)),status:a,accepts:e=>t&&r!==null&&e===r,calls:()=>i}}var xp={tokenSet:!1,dataAuth:!1};function Sp(e){return e instanceof Error&&e.message?e.message:`Не удалось выполнить действие`}function Cp(e,t,n){return e?`Data-интерфейс: `+(t?`токен задан`:`токен не задан`):n?`Data-интерфейс: статус не загружен`:`Data-интерфейс: проверяю токен…`}async function wp(e){try{if(typeof navigator<`u`&&navigator.clipboard?.writeText)return await navigator.clipboard.writeText(e),!0}catch{}return!1}function Tp({tools:e}){let t=(0,u.useMemo)(()=>e??hp(bp()),[e]),[n,r]=(0,u.useState)(xp),[i,a]=(0,u.useState)(!1),[o,s]=(0,u.useState)(0),[c,l]=(0,u.useState)(null),[f,p]=(0,u.useState)(!1),[m,h]=(0,u.useState)(!1),[g,_]=(0,u.useState)(null),[v,y]=(0,u.useState)(null),[b,x]=(0,u.useState)(!1);(0,u.useEffect)(()=>{let e=!1;return a(!1),t.status().then(t=>{e||(r(t),y(null),a(!0))},t=>{e||y(Sp(t))}),()=>{e=!0}},[t,o]);let S=async e=>{h(!0),y(null);try{await e()}catch(e){y(Sp(e))}finally{h(!1)}},C=()=>S(async()=>{_(null);let e=await t.showTokenOnce();e?(l(e),x(!1),r(e=>({...e,tokenSet:!0})),_(`Токен покажется один раз: сохрани его - после закрытия поля его не вернуть.`)):_(`Токен уже задан: значение не восстанавливается - только перевыпуск.`)}),w=()=>S(async()=>{p(!1),_(null);let e=await t.reissueToken();l(e),x(!1),r(e=>({...e,tokenSet:!0})),_(`Старый токен больше не работает. Новый покажется один раз.`)}),T=()=>{l(null),x(!1),_(`Токен скрыт: снова его покажет только перевыпуск.`)},E=e=>S(async()=>{_(null);let n=await t.setDataAuth(e);r(n),_(e?`access.dataAuth включён: токен обязателен и с loopback.`:`access.dataAuth выключен: loopback ходит без токена.`)});return(0,d.jsxs)(`section`,{className:`set-pane`,"data-pane":`access`,"aria-label":`Доступ`,children:[(0,d.jsxs)(`div`,{className:`set-head`,children:[(0,d.jsx)(`h2`,{children:`Доступ`}),(0,d.jsx)(`p`,{children:`Токен data-интерфейса и тумблер access.dataAuth. Значение показывается один раз, на сервере хранится только его хэш.`})]}),(0,d.jsxs)(`div`,{className:`access-card`,children:[(0,d.jsx)(`div`,{className:`access-card-head`,children:(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`div`,{className:`option-title`,children:`Data-интерфейс`}),(0,d.jsxs)(`p`,{className:`option-desc`,children:[`Доступ к данным оркестратора по заголовку `,dp,`.`]})]})}),(0,d.jsx)(`p`,{className:`access-status`,children:Cp(i,n.tokenSet,v)}),c?(0,d.jsxs)(`div`,{className:`field access-token-field`,children:[(0,d.jsx)(`label`,{className:`field-label`,htmlFor:`data-token`,children:`Токен (показывается один раз)`}),(0,d.jsxs)(`div`,{className:`password-field`,children:[(0,d.jsx)(`input`,{id:`data-token`,className:`input`,type:`password`,value:c,readOnly:!0,autoComplete:`off`,spellCheck:!1}),(0,d.jsx)(`button`,{className:`btn-icon password-eye`,type:`button`,onClick:T,"aria-label":`Скрыть токен`,children:(0,d.jsx)(`i`,{className:`i i-close`,"aria-hidden":`true`})})]}),(0,d.jsx)(`span`,{className:`field-hint`,children:`Закрой поле - и значение не вернуть: на сервере только хэш.`})]}):(0,d.jsx)(`p`,{className:`field-hint`,children:n.tokenSet?`Токен задан: значение не показывается, сервер хранит его хэшем.`:`Токен ещё не создан.`}),(0,d.jsxs)(`div`,{className:`access-check`,children:[(0,d.jsxs)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:C,disabled:m||!i||n.tokenSet,children:[(0,d.jsx)(`i`,{className:`i i-eye`,"aria-hidden":`true`}),`Показать один раз`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:()=>p(!0),disabled:m||!i,children:[(0,d.jsx)(`i`,{className:`i i-refresh`,"aria-hidden":`true`}),`Перевыпустить`]}),(0,d.jsxs)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:async()=>{if(!c)return;let e=await wp(c);x(e),e||y(`Не удалось скопировать: выдели токен в поле и скопируй вручную.`)},disabled:!c||m,children:[(0,d.jsx)(`i`,{className:`i i-copy`,"aria-hidden":`true`}),b?`Скопировано`:`Скопировать`]})]}),n.tokenSet&&!c&&(0,d.jsx)(`p`,{className:`field-hint`,children:`Токен уже задан: показ погаснет - значение не восстанавливается, только перевыпуск.`}),g&&(0,d.jsx)(`p`,{className:`field-hint`,role:`status`,children:g}),v&&(0,d.jsxs)(`p`,{className:`field-hint`,role:`alert`,children:[v,!i&&(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:()=>{y(null),s(e=>e+1)},children:`Повторить`})]})]}),(0,d.jsxs)(`div`,{className:`access-card`,children:[(0,d.jsxs)(`div`,{className:`access-card-head`,children:[(0,d.jsxs)(`div`,{children:[(0,d.jsx)(`div`,{className:`option-title`,children:`Требовать токен`}),(0,d.jsx)(`p`,{className:`option-desc`,children:`Тумблер access.dataAuth: токен обязателен даже с loopback-адреса. Выключен - loopback ходит без токена.`})]}),(0,d.jsxs)(`label`,{className:`switch`,children:[(0,d.jsx)(`input`,{type:`checkbox`,checked:n.dataAuth,disabled:m||!i||!n.tokenSet,onChange:e=>E(e.target.checked),"aria-label":`access.dataAuth: требовать токен для data-интерфейса`}),(0,d.jsx)(`span`,{className:`switch-track`})]})]}),!n.tokenSet&&(0,d.jsx)(`p`,{className:`field-hint`,children:`Сначала задай токен: включённый тумблер без токена закроет доступ даже с loopback.`})]}),f&&(0,d.jsxs)(d.Fragment,{children:[(0,d.jsx)(`div`,{className:`modal-backdrop`,"aria-hidden":`true`,onClick:()=>p(!1)}),(0,d.jsxs)(`div`,{className:`modal nc-modal confirm-modal`,role:`alertdialog`,"aria-modal":`true`,"aria-labelledby":`reissue-token-title`,"aria-describedby":`reissue-token-text`,children:[(0,d.jsx)(`div`,{className:`modal-head`,children:(0,d.jsx)(`h1`,{className:`modal-title`,id:`reissue-token-title`,children:`Перевыпустить токен?`})}),(0,d.jsxs)(`div`,{className:`nc-body`,children:[(0,d.jsx)(`p`,{id:`reissue-token-text`,children:`Старый токен перестанет работать: клиенты с ним получат 401.`}),(0,d.jsx)(`p`,{className:`muted`,children:`Новый токен покажется один раз - сохрани его сразу.`})]}),(0,d.jsx)(`div`,{className:`modal-foot`,children:(0,d.jsxs)(`div`,{className:`modal-actions`,children:[(0,d.jsx)(`button`,{className:`btn btn-secondary`,type:`button`,onClick:()=>p(!1),children:`Отмена`}),(0,d.jsx)(`button`,{className:`btn btn-primary`,type:`button`,onClick:w,disabled:m,children:`Перевыпустить`})]})})]})]})]})}var Ep=`<div class="panel-full" id="panel">
        <!-- S1 · каркас: хедер 56 -->
        <header class="app-header">
          <a class="app-brand" href="#" data-action="noop" aria-label="Оркестратор - каркас панели">
            <span class="app-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="2.4"/>
                <circle cx="5" cy="6" r="1.8"/>
                <circle cx="19" cy="6" r="1.8"/>
                <circle cx="5" cy="18" r="1.8"/>
                <circle cx="19" cy="18" r="1.8"/>
                <path d="M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9"/>
              </svg>
            </span>
            <span class="app-brand-name">Оркестратор</span>
          </a>
    
          <nav class="app-tabs" id="tabs" data-active="board" aria-label="Разделы оркестратора">
            <a class="app-tab t-board" href="#board" data-tab="board">Доска</a>
            <a class="app-tab t-metrics" href="#metrics" data-tab="metrics">Метрики</a>
            <a class="app-tab t-journal" href="#journal" data-tab="journal">Журнал</a>
            <a class="app-tab t-settings" href="#settings" data-tab="settings">Настройки</a>
          </nav>
    
          <div class="app-header-right">
            <button class="app-project" type="button" data-action="project" aria-label="Проект: meal-provisioning">
              <i class="i i-folder" aria-hidden="true"></i>
              <span class="app-project-name">meal-provisioning</span>
              <i class="i i-chev-down" aria-hidden="true"></i>
            </button>
            <button class="btn-icon tip" id="theme-toggle" type="button" data-tip="Тема: светлая" aria-label="Переключить тему">
              <i class="i i-moon" id="theme-icon" aria-hidden="true"></i>
            </button>
            <button class="btn-icon tip" id="view-toggle" type="button" data-tip="Показать боковую панель S7" aria-label="Показать боковую панель">
              <i class="i i-panel-right" aria-hidden="true"></i>
            </button>
            <button class="app-bell" type="button" data-action="notifications" aria-label="Уведомления, 3 непрочитанных">
              <i class="i i-bell" aria-hidden="true"></i>
              <span class="app-bell-count" aria-hidden="true">3</span>
            </button>
            <details class="app-profile">
              <summary class="app-avatar" aria-label="Профиль - DD">DD</summary>
              <div class="app-profile-menu">
                <div class="app-profile-id">
                  <span class="app-avatar" aria-hidden="true">DD</span>
                  <span class="app-profile-meta">
                    <strong>Владелец</strong>
                    <span>DD · meal-provisioning</span>
                  </span>
                </div>
                <a class="app-profile-link" href="#settings" data-profile="settings"><i class="i i-sliders" aria-hidden="true"></i>Настройки оркестратора</a>
                <a class="app-profile-link" href="#notifications" data-profile="notifications"><i class="i i-bell" aria-hidden="true"></i>Уведомления</a>
                <p class="app-profile-foot">Версия 1.0 · локальный режим</p>
              </div>
            </details>
          </div>
        </header>
    
        <main class="content-wrap">
          <!-- S2 · доска -->
          <section class="surface-panel board" id="board-view" aria-label="Доска оркестратора">
            <div class="toolbar">
              <div class="toolbar-left">
                <div class="lever">
                  <span class="lever-label">Релиз</span>
                  <div class="select-wrap">
                    <select class="select" id="release-select" aria-label="Активный релиз"></select>
                    <i class="i i-chev-down" aria-hidden="true"></i>
                  </div>
                </div>
    
                <div class="lever">
                  <span class="lever-label">Режим</span>
                  <div class="seg" id="mode-seg" role="group" aria-label="Режим работы">
                    <button type="button" data-mode="kanban" class="is-active" aria-pressed="true">Канбан</button>
                    <button type="button" data-mode="release" aria-pressed="false">Релиз</button>
                  </div>
                </div>
    
                <label class="switch">
                  <input type="checkbox" id="intake-switch" checked>
                  <span class="switch-track"></span>
                  <span>Приём из Triage</span>
                </label>
    
                <label class="switch">
                  <input type="checkbox" id="manual-switch">
                  <span class="switch-track"></span>
                  <span>Ручной режим</span>
                </label>
    
                <button class="btn btn-ghost d1-stop" id="stop-btn" type="button" aria-pressed="false">
                  <i class="i i-stop" aria-hidden="true"></i>
                  <span>Стоп</span>
                </button>
              </div>
    
              <div class="toolbar-right">
                <button class="tool-chip is-on" type="button" data-auto="push" aria-pressed="true"><span class="dot"></span>Авто-пуш</button>
                <button class="tool-chip is-on" type="button" data-auto="merge" aria-pressed="true"><span class="dot"></span>Авто-мерж ПР</button>
                <button class="tool-chip is-on" type="button" data-auto="retries" aria-pressed="true"><span class="dot"></span>Авто-ретраи</button>
                <button class="tool-chip" type="button" data-auto="failover" aria-pressed="false"><span class="dot"></span>Failover модели</button>
    
                <div class="search toolbar-search">
                  <i class="i i-search" aria-hidden="true"></i>
                  <input class="input" id="search-input" type="search" placeholder="Поиск по id, тексту, агенту…" aria-label="Поиск по карточкам">
                  <button class="search-clear" type="button" id="search-clear" aria-label="Очистить поиск"><i class="i i-x" aria-hidden="true"></i></button>
                </div>
    
                <details class="filter-pop" id="filter-pop">
                  <summary class="btn btn-secondary filter-btn">
                    <i class="i i-filter" aria-hidden="true"></i>
                    Фильтры
                    <span class="filter-count" id="filter-count" hidden>0</span>
                  </summary>
                  <div class="filter-panel" role="group" aria-label="Фильтры доски">
                    <div class="filter-panel-head">
                      <h2 class="filter-panel-title">Фильтры</h2>
                      <span class="filter-panel-note" id="filter-note">Активно: 0</span>
                    </div>
                    <p class="filter-panel-hint">Показываются карточки, подходящие под все условия.</p>
    
                    <div class="d1-filter-groups">
                      <fieldset class="d1-filter-group">
                        <legend class="field-label">Тип</legend>
                        <div class="d1-filter-opts">
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="feat"><span>feat</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="bug"><span>bug</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="process"><span>process</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="ci"><span>ci</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="docs"><span>docs</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="type" value="tech"><span>tech</span></label>
                        </div>
                      </fieldset>
    
                      <fieldset class="d1-filter-group">
                        <legend class="field-label">Критичность</legend>
                        <div class="d1-filter-opts">
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="priority" value="P0"><span>P0</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="priority" value="P1"><span>P1</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="priority" value="P2"><span>P2</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="priority" value="P3"><span>P3</span></label>
                        </div>
                      </fieldset>
    
                      <fieldset class="d1-filter-group">
                        <legend class="field-label">Статус</legend>
                        <div class="d1-filter-opts">
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="status" value="running"><span>running</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="status" value="waiting"><span>waiting</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="status" value="blocked"><span>blocked</span></label>
                          <label class="d1-opt"><input class="cb" type="checkbox" data-filter="status" value="done"><span>done</span></label>
                        </div>
                      </fieldset>
                    </div>
    
                    <div class="filter-panel-actions">
                      <button class="btn btn-secondary btn-sm" type="button" id="filter-reset">Сбросить всё</button>
                      <button class="btn btn-primary btn-sm" type="button" id="filter-apply">Применить</button>
                    </div>
                  </div>
                </details>
              </div>
            </div>
    
            <div class="release-line" id="release-line"></div>
            <div class="stop-line" id="stop-line" hidden><i class="i i-alert" aria-hidden="true"></i>Стоп включён: этапы не берут новые карточки · текущие доделывают этап и встают Suspended</div>
            <div class="filters-bar" id="filters-bar" hidden></div>
    
            <div class="board-scroll" aria-label="Колонки доски, прокрутка по горизонтали">
              <div class="columns" id="columns"></div>
            </div>
    
            <footer class="panel-footer">
              <div class="footer-meta" id="footer-meta"></div>
              <button class="btn btn-secondary btn-sm" type="button" id="tick-report">
                <i class="i i-activity" aria-hidden="true"></i>
                Отчёт тика
              </button>
            </footer>
          </section>
    
          <!-- S7 · боковая панель 380 -->
          <section class="s7-stage" id="sidebar-view" hidden aria-label="Боковая панель S7">
            <aside class="sidebar" id="sidebar" aria-label="Оркестратор - боковая панель"></aside>
          </section>
    
          <!-- остальные табы: вне среза D1 -->
          <section class="surface-panel frame-panel" id="placeholder-view" hidden aria-labelledby="ph-title">
            <div class="frame-head">
              <div>
                <span class="eyebrow" id="ph-eyebrow">S4 · Метрики</span>
                <h1 id="ph-title">Метрики</h1>
                <p id="ph-text">Экран поставляется срезом D4.</p>
              </div>
              <div class="frame-tags"><span class="tag">вне среза D1</span></div>
            </div>
            <div class="frame-slot">
              <span class="frame-slot-icon" aria-hidden="true"><i class="i i-chart" id="ph-icon"></i></span>
              <h2 class="frame-slot-title">Каркас и табы уже работают</h2>
              <p class="frame-slot-text">Доска (S2) и боковая панель (S7) - в этом срезе; метрики, журнал и настройки придут с D3/D4.</p>
            </div>
          </section>
        </main>
      </div>
    
      <div class="toast-stack" id="toasts" aria-live="polite" aria-label="Уведомления"></div>`,Dp=s({}),Op=o((()=>{window.MOCK_PANEL={project:`meal-provisioning`,notifications:3,pool:{total:3,busy:2,models:[{name:`Flash`,label:`Flash 4.1`,count:2,busy:2},{name:`Savant`,label:`Savant 1.4`,count:1,busy:0}]},releases:[{id:``,label:`Канбан`,locked:!1,scope:0},{id:`rel-17.12`,label:`rel-17.12`,locked:!0,scope:6},{id:`rel-17.11`,label:`rel-17.11`,locked:!0,scope:9}],columns:[{id:`triage`,title:`Triage`,wip:null},{id:`todo`,title:`Todo`,wip:6},{id:`in_progress`,title:`In Progress`,wip:3},{id:`review`,title:`Review`,wip:4},{id:`testing`,title:`Testing`,wip:4},{id:`pre_release`,title:`Pre-release`,wip:2},{id:`done`,title:`Done`,wip:20},{id:`archive`,title:`Archive`,wip:null}],cards:[{id:`k4702`,columnId:`triage`,type:`bug`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-3o`,estimate:8,title:`Поиск: падает на пустом запросе`},{id:`k4705`,columnId:`triage`,type:`docs`,priority:`P3`,size:`C1`,status:`waiting`,agent:`lead`,estimate:5,title:`README: описать флоу карточки`},{id:`k4708`,columnId:`triage`,type:`bug`,priority:`P1`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:10,title:`Drawer не открывается на 1024 px`},{id:`k4710`,columnId:`triage`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-3o`,estimate:8,title:`Тултип: не показывать на тач`},{id:`k4712`,columnId:`triage`,type:`docs`,priority:`P3`,size:`C1`,status:`waiting`,agent:`lead`,estimate:6,title:`Журнал: примеры событий`},{id:`k4618`,columnId:`todo`,type:`feat`,priority:`P1`,size:`C5`,status:`suspended`,agent:`lead`,estimate:40,title:`EPIC: оркестратор как плагин`,epic:`mint`,stack:3,release:`rel-17.12`},{id:`k4688`,columnId:`todo`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:14,title:`Колонка Done: свёрнутый режим`,release:`rel-17.12`},{id:`k4709`,columnId:`todo`,type:`feat`,priority:`P2`,size:`C2`,status:`waiting`,agent:`coder-1m`,estimate:18,title:`Эпик: расписать срезы`,release:`rel-17.12`},{id:`k4687`,columnId:`in_progress`,type:`feat`,priority:`P1`,size:`C3`,status:`running`,agent:`coder-1m`,estimate:21,title:`Флоу + store: событие двигает карточку`,epic:`mint`,unread:2,release:`rel-17.12`},{id:`k4657`,columnId:`in_progress`,type:`process`,priority:`P0`,size:`C2`,status:`blocked`,agent:`coder-2j`,estimate:35,title:`Ретраи и сбои провайдера`,release:`rel-17.11`},{id:`k4691`,columnId:`in_progress`,type:`tech`,priority:`P2`,size:`C1`,status:`waiting`,agent:`coder-2l`,estimate:12,title:`Pool: убрать MAX_POOL`,epic:`mint`,release:`rel-17.12`},{id:`k4694`,columnId:`review`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:18,title:`Тестовые фикстуры: 30 падений`,release:`rel-17.12`},{id:`k4696`,columnId:`review`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:9,title:`ADR: владелец стека эпика`,release:`rel-17.12`},{id:`k4692`,columnId:`review`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`coder-2l`,estimate:11,title:`ADR: пул и модели`,release:`rel-17.12`},{id:`k4697`,columnId:`testing`,type:`ci`,priority:`P1`,size:`C3`,status:`running`,agent:`coder-2l`,estimate:26,title:`E2E: сценарий эпика`,release:`rel-17.12`},{id:`k4698`,columnId:`testing`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:12,title:`Проверка ретраев на стенде`,release:`rel-17.12`},{id:`k4701`,columnId:`testing`,type:`ci`,priority:`P2`,size:`C2`,status:`running`,agent:`coder-2j`,estimate:19,title:`E2E: пустой Triage`,release:`rel-17.12`},{id:`k4700`,columnId:`pre_release`,type:`feat`,priority:`P1`,size:`C4`,status:`done`,agent:`lead`,estimate:30,title:`Релиз 1.4: выкладка панели`,release:`rel-17.12`},{id:`k4690`,columnId:`done`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`lead`,estimate:10,title:`CI: зелёный прогон после мержа`},{id:`k4664`,columnId:`done`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:13,title:`Метрики: округление k`},{id:`k4576`,columnId:`done`,type:`process`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-3o`,estimate:8,title:`Скрипт: отчёт по итерациям`},{id:`k4644`,columnId:`done`,type:`docs`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:6,title:`README: быстрый старт`},{id:`k4638`,columnId:`done`,type:`feat`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:16,title:`Колонка Done: сворачивание`},{id:`k4627`,columnId:`done`,type:`process`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-3o`,estimate:5,title:`Скрипт: чек-лист релиза`},{id:`k4602`,columnId:`done`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:12,title:`CI: кэш для playwright`},{id:`k4596`,columnId:`done`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:14,title:`Поиск: пустой запрос`},{id:`k4603`,columnId:`archive`,type:`bug`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2j`,estimate:9,title:`Поиск: регистр в запросе`},{id:`k4598`,columnId:`archive`,type:`feat`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-1m`,estimate:11,title:`Стрип Triage: подсветка`},{id:`k4591`,columnId:`archive`,type:`docs`,priority:`P2`,size:`C1`,status:`done`,agent:`lead`,estimate:8,title:`ADR: хранение метрик`},{id:`k4587`,columnId:`archive`,type:`ci`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:14,title:`CI: кэш зависимостей`},{id:`k4580`,columnId:`archive`,type:`process`,priority:`P1`,size:`C2`,status:`done`,agent:`coder-3o`,estimate:12,title:`Пул: лимит на модель`},{id:`k4574`,columnId:`archive`,type:`bug`,priority:`P3`,size:`C1`,status:`done`,agent:`coder-2j`,estimate:7,title:`Drawer: фокус на заголовке`},{id:`k4562`,columnId:`archive`,type:`feat`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-1m`,estimate:15,title:`Карточка: бейдж непрочитанных`},{id:`k4555`,columnId:`archive`,type:`process`,priority:`P2`,size:`C2`,status:`done`,agent:`coder-2l`,estimate:10,title:`Журнал: фильтр по агенту`},{id:`k4549`,columnId:`archive`,type:`docs`,priority:`P3`,size:`C1`,status:`done`,agent:`lead`,estimate:6,title:`Runbook: откат релиза`},{id:`k4541`,columnId:`archive`,type:`ci`,priority:`P1`,size:`C3`,status:`done`,agent:`coder-3o`,estimate:20,title:`CI: matrix по Node`}],epicChildren:{k4618:[{cardId:`k4687`,order:1,locked:!1},{cardId:`k4691`,order:2,locked:!1},{cardId:`k4701`,order:3,locked:!0,lockReason:`Доступно после перехода k4691 в Pre-release`}]}}})),kp=s({}),Ap=o((()=>{(function(){"use strict";var e=window.MOCK_PANEL;function t(e,t){return(t||document).querySelector(e)}function n(e,t){return Array.prototype.slice.call((t||document).querySelectorAll(e))}var r={running:`работает`,suspended:`приостановлена`,blocked:`заблокирована`,waiting:`ждёт`,done:`готово`,failed:`сбой`},i=[`todo`,`in_progress`,`review`,`testing`,`pre_release`],a=[`type`,`priority`,`status`];function o(e){return String(e??``).replace(/[&<>"']/g,function(e){return{"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`}[e]})}function s(e,t){return e.indexOf(t)>=0}function c(e,t){var n=e.indexOf(t);return n>=0?e.splice(n,1):e.push(t),e}var l={cards:e.cards.map(function(e){return Object.assign({},e)}),columns:e.columns.map(function(e){return Object.assign({},e)}),releases:e.releases.map(function(e){return Object.assign({},e)}),release:``,mode:`kanban`,intake:!0,manual:!1,stop:!1,autos:{push:!0,merge:!0,retries:!0,failover:!1},search:``,filters:{type:[],priority:[],status:[]},collapsed:[`done`,`archive`],epicOpen:[],sidebarState:`collapsed`,view:`board`,tab:`board`,theme:`light`,drag:null,prerelease:{stage:`idle`,blocked:!1}},u=null,d=0;function f(e){return l.columns.filter(function(t){return t.id===e})[0]||null}function p(e){return l.cards.filter(function(t){return t.id===e})[0]||null}function m(){return l.releases.filter(function(e){return e.id===l.release})[0]||l.releases[0]}function h(e){return l.cards.filter(function(t){return t.columnId===e})}function g(e){if(l.search){var t=l.search.toLowerCase();if((e.id+` `+e.title+` `+e.agent+` `+(e.epic||``)).toLowerCase().indexOf(t)<0)return!1}var n=l.filters;return!(n.type.length&&!s(n.type,e.type)||n.priority.length&&!s(n.priority,e.priority)||n.status.length&&!s(n.status,e.status)||l.release&&s(i,e.columnId)&&e.release!==l.release)}function _(e){return l.cards.filter(function(t){return t.columnId===e&&g(t)})}function v(e,t){t||={};var n=e.stack?`<span class="tc-layers" aria-hidden="true"><i class="tc-layer l2"></i><i class="tc-layer l1"></i></span>`:``,i=e.stack?`<span class="tc-stack" aria-hidden="true"><i class="tc-stack-layer a"></i><i class="tc-stack-layer b"></i><i class="tc-stack-layer c"></i><span class="tc-stack-n">`+e.stack+`</span></span>`:``,a=e.unread?`<span class="tc-unread">`+e.unread+` непрочитанных</span>`:``;return`<article class="task-card`+(t.extraClass?` `+t.extraClass:``)+`" draggable="`+(t.draggable===!1?`false`:`true`)+`" tabindex="0" data-card="`+o(e.id)+`" data-type="`+e.type+`" data-priority="`+e.priority+`" data-status="`+e.status+`" data-epic="`+(e.epic||``)+`" aria-label="`+o(e.id+`: `+e.title+` · `+r[e.status])+`">`+n+`<span class="task-card__surface"><span class="tc-top"><span class="tc-id">`+o(e.id)+`</span><span class="tc-crit"><i class="tc-crit-dot" aria-hidden="true"></i>`+e.priority+`</span><span class="tc-c">`+e.size+`</span></span><span class="tc-title">`+o(e.title)+`</span><span class="tc-meta"><i class="i status-i tc-status" data-status="`+e.status+`" role="img" aria-label="Статус: `+r[e.status]+`"></i><span class="tc-agent">`+o(e.agent)+`</span><span class="tc-time">~`+e.estimate+` мин</span>`+a+`</span></span>`+i+`</article>`}function y(t){var n=s(l.epicOpen,t.id),i=(n&&e.epicChildren[t.id]||[]).map(function(e){var t=p(e.cardId);if(!t)return``;var n=f(t.columnId),i=e.locked?`<span class="d1-order is-locked" aria-hidden="true"><i class="i i-lock"></i></span>`:`<span class="d1-order" aria-hidden="true">`+e.order+`</span>`;return`<div class="d1-epic-child`+(e.locked?` is-locked`:``)+`">`+i+`<div class="d1-epic-child-card"><div class="d1-child-top"><span class="tc-id">`+o(t.id)+`</span><i class="i status-i" data-status="`+t.status+`" role="img" aria-label="Статус: `+r[t.status]+`"></i><span class="d1-child-col">`+o(n.title)+`</span></div><div class="d1-child-title">`+o(t.title)+`</div></div>`+(e.locked?`<span class="d1-lock tip" data-tip="`+o(e.lockReason)+`"><i class="i i-lock" aria-hidden="true"></i></span>`:``)+`</div>`}).join(``);return`<div class="d1-epic`+(n?` is-open`:``)+`" data-epic="`+t.id+`">`+v(t,{extraClass:`d1-stack-card`})+`<div class="d1-epic-children"><div class="d1-epic-children-inner">`+i+`</div></div></div>`}function b(e){var t=!s(l.epicOpen,e);if(c(l.epicOpen,e),C(),t){var n=document.querySelector(`.d1-epic[data-epic="`+e+`"]`);n&&(n.classList.add(`is-opening`),setTimeout(function(){n.classList.remove(`is-opening`)},320))}}function x(){var e=m(),t=l.prerelease,n=`Проверить`,r=!0,i=`Скоуп не закреплён`;return t.stage===`merged`?(n=`Готово`,r=!0,i=`Релиз смержен`):t.stage===`pr`?(n=`Смержить`,r=l.autos.merge||t.blocked,i=l.autos.merge?`Авто-мерж включён`:t.blocked?`Мержи заблокированы`:`Смержить ПР вручную`):t.stage===`pushed`?(n=`Создать ПР`,r=t.blocked,i=`Ветка залита - создать ПР`):t.stage===`checks-green`?(n=`Залить`,r=t.blocked,i=`Проверки зелёные - залить релизную ветку`):t.stage===`checks-running`?(n=`Проверяем…`,r=!0,i=`Проверки идут`):e.locked&&(n=`Проверить`,r=t.blocked,i=`Запустить проверки релиза`),`<div class="d1-col-actions"><button class="btn btn-secondary btn-sm" type="button" data-action="prerelease-main"`+(r?` disabled`:``)+` title="`+i+`">`+n+`</button><button class="btn-icon tip`+(t.blocked?` is-danger`:``)+`" type="button" data-action="toggle-merges" data-tip="`+(t.blocked?`Разблокировать мержи`:`Заблокировать мержи`)+`" aria-pressed="`+t.blocked+`"><i class="i i-lock" aria-hidden="true"></i></button></div>`}function S(e){var t=_(e.id);if(s(l.collapsed,e.id))return`<button class="col-collapsed" type="button" data-action="fold" data-col="`+e.id+`" title="Развернуть `+e.title+`" aria-label="Развернуть `+e.title+`, `+t.length+` карточек"><span class="col-collapsed-n">`+t.length+`</span><span class="col-collapsed-label">`+e.title+`</span><i class="i i-chev-right col-collapsed-chevron" aria-hidden="true"></i></button>`;var n=e.wip?`<span class="col-wip">`+t.length+` / `+e.wip+`</span>`:``,r=`<div class="col-head"><span class="col-name">`+e.title+`</span><span class="count-chip">`+t.length+`</span>`+n+`<button class="col-add" type="button" data-action="new-card" data-col="`+e.id+`" aria-label="Добавить карточку в `+e.title+`"><i class="i i-plus" aria-hidden="true"></i></button><button class="col-fold" type="button" data-action="fold" data-col="`+e.id+`" title="Свернуть колонку `+e.title+`" aria-label="Свернуть колонку `+e.title+`"><i class="i i-chev-left" aria-hidden="true"></i></button></div>`,i=e.id===`pre_release`?x():``,a=t.map(function(e){return e.stack?y(e):v(e)}).join(``),o=e.id===`pre_release`&&l.prerelease.blocked?`<div class="d1-frozen"><i class="i i-lock" aria-hidden="true"></i>скоуп заморожен</div>`:``;return`<section class="column `+(e.id===`triage`?`col-triage`:`col-standard`)+`" data-col="`+e.id+`" aria-label="`+e.title+`">`+r+i+o+`<div class="col-body" data-drop="`+e.id+`">`+a+`</div></section>`}function C(){t(`#columns`).innerHTML=l.columns.map(S).join(``)}function w(){var e=t(`#release-select`);e.innerHTML=l.releases.map(function(e){return`<option value="`+o(e.id)+`"`+(e.id===l.release?` selected`:``)+`>`+o(e.label)+`</option>`}).join(``),n(`#mode-seg [data-mode]`).forEach(function(e){var t=e.dataset.mode===l.mode;e.classList.toggle(`is-active`,t),e.setAttribute(`aria-pressed`,String(t))}),t(`#intake-switch`).checked=l.intake,t(`#manual-switch`).checked=l.manual;var r=t(`#stop-btn`);r.classList.toggle(`is-danger`,l.stop),r.setAttribute(`aria-pressed`,String(l.stop)),n(`.tool-chip[data-auto]`).forEach(function(e){var t=l.autos[e.dataset.auto];e.classList.toggle(`is-on`,t),e.setAttribute(`aria-pressed`,String(t))}),ee()}function T(){var e=m(),n=l.cards.filter(function(t){return t.columnId===`pre_release`&&(!e.id||t.release===e.id)}),r;if(!e.id)r=`Канбан · приём из Triage `+(l.intake?`открыт`:`закрыт`)+` · карточек `+l.cards.length;else{var i=l.prerelease.stage===`idle`?`проверки не запускались`:l.prerelease.stage===`checks-running`?`проверки идут`:`проверки зелёные`;r=e.label+` · `+(e.locked?`скоуп закреплён`:`скоуп не закреплён`)+` (в Pre-release `+n.length+`/`+e.scope+`) · `+i}t(`#release-line`).innerHTML=`<span class="d1-release-dot`+(e.id?` is-release`:``)+`"></span><span>`+o(r)+`</span>`+(l.mode===`release`?`<span class="tag">режим Релиз: скоуп не пополняется сам</span>`:``)+(l.manual?`<span class="tag">ручной режим: owner-этапы ждут решения</span>`:``)}function E(){var n=h(`in_progress`).length,r=l.cards.filter(g).length;t(`#footer-meta`).innerHTML=`<span>карточек `+l.cards.length+`</span><span class="sep">·</span><span>в работе `+n+`</span><span class="sep">·</span><span>пул `+e.pool.busy+`/`+e.pool.total+`</span><span class="sep">·</span><span class="footer-guard"><i class="i i-shield" aria-hidden="true"></i>guard ok</span>`+(r===l.cards.length?``:`<span class="sep">·</span><span>показано `+r+`</span>`)+`<span class="sep">·</span><span>агенты: coder-1m идёт (edit), coder-2j висит 12 мин</span>`}function D(){var e=[];return a.forEach(function(t){l.filters[t].forEach(function(n){e.push({key:t,value:n})})}),e}function O(e){return e.key===`type`?`Тип: `+e.value:e.key===`priority`?`Критичность: `+e.value:`Статус: `+e.value}function k(){var e=D(),n=t(`#filters-bar`);n.hidden=e.length===0,n.innerHTML=e.length?e.map(function(e){return`<span class="filter-chip">`+o(O(e))+` <button type="button" data-action="remove-filter" data-key="`+e.key+`" data-value="`+o(e.value)+`" aria-label="Убрать фильтр `+o(O(e))+`"><i class="i i-x" aria-hidden="true"></i></button></span>`}).join(``)+`<button class="filter-reset" type="button" data-action="reset-filters">Сброс</button>`:``}function ee(){var e=D().length,n=t(`#filter-count`);n.hidden=e===0,n.textContent=e,t(`#filter-note`).textContent=`Активно: `+e}function te(){var t=e.pool;return`<div class="sb-pool" aria-label="Пул: занято `+t.busy+` из `+t.total+`"><span class="sb-pool-label">Пул `+t.busy+`/`+t.total+`</span>`+t.models.map(function(e){for(var t=``,n=0;n<e.count;n++)t+=`<i class="pd`+(n<e.busy?` on`:``)+`"></i>`;return`<span class="sb-pool-group tip" data-tip="`+o(e.label+` - занято `+e.busy+` из `+e.count)+`"><span class="sb-pool-name">`+o(e.name)+`</span><span class="pdots" aria-hidden="true">`+t+`</span></span>`}).join(``)+`</div>`}function ne(e){var t=f(e),n=h(e),r=t.wip?`<span class="sb-group-wip">`+n.length+` / `+t.wip+`</span>`:``;return`<section class="sb-group" aria-label="`+t.title+`"><div class="sb-group-head"><span class="sb-group-name">`+t.title+`</span><span class="count-chip">`+n.length+`</span>`+r+`<button class="col-add" type="button" data-action="new-card" data-col="`+e+`" aria-label="Добавить карточку в `+t.title+`"><i class="i i-plus" aria-hidden="true"></i></button></div><div class="sb-cards" data-drop="`+e+`">`+n.map(function(e){return v(e)}).join(``)+`</div></section>`}function A(e,t){var n=f(e),r=h(e).length;return`<button class="sb-strip tip`+(t===`left`?` sb-strip-left`:``)+`" type="button" data-action="sb-state" data-sb="`+e+`" data-tip="Открыть `+n.title+` - `+r+` карточек" aria-label="Открыть `+n.title+`, `+r+` карточек"><span class="sb-strip-n">`+r+`</span><span class="sb-strip-label">`+n.title+`</span><i class="i `+(t===`left`?`i-chev-right`:`i-chev-left`)+` sb-strip-chevron" aria-hidden="true"></i></button>`}function re(e,t){return`<div class="sb-flyout-head"><span class="sb-flyout-title">`+e+` <span class="count-chip">`+t+`</span></span><button class="btn-icon" type="button" data-action="sb-state" data-sb="collapsed" aria-label="Свернуть"><i class="i i-x" aria-hidden="true"></i></button></div>`}function ie(){var e=h(`triage`);return`<aside class="sb-flyout sb-flyout-left" aria-label="Triage">`+re(`Triage`,e.length)+`<div class="sb-flyout-body"><div class="sb-flyout-list" data-drop="triage">`+e.map(function(e){return v(e)}).join(``)+`</div></div><div class="sb-flyout-foot"><button class="sb-flyout-collapse" type="button" data-action="sb-state" data-sb="collapsed"><i class="i i-arrow-left" aria-hidden="true"></i>Свернуть</button></div></aside>`}function ae(){var e=h(`done`),t=h(`archive`);return`<aside class="sb-flyout sb-flyout-right" aria-label="Done и Archive">`+re(`Done / Archive`,e.length+t.length)+`<nav class="sb-flyout-tabs" aria-label="Готовые и архив"><button class="sb-flyout-tab" type="button" data-tab="done" data-action="sb-state" data-sb="done">Done <span class="count-chip">`+e.length+`</span></button><button class="sb-flyout-tab" type="button" data-tab="archive" data-action="sb-state" data-sb="archive">Archive <span class="count-chip">`+t.length+`</span></button></nav><div class="sb-flyout-body"><div class="sb-flyout-list sb-list-done" data-drop="done">`+e.map(function(e){return v(e)}).join(``)+`</div><div class="sb-flyout-list sb-list-archive" data-drop="archive">`+t.map(function(e){return v(e)}).join(``)+`</div></div><div class="sb-flyout-foot"><button class="sb-flyout-collapse" type="button" data-action="sb-state" data-sb="collapsed"><i class="i i-arrow-right" aria-hidden="true"></i>Свернуть</button></div></aside>`}function oe(e,t,n,r,i){return`<button class="btn-icon tip `+(r?`is-on`:`is-off`)+(i?` `+i:``)+`" type="button" data-action="lever" data-lever="`+e+`" data-tip="`+o(n)+`" aria-label="`+o(n)+`" aria-pressed="`+String(!!r)+`"><i class="i `+t+`" aria-hidden="true"></i></button>`}function j(){return`<div class="sb-levers">`+oe(`mode`,`i-board`,`Режим: `+(l.mode===`kanban`?`Канбан`:`Релиз`),!0)+oe(`intake`,`i-inbox`,`Приём из Triage: `+(l.intake?`открыт`:`закрыт`),l.intake)+oe(`manual`,`i-user`,`Ручной режим: `+(l.manual?`вкл`:`выкл`),l.manual)+oe(`stop`,`i-stop`,`Стоп: `+(l.stop?`вкл`:`выкл`),l.stop,l.stop?`is-danger`:``)+`</div>`}function se(){var e=m();return`<header class="sb-head">`+te()+`<button class="btn btn-ghost sb-open" type="button" data-action="view-board"><i class="i i-expand" aria-hidden="true"></i>Открыть полную</button></header><div class="sb-release"><i class="i i-flag" aria-hidden="true"></i><span>`+o(e.label)+`</span>`+(e.id?`<span class="sb-release-scope">`+(e.locked?`скоуп закреплён`:`скоуп не закреплён`)+`</span>`:``)+`</div><div class="sb-main">`+A(`triage`,`left`)+`<div class="sb-board" aria-label="Центральные колонки доски">`+i.map(ne).join(``)+`</div><div class="sb-strips-right">`+A(`done`,`right`)+A(`archive`,`right`)+`</div><button class="sb-scrim" type="button" data-action="sb-state" data-sb="collapsed" tabindex="-1" aria-hidden="true"></button>`+ie()+ae()+`</div><footer class="sb-foot">`+j()+`</footer>`}function ce(){t(`#sidebar`).innerHTML=se()}var le={metrics:{eyebrow:`S4 · Метрики`,title:`Метрики`,text:`KPI, графики, калибровка и блок экспериментов - экран среза D4.`,icon:`i-chart`,slot:`Экран поставляется срезом D4`},journal:{eyebrow:`S5 · Журнал`,title:`Журнал`,text:`Лента событий с фильтрами, live-паузой и подгрузкой по курсору - срез D4.`,icon:`i-journal`,slot:`Экран поставляется срезом D4`},settings:{eyebrow:`S6 · Настройки`,title:`Настройки`,text:`Все ключи, Соул ролей и мастер добавления модели - срез D3.`,icon:`i-sliders`,slot:`Экран поставляется срезом D3`}};function ue(e){var n=le[e]||le.metrics;t(`#ph-eyebrow`).textContent=n.eyebrow,t(`#ph-title`).textContent=n.title,t(`#ph-text`).textContent=n.text,t(`#ph-icon`).className=`i `+n.icon,t(`#placeholder-view .frame-slot-title`).textContent=n.slot}function de(){var e=l.tab===`board`;t(`#board-view`).hidden=!(e&&l.view===`board`),t(`#sidebar-view`).hidden=!(e&&l.view===`sidebar`),t(`#placeholder-view`).hidden=e,document.documentElement.dataset.state=e&&l.view===`sidebar`?l.sidebarState:`collapsed`,t(`#tabs`).dataset.active=l.tab;var n=t(`#view-toggle`);n.classList.toggle(`is-on`,e&&l.view===`sidebar`),n.dataset.tip=e&&l.view===`sidebar`?`Показать полную доску S1/S2`:`Показать боковую панель S7`}function fe(e){l.tab=e,e!==`board`&&l.view!==`board`&&(l.view=`board`),e!==`board`&&ue(e),de()}function pe(e){l.view=e,e===`sidebar`&&(l.tab=`board`,ce()),de()}function me(e){l.sidebarState=e,document.documentElement.dataset.state=e}function he(){try{var e=localStorage.getItem(`orchestrator-panel-theme`);(e===`dark`||e===`light`)&&(l.theme=e)}catch{}}function ge(){document.documentElement.setAttribute(`data-theme`,l.theme),t(`#theme-icon`).className=`i `+(l.theme===`dark`?`i-sun`:`i-moon`),t(`#theme-toggle`).dataset.tip=`Тема: `+(l.theme===`dark`?`тёмная`:`светлая`)}function _e(){l.theme=l.theme===`dark`?`light`:`dark`;try{localStorage.setItem(`orchestrator-panel-theme`,l.theme)}catch{}ge()}function M(e,n,r){var i=t(`#toasts`);if(!i)return;var a=r===`success`?`i-check`:r===`danger`||r===`warning`?`i-alert`:`i-activity`,s=document.createElement(`div`);s.className=`toast toast--`+(r||`accent`),s.innerHTML=`<div class="toast-head"><i class="i `+a+` toast-icon" aria-hidden="true"></i><span class="toast-title">`+o(e)+`</span></div><div class="toast-row"><span class="toast-text">`+o(n)+`</span><div class="toast-actions"><button class="btn btn-ghost" type="button">Скрыть</button></div></div><button class="toast-close" type="button" aria-label="Закрыть"><i class="i i-x" aria-hidden="true"></i></button>`,i.appendChild(s);function c(){s.parentNode&&s.parentNode.removeChild(s)}for(s.querySelector(`.toast-close`).addEventListener(`click`,c),s.querySelector(`.toast-actions .btn`).addEventListener(`click`,c),setTimeout(c,5200);i.children.length>3;)i.removeChild(i.firstChild)}function ve(e){l.mode=e,e===`release`?(l.release||=l.releases[1]?l.releases[1].id:``,l.intake&&(l.intake=!1,M(`Приём из Triage закрыт`,`Режим Релиз: скоуп не пополняется сам (ручной перенос возможен)`,`warning`))):(l.release=``,l.intake=!0),l.prerelease.stage=`idle`,F()}function N(e){l.release=e,l.mode=e?`release`:`kanban`,l.prerelease.stage=`idle`,e&&(l.intake=!1),F()}function ye(){l.stop=!l.stop,M(l.stop?`Стоп включён`:`Стоп снят`,l.stop?`Этапы не берут новые карточки; текущие доделывают этап`:`Этапы снова берут карточки из очереди`,l.stop?`danger`:`success`),F()}function be(e){l.autos[e]=!l.autos[e],M({push:`Авто-пуш`,merge:`Авто-мерж ПР`,retries:`Авто-ретраи`,failover:`Failover модели`}[e]+`: `+(l.autos[e]?`вкл`:`выкл`),e===`merge`?`Кнопка «Смержить» в Pre-release `+(l.autos[e]?`недоступна`:`доступна вручную`):`Рычаг доски (мок)`,`accent`),F()}function xe(e){e===`mode`?ve(l.mode===`kanban`?`release`:`kanban`):e===`intake`?(l.intake=!l.intake,M(`Приём из Triage: `+(l.intake?`открыт`:`закрыт`),`Рычаг доски (мок)`,`accent`),F()):e===`manual`?(l.manual=!l.manual,M(`Ручной режим: `+(l.manual?`включён`:`выключен`),l.manual?`owner-этапы ждут решения оркестратора`:`пресеты работают без owner-этапов`,`accent`),F()):e===`stop`&&ye()}function Se(){a.forEach(function(e){l.filters[e]=n(`[data-filter="`+e+`"]:checked`).map(function(e){return e.value})}),t(`#filter-pop`).open=!1,C(),k(),ee(),E()}function Ce(){a.forEach(function(e){l.filters[e]=[]}),n(`[data-filter]`).forEach(function(e){e.checked=!1}),C(),k(),ee(),E()}function we(e,n){l.filters[e]=l.filters[e].filter(function(e){return e!==n});var r=t(`[data-filter="`+e+`"][value="`+n+`"]`);r&&(r.checked=!1),C(),k(),ee(),E()}function Te(e,t){if(t===e.columnId)return!0;if(e.columnId===`archive`)return M(`Archive`,`Из Archive карточки не возвращаются`,`warning`),!1;if(t===`archive`&&e.columnId!==`done`)return M(`Archive`,`В Archive переносятся только карточки из Done`,`warning`),!1;if(e.columnId===`triage`&&!l.intake)return M(`Приём из Triage закрыт`,`Включи «Приём из Triage», чтобы забрать карточку`,`warning`),!1;if(l.stop&&s([`in_progress`,`review`,`testing`],t))return M(`Стоп включён`,`Этапы не берут новые карточки`,`danger`),!1;if(l.release&&s(i,t)&&e.release!==l.release)return M(`Вне скоупа релиза`,e.id+` не входит в `+l.release,`warning`),!1;if(t===`done`){if(!window.confirm(`Перенос `+e.id+` в Done вне релизного пути? Действие запишется как manual_override.`))return!1;e.manualOverride=!0}return!0}function P(e,t,n,r){var i=p(e);if(i){var a=l.cards,o=a.indexOf(i);if(o>=0&&a.splice(o,1),i.columnId=t,n){var s=p(n),c=a.indexOf(s);a.splice(c<0?a.length:c,0,i)}else{var u=-1;a.forEach(function(e,n){e.columnId===t&&(u=n)}),a.splice(u+1,0,i)}r||F()}}function Ee(e,t,n){var r=f(t);r&&Te(e,t)&&(P(e.id,t,n,!0),F(),M(`Карточка перенесена`,e.id+` → `+r.title,`accent`))}function De(){n(`.col-body.is-drop, .sb-cards.is-drop, .sb-flyout-list.is-drop`).forEach(function(e){e.classList.remove(`is-drop`)}),n(`.d1-drop-line`).forEach(function(e){e.remove()}),u=null}function Oe(){l.drag=null,d=Date.now(),n(`.task-card.is-dragging`).forEach(function(e){e.classList.remove(`is-dragging`)}),De()}function ke(e){var t=e.target.closest&&e.target.closest(`.task-card`);if(t&&t.getAttribute(`draggable`)!==`false`){var n=p(t.dataset.card);if(n){l.drag={id:n.id,from:n.columnId},e.dataTransfer&&(e.dataTransfer.effectAllowed=`move`,e.dataTransfer.setData(`text/plain`,n.id));var r=t;setTimeout(function(){r.classList.add(`is-dragging`)},0)}}}function Ae(e){return Array.prototype.slice.call(e.children).filter(function(e){return e.classList.contains(`task-card`)||e.classList.contains(`d1-epic`)})}function je(e){if(u){for(var t=u.zone,n=Ae(t),r=null,i=0;i<n.length;i++){var a=n[i];if(!(a.classList.contains(`is-dragging`)||a.querySelector(`.is-dragging`))){var o=a.getBoundingClientRect();if(e.clientY<o.top+o.height/2){r=a;break}}}r?t.insertBefore(u.line,r):t.appendChild(u.line);var s=null;if(r){var c=r.hasAttribute(`data-card`)?r:r.querySelector(`[data-card]`);s=c?c.getAttribute(`data-card`):null}u.beforeId=s}}function Me(e){if(l.drag){var t=e.target.closest&&e.target.closest(`[data-drop]`);if(t){if(e.preventDefault(),e.dataTransfer&&(e.dataTransfer.dropEffect=`move`),!u||u.zone!==t){De(),t.classList.add(`is-drop`);var n=document.createElement(`div`);n.className=`d1-drop-line`,u={zone:t,colId:t.getAttribute(`data-drop`),line:n,beforeId:null},t.appendChild(n)}je(e)}}}function Ne(e){if(l.drag&&u){var t=u.zone;e.target!==t&&!t.contains(e.target)||t.contains(e.relatedTarget)||(t.classList.remove(`is-drop`),u.line.remove(),u=null)}}function Pe(e){if(l.drag&&u){e.preventDefault();var t=l.drag.id,n=u.colId,r=u.beforeId;De();var i=p(t);i&&Ee(i,n,r===t?null:r),l.drag=null}}function Fe(t){var n=t.target.closest&&t.target.closest(`[data-action]`);if(n){var i=n.getAttribute(`data-action`);if(t.preventDefault(),i===`fold`){c(l.collapsed,n.getAttribute(`data-col`)),C();return}if(i===`new-card`){var a=f(n.getAttribute(`data-col`));M(`Новая карточка`,`Форма создания - срез D2 (drawer). Колонка: `+(a?a.title:`—`),`accent`);return}if(i===`prerelease-main`){Re();return}if(i===`toggle-merges`){Le();return}if(i===`sb-state`){me(n.getAttribute(`data-sb`));return}if(i===`view-board`){pe(`board`);return}if(i===`lever`){xe(n.getAttribute(`data-lever`));return}if(i===`remove-filter`){we(n.getAttribute(`data-key`),n.getAttribute(`data-value`));return}if(i===`reset-filters`){Ce();return}if(i===`project`){M(`Workspace`,`Текущий проект: `+e.project+` (контекст сессии DSH)`,`accent`);return}if(i===`notifications`){M(`Центр уведомлений`,`3 непрочитанных: CI красный на ПР, k4618 ждёт решения, k4708 в Triage`,`accent`);return}}else{var o=t.target.closest&&t.target.closest(`.task-card`);if(o&&!l.drag&&Date.now()-d>250){var s=p(o.getAttribute(`data-card`));if(!s)return;if(s.stack){b(s.id);return}var u=f(s.columnId);M(s.id+` · `+r[s.status],s.title+` · `+u.title+` · `+s.agent+` · ~`+s.estimate+` мин`,`accent`)}}}function Ie(e){if(e.key===`Escape`){if(l.sidebarState!==`collapsed`){me(`collapsed`);return}var n=t(`#filter-pop`);if(n&&n.open){n.open=!1;return}}else{var i=e.target.closest&&e.target.closest(`.task-card`);if(i){if(e.altKey&&(e.key===`ArrowLeft`||e.key===`ArrowRight`)){e.preventDefault();var a=p(i.getAttribute(`data-card`));if(!a)return;var o=l.columns.map(function(e){return e.id}),s=o.indexOf(a.columnId),c=e.key===`ArrowRight`?Math.min(o.length-1,s+1):Math.max(0,s-1);c!==s&&Ee(a,o[c],null)}else if(e.key===`Enter`){e.preventDefault();var u=p(i.getAttribute(`data-card`));if(!u)return;if(u.stack)b(u.id);else{var d=f(u.columnId);M(u.id+` · `+r[u.status],u.title+` · `+d.title+` · `+u.agent,`accent`)}}}}}function Le(){l.prerelease.blocked=!l.prerelease.blocked,M(l.prerelease.blocked?`Мержи заблокированы`:`Мержи разблокированы`,l.prerelease.blocked?`Скоуп релиза заморожен до снятия блокировки`:`Можно пушить и мержить релиз`,l.prerelease.blocked?`warning`:`success`),F()}function Re(){var e=l.prerelease,t=m();if(!t.id||!t.locked)M(`Скоуп не закреплён`,`Закрепи скоуп релиза, чтобы запустить проверки`,`warning`);else if(e.blocked)M(`Мержи заблокированы`,`Сними блокировку мержей`,`warning`);else if(e.stage===`idle`)e.stage=`checks-running`,F(),M(`Проверки запущены`,`tests · guard · lint на релизной ветке`,`accent`),setTimeout(function(){e.stage=`checks-green`,F(),M(`Проверки зелёные`,`tests 1200 passed / 0 failed · guard ok · lint ok`,`success`)},1100);else if(e.stage===`checks-green`){if(l.manual&&!window.confirm(`Ручной режим: залить релизную ветку?`))return;e.stage=`pushed`,F(),M(`Релиз залит`,`release/rel-17.12 → origin (пуш)`,`accent`)}else e.stage===`pushed`?(e.stage=`pr`,F(),M(`ПР создан`,`PR #42 · release/rel-17.12 → dev`,`accent`)):e.stage===`pr`&&(e.stage=`merged`,P(`k4700`,`done`,null,!0),F(),M(`Релиз смержен`,`PR #42 merged · k4700 → Done`,`success`))}function F(){w(),C(),T(),t(`#stop-line`).hidden=!l.stop,E(),k(),ce(),de()}function ze(){t(`#release-select`).addEventListener(`change`,function(e){N(e.target.value)}),t(`#mode-seg`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-mode]`);t&&ve(t.getAttribute(`data-mode`))}),t(`#intake-switch`).addEventListener(`change`,function(e){l.intake=e.target.checked,F()}),t(`#manual-switch`).addEventListener(`change`,function(e){l.manual=e.target.checked,F()}),t(`#stop-btn`).addEventListener(`click`,ye),n(`.tool-chip[data-auto]`).forEach(function(e){e.addEventListener(`click`,function(){be(e.getAttribute(`data-auto`))})}),t(`#search-input`).addEventListener(`input`,function(e){l.search=e.target.value.trim(),C(),E()}),t(`#search-clear`).addEventListener(`click`,function(){t(`#search-input`).value=``,l.search=``,C(),E()}),t(`#filter-apply`).addEventListener(`click`,Se),t(`#filter-reset`).addEventListener(`click`,Ce),t(`#theme-toggle`).addEventListener(`click`,_e),t(`#view-toggle`).addEventListener(`click`,function(){pe(l.view===`sidebar`?`board`:`sidebar`)}),t(`#tick-report`).addEventListener(`click`,function(){var t=h(`in_progress`).length;M(`Отчёт тика`,`тик 41 с · карточек `+l.cards.length+` · в работе `+t+` · пул `+e.pool.busy+`/`+e.pool.total+` · spawn решений 1 · guard ok · ошибок 0`,`success`)}),t(`#tabs`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-tab]`);t&&(e.preventDefault(),fe(t.getAttribute(`data-tab`)))}),n(`.app-profile-link`).forEach(function(e){e.addEventListener(`click`,function(t){t.preventDefault();var n=e.closest(`details`);n&&(n.open=!1),M(e.getAttribute(`data-profile`)===`settings`?`Настройки`:`Уведомления`,`Экран - срез D3/D4; каркас и табы уже работают`,`accent`)})}),document.addEventListener(`click`,Fe),document.addEventListener(`dragstart`,ke),document.addEventListener(`dragover`,Me),document.addEventListener(`dragleave`,Ne),document.addEventListener(`drop`,Pe),document.addEventListener(`dragend`,Oe),document.addEventListener(`keydown`,Ie)}function Be(){try{var e=new URLSearchParams(window.location.search),t=e.get(`theme`);(t===`dark`||t===`light`)&&(l.theme=t),e.get(`view`)===`sidebar`&&(l.view=`sidebar`,l.tab=`board`);var n=e.get(`sb`);n&&[`collapsed`,`triage`,`done`,`archive`].indexOf(n)>=0&&(l.sidebarState=n),e.get(`epic`)===`open`&&(l.epicOpen=[`k4618`])}catch{}}he(),Be(),ge(),ze(),F()})()})),jp=s({}),Mp=o((()=>{(function(){"use strict";var e={files:10,sizeMb:5,comment:2e3},t=`coder-2q`,n={running:`работает`,suspended:`приостановлена`,blocked:`заблокирована`,waiting:`ждёт`,done:`готово`,failed:`сбой`},r=[`description`,`comments`,`history`,`attachments`],i={id:`k4687`,type:`feat`,priority:`P1`,size:`C3`,status:`running`,title:`Флоу + store: событие двигает карточку, позиция переживает перезагрузку`,agent:`coder-2q`,agentAv:`2q`,agentLive:`running · edit · 12 мин назад`,model:`SubQ Savant 1.4`,release:`rel-17.12`,parent:{id:`k4618`,title:`оркестратор как плагин`},forecast:`~21 мин`,k:`10.2`,due:{iso:`2026-12-19`,label:`19.12.2026`},tags:[`ui`,`store`,`flow`],commit:`a1f3c2e`,pr:`#4821`,prev:{id:`k4686`,reason:`k4686 ещё не в Pre-release`},next:{id:`k4688`},description:`## Что меняем
    - card.moved двигает карточку между колонками
    - store сохраняет позицию после перезагрузки
    - зона DnD подсвечивается accent-soft
    
    ## Как проверить
    1. Перетащить k4687 из In Progress в Review
    2. Обновить панель - карточка на месте
    3. Вернуть карточку в In Progress, если статус не running`},a=[{author:`lead`,av:`LD`,accent:!0,time:`41 мин назад`,required:!0,readers:[`lead`,`coder-1m`],total:3,text:`DnD-подсветка зоны только accent-soft, фон колонки не меняем.`},{author:`coder-1m`,av:`1m`,ring:!0,time:`20 мин назад`,required:!1,readers:[],total:0,text:`Перенёс k4687 в Review. CI зелёный, t_code - 22 мин, жду 1024 px.`},{author:`lead`,av:`LD`,accent:!0,time:`12 мин назад`,required:!0,readers:[`lead`],total:3,text:`Не мержим до зелёного CI по main. Расхождение с планом - верни в In Progress.`}],o=[{icon:`i-check`,tone:`t-ok`,text:`CI: прогон <span class="mono">#4821</span> зелёный · <span class="mono">k4687</span>`,time:`14:32 · ci`},{icon:`i-commit`,tone:`t-ok`,text:`Коммит <span class="code">a1f3c2e</span> - «store: card.moved» · <span class="mono">k4687</span>`,time:`14:28 · coder-2q`},{icon:`i-arrow-right`,tone:`t-accent`,text:`Переход Todo → In Progress · <span class="mono">k4687</span>`,time:`14:12 · lead`},{icon:`i-clock`,tone:``,text:`Замер t_code - 22 мин · <span class="mono">k4687</span>`,time:`13:55 · lead`},{icon:`i-play`,tone:``,text:`Агент coder-2q взял карточку`,time:`13:40 · coder-2q`},{icon:`i-message`,tone:``,text:`Комментарий «DnD-подсветка только accent-soft» · <span class="mono">k4687</span>`,time:`13:36 · lead`},{icon:`i-check`,tone:`t-ok`,text:`Прочтение обязательного комментария подтверждено · 3/3`,time:`13:34 · coder-2q`},{icon:`i-plus`,tone:`t-accent`,text:`Карточка создана из эпика <a class="link" href="/09-epic-stack">k4618</a>`,time:`13:32 · lead`},{icon:`i-lock`,tone:`t-warn`,text:`blocked: ждём ответ провайдера модели`,time:`12:58 · tick`},{icon:`i-key`,tone:``,text:`Блокировка снята: провайдер ответил`,time:`12:40 · tick`},{icon:`i-message`,tone:``,text:`Ревью: вернул из Review - нет чисел прогона`,time:`11:52 · reviewer-1`},{icon:`i-arrow-left`,tone:`t-accent`,text:`Переход Review → In Progress · <span class="mono">k4687</span>`,time:`11:50 · reviewer-1`},{icon:`i-check`,tone:`t-ok`,text:`Тесты: 42 passed / 0 failed · <span class="mono">k4687</span>`,time:`11:34 · coder-2q`},{icon:`i-arrow-right`,tone:`t-accent`,text:`Переход In Progress → Review · <span class="mono">k4687</span>`,time:`11:02 · coder-2q`},{icon:`i-play`,tone:``,text:`Агент coder-2q взял карточку`,time:`10:12 · coder-2q`},{icon:`i-layers`,tone:``,text:`Дочерняя карточка эпика k4618 · ордер 1`,time:`09:48 · lead`}],s={board:`<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" fill="var(--bg)"/><rect width="96" height="16" fill="var(--surface)"/><rect x="6" y="5" width="20" height="6" rx="3" fill="var(--accent-soft)"/><rect x="36" y="6" width="10" height="4" rx="2" fill="var(--border)"/><rect x="50" y="6" width="10" height="4" rx="2" fill="var(--border)"/><rect x="6" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/><rect x="11" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/><rect x="11" y="36" width="15" height="17" rx="3" fill="var(--bg)" stroke="var(--border)"/><rect x="11" y="58" width="15" height="14" rx="3" fill="var(--bg)" stroke="var(--border)"/><rect x="12" y="38" width="3" height="13" rx="1.5" fill="var(--type-feat-strip)"/><rect x="36" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/><rect x="41" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/><rect x="41" y="36" width="15" height="19" rx="3" fill="var(--bg)" stroke="var(--border)"/><rect x="42" y="38" width="3" height="15" rx="1.5" fill="var(--type-process-strip)"/><rect x="41" y="60" width="15" height="15" rx="3" fill="var(--bg)" stroke="var(--border)"/><rect x="66" y="22" width="25" height="68" rx="4" fill="var(--surface)" stroke="var(--border)"/><rect x="71" y="28" width="14" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/><rect x="71" y="36" width="15" height="16" rx="3" fill="var(--bg)" stroke="var(--border)"/><rect x="72" y="38" width="3" height="12" rx="1.5" fill="var(--type-ci-strip)"/></svg>`,chart:`<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" fill="var(--bg)"/><rect x="8" y="14" width="80" height="68" rx="6" fill="var(--surface)" stroke="var(--border)"/><rect x="14" y="22" width="26" height="4" rx="2" fill="var(--border)"/><path d="M14 62 L28 52 L40 57 L52 44 L64 48 L82 32" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="82" cy="32" r="2.5" fill="var(--accent)"/><rect x="14" y="70" width="8" height="6" rx="2" fill="var(--accent-soft)"/><rect x="26" y="68" width="8" height="8" rx="2" fill="var(--accent-soft)"/><rect x="38" y="71" width="8" height="5" rx="2" fill="var(--accent-soft)"/><rect x="50" y="66" width="8" height="10" rx="2" fill="var(--accent-soft)"/><rect x="62" y="73" width="8" height="3" rx="1.5" fill="var(--accent-soft)"/></svg>`,drawer:`<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" fill="var(--bg)"/><rect width="96" height="96" fill="var(--overlay)"/><path d="M44 0 H96 V96 H44 Z" fill="var(--surface)"/><rect x="50" y="10" width="30" height="5" rx="2.5" fill="var(--border)"/><rect x="50" y="21" width="40" height="4" rx="2" fill="var(--text-muted)" opacity=".45"/><rect x="50" y="31" width="38" height="18" rx="3" fill="var(--bg)"/><rect x="50" y="55" width="38" height="1" fill="var(--border)"/><rect x="50" y="62" width="30" height="4" rx="2" fill="var(--border)"/><rect x="50" y="70" width="24" height="4" rx="2" fill="var(--border)"/><rect x="50" y="82" width="16" height="7" rx="3" fill="var(--accent-soft)"/></svg>`,file:`<svg viewBox="0 0 96 96" aria-hidden="true"><rect width="96" height="96" fill="var(--bg)"/><rect x="26" y="18" width="44" height="60" rx="6" fill="var(--surface)" stroke="var(--border)"/><rect x="34" y="32" width="28" height="4" rx="2" fill="var(--border)"/><rect x="34" y="42" width="20" height="4" rx="2" fill="var(--border)"/></svg>`},c={tab:`description`,theme:`light`,role:`agent`,saved:i.description,savedAt:`14:31`,comments:a.map(function(e){return{author:e.author,av:e.av,accent:!!e.accent,ring:!!e.ring,time:e.time,required:e.required,readers:e.readers.slice(),total:e.total,text:e.text}}),attachments:[{name:`board.png`,size:`248 КБ`,art:`board`},{name:`chart.png`,size:`96 КБ`,art:`chart`},{name:`drawer.png`,size:`132 КБ`,art:`drawer`}].map(function(e){return{name:e.name,size:e.size,art:e.art}}),readersOpen:[],historyShown:5,historyLoading:!1,forceEmptyAttachments:!1,drawerOpen:!0,lightbox:null};function l(e,t){return(t||document).querySelector(e)}function u(e,t){return Array.prototype.slice.call((t||document).querySelectorAll(e))}function d(e){return String(e??``).replace(/[&<>"']/g,function(e){return{"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`}[e]})}function f(e){return d(e).replace(/\x60([^\x60]+)\x60/g,`<span class="code">$1</span>`).replace(/\*\*([^*]+)\*\*/g,`<strong>$1</strong>`)}function p(e){var t=e.split(/[-_\s]+/).filter(Boolean);return t.length>1?(t[0].charAt(0)+t[1].charAt(0)).toUpperCase():e.slice(0,2).toUpperCase()}function m(){var e=new Date;return(`0`+e.getHours()).slice(-2)+`:`+(`0`+e.getMinutes()).slice(-2)}function h(e){return e>=1048576?(e/1048576).toFixed(1).replace(`.`,`,`)+` МБ`:Math.max(1,Math.round(e/1024))+` КБ`}function g(e,t,n){var r=l(`#toasts`);if(!r)return;var i=n===`success`?`i-check`:n===`danger`||n===`warning`?`i-alert`:`i-activity`,a=document.createElement(`div`);a.className=`toast toast--`+(n||`accent`),a.innerHTML=`<div class="toast-head"><i class="i `+i+` toast-icon" aria-hidden="true"></i><span class="toast-title">`+d(e)+`</span></div><div class="toast-row"><span class="toast-text">`+d(t)+`</span><div class="toast-actions"><button class="btn btn-ghost" type="button">Скрыть</button></div></div><button class="toast-close" type="button" aria-label="Закрыть"><i class="i i-x" aria-hidden="true"></i></button>`,r.appendChild(a);function o(){a.parentNode&&a.parentNode.removeChild(a)}for(a.querySelector(`.toast-close`).addEventListener(`click`,o),a.querySelector(`.toast-actions .btn`).addEventListener(`click`,o),setTimeout(o,5200);r.children.length>3;)r.removeChild(r.firstChild)}function _(){l(`#drawer-top`).innerHTML=`<span class="drawer-id">`+d(i.id)+`</span><span class="type-chip" data-type="`+d(i.type)+`">`+d(i.type)+`</span><span class="crit"><i class="crit-dot" data-priority="`+d(i.priority)+`" aria-hidden="true"></i>`+d(i.priority)+`</span><span class="c-badge">`+d(i.size)+`</span><i class="i status-i status-i--lg" data-status="`+d(i.status)+`" role="img" aria-label="Статус: `+d(n[i.status])+`"></i>`,l(`#drawer-title`).textContent=i.title,document.title=`Карточка `+i.id+` · Оркестратор`}function v(e,t){return`<div class="meta-item"><span class="meta-label">`+e+`</span><span class="meta-value">`+t+`</span></div>`}function y(){var e=i.tags.map(function(e){return`<span class="tag">`+d(e)+`</span>`}).join(``),t=`<span class="nav-pair"><span class="btn-icon is-disabled tip" role="img" tabindex="0" data-tip="Предыдущая недоступна: `+d(i.prev.reason)+`" aria-label="Предыдущая карточка недоступна"><i class="i i-lock" aria-hidden="true"></i></span><button class="btn-icon tip" type="button" data-nav="next" data-tip="Следующая: `+d(i.next.id)+`" aria-label="Следующая карточка: `+d(i.next.id)+`"><i class="i i-arrow-right" aria-hidden="true"></i></button></span>`;l(`#drawer-meta`).innerHTML=`<div class="meta-item"><span class="meta-label">Агент</span><span class="meta-value meta-value--stack"><span class="agent-identity"><span class="av-ring is-running" aria-hidden="true"><span class="av">`+d(i.agentAv)+`</span></span><span>`+d(i.agent)+`</span></span><span class="agent-live"><span class="agent-live-dot" aria-hidden="true"></span>`+d(i.agentLive)+`</span></span></div>`+v(`Модель`,d(i.model))+v(`Релиз`,`<span class="mono">`+d(i.release)+`</span>`)+v(`Родитель`,`<a class="link" href="/09-epic-stack"><span class="mono">`+d(i.parent.id)+`</span> · `+d(i.parent.title)+`</a>`)+v(`Прогноз`,d(i.forecast)+` <span class="muted">· k `+d(i.k)+`</span>`)+v(`Дедлайн`,`<i class="i i-calendar" aria-hidden="true"></i><time datetime="`+d(i.due.iso)+`">`+d(i.due.label)+`</time>`)+v(`Ссылки`,`<span class="meta-links"><a class="link" href="#commit" data-mock-link="коммит среза `+d(i.commit)+`"><i class="i i-commit" aria-hidden="true"></i><span class="mono">`+d(i.commit)+`</span></a><a class="link" href="#pr" data-mock-link="ПР `+d(i.pr)+`"><i class="i i-link" aria-hidden="true"></i>ПР `+d(i.pr)+`</a></span>`)+v(`Соседние`,t)+`<div class="meta-tags"><span class="meta-label">Теги</span>`+e+`</div>`}function b(){return l(`#md-area`).value!==c.saved}function x(){var e=l(`#md-area`),t=b();l(`#save-desc`).disabled=!t,l(`#desc-dot`).hidden=!t;var n=l(`#save-state`);n.className=`save-state`+(t?` is-dirty`:``),n.innerHTML=t?`<i class="i i-alert" aria-hidden="true"></i>Не сохранено · есть изменения`:`<i class="i i-check" aria-hidden="true"></i>Сохранено · `+d(c.savedAt),l(`#md-hint`).textContent=`Markdown · `+e.value.split(`
    `).length+` строк`}function S(){c.saved=l(`#md-area`).value,c.savedAt=m(),x(),g(`Описание сохранено`,`card_update · description`,`success`)}function C(){l(`#md-area`).value=c.saved,x(),g(`Правки сброшены`,`Вернулось сохранённое описание`,`accent`)}function w(e){var t=l(`#md-area`),n=t.selectionStart,r=t.selectionEnd,i=t.value,a=i.slice(n,r);if(e===`list`){var o=i.lastIndexOf(`
    `,n-1)+1,s=i.slice(o,r).split(`
    `).map(function(e){return`- `+e}).join(`
    `);t.value=i.slice(0,o)+s+i.slice(r),t.focus(),x()}else{var c=``,u=``,d=`текст`;e===`bold`?(c=`**`,u=`**`):e===`italic`?(c=`_`,u=`_`):e===`code`?(c="`",u="`",d=`код`):e===`link`&&(c=`[`,u=`](https://)`,d=`ссылка`);var f=a||d;t.value=i.slice(0,n)+c+f+u+i.slice(r),t.focus(),t.selectionStart=n+c.length,t.selectionEnd=n+c.length+f.length,x()}}function T(){l(`#comment-list`).innerHTML=c.comments.map(function(e,t){return O(e,t)}).join(``),l(`#comments-count`).textContent=c.comments.length,l(`#comments-title`).textContent=`Лента · `+c.comments.length}function E(e){return e.ring?`<span class="av-ring is-running" aria-hidden="true"><span class="av">`+d(e.av)+`</span></span>`:`<span class="av`+(e.accent?` av--accent`:``)+`" aria-hidden="true">`+d(e.av)+`</span>`}function D(e){var t=e.readers.map(function(e){return`<span class="reader"><span class="av av--accent" aria-hidden="true">`+d(p(e))+`</span>`+d(e)+`<i class="i i-check" aria-hidden="true"></i></span>`}).join(``),n=e.total-e.readers.length,r=n>0?`<span class="reader-note">`+n+` из `+e.total+` ещё не подтвердили прочтение</span>`:`<span class="reader-note">Прочитали все</span>`;return`<div class="readers">`+t+r+`</div>`}function O(e,n){var r=c.readersOpen.indexOf(n)>=0,i=e.required?`<span class="comment-required">обязательный к прочтению</span>`:``,a=``;if(e.required){var o=`прочитано `+e.readers.length+`/`+e.total;a=c.role===`owner`?`<button class="comment-read as-btn" type="button" data-readers="`+n+`" aria-expanded="`+r+`">`+o+`<i class="i i-chev-down" aria-hidden="true"></i></button>`:`<span class="comment-read">`+o+`</span>`}var s=``;e.required&&c.role===`agent`&&(s=e.readers.indexOf(t)>=0?`<span class="comment-acked"><i class="i i-check" aria-hidden="true"></i>Прочтение подтверждено</span>`:`<button class="btn btn-secondary btn-sm ack-btn" type="button" data-ack="`+n+`"><i class="i i-check" aria-hidden="true"></i>Подтвердить прочтение</button>`);var l=c.role===`owner`&&r?D(e):``;return`<article class="comment">`+E(e)+`<div class="comment-body"><div class="comment-head"><span class="comment-author">`+d(e.author)+`</span><span class="comment-time">`+d(e.time)+`</span>`+i+a+`</div><p class="comment-text">`+f(e.text)+`</p>`+s+l+`</div></article>`}function k(e){var n=c.comments[e];!n||n.readers.indexOf(t)>=0||(n.readers.push(t),T(),g(`Прочтение подтверждено`,`card_ack · обязательный комментарий `+(e+1),`success`))}function ee(e){var t=c.readersOpen.indexOf(e);t>=0?c.readersOpen.splice(t,1):c.readersOpen.push(e),T()}function te(e){c.role=e,u(`#role-seg [data-role]`).forEach(function(t){var n=t.getAttribute(`data-role`)===e;t.classList.toggle(`is-active`,n),t.setAttribute(`aria-pressed`,String(n))}),T()}function ne(){var t=l(`#comment-new`),n=t.value.length;l(`#comment-count`).textContent=n+` / `+e.comment,l(`#comment-count`).classList.toggle(`is-over`,n>=e.comment),l(`#send-comment`).disabled=t.value.trim().length===0}function A(e){e.preventDefault();var n=l(`#comment-new`),r=n.value.trim();if(r){var i=l(`#requires-read`).checked;c.comments.push({author:t,av:`2q`,ring:!0,time:`только что`,required:i,readers:i?[t]:[],total:+!!i,text:r}),n.value=``,l(`#requires-read`).checked=!1,ne(),T(),g(`Комментарий отправлен`,`card_comment`+(i?` · требует прочтения`:``),`success`)}}function re(){var e=o.slice(0,c.historyShown),t=c.historyShown<o.length?`<li class="timeline-more">`+(c.historyLoading?`<span class="timeline-more-state"><i class="i i-refresh" aria-hidden="true"></i>Загружаю старые события…</span>`:`<button class="btn btn-ghost btn-sm" type="button" data-more-history><i class="i i-arrow-down" aria-hidden="true"></i>Ещё `+(o.length-c.historyShown)+` старых</button>`)+`</li>`:`<li class="timeline-more"><i class="i i-check" aria-hidden="true"></i>Это всё: `+o.length+` событий</li>`;l(`#timeline`).innerHTML=e.map(function(e){return`<li class="timeline-item `+(e.tone||``)+`"><span class="timeline-icon" aria-hidden="true"><i class="i `+e.icon+`"></i></span><div class="timeline-body"><p class="timeline-text">`+e.text+`</p><span class="timeline-time">`+d(e.time)+`</span></div></li>`}).join(``)+t}function ie(e){if(!(c.tab!==`history`||c.historyLoading||c.historyShown>=o.length)){if(!e){var t=l(`#drawer-body`);if(t.scrollTop+t.clientHeight<t.scrollHeight-60)return}c.historyLoading=!0,re(),setTimeout(function(){c.historyShown=Math.min(o.length,c.historyShown+4),c.historyLoading=!1,re()},400)}}function ae(){return c.tab===`attachments`?c.forceEmptyAttachments||c.attachments.length===0?`attachments-empty`:`attachments`:c.tab}function oe(e){return e.src?`<img src="`+d(e.src)+`" alt="`+d(e.name)+`">`:s[e.art]||s.file}function j(){var t=c.attachments.length;l(`#attachments-count`).textContent=t,l(`#attach-count`).textContent=t+` из `+e.files+` файлов`,l(`#attach-grid`).innerHTML=c.attachments.map(function(e,t){return`<div class="thumb" data-index="`+t+`" title="`+d(e.name+` · `+e.size)+`">`+oe(e)+`<button class="thumb-remove" type="button" data-remove="`+t+`" aria-label="Удалить файл `+d(e.name)+`"><i class="i i-x" aria-hidden="true"></i></button></div>`}).join(``),c.tab===`attachments`&&document.documentElement.setAttribute(`data-state`,ae())}function se(e){var t=c.attachments[e];t&&pe({title:`Удалить вложение?`,text:t.name+` · `+t.size+` будет удалён из карточки.`,actions:[{label:`Отмена`,cls:`btn-secondary`},{label:`Удалить`,cls:`btn-ghost-danger`,onClick:function(){ce(e)}}]})}function ce(e){var t=c.attachments[e];t&&(c.attachments.splice(e,1),j(),g(`Вложение удалено`,t.name,`accent`))}function le(t){var n=0;Array.prototype.forEach.call(t,function(t){c.attachments.length>=e.files?g(`Лимит вложений`,`Не больше `+e.files+` файлов`,`warning`):t.size>e.sizeMb*1024*1024?g(`Файл больше 5 МБ`,t.name,`danger`):t.type.indexOf(`image/`)===0?(c.attachments.push({name:t.name,size:h(t.size),src:URL.createObjectURL(t)}),n++):g(`Только картинки`,t.name+`: PNG, JPG или SVG`,`warning`)}),n&&(c.forceEmptyAttachments=!1,c.tab!==`attachments`&&M(`attachments`),j(),g(n===1?`Вложение добавлено`:`Добавлено файлов: `+n,`card_attach`,`success`))}function ue(e){var t=c.attachments[e];t&&(c.lightbox=e,l(`#lightbox-media`).innerHTML=oe(t),l(`#lightbox-caption`).textContent=t.name+` · `+t.size,l(`#lightbox`).hidden=!1,l(`#lightbox-close`).focus())}function de(){c.lightbox=null,l(`#lightbox`).hidden=!0}var fe=null;function pe(e){fe=e,l(`#confirm-title`).textContent=e.title,l(`#confirm-text`).textContent=e.text,l(`#confirm-actions`).innerHTML=e.actions.map(function(e,t){return`<button class="btn `+(e.cls||`btn-secondary`)+`" type="button" data-confirm="`+t+`">`+d(e.label)+`</button>`}).join(``),l(`#confirm`).hidden=!1;var t=l(`#confirm-actions [data-confirm]`);t&&t.focus()}function me(){l(`#confirm`).hidden=!0,fe=null}function he(){var e=l(`#drawer`),t=l(`#backdrop`);e.hidden=!1,t.hidden=!1,e.offsetWidth,e.classList.add(`is-open`),t.classList.add(`is-open`),l(`#reopen`).hidden=!0,c.drawerOpen=!0}function ge(){var e=l(`#drawer`),t=l(`#backdrop`);e.classList.remove(`is-open`),t.classList.remove(`is-open`),c.drawerOpen=!1,setTimeout(function(){c.drawerOpen||(e.hidden=!0,t.hidden=!0,l(`#reopen`).hidden=!1)},300)}function _e(){b()?pe({title:`Несохранённые правки`,text:`Есть несохранённые правки - закрыть без сохранения?`,actions:[{label:`Отмена`,cls:`btn-secondary`},{label:`Закрыть без сохранения`,cls:`btn-ghost-danger`,onClick:function(){l(`#md-area`).value=c.saved,x(),ge()}},{label:`Сохранить`,cls:`btn-primary`,onClick:function(){S(),ge()}}]}):ge()}function M(e,t){t||={},r.indexOf(e)<0&&(e=`description`),c.tab=e,document.documentElement.setAttribute(`data-state`,ae()),u(`#drawer-tabs .drawer-tab`).forEach(function(t){var n=t.getAttribute(`data-tab`)===e;t.setAttribute(`aria-selected`,String(n)),t.tabIndex=n?0:-1}),t.keepScroll||(l(`#drawer-body`).scrollTop=0),e===`history`&&re(),e===`attachments`&&j()}function ve(){try{var e=new URLSearchParams(window.location.search),t=e.get(`theme`);(t===`dark`||t===`light`)&&(c.theme=t);var n=e.get(`state`);n===`attachments-empty`?(c.forceEmptyAttachments=!0,c.tab=`attachments`):r.indexOf(n)>=0&&(c.tab=n)}catch{}}function N(){var e=c.theme===`dark`;document.documentElement.setAttribute(`data-theme`,c.theme),l(`#theme-icon`).className=`i `+(e?`i-sun`:`i-moon`),l(`#theme-label`).textContent=e?`Светлая тема`:`Тёмная тема`,l(`#theme-toggle`).setAttribute(`aria-pressed`,String(e));var t=l(`#under-frame`),n=`/?theme=`+c.theme;t&&t.getAttribute(`src`)!==n&&t.setAttribute(`src`,n)}function ye(){c.theme=c.theme===`dark`?`light`:`dark`,N()}function be(){l(`#theme-toggle`).addEventListener(`click`,ye),l(`#drawer-close`).addEventListener(`click`,_e),l(`#backdrop`).addEventListener(`click`,_e),l(`#btn-cancel`).addEventListener(`click`,_e),l(`#reopen`).addEventListener(`click`,he),l(`#replay`).addEventListener(`click`,function(){ge(),setTimeout(he,320)}),l(`#drawer-tabs`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-tab]`);t&&M(t.getAttribute(`data-tab`))}),l(`#drawer-tabs`).addEventListener(`keydown`,function(e){if(e.key===`ArrowRight`||e.key===`ArrowLeft`){var t=u(`#drawer-tabs [data-tab]`),n=t.indexOf(document.activeElement);if(!(n<0)){e.preventDefault();var r=(n+(e.key===`ArrowRight`?1:-1)+t.length)%t.length;t[r].focus(),M(t[r].getAttribute(`data-tab`))}}}),l(`#md-area`).addEventListener(`input`,x),l(`#save-desc`).addEventListener(`click`,S),l(`#md-reset`).addEventListener(`click`,C),u(`[data-md]`).forEach(function(e){e.addEventListener(`click`,function(){w(e.getAttribute(`data-md`))})}),l(`#comment-list`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-ack]`);if(t)k(Number(t.getAttribute(`data-ack`)));else{var n=e.target.closest(`[data-readers]`);n&&ee(Number(n.getAttribute(`data-readers`)))}}),l(`#role-seg`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-role]`);t&&te(t.getAttribute(`data-role`))}),l(`#comment-new`).addEventListener(`input`,ne),l(`#composer`).addEventListener(`submit`,A),l(`#drawer-body`).addEventListener(`scroll`,function(){ie(!1)}),l(`#timeline`).addEventListener(`click`,function(e){e.target.closest(`[data-more-history]`)&&ie(!0)}),l(`#attach-grid`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-remove]`);if(t)se(Number(t.getAttribute(`data-remove`)));else{var n=e.target.closest(`.thumb`);n&&ue(Number(n.getAttribute(`data-index`)))}}),u(`[data-add-file]`).forEach(function(e){e.addEventListener(`click`,function(){l(`#file-input`).click()})}),l(`#file-input`).addEventListener(`change`,function(e){le(e.target.files),e.target.value=``});var e=l(`#dropzone`);e.addEventListener(`click`,function(){l(`#file-input`).click()}),e.addEventListener(`keydown`,function(e){(e.key===`Enter`||e.key===` `)&&(e.preventDefault(),l(`#file-input`).click())}),e.addEventListener(`dragover`,function(t){t.preventDefault(),e.classList.add(`is-drag`)}),e.addEventListener(`dragleave`,function(){e.classList.remove(`is-drag`)}),e.addEventListener(`drop`,function(t){t.preventDefault(),e.classList.remove(`is-drag`),t.dataTransfer&&le(t.dataTransfer.files)}),document.addEventListener(`dragover`,function(e){e.preventDefault()}),document.addEventListener(`drop`,function(t){t.preventDefault(),t.target.closest&&t.target.closest(`#dropzone`)||e.classList.remove(`is-drag`)}),l(`#lightbox-close`).addEventListener(`click`,de),l(`#lightbox`).addEventListener(`click`,function(e){e.target===this&&de()}),l(`#confirm-actions`).addEventListener(`click`,function(e){var t=e.target.closest(`[data-confirm]`);if(t&&fe){var n=fe.actions[Number(t.getAttribute(`data-confirm`))];me(),n&&n.onClick&&n.onClick()}}),l(`#confirm`).addEventListener(`click`,function(e){e.target===this&&me()}),document.addEventListener(`click`,function(e){var t=e.target.closest(`[data-mock-link]`);t?(e.preventDefault(),g(`Демо-ссылка`,t.getAttribute(`data-mock-link`)+` - в макете без перехода`,`accent`)):e.target.closest(`[data-nav]`)&&g(`Соседняя карточка`,i.next.id+` · «Колонка Done: свёрнутый режим» - в макете одна карточка`,`accent`)}),document.addEventListener(`keydown`,function(e){e.key===`Escape`&&(l(`#lightbox`).hidden?l(`#confirm`).hidden?c.drawerOpen&&_e():me():de())})}ve(),N(),_(),y(),T(),re(),j(),l(`#md-area`).value=c.saved,M(c.tab,{keepScroll:!0}),x(),ne(),be(),document.documentElement.setAttribute(`data-state`,ae())})()}));function Np({html:e,css:t=``,theme:n,state:r,title:i,kind:a}){return ki(n,r,i),(0,u.useEffect)(()=>{let e=!1;return(async()=>{if(a===`index`){if(await Promise.resolve().then(()=>(Op(),Dp)),e)return;await Promise.resolve().then(()=>(Ap(),kp))}else await Promise.resolve().then(()=>(Mp(),jp))})(),()=>{e=!0}},[a]),(0,d.jsxs)(d.Fragment,{children:[t?(0,d.jsx)(`style`,{children:t}):null,(0,d.jsx)(`div`,{className:`app-screen`,dangerouslySetInnerHTML:{__html:e}})]})}function Pp(){return(0,d.jsx)(Np,{kind:`index`,html:Ep,theme:`light`,state:`collapsed`,title:`Доска и боковая панель · Оркестратор`})}var Fp=`<!-- Доска под оверлеем: тот же S2 из D1, только как фон. -->
      <div class="page-under" aria-hidden="true" inert>
        <iframe class="under-frame" id="under-frame" src="/?theme=light" title="Доска под оверлеем" tabindex="-1"></iframe>
      </div>
    
      <div class="backdrop card-backdrop is-open" id="backdrop" aria-hidden="true"></div>
    
      <!-- Демо-управление макета: не часть S3, нужно для проверки тем и повторного открытия. -->
      <div class="card-demo" role="group" aria-label="Демо-управление макетом">
        <span class="card-demo-label">S3 · демо</span>
        <button class="btn btn-secondary btn-sm" id="theme-toggle" type="button" aria-pressed="false">
          <i class="i i-moon" id="theme-icon" aria-hidden="true"></i>
          <span id="theme-label">Тёмная тема</span>
        </button>
        <button class="btn btn-secondary btn-sm" id="replay" type="button">
          <i class="i i-play" aria-hidden="true"></i>
          Наезд
        </button>
        <button class="btn btn-secondary btn-sm" id="reopen" type="button" hidden>
          <i class="i i-arrow-right" aria-hidden="true"></i>
          Открыть карточку
        </button>
      </div>
    
      <aside class="drawer card-drawer is-open" id="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div class="drawer-head">
          <button class="btn-icon drawer-close" id="drawer-close" type="button" aria-label="Закрыть карточку">
            <i class="i i-x" aria-hidden="true"></i>
          </button>
    
          <div class="drawer-top" id="drawer-top"></div>
    
          <h1 class="drawer-title" id="drawer-title"></h1>
    
          <div class="drawer-meta" id="drawer-meta"></div>
    
          <nav class="drawer-tabs" id="drawer-tabs" role="tablist" aria-label="Разделы карточки">
            <button class="drawer-tab" id="tab-description" role="tab" type="button" data-tab="description" aria-selected="true" aria-controls="pane-description">
              Описание<span class="tab-dot" id="desc-dot" hidden aria-label="Есть несохранённые правки"></span>
            </button>
            <button class="drawer-tab" id="tab-comments" role="tab" type="button" data-tab="comments" aria-selected="false" aria-controls="pane-comments" tabindex="-1">
              Комментарии<span class="tab-count" id="comments-count">0</span>
            </button>
            <button class="drawer-tab" id="tab-history" role="tab" type="button" data-tab="history" aria-selected="false" aria-controls="pane-history" tabindex="-1">История</button>
            <button class="drawer-tab" id="tab-attachments" role="tab" type="button" data-tab="attachments" aria-selected="false" aria-controls="pane-attachments" tabindex="-1">
              Вложения<span class="tab-count" id="attachments-count">0</span>
            </button>
          </nav>
        </div>
    
        <div class="drawer-body" id="drawer-body">
          <!-- S3 · Описание: явный Save, кнопка активна только при изменениях -->
          <section class="drawer-pane pane-description" id="pane-description" role="tabpanel" aria-labelledby="tab-description">
            <div class="md-editor">
              <div class="md-toolbar" role="toolbar" aria-label="Форматирование Markdown">
                <button class="md-btn" type="button" data-md="bold" aria-label="Жирный" title="Жирный">B</button>
                <button class="md-btn" type="button" data-md="italic" aria-label="Курсив" title="Курсив"><em>I</em></button>
                <button class="md-btn" type="button" data-md="code" aria-label="Код" title="Код">&lt;/&gt;</button>
                <button class="md-btn" type="button" data-md="list" aria-label="Список" title="Список"><i class="i i-journal" aria-hidden="true"></i></button>
                <button class="md-btn" type="button" data-md="link" aria-label="Ссылка" title="Ссылка"><i class="i i-link" aria-hidden="true"></i></button>
                <span class="md-hint" id="md-hint">Markdown · 0 строк</span>
                <button class="md-reset" id="md-reset" type="button"><i class="i i-refresh" aria-hidden="true"></i>Сбросить</button>
              </div>
              <textarea class="md-area" id="md-area" aria-label="Описание карточки" spellcheck="false"></textarea>
            </div>
            <div class="save-row">
              <span class="save-state" id="save-state" aria-live="polite"></span>
              <button class="btn btn-primary" id="save-desc" type="button" disabled>
                <i class="i i-check" aria-hidden="true"></i>
                Сохранить описание
              </button>
            </div>
          </section>
    
          <!-- S3 · Комментарии: лента, ack обязательных, «прочитано N/M», композер -->
          <section class="drawer-pane pane-comments" id="pane-comments" role="tabpanel" aria-labelledby="tab-comments">
            <div class="pane-head">
              <span class="pane-title" id="comments-title">Лента</span>
              <div class="seg seg-sm" id="role-seg" role="group" aria-label="Кто смотрит карточку">
                <button type="button" data-role="agent" class="is-active" aria-pressed="true">Агент</button>
                <button type="button" data-role="owner" aria-pressed="false">Владелец</button>
              </div>
            </div>
            <div class="comment-list" id="comment-list"></div>
            <form class="composer" id="composer">
              <label class="composer-label" for="comment-new">Новый комментарий</label>
              <textarea class="composer-area" id="comment-new" placeholder="Написать комментарий…" aria-label="Новый комментарий" maxlength="2000"></textarea>
              <div class="composer-row">
                <label class="switch">
                  <input type="checkbox" id="requires-read">
                  <span class="switch-track"></span>
                  <span>Требует прочтения</span>
                </label>
                <span class="composer-count" id="comment-count">0 / 2000</span>
                <button class="btn btn-secondary btn-sm" id="send-comment" type="submit" disabled>Отправить</button>
              </div>
            </form>
          </section>
    
          <!-- S3 · История: таймлайн, новые сверху, старые подгружаются -->
          <section class="drawer-pane pane-history" id="pane-history" role="tabpanel" aria-labelledby="tab-history">
            <p class="history-hint"><i class="i i-arrow-down" aria-hidden="true"></i>Новые сверху · прокрути вниз, чтобы подгрузить старые</p>
            <ol class="timeline" id="timeline"></ol>
          </section>
    
          <!-- S3 · Вложения: сетка 96×96, drop, лимиты, пустое состояние -->
          <section class="drawer-pane pane-attachments" id="pane-attachments" role="tabpanel" aria-labelledby="tab-attachments">
            <div class="attach-filled" id="attach-filled">
              <div class="attach-head">
                <span class="attach-count" id="attach-count">0 из 10 файлов</span>
                <button class="btn btn-secondary btn-sm" type="button" data-add-file>
                  <i class="i i-plus" aria-hidden="true"></i> Добавить
                </button>
              </div>
              <div class="attach-grid" id="attach-grid"></div>
              <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Перетащить файлы или нажать, чтобы выбрать">
                <i class="i i-upload" aria-hidden="true"></i>
                <span><strong>Перетащи файлы сюда</strong> · или нажми «Добавить»</span>
              </div>
              <p class="attach-limit">до 10 файлов, 5 МБ каждый · PNG, JPG, SVG</p>
            </div>
    
            <div class="attach-empty" id="attach-empty">
              <i class="i i-upload" aria-hidden="true"></i>
              <p class="attach-empty-title">Картинок нет - перетащи сюда</p>
              <p class="attach-empty-text">PNG, JPG или SVG. Можно добавить до 10 файлов, 5 МБ каждый.</p>
              <button class="btn btn-secondary btn-sm" type="button" data-add-file>
                <i class="i i-plus" aria-hidden="true"></i> Добавить
              </button>
            </div>
          </section>
        </div>
    
        <footer class="drawer-foot">
          <div class="drawer-foot-group">
            <button class="btn btn-secondary" id="btn-return" type="button">
              <i class="i i-arrow-left" aria-hidden="true"></i> Вернуть
            </button>
          </div>
          <div class="drawer-foot-group">
            <button class="btn btn-ghost" id="btn-cancel" type="button">Отменить</button>
            <button class="btn btn-primary" id="btn-accept" type="button">
              <i class="i i-check" aria-hidden="true"></i> Принять
            </button>
          </div>
        </footer>
      </aside>
    
      <input type="file" id="file-input" accept="image/*" multiple hidden>
    
      <!-- Полноэкранный просмотр вложения -->
      <div class="card-lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-labelledby="lightbox-caption">
        <button class="btn-icon card-lightbox-close" id="lightbox-close" type="button" aria-label="Закрыть просмотр">
          <i class="i i-x" aria-hidden="true"></i>
        </button>
        <figure class="card-lightbox-figure">
          <div class="card-lightbox-media" id="lightbox-media"></div>
          <figcaption class="card-lightbox-caption" id="lightbox-caption"></figcaption>
        </figure>
      </div>
    
      <!-- Подтверждение: закрытие с правками, удаление вложения -->
      <div class="card-modal" id="confirm" hidden role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <div class="card-modal-card">
          <h2 class="card-modal-title" id="confirm-title"></h2>
          <p class="card-modal-text" id="confirm-text"></p>
          <div class="card-modal-actions" id="confirm-actions"></div>
        </div>
      </div>
    
      <div class="toast-stack" id="toasts" aria-live="polite" aria-label="Уведомления"></div>`,Ip=`/* D2 · drawer карточки (S3) - k4755.
       Общие компоненты (drawer, meta, tabs, md-editor, comments, timeline,
       attachments, toast, buttons) живут в app.css/tokens.css; здесь только
       то, чего там нет: вход «наезд», Save-состояние, ack/readers, лимиты,
       просмотр вложения, подтверждения и демо-управление макетом. */
    
    [hidden] {
      display: none !important;
    }
    
    /* ---------- иконки, которых нет в общем наборе ---------- */
    
    .i-sun {
      --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round'%3E%3Ccircle cx='12' cy='12' r='4'/%3E%3Cpath d='M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4'/%3E%3C/svg%3E");
    }
    
    .i-moon {
      --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'/%3E%3C/svg%3E");
    }
    
    /* ---------- «наезд» drawer и backdrop ---------- */
    
    .card-backdrop {
      opacity: 0;
      transition: opacity var(--dur-backdrop) var(--ease-out);
    }
    
    .card-backdrop.is-open {
      opacity: 1;
    }
    
    .card-drawer {
      transform: translateX(100%);
    }
    
    .card-drawer.is-open {
      transform: translateX(0);
    }
    
    @media (prefers-reduced-motion: reduce) {
      .card-backdrop,
      .card-drawer {
        transition: none;
      }
    }
    
    /* ---------- демо-управление (вне S3) ---------- */
    
    .card-demo {
      position: fixed;
      top: 16px;
      left: 16px;
      z-index: 60;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      max-width: min(420px, calc(100vw - 32px));
      padding: 8px;
      border: 1px solid var(--border);
      border-radius: var(--r-panel);
      background: var(--surface);
      box-shadow: var(--shadow-md);
    }
    
    .card-demo-label {
      padding: 0 4px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    
    @media (max-width: 1100px) {
      .card-demo {
        max-width: calc(100vw - 752px);
        flex-direction: column;
        align-items: stretch;
      }
    
      .card-demo-label {
        display: none;
      }
    
      .card-demo .btn {
        justify-content: flex-start;
      }
    }
    
    /* ---------- шапка карточки ---------- */
    
    .card-drawer .drawer-head {
      padding-top: 14px;
    }
    
    .card-drawer .agent-live {
      align-items: center;
      overflow: visible;
      white-space: normal;
      text-overflow: clip;
    }
    
    .card-drawer .meta-value .link {
      flex-wrap: wrap;
    }
    
    /* ---------- табы: точка несохранённого и счётчики ---------- */
    
    .tab-dot {
      width: 6px;
      height: 6px;
      margin-left: 6px;
      flex: none;
      border-radius: 50%;
      background: var(--warning);
    }
    
    .tab-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 16px;
      margin-left: 6px;
      padding: 0 5px;
      border-radius: var(--r-pill);
      background: var(--surface-2);
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: 1;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    
    /* ---------- описание: Save ---------- */
    
    .save-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 10px;
    }
    
    .save-state {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    
    .save-state .i {
      --sz: 14px;
    }
    
    .save-state.is-dirty {
      color: var(--warning-ink);
    }
    
    /* ---------- комментарии: роль, ack, читатели ---------- */
    
    .pane-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }
    
    .pane-title {
      color: var(--text-dim);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    
    .seg-sm button {
      height: 24px;
      padding: 0 8px;
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
    
    .card-drawer .comment {
      padding: 8px 0;
    }
    
    .ack-btn {
      align-self: flex-start;
      height: 24px;
      margin-top: 4px;
      padding: 0 6px;
      font-size: var(--fs-micro);
    }
    
    .ack-btn .i {
      --sz: 14px;
    }
    
    .comment-acked {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      align-self: flex-start;
      margin-top: 6px;
      color: var(--success);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
    
    .comment-acked .i {
      --sz: 14px;
    }
    
    .comment-read.as-btn {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-height: 24px;
      margin-right: -4px;
      padding: 0 4px;
      border-radius: var(--r-chip);
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      white-space: nowrap;
    }
    
    .comment-read.as-btn:hover {
      background: var(--surface-2);
      color: var(--text);
    }
    
    .comment-read.as-btn .i {
      --sz: 12px;
      transition: transform var(--dur-fast) var(--ease-out);
    }
    
    .comment-read.as-btn[aria-expanded="true"] .i {
      transform: rotate(180deg);
    }
    
    .readers {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 6px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--r-icon);
      background: var(--bg);
    }
    
    .reader {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    
    .reader.is-unread {
      color: var(--text-muted);
    }
    
    .reader .av {
      --av: 20px;
    }
    
    .reader .i {
      --sz: 12px;
      margin-left: auto;
      color: var(--success);
    }
    
    .reader-note {
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
    
    .card-drawer .drawer-meta {
      gap: 8px 16px;
      margin-top: 10px;
      padding: 10px 0;
    }
    
    .card-drawer .composer {
      padding: 8px;
    }
    
    .card-drawer .composer-label {
      display: none;
    }
    
    .card-drawer .composer-area {
      min-height: 44px;
    }
    
    .card-drawer .composer-row {
      margin-top: 6px;
    }
    
    .composer-count {
      margin-left: auto;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    
    .composer-count.is-over {
      color: var(--danger);
    }
    
    /* ---------- история ---------- */
    
    .history-hint {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 10px;
      color: var(--text-muted);
      font-size: var(--fs-micro);
      line-height: var(--lh-micro);
    }
    
    .history-hint .i {
      --sz: 12px;
    }
    
    .timeline-more {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 10px 0 2px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    
    .timeline-more .i {
      --sz: 14px;
      animation: st-spin 1.4s linear infinite;
    }
    
    /* ---------- вложения ---------- */
    
    .thumb {
      cursor: zoom-in;
    }
    
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    
    .dropzone {
      cursor: pointer;
      transition:
        border-color var(--dur-fast) var(--ease-out),
        background var(--dur-fast) var(--ease-out),
        color var(--dur-fast) var(--ease-out);
    }
    
    .dropzone:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    
    .dropzone.is-drag {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-ink);
    }
    
    .dropzone.is-drag strong {
      color: var(--accent-ink);
    }
    
    /* ---------- просмотр вложения ---------- */
    
    .card-lightbox {
      position: fixed;
      inset: 0;
      z-index: 80;
      display: grid;
      place-items: center;
      padding: 32px;
      background: rgba(0, 0, 0, 0.72);
    }
    
    .card-lightbox-close {
      position: absolute;
      top: 16px;
      right: 16px;
      color: #fff;
      background: rgba(255, 255, 255, 0.12);
    }
    
    .card-lightbox-close:hover {
      background: rgba(255, 255, 255, 0.24);
      color: #fff;
    }
    
    .card-lightbox-figure {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      max-width: 100%;
      max-height: 100%;
    }
    
    .card-lightbox-media {
      display: grid;
      place-items: center;
      max-width: min(1000px, 90vw);
      max-height: 78vh;
      overflow: hidden;
      border-radius: var(--r-card);
      background: var(--surface);
      box-shadow: var(--shadow-lg);
    }
    
    .card-lightbox-media img {
      max-width: 100%;
      max-height: 78vh;
      object-fit: contain;
    }
    
    .card-lightbox-media svg {
      width: min(480px, 80vw);
      height: auto;
    }
    
    .card-lightbox-caption {
      color: #fff;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    
    /* ---------- подтверждения ---------- */
    
    .card-modal {
      position: fixed;
      inset: 0;
      z-index: 70;
      display: grid;
      place-items: center;
      padding: 24px;
      background: var(--overlay);
    }
    
    .card-modal-card {
      width: min(440px, 100%);
      padding: 20px;
      border: 1px solid var(--border);
      border-radius: var(--r-panel);
      background: var(--surface);
      box-shadow: var(--shadow-modal);
    }
    
    .card-modal-title {
      font-size: var(--fs-h2);
      line-height: var(--lh-h2);
      font-weight: 600;
    }
    
    .card-modal-text {
      margin-top: 8px;
      color: var(--text-muted);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    
    .card-modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
    `;function Lp(){return(0,d.jsx)(Np,{kind:`card`,html:Fp,css:Ip,theme:`light`,state:`description`,title:`Карточка k4687 · Оркестратор`})}function Rp(){return(0,d.jsxs)(`div`,{"data-state":`access`,children:[(0,d.jsx)(K,{screenKey:`06-settings`}),(0,d.jsx)(Tp,{})]})}function zp(){let{id:e=``}=ot(),{state:t,openCard:n,toast:r}=G(),i=nt(),a=(0,u.useRef)(null);return(0,u.useEffect)(()=>{a.current!==e&&(a.current=e,t.cards.some(t=>t.id===e)?n(e):r(`warning`,`Карточка не найдена`,e+` нет на доске`),i(`/board`,{replace:!0}))},[e,t.cards,n,r,i]),(0,d.jsx)(Ti,{})}function Bp(){return(0,d.jsx)(Oc,{children:(0,d.jsx)(Lr,{children:(0,d.jsxs)(Mt,{children:[(0,d.jsxs)(z,{path:`/`,element:(0,d.jsx)(zc,{}),children:[(0,d.jsx)(z,{index:!0,element:(0,d.jsx)(kt,{to:`/board`,replace:!0})}),(0,d.jsx)(z,{path:`board`,element:(0,d.jsx)(Ti,{})}),(0,d.jsx)(z,{path:`card/:id`,element:(0,d.jsx)(zp,{})}),(0,d.jsx)(z,{path:`agents`,element:(0,d.jsx)(Cl,{})}),(0,d.jsx)(z,{path:`releases`,element:(0,d.jsx)(md,{})}),(0,d.jsx)(z,{path:`review-queue`,element:(0,d.jsx)(Xd,{})}),(0,d.jsx)(z,{path:`metrics`,element:(0,d.jsx)(zs,{})}),(0,d.jsx)(z,{path:`metrics/experiments`,element:(0,d.jsx)(Pu,{})}),(0,d.jsx)(z,{path:`journal`,element:(0,d.jsx)(Bs,{})}),(0,d.jsx)(z,{path:`settings`,element:(0,d.jsx)(up,{})}),(0,d.jsx)(z,{path:`settings/access`,element:(0,d.jsx)(Rp,{})}),(0,d.jsx)(z,{path:`settings/experiments`,element:(0,d.jsx)(Lu,{})}),(0,d.jsx)(z,{path:`settings/soul`,element:(0,d.jsx)(Vs,{})}),(0,d.jsx)(z,{path:`settings/soul/history`,element:(0,d.jsx)(Hs,{})}),(0,d.jsx)(z,{path:`notifications`,element:(0,d.jsx)(Us,{})}),(0,d.jsx)(z,{path:`sidebar`,element:(0,d.jsx)(Ws,{})}),(0,d.jsx)(z,{path:`states`,element:(0,d.jsx)(Gs,{})}),(0,d.jsx)(z,{path:`tick-report`,element:(0,d.jsx)(Ks,{})}),(0,d.jsx)(z,{path:`model-wizard`,element:(0,d.jsx)(qs,{})}),(0,d.jsx)(z,{path:`epic`,element:(0,d.jsx)(Js,{})}),(0,d.jsx)(z,{path:`new-card`,element:(0,d.jsx)(Ys,{})}),(0,d.jsx)(z,{path:`shell`,element:(0,d.jsx)(Xs,{})}),(0,d.jsx)(z,{path:`experiments`,element:(0,d.jsx)(kt,{to:`/metrics/experiments`,replace:!0})})]}),Object.entries(Kr).map(([e,t])=>(0,d.jsx)(z,{path:t.route,element:(0,d.jsx)(Ni,{screen:t})},e)),(0,d.jsx)(z,{path:`/legacy`,element:(0,d.jsx)(Pp,{})}),(0,d.jsx)(z,{path:`/card`,element:(0,d.jsx)(Lp,{})}),(0,d.jsx)(z,{path:`*`,element:(0,d.jsx)(kt,{to:`/board`,replace:!0})})]})})})}function Vp(){return(0,d.jsx)(Ot,{initialEntries:[`/sidebar`],children:(0,d.jsx)(Bp,{})})}function Hp(e){let t=typeof e.size==`number`?e.size:16;return(0,d.jsxs)(`svg`,{width:t,height:t,viewBox:`0 0 16 16`,fill:`none`,stroke:`currentColor`,strokeWidth:1.4,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":`true`,focusable:`false`,children:[(0,d.jsx)(`rect`,{x:2,y:2.5,width:12,height:11,rx:1.5}),(0,d.jsx)(`path`,{d:`M2 6h12M6 6v7.5M10 6v7.5`})]})}var Up={inject:[`slots`],apply(e){e.effect(()=>e.slots.inject(`main`,()=>e.slots.register({name:`main`,key:`orchestrator`},Vp)),`orchestrator: main panel`),e.effect(()=>e.slots.inject(`sidebar.panellist`,()=>e.slots.register({name:`sidebar.panellist`,id:`orchestrator`,order:31,label:()=>`Оркестратор`},Hp)),`orchestrator: sidebar entry`)}};exports.NavIcon=Hp,exports.Panel=Vp,exports.default=Up;
    return module.exports.default ?? module.exports;
  },
});