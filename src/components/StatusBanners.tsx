import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import './StatusBanners.css';

/**
 * k3654: общий фиксированный слой статус-плашек.
 *
 * `TripSyncBanner` и `OfflineReadinessBanner` рендерились в потоке страницы:
 * появление/исчезновение сдвигало всё ниже (замер k3616: 67 px), и тап между
 * mousedown и mouseup уходил в соседний элемент. Теперь обе плашки живут в
 * одном слое у нижней кромки — раскладка страницы от них не зависит, а сам
 * слой не перехватывает нажатия (кликабельны только кнопки плашек), поэтому
 * элементы под ним остаются нажимаемыми.
 *
 * Слой один на приложение: плашки рендерятся из разных мест дерева (App и
 * страница похода), но складываются в общий столбец без наложений.
 */
const HOST_ID = 'status-banners';

function ensureHost(): HTMLElement {
  const existing = document.getElementById(HOST_ID);
  if (existing) return existing;
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.className = 'status-banners';
  document.body.appendChild(host);
  return host;
}

export default function StatusBanner({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(ensureHost()), []);
  return host ? createPortal(children, host) : null;
}
