import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { getRecipe } from '../api/client';
import { Button } from '../components/Button';
import { ScreenStateView } from '../components/ScreenStateViews';
import { useIsMobile } from '../components/FilterSheet';
import RecipeCookMobile from '../components/mobile/RecipeCookMobile';
import RecipeCookView from '../components/RecipeCookView';
import { useToast } from '../components/ToastProvider';
import type { Recipe } from '../types';

/**
 * «Готовим» — /recipes/:id/cook. k1187: логика в контейнере, разметка —
 * в RecipeCookView (десктоп) и RecipeCookMobile (мобайл).
 */

const STEP_RE = /^\s*(\d+[.)]|[-•])\s*/;

/** Разбивает текст рецепта на шаги: непустые строки. */
export function splitSteps(text: string): string[] {
  return text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
}

/** true, если строка уже пронумерована автором («1. …», «- …»). */
export function alreadyNumbered(line: string): boolean {
  return STEP_RE.test(line);
}

interface WakeLockSentinelLike { release: () => Promise<void>; addEventListener?: (type: string, fn: () => void) => void }

export default function RecipeCookPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showError } = useToast();
  const isMobile = useIsMobile();
  const initialServings = Number(searchParams.get('servings')) || null;
  const [servings, setServings] = useState<number | null>(initialServings);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [fontScale, setFontScale] = useState(1);
  const [wakeLocked, setWakeLocked] = useState(false);
  const [wakeSupported, setWakeSupported] = useState(true);
  const lockRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!id) return;
      try {
        setLoading(true);
        const data = await getRecipe(String(id));
        if (alive) setRecipe(data);
      } catch (err: unknown) {
        if (alive) showError(err instanceof Error ? err.message : 'Не удалось загрузить рецепт');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id, showError]);

  useEffect(() => {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!wl || typeof wl.request !== 'function') { setWakeSupported(false); return; }
    let cancelled = false;
    (async () => {
      try {
        const sentinel = await wl.request('screen');
        if (cancelled) { await sentinel.release(); return; }
        lockRef.current = sentinel;
        setWakeLocked(true);
        sentinel.addEventListener?.('release', () => { if (!cancelled) setWakeLocked(false); });
      } catch { setWakeLocked(false); }
    })();
    return () => {
      cancelled = true;
      const s = lockRef.current;
      lockRef.current = null;
      if (s) s.release().catch(() => { /* экран уже ушёл */ });
      setWakeLocked(false);
    };
  }, []);

  const steps = useMemo(() => splitSteps(recipe?.instructions ?? '').map((line) => ({
    text: line,
    numbered: alreadyNumbered(line),
  })), [recipe?.instructions]);

  const people = servings ?? recipe?.baseServings ?? 1;
  const scale = recipe?.baseServings ? people / recipe.baseServings : 1;

  if (loading) return <ScreenStateView loading />;

  if (!recipe) {
    return (
      <div className="max-w-lg mx-auto p-6" data-testid="cook-missing">
        <p className="mb-4" style={{ color: 'var(--text-2)' }}>Рецепт не найден.</p>
        <Button variant="soft" onClick={() => navigate('/recipes')}>К каталогу</Button>
      </div>
    );
  }

  if (isMobile) {
    return (
      <RecipeCookMobile
        recipe={recipe}
        steps={steps}
        people={people}
        scale={scale}
        fontScale={fontScale}
        onServings={(d) => setServings((p) => Math.max(1, (p ?? recipe.baseServings) + d))}
        onBack={() => navigate(-1)}
        wakeLocked={wakeLocked}
      />
    );
  }

  return (
    <RecipeCookView
      recipe={recipe}
      steps={steps}
      people={people}
      scale={scale}
      fontScale={fontScale}
      onFont={setFontScale}
      onServings={(d) => setServings((p) => Math.max(1, (p ?? recipe.baseServings) + d))}
      onBack={() => navigate(-1)}
      wakeLocked={wakeLocked}
    />
  );
}
