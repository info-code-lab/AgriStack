import type {
  ConfidenceLevel,
  ExtractionMethod,
  FieldMetadata,
  PageExtractionResult,
} from '../../types/extraction';
import {
  calculateAgeFromDob,
  cleanExtractedValue,
  containsBengaliScript,
  normalizeGender,
  normalizeTextLine,
  splitBilingualValue,
} from './normalizer';

export interface ExtractedFieldHit {
  value: string;
  sourcePage: number | null;
  confidence: number;
  method: ExtractionMethod;
}

export interface ExtractedFieldsBundle {
  fields: Record<string, string>;
  fieldMeta: Record<string, FieldMetadata>;
}

interface LabelRule {
  field: string;
  patterns: RegExp[];
  /** Optional validator to ensure value matches expected shape */
  valueFilter?: (val: string) => boolean;
  /** Prefer pages with one of these sections if available */
  preferredSections?: string[];
  /** Reject values that look like another label */
  disallowSameAsField?: string;
}

const KNOWN_LABEL_PREFIX =
  /^(enrollment|enrolment|farmer\s*id|farmer\s*name|name\s*of\s*farmer|gender|sex|date\s*of\s*birth|dob|age|caste|category|father|mother|husband|identifier|mobile|phone|email|address|care\s*of|village|post\s*office|police\s*station|sub[\s-]*district|block|tehsil|taluka|district|state|pin\s*code|pincode|area\s*type|area\s*classification|farmer\s*type|occupation|total\s*land|number\s*of\s*lands|registration\s*date|approval\s*date|consent\s*date|date\s*:)/i;

const LABEL_RULES: LabelRule[] = [
  {
    field: 'enrollmentNumber',
    patterns: [
      /(?:farmer\s*)?enrol?l?ment\s*(?:number|no\.?|id)\s*[:\-–]?\s*(.+)?/i,
      /enrolment\s*#\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'farmerId',
    patterns: [
      /(?:^|\b)farmer\s*id(?:\s*(?:number|no\.?))?\s*[:\-–]?\s*(.+)?/i,
      /(?:^|\b)agristack\s*farmer\s*id\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
    // Strictly prevent capturing "Farmer ID" header titles or enrollment labels
    valueFilter: (v) =>
      !/^(registration|card|studio|details|application|enrollment|enrolment)/i.test(v) &&
      /[a-z0-9]/i.test(v),
  },
  {
    field: 'registrationDate',
    patterns: [
      /(?:registration|enrol?l?ment|submission|application)\s*date\s*[:\-–]?\s*(.+)?/i,
      /date\s*of\s*registration\s*[:\-–]?\s*(.+)?/i,
    ],
  },
  {
    field: 'approvalDate',
    patterns: [
      /(?:approval|approved|verification)\s*date\s*[:\-–]?\s*(.+)?/i,
      /date\s*of\s*approval\s*[:\-–]?\s*(.+)?/i,
    ],
  },
  {
    field: 'farmerNameEnglish',
    patterns: [
      /farmer\s*name\s*\(?(?:in\s*)?english\)?\s*[:\-–]?\s*(.+)?/i,
      /name\s*of\s*(?:the\s*)?farmer\s*[:\-–]?\s*(.+)?/i,
      /^farmer\s*name\s*[:\-–]?\s*(.+)?/i,
      /^full\s*name\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
    valueFilter: (v) => v.length >= 2 && !/^(details|registration|id|photo|photograph)$/i.test(v),
  },
  {
    field: 'farmerNameLocal',
    patterns: [
      /farmer\s*name\s*\(?(?:in\s*)?(?:local|regional|bengali|vernacular)\s*(?:language)?\)?\s*[:\-–]?\s*(.+)?/i,
      /কৃষকের\s*নাম\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'gender',
    patterns: [/(?:^|\b)(?:gender|sex)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'dateOfBirth',
    patterns: [
      /(?:^|\b)(?:date\s*of\s*birth|d\.?o\.?b\.?)\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
    valueFilter: (v) => /\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/.test(v),
  },
  {
    field: 'age',
    patterns: [/(?:^|\b)age(?:\s*\(in\s*years\))?\s*[:\-–]?\s*(\d{1,3})\b/i],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'casteCategory',
    patterns: [
      /(?:^|\b)(?:caste\s*category|social\s*category|caste)\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'identifierNameEnglish',
    patterns: [
      /(?:identifier\s*name|father(?:'s)?\s*\/?\s*(?:mother(?:'s)?|husband(?:'s)?)?\s*name|guardian\s*name)\s*(?:\(english\))?\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'identifierNameLocal',
    patterns: [
      /(?:identifier\s*name|father(?:'s)?\s*name)\s*\(?(?:local|bengali|regional)\s*(?:language)?\)?\s*[:\-–]?\s*(.+)?/i,
      /(?:পিতার|স্বামীর|অভিভাবকের)\s*নাম\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['registration-personal'],
  },
  {
    field: 'mobileNumber',
    patterns: [
      /(?:^|\b)(?:mobile\s*(?:number|no\.?)|phone\s*(?:number|no\.?)|contact\s*(?:number|no\.?))\s*[:\-–]?\s*(.+)?/i,
    ],
    valueFilter: (v) => /\d{6,}/.test(v.replace(/\D/g, '')),
  },
  {
    field: 'emailAddress',
    patterns: [/(?:^|\b)(?:email\s*(?:address|id)?|e-mail)\s*[:\-–]?\s*(.+)?/i],
    valueFilter: (v) => /@/.test(v),
  },
  {
    field: 'addressEnglish',
    patterns: [
      /(?:residential\s*)?address\s*\(?(?:in\s*)?english\)?\s*[:\-–]?\s*(.+)?/i,
      /^(?:residential\s*|permanent\s*)?address\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['residential-land'],
  },
  {
    field: 'addressLocal',
    patterns: [
      /(?:residential\s*)?address\s*\(?(?:in\s*)?(?:local|bengali|regional)\s*(?:language)?\)?\s*[:\-–]?\s*(.+)?/i,
      /ঠিকানা\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['residential-land'],
  },
  {
    field: 'careOfName',
    patterns: [/(?:^|\b)(?:care\s*of|c\/o)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'village',
    patterns: [/(?:^|\b)(?:village|mouza|town\s*\/?\s*village)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'postOffice',
    patterns: [/(?:^|\b)(?:post\s*office|p\.?o\.?)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'policeStation',
    patterns: [/(?:^|\b)(?:police\s*station|p\.?s\.?)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'subDistrict',
    patterns: [
      /(?:^|\b)(?:sub[\s-]*district|block|tehsil|taluka|mandal)\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['residential-land'],
  },
  {
    field: 'district',
    patterns: [/(?:^|\b)district\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'state',
    patterns: [/(?:^|\b)state\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
  },
  {
    field: 'pinCode',
    patterns: [/(?:^|\b)(?:pin\s*code|pincode|postal\s*code|zip)\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['residential-land'],
    valueFilter: (v) => /^\d{6}$/.test(v.replace(/\s+/g, '')),
  },
  {
    field: 'areaClassification',
    patterns: [
      /(?:^|\b)(?:area\s*classification|area\s*type|rural\s*\/?\s*urban)\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['residential-land', 'registration-personal'],
  },
  {
    field: 'farmerType',
    patterns: [/(?:^|\b)(?:farmer\s*type|farmer\s*category)\s*[:\-–]?\s*(.+)?/i],
  },
  {
    field: 'occupation',
    patterns: [/(?:^|\b)(?:primary\s*)?occupation\s*[:\-–]?\s*(.+)?/i],
  },
  {
    field: 'totalLandArea',
    patterns: [
      /total\s*land\s*area(?:\s*owned)?\s*[:\-–]?\s*(.+)?/i,
      /total\s*area\s*owned\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['land-summary'],
  },
  {
    field: 'totalLandRecordsText',
    patterns: [
      /(?:total\s*)?(?:number|no\.?)\s*of\s*lands?\s*(?:owned|records?)?\s*[:\-–]?\s*(\d+)/i,
      /total\s*land\s*records?\s*[:\-–]?\s*(\d+)/i,
    ],
    preferredSections: ['land-summary'],
  },
  {
    field: 'consentDate',
    patterns: [/(?:consent|declaration)\s*date\s*[:\-–]?\s*(.+)?/i],
    preferredSections: ['consent'],
  },
  {
    field: 'farmerNameOnConsent',
    patterns: [
      /(?:farmer\s*name\s*on\s*consent|signed\s*by|declarant\s*name|name\s*of\s*declarant)\s*[:\-–]?\s*(.+)?/i,
    ],
    preferredSections: ['consent'],
  },
];

export function scoreToLevel(confidence: number, hasValue: boolean): ConfidenceLevel {
  if (!hasValue) return 'missing';
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.55) return 'medium';
  return 'low';
}

function buildPageLines(page: PageExtractionResult): string[] {
  if (page.lines.length > 0) {
    return page.lines.map((l) => normalizeTextLine(l.text)).filter(Boolean);
  }
  return page.rawText
    .split(/\r?\n/)
    .map((l) => normalizeTextLine(l))
    .filter(Boolean);
}

function stripTrailingNextLabel(rawValue: string): string {
  // Handle two-column PDF rows where two "Label: Value" pairs land on one visual line
  const secondLabelMatch = rawValue.match(
    /\s{2,}(?:farmer\s*id|enrol?l?ment|gender|sex|date\s*of\s*birth|dob|age|caste|mobile|email|pin\s*code|state|district|sub[\s-]*district|village|post\s*office|police\s*station|farmer\s*type|occupation)\b/i,
  );
  if (secondLabelMatch && secondLabelMatch.index !== undefined) {
    return rawValue.slice(0, secondLabelMatch.index).trim();
  }
  return rawValue.trim();
}

function extractRuleFromPages(
  rule: LabelRule,
  pages: PageExtractionResult[],
): ExtractedFieldHit | null {
  // Sort pages so preferred section pages are searched first while preserving page order
  const orderedPages = [...pages].sort((a, b) => {
    const aPref = rule.preferredSections?.some((s) => a.sections.includes(s as never)) ? 0 : 1;
    const bPref = rule.preferredSections?.some((s) => b.sections.includes(s as never)) ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    return a.pageNumber - b.pageNumber;
  });

  for (const page of orderedPages) {
    const lines = buildPageLines(page);
    const baseConf =
      page.method === 'pdf-text'
        ? 0.92
        : Math.max(0.45, Math.min(0.88, (page.ocrConfidence ?? 68) / 100));

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const pattern of rule.patterns) {
        const match = line.match(pattern);
        if (!match) continue;

        let candidate = match[1] ? stripTrailingNextLabel(match[1]) : '';
        let confidence = baseConf;

        // If value is on the next line (common in label-above-value PDF forms)
        if (!candidate && i + 1 < lines.length) {
          const nextLine = lines[i + 1];
          if (!KNOWN_LABEL_PREFIX.test(nextLine)) {
            candidate = nextLine;
            confidence = Math.max(0.5, baseConf - 0.12);
          }
        }

        const cleaned = cleanExtractedValue(candidate);
        if (!cleaned) {
          // Label explicitly found with a dash/blank -> do NOT keep scanning into unrelated lines
          return {
            value: '',
            sourcePage: page.pageNumber,
            confidence: 0,
            method: page.method,
          };
        }

        if (rule.valueFilter && !rule.valueFilter(cleaned)) {
          continue;
        }

        return {
          value: cleaned,
          sourcePage: page.pageNumber,
          confidence,
          method: page.method,
        };
      }
    }
  }

  return null;
}

function parseAreaAndUnit(raw: string): {area: string; unit: string} {
  const cleaned = cleanExtractedValue(raw);
  if (!cleaned) return {area: '', unit: ''};
  const match = cleaned.match(/^([\d.,]+)\s*([a-zA-Z.\s\u0980-\u09FF]+)?$/);
  if (match) {
    return {
      area: match[1].replace(/,/g, ''),
      unit: (match[2] ?? '').trim(),
    };
  }
  return {area: cleaned, unit: ''};
}

function extractConsentBlock(pages: PageExtractionResult[]): {
  consentText: string;
  consentDate: string;
  farmerNameOnConsent: string;
  sourcePage: number | null;
  method: ExtractionMethod;
  confidence: number;
} {
  const consentPage =
    pages.find((p) => p.sections.includes('consent')) ?? pages[pages.length - 1];
  if (!consentPage) {
    return {
      consentText: '',
      consentDate: '',
      farmerNameOnConsent: '',
      sourcePage: null,
      method: 'pdf-text',
      confidence: 0,
    };
  }

  const lines = buildPageLines(consentPage);
  const consentLines: string[] = [];
  let consentDate = '';
  let farmerNameOnConsent = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (
      /i\s+hereby|consent|declare|authorize|agristack|data\s+sharing|সম্মতি/i.test(line) &&
      line.length > 24
    ) {
      consentLines.push(line);
    }
    const dateMatch = line.match(/^(?:consent\s*)?date\s*[:\-–]\s*(.+)$/i);
    if (dateMatch && !consentDate) {
      consentDate = cleanExtractedValue(dateMatch[1]);
    }
    const nameMatch = line.match(
      /^(?:farmer\s*name|name\s*of\s*farmer|signed\s*by|signature)\s*[:\-–]\s*(.+)$/i,
    );
    if (nameMatch && !farmerNameOnConsent) {
      farmerNameOnConsent = cleanExtractedValue(nameMatch[1]);
    }
  }

  const baseConf =
    consentPage.method === 'pdf-text'
      ? 0.88
      : Math.max(0.45, Math.min(0.82, (consentPage.ocrConfidence ?? 65) / 100));

  return {
    consentText: consentLines.join(' ').trim(),
    consentDate,
    farmerNameOnConsent,
    sourcePage: consentLines.length > 0 || consentDate ? consentPage.pageNumber : null,
    method: consentPage.method,
    confidence: consentLines.length > 0 ? baseConf : 0,
  };
}

export function extractFieldsFromPages(
  pages: PageExtractionResult[],
  referenceDate: Date = new Date(),
): ExtractedFieldsBundle {
  const fields: Record<string, string> = {};
  const fieldMeta: Record<string, FieldMetadata> = {};

  for (const rule of LABEL_RULES) {
    const hit = extractRuleFromPages(rule, pages);
    if (hit) {
      fields[rule.field] = hit.value;
      fieldMeta[rule.field] = {
        confidence: hit.value ? hit.confidence : 0,
        level: scoreToLevel(hit.confidence, Boolean(hit.value)),
        method: hit.method,
        sourcePage: hit.sourcePage,
        userCorrected: false,
      };
    } else {
      fields[rule.field] = '';
      fieldMeta[rule.field] = {
        confidence: 0,
        level: 'missing',
        method: pages[0]?.method ?? 'pdf-text',
        sourcePage: null,
        userCorrected: false,
      };
    }
  }

  // Strictly guarantee Enrollment Number is NEVER copied into Farmer ID
  if (
    fields.farmerId &&
    fields.enrollmentNumber &&
    fields.farmerId.replace(/\s+/g, '') === fields.enrollmentNumber.replace(/\s+/g, '')
  ) {
    fields.farmerId = '';
    fieldMeta.farmerId = {
      confidence: 0,
      level: 'missing',
      method: fieldMeta.farmerId?.method ?? 'pdf-text',
      sourcePage: fieldMeta.farmerId?.sourcePage ?? null,
      userCorrected: false,
    };
  }

  // Handle bilingual splitting when English & Bengali appear on the same line
  if (fields.farmerNameEnglish && !fields.farmerNameLocal && containsBengaliScript(fields.farmerNameEnglish)) {
    const split = splitBilingualValue(fields.farmerNameEnglish);
    fields.farmerNameEnglish = split.english;
    fields.farmerNameLocal = split.local;
    if (split.local) {
      fieldMeta.farmerNameLocal = {...fieldMeta.farmerNameEnglish};
    }
  }

  if (fields.addressEnglish && !fields.addressLocal && containsBengaliScript(fields.addressEnglish)) {
    const split = splitBilingualValue(fields.addressEnglish);
    fields.addressEnglish = split.english;
    fields.addressLocal = split.local;
    if (split.local) {
      fieldMeta.addressLocal = {...fieldMeta.addressEnglish};
    }
  }

  // Normalize gender
  if (fields.gender) {
    fields.gender = normalizeGender(fields.gender);
  }

  // Parse total land area & unit cleanly
  if (fields.totalLandArea) {
    const parsed = parseAreaAndUnit(fields.totalLandArea);
    fields.totalLandArea = parsed.area;
    fields.totalLandAreaUnit = parsed.unit;
    fieldMeta.totalLandAreaUnit = {
      ...fieldMeta.totalLandArea,
      level: scoreToLevel(fieldMeta.totalLandArea.confidence, Boolean(parsed.unit)),
    };
  } else {
    fields.totalLandAreaUnit = '';
  }

  // Safe age calculation only if DOB is valid and age wasn't explicitly extracted
  if (!fields.age && fields.dateOfBirth) {
    const calcAge = calculateAgeFromDob(fields.dateOfBirth, referenceDate);
    if (calcAge) {
      fields.age = calcAge;
      fieldMeta.age = {
        confidence: 0.78,
        level: 'medium',
        method: fieldMeta.dateOfBirth?.method ?? 'pdf-text',
        sourcePage: fieldMeta.dateOfBirth?.sourcePage ?? null,
        userCorrected: false,
      };
    }
  }

  // Consent extraction fallback
  const consent = extractConsentBlock(pages);
  if (consent.consentText) {
    fields.consentText = consent.consentText;
    fieldMeta.consentText = {
      confidence: consent.confidence,
      level: scoreToLevel(consent.confidence, true),
      method: consent.method,
      sourcePage: consent.sourcePage,
      userCorrected: false,
    };
  } else {
    fields.consentText = '';
  }

  if (!fields.consentDate && consent.consentDate) {
    fields.consentDate = consent.consentDate;
    fieldMeta.consentDate = {
      confidence: consent.confidence,
      level: scoreToLevel(consent.confidence, true),
      method: consent.method,
      sourcePage: consent.sourcePage,
      userCorrected: false,
    };
  }

  if (!fields.farmerNameOnConsent && consent.farmerNameOnConsent) {
    fields.farmerNameOnConsent = consent.farmerNameOnConsent;
    fieldMeta.farmerNameOnConsent = {
      confidence: consent.confidence,
      level: scoreToLevel(consent.confidence, true),
      method: consent.method,
      sourcePage: consent.sourcePage,
      userCorrected: false,
    };
  }

  return {fields, fieldMeta};
}
