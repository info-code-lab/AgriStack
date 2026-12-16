import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {DEFAULT_APP_SETTINGS, loadAppSettings, saveAppSettings} from '../database/settings-repository';
import {
  deleteCustomTemplate,
  loadCustomTemplates,
  saveCustomTemplate,
} from '../database/template-repository';
import {BUILT_IN_TEMPLATES, cloneTemplate} from '../features/card-generator/default-templates';
import {DEFAULT_EXPORT_OPTIONS} from '../features/export/export-engine';
import type {FarmerRecord, SessionHistoryEntry} from '../types/farmer';
import type {AppSettings, CardTemplate, ExportOptions} from '../types/template';

export type AppRoute =
  | 'dashboard'
  | 'create'
  | 'review'
  | 'card-preview'
  | 'bulk'
  | 'template-studio'
  | 'templates'
  | 'session-history'
  | 'settings'
  | 'privacy'
  | 'help';

export interface BulkQueueItem {
  id: string;
  file: File;
  signature: string;
  isDuplicate: boolean;
  status: 'queued' | 'processing' | 'extracted' | 'verified' | 'error' | 'cancelled';
  progressPercent: number;
  progressMessage: string;
  error?: string;
  record?: FarmerRecord;
}

interface AppStateContextValue {
  route: AppRoute;
  setRoute: (route: AppRoute) => void;

  // Strictly in-memory session state (never persisted silently)
  activeRecord: FarmerRecord | null;
  setActiveRecord: (record: FarmerRecord | null) => void;
  updateActiveRecord: (updater: (prev: FarmerRecord) => FarmerRecord) => void;
  sessionRecords: Record<string, FarmerRecord>;
  registerExtractedRecord: (record: FarmerRecord) => void;
  markRecordVerified: (recordId: string) => void;
  incrementCardsGenerated: (recordId: string, delta?: number) => void;
  sessionHistory: SessionHistoryEntry[];
  sessionFileSignatures: Set<string>;
  addSessionFileSignature: (sig: string) => void;
  filesProcessedCount: number;
  cardsGeneratedCount: number;
  clearSession: () => Promise<void>;

  // Bulk queue (memory only)
  bulkItems: BulkQueueItem[];
  setBulkItems: React.Dispatch<React.SetStateAction<BulkQueueItem[]>>;

  // Local IndexedDB-backed templates & non-personal settings
  allTemplates: CardTemplate[];
  customTemplates: CardTemplate[];
  activeTemplateId: string;
  activeTemplate: CardTemplate;
  setActiveTemplateId: (id: string) => void;
  saveTemplateLocally: (template: CardTemplate) => Promise<CardTemplate>;
  duplicateTemplateLocally: (template: CardTemplate) => Promise<CardTemplate>;
  renameTemplateLocally: (templateId: string, newName: string) => Promise<void>;
  removeTemplateLocally: (templateId: string) => Promise<void>;

  // Export & app settings
  exportOptions: ExportOptions;
  setExportOptions: React.Dispatch<React.SetStateAction<ExportOptions>>;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [route, setRoute] = useState<AppRoute>('dashboard');

  // Strictly in-memory farmer data
  const [activeRecord, setActiveRecordState] = useState<FarmerRecord | null>(null);
  const [sessionRecords, setSessionRecords] = useState<Record<string, FarmerRecord>>({});
  const [sessionHistory, setSessionHistory] = useState<SessionHistoryEntry[]>([]);
  const [sessionFileSignatures, setSessionFileSignatures] = useState<Set<string>>(() => new Set());
  const [filesProcessedCount, setFilesProcessedCount] = useState(0);
  const [cardsGeneratedCount, setCardsGeneratedCount] = useState(0);
  const [bulkItems, setBulkItems] = useState<BulkQueueItem[]>([]);

  // Local IndexedDB non-personal settings & templates
  const [customTemplates, setCustomTemplates] = useState<CardTemplate[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(BUILT_IN_TEMPLATES[0].templateId);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);

  useEffect(() => {
    void (async () => {
      const [loadedSettings, loadedTemplates] = await Promise.all([
        loadAppSettings(),
        loadCustomTemplates(),
      ]);
      setSettings(loadedSettings);
      setExportOptions((prev) => ({...prev, dpi: loadedSettings.defaultDpi}));
      setCustomTemplates(loadedTemplates);
    })();
  }, []);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = (isDark: boolean) => {
      if (isDark) root.classList.add('dark');
      else root.classList.remove('dark');
    };
    if (settings.theme === 'dark') {
      apply(true);
    } else if (settings.theme === 'light') {
      apply(false);
    } else {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [settings.theme]);

  const allTemplates = useMemo(
    () => [...BUILT_IN_TEMPLATES, ...customTemplates],
    [customTemplates],
  );

  const activeTemplate = useMemo(
    () =>
      allTemplates.find((t) => t.templateId === activeTemplateId) ?? BUILT_IN_TEMPLATES[0],
    [allTemplates, activeTemplateId],
  );

  const setActiveRecord = useCallback((record: FarmerRecord | null) => {
    setActiveRecordState(record);
    if (record) {
      setSessionRecords((prev) => ({...prev, [record.id]: record}));
    }
  }, []);

  const updateActiveRecord = useCallback((updater: (prev: FarmerRecord) => FarmerRecord) => {
    setActiveRecordState((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setSessionRecords((map) => ({...map, [next.id]: next}));
      setSessionHistory((hist) =>
        hist.map((entry) =>
          entry.recordId === next.id
            ? {
                ...entry,
                farmerNamePreview: next.farmerNameEnglish || 'Unnamed record',
                enrollmentNumber: next.enrollmentNumber,
                farmerId: next.farmerId,
                landRecordCount: next.landRecords.length,
                status: next.verifiedByUser
                  ? entry.cardsGeneratedCount > 0
                    ? 'card-generated'
                    : 'verified'
                  : 'extracted',
              }
            : entry,
        ),
      );
      return next;
    });
  }, []);

  const registerExtractedRecord = useCallback((record: FarmerRecord) => {
    setSessionRecords((prev) => ({...prev, [record.id]: record}));
    setFilesProcessedCount((c) => c + 1);
    setSessionHistory((prev) => [
      {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        recordId: record.id,
        sourceFileName: record.sourceFileName || 'Manual Entry',
        farmerNamePreview: record.farmerNameEnglish || 'Unnamed record',
        enrollmentNumber: record.enrollmentNumber,
        farmerId: record.farmerId,
        pageCount: record.sourcePageCount,
        landRecordCount: record.landRecords.length,
        cardsGeneratedCount: 0,
        status: record.verifiedByUser ? 'verified' : 'extracted',
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ]);
  }, []);

  const markRecordVerified = useCallback((recordId: string) => {
    setSessionRecords((prev) => {
      const existing = prev[recordId];
      if (!existing) return prev;
      return {...prev, [recordId]: {...existing, verifiedByUser: true}};
    });
    setActiveRecordState((prev) =>
      prev && prev.id === recordId ? {...prev, verifiedByUser: true} : prev,
    );
    setSessionHistory((prev) =>
      prev.map((h) =>
        h.recordId === recordId
          ? {...h, status: h.cardsGeneratedCount > 0 ? 'card-generated' : 'verified'}
          : h,
      ),
    );
  }, []);

  const incrementCardsGenerated = useCallback((recordId: string, delta = 1) => {
    setCardsGeneratedCount((c) => c + delta);
    setSessionHistory((prev) =>
      prev.map((h) =>
        h.recordId === recordId
          ? {...h, cardsGeneratedCount: h.cardsGeneratedCount + delta, status: 'card-generated'}
          : h,
      ),
    );
  }, []);

  const addSessionFileSignature = useCallback((sig: string) => {
    setSessionFileSignatures((prev) => {
      const next = new Set(prev);
      next.add(sig);
      return next;
    });
  }, []);

  const clearSession = useCallback(async () => {
    setActiveRecordState(null);
    setSessionRecords({});
    setSessionHistory([]);
    setSessionFileSignatures(new Set());
    setFilesProcessedCount(0);
    setCardsGeneratedCount(0);
    setBulkItems([]);
  }, []);

  const saveTemplateLocally = useCallback(async (template: CardTemplate): Promise<CardTemplate> => {
    const saved = await saveCustomTemplate(template);
    setCustomTemplates((prev) => {
      const idx = prev.findIndex((t) => t.templateId === saved.templateId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [saved, ...prev];
    });
    setActiveTemplateId(saved.templateId);
    return saved;
  }, []);

  const duplicateTemplateLocally = useCallback(
    async (template: CardTemplate): Promise<CardTemplate> => {
      const copy = cloneTemplate(template);
      copy.templateId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      copy.templateName = `${template.templateName} (Copy)`;
      copy.isBuiltIn = false;
      copy.createdAt = new Date().toISOString();
      copy.updatedAt = copy.createdAt;
      return saveTemplateLocally(copy);
    },
    [saveTemplateLocally],
  );

  const renameTemplateLocally = useCallback(
    async (templateId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const target = customTemplates.find((t) => t.templateId === templateId);
      if (!target) return;
      await saveTemplateLocally({...target, templateName: trimmed});
    },
    [customTemplates, saveTemplateLocally],
  );

  const removeTemplateLocally = useCallback(
    async (templateId: string) => {
      await deleteCustomTemplate(templateId);
      setCustomTemplates((prev) => prev.filter((t) => t.templateId !== templateId));
      setActiveTemplateId((curr) =>
        curr === templateId ? BUILT_IN_TEMPLATES[0].templateId : curr,
      );
    },
    [],
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {...prev, ...patch, updatedAt: new Date().toISOString()};
      void saveAppSettings(next);
      return next;
    });
    if (patch.defaultDpi) {
      setExportOptions((prev) => ({...prev, dpi: patch.defaultDpi!}));
    }
  }, []);

  const value: AppStateContextValue = {
    route,
    setRoute,
    activeRecord,
    setActiveRecord,
    updateActiveRecord,
    sessionRecords,
    registerExtractedRecord,
    markRecordVerified,
    incrementCardsGenerated,
    sessionHistory,
    sessionFileSignatures,
    addSessionFileSignature,
    filesProcessedCount,
    cardsGeneratedCount,
    clearSession,
    bulkItems,
    setBulkItems,
    allTemplates,
    customTemplates,
    activeTemplateId,
    activeTemplate,
    setActiveTemplateId,
    saveTemplateLocally,
    duplicateTemplateLocally,
    renameTemplateLocally,
    removeTemplateLocally,
    exportOptions,
    setExportOptions,
    settings,
    updateSettings,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider.');
  return ctx;
}
