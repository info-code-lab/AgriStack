import React from 'react';
import {BookOpen, FileText, Globe, Printer, ShieldCheck} from 'lucide-react';
import {useAppState} from '../stores/AppStateContext';

export const HelpPage: React.FC = () => {
  const {setRoute} = useAppState();

  return (
    <div className="max-w-4xl space-y-8">
      <div className="border-b border-stone-200 dark:border-stone-800 pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          Help &amp; CSC Operator User Guide
        </h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Practical guide for extracting AgriStack Farmer Registration PDFs online, verifying
          details, and printing CR80 Farmer Information Cards.
        </p>
      </div>

      {/* Step-by-step Workflow */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>1. Single Card Workflow (3 Steps)</span>
        </h2>
        <ol className="space-y-3 text-xs text-stone-600 dark:text-stone-300 list-decimal pl-5 leading-relaxed">
          <li>
            <strong className="text-stone-900 dark:text-stone-100">Upload &amp; Extract Online:</strong>{' '}
            Open{' '}
            <button
              type="button"
              onClick={() => setRoute('create')}
              className="text-emerald-800 dark:text-emerald-400 font-medium underline"
            >
              Create Farmer ID
            </button>{' '}
            and choose an AgriStack PDF or scanned page image (up to 20 MB). The server extracts
            structured English and Bengali fields and land tables online without saving your file.
          </li>
          <li>
            <strong className="text-stone-900 dark:text-stone-100">Verify extracted data:</strong>{' '}
            Inspect all 9 sections in Data Review. Check confidence notes and source page numbers.
            Upload or crop the farmer photograph, add or reorder land rows, and confirm accuracy.
          </li>
          <li>
            <strong className="text-stone-900 dark:text-stone-100">Generate &amp; download:</strong>{' '}
            Preview both CR80 sides, pick a template or customize it in Template Studio, verify the
            QR payload and disclaimer, and download PNG or print-ready PDF directly to your device.
          </li>
        </ol>
      </section>

      {/* Print Calibration Guide */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Printer className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>2. CR80 Physical Print Settings</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
          <div>
            <div className="font-semibold text-stone-900 dark:text-stone-100">
              PVC Card Printers (CR80)
            </div>
            <p className="mt-1">
              Export <strong>Two-Sided CR80 PDF</strong> at <strong>600 DPI</strong>. Page 1 is the
              exact 85.60 × 53.98 mm Front side and Page 2 is the Back side.
            </p>
          </div>
          <div>
            <div className="font-semibold text-stone-900 dark:text-stone-100">
              A4 Inkjet / Laser Printers
            </div>
            <p className="mt-1">
              Export <strong>Print-Ready PDF</strong> or <strong>A4 Sheet PDF</strong> with bleed
              and crop marks enabled. In your print dialog, choose <strong>100% / Actual Size</strong>{' '}
              (never &ldquo;Fit to Page&rdquo;) and flip on long edge for duplex alignment.
            </p>
          </div>
        </div>
      </section>

      {/* Online Extraction & Connectivity Guide */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <Globe className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>3. Online Extraction &amp; Service Status</span>
        </h2>
        <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
          Document extraction runs exclusively online through the server API so both searchable
          AgriStack PDFs and scanned Bengali/English documents work without installing local OCR
          language packs. Uploaded files are processed in memory and are never written to server
          disk or a cloud database.
        </p>
        <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
          You can check live network and server extraction readiness anytime inside{' '}
          <button
            type="button"
            onClick={() => setRoute('settings')}
            className="text-emerald-800 dark:text-emerald-400 font-medium underline"
          >
            Settings → Online Extraction
          </button>
          .
        </p>
      </section>

      {/* Troubleshooting & Important Disclaimer */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>4. Common Questions &amp; Accuracy Rules</span>
        </h2>
        <ul className="space-y-2 text-xs text-stone-600 dark:text-stone-300 list-disc pl-5 leading-relaxed">
          <li>
            <strong>Why is Farmer ID empty?</strong> Many AgriStack registration PDFs show a dash
            (&ldquo;-&rdquo;) before approval. Farmer ID Studio never fabricates an ID or copies
            the Enrollment Number into the Farmer ID field.
          </li>
          <li>
            <strong>Password-protected PDFs:</strong> Export an unlocked copy locally with your PDF
            viewer before importing.
          </li>
          <li>
            <strong>Unofficial Information Card notice:</strong> Generated cards are user-prepared
            reference summaries of user-supplied registration records, not officially issued or
            government-verified identity documents.
          </li>
        </ul>
      </section>

      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
        <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        <span>Need to inspect local storage or wipe active records?</span>
        <button
          type="button"
          onClick={() => setRoute('privacy')}
          className="font-medium text-emerald-800 dark:text-emerald-400 underline"
        >
          Open Privacy &amp; Security
        </button>
      </div>
    </div>
  );
};
