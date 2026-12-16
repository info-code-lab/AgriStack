import type {CardTemplate} from '../types/template';
import {idbDelete, idbGetAll, idbPut, isIndexedDbAvailable, STORES} from './indexeddb';

export async function loadCustomTemplates(): Promise<CardTemplate[]> {
  if (!isIndexedDbAvailable()) return [];
  try {
    const items = await idbGetAll<CardTemplate>(STORES.TEMPLATES);
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export async function saveCustomTemplate(template: CardTemplate): Promise<CardTemplate> {
  const stamped: CardTemplate = {
    ...template,
    isBuiltIn: false,
    updatedAt: new Date().toISOString(),
  };
  if (isIndexedDbAvailable()) {
    await idbPut(STORES.TEMPLATES, stamped);
  }
  return stamped;
}

export async function deleteCustomTemplate(templateId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  await idbDelete(STORES.TEMPLATES, templateId);
}
