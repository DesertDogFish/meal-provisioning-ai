/* D3 · drawer карточки поверх любого экрана: разметка S3 + переключение табов по data-state. */
import { useEffect, useMemo } from 'react';
import { RawScreen } from './RawScreen';
import { usePanel } from './panelStore';

function cardTransform(cardId: string, title: string) {
  return (html: string): string => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('.drawer-id').forEach((el) => { el.textContent = cardId; });
    const heading = doc.querySelector('.drawer-title');
    if (heading) heading.textContent = title;
    return doc.body.innerHTML;
  };
}

export function CardDrawer() {
  const { state, closeCard } = usePanel();
  const card = state.cards.find((c) => c.id === state.drawerCardId);
  const cardId = card?.id ?? '';
  const cardTitle = card?.title ?? '';
  const transform = useMemo(() => cardTransform(cardId, cardTitle), [cardId, cardTitle]);

  useEffect(() => {
    if (!card) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCard();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [card, closeCard]);

  if (!card) return null;

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={closeCard} />
      <RawScreen
        screenKey="03-card-drawer"
        state="description"
        className="drawer-host"
        transform={transform}
        interceptHref={(href) => {
          if (href.startsWith('/02-board')) {
            closeCard();
            return true;
          }
          return false;
        }}
      />
    </>
  );
}
