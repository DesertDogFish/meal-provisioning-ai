/** k1191: данные интеграции (перенесено из удалённого EmisSettingsTab). */
export interface IntegrationInfo {
  id: number;
  provider: string;
  status: string;
  baseUrl: string;
  lastConnectedAt: string | null;
  lastSyncAt: string | null;
  errorMessage: string | null;
}
