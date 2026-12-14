/**
 * k3172: доступ к api ручных позиций закупки - в hooks, а не в components.
 */
import { addManualItem, type ManualItemInput } from '../api/tripManualItems';

/** Добавить ручную позицию к дню или ко всему походу. */
export async function addTripManualItem(tripId: string, input: ManualItemInput): Promise<void> {
  await addManualItem(tripId, input);
}
