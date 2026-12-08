import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Minus, Plus, Sun } from 'lucide-react';

import { getRecipe } from '../api/client';
import { Button } from '../components/Button';
import PageLoader from '../components/PageLoader';
import { useIsMobile } from '../components/FilterSheet';
import RecipeCookMobile from '../components/mobile/RecipeCookMobile';
import { useToast } from '../components/ToastProvider';
import type { Recipe } from '../types';

/**
 * Задача recipe-instructions-ui (tasks/recipe-instructions-ui.md), подзадача 8.
 *
 * Экран «Готовим» — `/recipes/:id/cook`. Решение владельца 03.12.2026:
 * рецепт «открывается чуток отдельно»: крупный текст, автонумерация строк,
 * Wake Lock, чтобы экран телефона не гас на кухне.
 *
 * Текст хранится ОДНИМ блоком (не таблица шагов), поэтому нумерацию делает UI:
 * каждая непустая строка — шаг. Строки, которые уже начинаются с номера
 * («1. » или «1) »), не нумеруются повторно — иначе получилось бы «1. 1. …».
 *
 * Wake Lock: `navigator.wakeLock` есть не везде (iOS Safari, старые WebView).
 * Отсутствие — не ошибка: показываем честную пометку, а не ломаем экран.
 */

const STEP_RE = /^\s*(\d+[.)]|[-•])\s*/;

/** Разбивает текст рецепта на шаги: непустые строки. */
export function splitSteps(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** true, если строка уже пронумерована автором («1. …», «- …»). */
export function alreadyNumbered(line: string): boolean {
  return STEP_RE.test(line);
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
  addEventListener?: (type: string, fn: () => void) => void;
}

export default function RecipeCookPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showError } = useToast();
  const isMobile = useIsMobile();

  /** `?servings=N` — порций для масштабирования состава (необязательно). */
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
        if (alive) {
          showError(err instanceof Error ? err.message : 'Не удалось загрузить рецепт');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id, showError]);

  // Wake Lock: держим экран включённым, пока открыт этот экран.
  useEffect(() => {
    const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!wl || typeof wl.request !== 'function') {
      setWakeSupported(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const sentinel = await wl.request('screen');
        if (cancelled) { await sentinel.release(); return; }
        lockRef.current = sentinel;
        setWakeLocked(true);
        // Браузер сам отпускает блокировку при уходе в фон — восстанавливаем
        // при возврате, иначе экран на кухне гаснет после звонка/сворачивания.
        sentinel.addEventListener?.('release', () => {
          if (!cancelled) setWakeLocked(false);
        });
      } catch {
        // graceful-фолбэк: нет разрешения/нет API — просто не держим экран
        setWakeLocked(false);
      }
    })();
    return () => {
      cancelled = true;
      const s = lockRef.current;
      lockRef.current = null;
      if (s) s.release().catch(() => { /* экран уже ушёл — не страшно */ });
      setWakeLocked(false);
    };
  }, []);

  const steps = useMemo(() => {
    const text = recipe?.instructions ?? '';
    return splitSteps(text).map((line) => ({
      text: line,
      numbered: alreadyNumbered(line),
    }));
  }, [recipe?.instructions]);

  const people = servings ?? recipe?.baseServings ?? 1;
  const scale = recipe?.baseServings ? people / recipe.baseServings : 1;

  if (loading) return <PageLoader />;

  if (!recipe) {
    return (
      <div className="max-w-lg mx-auto p-6" data-testid="cook-missing">
        <p className="mb-4" style={{ color: 'var(--text-2)' }}>Рецепт не найден.</p>
        <Button variant="soft" onClick={() => navigate('/recipes')}>К каталогу</Button>
      </div>
    );
  }

  const hasText = steps.length > 0;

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
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-6 pb-24" data-testid="cook-page">
      <div className="flex items-center justify-between gap-2 mb-3">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)} aria-label="Назад" title="Назад">
          <ChevronLeft size={20} />
        </Button>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost" size="sm" aria-label="Мельче шрифт" title="Мельче"
            onClick={() => setFontScale((s) => Math.max(0.85, Math.round((s - 0.15) * 100) / 100))}
          >
            <Minus size={18} />
          </Button>
          <span className="text-xs w-10 text-center" style={{ color: 'var(--muted)' }} data-testid="cook-font-scale">
            {Math.round(fontScale * 100)}%
          </span>
          <Button
            variant="ghost" size="sm" aria-label="Крупнее шрифт" title="Крупнее"
            onClick={() => setFontScale((s) => Math.min(1.6, Math.round((s + 0.15) * 100) / 100))}
          >
            <Plus size={18} />
          </Button>
        </div>
      </div>

      <h1 className="text-2xl font-bold mb-1" style={{ color: 'var(--text)' }} data-testid="cook-title">
        {recipe.name}
      </h1>
      {recipe.description ? (
        <p className="mb-3" style={{ color: 'var(--text-2)' }} data-testid="cook-description">
          {recipe.description}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 mb-4 text-sm" style={{ color: 'var(--muted)' }}>
        {recipe.cookMinutes ? <span>{recipe.cookMinutes} мин</span> : null}
        <span className="flex items-center gap-1">
          порций:
          <Button variant="ghost" size="sm" aria-label="Меньше порций" title="Меньше порций"
                  onClick={() => setServings((p) => Math.max(1, (p ?? recipe.baseServings) - 1))}>
            <Minus size={14} />
          </Button>
          <span className="keep-num font-semibold" style={{ color: 'var(--text)' }} data-testid="cook-servings">{people}</span>
          <Button variant="ghost" size="sm" aria-label="Больше порций" title="Больше порций"
                  onClick={() => setServings((p) => (p ?? recipe.baseServings) + 1)}>
            <Plus size={14} />
          </Button>
        </span>
        {wakeSupported && wakeLocked ? (
          <span className="flex items-center gap-1" data-testid="cook-wakelock-on">
            <Sun size={14} /> экран не погаснет
          </span>
        ) : null}
      </div>

      {hasText ? (
        <ol className="space-y-3" data-testid="cook-steps">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 rounded-xl p-3" style={{ background: 'var(--surface)' }}>
              {step.numbered ? (
                // автор уже пронумеровал — не дублируем
                <span
                  aria-hidden="true"
                  className="flex-shrink-0"
                  data-testid="cook-step-text"
                  style={{ fontSize: `${1.05 * fontScale}rem`, lineHeight: 1.55, color: 'var(--text)' }}
                >
                  {step.text}
                </span>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="flex-shrink-0 font-bold"
                    data-testid="cook-step-num"
                    style={{ color: 'var(--wave-300)', fontSize: `${1.05 * fontScale}rem`, minWidth: '1.6em' }}
                  >
                    {i + 1}
                  </span>
                  <span
                    data-testid="cook-step-text"
                    style={{ fontSize: `${1.05 * fontScale}rem`, lineHeight: 1.55, color: 'var(--text)' }}
                  >
                    {step.text}
                  </span>
                </>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="cap" style={{ color: 'var(--text-2)' }} data-testid="cook-no-instructions">
          Рецепт не заполнен — добавьте текст в каталоге блюд.
        </p>
      )}

      {recipe.ingredients?.length ? (
        <div className="mt-6">
          <h2 className="text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>
            Состав на {people}
          </h2>
          <ul className="space-y-1" data-testid="cook-ingredients">
            {recipe.ingredients.map((ri, i) => {
              const name = ri.ingredient?.name ?? `#${ri.ingredientId}`;
              const unit = ri.ingredient?.unit ?? '';
              const amount = Math.round((ri.amount ?? 0) * scale * 1000) / 1000;
              return (
                <li key={i} className="flex justify-between text-sm" style={{ color: 'var(--text-2)' }}>
                  <span>{name}</span>
                  <span className="keep-num">{amount} {unit}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
