/** Минимальная форма плагина @capacitor/network, которой мы пользуемся. */
interface CapacitorNetwork {
  getStatus(): Promise<{ connected: boolean }>;
  addListener(event: string, cb: (status: { connected: boolean }) => void): void;
}

/**
 * k430: капитель сети. Различать «сеть пропала» и «сервер молчит» нужно на
 * старте: в первом случае идти в API бессмысленно (запрос уйдёт в никуда и
 * приложение будет стоять в «Проверяем сессию…»), во втором — надо идти.
 *
 * Возможность (capability) известна только после опроса Capacitor; в вебе её
 * нет вовсе — там доверяем navigator.onLine. Пока не известно, считаем сеть
 * доступной: лучше один лишний запрос в онлайне, чем пропущенный в офлайне.
 */
let onlineCapabilityKnown = false;
let onlineCapability = true;

/**
 * Асинхронно уточнить, есть ли сеть. Никогда не бросает.
 *
 * navigator.onLine проверяется ОТДЕЛЬНО: любое значение, отличное от boolean
 * (тесты/SSR), означает «сети не знаем» — тогда решает капитель.
 * Раньше `true` от onLine возвращался сразу, и подменённая в тестах строка
 * «false» ошибочно трактовалась как «онлайн».
 */
export async function probeOnline(): Promise<boolean> {
  const flag = typeof navigator === 'undefined' ? undefined : navigator.onLine;
  if (flag === true) return true;
  if (flag === false && onlineCapabilityKnown) return onlineCapability;
  return onlineCapability;
}
/** Синхронная та же подсказка — для решений, где await недопустим (тесты). */
export function probeOnlineSync(): boolean {
  const flag = typeof navigator === 'undefined' ? undefined : navigator.onLine;
  if (flag === true) return true;
  if (flag === false && onlineCapabilityKnown) return onlineCapability;
  return onlineCapability;
}

export class NetworkMonitor {
  private listeners: ((online: boolean) => void)[] = [];
  private online = navigator.onLine;

  constructor() {
    window.addEventListener('online', () => this.notify(true));
    window.addEventListener('offline', () => this.notify(false));
    this.initCapacitor();
  }

  private async initCapacitor() {
    const cap = (window as unknown as { Capacitor?: { Plugins?: { Network?: CapacitorNetwork } } }).Capacitor;
    const Network = cap?.Plugins?.Network;
    if (!Network) return;
    try {
      const status = await Network.getStatus();
      onlineCapabilityKnown = true;
      onlineCapability = status.connected;
      if (status.connected !== this.online) this.notify(status.connected);
      Network.addListener('networkStatusChange', (s: { connected: boolean }) => {
        onlineCapabilityKnown = true;
        onlineCapability = s.connected;
        this.online = s.connected;
        this.notify(s.connected);
      });
    } catch {
      // Capacitor Network упал — остаются web-события online/offline
    }
  }

  isOnline(): boolean {
    return this.online;
  }

  subscribe(cb: (online: boolean) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  private notify(online: boolean) {
    this.online = online;
    this.listeners.forEach((cb) => cb(online));
  }
}

export const networkMonitor = new NetworkMonitor();