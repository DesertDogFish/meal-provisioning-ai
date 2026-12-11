/**
 * Идентификатор устройства/браузера (k1717).
 *
 * Зачем. У элемента очереди синка теперь есть `deviceId` и `updatedAt`: по ним
 * журнал объясняет, ЧЬЯ правка победила при слиянии двух устройств, а не
 * «какая-то правка перезаписала другую». Id не привязан к пользователю: одно
 * устройство может войти другим аккаунтом, и это то же устройство.
 *
 * Где хранится. localStorage — переживает перезагрузку и выход из аккаунта
 * (logout чистит только токены/профиль). Если localStorage недоступен
 * (приватный режим, тестовый рантайм), id живёт в памяти до перезагрузки: очередь
 * работает, просто после перезапуска это будет «новое устройство».
 */

/** Ключ localStorage. Экспортирован, чтобы тесты не повторяли строку. */
export const DEVICE_ID_STORAGE_KEY = 'provision-device-id';

/** Id в памяти, когда localStorage недоступен. */
let memoryDeviceId: string | null = null;

function newDeviceId(): string {
  return crypto.randomUUID();
}

/**
 * Стабильный id устройства: читается из localStorage, при первом обращении
 * генерируется и сохраняется. Повторные вызовы в одном рантайме дают то же
 * значение.
 */
export function getDeviceId(): string {
  try {
    const stored = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (stored) return stored;
    const created = newDeviceId();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    memoryDeviceId ??= newDeviceId();
    return memoryDeviceId;
  }
}

/** Сброс кэша памяти (тесты без localStorage). */
export function resetDeviceIdCacheForTests(): void {
  memoryDeviceId = null;
}
