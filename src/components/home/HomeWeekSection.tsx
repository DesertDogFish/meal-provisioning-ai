/**
 * k1672: домашняя панель на экране похода - только для kind=HOME.
 * Обычный поход не меняется: компонент возвращает null.
 */
import type { TripKind } from '../../types';
import { isHomeTrip } from '../../utils/tripKind';

import HomeWeekPanel, { type HomeWeekRecipe } from './HomeWeekPanel';

export interface HomeWeekSectionProps {
  kind?: TripKind | null;
  recipes: HomeWeekRecipe[];
  start?: string;
}

export default function HomeWeekSection({ kind, recipes, start }: HomeWeekSectionProps) {
  if (kind !== 'HOME') return null;
  return <HomeWeekPanel recipes={recipes} start={start} />;
}
