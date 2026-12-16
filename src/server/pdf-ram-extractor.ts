import {extractFieldsFromPages} from '../features/extraction/field-extractor';
import type {OnlineExtractionPayload} from '../features/extraction/online-normalizer';
import {classifyPageSections} from '../features/extraction/page-classifier';
import {extractLandRecordsFromPages} from '../features/extraction/table-extractor';
import type {PageExtractionResult, TextLineItem} from '../types/extraction';

export class PdfPasswordError extends Error {
  constructor(message = 'This PDF is password-protected. Please upload an unlocked PDF copy.') {
    super(message);
    this.name = 'PdfPasswordError';
  }
}

export class InvalidPdfError extends Error {
  constructor(message = 'The uploaded file is not a valid or readable PDF document.') {
    super(message);
    this.name = 'InvalidPdfError';
  }
}

export interface PageImagePlacement {
  leftRatio: number;
  topRatio: number;
  widthRatio: number;
  heightRatio: number;
}

export interface NormalizedPhotoBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface ServerRamPdfResult {
  pageCount: number;
  pages: PageExtractionResult[];
  combinedText: string;
  extractedPhotoDataUrl: string | null;
  firstPageImageDataUrl: string | null;
  firstPageImagePlacement: PageImagePlacement | null;
}

/**
 * Maps a 0-1000 normalized bounding box from PDF page coordinates into the
 * 0-1000 coordinate space of the embedded Page-1 raster image using its PDF placement ratios.
 */
export function mapPdfPagePhotoBoxToImageBox(
  photoBox: {ymin?: unknown; xmin?: unknown; ymax?: unknown; xmax?: unknown} | null | undefined,
  placement: PageImagePlacement | null | undefined,
): NormalizedPhotoBox | null {
  if (!photoBox) return null;
  const ymin = Number(photoBox.ymin ?? 0);
  const xmin = Number(photoBox.xmin ?? 0);
  const ymax = Number(photoBox.ymax ?? 0);
  const xmax = Number(photoBox.xmax ?? 0);

  if (
    !Number.isFinite(ymin) ||
    !Number.isFinite(xmin) ||
    !Number.isFinite(ymax) ||
    !Number.isFinite(xmax) ||
    ymax - ymin < 40 ||
    xmax - xmin < 35 ||
    ymax > 1000 ||
    xmax > 1000 ||
    ymin < 0 ||
    xmin < 0
  ) {
    return null;
  }

  if (
    !placement ||
    placement.widthRatio <= 0.05 ||
    placement.heightRatio <= 0.05
  ) {
    return {ymin, xmin, ymax, xmax};
  }

  const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
  const mapped: NormalizedPhotoBox = {
    xmin: clamp(((xmin / 1000 - placement.leftRatio) / placement.widthRatio) * 1000),
    ymin: clamp(((ymin / 1000 - placement.topRatio) / placement.heightRatio) * 1000),
    xmax: clamp(((xmax / 1000 - placement.leftRatio) / placement.widthRatio) * 1000),
    ymax: clamp(((ymax / 1000 - placement.topRatio) / placement.heightRatio) * 1000),
  };

  if (mapped.xmax - mapped.xmin < 35 || mapped.ymax - mapped.ymin < 40) {
    return null;
  }
  return mapped;
}

interface PdfJsTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

/**
 * Checks whether a raw byte buffer begins with a valid %PDF- header
 * (allowing up to 1024 leading bytes per PDF specification).
 */
export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i <= limit - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Parses JPEG SOF0/SOF1/SOF2 width and height directly from raw bytes in memory.
 */
function readJpegDimensions(buf: Uint8Array, start: number, end: number): {width: number; height: number} | null {
  let offset = start + 2; // skip FF D8
  while (offset + 4 < end) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < end && buf[offset] === 0xff) offset++;
    if (offset >= end) break;
    const marker = buf[offset++];
    // Standalone markers
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (offset + 2 > end) break;
    const segLen = (buf[offset] << 8) | buf[offset + 1];
    if (segLen < 2 || offset + segLen > end) break;

    // SOF0 (C0), SOF1 (C1), SOF2 (C2) contain image dimensions
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (offset + 7 <= end) {
        const height = (buf[offset + 3] << 8) | buf[offset + 4];
        const width = (buf[offset + 5] << 8) | buf[offset + 6];
        if (width > 0 && height > 0) {
          return {width, height};
        }
      }
      return null;
    }
    offset += segLen;
  }
  return null;
}

interface ScannedPdfJpeg {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Scans an in-memory PDF byte buffer for embedded JPEG streams (RAM-only).
 */
function scanEmbeddedJpegsFromPdfBytes(pdfBytes: Uint8Array, maxJpegs = 12): ScannedPdfJpeg[] {
  const results: ScannedPdfJpeg[] = [];
  const maxScanBytes = Math.min(pdfBytes.length, 10 * 1024 * 1024);

  let i = 0;
  while (i < maxScanBytes - 4 && results.length < maxJpegs) {
    if (pdfBytes[i] === 0xff && pdfBytes[i + 1] === 0xd8 && pdfBytes[i + 2] === 0xff) {
      const searchEnd = Math.min(maxScanBytes, i + 2_000_000);
      let eoi = -1;
      for (let j = i + 3; j < searchEnd - 1; j++) {
        if (pdfBytes[j] === 0xff && pdfBytes[j + 1] === 0xd9) {
          eoi = j + 2;
          break;
        }
      }
      if (eoi > i + 1024) {
        const dims = readJpegDimensions(pdfBytes, i, eoi);
        if (dims) {
          results.push({
            bytes: pdfBytes.slice(i, eoi),
            width: dims.width,
            height: dims.height,
          });
        }
        i = eoi;
        continue;
      }
    }
    i++;
  }
  return results;
}

/**
 * Scans an in-memory PDF byte buffer ONCE and returns either a portrait photo JPEG
 * or the first full-page raster JPEG (RAM-only; zero disk writes).
 */
export function extractJpegAssetsFromPdfBytes(pdfBytes: Uint8Array): {
  extractedPhotoDataUrl: string | null;
  firstPageImage: {dataUrl: string; width: number; height: number} | null;
} {
  const jpegs = scanEmbeddedJpegsFromPdfBytes(pdfBytes, 24);
  let bestCandidate: {bytes: Uint8Array; score: number} | null = null;
  let firstFullPage: ScannedPdfJpeg | null = null;

  for (const jpg of jpegs) {
    const {width, height} = jpg;
    if (!firstFullPage && width >= 500 && height >= 400) {
      firstFullPage = jpg;
    }
    const aspect = width / height;
    const isPortraitSized =
      width >= 70 &&
      height >= 85 &&
      width <= 1200 &&
      height <= 1500 &&
      aspect >= 0.55 &&
      aspect <= 1.2;

    if (isPortraitSized) {
      const area = width * height;
      const aspectPenalty = Math.abs(aspect - 0.8);
      const score = area / (1 + aspectPenalty * 4);
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = {bytes: jpg.bytes, score};
      }
    }
  }

  if (bestCandidate) {
    const base64 = Buffer.from(bestCandidate.bytes).toString('base64');
    return {
      extractedPhotoDataUrl: `data:image/jpeg;base64,${base64}`,
      firstPageImage: null,
    };
  }

  if (firstFullPage) {
    const base64 = Buffer.from(firstFullPage.bytes).toString('base64');
    return {
      extractedPhotoDataUrl: null,
      firstPageImage: {
        dataUrl: `data:image/jpeg;base64,${base64}`,
        width: firstFullPage.width,
        height: firstFullPage.height,
      },
    };
  }

  return {extractedPhotoDataUrl: null, firstPageImage: null};
}

/**
 * Scans an in-memory PDF byte buffer for embedded JPEG XObjects that look like
 * passport/portrait farmer photographs. Strictly RAM-only; zero disk writes.
 */
export function extractEmbeddedPortraitFromPdfBytes(pdfBytes: Uint8Array): string | null {
  return extractJpegAssetsFromPdfBytes(pdfBytes).extractedPhotoDataUrl;
}

/**
 * Extracts the first full-page raster JPEG from a rasterized/html2canvas PDF (e.g. WBFR AgriStack PDFs)
 * strictly in RAM so Page 1's portrait photo can be cropped cleanly using Gemini's photoBox.
 */
export function extractFirstPageImageFromPdfBytes(pdfBytes: Uint8Array): {
  dataUrl: string;
  width: number;
  height: number;
} | null {
  const jpegs = scanEmbeddedJpegsFromPdfBytes(pdfBytes, 4);
  const firstFullPage = jpegs.find((jpg) => jpg.width >= 500 && jpg.height >= 400);
  if (!firstFullPage) return null;
  const base64 = Buffer.from(firstFullPage.bytes).toString('base64');
  return {
    dataUrl: `data:image/jpeg;base64,${base64}`,
    width: firstFullPage.width,
    height: firstFullPage.height,
  };
}

/**
 * Groups pdfjs-dist text items into clean reading-order lines by Y coordinate.
 */
function groupTextItemsToLines(items: PdfJsTextItem[]): TextLineItem[] {
  const positioned = items
    .filter((it) => typeof it.str === 'string' && it.str.trim().length > 0)
    .map((it) => {
      const transform = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
      return {
        text: String(it.str ?? ''),
        x: Number(transform[4] ?? 0),
        y: Number(transform[5] ?? 0),
        width: Number(it.width ?? 0),
        height: Number(it.height ?? 10),
      };
    });

  if (positioned.length === 0) return [];

  // Sort top-to-bottom (higher Y first in PDF space), then left-to-right
  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) <= 3.5) return a.x - b.x;
    return b.y - a.y;
  });

  const rows: Array<{y: number; items: typeof positioned}> = [];
  for (const item of positioned) {
    const existing = rows.find((r) => Math.abs(r.y - item.y) <= 3.5);
    if (existing) {
      existing.items.push(item);
    } else {
      rows.push({y: item.y, items: [item]});
    }
  }

  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let lineText = '';
    for (let idx = 0; idx < row.items.length; idx++) {
      const curr = row.items[idx];
      if (idx === 0) {
        lineText = curr.text;
      } else {
        const prev = row.items[idx - 1];
        const gap = curr.x - (prev.x + prev.width);
        // Preserve tabular column spacing with triple-space so table parser detects columns
        if (gap > 16) {
          lineText += '   ' + curr.text;
        } else if (gap > 1.5 && !lineText.endsWith(' ') && !curr.text.startsWith(' ')) {
          lineText += ' ' + curr.text;
        } else {
          lineText += curr.text;
        }
      }
    }

    const first = row.items[0];
    const last = row.items[row.items.length - 1];
    return {
      text: lineText.trim(),
      x: first.x,
      y: row.y,
      width: Math.max(0, last.x + last.width - first.x),
      height: Math.max(...row.items.map((it) => it.height || 10)),
    };
  });
}

let cachedPdfJsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

function loadPdfJs() {
  if (!cachedPdfJsPromise) {
    cachedPdfJsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return cachedPdfJsPromise;
}

/**
 * Pre-warms pdfjs-dist in background on server startup so the first PDF upload has zero import latency.
 */
export function prewarmPdfJs(): void {
  void loadPdfJs().catch(() => {
    cachedPdfJsPromise = null;
  });
}

/**
 * Extracts multi-page text, structure, and optional embedded portrait / Page-1 raster image
 * from a PDF strictly in temporary server RAM using pdfjs-dist legacy Node build.
 */
export async function extractPdfInRam(pdfBytes: Uint8Array): Promise<ServerRamPdfResult> {
  if (!hasPdfMagicHeader(pdfBytes)) {
    throw new InvalidPdfError(
      'This file does not have a valid PDF header. Please check that the file is a real PDF.',
    );
  }

  const pdfjs = await loadPdfJs();

  // Ensure a plain Uint8Array (not a Node Buffer subclass) because pdfjs-dist v6 rejects Buffer instances
  const plainBytes = new Uint8Array(pdfBytes.byteLength);
  plainBytes.set(pdfBytes);

  let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>;
  try {
    loadingTask = pdfjs.getDocument({
      data: plainBytes,
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    doc = await loadingTask.promise;
  } catch (err: unknown) {
    const e = err as {name?: string; message?: string};
    if (e?.name === 'PasswordException' || /password/i.test(e?.message || '')) {
      throw new PdfPasswordError();
    }
    throw new InvalidPdfError(
      'Unable to open this PDF in server memory. The PDF may be corrupted or encrypted.',
    );
  }

  try {
    const pageCount = doc.numPages;
    const maxPages = Math.min(pageCount, 40);
    const pages: PageExtractionResult[] = [];
    const textChunks: string[] = [];
    let firstPageImagePlacement: PageImagePlacement | null = null;

    for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
      // Fast-path for pure rasterized/scanned PDFs: if pages 1 and 2 have no selectable text,
      // skip pdfjs text extraction on pages 3..N since Gemini multimodal reads all pages directly.
      if (pageNum >= 3 && textChunks.length === 0) {
        const refPage = pages[0];
        for (let p = pageNum; p <= maxPages; p++) {
          pages.push({
            pageNumber: p,
            width: refPage?.width ?? 595,
            height: refPage?.height ?? 842,
            rawText: '',
            lines: [],
            method: 'pdf-text',
            sections: ['unknown'],
          });
        }
        break;
      }

      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({scale: 1});
      const content = await page.getTextContent();
      const lines = groupTextItemsToLines(content.items as PdfJsTextItem[]);
      const rawText = lines.map((l) => l.text).join('\n');

      // On Page 1, inspect operator list to locate the exact placement of any full-page raster image
      if (pageNum === 1 && viewport.width > 0 && viewport.height > 0) {
        try {
          const ops = await page.getOperatorList();
          let lastTransform: number[] | null = null;
          for (let i = 0; i < ops.fnArray.length; i++) {
            const fn = ops.fnArray[i];
            if (fn === pdfjs.OPS.transform && Array.isArray(ops.argsArray[i])) {
              lastTransform = ops.argsArray[i] as number[];
            } else if (
              fn === pdfjs.OPS.paintImageXObject &&
              lastTransform &&
              lastTransform.length >= 6
            ) {
              const imgW = Math.abs(Number(lastTransform[0] ?? 0));
              const imgH = Math.abs(Number(lastTransform[3] ?? 0));
              const tx = Number(lastTransform[4] ?? 0);
              const ty = Number(lastTransform[5] ?? 0);
              if (imgW > viewport.width * 0.5 && imgH > viewport.height * 0.45) {
                const topPt = viewport.height - (ty + imgH);
                firstPageImagePlacement = {
                  leftRatio: Math.max(0, Math.min(1, tx / viewport.width)),
                  topRatio: Math.max(0, Math.min(1, topPt / viewport.height)),
                  widthRatio: Math.max(0.1, Math.min(1, imgW / viewport.width)),
                  heightRatio: Math.max(0.1, Math.min(1, imgH / viewport.height)),
                };
                break;
              }
            }
          }
        } catch {
          // Placement inspection is best-effort
        }
      }

      pages.push({
        pageNumber: pageNum,
        width: viewport.width,
        height: viewport.height,
        rawText,
        lines,
        method: 'pdf-text',
        sections: classifyPageSections(rawText),
      });

      if (rawText.trim()) {
        textChunks.push(`--- PAGE ${pageNum} ---\n${rawText}`);
      }
      page.cleanup();
    }

    const {extractedPhotoDataUrl, firstPageImage} = extractJpegAssetsFromPdfBytes(pdfBytes);

    return {
      pageCount,
      pages,
      combinedText: textChunks.join('\n\n'),
      extractedPhotoDataUrl,
      firstPageImageDataUrl: firstPageImage?.dataUrl ?? null,
      firstPageImagePlacement: firstPageImage ? firstPageImagePlacement : null,
    };
  } finally {
    await loadingTask?.destroy().catch(() => {});
  }
}

/**
 * Parses model JSON output resiliently, handling markdown code fences or surrounding text.
 */
export function safeParseModelJson(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Empty JSON output from online extraction.');
  }

  // Direct parse first (fast path)
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Continue to resilient cleanup
  }

  // Strip ```json ... ``` fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = candidate.slice(firstBrace, lastBrace + 1);
    const parsed = JSON.parse(sliced);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }

  throw new Error('Online extraction returned malformed JSON.');
}

/**
 * Deterministic server-side fallback mapper that runs on RAM-extracted PDF pages
 * if online AI extraction encounters an unsupported PDF binary or transient error.
 */
export function buildFallbackOnlinePayloadFromPages(
  pages: PageExtractionResult[],
): OnlineExtractionPayload {
  const {fields} = extractFieldsFromPages(pages);
  const landRecords = extractLandRecordsFromPages(pages);

  return {
    pageCount: pages.length,
    enrollmentNumber: fields.enrollmentNumber ?? '',
    farmerId: fields.farmerId ?? '',
    registrationDate: fields.registrationDate ?? '',
    approvalDate: fields.approvalDate ?? '',
    farmerNameEnglish: fields.farmerNameEnglish ?? '',
    farmerNameLocal: fields.farmerNameLocal ?? '',
    gender: fields.gender ?? '',
    dateOfBirth: fields.dateOfBirth ?? '',
    age: fields.age ?? '',
    casteCategory: fields.casteCategory ?? '',
    identifierNameEnglish: fields.identifierNameEnglish ?? '',
    identifierNameLocal: fields.identifierNameLocal ?? '',
    mobileNumber: fields.mobileNumber ?? '',
    emailAddress: fields.emailAddress ?? '',
    farmerType: fields.farmerType ?? '',
    occupation: fields.occupation ?? '',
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
    totalLandArea: fields.totalLandArea ?? '',
    totalLandAreaUnit: fields.totalLandAreaUnit ?? '',
    totalLandRecords: landRecords.length,
    consentDate: fields.consentDate ?? '',
    consentTextSummary: fields.consentText ?? '',
    extractedSummaryText: pages
      .map((p) => p.rawText)
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 6000),
    landRecords: landRecords.map((row) => ({
      state: row.state,
      district: row.district,
      subDistrict: row.subDistrict,
      village: row.village,
      surveyOrRecordNumber: row.surveyOrRecordNumber,
      subSurveyNumber: row.subSurveyNumber,
      khataNumber: row.khataNumber,
      khasraNumber: row.khasraNumber,
      area: row.area,
      areaUnit: row.areaUnit,
      ownerName: row.ownerName,
      identifierName: row.identifierName,
      identifierType: row.identifierType,
      ownerType: row.ownerType,
      sourcePage: row.sourcePage ?? 1,
    })),
  };
}
