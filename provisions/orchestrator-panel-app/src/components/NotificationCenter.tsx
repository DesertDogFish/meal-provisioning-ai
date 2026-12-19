/* D4 · S8 Уведомления: центр у колокола, матрица «событие × канал» (Приложение G),
   звук click/uwu/none с громкостью - только после жеста пользователя (политика браузера). */
import { useEffect, useRef, useState } from 'react';
import { RawStyle } from './RawStyle';
import { usePanel, type PanelNotification, type ToastAction, type ToastKind } from './panelStore';

export type NotifEventKey =
  | 'decision_needed'
  | 'ci_red'
  | 'release_ready'
  | 'provider_error'
  | 'agent_fail'
  | 'gate_failed'
  | 'card_done'
  | 'integrate_refusal';

export interface NotifChannels {
  chat: boolean;
  toast: boolean;
  sound: boolean;
}

export type NotifMatrix = Record<NotifEventKey, NotifChannels>;

export interface NotifEventInfo {
  id: NotifEventKey;
  label: string;
  example: string;
  tone: ToastKind;
  cardId?: string;
}

export const NOTIF_EVENTS: NotifEventInfo[] = [
  { id: 'decision_needed', label: 'Нужно решение оркестратора', example: 'нужно решение: k4618 · Pre-release', tone: 'warning', cardId: 'k4618' },
  { id: 'ci_red', label: 'CI красный (PR / ветка)', example: 'CI на ПР красный — k4687', tone: 'danger', cardId: 'k4687' },
  { id: 'release_ready', label: 'Релиз готов к пушу', example: 'Релиз rel-17.12 готов к пушу: проверки зелёные', tone: 'success' },
  { id: 'provider_error', label: 'Сбой провайдера / поток встал', example: 'Провайдер исчерпал повторы: поток coder-2j встал', tone: 'danger' },
  { id: 'agent_fail', label: 'Пересоздание агента не удалось', example: 'agent_fail: пересоздание coder-3o не удалось', tone: 'danger' },
  { id: 'gate_failed', label: 'Релизная проверка упала', example: 'gate_failed: tests · 2 упавших теста', tone: 'warning' },
  { id: 'card_done', label: 'Карточка завершена / переход стадии', example: 'k4694 завершена · 43 мин', tone: 'success', cardId: 'k4694' },
  { id: 'integrate_refusal', label: 'Отказ интеграции / guard', example: 'integrate_refusal: скоуп не закреплён', tone: 'accent' },
];

const EVENT_BY_ID = Object.fromEntries(NOTIF_EVENTS.map((event) => [event.id, event])) as Record<NotifEventKey, NotifEventInfo>;

/** Матрица по умолчанию - Приложение G спеки: да/да/да для требующих действия, без звука для сбоев. */
export const DEFAULT_MATRIX: NotifMatrix = {
  decision_needed: { chat: true, toast: true, sound: true },
  ci_red: { chat: true, toast: true, sound: true },
  release_ready: { chat: true, toast: true, sound: true },
  provider_error: { chat: true, toast: true, sound: false },
  agent_fail: { chat: true, toast: true, sound: false },
  gate_failed: { chat: true, toast: true, sound: false },
  card_done: { chat: false, toast: false, sound: false },
  integrate_refusal: { chat: false, toast: false, sound: false },
};

export type SoundId = 'click' | 'uwu' | 'none';

export interface NotifPrefs {
  matrix: NotifMatrix;
  sound: SoundId;
  volume: number;
}

export const DEFAULT_PREFS: NotifPrefs = { matrix: DEFAULT_MATRIX, sound: 'click', volume: 0.6 };

const STORAGE_KEY = 'panel.notifications';

function cloneMatrix(matrix: NotifMatrix): NotifMatrix {
  return Object.fromEntries(
    (Object.keys(matrix) as NotifEventKey[]).map((key) => [key, { ...matrix[key] }]),
  ) as NotifMatrix;
}

export function readPrefs(storage?: Pick<Storage, 'getItem'> | null): NotifPrefs {
  try {
    const raw = (storage ?? (typeof window === 'undefined' ? null : window.localStorage))?.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS, matrix: cloneMatrix(DEFAULT_MATRIX) };
    const parsed = JSON.parse(raw) as Partial<NotifPrefs>;
    const matrix = cloneMatrix(DEFAULT_MATRIX);
    for (const key of Object.keys(matrix) as NotifEventKey[]) {
      const saved = parsed.matrix?.[key];
      if (saved) matrix[key] = { ...matrix[key], ...saved };
    }
    return {
      matrix,
      sound: parsed.sound === 'uwu' || parsed.sound === 'none' || parsed.sound === 'click' ? parsed.sound : DEFAULT_PREFS.sound,
      volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : DEFAULT_PREFS.volume,
    };
  } catch {
    return { ...DEFAULT_PREFS, matrix: cloneMatrix(DEFAULT_MATRIX) };
  }
}

export function writePrefs(prefs: NotifPrefs, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    (storage ?? (typeof window === 'undefined' ? null : window.localStorage))?.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* приватный режим без localStorage */
  }
}

/* ---------- звук ---------- */

let audioContext: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

/** Звук уведомления; false - проиграть нельзя (нет звука, нет WebAudio или контекст ещё заблокирован). */
export function playNotificationSound(sound: SoundId, volume: number): boolean {
  if (sound === 'none') return false;
  const ctx = audio();
  if (!ctx || ctx.state === 'suspended') return false;
  const gain = ctx.createGain();
  gain.gain.value = Math.min(1, Math.max(0, volume)) * 0.2;
  gain.connect(ctx.destination);
  const osc = ctx.createOscillator();
  osc.connect(gain);
  if (sound === 'click') {
    osc.type = 'square';
    osc.frequency.value = 880;
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(920, ctx.currentTime + 0.12);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  }
  return true;
}

/** Звук разрешён только после первого жеста пользователя и только если канал включён. */
export function shouldPlaySound(unlocked: boolean, channels: NotifChannels, sound: SoundId): boolean {
  return unlocked && channels.sound && sound !== 'none';
}

export function useAudioUnlock(): { unlocked: boolean; unlock: () => void } {
  const [unlocked, setUnlocked] = useState(false);
  useEffect(() => {
    if (unlocked) return;
    const onGesture = () => setUnlocked(true);
    document.addEventListener('pointerdown', onGesture, { once: true });
    document.addEventListener('keydown', onGesture, { once: true });
    return () => {
      document.removeEventListener('pointerdown', onGesture);
      document.removeEventListener('keydown', onGesture);
    };
  }, [unlocked]);
  return { unlocked, unlock: () => setUnlocked(true) };
}

/* ---------- доставка по матрице ---------- */

export interface DeliveryDeps {
  notify: (notification: PanelNotification) => void;
  toast: (kind: ToastKind, title: string, text?: string, extra?: { cardId?: string; actions?: ToastAction[] }) => void;
  play: (sound: SoundId, volume: number) => boolean;
  unlocked: boolean;
  now?: number;
}

export interface DeliveryResult {
  chat: boolean;
  toast: boolean;
  sound: boolean;
}

/** Один шаг доставки: матрица решает, какие каналы сработают. */
export function deliverNotification(event: NotifEventKey, prefs: NotifPrefs, deps: DeliveryDeps): DeliveryResult {
  const info = EVENT_BY_ID[event];
  const channels = prefs.matrix[event];
  const at = deps.now ?? Date.now();

  if (channels.chat) {
    deps.notify({
      id: 'n' + at + event,
      kind: info.tone,
      text: info.example,
      time: 'сейчас',
      read: false,
      cardId: info.cardId,
    });
  }
  if (channels.toast) {
    const actions: ToastAction[] = [
      ...(info.cardId ? [{ label: 'Открыть', cardId: info.cardId }] : []),
      { label: 'Скрыть' },
    ].slice(0, 2);
    deps.toast(info.tone, info.label, info.example, { cardId: info.cardId, actions });
  }
  const sound = shouldPlaySound(deps.unlocked, channels, prefs.sound);
  if (sound) deps.play(prefs.sound, prefs.volume);
  return { chat: channels.chat, toast: channels.toast, sound };
}

/* ---------- центр уведомлений ---------- */

const ICON_BY_KIND: Record<PanelNotification['kind'], string> = {
  danger: 'i-alert',
  warning: 'i-alert',
  success: 'i-check',
  accent: 'i-activity',
};

export function NotificationList({ onNavigate }: { onNavigate?: () => void }) {
  const { state, readNotification, openCard } = usePanel();
  return (
    <div className="notif-list">
      {state.notifications.map((notification) => (
        <button
          key={notification.id}
          className="notif-item"
          type="button"
          onClick={() => {
            readNotification(notification.id);
            if (notification.cardId) openCard(notification.cardId);
            onNavigate?.();
          }}
          style={{ width: '100%', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}
        >
          <span className={'notif-icon is-' + notification.kind} aria-hidden="true">
            <i className={'i ' + ICON_BY_KIND[notification.kind]} />
          </span>
          <span className="notif-body">
            <span className="notif-text">{notification.text}</span>
            <span className="notif-time">{notification.time}</span>
          </span>
          {notification.read ? null : <span className="notif-dot" aria-label="Непрочитанное" />}
        </button>
      ))}
      {state.notifications.length ? null : <p className="feed-hint" style={{ padding: '10px 14px' }}>Уведомлений нет</p>}
    </div>
  );
}

export function NotificationCenter() {
  const { state, readNotifications } = usePanel();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const unread = state.notifications.filter((notification) => !notification.read).length;

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        className="app-bell"
        type="button"
        aria-label={'Уведомления, ' + unread + ' непрочитанных'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <i className="i i-bell" aria-hidden="true" />
        {unread ? <span className="app-bell-count" aria-hidden="true">{unread}</span> : null}
      </button>
      {open ? (
        <div className="notif-center" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 100 }}>
          <div className="notif-head">
            <span className="notif-title">Уведомления</span>
            <button className="notif-readall" type="button" onClick={readNotifications}>Прочитать все</button>
          </div>
          <NotificationList onNavigate={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}

/* ---------- страница S8: центр, матрица и звук ---------- */

const SOUND_OPTIONS: { id: SoundId; label: string }[] = [
  { id: 'click', label: 'Щелчок' },
  { id: 'uwu', label: 'Уву' },
  { id: 'none', label: 'Без звука' },
];

export function NotificationsPage() {
  const { state, notify, toast, readNotifications } = usePanel();
  const [prefs, setPrefs] = useState<NotifPrefs>(() => readPrefs());
  const { unlocked, unlock } = useAudioUnlock();
  const [lastDelivery, setLastDelivery] = useState<DeliveryResult | null>(null);
  const [sampleOpen, setSampleOpen] = useState(true);

  function update(next: NotifPrefs) {
    setPrefs(next);
    writePrefs(next);
  }

  function toggleChannel(event: NotifEventKey, channel: keyof NotifChannels) {
    update({
      ...prefs,
      matrix: { ...prefs.matrix, [event]: { ...prefs.matrix[event], [channel]: !prefs.matrix[event][channel] } },
    });
  }

  function showEvent(event: NotifEventKey) {
    setLastDelivery(deliverNotification(event, prefs, {
      notify,
      toast,
      play: playNotificationSound,
      unlocked,
    }));
  }

  return (
    <>
      <RawStyle screenKey="08-notifications" />
      <main className="notif-page" style={{ minHeight: 0 }}>
        <div className="notif-wrap">
          <header className="notif-page-head">
            <span className="eyebrow">S8 · уведомления</span>
            <h1>Уведомления</h1>
            <p>Тост, чат-строка и центр уведомлений: каналы задаёт матрица, звук включается после жеста.</p>
          </header>

          <div className="notif-grid">
            <section className="spec-col" aria-label="Матрица каналов и звук">
              <div className="spec-label">Чат-строки</div>
              <div className="chat-surface" style={{ marginBottom: 20 }}>
                {state.notifications.slice(0, 3).map((notification) => (
                  <div key={notification.id} className={'chat-line is-' + notification.kind}>
                    <i className={'i ' + ICON_BY_KIND[notification.kind]} aria-hidden="true" />
                    <span>{notification.text}</span>
                  </div>
                ))}
                {state.notifications.length ? null : <div className="chat-line">Строк нет</div>}
              </div>

              <div className="spec-label">Матрица «событие × канал»</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-small)', lineHeight: 'var(--lh-small)' }}>
                <thead>
                  <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                    <th scope="col" style={{ padding: '4px 6px' }}>событие</th>
                    <th scope="col" style={{ padding: '4px 6px' }}>чат</th>
                    <th scope="col" style={{ padding: '4px 6px' }}>тост</th>
                    <th scope="col" style={{ padding: '4px 6px' }}>звук</th>
                    <th scope="col" style={{ padding: '4px 6px' }} />
                  </tr>
                </thead>
                <tbody>
                  {NOTIF_EVENTS.map((event) => (
                    <tr key={event.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '5px 6px' }}>{event.label}</td>
                      {(['chat', 'toast', 'sound'] as (keyof NotifChannels)[]).map((channel) => (
                        <td key={channel} style={{ padding: '5px 6px' }}>
                          <input
                            type="checkbox"
                            aria-label={event.label + ': ' + (channel === 'chat' ? 'чат' : channel === 'toast' ? 'тост' : 'звук')}
                            checked={prefs.matrix[event.id][channel]}
                            onChange={() => toggleChannel(event.id, channel)}
                          />
                        </td>
                      ))}
                      <td style={{ padding: '5px 6px', textAlign: 'right' }}>
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => showEvent(event.id)}>Показать</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="feed-hint" style={{ marginTop: 6 }}>
                {lastDelivery
                  ? 'последняя доставка: чат ' + (lastDelivery.chat ? 'да' : 'нет') + ' · тост ' + (lastDelivery.toast ? 'да' : 'нет') + ' · звук ' + (lastDelivery.sound ? 'да' : 'нет')
                  : 'нажми «Показать» - каналы возьмутся из матрицы'}
              </p>

              <div className="spec-label" style={{ marginTop: 20 }}>Звук</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <div className="field" style={{ width: 150 }}>
                  <label className="field-label" htmlFor="sound-id">Сигнал</label>
                  <div className="select-wrap">
                    <select className="select" id="sound-id" value={prefs.sound} onChange={(event) => update({ ...prefs, sound: event.target.value as SoundId })}>
                      {SOUND_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                    </select>
                    <i className="i i-chev-down" aria-hidden="true" />
                  </div>
                </div>
                <div className="field" style={{ flex: '1 1 180px' }}>
                  <label className="field-label" htmlFor="sound-volume">Громкость {Math.round(prefs.volume * 100)}%</label>
                  <input
                    id="sound-volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={prefs.volume}
                    onChange={(event) => update({ ...prefs, volume: Number(event.target.value) })}
                  />
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => {
                    unlock();
                    playNotificationSound(prefs.sound, prefs.volume);
                  }}
                >
                  <i className="i i-play" aria-hidden="true" />Прослушать
                </button>
              </div>
              <p className="feed-hint" style={{ marginTop: 4 }}>
                {unlocked ? 'жест был: звук разрешён' : 'звук молчит до первого клика - это ограничение браузера'}
              </p>
            </section>

            <div className="notif-col">
              <section aria-label="Центр уведомлений">
                <div className="spec-label">Центр уведомлений</div>
                <div className="notif-center">
                  <div className="notif-head">
                    <span className="notif-title">Уведомления</span>
                    <button className="notif-readall" type="button" onClick={readNotifications}>Прочитать все</button>
                  </div>
                  <NotificationList />
                </div>
              </section>

              <section aria-label="Тост">
                <div className="spec-label">Тост</div>
                {sampleOpen ? (
                  <div className="toast toast--danger" role="status">
                    <button className="toast-close" type="button" aria-label="Закрыть уведомление" onClick={() => setSampleOpen(false)}>
                      <i className="i i-x" aria-hidden="true" />
                    </button>
                    <div className="toast-head">
                      <i className="i i-alert toast-icon" aria-hidden="true" />
                      <span className="toast-title">CI на ПР красный</span>
                    </div>
                    <div className="toast-row">
                      <span className="toast-text">k4687 — открой карточку</span>
                      <span className="toast-actions">
                        <button className="btn btn-ghost btn-accent" type="button" onClick={() => toast('danger', 'CI на ПР красный', 'k4687 — открой карточку', { cardId: 'k4687', actions: [{ label: 'Открыть', cardId: 'k4687' }, { label: 'Скрыть' }] })}>Показать тост</button>
                      </span>
                    </div>
                  </div>
                ) : (
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => setSampleOpen(true)}>Вернуть пример тоста</button>
                )}
              </section>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
