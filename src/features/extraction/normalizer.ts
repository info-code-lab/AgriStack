const MISSING_SENTINELS = new Set([
  '',
  '-',
  '--',
  '---',
  '—',
  '–',
  'na',
  'n/a',
  'n.a.',
  'nil',
  'none',
  'null',
  'not available',
  'not applicable',
  'not generated',
  'pending',
]);

/**
 * Normalizes whitespace while preserving Bengali Unicode characters (\u0980-\u09FF)
 * and line boundaries.
 */
export function normalizeTextLine(input: string): string {
  return input
    .replace(/\u00A0/g, ' ')
    .replace(/[\t\r]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}

export function normalizeMultilineText(input: string): string {
  return input
    .split(/\r?\n/)
    .map((line) => normalizeTextLine(line))
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Detects placeholder dashes/blanks so the engine never treats "-" or "N/A" as a real value.
 */
export function isMissingPlaceholder(value: string | null | undefined): boolean {
  if (!value) return true;
  const cleaned = normalizeTextLine(value).toLowerCase();
  if (MISSING_SENTINELS.has(cleaned)) return true;
  if (/^[-–—_.:\s/]+$/.test(cleaned)) return true;
  return false;
}

export function cleanExtractedValue(value: string | null | undefined): string {
  if (!value) return '';
  const cleaned = normalizeTextLine(value).replace(/^[:\-–—\s]+/, '').trim();
  return isMissingPlaceholder(cleaned) ? '' : cleaned;
}

export function containsBengaliScript(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

export function normalizeGender(raw: string): string {
  const v = cleanExtractedValue(raw).toLowerCase();
  if (!v) return '';
  if (v === 'm' || v === 'male' || v === 'পুরুষ') return 'Male';
  if (v === 'f' || v === 'female' || v === 'মহিলা' || v === 'স্ত্রী') return 'Female';
  if (v === 'o' || v === 'other' || v === 'transgender' || v === 'অন্যান্য') return 'Other';
  return cleanExtractedValue(raw);
}

/**
 * Parses common Indian date formats (DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD) into a Date object.
 */
export function parseDateStrict(raw: string): Date | null {
  const cleaned = cleanExtractedValue(raw);
  if (!cleaned) return null;

  const dmy = cleaned.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
      return null;
    }
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return date;
    }
    return null;
  }

  const ymd = cleaned.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    ) {
      return date;
    }
  }

  return null;
}

/**
 * Safely calculates age from a verified DOB and explicit reference date.
 */
export function calculateAgeFromDob(dobRaw: string, referenceDate: Date): string {
  const dob = parseDateStrict(dobRaw);
  if (!dob) return '';
  let age = referenceDate.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 130) return '';
  return String(age);
}

/**
 * Splits a combined English / Bengali value if both appear on the same line (e.g., "Subrata Das / সুব্রত দাস").
 */
export function splitBilingualValue(raw: string): {english: string; local: string} {
  const cleaned = cleanExtractedValue(raw);
  if (!cleaned) return {english: '', local: ''};

  if (containsBengaliScript(cleaned)) {
    const parts = cleaned.split(/\s*[/|()]\s*/).filter(Boolean);
    const bengaliParts = parts.filter((p) => containsBengaliScript(p));
    const englishParts = parts.filter((p) => !containsBengaliScript(p));
    if (bengaliParts.length > 0 && englishParts.length > 0) {
      return {
        english: englishParts.join(' ').trim(),
        local: bengaliParts.join(' ').trim(),
      };
    }
    if (bengaliParts.length > 0 && englishParts.length === 0) {
      return {english: '', local: cleaned};
    }
  }

  return {english: cleaned, local: ''};
}
