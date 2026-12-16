import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  RefreshCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import {PWAInstallButton} from '../components/feedback/PWAInstallButton';
import {
  clearAllEncryptedProjects,
  decryptFarmerProject,
  deleteEncryptedProject,
  listEncryptedProjects,
} from '../database/encrypted-projects';
import {triggerBlobDownload} from '../features/export/export-engine';
import {useOfflineReadiness} from '../hooks/useOnlineStatus';
import {useAppState} from '../stores/AppStateContext';
import type {EncryptedLocalProject} from '../types/template';

export const SettingsPage: React.FC = () => {
  const {settings, updateSettings, setActiveRecord, registerExtractedRecord, setRoute} =
    useAppState();
  const {report, refresh} = useOfflineReadiness();

  const [encryptedProjects, setEncryptedProjects] = useState<EncryptedLocalProject[]>([]);
  const [unlockPassphrases, setUnlockPassphrases] = useState<Record<string, string>>({});
  const [projectError, setProjectError] = useState<string | null>(null);

  const loadProjects = async () => {
    const rows = await listEncryptedProjects();
    setEncryptedProjects(rows);
  };

  useEffect(() => {
    void loadProjects();
  }, [settings.enableEncryptedLocalProjects]);

  const handleDecryptAndOpen = async (project: EncryptedLocalProject) => {
    setProjectError(null);
    const pass = unlockPassphrases[project.projectId] ?? '';
    try {
      const record = await decryptFarmerProject(project, pass);
      registerExtractedRecord(record);
      setActiveRecord(record);
      setRoute('review');
    } catch (err: unknown) {
      const e = err as {message?: string};
      setProjectError(e?.message || 'Failed to decrypt project.');
    }
  };

  const handleExportEncryptedJson = (project: EncryptedLocalProject) => {
    const blob = new Blob([JSON.stringify(project, null, 2)], {type: 'application/json'});
    triggerBlobDownload(blob, `${project.projectId}.fis-encrypted.json`);
  };

  const handleDeleteProject = async (projectId: string) => {
    await deleteEncryptedProject(projectId);
    await loadProjects();
  };

  const handleClearAllEncrypted = async () => {
    await clearAllEncryptedProjects();
    await loadProjects();
  };

  return (
    <div className="max-w-4xl space-y-8">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          Settings &amp; Online Extraction
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Preferences and templates are saved locally in IndexedDB (farmer_id_studio_local).
          Document extraction runs online via the server API without storing uploaded files.
        </p>
      </div>

      {/* Appearance & Export Defaults */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
          Interface &amp; Print Defaults
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
          <div>
            <label htmlFor="settings-theme" className="block font-medium mb-1.5">
              Color Theme
            </label>
            <select
              id="settings-theme"
              value={settings.theme}
              onChange={(e) =>
                void updateSettings({theme: e.target.value as 'light' | 'dark' | 'system'})
              }
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
            >
              <option value="light">Light (Crisp Studio)</option>
              <option value="dark">Dark (Low Glare)</option>
              <option value="system">Match Operating System</option>
            </select>
          </div>

          <div>
            <label htmlFor="settings-dpi" className="block font-medium mb-1.5">
              Default Export DPI
            </label>
            <select
              id="settings-dpi"
              value={settings.defaultDpi}
              onChange={(e) =>
                void updateSettings({defaultDpi: Number(e.target.value) as 300 | 600})
              }
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
            >
              <option value={300}>300 DPI (Fast &amp; Print-Ready)</option>
              <option value={600}>600 DPI (Ultra-Sharp PVC Printing)</option>
            </select>
          </div>

          <div>
            <label htmlFor="settings-export-format" className="block font-medium mb-1.5">
              Preferred Export Format
            </label>
            <select
              id="settings-export-format"
              value={settings.defaultExportFormat}
              onChange={(e) =>
                void updateSettings({
                  defaultExportFormat: e.target.value as typeof settings.defaultExportFormat,
                })
              }
              className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
            >
              <option value="pdf-two-sided">Two-Sided CR80 PDF</option>
              <option value="pdf-print-ready">Print-Ready PDF (with Bleed &amp; Crop Marks)</option>
              <option value="pdf-a4">A4 Multi-Card Sheet</option>
              <option value="png">Front &amp; Back PNG</option>
            </select>
          </div>

          <div>
            <span className="block font-medium mb-1.5">Extraction Mode</span>
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs text-stone-700 dark:text-stone-300">
              Online Extraction Only (PDF, JPG, PNG, WEBP · English &amp; Bengali)
            </div>
          </div>
        </div>
      </section>

      {/* Online Extraction Service Status */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Online Extraction Service Status
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Uploaded AgriStack PDFs and images are extracted online in memory via /api/extract.
              Card previews, templates, QR codes, and exports run directly in your browser.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Re-check Status</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {[
            {
              label: 'Network Connection',
              ok: report.isOnline,
              detail: report.isOnline
                ? 'Online — ready to send files for extraction'
                : 'Offline — reconnect to extract documents online',
            },
            {
              label: 'Online Extraction API',
              ok: report.onlineApiReady,
              detail: report.onlineApiReady
                ? 'Connected (/api/extract endpoint reachable)'
                : 'Extraction API unreachable — check server status',
            },
            {
              label: 'Extraction Engine Configuration',
              ok: report.geminiConfigured,
              detail: report.geminiConfigured
                ? 'Configured on server for PDF & image extraction'
                : 'Server API key not configured yet',
            },
            {
              label: 'Browser App Shell',
              ok: report.serviceWorkerReady,
              detail: report.serviceWorkerReady
                ? 'PWA app shell active'
                : 'Running in standard browser session',
            },
          ].map((row) => (
            <div
              key={row.label}
              className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex items-start gap-2.5"
            >
              {row.ok ? (
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}
              <div>
                <div className="font-semibold text-stone-900 dark:text-stone-100">{row.label}</div>
                <div className="text-stone-500 dark:text-stone-400 mt-0.5">{row.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Optional Opt-In Encrypted Local Projects */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <div className="flex items-start justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Lock className="h-4 w-4 text-stone-500" aria-hidden="true" />
              <span>Optional Encrypted Local Projects (Disabled by Default)</span>
            </h2>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Opt-in only. Uses Web Crypto AES-GCM 256-bit encryption with your passphrase to store
              re-openable projects strictly on this device. Never syncs or uploads. Browser storage
              is not equivalent to a hardware vault, and a forgotten passphrase cannot be recovered.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.enableEncryptedLocalProjects}
              onChange={(e) =>
                void updateSettings({enableEncryptedLocalProjects: e.target.checked})
              }
              className="rounded border-stone-300 text-emerald-700"
            />
            <span>Enable</span>
          </label>
        </div>

        {projectError && (
          <div className="text-xs font-medium text-red-700 dark:text-red-400">{projectError}</div>
        )}

        {encryptedProjects.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400">
            No encrypted local projects stored in IndexedDB.
          </p>
        ) : (
          <div className="space-y-2.5">
            {encryptedProjects.map((proj) => (
              <div
                key={proj.projectId}
                className="rounded-lg border border-stone-200 dark:border-stone-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    {proj.label}
                  </div>
                  <div className="font-mono text-[11px] text-stone-500">
                    Saved {new Date(proj.createdAt).toLocaleString()} · AES-GCM-256
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    aria-label={`Passphrase for ${proj.label}`}
                    placeholder="Passphrase"
                    value={unlockPassphrases[proj.projectId] ?? ''}
                    onChange={(e) =>
                      setUnlockPassphrases((prev) => ({
                        ...prev,
                        [proj.projectId]: e.target.value,
                      }))
                    }
                    className="w-32 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleDecryptAndOpen(proj)}
                    className="inline-flex items-center gap-1 rounded bg-emerald-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-900"
                  >
                    <Unlock className="h-3 w-3" aria-hidden="true" />
                    <span>Unlock</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Export encrypted JSON for ${proj.label}`}
                    onClick={() => handleExportEncryptedJson(proj)}
                    className="rounded border border-stone-300 dark:border-stone-700 p-1.5 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Permanently delete ${proj.label}`}
                    onClick={() => void handleDeleteProject(proj.projectId)}
                    className="rounded border border-stone-300 dark:border-stone-700 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => void handleClearAllEncrypted()}
                className="text-xs font-medium text-red-700 hover:underline dark:text-red-400"
              >
                Permanently delete all encrypted local projects
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
