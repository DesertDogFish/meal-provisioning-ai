import { useState } from 'react';
import { Utensils } from 'lucide-react';

/** k694: картинка блюда с безопасным fallback — битая ссылка не оставляет img. */
export function RecipeThumbnail({ imageUrl, name, size = 96 }: { imageUrl?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
      <img
        src={imageUrl}
        alt={`Фото блюда «${name}»`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        data-testid="recipe-image"
        style={{ width: size, height: size, objectFit: 'cover', borderRadius: 'var(--r-card, 12px)', background: 'var(--elev)' }}
      />
    );
  }
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  return (
    <div
      aria-label={`Нет фото блюда «${name}»`}
      data-testid="recipe-image-fallback"
      style={{
        width: size, height: size, borderRadius: 'var(--r-card, 12px)', background: 'var(--elev)',
        display: 'grid', placeItems: 'center', color: 'var(--muted)', fontWeight: 700, fontSize: size / 4,
      }}
    >
      {initials || <Utensils size={size / 3} aria-hidden />}
    </div>
  );
}

export default RecipeThumbnail;
