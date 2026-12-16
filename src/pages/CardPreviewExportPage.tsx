import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Palette,
  Printer,
  QrCode,
} from 'lucide-react';
import {CardCanvasPreview} from '../components/card/CardCanvasPreview';
import {encryptFarmerProject, saveEncryptedProject} from '../database/encrypted-projects';
import {cloneTemplate} from '../features/card-generator/default-templates';
import {
  exportA4MultiCardSheet,
  exportCardSidePng,
  exportPrintReadyPdf,
  exportTwoSidedPdf,
  triggerBlobDownload,
} from '../features/export/export-engine';
import {buildQrPayload, generateQrDataUrl} from '../features/qr-generator/qr-service';
import {useAppState} from '../stores/AppStateContext';
import type {CardTemplate, QRCodeConfig} from '../types/template';

export const CardPreviewExportPage: React.FC = () => {
  const {
    activeRecord,
    allTemplates,
    activeTemplate,
    setActiveTemplateId,
    exportOptions,
    setExportOptions,
    incrementCardsGenerated,
    settings,
    setRoute,
  } = useAppState();

  const [workingTemplate, setWorkingTemplate] = useState<CardTemplate>(() =>
    cloneTemplate(activeTemplate),
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Optional encrypted local project dialog state
  const [showEncryptModal, setShowEncryptModal] = useState(false);
  const [encLabel, setEncLabel] = useState('');
  const [encPassphrase, setEncPassphrase] = useState('');
  const [encStatus, setEncStatus] = useState<string | null>(null);

  const handleSelectBaseTemplate = (templateId: string) => {
    setActiveTemplateId(templateId);
    const found = allTemplates.find((t) => t.templateId === templateId);
    if (found) setWorkingTemplate(cloneTemplate(found));
  };

  const qrPayloadPreview = useMemo(() => {
    if (!activeRecord) return '';
    return buildQrPayload(activeRecord, workingTemplate.qrConfig);
  }, [activeRecord, workingTemplate.qrConfig]);

  if (!activeRecord) {
    return (
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center max-w-xl mx-auto">
        <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
          No verified farmer record selected
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Import a PDF and confirm the data review step to generate and export a digital card.
        </p>
        <button
          type="button"
          onClick={() => setRoute('create')}
          className="mt-5 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          Create Farmer ID
        </button>
      </div>
    );
  }

  const runExport = async (actionKey: string, runner: () => Promise<string>) => {
    setBusyAction(actionKey);
    setExportError(null);
    setExportSuccess(null);
    try {
      const filename = await runner();
      incrementCardsGenerated(activeRecord.id, 1);
      setExportSuccess(`Downloaded "${filename}" directly from your browser.`);
    } catch (err: unknown) {
      const e = err as {message?: string};
      setExportError(e?.message || 'Failed to generate export file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadStandaloneQr = async () => {
    setBusyAction('qr');
    setExportError(null);
    try {
      const dataUrl = await generateQrDataUrl(qrPayloadPreview, workingTemplate.qrConfig, 600);
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      triggerBlobDownload(blob, `farmer-info-qr-${activeRecord.id.slice(-6)}.png`);
      setExportSuccess('Downloaded standalone local QR image (PNG).');
    } catch {
      setExportError('Unable to generate standalone QR code image.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveEncryptedProject = async () => {
    setEncStatus(null);
    try {
      const encrypted = await encryptFarmerProject(
        activeRecord,
        encPassphrase,
        encLabel || activeRecord.sourceFileName || 'Encrypted Project',
        false,
      );
      await saveEncryptedProject(encrypted);
      setEncPassphrase('');
      setEncLabel('');
      setEncStatus('Encrypted project saved locally to IndexedDB (AES-GCM 256-bit).');
    } catch (err: unknown) {
      const e = err as {message?: string};
      setEncStatus(e?.message || 'Encryption failed.');
    }
  };

  const toggleQrField = (field: QRCodeConfig['includeFields'][number]) => {
    setWorkingTemplate((prev) => {
      const exists = prev.qrConfig.includeFields.includes(field);
      const nextFields = exists
        ? prev.qrConfig.includeFields.filter((f) => f !== field)
        : [...prev.qrConfig.includeFields, field];
      return {
        ...prev,
        qrConfig: {...prev.qrConfig, includeFields: nextFields},
      };
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <div className="text-xs text-stone-500 dark:text-stone-400">
            Step 3 of 3 · CR80 Landscape ({workingTemplate.dimensionsMm.width.toFixed(2)} ×{' '}
            {workingTemplate.dimensionsMm.height.toFixed(2)} mm)
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Digital Farmer Card Preview &amp; Export
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Inspect both sides, configure QR and privacy rules, then download high-resolution PNG
            or print-ready PDF directly to your device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setRoute('review')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Data Review</span>
          </button>
          <button
            type="button"
            onClick={() => setRoute('template-studio')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 px-3.5 py-2 text-xs font-medium text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200 whitespace-nowrap"
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Template Studio</span>
          </button>
        </div>
      </div>

      {/* Template Switcher Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400 mr-1">
          Template:
        </span>
        {allTemplates.map((tpl) => {
          const active = tpl.templateId === workingTemplate.templateId;
          return (
            <button
              key={tpl.templateId}
              type="button"
              onClick={() => handleSelectBaseTemplate(tpl.templateId)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-800 text-white'
                  : 'border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {tpl.templateName}
            </button>
          );
        })}
      </div>

      {/* Front & Back Live CR80 Canvas Previews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
            <span className="font-semibold text-stone-900 dark:text-stone-100">Front Side</span>
            <span className="font-mono tabular-nums">85.60 × 53.98 mm · CR80</span>
          </div>
          <CardCanvasPreview
            template={workingTemplate}
            record={activeRecord}
            side="front"
            dpi={260}
            testId="card-preview-front-canvas"
          />
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
            <span className="font-semibold text-stone-900 dark:text-stone-100">Back Side</span>
            <span className="font-mono tabular-nums">
              {activeRecord.landRecords.length} land{' '}
              {activeRecord.landRecords.length === 1 ? 'row' : 'rows'}
            </span>
          </div>
          <CardCanvasPreview
            template={workingTemplate}
            record={activeRecord}
            side="back"
            dpi={260}
            testId="card-preview-back-canvas"
          />
        </div>
      </div>

      {/* Feedback Banner */}
      {exportSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-3 flex items-center gap-2.5 text-sm text-emerald-900 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{exportSuccess}</span>
        </div>
      )}
      {exportError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-sm text-red-900 dark:text-red-200"
        >
          {exportError}
        </div>
      )}

      {/* Export Controls + Privacy/QR Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Column 1: Export & Print */}
        <section className="lg:col-span-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-5">
          <div className="border-b border-stone-100 dark:border-stone-800 pb-3">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Export &amp; Print-Ready Downloads
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Generated in browser memory and saved straight to your device.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="export-dpi"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Print Resolution
              </label>
              <select
                id="export-dpi"
                value={exportOptions.dpi}
                onChange={(e) =>
                  setExportOptions((prev) => ({
                    ...prev,
                    dpi: Number(e.target.value) as 300 | 600,
                  }))
                }
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
              >
                <option value={300}>300 DPI (Standard Print)</option>
                <option value={600}>600 DPI (Ultra-Sharp PVC)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="export-page-size"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Print-Ready PDF Page
              </label>
              <select
                id="export-page-size"
                value={exportOptions.pageSize}
                onChange={(e) =>
                  setExportOptions((prev) => ({
                    ...prev,
                    pageSize: e.target.value as 'cr80' | 'a4' | 'letter',
                  }))
                }
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
              >
                <option value="a4">A4 (Centered with marks)</option>
                <option value="cr80">CR80 Exact Trim</option>
                <option value="letter">US Letter</option>
              </select>
            </div>

            <div className="space-y-2 pt-4 sm:pt-5">
              <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.includeBleedAndCropMarks}
                  onChange={(e) =>
                    setExportOptions((prev) => ({
                      ...prev,
                      includeBleedAndCropMarks: e.target.checked,
                    }))
                  }
                  className="rounded border-stone-300 text-emerald-700"
                />
                <span>Include bleed &amp; crop marks</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exportOptions.includePersonalInfoInFilename}
                  onChange={(e) =>
                    setExportOptions((prev) => ({
                      ...prev,
                      includePersonalInfoInFilename: e.target.checked,
                    }))
                  }
                  className="rounded border-stone-300 text-emerald-700"
                />
                <span>Include farmer name in filename</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runExport('front-png', () =>
                  exportCardSidePng(workingTemplate, activeRecord, 'front', exportOptions),
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'front-png' ? 'Generating...' : 'Front PNG'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runExport('back-png', () =>
                  exportCardSidePng(workingTemplate, activeRecord, 'back', exportOptions),
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'back-png' ? 'Generating...' : 'Back PNG'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runExport('pdf-two', () =>
                  exportTwoSidedPdf(workingTemplate, activeRecord, exportOptions),
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'pdf-two' ? 'Building PDF...' : 'Two-Sided CR80 PDF'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runExport('pdf-print', () =>
                  exportPrintReadyPdf(workingTemplate, activeRecord, exportOptions),
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-700/40 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'pdf-print' ? 'Building...' : 'Print-Ready PDF'}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runExport('pdf-a4', () =>
                  exportA4MultiCardSheet(workingTemplate, [activeRecord], exportOptions),
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2.5 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busyAction === 'pdf-a4' ? 'Building...' : 'A4 Sheet PDF'}</span>
            </button>

            {settings.enableEncryptedLocalProjects && (
              <button
                type="button"
                onClick={() => setShowEncryptModal(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 dark:border-stone-700 px-3.5 py-2.5 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Encrypted Local</span>
              </button>
            )}
          </div>
        </section>

        {/* Column 2: Privacy, Disclaimer & Local QR Settings */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            Card Privacy &amp; Local QR Options
          </h2>

          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-stone-700 dark:text-stone-300">Missing field display</span>
              <select
                value={workingTemplate.missingFieldBehavior}
                onChange={(e) =>
                  setWorkingTemplate((prev) => ({
                    ...prev,
                    missingFieldBehavior: e.target.value as 'hide' | 'not-available',
                  }))
                }
                className="rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2 py-1 text-xs"
              >
                <option value="not-available">Show &ldquo;Not available&rdquo;</option>
                <option value="hide">Hide blank fields</option>
              </select>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={workingTemplate.includeContactOnBack}
                onChange={(e) =>
                  setWorkingTemplate((prev) => ({
                    ...prev,
                    includeContactOnBack: e.target.checked,
                  }))
                }
                className="rounded border-stone-300 text-emerald-700"
              />
              <span>Include mobile number on back side</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={workingTemplate.includeAadhaarOnFront}
                onChange={(e) =>
                  setWorkingTemplate((prev) => ({
                    ...prev,
                    includeAadhaarOnFront: e.target.checked,
                  }))
                }
                className="rounded border-stone-300 text-emerald-700"
              />
              <span>Print authorized Aadhaar (off by default)</span>
            </label>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
            <div>
              <label
                htmlFor="card-website-input"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Back Card Website Link
              </label>
              <input
                id="card-website-input"
                type="text"
                value={workingTemplate.websiteUrl ?? 'www.wbfr.agristack.gov.in'}
                onChange={(e) =>
                  setWorkingTemplate((prev) => ({...prev, websiteUrl: e.target.value}))
                }
                placeholder="www.wbfr.agristack.gov.in"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <div>
              <label
                htmlFor="card-helpline-input"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Optional Helpline Number (blank by default)
              </label>
              <input
                id="card-helpline-input"
                type="text"
                value={workingTemplate.helplineText ?? ''}
                onChange={(e) =>
                  setWorkingTemplate((prev) => ({...prev, helplineText: e.target.value}))
                }
                placeholder="Leave blank or enter authorized helpline"
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          {/* Local QR Controls */}
          <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={workingTemplate.qrConfig.enabled}
                  onChange={(e) =>
                    setWorkingTemplate((prev) => ({
                      ...prev,
                      qrConfig: {...prev.qrConfig, enabled: e.target.checked},
                    }))
                  }
                  className="rounded border-stone-300 text-emerald-700"
                />
                <span>Enable Optional Local Info QR</span>
              </label>
              {workingTemplate.qrConfig.enabled && (
                <button
                  type="button"
                  onClick={() => void handleDownloadStandaloneQr()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                >
                  <QrCode className="h-3 w-3" aria-hidden="true" />
                  <span>Save QR PNG</span>
                </button>
              )}
            </div>

            {workingTemplate.qrConfig.enabled && (
              <>
                <select
                  aria-label="QR payload mode"
                  value={workingTemplate.qrConfig.mode}
                  onChange={(e) =>
                    setWorkingTemplate((prev) => ({
                      ...prev,
                      qrConfig: {
                        ...prev.qrConfig,
                        mode: e.target.value as QRCodeConfig['mode'],
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs"
                >
                  <option value="card-reference">Non-sensitive Card Reference (Default)</option>
                  <option value="selected-fields">Permitted Non-Sensitive Fields</option>
                  <option value="custom">Custom Text</option>
                </select>

                {workingTemplate.qrConfig.mode === 'custom' && (
                  <input
                    type="text"
                    aria-label="Custom QR content"
                    placeholder="Enter custom non-sensitive QR text"
                    value={workingTemplate.qrConfig.customText}
                    onChange={(e) =>
                      setWorkingTemplate((prev) => ({
                        ...prev,
                        qrConfig: {...prev.qrConfig, customText: e.target.value},
                      }))
                    }
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1.5 text-xs"
                  />
                )}

                {workingTemplate.qrConfig.mode === 'selected-fields' && (
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      [
                        ['enrollmentNumber', 'Enrollment No.'],
                        ['farmerId', 'Farmer ID'],
                        ['farmerNameEnglish', 'Name (EN)'],
                        ['village', 'Village'],
                        ['district', 'District'],
                        ['state', 'State'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={workingTemplate.qrConfig.includeFields.includes(key)}
                          onChange={() => toggleQrField(key)}
                          className="rounded border-stone-300 text-emerald-700"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}

                <div className="rounded-lg bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-2 text-[11px] font-mono break-all text-stone-600 dark:text-stone-400">
                  <div className="font-sans text-[10px] text-stone-500 mb-0.5">
                    QR Content Preview (locally generated, unofficial):
                  </div>
                  {qrPayloadPreview}
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      {/* Optional Opt-In Encrypted Local Save Modal */}
      {showEncryptModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="encrypt-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <h2 id="encrypt-modal-title" className="text-base font-semibold">
              Save Encrypted Local Project (AES-GCM)
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              This saves an encrypted copy of the current farmer record exclusively in this
              browser&apos;s local IndexedDB (Aadhaar is stripped). Browser storage is not a
              hardware vault, and losing your passphrase makes this project permanently
              unrecoverable.
            </p>
            <div className="space-y-3">
              <div>
                <label htmlFor="enc-label" className="block text-xs font-medium mb-1">
                  Project Label
                </label>
                <input
                  id="enc-label"
                  type="text"
                  value={encLabel}
                  onChange={(e) => setEncLabel(e.target.value)}
                  placeholder="e.g., Batch 14 Card"
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="enc-pass" className="block text-xs font-medium mb-1">
                  Encryption Passphrase (min 6 characters)
                </label>
                <input
                  id="enc-pass"
                  type="password"
                  value={encPassphrase}
                  onChange={(e) => setEncPassphrase(e.target.value)}
                  placeholder="Enter strong passphrase"
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
            {encStatus && (
              <p className="text-xs font-medium text-emerald-800 dark:text-emerald-400">
                {encStatus}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowEncryptModal(false);
                  setEncStatus(null);
                }}
                className="rounded-lg border border-stone-300 dark:border-stone-700 px-3.5 py-2 text-xs font-medium"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEncryptedProject()}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                Encrypt &amp; Save Locally
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
