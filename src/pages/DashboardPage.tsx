import React from 'react';
import {
  ArrowRight,
  CreditCard,
  FilePlus2,
  Files,
  Palette,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {CardCanvasPreview} from '../components/card/CardCanvasPreview';
import {DropzoneUploader} from '../components/upload/DropzoneUploader';
import {useAppState} from '../stores/AppStateContext';

interface DashboardPageProps {
  onQuickUploadFile: (file: File) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({onQuickUploadFile}) => {
  const {
    setRoute,
    filesProcessedCount,
    cardsGeneratedCount,
    sessionHistory,
    sessionRecords,
    setActiveRecord,
    clearSession,
    allTemplates,
    activeTemplateId,
    setActiveTemplateId,
  } = useAppState();

  const handleOpenHistoryRecord = (recordId: string, goToCard: boolean) => {
    const rec = sessionRecords[recordId];
    if (!rec) return;
    setActiveRecord(rec);
    setRoute(goToCard && rec.verifiedByUser ? 'card-preview' : 'review');
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Farmer ID Studio
          </h1>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400 max-w-2xl">
            Extract AgriStack Farmer Registration PDFs or scanned images online, verify every
            field, and export print-ready CR80 Farmer Information Cards.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {sessionHistory.length > 0 && (
            <button
              type="button"
              onClick={() => void clearSession()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Session</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setRoute('create')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 whitespace-nowrap"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>Create Farmer ID</span>
          </button>
        </div>
      </div>

      {/* Honest Session Summary Strip */}
      <section aria-label="Current Session Summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-stone-200 dark:border-stone-800 rounded-xl bg-white dark:bg-stone-900 divide-y sm:divide-y-0 sm:divide-x divide-stone-200 dark:divide-stone-800">
        <div className="p-5">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Files Processed (Session)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
            {filesProcessedCount}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Memory-only · resets on reload
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Cards Generated (Session)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
            {cardsGeneratedCount}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            CR80 85.60 × 53.98 mm exports
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Available Card Templates
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">
            {allTemplates.length}
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Stored locally in IndexedDB
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
            Privacy Guarantee
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Online extraction · No storage</span>
          </div>
          <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Processed in memory · Not saved on server
          </div>
        </div>
      </section>

      {/* Primary Dropzone + Quick Workflow Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 flex flex-col">
          <DropzoneUploader
            inputId="dashboard-upload-input"
            title="Upload Farmer Registration PDF"
            subtitle="Select an AgriStack Farmer Registration PDF or scanned page image to extract personal details, land ownership tables, and Bengali/English fields online."
            onFilesSelected={(files) => {
              if (files[0]) onQuickUploadFile(files[0]);
            }}
          />
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
              Other Workflows
            </h2>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              Built for fast daily use in CSC counters and service centers.
            </p>

            <div className="mt-4 divide-y divide-stone-200 dark:divide-stone-800">
              <button
                type="button"
                onClick={() => setRoute('bulk')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:text-emerald-800 dark:hover:text-emerald-400 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <Files className="h-4 w-4 mt-0.5 text-stone-500 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="text-sm font-medium">Bulk ID Generator</div>
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      Process multiple PDFs independently and export a ZIP
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setRoute('template-studio')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:text-emerald-800 dark:hover:text-emerald-400 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <Palette className="h-4 w-4 mt-0.5 text-stone-500 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="text-sm font-medium">Template Studio</div>
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      Drag, resize, and customize front &amp; back CR80 layouts
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setRoute('privacy')}
                className="w-full py-3 flex items-center justify-between gap-3 text-left hover:text-emerald-800 dark:hover:text-emerald-400 transition-colors"
              >
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-4 w-4 mt-0.5 text-stone-500 shrink-0" aria-hidden="true" />
                  <div>
                    <div className="text-sm font-medium">Privacy &amp; Security Audit</div>
                    <div className="text-xs text-stone-500 dark:text-stone-400">
                      Inspect local IndexedDB stores and session data controls
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-stone-400 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400 border-t border-stone-200 dark:border-stone-800 pt-3">
            Generated outputs are clearly labeled as user-created Farmer Information Cards, never
            official government identity documents.
          </p>
        </div>
      </section>

      {/* Recent Session Activity (Memory Only — Honest Empty State) */}
      <section aria-labelledby="recent-activity-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2
              id="recent-activity-heading"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              Recent Session Activity
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Held strictly in browser memory during this visit. Automatically cleared on reload.
            </p>
          </div>
          {sessionHistory.length > 0 && (
            <button
              type="button"
              onClick={() => setRoute('session-history')}
              className="text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400"
            >
              View all session records
            </button>
          )}
        </div>

        {sessionHistory.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-8 text-center">
            <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
              No files processed in this session yet.
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
              Upload an AgriStack registration PDF above or start a manual entry to see real-time
              extraction and verification progress here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-xs font-medium text-stone-500 dark:text-stone-400">
                <tr>
                  <th className="px-4 py-3">Source Document</th>
                  <th className="px-4 py-3">Farmer Name</th>
                  <th className="px-4 py-3">Enrollment / Farmer ID</th>
                  <th className="px-4 py-3 text-right">Land Rows</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {sessionHistory.slice(0, 5).map((item) => (
                  <tr key={item.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-medium text-stone-900 dark:text-stone-100">
                      <div className="truncate max-w-[200px]">{item.sourceFileName}</div>
                      <div className="text-xs text-stone-500 font-mono tabular-nums">
                        {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-stone-800 dark:text-stone-200">
                      {item.farmerNamePreview}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-stone-600 dark:text-stone-400">
                      <div>ENR: {item.enrollmentNumber || '—'}</div>
                      <div>FID: {item.farmerId || 'Not present'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                      {item.landRecordCount}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-300">
                      {item.status === 'card-generated'
                        ? `Card exported (${item.cardsGeneratedCount})`
                        : item.status === 'verified'
                          ? 'Verified'
                          : 'Awaiting review'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenHistoryRecord(item.recordId, false)}
                        className="text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400 mr-3"
                      >
                        Review
                      </button>
                      {item.status !== 'extracted' && (
                        <button
                          type="button"
                          onClick={() => handleOpenHistoryRecord(item.recordId, true)}
                          className="text-xs font-medium text-stone-700 hover:underline dark:text-stone-300"
                        >
                          Card
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quick Template Previews */}
      <section aria-labelledby="quick-templates-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2
              id="quick-templates-heading"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              Quick Template Previews
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              CR80 (85.60 × 53.98 mm) front-and-back layouts with editable headings, logos, and
              disclaimers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('templates')}
            className="text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400"
          >
            Manage all templates
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {allTemplates.slice(0, 4).map((tpl) => {
            const isSelected = tpl.templateId === activeTemplateId;
            return (
              <div
                key={tpl.templateId}
                className={`rounded-xl border p-4 bg-white dark:bg-stone-900 flex flex-col justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'border-emerald-700 dark:border-emerald-500'
                    : 'border-stone-200 dark:border-stone-800'
                }`}
              >
                <div>
                  <CardCanvasPreview template={tpl} record={null} side="front" dpi={160} />
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {tpl.templateName}
                      </h3>
                      {isSelected && (
                        <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-400 whitespace-nowrap">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400 line-clamp-2">
                      {tpl.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setActiveTemplateId(tpl.templateId)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSelected ? 'Selected' : 'Select'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTemplateId(tpl.templateId);
                      setRoute('template-studio');
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 px-2.5 py-1.5 text-xs font-medium text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200"
                  >
                    <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Customize</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
