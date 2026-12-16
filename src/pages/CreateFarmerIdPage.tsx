import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  FileText,
  PenLine,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {DropzoneUploader} from '../components/upload/DropzoneUploader';
import {processDocumentOnline} from '../features/extraction/pipeline';
import {
  formatFileSize,
  getFileSignature,
  validateInputFile,
  type FileValidationResult,
} from '../features/pdf-import/file-validator';
import {useAppState} from '../stores/AppStateContext';
import type {ExtractionProgress} from '../types/extraction';
import {createEmptyFarmerRecord} from '../types/farmer';

interface CreateFarmerIdPageProps {
  pendingFile?: File | null;
  onPendingFileConsumed?: () => void;
}

export const CreateFarmerIdPage: React.FC<CreateFarmerIdPageProps> = ({
  pendingFile,
  onPendingFileConsumed,
}) => {
  const {
    setRoute,
    setActiveRecord,
    registerExtractedRecord,
    sessionFileSignatures,
    addSessionFileSignature,
  } = useAppState();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [validation, setValidation] = useState<FileValidationResult | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleSelectFile = (file: File) => {
    setErrorMsg(null);
    setProgress(null);
    const val = validateInputFile(file, sessionFileSignatures);
    setValidation(val);
    if (!val.valid) {
      setSelectedFile(null);
      setErrorMsg(val.error || 'Unsupported file.');
      return;
    }
    setSelectedFile(file);
  };

  useEffect(() => {
    if (pendingFile) {
      handleSelectFile(pendingFile);
      onPendingFileConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFile]);

  const handleStartExtraction = async () => {
    if (!selectedFile) return;
    setErrorMsg(null);
    setProcessing(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const record = await processDocumentOnline(selectedFile, {
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      addSessionFileSignature(getFileSignature(selectedFile));
      registerExtractedRecord(record);
      setActiveRecord(record);
      setProcessing(false);
      setRoute('review');
    } catch (err: unknown) {
      setProcessing(false);
      const e = err as {name?: string; message?: string};
      if (e?.name === 'AbortError') {
        setProgress({
          stage: 'cancelled',
          currentPage: 0,
          totalPages: 0,
          percent: 0,
          message: 'Online extraction cancelled.',
        });
      } else {
        setProgress(null);
        setErrorMsg(e?.message || 'Unable to process this file online.');
      }
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleClearFile = () => {
    abortRef.current?.abort();
    setSelectedFile(null);
    setValidation(null);
    setProgress(null);
    setErrorMsg(null);
  };

  const handleStartManualEntry = () => {
    const manual = createEmptyFarmerRecord(
      `farmer-manual-${Date.now().toString(36)}`,
      'Manual Entry',
      0,
    );
    registerExtractedRecord(manual);
    setActiveRecord(manual);
    setRoute('review');
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Create Farmer Information Card
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Step 1 of 3 — Select an AgriStack Farmer Registration PDF or scanned page image for
            online extraction.
          </p>
        </div>
        <button
          type="button"
          onClick={handleStartManualEntry}
          disabled={processing}
          className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap"
        >
          <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Enter Data Manually</span>
        </button>
      </div>

      {/* Upload Panel */}
      <DropzoneUploader
        inputId="create-farmer-file-input"
        multiple={false}
        disabled={processing}
        title="Select AgriStack Registration PDF or Image"
        subtitle="Handles multi-page AgriStack PDFs and scanned images online, preserving Bengali & English names and multi-page land ownership tables."
        onFilesSelected={(files) => {
          if (files[0]) handleSelectFile(files[0]);
        }}
      />

      {/* Validation Error */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 p-4 flex items-start gap-3 text-sm text-red-900 dark:text-red-200"
        >
          <XCircle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="font-semibold">Document Validation / Parsing Error</div>
            <p className="mt-0.5 text-xs leading-relaxed">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Selected File Card */}
      {selectedFile && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 shrink-0">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {selectedFile.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                  <span>{formatFileSize(selectedFile.size)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">
                    {validation?.kind === 'pdf'
                      ? 'PDF Document (Online Extraction)'
                      : 'Image File (Online Extraction)'}
                  </span>
                </div>
              </div>
            </div>

            {!processing && (
              <button
                type="button"
                aria-label="Remove selected file"
                onClick={handleClearFile}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {validation?.isDuplicate && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Duplicate file notice: a file with this exact name and size was already processed in
                this session. You may still continue if you want a fresh review.
              </span>
            </div>
          )}

          {/* Extraction Progress */}
          {progress && (
            <div className="space-y-2 pt-1" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-stone-700 dark:text-stone-300 flex items-center gap-2 min-w-0">
                  {processing && (
                    <span
                      className="inline-block h-2 w-2 rounded-full bg-emerald-600 animate-pulse shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{progress.message}</span>
                </span>
                <span className="font-mono tabular-nums text-stone-500 shrink-0">
                  {progress.percent}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-emerald-700 transition-all duration-500 ease-out ${
                    processing ? 'animate-pulse' : ''
                  }`}
                  style={{width: `${Math.max(0, Math.min(100, progress.percent))}%`}}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800">
            <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>Online extraction only — files are processed in memory and not stored on disk.</span>
            </div>

            <div className="flex items-center gap-2.5">
              {processing ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-stone-900 dark:text-red-300"
                >
                  Cancel Extraction
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartExtraction()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Extract Data Online</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Honest Extraction Capabilities Guide */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
          What the online extraction engine checks
        </h2>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-stone-600 dark:text-stone-400">
          <div>
            <div className="font-medium text-stone-800 dark:text-stone-200">
              Source-accurate ID separation
            </div>
            <p className="mt-1 leading-relaxed">
              Enrollment Number and Farmer ID are extracted into separate fields. If Farmer ID is a
              dash or blank in the PDF, it remains empty and is never fabricated.
            </p>
          </div>
          <div>
            <div className="font-medium text-stone-800 dark:text-stone-200">
              Multi-page land tables &amp; Bengali script
            </div>
            <p className="mt-1 leading-relaxed">
              Supports variable page counts, English and Bengali Unicode names/addresses, land
              ownership tables across pages, and manual verification before card creation.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
