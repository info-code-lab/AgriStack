import type {AppSettings} from '../types/template';
import {idbGet, idbPut, isIndexedDbAvailable, STORES} from './indexeddb';

const SETTINGS_KEY = 'default';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'light',
  defaultCardSize: 'cr80',
  defaultExportFormat: 'pdf-two-sided',
  defaultDpi: 300,
  language: 'en-bn',
  enableEncryptedLocalProjects: false,
  ocrLanguages: ['eng', 'ben'],
  offlineAssetsVersion: '1.0.0',
  updatedAt: new Date().toISOString(),
};

interface StoredSettingsRow extends AppSettings {
  key: string;
}

export async function loadAppSettings(): Promise<AppSettings> {
  if (!isIndexedDbAvailable()) return {...DEFAULT_APP_SETTINGS};
  try {
    const row = await idbGet<StoredSettingsRow>(STORES.APP_SETTINGS, SETTINGS_KEY);
    if (!row) return {...DEFAULT_APP_SETTINGS};
    const {key: _key, ...settings} = row;
    return {...DEFAULT_APP_SETTINGS, ...settings};
  } catch {
    return {...DEFAULT_APP_SETTINGS};
  }
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const row: StoredSettingsRow = {
    ...settings,
    updatedAt: new Date().toISOString(),
    key: SETTINGS_KEY,
  };
  await idbPut(STORES.APP_SETTINGS, row);
}
