import { useState } from 'react';

/** k968: превью продукта 32×32 (radius 8) с fallback-инициалами. */
export function ProductThumb({ imageUrl, name, size = 32 }: { imageUrl?: string | null; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
      <img
        src={imageUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        data-testid="product-thumb-image"
        style={{ width: size, height: size, flex: '0 0 auto', objectFit: 'cover', borderRadius: 8, background: 'var(--elev)' }}
      />
    );
  }
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
  return (
    <span
      aria-hidden
      data-testid="product-thumb-fallback"
      style={{
        width: size, height: size, flex: '0 0 auto', borderRadius: 8, background: 'var(--elev)',
        display: 'inline-grid', placeItems: 'center', color: 'var(--muted)', fontWeight: 700, fontSize: size / 3,
      }}
    >
      {initials || '?'}
    </span>
  );
}
