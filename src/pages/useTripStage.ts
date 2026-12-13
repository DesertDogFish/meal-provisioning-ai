/**
 * k1687 (R8): стадия этапа похода - вынесено из useTripDetail.tsx.
 *
 * Стадия живёт в URL (?stage=) и ВМЕСТЕ с походом: при смене :id стадия
 * прошлого похода не должна записаться в ключ нового. URL всегда главнее
 * сохранённой; старый общий ключ применяется один раз и удаляется.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { parseStage } from '../components/StageTabBar';
import type { TabType } from '../types/tripDetail';
import { dropLegacyStage, resolveStage, writeSavedStage } from '../utils/tripStage';

export function useTripStage(id: string | undefined) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [stageState, setStageState] = useState<{ tripId?: string; stage: TabType }>(
    () => ({ tripId: id, stage: resolveStage(id, searchParams.get('stage')) }),
  );
  // Пока принадлежность не сошлась с текущим :id, стадию разрешаем заново
  // (URL → сохранённая этого похода → «Меню»): чужую стадию не отрисовываем.
  const activeTab: TabType = stageState.tripId === id
    ? stageState.stage
    : resolveStage(id, searchParams.get('stage'));
  const applyStage = (t: TabType) => {
    setStageState({ tripId: id, stage: t });
    writeSavedStage(id, t);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stage', t);
        return next;
      },
      { replace: true },
    );
  };
  // Смена похода без размонтирования: разрешаем стадию для нового :id.
  useEffect(() => {
    if (stageState.tripId === id) return;
    const resolved = resolveStage(id, searchParams.get('stage'));
    setStageState({ tripId: id, stage: resolved });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  // Миграция: общий ключ trip:lastStage применяется один раз и удаляется.
  useEffect(() => {
    dropLegacyStage();
  }, []);
  // URL всегда главнее: ?stage= извне, старый алиас канонизируем, иначе дописываем.
  useEffect(() => {
    const raw = searchParams.get('stage');
    if (raw) {
      const fromUrl = parseStage(raw);
      if (fromUrl !== activeTab) {
        setStageState({ tripId: id, stage: fromUrl });
        return;
      }
      if (raw === fromUrl) return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stage', activeTab);
        return next;
      },
      { replace: true },
    );
  }, [id, activeTab, searchParams, setSearchParams]);

  // true, когда стадия принадлежит текущему :id (можно записывать per-trip ключ).
  return { activeTab, applyStage, searchParams, setSearchParams, stageResolved: stageState.tripId === id };
}
