import React, {useRef, useState} from 'react';
import {FileUp, Shield} from 'lucide-react';

interface DropzoneUploaderProps {
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  disabled?: boolean;
  inputId?: string;
}

export const DropzoneUploader: React.FC<DropzoneUploaderProps> = ({
  multiple = false,
  onFilesSelected,
  title = 'Upload Farmer Registration PDF',
  subtitle = 'Drag and drop an AgriStack PDF, JPG, or PNG here, or browse from your device.',
  compact = false,
  disabled = false,
  inputId = 'farmer-file-input',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    onFilesSelected(multiple ? files : [files[0]]);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      className={`rounded-xl border border-dashed transition-colors ${
        isDragging
          ? 'border-emerald-700 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/30'
          : 'border-stone-300 bg-white hover:border-emerald-700/60 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-emerald-600/60'
      } ${compact ? 'p-5' : 'p-8 sm:p-10'}`}
    >
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
        className="sr-only"
      />

      <div className="flex flex-col items-center text-center max-w-lg mx-auto">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
          <FileUp className="h-6 w-6" aria-hidden="true" />
        </div>

        <h3 className="mt-4 text-base font-semibold text-stone-900 dark:text-stone-100">
          {title}
        </h3>
        <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">{subtitle}</p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 whitespace-nowrap"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>{multiple ? 'Select PDF or Image Files' : 'Choose File from Device'}</span>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
          <span>Supported: PDF, JPG, JPEG, PNG, WEBP</span>
          <span aria-hidden="true">·</span>
          <span>Max 20 MB per file</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 font-medium">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Online extraction · Not stored on server
          </span>
        </div>
      </div>
    </div>
  );
};
