import type {ValidationWarning} from '../../types/extraction';
import type {FarmerRecord} from '../../types/farmer';
import {parseDateStrict} from './normalizer';

export function validateFarmerRecord(record: FarmerRecord): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];

  if (!record.farmerNameEnglish.trim()) {
    warnings.push({
      id: 'missing-name-en',
      field: 'farmerNameEnglish',
      severity: 'error',
      message: 'Farmer Name (English) is required for the front side of the card.',
      sourcePage: record.fieldMeta.farmerNameEnglish?.sourcePage ?? null,
    });
  }

  if (!record.gender.trim()) {
    warnings.push({
      id: 'missing-gender',
      field: 'gender',
      severity: 'warning',
      message: 'Gender was not detected. Enter manually if present on the source document.',
      sourcePage: record.fieldMeta.gender?.sourcePage ?? null,
    });
  }

  if (!record.dateOfBirth.trim()) {
    warnings.push({
      id: 'missing-dob',
      field: 'dateOfBirth',
      severity: 'warning',
      message: 'Date of Birth is missing. Verify against page 1 of the registration PDF.',
      sourcePage: record.fieldMeta.dateOfBirth?.sourcePage ?? null,
    });
  } else if (!parseDateStrict(record.dateOfBirth)) {
    warnings.push({
      id: 'invalid-dob',
      field: 'dateOfBirth',
      severity: 'warning',
      message: 'Date of Birth format could not be parsed cleanly (expected DD/MM/YYYY or YYYY-MM-DD).',
      sourcePage: record.fieldMeta.dateOfBirth?.sourcePage ?? null,
    });
  }

  if (!record.farmerId.trim()) {
    warnings.push({
      id: 'missing-farmer-id',
      field: 'farmerId',
      severity: 'info',
      message:
        'Farmer ID is not present in the source document (or marked as blank/dash). It has been left empty rather than fabricated.',
      sourcePage: record.fieldMeta.farmerId?.sourcePage ?? null,
    });
  }

  if (
    record.farmerId.trim() &&
    record.enrollmentNumber.trim() &&
    record.farmerId.trim() === record.enrollmentNumber.trim()
  ) {
    warnings.push({
      id: 'id-equals-enrollment',
      field: 'farmerId',
      severity: 'error',
      message:
        'Farmer ID matches Enrollment Number. Verify both numbers carefully so Enrollment Number is not printed as Farmer ID.',
    });
  }

  if (record.pinCode.trim() && !/^\d{6}$/.test(record.pinCode.trim())) {
    warnings.push({
      id: 'invalid-pin',
      field: 'pinCode',
      severity: 'warning',
      message: 'PIN Code should be a 6-digit Indian postal code.',
      sourcePage: record.fieldMeta.pinCode?.sourcePage ?? null,
    });
  }

  if (record.mobileNumber.trim()) {
    const digits = record.mobileNumber.replace(/\D/g, '');
    if (digits.length !== 10 && digits.length !== 12) {
      warnings.push({
        id: 'invalid-mobile',
        field: 'mobileNumber',
        severity: 'warning',
        message: 'Mobile number does not appear to be a standard 10-digit number.',
        sourcePage: record.fieldMeta.mobileNumber?.sourcePage ?? null,
      });
    }
  }

  if (!record.photographDataUrl) {
    warnings.push({
      id: 'missing-photo',
      field: 'photographDataUrl',
      severity: 'warning',
      message: 'No farmer photograph was extracted automatically. Upload or crop a photo before printing.',
    });
  }

  // Flag low-confidence extracted fields that have not been user-verified
  for (const [field, meta] of Object.entries(record.fieldMeta)) {
    if (!meta.userCorrected && meta.level === 'low') {
      warnings.push({
        id: `low-conf-${field}`,
        field,
        severity: 'warning',
        message: `Low extraction confidence for "${field}". Please verify against page ${meta.sourcePage ?? 'source'}.`,
        sourcePage: meta.sourcePage,
      });
    }
  }

  // Compare numeric sum of land rows against stated totalLandArea when both exist
  if (record.landRecords.length > 0 && record.totalLandArea.trim()) {
    const stated = Number(record.totalLandArea);
    const computed = record.landRecords.reduce((acc, row) => {
      const n = Number(row.area);
      return Number.isFinite(n) ? acc + n : acc;
    }, 0);
    if (Number.isFinite(stated) && computed > 0 && Math.abs(stated - computed) > 0.05) {
      warnings.push({
        id: 'land-area-mismatch',
        field: 'totalLandArea',
        severity: 'info',
        message: `Sum of extracted land rows (${computed.toFixed(3)}) differs from stated total (${stated}). Check units or missing rows.`,
      });
    }
  }

  return warnings;
}

/**
 * Recalculates land-record count strictly from rows actually present.
 */
export function recalculateLandCount(record: FarmerRecord): number | null {
  return record.landRecords.length > 0 ? record.landRecords.length : null;
}

export function buildFarmerRecordFromExtraction(
  id: string,
  sourceFileName: string,
  pages: FarmerRecord['pages'],
  fields: Record<string, string>,
  fieldMeta: FarmerRecord['fieldMeta'],
  landRecords: FarmerRecord['landRecords'],
  photographDataUrl: string | null,
): FarmerRecord {
  const statedCount = fields.totalLandRecordsText ? Number(fields.totalLandRecordsText) : null;
  const totalLandRecords =
    landRecords.length > 0
      ? landRecords.length
      : statedCount !== null && Number.isFinite(statedCount)
        ? statedCount
        : null;

  const record: FarmerRecord = {
    id,
    createdAt: new Date().toISOString(),
    enrollmentNumber: fields.enrollmentNumber ?? '',
    farmerId: fields.farmerId ?? '',
    registrationDate: fields.registrationDate ?? '',
    approvalDate: fields.approvalDate ?? '',
    sourceFileName,
    sourcePageCount: pages.length,
    farmerNameEnglish: fields.farmerNameEnglish ?? '',
    farmerNameLocal: fields.farmerNameLocal ?? '',
    gender: fields.gender ?? '',
    dateOfBirth: fields.dateOfBirth ?? '',
    age: fields.age ?? '',
    casteCategory: fields.casteCategory ?? '',
    identifierNameEnglish: fields.identifierNameEnglish ?? '',
    identifierNameLocal: fields.identifierNameLocal ?? '',
    photographDataUrl,
    photoCrop: {zoom: 1, offsetX: 0, offsetY: 0},
    aadhaarOptional: '',
    mobileNumber: fields.mobileNumber ?? '',
    emailAddress: fields.emailAddress ?? '',
    addressEnglish: fields.addressEnglish ?? '',
    addressLocal: fields.addressLocal ?? '',
    careOfName: fields.careOfName ?? '',
    village: fields.village ?? '',
    postOffice: fields.postOffice ?? '',
    policeStation: fields.policeStation ?? '',
    subDistrict: fields.subDistrict ?? '',
    district: fields.district ?? '',
    state: fields.state ?? '',
    pinCode: fields.pinCode ?? '',
    areaClassification: fields.areaClassification ?? '',
    farmerType: fields.farmerType ?? '',
    occupation: fields.occupation ?? '',
    landRecords,
    totalLandArea: fields.totalLandArea ?? '',
    totalLandAreaUnit: fields.totalLandAreaUnit ?? '',
    totalLandRecords,
    consentText: fields.consentText ?? '',
    consentDate: fields.consentDate ?? '',
    farmerNameOnConsent: fields.farmerNameOnConsent ?? '',
    fieldMeta,
    warnings: [],
    pages,
    verifiedByUser: false,
  };

  record.warnings = validateFarmerRecord(record);
  return record;
}
