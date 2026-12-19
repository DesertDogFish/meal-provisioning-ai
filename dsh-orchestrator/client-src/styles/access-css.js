// 5A.13 · «Доступ»: модалка подтверждения перевыпуска data-токена.
// Остальные классы страницы (.set-pane, .set-head, .access-*, .field*, .btn*,
// .switch*, .password-*) уже перенесены в styles/settings-css.js (S6, 1:1 из
// 06-settings.css и app.css) - здесь только то, чего в S6 нет: каркас модалки
// из app.css и 11-new-card.css плюс ширина confirm-modal из panel.css.
// Скоуп - .orch-panel-root: body/:root не трогаются, чужой DSH UI не красится.
export default `@scope (.orch-panel-root) {
  .modal-backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); }

  .modal { position: fixed; top: 50%; left: 50%; z-index: 50; display: flex; flex-direction: column; width: 960px; height: 720px; max-width: calc(100vw - 32px); max-height: 100vh; overflow: hidden; background: var(--surface); border: 1px solid var(--border); border-radius: var(--r-panel); box-shadow: var(--shadow-modal); transform: translate(-50%, -50%); }

  .nc-modal { width: 640px; }

  .nc-modal.confirm-modal { width: 460px; height: auto; max-height: 80vh; }

  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 56px; padding: 0 16px 0 24px; border-bottom: 1px solid var(--border); }

  .modal-title { font-size: var(--fs-h1); line-height: var(--lh-h1); font-weight: 600; }

  .nc-body { flex: 1; min-height: 0; overflow-y: auto; padding: 20px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }

  .modal-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; height: 64px; padding: 0 24px; border-top: 1px solid var(--border); background: var(--surface); }
}
`
