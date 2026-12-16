import React, {useRef, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import {DropzoneUploader} from '../components/upload/DropzoneUploader';
import {
  exportA4MultiCardSheet,
  exportBulkCardsZip,
  exportTwoSidedPdf,
} from '../features/export/export-engine';
import {processDocumentOnline} from '../features/extraction/pipeline';
import {
  formatFileSize,
  getFileSignature,
  validateInputFile,
} from '../features/pdf-import/file-validator';
import {useAppState, type BulkQueueItem} from '../stores/AppStateContext';

export const BulkGeneratorPage: React.FC = () => {
  const {
    bulkItems,
    setBulkItems,
    activeTemplate,
    exportOptions,
    sessionFileSignatures,
    addSessionFileSignature,
    registerExtractedRecord,
    setActiveRecord,
    markRecordVerified,
    incrementCardsGenerated,
    setRoute,
  } = useAppState();

  const [isRunning, setIsRunning] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{done: number; total: number} | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleAddFiles = (files: File[]) => {
    setExportError(null);
    const seen = new Set([
      ...Array.from(sessionFileSignatures),
      ...bulkItems.map((b) => b.signature),
    ]);

    const newItems: BulkQueueItem[] = files.map((file, idx) => {
      const sig = getFileSignature(file);
      const val = validateInputFile(file, seen);
      seen.add(sig);
      return {
        id: `bulk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        signature: sig,
        isDuplicate: Boolean(val.isDuplicate),
        status: val.valid ? 'queued' : 'error',
        progressPercent: 0,
        progressMessage: val.valid ? 'Queued for online extraction' : val.error || 'Invalid file',
        error: val.valid ? undefined : val.error,
      };
    });

    setBulkItems((prev) => [...prev, ...newItems]);
  };

  const processSingleItem = async (item: BulkQueueItem, signal: AbortSignal) => {
    setBulkItems((prev) =>
      prev.map((x) =>
        x.id === item.id
          ? {...x, status: 'processing', progressPercent: 5, error: undefined}
          : x,
      ),
    );

    try {
      const record = await processDocumentOnline(item.file, {
        signal,
        onProgress: (p) => {
          setBulkItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {...x, progressPercent: p.percent, progressMessage: p.message}
                : x,
            ),
          );
        },
      });
      addSessionFileSignature(item.signature);
      registerExtractedRecord(record);
      setBulkItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                status: 'extracted',
                progressPercent: 100,
                progressMessage: `Extracted ${record.landRecords.length} land rows · Ready for review`,
                record,
              }
            : x,
        ),
      );
    } catch (err: unknown) {
      const e = err as {name?: string; message?: string};
      const cancelled = e?.name === 'AbortError';
      setBulkItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? {
                ...x,
                status: cancelled ? 'cancelled' : 'error',
                progressPercent: 0,
                progressMessage: cancelled ? 'Cancelled by user' : 'Extraction failed',
                error: cancelled ? undefined : e?.message || 'Failed to extract document online.',
              }
            : x,
        ),
      );
    }
  };

  const handleProcessQueue = async () => {
    const targets = bulkItems.filter(
      (i) => i.status === 'queued' || i.status === 'error' || i.status === 'cancelled',
    );
    if (targets.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setExportError(null);

    try {
      for (const item of targets) {
        if (controller.signal.aborted) break;
        await processSingleItem(item, controller.signal);
      }
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancelAll = () => {
    abortRef.current?.abort();
  };

  const handleToggleApprove = (itemId: string) => {
    setBulkItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId || !item.record) return item;
        const nextVerified = item.status !== 'verified';
        if (nextVerified) markRecordVerified(item.record.id);
        return {
          ...item,
          status: nextVerified ? 'verified' : 'extracted',
          record: {...item.record, verifiedByUser: nextVerified},
        };
      }),
    );
  };

  const handleOpenForReview = (item: BulkQueueItem) => {
    if (!item.record) return;
    setActiveRecord(item.record);
    setRoute('review');
  };

  const handleRemoveItem = (id: string) => {
    setBulkItems((prev) => prev.filter((x) => x.id !== id));
  };

  const approvedRecords = bulkItems
    .filter((i) => i.status === 'verified' && i.record)
    .map((i) => i.record!);

  const handleExportZip = async () => {
    if (approvedRecords.length === 0) return;
    setExportError(null);
    setExportStatus(null);
    setZipProgress({done: 0, total: approvedRecords.length});
    try {
      const filename = await exportBulkCardsZip(
        activeTemplate,
        approvedRecords,
        exportOptions,
        (done, total) => setZipProgress({done, total}),
      );
      approvedRecords.forEach((r) => incrementCardsGenerated(r.id, 1));
      setExportStatus(`Downloaded ZIP archive "${filename}" with ${approvedRecords.length} independent card sets.`);
    } catch (err: unknown) {
      const e = err as {message?: string};
      setExportError(e?.message || 'ZIP export failed.');
    } finally {
      setZipProgress(null);
    }
  };

  const handleExportA4Batch = async () => {
    if (approvedRecords.length === 0) return;
    setExportError(null);
    setExportStatus(null);
    try {
      const filename = await exportA4MultiCardSheet(activeTemplate, approvedRecords, exportOptions);
      approvedRecords.forEach((r) => incrementCardsGenerated(r.id, 1));
      setExportStatus(`Downloaded A4 print sheet "${filename}" with ${approvedRecords.length} cards.`);
    } catch (err: unknown) {
      const e = err as {message?: string};
      setExportError(e?.message || 'A4 sheet export failed.');
    }
  };

  const handleExportSingleCard = async (item: BulkQueueItem) => {
    if (!item.record) return;
    setExportError(null);
    try {
      const filename = await exportTwoSidedPdf(activeTemplate, item.record, exportOptions);
      incrementCardsGenerated(item.record.id, 1);
      setExportStatus(`Downloaded "${filename}".`);
    } catch (err: unknown) {
      const e = err as {message?: string};
      setExportError(e?.message || 'Card export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Bulk ID Generator
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Process multiple AgriStack PDFs independently on this device, review each record
            separately, and download approved cards individually or as a ZIP archive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={handleCancelAll}
              className="rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-stone-900 dark:text-red-300"
            >
              Cancel Processing
            </button>
          ) : (
            <button
              type="button"
              disabled={!bulkItems.some((i) => i.status === 'queued' || i.status === 'error' || i.status === 'cancelled')}
              onClick={() => void handleProcessQueue()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Process Queued Files</span>
            </button>
          )}
        </div>
      </div>

      <DropzoneUploader
        inputId="bulk-files-input"
        multiple
        compact
        disabled={isRunning}
        title="Add Multiple Farmer Registration PDFs or Images"
        subtitle="Each file is isolated in memory so two farmers' records are never merged."
        onFilesSelected={handleAddFiles}
      />

      {exportStatus && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{exportStatus}</span>
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-xs text-red-900 dark:text-red-200"
        >
          {exportError}
        </div>
      )}

      {/* Batch Export Bar */}
      {bulkItems.length > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            Queue: {bulkItems.length} files · Approved for export: {approvedRecords.length} · Active
            Template: <span className="font-sans font-medium text-stone-900 dark:text-stone-100">{activeTemplate.templateName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={approvedRecords.length === 0 || zipProgress !== null}
              onClick={() => void handleExportA4Batch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-45"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export A4 Sheet ({approvedRecords.length})</span>
            </button>
            <button
              type="button"
              disabled={approvedRecords.length === 0 || zipProgress !== null}
              onClick={() => void handleExportZip()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-45"
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {zipProgress
                  ? `Packaging ZIP (${zipProgress.done}/${zipProgress.total})...`
                  : `Download Approved ZIP (${approvedRecords.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Queue Table */}
      {bulkItems.length === 0 ? (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center">
          <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
            No documents queued for bulk processing.
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Select two or more AgriStack PDFs above to validate and extract them independently.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-stone-500 dark:text-stone-400">
              <tr>
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">Extracted Farmer</th>
                <th className="px-4 py-3">Status &amp; Progress</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
              {bulkItems.map((item) => (
                <tr key={item.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40">
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-900 dark:text-stone-100 max-w-[200px] truncate">
                      {item.file.name}
                    </div>
                    <div className="font-mono text-[11px] text-stone-500 tabular-nums">
                      {formatFileSize(item.file.size)}
                      {item.isDuplicate && (
                        <span className="ml-2 text-amber-700 dark:text-amber-400 font-sans">
                          · Duplicate in session
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {item.record ? (
                      <div>
                        <div className="font-medium text-stone-900 dark:text-stone-100">
                          {item.record.farmerNameEnglish || 'Missing name — review required'}
                        </div>
                        <div className="font-mono text-[11px] text-stone-500">
                          ENR: {item.record.enrollmentNumber || '—'} · FID:{' '}
                          {item.record.farmerId || 'Not present'} · {item.record.landRecords.length}{' '}
                          land rows
                        </div>
                      </div>
                    ) : (
                      <span className="text-stone-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 min-w-[220px]">
                    <div className="flex items-center gap-1.5">
                      {item.status === 'error' && (
                        <XCircle className="h-3.5 w-3.5 text-red-600 shrink-0" aria-hidden="true" />
                      )}
                      {item.status === 'verified' && (
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-emerald-700 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      {item.status === 'extracted' && (
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-amber-600 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={
                          item.status === 'error'
                            ? 'text-red-700 dark:text-red-400 font-medium'
                            : 'text-stone-700 dark:text-stone-300'
                        }
                      >
                        {item.error || item.progressMessage}
                      </span>
                    </div>
                    {item.status === 'processing' && (
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-700 transition-all"
                          style={{width: `${item.progressPercent}%`}}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {item.record && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenForReview(item)}
                          className="font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleApprove(item.id)}
                          className="rounded border border-stone-300 dark:border-stone-700 px-2 py-1 font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                        >
                          {item.status === 'verified' ? 'Unapprove' : 'Approve'}
                        </button>
                        {item.status === 'verified' && (
                          <button
                            type="button"
                            aria-label={`Download PDF for ${item.file.name}`}
                            onClick={() => void handleExportSingleCard(item)}
                            className="inline-flex items-center gap-1 rounded bg-stone-900 dark:bg-stone-100 px-2 py-1 text-white dark:text-stone-900"
                          >
                            <Download className="h-3 w-3" />
                            <span>PDF</span>
                          </button>
                        )}
                      </>
                    )}
                    {item.status === 'error' && !isRunning && (
                      <button
                        type="button"
                        onClick={() => {
                          const c = new AbortController();
                          void processSingleItem(item, c.signal);
                        }}
                        className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Retry</span>
                      </button>
                    )}
                    {!isRunning && (
                      <button
                        type="button"
                        aria-label={`Remove ${item.file.name} from queue`}
                        onClick={() => handleRemoveItem(item.id)}
                        className="p-1 text-stone-400 hover:text-red-600 align-middle"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
