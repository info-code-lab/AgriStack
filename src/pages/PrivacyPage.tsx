import React, {useEffect, useState} from 'react';
import {CheckCircle2, Database, Lock, ShieldCheck, Trash2} from 'lucide-react';
import {getLocalStorageInspection} from '../database/indexeddb';
import {useAppState} from '../stores/AppStateContext';

export const PrivacyPage: React.FC = () => {
  const {filesProcessedCount, cardsGeneratedCount, sessionHistory, clearSession} = useAppState();
  const [inspection, setInspection] = useState<{
    databaseName: string;
    templateCount: number;
    assetCount: number;
    encryptedProjectCount: number;
    hasSettings: boolean;
  } | null>(null);
  const [clearedNotice, setClearedNotice] = useState(false);

  const loadInspection = async () => {
    const data = await getLocalStorageInspection();
    setInspection(data);
  };

  useEffect(() => {
    void loadInspection();
  }, []);

  const handleClear = async () => {
    await clearSession();
    setClearedNotice(true);
    await loadInspection();
  };

  return (
    <div className="max-w-4xl space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Privacy &amp; Security Architecture
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Transparent audit of how Farmer ID Studio extracts AgriStack documents online in memory
            without server storage and generates cards inside your browser.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleClear()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-stone-900 dark:text-red-300 whitespace-nowrap"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear Active Session Data</span>
        </button>
      </div>

      {clearedNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>
            All in-memory farmer records, extracted data, and session history have been cleared.
          </span>
        </div>
      )}

      {/* Live Storage & Memory Audit */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Runtime Memory (Volatile)</span>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            Active PDF bytes, extracted FarmerRecord objects, photographs, page thumbnails, and
            export Blobs live strictly in RAM and disappear when you click Clear Session or close
            the tab.
          </p>
          <dl className="divide-y divide-stone-100 dark:divide-stone-800 text-xs pt-1">
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Active session records in RAM</dt>
              <dd className="font-mono tabular-nums font-semibold">{sessionHistory.length}</dd>
            </div>
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Files processed this session</dt>
              <dd className="font-mono tabular-nums font-semibold">{filesProcessedCount}</dd>
            </div>
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Exports generated this session</dt>
              <dd className="font-mono tabular-nums font-semibold">{cardsGeneratedCount}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
            <Database className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Local IndexedDB ({inspection?.databaseName ?? 'farmer_id_studio_local'})</span>
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            Default persistent stores contain only non-personal app preferences and reusable card
            templates. No farmer names, phone numbers, Aadhaar, addresses, or PDFs are saved by
            default.
          </p>
          <dl className="divide-y divide-stone-100 dark:divide-stone-800 text-xs pt-1">
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Custom card templates saved</dt>
              <dd className="font-mono tabular-nums font-semibold">
                {inspection?.templateCount ?? 0}
              </dd>
            </div>
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Non-personal preferences saved</dt>
              <dd className="font-mono font-semibold">{inspection?.hasSettings ? 'Yes' : 'No'}</dd>
            </div>
            <div className="py-2 flex justify-between">
              <dt className="text-stone-500">Opt-in AES-GCM encrypted projects</dt>
              <dd className="font-mono tabular-nums font-semibold">
                {inspection?.encryptedProjectCount ?? 0}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Mandatory Privacy Controls Checklist */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Lock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Enforced Privacy &amp; Accuracy Safeguards</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-stone-600 dark:text-stone-400">
          {[
            'Uploaded PDFs and images are extracted online via /api/extract strictly in ephemeral memory.',
            'No uploaded documents or farmer records are saved to server disk or any cloud database.',
            'Strict file-type allowlist and 20 MB size limit enforced on both client and server.',
            'Card rendering, QR code generation, and PNG/PDF/ZIP exports run directly in your browser.',
            'No personal data written to localStorage, URL parameters, or browser console logs.',
            'Aadhaar is never printed by default and excluded from QR codes.',
            'QR codes default to non-sensitive local reference strings only.',
            'Missing Farmer IDs stay blank and are never copied from Enrollment Numbers.',
            'Every card carries an editable non-official Information Card disclaimer.',
            'Object URLs are revoked after downloads and session memory clears on reload.',
          ].map((rule) => (
            <div key={rule} className="flex items-start gap-2">
              <CheckCircle2
                className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{rule}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
