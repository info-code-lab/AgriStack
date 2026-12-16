export type CardSide = 'front' | 'back';

export type CardElementType =
  | 'text'
  | 'field'
  | 'photo'
  | 'logo'
  | 'qr'
  | 'shape'
  | 'line'
  | 'land-table';

export type FarmerFieldBinding =
  | 'farmerNameEnglish'
  | 'farmerNameLocal'
  | 'gender'
  | 'dateOfBirth'
  | 'casteCategory'
  | 'areaClassification'
  | 'farmerId'
  | 'enrollmentNumber'
  | 'registrationDate'
  | 'approvalDate'
  | 'downloadDate'
  | 'identifierNameEnglish'
  | 'mobileNumber'
  | 'fullAddress'
  | 'careOfAddress'
  | 'villagePostDist'
  | 'statePin'
  | 'farmerType'
  | 'totalLandSummary'
  | 'totalLandRecords'
  | 'aadhaarOptional'
  | 'websiteUrl'
  | 'helplineText'
  | 'disclaimer';

export interface CardElement {
  id: string;
  name: string;
  type: CardElementType;
  /** Position and dimensions in CR80 millimeters (85.60 x 53.98) */
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  locked: boolean;
  zIndex: number;
  /** Optional rotation in degrees (e.g. -90 for vertical margin dates) */
  rotation?: number;

  // Content & binding
  text?: string;
  label?: string;
  fieldBinding?: FarmerFieldBinding;
  showLabel?: boolean;
  /** Optional fixed label column width in mm for aligned two-column label/value rows */
  inlineLabelWidthMm?: number;
  /** Optional custom formatting prefix icon on footer fields */
  prefixIcon?: 'none' | 'globe' | 'phone';
  /** Optional styling variant for logo or land-table elements */
  logoStyle?:
    | 'monogram'
    | 'agristack-wordmark'
    | 'agristack-wordmark-light'
    | 'farmer-mascot'
    | 'emblem-slot';
  tableVariant?: 'detailed' | 'compact-3col' | 'detailed-8col' | 'wbfr-8col';
  imageDataUrl?: string | null;

  // Typography
  fontFamily?: 'sans' | 'display' | 'mono' | 'bengali' | 'serif';
  fontSize?: number; // in pt-like mm scale (e.g. 6 to 16)
  fontWeight?: '400' | '500' | '600' | '700';
  textAlign?: 'left' | 'center' | 'right';
  color?: string;
  labelColor?: string;
  uppercase?: boolean;

  // Styling
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number; // in mm
  borderRadius?: number; // in mm
  padding?: number; // in mm
  opacity?: number;
  shadow?: boolean;
}

export interface QRCodeConfig {
  enabled: boolean;
  mode: 'card-reference' | 'custom' | 'selected-fields';
  customText: string;
  includeFields: Array<'enrollmentNumber' | 'farmerId' | 'farmerNameEnglish' | 'village' | 'district' | 'state'>;
  foregroundColor: string;
  backgroundColor: string;
  label: string;
}

export interface CardTemplate {
  templateId: string;
  templateName: string;
  description: string;
  isBuiltIn: boolean;
  dimensionsMm: {
    width: number; // default 85.60
    height: number; // default 53.98
  };
  missingFieldBehavior: 'hide' | 'not-available';
  includeContactOnBack: boolean;
  includeAadhaarOnFront: boolean; // default false!
  disclaimerText: string;
  websiteUrl?: string;
  helplineText?: string;
  colorPalette: {
    primary: string;
    secondary: string;
    surface: string;
    text: string;
    mutedText: string;
    border: string;
  };
  frontBackground: {
    color: string;
    imageDataUrl: string | null;
    botanicalBackdrop?: 'none' | 'wheat-right' | 'wheat-left';
  };
  backBackground: {
    color: string;
    imageDataUrl: string | null;
    botanicalBackdrop?: 'none' | 'wheat-right' | 'wheat-left';
  };
  qrConfig: QRCodeConfig;
  frontElements: CardElement[];
  backElements: CardElement[];
  createdAt: string;
  updatedAt: string;
}

export interface ExportOptions {
  dpi: 300 | 600;
  includeBleedAndCropMarks: boolean;
  bleedMm: number;
  safeMarginMm: number;
  pageSize: 'cr80' | 'a4' | 'letter';
  includePersonalInfoInFilename: boolean;
  a4CardsPerPage: 4 | 8;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  defaultCardSize: 'cr80';
  defaultExportFormat: 'png' | 'pdf-two-sided' | 'pdf-print-ready' | 'pdf-a4';
  defaultDpi: 300 | 600;
  language: 'en' | 'en-bn';
  enableEncryptedLocalProjects: boolean;
  ocrLanguages: Array<'eng' | 'ben'>;
  offlineAssetsVersion: string;
  updatedAt: string;
}

export interface EncryptedLocalProject {
  projectId: string;
  label: string;
  createdAt: string;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
}
