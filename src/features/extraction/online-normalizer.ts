import type {FieldMetadata, PageExtractionResult} from '../../types/extraction';
import type {FarmerRecord} from '../../types/farmer';
import type {LandRecord} from '../../types/land-record';
import {
  calculateAgeFromDob,
  cleanExtractedValue,
  normalizeGender,
} from './normalizer';
import {buildFarmerRecordFromExtraction} from './validator';

export interface OnlineLandRowPayload {
  state?: unknown;
  district?: unknown;
  subDistrict?: unknown;
  village?: unknown;
  surveyOrRecordNumber?: unknown;
  subSurveyNumber?: unknown;
  khataNumber?: unknown;
  khasraNumber?: unknown;
  area?: unknown;
  areaUnit?: unknown;
  ownerName?: unknown;
  identifierName?: unknown;
  identifierType?: unknown;
  ownerType?: unknown;
  ownershipShare?: unknown;
  sourcePage?: unknown;
}

export interface OnlineExtractionPayload {
  pageCount?: unknown;
  enrollmentNumber?: unknown;
  farmerId?: unknown;
  registrationDate?: unknown;
  approvalDate?: unknown;
  farmerNameEnglish?: unknown;
  farmerNameLocal?: unknown;
  gender?: unknown;
  dateOfBirth?: unknown;
  age?: unknown;
  casteCategory?: unknown;
  identifierNameEnglish?: unknown;
  identifierNameLocal?: unknown;
  mobileNumber?: unknown;
  email?: unknown;
  emailAddress?: unknown;
  farmerType?: unknown;
  occupation?: unknown;
  aadhaarOptional?: unknown;
  addressEnglish?: unknown;
  addressLocal?: unknown;
  careOfName?: unknown;
  village?: unknown;
  postOffice?: unknown;
  policeStation?: unknown;
  subDistrict?: unknown;
  district?: unknown;
  state?: unknown;
  pinCode?: unknown;
  areaClassification?: unknown;
  totalLandArea?: unknown;
  totalLandAreaUnit?: unknown;
  totalLandRecords?: unknown;
  consentDate?: unknown;
  consentTextSummary?: unknown;
  extractedSummaryText?: unknown;
  photoBox?: {
    ymin?: unknown;
    xmin?: unknown;
    ymax?: unknown;
    xmax?: unknown;
  };
  landRecords?: OnlineLandRowPayload[];
}

function asCleanString(val: unknown): string {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return '';
  return cleanExtractedValue(val);
}

/**
 * Guards against OCR/PDF concatenation of two stacked decimal area numbers
 * (e.g. "0.1130.280" from stacked Hectare/Acre values -> "0.113").
 */
function sanitizeAreaString(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const dotCount = (trimmed.match(/\./g) || []).length;
  if (dotCount <= 1) return trimmed;
  // Extract the first valid decimal number cleanly (handles "0.1130.280" -> "0.113")
  const stackedMatch = trimmed.match(/^(\d+\.\d+?)(?=0\.\d+|\s+\d+\.\d+)/);
  if (stackedMatch) return stackedMatch[1];
  const firstDecimal = trimmed.match(/\d+\.\d+/);
  return firstDecimal ? firstDecimal[0] : trimmed;
}

/**
 * Cleans stray comma spacing, repeated empty commas, and trailing commas in
 * English and Bengali residential addresses (e.g. "BATTARN ,PUSTI ,JHALDA" -> "BATTARN, PUSTI, JHALDA",
 * "কুকুরগড়িয়া, কুকুরগড়িয়া," -> "কুকুরগড়িয়া, কুকুরগড়িয়া").
 */
export function cleanAddressText(raw: string): string {
  if (!raw) return '';
  const parts = raw
    .split(/[,،]+/)
    .map((segment) => segment.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return parts.join(', ');
}

/**
 * Pure, deterministic mapper that converts a server-side online extraction JSON payload
 * into a validated FarmerRecord with confidence metadata and strict anti-fabrication rules.
 */
export function normalizeOnlineExtractionPayload(
  recordId: string,
  fileName: string,
  payload: OnlineExtractionPayload,
  photographDataUrl: string | null = null,
  previewDataUrl?: string,
  now: Date = new Date(),
): FarmerRecord {
  const enrollmentNumber = asCleanString(payload.enrollmentNumber);
  let farmerId = asCleanString(payload.farmerId);

  // Strict anti-fabrication guard: never allow Farmer ID to silently mirror Enrollment Number
  if (farmerId && enrollmentNumber && farmerId.toLowerCase() === enrollmentNumber.toLowerCase()) {
    farmerId = '';
  }

  const dateOfBirth = asCleanString(payload.dateOfBirth);
  const rawAge = asCleanString(payload.age);
  const age = rawAge || (dateOfBirth ? calculateAgeFromDob(dateOfBirth, now) : '');

  const rawLandRows = Array.isArray(payload.landRecords) ? payload.landRecords : [];
  const landRecords: LandRecord[] = rawLandRows
    .map((row, idx): LandRecord => {
      const surveyOrRecordNumber = asCleanString(row.surveyOrRecordNumber);
      const khasraNumber = asCleanString(row.khasraNumber) || surveyOrRecordNumber;
      const khataNumber = asCleanString(row.khataNumber);
      const area = sanitizeAreaString(asCleanString(row.area));
      const areaUnit = asCleanString(row.areaUnit);
      const village = asCleanString(row.village);
      const pageNum =
        typeof row.sourcePage === 'number' && Number.isFinite(row.sourcePage) && row.sourcePage > 0
          ? Math.round(row.sourcePage)
          : 1;

      return {
        id: `land-online-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
        state: asCleanString(row.state),
        district: asCleanString(row.district),
        subDistrict: asCleanString(row.subDistrict),
        village,
        surveyOrRecordNumber: surveyOrRecordNumber || khasraNumber,
        subSurveyNumber: asCleanString(row.subSurveyNumber),
        khataNumber,
        khasraNumber,
        area,
        areaUnit,
        ownerName: asCleanString(row.ownerName),
        identifierName: asCleanString(row.identifierName),
        identifierType: asCleanString(row.identifierType),
        ownerType: asCleanString(row.ownerType),
        ownershipShare: asCleanString(row.ownershipShare),
        sourcePage: pageNum,
      };
    })
    .filter(
      (row) =>
        Boolean(row.khataNumber || row.khasraNumber || row.surveyOrRecordNumber || row.area),
    );

  const statedTotalRecords =
    typeof payload.totalLandRecords === 'number' &&
    Number.isFinite(payload.totalLandRecords) &&
    payload.totalLandRecords >= 0
      ? String(Math.round(payload.totalLandRecords))
      : '';

  // Consent Date and Approval Date are the same on West Bengal AgriStack forms when no separate Approval Date exists
  const rawConsentDate = asCleanString(payload.consentDate);
  const rawApprovalDate = asCleanString(payload.approvalDate);
  const consentDate = rawConsentDate || rawApprovalDate;
  const approvalDate = rawApprovalDate || rawConsentDate;

  // Backfill state / district / subDistrict from land rows when the residential block only contains local street/village text
  const landState = landRecords.find((r) => r.state)?.state ?? '';
  const landDistrict = landRecords.find((r) => r.district)?.district ?? '';
  const landSubDistrict = landRecords.find((r) => r.subDistrict)?.subDistrict ?? '';
  const landVillage = landRecords.find((r) => r.village)?.village ?? '';

  const addressEnglish = cleanAddressText(asCleanString(payload.addressEnglish));
  const addressLocal = cleanAddressText(asCleanString(payload.addressLocal));
  const village = asCleanString(payload.village);
  const subDistrict = asCleanString(payload.subDistrict) || landSubDistrict;
  const district = asCleanString(payload.district) || landDistrict;
  const state = asCleanString(payload.state) || landState;

  const explicitAreaClassification = asCleanString(payload.areaClassification);
  let areaClassification = explicitAreaClassification;
  if (/^rural$/i.test(areaClassification)) {
    areaClassification = 'Rural';
  } else if (/^urban$/i.test(areaClassification)) {
    areaClassification = 'Urban';
  } else if (!areaClassification) {
    const locationBlob = [
      addressEnglish,
      addressLocal,
      village,
      landVillage,
      subDistrict,
      district,
    ]
      .filter(Boolean)
      .join(' ');
    if (
      /\b(urban|municipality|municipal|corporation|ward\s*no\.?|town|nagar\s*nigam|paurasabha)\b|পৌরসভা|নগর/i.test(
        locationBlob,
      )
    ) {
      areaClassification = 'Urban';
    } else if (
      locationBlob.trim() ||
      landRecords.length > 0 ||
      asCleanString(payload.farmerType)
    ) {
      areaClassification = 'Rural';
    }
  }

  const fields: Record<string, string> = {
    enrollmentNumber,
    farmerId,
    registrationDate: asCleanString(payload.registrationDate),
    approvalDate,
    farmerNameEnglish: asCleanString(payload.farmerNameEnglish),
    farmerNameLocal: asCleanString(payload.farmerNameLocal),
    gender: normalizeGender(asCleanString(payload.gender)),
    dateOfBirth,
    age,
    casteCategory: asCleanString(payload.casteCategory),
    identifierNameEnglish: asCleanString(payload.identifierNameEnglish),
    identifierNameLocal: asCleanString(payload.identifierNameLocal),
    mobileNumber: asCleanString(payload.mobileNumber),
    emailAddress: asCleanString(payload.emailAddress) || asCleanString(payload.email),
    farmerType: asCleanString(payload.farmerType),
    occupation: asCleanString(payload.occupation),
    addressEnglish,
    addressLocal,
    careOfName: asCleanString(payload.careOfName),
    village,
    postOffice: asCleanString(payload.postOffice),
    policeStation: asCleanString(payload.policeStation),
    subDistrict,
    district,
    state,
    pinCode: asCleanString(payload.pinCode),
    areaClassification,
    totalLandArea: asCleanString(payload.totalLandArea),
    totalLandAreaUnit: asCleanString(payload.totalLandAreaUnit),
    totalLandRecordsText: statedTotalRecords,
    consentDate,
    consentText: asCleanString(payload.consentTextSummary),
    farmerNameOnConsent: asCleanString(payload.farmerNameEnglish),
  };

  const fieldMeta: Record<string, FieldMetadata> = {};
  for (const [key, value] of Object.entries(fields)) {
    const present = value.trim().length > 0;
    const isInferredArea = key === 'areaClassification' && present && !explicitAreaClassification;
    fieldMeta[key] = {
      confidence: isInferredArea ? 0.78 : present ? 0.94 : 0,
      level: isInferredArea ? 'medium' : present ? 'high' : 'missing',
      method: present ? 'pdf-text' : 'manual',
      sourcePage: present ? 1 : null,
      userCorrected: false,
    };
  }

  const pageCount =
    typeof payload.pageCount === 'number' && payload.pageCount > 0
      ? Math.round(payload.pageCount)
      : 1;
  const summaryText =
    asCleanString(payload.extractedSummaryText) ||
    [
      enrollmentNumber ? `Enrollment Number: ${enrollmentNumber}` : '',
      farmerId ? `Farmer ID: ${farmerId}` : '',
      fields.farmerNameEnglish ? `Name: ${fields.farmerNameEnglish}` : '',
      fields.farmerNameLocal ? `Local Name: ${fields.farmerNameLocal}` : '',
      fields.addressEnglish ? `Address: ${fields.addressEnglish}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const pages: PageExtractionResult[] = [
    {
      pageNumber: 1,
      width: 595,
      height: 842,
      rawText: summaryText,
      lines: summaryText
        .split(/\r?\n/)
        .filter(Boolean)
        .map((t, i) => ({text: t, x: 0, y: i * 16, width: 500, height: 12})),
      method: 'pdf-text',
      sections: ['registration-personal', 'residential-land'],
      previewDataUrl,
    },
  ];

  const record = buildFarmerRecordFromExtraction(
    recordId,
    fileName,
    pages,
    fields,
    fieldMeta,
    landRecords,
    photographDataUrl,
  );
  record.sourcePageCount = pageCount;

  // Aadhaar is never auto-populated on extraction unless explicitly entered by the user;
  // if the source document contained an Aadhaar string, preserve it only when non-empty and
  // keep template.includeAadhaarOnFront=false by default.
  const optionalAadhaar = asCleanString(payload.aadhaarOptional);
  if (optionalAadhaar) {
    record.aadhaarOptional = optionalAadhaar;
  }

  return record;
}
