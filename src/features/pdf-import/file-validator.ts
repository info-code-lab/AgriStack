export const SUPPORTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const SUPPORTED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB online extraction limit

export interface FileValidationResult {
  valid: boolean;
  kind: 'pdf' | 'image' | 'unknown';
  error?: string;
  isDuplicate?: boolean;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileSignature(file: Pick<File, 'name' | 'size'>): string {
  return `${file.name.toLowerCase()}::${file.size}`;
}

export function validateInputFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
  existingSignatures: Set<string> = new Set(),
): FileValidationResult {
  const lowerName = file.name.toLowerCase();
  const hasSupportedExt = SUPPORTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasSupportedMime = file.type ? SUPPORTED_MIME_TYPES.has(file.type.toLowerCase()) : false;

  if (!hasSupportedExt && !hasSupportedMime) {
    return {
      valid: false,
      kind: 'unknown',
      error: `Unsupported file format "${file.name}". Only PDF, JPG, JPEG, PNG, and WEBP files are accepted.`,
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      kind: 'unknown',
      error: `"${file.name}" is empty (0 bytes).`,
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      kind: 'unknown',
      error: `"${file.name}" exceeds the 20 MB online extraction limit (${formatFileSize(file.size)}).`,
    };
  }

  const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
  const sig = getFileSignature(file);

  return {
    valid: true,
    kind: isPdf ? 'pdf' : 'image',
    isDuplicate: existingSignatures.has(sig),
  };
}
