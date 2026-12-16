import type {FieldMetadata, PageExtractionResult, ValidationWarning} from './extraction';
import type {LandRecord} from './land-record';

export interface PhotoCropSettings {
  zoom: number;
  offsetX: number; // -50 to 50 percent
  offsetY: number; // -50 to 50 percent
}

export interface FarmerRecord {
  id: string;
  createdAt: string;

  // A. Registration
  enrollmentNumber: string;
  farmerId: string;
  registrationDate: string;
  approvalDate: string;
  sourceFileName: string;
  sourcePageCount: number;

  // B. Personal
  farmerNameEnglish: string;
  farmerNameLocal: string;
  gender: string;
  dateOfBirth: string;
  age: string;
  casteCategory: string;
  identifierNameEnglish: string;
  identifierNameLocal: string;
  photographDataUrl: string | null;
  photoCrop: PhotoCropSettings;
  /** Optional explicit user-authorized Aadhaar value; never populated or printed by default */
  aadhaarOptional: string;

  // C. Contact
  mobileNumber: string;
  emailAddress: string;

  // D. Residential
  addressEnglish: string;
  addressLocal: string;
  careOfName: string;
  village: string;
  postOffice: string;
  policeStation: string;
  subDistrict: string;
  district: string;
  state: string;
  pinCode: string;
  areaClassification: string;

  // E. Farmer / occupation
  farmerType: string;
  occupation: string;

  // F. Land ownership
  landRecords: LandRecord[];

  // G. Land summary
  totalLandArea: string;
  totalLandAreaUnit: string;
  totalLandRecords: number | null;

  // H. Consent
  consentText: string;
  consentDate: string;
  farmerNameOnConsent: string;

  // I. Extraction metadata
  fieldMeta: Record<string, FieldMetadata>;
  warnings: ValidationWarning[];
  pages: PageExtractionResult[];
  verifiedByUser: boolean;
}

export interface SessionHistoryEntry {
  id: string;
  recordId: string;
  sourceFileName: string;
  farmerNamePreview: string;
  enrollmentNumber: string;
  farmerId: string;
  pageCount: number;
  landRecordCount: number;
  cardsGeneratedCount: number;
  status: 'extracted' | 'verified' | 'card-generated';
  timestamp: string;
}

export function createEmptyFarmerRecord(id: string, sourceFileName = '', sourcePageCount = 0): FarmerRecord {
  return {
    id,
    createdAt: new Date().toISOString(),
    enrollmentNumber: '',
    farmerId: '',
    registrationDate: '',
    approvalDate: '',
    sourceFileName,
    sourcePageCount,
    farmerNameEnglish: '',
    farmerNameLocal: '',
    gender: '',
    dateOfBirth: '',
    age: '',
    casteCategory: '',
    identifierNameEnglish: '',
    identifierNameLocal: '',
    photographDataUrl: null,
    photoCrop: {zoom: 1, offsetX: 0, offsetY: 0},
    aadhaarOptional: '',
    mobileNumber: '',
    emailAddress: '',
    addressEnglish: '',
    addressLocal: '',
    careOfName: '',
    village: '',
    postOffice: '',
    policeStation: '',
    subDistrict: '',
    district: '',
    state: '',
    pinCode: '',
    areaClassification: '',
    farmerType: '',
    occupation: '',
    landRecords: [],
    totalLandArea: '',
    totalLandAreaUnit: '',
    totalLandRecords: null,
    consentText: '',
    consentDate: '',
    farmerNameOnConsent: '',
    fieldMeta: {},
    warnings: [],
    pages: [],
    verifiedByUser: false,
  };
}
