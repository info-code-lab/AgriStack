import type {PageExtractionResult} from '../../types/extraction';
import type {LandRecord} from '../../types/land-record';
import {createEmptyLandRecord} from '../../types/land-record';
import {cleanExtractedValue, normalizeTextLine} from './normalizer';

interface ColumnMapping {
  state?: number;
  district?: number;
  subDistrict?: number;
  village?: number;
  surveyOrRecordNumber?: number;
  subSurveyNumber?: number;
  khataNumber?: number;
  khasraNumber?: number;
  area?: number;
  areaUnit?: number;
  ownerName?: number;
  identifierName?: number;
  identifierType?: number;
  ownerType?: number;
}

const HEADER_KEYWORDS: Array<{key: keyof ColumnMapping; regex: RegExp}> = [
  {key: 'subSurveyNumber', regex: /sub[\s-]*survey|sub[\s-]*plot|sub[\s-]*dag/i},
  {key: 'surveyOrRecordNumber', regex: /survey|record\s*no|plot\s*no|dag\s*no/i},
  {key: 'khataNumber', regex: /khata|khatian/i},
  {key: 'khasraNumber', regex: /khasra/i},
  {key: 'subDistrict', regex: /sub[\s-]*district|block|tehsil|taluka/i},
  {key: 'district', regex: /\bdistrict\b/i},
  {key: 'state', regex: /\bstate\b/i},
  {key: 'village', regex: /village|mouza/i},
  {key: 'areaUnit', regex: /\bunit\b|area\s*unit/i},
  {key: 'area', regex: /\barea\b|extent|hectare|acre|decimal/i},
  {key: 'identifierType', regex: /identifier\s*type|relation\s*type/i},
  {key: 'identifierName', regex: /identifier\s*name|father|guardian/i},
  {key: 'ownerType', regex: /owner\s*type|ownership\s*type/i},
  {key: 'ownerName', regex: /owner\s*name|pattadar|raiyat/i},
];

function splitRowCells(line: string): string[] {
  if (line.includes('|')) {
    return line
      .split('|')
      .map((c) => normalizeTextLine(c))
      .filter((c) => c.length > 0);
  }
  if (line.includes('\t')) {
    return line
      .split('\t')
      .map((c) => normalizeTextLine(c))
      .filter((c) => c.length > 0);
  }
  // Multi-space separated tabular rows from PDF text geometry
  return line
    .split(/\s{2,}/)
    .map((c) => normalizeTextLine(c))
    .filter((c) => c.length > 0);
}

function detectHeaderRow(cells: string[]): ColumnMapping | null {
  if (cells.length < 3) return null;
  const mapping: ColumnMapping = {};
  let matchCount = 0;

  cells.forEach((cell, idx) => {
    for (const kw of HEADER_KEYWORDS) {
      if (kw.regex.test(cell) && mapping[kw.key] === undefined) {
        mapping[kw.key] = idx;
        matchCount += 1;
        break;
      }
    }
  });

  return matchCount >= 3 ? mapping : null;
}

function parseAreaCell(raw: string): {area: string; unit: string} {
  const cleaned = cleanExtractedValue(raw);
  if (!cleaned) return {area: '', unit: ''};
  const m = cleaned.match(/^([\d.,]+)\s*([a-zA-Z.\s\u0980-\u09FF]+)?$/);
  if (m) {
    return {area: m[1].replace(/,/g, ''), unit: (m[2] ?? '').trim()};
  }
  return {area: cleaned, unit: ''};
}

function isSummaryOrFooterLine(line: string): boolean {
  return /^(total\s*land|number\s*of\s*lands|page\s*\d+|note:|consent|declaration|signature)/i.test(
    line.trim(),
  );
}

/**
 * Extracts land ownership rows across pages without losing or merging rows.
 * Supports both delimited/multi-space table rows and structured key-value blocks.
 */
export function extractLandRecordsFromPages(pages: PageExtractionResult[]): LandRecord[] {
  const records: LandRecord[] = [];
  let activeHeader: ColumnMapping | null = null;
  let counter = 1;

  for (const page of pages) {
    const rawLines =
      page.lines.length > 0
        ? page.lines.map((l) => l.text)
        : page.rawText.split(/\r?\n/);

    // Pass 1: Tabular rows (header-driven across multi-page tables)
    for (let i = 0; i < rawLines.length; i++) {
      const rawLine = rawLines[i].trim();
      if (!rawLine) continue;
      if (isSummaryOrFooterLine(rawLine)) {
        activeHeader = null;
        continue;
      }

      const cells = splitRowCells(rawLine);
      const maybeHeader = detectHeaderRow(cells);
      if (maybeHeader) {
        activeHeader = maybeHeader;
        continue;
      }

      if (activeHeader && cells.length >= 3) {
        // Skip serial-number-only offset if first column is "1", "2", etc. and header didn't include S.No
        const hasLeadingIndex =
          /^\d{1,3}\.?$/.test(cells[0]) &&
          Object.values(activeHeader).every((idx) => idx !== 0 || cells.length > Object.keys(activeHeader!).length);
        const offset = hasLeadingIndex ? 1 : 0;
        const getCell = (colIdx: number | undefined): string => {
          if (colIdx === undefined) return '';
          return cleanExtractedValue(cells[colIdx + offset] ?? '');
        };

        const row = createEmptyLandRecord(`land-${page.pageNumber}-${counter}`, page.pageNumber);
        row.state = getCell(activeHeader.state);
        row.district = getCell(activeHeader.district);
        row.subDistrict = getCell(activeHeader.subDistrict);
        row.village = getCell(activeHeader.village);
        row.surveyOrRecordNumber = getCell(activeHeader.surveyOrRecordNumber);
        row.subSurveyNumber = getCell(activeHeader.subSurveyNumber);
        row.khataNumber = getCell(activeHeader.khataNumber);
        row.khasraNumber = getCell(activeHeader.khasraNumber);

        const rawArea = getCell(activeHeader.area);
        const parsedArea = parseAreaCell(rawArea);
        row.area = parsedArea.area;
        row.areaUnit = getCell(activeHeader.areaUnit) || parsedArea.unit;

        row.ownerName = getCell(activeHeader.ownerName);
        row.identifierName = getCell(activeHeader.identifierName);
        row.identifierType = getCell(activeHeader.identifierType);
        row.ownerType = getCell(activeHeader.ownerType);

        // Ensure the row contains meaningful land data before adding
        const hasSignal = Boolean(
          row.surveyOrRecordNumber ||
            row.khataNumber ||
            row.khasraNumber ||
            row.area ||
            row.village,
        );

        if (hasSignal) {
          records.push(row);
          counter += 1;
        }
      }
    }

    // Pass 2: Key-value block fallback for pages where each land record is printed vertically
    if (
      page.sections.includes('land-table') &&
      records.filter((r) => r.sourcePage === page.pageNumber).length === 0
    ) {
      let current: LandRecord | null = null;
      let inLandSection = false;
      const flush = () => {
        if (
          current &&
          (current.surveyOrRecordNumber ||
            current.khataNumber ||
            current.khasraNumber ||
            (current.area && /\d/.test(current.area)))
        ) {
          records.push(current);
          counter += 1;
        }
        current = null;
      };

      for (const rawLine of rawLines) {
        const line = normalizeTextLine(rawLine);
        if (!line) continue;
        if (/land\s*(ownership|details|records?|holdings?)/i.test(line)) {
          inLandSection = true;
          continue;
        }
        if (/^(?:total\s*land|number\s*of\s*lands|consent|declaration)/i.test(line)) {
          flush();
          inLandSection = false;
          continue;
        }
        if (!inLandSection) continue;

        if (/^(?:land\s*record|parcel|plot)\s*#?\s*\d+/i.test(line)) {
          flush();
          current = createEmptyLandRecord(`land-${page.pageNumber}-${counter}`, page.pageNumber);
          continue;
        }

        const kv = line.match(/^([^:]+):\s*(.+)$/);
        if (!kv) continue;
        const key = kv[1].trim().toLowerCase();
        const val = cleanExtractedValue(kv[2]);
        if (!val) continue;
        if (/classification|area\s*type|residential/i.test(key)) continue;

        if (
          !current &&
          /(survey|khata|khasra|khatian|plot|dag|village|mouza)/.test(key)
        ) {
          current = createEmptyLandRecord(`land-${page.pageNumber}-${counter}`, page.pageNumber);
        }
        if (!current) continue;

        if (/sub[\s-]*survey|sub[\s-]*plot/.test(key)) current.subSurveyNumber = val;
        else if (/survey|record\s*no|plot\s*no|dag/.test(key)) {
          if (current.surveyOrRecordNumber) {
            flush();
            current = createEmptyLandRecord(`land-${page.pageNumber}-${counter}`, page.pageNumber);
          }
          current.surveyOrRecordNumber = val;
        } else if (/khata|khatian/.test(key)) current.khataNumber = val;
        else if (/khasra/.test(key)) current.khasraNumber = val;
        else if (/sub[\s-]*district|block|tehsil/.test(key)) current.subDistrict = val;
        else if (/^district$/.test(key)) current.district = val;
        else if (/^state$/.test(key)) current.state = val;
        else if (/village|mouza/.test(key)) current.village = val;
        else if (/area\s*unit|unit/.test(key)) current.areaUnit = val;
        else if (/^(?:land\s*)?area$|^extent$/.test(key)) {
          const parsed = parseAreaCell(val);
          current.area = parsed.area;
          if (parsed.unit && !current.areaUnit) current.areaUnit = parsed.unit;
        } else if (/owner\s*name/.test(key)) current.ownerName = val;
        else if (/identifier\s*type/.test(key)) current.identifierType = val;
        else if (/identifier\s*name/.test(key)) current.identifierName = val;
        else if (/owner\s*type/.test(key)) current.ownerType = val;
      }
      flush();
    }
  }

  return records;
}
