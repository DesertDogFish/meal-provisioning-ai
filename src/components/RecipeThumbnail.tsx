import { useState } from 'react';
import { Utensils } from 'lucide-react';

import { mediaUrl } from '../utils/mediaUrl';

/**
 * k694: картинка блюда с безопасным fallback — битая ссылка не оставляет img.
 *
 * k1693 (ADR 17): у картинки два источника. `imageAssetId` — байты в БД
 * (публичный /media/{id}, видят ВСЕ); `imageUrl` — ссылка-источник, бэкенд
 * отдаёт её только админу. Приоритет у ассета: это то, что реально лежит в БД
 * и не зависит от жизни чужого CDN.
 */
export function RecipeThumbnail({
  imageUrl, imageAssetId, name, size = 96,
}: {
  imageUrl?: string | null;
  imageAssetId?: number | null;
  name: string;
  size?: number;
}) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const src = mediaUrl(imageAssetId) ?? (imageUrl && imageUrl.trim() ? imageUrl.trim() : null);
  if (src && failedKey !== src) {
    return (
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
      <img
        src={src}
        alt={`Фото блюда «${name}»`}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedKey(src)}
        data-testid="recipe-image"
        data-source={mediaUrl(imageAssetId) ? 'asset' : 'url'}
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
        display: 'grid', placeItems: 'center', color: 'var(--text-2)', fontWeight: 700, fontSize: size / 4,
      }}
    >
      {initials || <Utensils size={size / 3} aria-hidden />}
    </div>
  );
}

export default RecipeThumbnail;
