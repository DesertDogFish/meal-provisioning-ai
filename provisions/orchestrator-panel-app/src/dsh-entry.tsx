/* Вход панели в DSH: тот же App, что в браузере, но в MemoryRouter и слотах плагина.
   Файл собирается vite build:client в lazy-CJS бандл window.__ModuleLoader__.load({ id, factory }). */
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import './styles/tokens.css';
import './styles/app.css';
import './styles/components.css';
import './styles/bridge.css';

/** Слоты и эффекты клиентского контекста DSH (dsh-doc: references/ui-plugin.md). */
interface SlotOptions {
  name: string;
  [key: string]: unknown;
}

interface Slots {
  inject(ownerKey: string, install: () => () => void): () => void;
  register(options: SlotOptions, component: (props: Record<string, unknown>) => unknown): () => void;
}

interface ClientContext {
  slots: Slots;
  effect(effect: () => () => void, label?: string): () => void;
}

/**
 * Содержимое панели: боковая запись и main-слот связаны одним id, поэтому панель
 * стартует с экрана боковой панели макета (/sidebar); дальше работают ссылки App.
 */
export function Panel() {
  return (
    <MemoryRouter initialEntries={['/sidebar']}>
      <App />
    </MemoryRouter>
  );
}

/** Иконка записи в списке панелей боковой панели: доска с колонками. */
export function NavIcon(props: Record<string, unknown>) {
  const size = typeof props.size === 'number' ? props.size : 16;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x={2} y={2.5} width={12} height={11} rx={1.5} />
      <path d="M2 6h12M6 6v7.5M10 6v7.5" />
    </svg>
  );
}

const plugin = {
  inject: ['slots'],
  apply(ctx: ClientContext) {
    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
      { name: 'main', key: 'orchestrator' },
      Panel,
    )), 'orchestrator: main panel');
    ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
      { name: 'sidebar.panellist', id: 'orchestrator', order: 31, label: () => 'Оркестратор' },
      NavIcon,
    )), 'orchestrator: sidebar entry');
  },
};

export default plugin;
