/* Корень панели: контейнер, внутри которого действуют стили макета (скоупинг - vite-плагин). */
export const PANEL_ROOT_CLASS = 'orch-panel-root';

/** Элемент-контейнер панели в текущем документе. */
export function panelRoot(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.' + PANEL_ROOT_CLASS);
}
