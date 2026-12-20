/* D3 · встраивание сырых экранов дизайна в общий каркас.
   HTML из src/screens/raw монтируется внутри оболочки (без собственной шапки и подложки),
   состояние экрана ведёт атрибут data-state - на нём построены CSS всех экранов. */
import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useNavigate } from 'react-router-dom';
import { staticScreens } from '../screens/registry';
import { taskCardElement } from './Screen';
import { COLUMNS, SIZE_ESTIMATE, nextCardId, type CardSize, type CardType, type Priority } from './panelData';
import { usePanel } from './panelStore';

export type RawScreenKey = keyof typeof staticScreens;

export interface RawScreenProps {
  screenKey: RawScreenKey;
  /** стартовое состояние; по умолчанию - из реестра экранов */
  state?: string;
  /** правка очищенной разметки (например, подстановка id карточки) */
  transform?: (html: string) => string;
  /** перехват внутренних ссылок раньше стандартной карты маршрутов */
  interceptHref?: (href: string) => boolean;
  className?: string;
}

const HREF_ROUTES: Record<string, string> = {
  '/01-shell': '/board',
  '/02-board': '/board',
  '/02-board-dark': '/board',
  '/04-metrics': '/metrics',
  '/05-journal': '/journal',
  '/06-settings': '/settings',
  '/06b-roles-soul': '/settings/soul',
  '/06c-roles-history': '/settings/soul/history',
  '/07-sidebar': '/sidebar',
  '/08-notifications': '/notifications',
  '/09-epic-stack': '/epic',
  '/10-states': '/states',
  '/11-new-card': '/new-card',
  '/12-tick-report': '/tick-report',
  '/13-model-wizard': '/model-wizard',
};

function cleanHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('c-app-header, .page-under, .modal-backdrop, .backdrop, .under-frame').forEach((el) => el.remove());
  const main = doc.body.querySelector(':scope > main');
  if (!main) return doc.body.innerHTML;
  if (main.classList.contains('content-wrap')) return main.innerHTML;
  const div = doc.createElement('div');
  div.className = main.className;
  div.innerHTML = main.innerHTML;
  return div.outerHTML;
}

function insertMarkdown(area: HTMLTextAreaElement, kind: string) {
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const selected = area.value.slice(start, end);
  const marks: Record<string, [string, string, string]> = {
    Жирный: ['**', '**', 'текст'],
    Курсив: ['*', '*', 'текст'],
    Код: ['`', '`', 'код'],
    Список: ['- ', '', 'пункт'],
    Ссылка: ['[', '](url)', 'текст'],
  };
  const mark = marks[kind];
  if (!mark) return;
  const [before, after, placeholder] = mark;
  area.setRangeText(before + (selected || placeholder) + after, start, end, 'end');
  area.dispatchEvent(new Event('input', { bubbles: true }));
  area.focus();
}

export function RawScreen({ screenKey, state, transform, interceptHref, className }: RawScreenProps) {
  const screen = staticScreens[screenKey];
  const hostRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const panel = usePanel();

  const html = useMemo(() => {
    const cleaned = cleanHtml(screen.html);
    return transform ? transform(cleaned) : cleaned;
  }, [screen.html, transform]);

  const initial = state ?? screen.state;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const roots: Root[] = [];
    host.querySelectorAll('c-task-card').forEach((node) => {
      const root = createRoot(node);
      root.render(taskCardElement(node));
      roots.push(root);
    });
    return () => roots.forEach((root) => root.unmount());
  }, [html]);

  function onHostClick(event: MouseEvent<HTMLDivElement>) {
    const host = hostRef.current;
    const target = event.target instanceof Element ? event.target : null;
    if (!host || !target) return;

    const anchor = target.closest('a[href]');
    if (anchor instanceof HTMLAnchorElement && anchor.classList.contains('md-save')) {
      event.preventDefault();
      host.querySelectorAll('.tab-dirty').forEach((dot) => dot.remove());
      panel.toast('success', 'Описание сохранено');
      return;
    }
    if (anchor instanceof HTMLAnchorElement) {
      const href = anchor.getAttribute('href') ?? '';
      if (href.startsWith('?state=')) {
        event.preventDefault();
        const next = new URLSearchParams(href.slice(1)).get('state');
        if (next) host.dataset.state = next;
        return;
      }
      if (href.startsWith('/') && !href.startsWith('//')) {
        event.preventDefault();
        if (interceptHref?.(href)) return;
        const path = href.split('?')[0];
        if (path === '/03-card-drawer') {
          panel.openCard('k4687');
          navigate('/board');
          return;
        }
        navigate(HREF_ROUTES[path] ?? '/board');
        return;
      }
    }

    const button = target.closest('button');
    if (!button) return;

    if (button.classList.contains('notif-readall')) {
      host.querySelectorAll('.notif-dot').forEach((dot) => dot.remove());
      button.textContent = 'Прочитано';
      (button as HTMLButtonElement).disabled = true;
      panel.readNotifications();
      return;
    }
    if (button.classList.contains('toast-close') || button.textContent?.trim() === 'Скрыть') {
      button.closest('.toast')?.remove();
      return;
    }
    if (button.closest('.journal-live')) {
      const live = button.closest('.journal-live');
      const paused = live?.classList.toggle('is-paused');
      button.innerHTML = paused
        ? '<i class="i i-play" aria-hidden="true"></i>Продолжить'
        : '<i class="i i-pause" aria-hidden="true"></i>Пауза';
      button.setAttribute('aria-pressed', String(Boolean(paused)));
      const status = live?.querySelector('.live-status');
      if (status) status.textContent = paused ? ' пауза' : ' live';
      return;
    }
    if (button.classList.contains('md-btn')) {
      const editor = button.closest('.md-editor');
      const area = editor?.querySelector('textarea');
      if (area) insertMarkdown(area, button.getAttribute('aria-label') ?? '');
      return;
    }
    if (button.classList.contains('md-reset')) {
      const editor = button.closest('.md-editor');
      const area = editor?.querySelector('textarea');
      if (area) {
        area.value = area.defaultValue;
        area.dispatchEvent(new Event('input', { bubbles: true }));
        panel.toast('accent', 'Изменения сброшены');
      }
      return;
    }
    if (button.classList.contains('thumb-remove')) {
      button.closest('.thumb')?.remove();
      panel.toast('accent', 'Файл удалён');
      return;
    }
    if (button.closest('.composer')) {
      const composer = button.closest('.composer');
      const area = composer?.querySelector('textarea');
      const list = composer?.parentElement?.querySelector('.comment-list') ?? document.querySelector('.comment-list');
      const text = area?.value.trim();
      if (!area || !text || !list) return;
      const article = document.createElement('article');
      article.className = 'comment';
      const av = document.createElement('span');
      av.className = 'av av--accent';
      av.setAttribute('aria-hidden', 'true');
      av.textContent = 'DD';
      const body = document.createElement('div');
      body.className = 'comment-body';
      const head = document.createElement('div');
      head.className = 'comment-head';
      const author = document.createElement('span');
      author.className = 'comment-author';
      author.textContent = 'владелец';
      const time = document.createElement('span');
      time.className = 'comment-time';
      time.textContent = 'сейчас';
      head.append(author, time);
      const copy = document.createElement('p');
      copy.className = 'comment-text';
      copy.textContent = text;
      body.append(head, copy);
      article.append(av, body);
      list.append(article);
      area.value = '';
      area.dispatchEvent(new Event('input', { bubbles: true }));
      panel.toast('success', 'Комментарий отправлен');
      return;
    }
    if (button.classList.contains('password-eye')) {
      const input = button.closest('.password-field')?.querySelector('input');
      if (input) input.type = input.type === 'password' ? 'text' : 'password';
      return;
    }
    if (button.classList.contains('hist-item')) {
      host.querySelectorAll('.hist-item').forEach((item) => item.classList.toggle('is-selected', item === button));
      return;
    }
    if (button.textContent?.includes('Создать карточку')) {
      const value = (selector: string) =>
        (host.querySelector(selector) as HTMLInputElement | HTMLSelectElement | null)?.value ?? '';
      const title = value('#new-card-title').trim();
      if (!title) {
        panel.toast('warning', 'Нужен заголовок', 'Заполни поле «Заголовок»');
        return;
      }
      const type = (host.querySelector('input[name="new-card-type"]:checked') as HTMLInputElement | null)?.value ?? 'feat';
      const priority = (host.querySelector('input[name="new-card-prio"]:checked') as HTMLInputElement | null)?.value ?? 'P2';
      const size = (host.querySelector('.nc-form .seg button.is-active')?.textContent?.trim() ?? 'C2') as CardSize;
      const column = COLUMNS.find((c) => c.title === value('#new-card-column'))?.id ?? 'triage';
      const agent = value('#new-card-agent');
      const epicText = value('#new-card-epic');
      const epicId = epicText.startsWith('k') ? epicText.split(' ')[0] : '';
      const release = value('#new-card-release');
      const tags = value('#new-card-tags')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
      panel.addCard(
        {
          id: nextCardId(panel.state.cards),
          columnId: column,
          type: type as CardType,
          priority: priority as Priority,
          size,
          status: 'waiting',
          agent: agent.startsWith('Авто') ? 'lead' : agent,
          estimate: SIZE_ESTIMATE[size],
          title,
          release: release || undefined,
          tags,
          description: value('#new-card-desc'),
        },
        epicId || undefined,
      );
      navigate('/board');
      return;
    }
    if (button.textContent?.trim() === 'Восстановить') {
      panel.toast('success', 'Версия восстановлена', 'Новый снапшот в истории, старый не переписан');
      return;
    }
    if (button.closest('.mzw-code-actions')) {
      const code = host.querySelector('.mzw-code')?.textContent ?? '';
      void navigator.clipboard?.writeText(code);
      panel.toast('accent', 'Сниппет скопирован');
      return;
    }
    if (button.classList.contains('calib-error') || button.closest('.calib-error')) {
      host.dataset.state = 'default';
      panel.toast('accent', 'Повторяю калибровку');
      return;
    }

    const seg = button.closest('.seg');
    if (seg) {
      seg.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('is-active', b === button);
        b.setAttribute('aria-pressed', String(b === button));
      });
      return;
    }
    if (button.hasAttribute('aria-pressed')) {
      const next = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(next));
      button.classList.toggle('is-on', next);
      button.classList.toggle('is-active', next);
    }
    if (button.classList.contains('role-item')) {
      host.querySelectorAll('.role-item').forEach((item) => item.classList.toggle('is-active', item === button));
    }
  }

  return (
    <div className={'raw-host ' + (className ?? '')} ref={hostRef} data-state={initial || undefined} onClick={onHostClick}>
      {screen.css ? <style>{screen.css}</style> : null}
      {/* nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- html - статическая разметка реестра экранов (src/screens/raw через ?raw); transform правит DOM-узлы, а не подставляет строки пользователя */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
