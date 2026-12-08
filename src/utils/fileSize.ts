import { formatNum } from './format';

/** k1191: размер файла с запятой-разделителем (перенесено из EmisSettingsTab). */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${formatNum(bytes / (1024 * 1024), 1)} МБ`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${bytes} Б`;
}
