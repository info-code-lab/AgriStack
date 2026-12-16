export type ExtractionMethod = 'pdf-text' | 'ocr' | 'manual';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'missing';

export interface FieldMetadata {
  confidence: number; // 0 to 1
  level: ConfidenceLevel;
  method: ExtractionMethod;
  sourcePage: number | null;
  userCorrected: boolean;
}

export interface ValidationWarning {
  id: string;
  field: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  sourcePage?: number | null;
}

export type PageSectionType =
  | 'registration-personal'
  | 'residential-land'
  | 'land-table'
  | 'land-summary'
  | 'consent'
  | 'unknown';

export interface TextLineItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageExtractionResult {
  pageNumber: number;
  width: number;
  height: number;
  rawText: string;
  lines: TextLineItem[];
  method: ExtractionMethod;
  sections: PageSectionType[];
  ocrConfidence?: number;
  previewDataUrl?: string;
}

export interface ExtractionProgress {
  stage:
    | 'validating'
    | 'loading-pdf'
    | 'extracting-text'
    | 'running-ocr'
    | 'extracting-photo'
    | 'parsing-fields'
    | 'complete'
    | 'cancelled'
    | 'error';
  currentPage: number;
  totalPages: number;
  percent: number;
  message: string;
}
