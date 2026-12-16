import React, {useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Eye,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {recalculateLandCount, validateFarmerRecord} from '../features/extraction/validator';
import {useAppState} from '../stores/AppStateContext';
import type {FarmerRecord} from '../types/farmer';
import {createEmptyLandRecord, type LandRecord} from '../types/land-record';

type StringFieldKey = {
  [K in keyof FarmerRecord]: FarmerRecord[K] extends string ? K : never;
}[keyof FarmerRecord];

interface FieldInputProps {
  label: string;
  fieldKey: StringFieldKey;
  record: FarmerRecord;
  onChange: (key: StringFieldKey, value: string) => void;
  placeholder?: string;
  required?: boolean;
  mono?: boolean;
  bengali?: boolean;
  multiline?: boolean;
  helperText?: string;
}

const FieldInput: React.FC<FieldInputProps> = ({
  label,
  fieldKey,
  record,
  onChange,
  placeholder,
  required = false,
  mono = false,
  bengali = false,
  multiline = false,
  helperText,
}) => {
  const meta = record.fieldMeta[fieldKey];
  const value = record[fieldKey];
  const isMissingRequired = required && !value.trim();

  const statusText = meta?.userCorrected
    ? 'User verified'
    : meta?.level === 'high'
      ? `High confidence${meta.sourcePage ? ` · p.${meta.sourcePage}` : ''}`
      : meta?.level === 'medium'
        ? `Medium confidence${meta.sourcePage ? ` · p.${meta.sourcePage}` : ''}`
        : meta?.level === 'low'
          ? `Low confidence — verify${meta.sourcePage ? ` · p.${meta.sourcePage}` : ''}`
          : meta?.sourcePage
            ? `Not found · p.${meta.sourcePage}`
            : 'Not detected';

  const statusClass = meta?.userCorrected
    ? 'text-emerald-700 dark:text-emerald-400'
    : meta?.level === 'low' || isMissingRequired
      ? 'text-amber-700 dark:text-amber-400 font-medium'
      : 'text-stone-500 dark:text-stone-400';

  const inputClasses = `w-full rounded-lg border px-3 py-2 text-sm bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-700/40 ${
    isMissingRequired
      ? 'border-red-400 dark:border-red-700'
      : 'border-stone-300 dark:border-stone-700'
  } ${mono ? 'font-mono tabular-nums' : ''} ${bengali ? 'font-[var(--font-bengali)]' : ''}`;

  const id = `review-field-${fieldKey}`;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-stone-700 dark:text-stone-300">
          {label}
          {required && <span className="text-red-600 ml-0.5">*</span>}
        </label>
        <span className={`text-[11px] ${statusClass}`}>{statusText}</span>
      </div>
      {multiline ? (
        <textarea
          id={id}
          rows={2}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(fieldKey, e.target.value)}
          className={inputClasses}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(fieldKey, e.target.value)}
          className={inputClasses}
        />
      )}
      {helperText && (
        <p className="text-[11px] text-stone-500 dark:text-stone-400">{helperText}</p>
      )}
    </div>
  );
};

export const DataReviewPage: React.FC = () => {
  const {activeRecord, updateActiveRecord, markRecordVerified, setRoute} = useAppState();
  const [confirmChecked, setConfirmChecked] = useState(activeRecord?.verifiedByUser ?? false);
  const [showSourceInspector, setShowSourceInspector] = useState(false);
  const [selectedSourcePage, setSelectedSourcePage] = useState(1);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  if (!activeRecord) {
    return (
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center max-w-xl mx-auto">
        <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
          No active farmer record to review
        </h1>
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          Upload an AgriStack registration PDF or start a manual entry first.
        </p>
        <button
          type="button"
          onClick={() => setRoute('create')}
          className="mt-5 rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
        >
          Go to Create Farmer ID
        </button>
      </div>
    );
  }

  const handleFieldChange = (key: StringFieldKey, value: string) => {
    updateActiveRecord((prev) => {
      const existingMeta = prev.fieldMeta[key] ?? {
        confidence: 1,
        level: 'high' as const,
        method: 'manual' as const,
        sourcePage: null,
        userCorrected: true,
      };
      const updatedFieldMeta: FarmerRecord['fieldMeta'] = {
        ...prev.fieldMeta,
        [key]: {
          ...existingMeta,
          confidence: value.trim() ? 1 : 0,
          level: value.trim() ? 'high' : 'missing',
          userCorrected: true,
        },
      };
      const next: FarmerRecord = {
        ...prev,
        [key]: value,
        fieldMeta: updatedFieldMeta,
      };

      // Keep Approval Date and Consent Date synced when one mirrors or fills the other
      if (
        key === 'consentDate' &&
        (!prev.approvalDate.trim() || prev.approvalDate.trim() === prev.consentDate.trim())
      ) {
        next.approvalDate = value;
        updatedFieldMeta.approvalDate = {
          ...(prev.fieldMeta.approvalDate ?? existingMeta),
          confidence: value.trim() ? 1 : 0,
          level: value.trim() ? 'high' : 'missing',
          userCorrected: true,
        };
      } else if (
        key === 'approvalDate' &&
        (!prev.consentDate.trim() || prev.consentDate.trim() === prev.approvalDate.trim())
      ) {
        next.consentDate = value;
        updatedFieldMeta.consentDate = {
          ...(prev.fieldMeta.consentDate ?? existingMeta),
          confidence: value.trim() ? 1 : 0,
          level: value.trim() ? 'high' : 'missing',
          userCorrected: true,
        };
      }

      next.warnings = validateFarmerRecord(next);
      return next;
    });
  };

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      updateActiveRecord((prev) => {
        const next: FarmerRecord = {
          ...prev,
          photographDataUrl: dataUrl,
          photoCrop: {zoom: 1, offsetX: 0, offsetY: 0},
        };
        next.warnings = validateFarmerRecord(next);
        return next;
      });
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoCropChange = (patch: Partial<FarmerRecord['photoCrop']>) => {
    updateActiveRecord((prev) => ({
      ...prev,
      photoCrop: {...prev.photoCrop, ...patch},
    }));
  };

  const handleAddLandRow = () => {
    updateActiveRecord((prev) => {
      const newRow = createEmptyLandRecord(`land-manual-${Date.now()}`, null);
      newRow.state = prev.state;
      newRow.district = prev.district;
      newRow.subDistrict = prev.subDistrict;
      newRow.village = prev.village;
      newRow.ownerName = prev.farmerNameLocal || prev.farmerNameEnglish;
      newRow.identifierName = prev.identifierNameLocal || prev.identifierNameEnglish;
      newRow.areaUnit = prev.totalLandAreaUnit || 'Hectare';
      const landRecords = [...prev.landRecords, newRow];
      const next: FarmerRecord = {
        ...prev,
        landRecords,
        totalLandRecords: landRecords.length,
      };
      next.warnings = validateFarmerRecord(next);
      return next;
    });
  };

  const handleUpdateLandRow = (rowId: string, patch: Partial<LandRecord>) => {
    updateActiveRecord((prev) => {
      const landRecords = prev.landRecords.map((r) => (r.id === rowId ? {...r, ...patch} : r));
      const next: FarmerRecord = {
        ...prev,
        landRecords,
        totalLandRecords: recalculateLandCount({...prev, landRecords}),
      };
      next.warnings = validateFarmerRecord(next);
      return next;
    });
  };

  const handleDeleteLandRow = (rowId: string) => {
    updateActiveRecord((prev) => {
      const landRecords = prev.landRecords.filter((r) => r.id !== rowId);
      const next: FarmerRecord = {
        ...prev,
        landRecords,
        totalLandRecords: recalculateLandCount({...prev, landRecords}),
      };
      next.warnings = validateFarmerRecord(next);
      return next;
    });
  };

  const handleReorderLandRow = (index: number, direction: -1 | 1) => {
    updateActiveRecord((prev) => {
      const targetIdx = index + direction;
      if (targetIdx < 0 || targetIdx >= prev.landRecords.length) return prev;
      const copy = [...prev.landRecords];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return {...prev, landRecords: copy};
    });
  };

  const handleRecalculateAreaAndCount = () => {
    updateActiveRecord((prev) => {
      const count = recalculateLandCount(prev);
      const numericSum = prev.landRecords.reduce((acc, r) => {
        const val = Number(r.area);
        return Number.isFinite(val) ? acc + val : acc;
      }, 0);
      const firstUnit = prev.landRecords.find((r) => r.areaUnit.trim())?.areaUnit ?? prev.totalLandAreaUnit;
      const next: FarmerRecord = {
        ...prev,
        totalLandRecords: count,
        totalLandArea: numericSum > 0 ? numericSum.toFixed(3).replace(/\.?0+$/, '') : prev.totalLandArea,
        totalLandAreaUnit: firstUnit,
      };
      next.warnings = validateFarmerRecord(next);
      return next;
    });
  };

  const blockingErrors = activeRecord.warnings.filter((w) => w.severity === 'error');
  const canProceed = confirmChecked && blockingErrors.length === 0;

  const handleConfirmAndGenerate = () => {
    if (!canProceed) return;
    markRecordVerified(activeRecord.id);
    setRoute('card-preview');
  };

  const inspectedPage =
    activeRecord.pages.find((p) => p.pageNumber === selectedSourcePage) ?? activeRecord.pages[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <div className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-2">
            <span>Step 2 of 3</span>
            <span aria-hidden="true">·</span>
            <span>{activeRecord.sourceFileName || 'Manual Entry'}</span>
            {activeRecord.sourcePageCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {activeRecord.sourcePageCount}{' '}
                  {activeRecord.sourcePageCount === 1 ? 'page' : 'pages'}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Data Review &amp; Verification
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Verify every extracted field against the source PDF before generating the digital card.
            Your edits are preserved and never overwritten.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {activeRecord.pages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSourceInspector((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showSourceInspector ? 'Hide Source PDF Pages' : 'Inspect Source PDF Pages'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setRoute('create')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Another</span>
          </button>
        </div>
      </div>

      {/* Warnings & Missing Required Fields Summary */}
      {activeRecord.warnings.length > 0 && (
        <section
          aria-label="Extraction Validation Warnings"
          className="rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30 p-4 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>
              {activeRecord.warnings.length} verification{' '}
              {activeRecord.warnings.length === 1 ? 'note' : 'notes'} from online extraction
            </span>
          </div>
          <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200/90 list-disc pl-5">
            {activeRecord.warnings.map((w) => (
              <li key={w.id} className={w.severity === 'error' ? 'font-semibold text-red-700 dark:text-red-300' : ''}>
                {w.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Optional Source PDF Page Inspector */}
      {showSourceInspector && inspectedPage && (
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Source Page Reference
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {activeRecord.pages.map((p) => (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => setSelectedSourcePage(p.pageNumber)}
                  className={`rounded-md px-2.5 py-1 text-xs font-mono tabular-nums ${
                    p.pageNumber === inspectedPage.pageNumber
                      ? 'bg-emerald-800 text-white'
                      : 'border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  Page {p.pageNumber}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3 flex items-center justify-center min-h-[260px]">
              {inspectedPage.previewDataUrl ? (
                <img
                  src={inspectedPage.previewDataUrl}
                  alt={`Rendered preview of source page ${inspectedPage.pageNumber}`}
                  className="max-h-[380px] w-auto object-contain rounded border border-stone-200"
                />
              ) : (
                <span className="text-xs text-stone-500">Page thumbnail unavailable</span>
              )}
            </div>
            <div className="space-y-2">
              <div className="text-xs text-stone-500 dark:text-stone-400">
                Method: {inspectedPage.method === 'pdf-text' ? 'PDF Selectable Text' : 'Local OCR'} ·
                Detected sections: {inspectedPage.sections.join(', ')}
              </div>
              <pre className="h-[340px] overflow-auto rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3 text-xs font-mono whitespace-pre-wrap text-stone-800 dark:text-stone-200">
                {inspectedPage.rawText || '(No text extracted on this page)'}
              </pre>
            </div>
          </div>
        </section>
      )}

      {/* Main 9-Section Verification Form in Strict Sequential Order (1 -> 9) */}
      <div className="space-y-6">
        {/* Section 1: Registration Details */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            1. Registration Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <FieldInput
              label="Enrollment Number"
              fieldKey="enrollmentNumber"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="As printed on registration PDF"
            />
            <FieldInput
              label="Farmer ID (only if present in source)"
              fieldKey="farmerId"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="Leave blank if source shows '-' or pending"
              helperText="Never copy Enrollment Number into Farmer ID."
            />
            <FieldInput
              label="Registration Date"
              fieldKey="registrationDate"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="DD/MM/YYYY"
            />
            <FieldInput
              label="Approval Date (Same as Consent Date)"
              fieldKey="approvalDate"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="DD/MM/YYYY"
              helperText="Automatically uses Consent Date when not separately printed."
            />
          </div>
        </section>

        {/* Section 2: Farmer Personal Details */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            2. Farmer Personal Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <FieldInput
              label="Farmer Name (English)"
              fieldKey="farmerNameEnglish"
              record={activeRecord}
              onChange={handleFieldChange}
              required
              placeholder="Full name in English"
            />
            <FieldInput
              label="Farmer Name (Local / Bengali)"
              fieldKey="farmerNameLocal"
              record={activeRecord}
              onChange={handleFieldChange}
              bengali
              placeholder="স্থানীয় ভাষায় নাম (যদি থাকে)"
            />
            <FieldInput
              label="Gender"
              fieldKey="gender"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Male / Female / Other"
            />
            <div className="grid grid-cols-2 gap-3">
              <FieldInput
                label="Date of Birth"
                fieldKey="dateOfBirth"
                record={activeRecord}
                onChange={handleFieldChange}
                mono
                placeholder="DD/MM/YYYY"
              />
              <FieldInput
                label="Age"
                fieldKey="age"
                record={activeRecord}
                onChange={handleFieldChange}
                mono
                placeholder="Years"
              />
            </div>
            <FieldInput
              label="Caste Category"
              fieldKey="casteCategory"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="General / SC / ST / OBC"
            />
            <FieldInput
              label="Identifier / Guardian Name (English)"
              fieldKey="identifierNameEnglish"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Father / Husband / Mother name"
            />
            <FieldInput
              label="Identifier / Guardian Name (Local)"
              fieldKey="identifierNameLocal"
              record={activeRecord}
              onChange={handleFieldChange}
              bengali
              placeholder="পিতার / স্বামীর নাম"
            />
            <FieldInput
              label="Aadhaar (Optional — Hidden by Default)"
              fieldKey="aadhaarOptional"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="Leave blank unless explicitly authorized"
              helperText="Never printed on cards unless explicitly enabled in Card Preview."
            />
          </div>
        </section>

        {/* Section 3: Contact Details */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            3. Contact Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldInput
              label="Mobile Number"
              fieldKey="mobileNumber"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
              placeholder="10-digit mobile"
              helperText="Omitted from card back and QR by default for privacy."
            />
            <FieldInput
              label="Email Address"
              fieldKey="emailAddress"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Optional email"
            />
          </div>
        </section>

        {/* Section 4: Residential Details */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            4. Residential Details
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FieldInput
              label="Full Address (English)"
              fieldKey="addressEnglish"
              record={activeRecord}
              onChange={handleFieldChange}
              multiline
              placeholder="House / Village / Post / District"
            />
            <FieldInput
              label="Full Address (Local / Bengali)"
              fieldKey="addressLocal"
              record={activeRecord}
              onChange={handleFieldChange}
              bengali
              multiline
              placeholder="সম্পূর্ণ ঠিকানা"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FieldInput label="Care Of (C/O)" fieldKey="careOfName" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="Village / Mouza" fieldKey="village" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="Post Office" fieldKey="postOffice" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="Police Station" fieldKey="policeStation" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="Sub-District / Block" fieldKey="subDistrict" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="District" fieldKey="district" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="State" fieldKey="state" record={activeRecord} onChange={handleFieldChange} />
            <FieldInput label="PIN Code" fieldKey="pinCode" record={activeRecord} onChange={handleFieldChange} mono placeholder="6 digits" />
            <FieldInput
              label="Area Classification"
              fieldKey="areaClassification"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Rural / Urban (if present)"
            />
          </div>
        </section>

        {/* Section 5: Farmer Type & Occupation */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            5. Farmer Type &amp; Occupation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldInput
              label="Farmer Type"
              fieldKey="farmerType"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Small / Marginal / Large"
            />
            <FieldInput
              label="Occupation"
              fieldKey="occupation"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Agriculture"
            />
          </div>
        </section>
      </div>

      {/* Section 6: Land Ownership Records (Full-Width Exact AgriStack Table Layout) */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              6. Land Ownership Records ({activeRecord.landRecords.length})
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Click any cell to edit. Record count updates automatically from rows present.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddLandRow}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Land Row</span>
          </button>
        </div>

        <div className="space-y-3">
          {/* Matching AgriStack PDF dark charcoal header bar */}
          <div className="bg-[#525252] dark:bg-stone-700 text-white text-center font-semibold text-[15px] py-2 px-4 tracking-tight">
            Land Ownership Details
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-stone-900 dark:border-stone-500 text-left text-xs bg-white dark:bg-stone-950">
              <thead>
                <tr className="bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 font-bold leading-snug">
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[9%]">
                    State/UT
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[9%]">
                    District
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[9%]">
                    Sub District
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[8%]">
                    Village
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[6%]">
                    S No.
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[5.5%]">
                    S/S no.
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[10.5%]">
                    Owner Name
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[11%]">
                    Identifier name &amp; Type
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[7.5%]">
                    Owner Type
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[9%]">
                    Owner Share Type
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-2 py-2.5 align-middle w-[10.5%]">
                    Extent Assigned Area ({activeRecord.totalLandAreaUnit.trim() || 'Hectare'})
                  </th>
                  <th className="border border-stone-900 dark:border-stone-500 px-1 py-2.5 text-center align-middle w-[5%]">
                    Row
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeRecord.landRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={12}
                      className="border border-stone-900 dark:border-stone-500 px-3 py-5 text-center text-xs text-stone-500 dark:text-stone-400"
                    >
                      No land ownership rows extracted. Use &ldquo;Add Land Row&rdquo; to add a
                      land parcel.
                    </td>
                  </tr>
                ) : (
                  activeRecord.landRecords.map((row, idx) => {
                    const identifierCombined = [row.identifierName, row.identifierType]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <tr
                        key={row.id}
                        className="text-stone-700 dark:text-stone-200 align-top hover:bg-stone-50/70 dark:hover:bg-stone-900/60"
                      >
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} State/UT`}
                            rows={2}
                            value={row.state}
                            placeholder="WEST BENGAL"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {state: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} District`}
                            rows={2}
                            value={row.district}
                            placeholder="District"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {district: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Sub District`}
                            rows={2}
                            value={row.subDistrict}
                            placeholder="Sub District"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {subDistrict: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Village`}
                            rows={2}
                            value={row.village}
                            placeholder="Village"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {village: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} S No.`}
                            rows={2}
                            value={row.surveyOrRecordNumber || row.khasraNumber}
                            placeholder="S No."
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {
                                surveyOrRecordNumber: e.target.value,
                                khasraNumber: e.target.value,
                              })
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs font-mono leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} S/S no.`}
                            rows={2}
                            value={row.subSurveyNumber}
                            placeholder="*"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {subSurveyNumber: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs font-mono leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Owner Name`}
                            rows={2}
                            value={row.ownerName}
                            placeholder="Owner Name"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {ownerName: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Identifier name & Type`}
                            rows={2}
                            value={identifierCombined}
                            placeholder="Identifier"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {
                                identifierName: e.target.value,
                                identifierType: '',
                              })
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Owner Type`}
                            rows={2}
                            value={row.ownerType}
                            placeholder="Single"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {ownerType: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Owner Share Type`}
                            rows={2}
                            value={row.ownershipShare ?? ''}
                            placeholder="Whole Share"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {ownershipShare: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 p-0">
                          <textarea
                            aria-label={`Row ${idx + 1} Extent Assigned Area`}
                            rows={2}
                            value={row.area}
                            placeholder="0.000"
                            onChange={(e) =>
                              handleUpdateLandRow(row.id, {area: e.target.value})
                            }
                            className="block w-full resize-none bg-transparent px-2 py-2 text-xs font-mono tabular-nums leading-snug focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
                          />
                        </td>
                        <td className="border border-stone-900 dark:border-stone-500 px-1 py-1.5 text-center whitespace-nowrap align-middle">
                          <div className="flex flex-col items-center gap-0.5">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                aria-label={`Move land row ${idx + 1} up`}
                                disabled={idx === 0}
                                onClick={() => handleReorderLandRow(idx, -1)}
                                className="p-0.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Move land row ${idx + 1} down`}
                                disabled={idx === activeRecord.landRecords.length - 1}
                                onClick={() => handleReorderLandRow(idx, 1)}
                                className="p-0.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete land row ${idx + 1}`}
                              onClick={() => handleDeleteLandRow(row.id)}
                              className="p-0.5 text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Matching 2-column bordered Land Summary strip directly under the table */}
          <div className="grid grid-cols-1 sm:grid-cols-12 border border-stone-900 dark:border-stone-500 bg-white dark:bg-stone-950 text-xs">
            <div className="sm:col-span-7 flex items-center gap-2.5 px-3 py-2 border-b sm:border-b-0 sm:border-r border-stone-900 dark:border-stone-500">
              <label
                htmlFor="land-summary-total-area-inline"
                className="font-bold text-stone-900 dark:text-stone-100 whitespace-nowrap"
              >
                Total Land Area Owned ({activeRecord.totalLandAreaUnit.trim() || 'Hectare'})
              </label>
              <input
                id="land-summary-total-area-inline"
                aria-label="Total Land Area Owned (Hectare)"
                type="text"
                value={activeRecord.totalLandArea}
                placeholder="0.000"
                onChange={(e) => handleFieldChange('totalLandArea', e.target.value)}
                className="w-32 bg-transparent font-mono tabular-nums text-stone-700 dark:text-stone-300 px-1.5 py-0.5 rounded focus:bg-emerald-50/60 dark:focus:bg-emerald-950/40 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5 flex items-center justify-between gap-2 px-3 py-2">
              <div className="flex items-center gap-2.5">
                <span className="font-bold text-stone-900 dark:text-stone-100">
                  Number of Lands Owned
                </span>
                <span className="font-mono tabular-nums text-stone-700 dark:text-stone-300">
                  {activeRecord.totalLandRecords ?? activeRecord.landRecords.length}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRecalculateAreaAndCount}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 hover:underline dark:text-emerald-400"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Recalculate</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 7 & 8: Land Summary + Consent Information */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-2.5">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              7. Land Summary
            </h2>
            <button
              type="button"
              onClick={handleRecalculateAreaAndCount}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline dark:text-emerald-400"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Recalculate from rows</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FieldInput
              label="Total Land Area"
              fieldKey="totalLandArea"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
            />
            <FieldInput
              label="Area Unit"
              fieldKey="totalLandAreaUnit"
              record={activeRecord}
              onChange={handleFieldChange}
              placeholder="Acre / Hectare"
            />
          </div>
          <div className="text-xs text-stone-600 dark:text-stone-400 flex items-center justify-between pt-1">
            <span>Total Land Records Present</span>
            <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {activeRecord.totalLandRecords ?? 'Not available'}
            </span>
          </div>
        </section>

        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            8. Consent Information
          </h2>
          <FieldInput
            label="Consent Text"
            fieldKey="consentText"
            record={activeRecord}
            onChange={handleFieldChange}
            multiline
          />
          <div className="grid grid-cols-2 gap-3">
            <FieldInput
              label="Consent Date"
              fieldKey="consentDate"
              record={activeRecord}
              onChange={handleFieldChange}
              mono
            />
            <FieldInput
              label="Farmer Name on Consent"
              fieldKey="farmerNameOnConsent"
              record={activeRecord}
              onChange={handleFieldChange}
            />
          </div>
        </section>
      </div>

      {/* Section 9 (Farmer Photograph) + Final Human Verification at the End of the Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            9. Farmer Photograph
          </h2>

          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="w-36 shrink-0 aspect-[3/3.8] rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-950 overflow-hidden relative flex items-center justify-center">
              {activeRecord.photographDataUrl ? (
                <img
                  src={activeRecord.photographDataUrl}
                  alt="Farmer portrait preview"
                  className="w-full h-full object-cover"
                  style={{
                    transform: `scale(${activeRecord.photoCrop.zoom}) translate(${activeRecord.photoCrop.offsetX}%, ${activeRecord.photoCrop.offsetY}%)`,
                  }}
                />
              ) : (
                <span className="text-xs text-stone-500 text-center px-3">
                  No photo extracted automatically
                </span>
              )}
            </div>

            <div className="flex-1 w-full space-y-3">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
                className="sr-only"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{activeRecord.photographDataUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                </button>
                {activeRecord.photographDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveRecord((prev) => {
                        const next = {...prev, photographDataUrl: null};
                        next.warnings = validateFarmerRecord(next);
                        return next;
                      })
                    }
                    className="rounded-lg border border-stone-300 dark:border-stone-700 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Remove
                  </button>
                )}
              </div>

              {activeRecord.photographDataUrl && (
                <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <div>
                    <div className="flex justify-between text-xs text-stone-600 dark:text-stone-400">
                      <label htmlFor="photo-zoom">Zoom</label>
                      <span className="font-mono tabular-nums">
                        {activeRecord.photoCrop.zoom.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      id="photo-zoom"
                      type="range"
                      min={1}
                      max={2.4}
                      step={0.05}
                      value={activeRecord.photoCrop.zoom}
                      onChange={(e) => handlePhotoCropChange({zoom: Number(e.target.value)})}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-stone-600 dark:text-stone-400">
                      <label htmlFor="photo-x">Horizontal Position</label>
                      <span className="font-mono tabular-nums">{activeRecord.photoCrop.offsetX}%</span>
                    </div>
                    <input
                      id="photo-x"
                      type="range"
                      min={-40}
                      max={40}
                      step={1}
                      value={activeRecord.photoCrop.offsetX}
                      onChange={(e) => handlePhotoCropChange({offsetX: Number(e.target.value)})}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-stone-600 dark:text-stone-400">
                      <label htmlFor="photo-y">Vertical Position</label>
                      <span className="font-mono tabular-nums">{activeRecord.photoCrop.offsetY}%</span>
                    </div>
                    <input
                      id="photo-y"
                      type="range"
                      min={-40}
                      max={40}
                      step={1}
                      value={activeRecord.photoCrop.offsetY}
                      onChange={(e) => handlePhotoCropChange({offsetY: Number(e.target.value)})}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Final Confirmation Box */}
        <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 border-b border-stone-100 dark:border-stone-800 pb-2.5">
            Final Human Verification
          </h2>
          <p className="text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            Review all highlighted fields before generating the card. Missing fields will remain
            blank or display &ldquo;Not available&rdquo; according to your card template settings.
          </p>

          <label className="flex items-start gap-2.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>
              I have verified the farmer details, land rows, and photograph against the source
              registration document, and I understand the generated output is a user-created
              information card.
            </span>
          </label>

          {blockingErrors.length > 0 && (
            <p className="text-xs font-medium text-red-700 dark:text-red-400">
              Resolve {blockingErrors.length} required error(s) above before generating the card.
            </p>
          )}

          <button
            type="button"
            disabled={!canProceed}
            onClick={handleConfirmAndGenerate}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Confirm &amp; Generate Card</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      </div>
    </div>
  );
};
