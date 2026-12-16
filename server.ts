import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, ThinkingLevel, Type} from '@google/genai';
import {
  buildFallbackOnlinePayloadFromPages,
  extractPdfInRam,
  hasPdfMagicHeader,
  InvalidPdfError,
  PdfPasswordError,
  prewarmPdfJs,
  safeParseModelJson,
  type ServerRamPdfResult,
} from './src/server/pdf-ram-extractor';
import {
  computeStreamingPercent,
  type ExtractJobStatusResponse,
  type ExtractStreamEvent,
  type ExtractSuccessPayload,
} from './src/features/extraction/stream-protocol';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MAX_DECODED_BYTES = 20 * 1024 * 1024; // 20 MB

const EXTRACTION_SYSTEM_INSTRUCTION = `You are a high-precision document extraction engine for Indian AgriStack Farmer Registration PDFs and scanned registration sheets (including West Bengal / Bengali + English bilingual documents).

Rules:
1. Extract ONLY facts explicitly present in the uploaded document. Never fabricate or invent values.
2. If a field is missing, blank, "-", "---", "NA", or "N/A", return an empty string "".
3. FARMER ID vs ENROLLMENT NUMBER (CRITICAL):
   - On Page 1 top-left, AgriStack forms print "Farmer enrollment number:" with its value (e.g. "19_321_2387_330950_005026") on the next line below it -> extract that into enrollmentNumber.
   - Directly beneath that, AgriStack forms print "Farmer ID:" with its value on the SAME line or on the NEXT LINE directly below "Farmer ID:" (usually a 9 to 14 digit number such as "12324858909", OR a dash "-").
   - ALWAYS inspect the line directly below "Farmer ID:" carefully. If a numeric/alphanumeric ID (like "12324858909") is printed there, YOU MUST extract it into farmerId.
   - Only return "" for farmerId if the value under "Farmer ID:" is blank or a dash "-". NEVER copy enrollmentNumber into farmerId.
4. BENGALI & LOCAL SCRIPT INTEGRITY (CRITICAL):
   - Preserve Bengali (or other regional) Unicode script with 100% accuracy in farmerNameLocal, identifierNameLocal, addressLocal, and land row owner/identifier names.
   - NEVER mix Latin/English letters inside a Bengali word (for example, ALWAYS write "কুকুরগড়িয়া", NEVER "কukurগড়িয়া"). Every character in a Bengali word must be valid Bengali Unicode (U+0980–U+09FF).
5. WEST BENGAL RESIDENTIAL ADDRESS & LOCATION:
   - Inspect the "Farmer Residential Details" section carefully (on West Bengal PDFs the section heading often sits at the bottom of Page 1 while the "Address In English" and "Address In Local Language" cells appear at the top of Page 2).
   - Extract "Address In English" into addressEnglish and "Address In Local Language" into addressLocal. Clean stray spaces before commas and remove trailing commas.
   - Also extract state, district, subDistrict, village, postOffice, and pinCode when present. If state, district, or subDistrict are not printed in the residential box, capture them from the Land Ownership Details columns (e.g. State/UT: "WEST BENGAL", District: "PURULIA", Sub District: "Purulia - I" or "Jhalda - I").
6. CONSENT DATE & APPROVAL DATE:
   - Check the final Annexure / Consent page for "Date: DD/MM/YYYY" (e.g. "03/11/2026", "12/12/2026") and extract it into consentDate.
   - If the document has no separate "Approval Date" field printed, set approvalDate to the exact same date as consentDate.
7. Extract ALL land ownership rows across ALL pages into landRecords (state, district, subDistrict, village, surveyOrRecordNumber, subSurveyNumber, khataNumber, khasraNumber, area, areaUnit, ownerName, identifierName, identifierType, ownerType, ownershipShare, sourcePage).
8. Join wrapped multi-line text or survey numbers cleanly without mid-word breaks (for example: "WEST\\nBENGAL" -> "WEST BENGAL", "PURULI\\nA" -> "PURULIA", "Purulia -\\nI" -> "Purulia - I", "131\\n9" -> "1319", "190\\n2" -> "1902", "বলরাম\\nমাহাত" -> "বলরাম মাহাত").
9. NEVER concatenate two separate stacked decimal numbers in an Extent/Area cell (for example, if a cell shows "0.113" above "0.280", extract ONLY the primary decimal "0.113" — NEVER output "0.1130.280").
10. NEVER mistake residential "Area Classification: Rural/Urban" or residential "Village" for a land ownership row.
11. Normalize dates to DD/MM/YYYY when clearly readable.
12. Only return aadhaarOptional if an Aadhaar or masked Aadhaar number is explicitly printed in the document; otherwise return "".
13. Whenever Page 1 (or the uploaded image) contains a clear passport-style portrait photograph of the farmer (such as under "Farmer Photograph"), return photoBox with normalized 0-1000 coordinates [ymin, xmin, ymax, xmax] tightly framing the portrait on Page 1. Otherwise omit photoBox or return all zeros.`;

const EXTRACTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    pageCount: {type: Type.INTEGER, description: 'Estimated number of pages in the document.'},
    enrollmentNumber: {
      type: Type.STRING,
      description: 'Value printed beside or directly below "Farmer enrollment number:".',
    },
    farmerId: {
      type: Type.STRING,
      description:
        'Numeric or alphanumeric ID printed beside or directly below the "Farmer ID:" label (e.g. "12324858909"). Return "" only if blank or "-"; never copy enrollmentNumber.',
    },
    registrationDate: {type: Type.STRING},
    approvalDate: {
      type: Type.STRING,
      description:
        'Approval Date in DD/MM/YYYY. If not separately printed, use the Annexure Consent Date.',
    },
    farmerNameEnglish: {type: Type.STRING},
    farmerNameLocal: {type: Type.STRING},
    gender: {type: Type.STRING},
    dateOfBirth: {type: Type.STRING},
    age: {type: Type.STRING},
    casteCategory: {type: Type.STRING},
    identifierNameEnglish: {type: Type.STRING},
    identifierNameLocal: {type: Type.STRING},
    mobileNumber: {type: Type.STRING},
    email: {type: Type.STRING},
    farmerType: {type: Type.STRING},
    occupation: {type: Type.STRING},
    aadhaarOptional: {type: Type.STRING},
    addressEnglish: {
      type: Type.STRING,
      description: 'Value from "Address In English" under Farmer Residential Details.',
    },
    addressLocal: {
      type: Type.STRING,
      description:
        'Value from "Address In Local Language" in pure Bengali/regional Unicode script with zero mixed Latin characters.',
    },
    careOfName: {type: Type.STRING},
    village: {type: Type.STRING},
    postOffice: {type: Type.STRING},
    policeStation: {type: Type.STRING},
    subDistrict: {type: Type.STRING},
    district: {type: Type.STRING},
    state: {type: Type.STRING},
    pinCode: {type: Type.STRING},
    areaClassification: {type: Type.STRING},
    totalLandArea: {type: Type.STRING},
    totalLandAreaUnit: {type: Type.STRING},
    totalLandRecords: {type: Type.INTEGER},
    consentDate: {
      type: Type.STRING,
      description: 'Date printed on the Annexure / Consent page (DD/MM/YYYY).',
    },
    consentTextSummary: {
      type: Type.STRING,
      description: 'Short 1-line consent summary or "".',
    },
    extractedSummaryText: {
      type: Type.STRING,
      description: 'Return "" to minimize output latency.',
    },
    photoBox: {
      type: Type.OBJECT,
      properties: {
        ymin: {type: Type.INTEGER},
        xmin: {type: Type.INTEGER},
        ymax: {type: Type.INTEGER},
        xmax: {type: Type.INTEGER},
      },
    },
    landRecords: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          state: {type: Type.STRING},
          district: {type: Type.STRING},
          subDistrict: {type: Type.STRING},
          village: {type: Type.STRING},
          surveyOrRecordNumber: {type: Type.STRING},
          subSurveyNumber: {type: Type.STRING},
          khataNumber: {type: Type.STRING},
          khasraNumber: {type: Type.STRING},
          area: {type: Type.STRING},
          areaUnit: {type: Type.STRING},
          ownerName: {type: Type.STRING},
          identifierName: {type: Type.STRING},
          identifierType: {type: Type.STRING},
          ownerType: {type: Type.STRING},
          ownershipShare: {type: Type.STRING},
          sourcePage: {type: Type.INTEGER},
        },
      },
    },
  },
  required: [
    'enrollmentNumber',
    'farmerId',
    'farmerNameEnglish',
    'addressEnglish',
    'addressLocal',
    'approvalDate',
    'consentDate',
    'totalLandArea',
    'totalLandRecords',
    'landRecords',
  ],
};

const EXTRACTION_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
const TOTAL_EXTRACT_BUDGET_MS = 75_000;
const SINGLE_CALL_TIMEOUT_MS = 45_000;
const STREAM_CHUNK_IDLE_TIMEOUT_MS = 25_000;
const MIN_RETRY_BUDGET_MS = 16_000;
const PDF_RAM_INSPECT_TIMEOUT_MS = 12_000;
const MAX_ACTIVE_RAM_JOBS = 24;
const JOB_TTL_MS = 120_000;

interface ExtractionRunContext {
  deadlineAt: number;
  pageCount: number;
  isCancelled: () => boolean;
  onProgress?: (percent: number, message: string) => void;
}

function getRemainingBudgetMs(ctx: ExtractionRunContext): number {
  return Math.max(0, ctx.deadlineAt - Date.now());
}

function createTimeoutError(label: string, ms: number): Error {
  const err = new Error(`${label} timed out after ${Math.max(1, Math.round(ms / 1000))}s`);
  err.name = 'TimeoutError';
  return err;
}

function createCancelledError(): Error {
  const err = new Error('Extraction request was cancelled by the client.');
  err.name = 'AbortError';
  return err;
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiApiKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedGeminiClient || cachedGeminiApiKey !== apiKey) {
    cachedGeminiApiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  if (timeoutMs <= 0) {
    throw createTimeoutError(label, 1000);
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(createTimeoutError(label, timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isFastRetryableUpstreamError(err: unknown): boolean {
  const e = err as {status?: number; message?: string; name?: string};
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
    return false;
  }
  const status = e?.status;
  const msg = e?.message || '';
  return (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    /UNAVAILABLE|high demand|overloaded|temporarily|try again later|ECONNRESET/i.test(msg)
  );
}

async function sleepWithCancel(ms: number, isCancelled: () => boolean): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (isCancelled()) throw createCancelledError();
    await new Promise((r) => setTimeout(r, Math.min(150, ms - (Date.now() - start))));
  }
}

async function streamGeminiResponseText(
  createStream: () => Promise<AsyncIterable<{text?: string}>>,
  ctx: ExtractionRunContext,
): Promise<string> {
  if (ctx.isCancelled()) throw createCancelledError();

  const remaining = getRemainingBudgetMs(ctx);
  if (remaining < 4000) {
    throw createTimeoutError('Online extraction', TOTAL_EXTRACT_BUDGET_MS);
  }

  const callDeadline = Math.min(ctx.deadlineAt, Date.now() + SINGLE_CALL_TIMEOUT_MS);
  const startedAt = Date.now();
  let receivedAnyChunk = false;
  let lastProgressEmitAt = 0;

  // Periodic keepalive heartbeat while awaiting first token so proxies & UI never stall
  const heartbeat = setInterval(() => {
    if (ctx.isCancelled() || receivedAnyChunk) return;
    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const waitPercent = Math.min(41, 36 + Math.floor(elapsedSec / 2));
    ctx.onProgress?.(
      waitPercent,
      `Reading document pages & Bengali fields (${elapsedSec}s)...`,
    );
  }, 2000);

  try {
    const stream = await withTimeout(
      createStream(),
      Math.max(1000, callDeadline - Date.now()),
      'Online extraction',
    );

    const iterator = stream[Symbol.asyncIterator]();
    let fullText = '';

    while (true) {
      if (ctx.isCancelled()) {
        await iterator.return?.();
        throw createCancelledError();
      }
      const leftForCall = callDeadline - Date.now();
      if (leftForCall <= 0) {
        await iterator.return?.();
        throw createTimeoutError('Online extraction', SINGLE_CALL_TIMEOUT_MS);
      }

      const stepTimeout = Math.min(leftForCall, STREAM_CHUNK_IDLE_TIMEOUT_MS);
      const next = await withTimeout(iterator.next(), stepTimeout, 'Online extraction stream');
      if (next.done) break;

      const delta = next.value?.text ?? '';
      if (delta) {
        receivedAnyChunk = true;
        fullText += delta;
        const now = Date.now();
        if (now - lastProgressEmitAt >= 300) {
          lastProgressEmitAt = now;
          const pct = computeStreamingPercent(fullText.length, ctx.pageCount);
          const kb = (fullText.length / 1024).toFixed(1);
          ctx.onProgress?.(pct, `Receiving extracted farmer & land data (${kb} KB)...`);
        }
      }
    }

    if (!fullText.trim()) {
      throw new Error('Online extraction returned an empty response.');
    }
    ctx.onProgress?.(92, 'Validating extracted JSON structure...');
    return fullText;
  } finally {
    clearInterval(heartbeat);
  }
}

async function runStreamWithBudgetRetries(
  createStream: () => Promise<AsyncIterable<{text?: string}>>,
  ctx: ExtractionRunContext,
  maxRetries: number,
): Promise<string> {
  const backoffMs = [700, 1500];
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (ctx.isCancelled()) throw createCancelledError();
    try {
      return await streamGeminiResponseText(createStream, ctx);
    } catch (err: unknown) {
      lastError = err;
      const canRetry =
        isFastRetryableUpstreamError(err) &&
        attempt < maxRetries &&
        getRemainingBudgetMs(ctx) >= MIN_RETRY_BUDGET_MS;

      if (!canRetry) {
        throw err;
      }

      const delay = (backoffMs[attempt] ?? 1500) + Math.floor(Math.random() * 250);
      ctx.onProgress?.(
        35,
        `Extraction service briefly busy — retrying automatically (attempt ${attempt + 2})...`,
      );
      await sleepWithCancel(delay, ctx.isCancelled);
    }
  }

  throw lastError;
}

function classifyGeminiError(err: unknown): {status: number; message: string; retryable?: boolean} {
  if (err instanceof PdfPasswordError) {
    return {status: 422, message: err.message};
  }
  if (err instanceof InvalidPdfError) {
    return {status: 400, message: err.message};
  }
  const e = err as {status?: number; message?: string; name?: string};
  const msg = e?.message || 'Online extraction failed.';
  if (e?.name === 'AbortError') {
    return {status: 499, message: 'Online extraction cancelled.'};
  }
  if (
    e?.status === 503 ||
    /UNAVAILABLE|high demand|overloaded/i.test(msg)
  ) {
    return {
      status: 503,
      message:
        'The online extraction service is temporarily busy due to high demand. Please wait a few seconds and click Extract Data Online again.',
      retryable: true,
    };
  }
  if (e?.name === 'TimeoutError' || e?.status === 504) {
    return {
      status: 504,
      message:
        'Online extraction took too long for this document right now. Please retry in a few seconds.',
      retryable: true,
    };
  }
  if (e?.status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
    return {
      status: 429,
      message: 'Online extraction rate limit reached. Please wait a moment and try again.',
      retryable: true,
    };
  }
  if (e?.status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
    return {
      status: 403,
      message: 'Server Gemini API key is invalid or unauthorized. Please verify Settings > Secrets.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(msg)) {
    return {
      status: 503,
      message: 'Online extraction service is not configured yet (missing server GEMINI_API_KEY).',
    };
  }
  if (e?.status === 400 || /INVALID_ARGUMENT/i.test(msg)) {
    return {
      status: 422,
      message:
        'The uploaded file format or encoding could not be read. Try exporting a fresh PDF or clear JPG/PNG screenshot and retry.',
    };
  }
  return {
    status: 502,
    message:
      'Online extraction could not parse this document. Please check that the file is readable and retry.',
    retryable: true,
  };
}

async function runGeminiInlineExtraction(
  ai: GoogleGenAI,
  mimeType: string,
  dataBase64: string,
  fileName: string,
  ctx: ExtractionRunContext,
): Promise<Record<string, unknown>> {
  let primaryTransientErr: unknown = null;
  let lastErr: unknown = null;

  for (let idx = 0; idx < EXTRACTION_MODELS.length; idx++) {
    if (ctx.isCancelled()) throw createCancelledError();
    if (idx > 0 && getRemainingBudgetMs(ctx) < MIN_RETRY_BUDGET_MS) {
      break;
    }
    const model = EXTRACTION_MODELS[idx];
    if (idx > 0) {
      ctx.onProgress?.(36, 'Switching to fallback online extraction model...');
    }
    try {
      const rawText = await runStreamWithBudgetRetries(
        () =>
          ai.models.generateContentStream({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: dataBase64,
                  },
                },
                {
                  text: `Extract all farmer registration details, residential address, ALL land ownership rows across all pages (joining wrapped cell words and survey numbers cleanly), total land area, consent metadata, and the Page-1 farmer portrait photoBox from this uploaded AgriStack document ("${fileName}"). Return strictly valid JSON matching the schema.`,
                },
              ],
            },
            config: {
              systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema: EXTRACTION_RESPONSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel: idx === 0 ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
              },
            },
          }),
        ctx,
        idx === 0 ? 2 : 0,
      );
      return safeParseModelJson(rawText);
    } catch (err: unknown) {
      lastErr = err;
      const e = err as {status?: number; message?: string; name?: string};
      if (e?.name === 'AbortError') throw err;
      if (idx === 0 && (isFastRetryableUpstreamError(err) || e?.name === 'TimeoutError')) {
        primaryTransientErr = err;
      }
      if (e?.status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(e?.message || '')) {
        throw err;
      }
    }
  }

  throw primaryTransientErr || lastErr || new Error('Online extraction failed across configured models.');
}

async function runGeminiTextExtraction(
  ai: GoogleGenAI,
  extractedText: string,
  fileName: string,
  pageCount: number,
  ctx: ExtractionRunContext,
): Promise<Record<string, unknown>> {
  const clippedText = extractedText.slice(0, 60_000);
  let primaryTransientErr: unknown = null;
  let lastErr: unknown = null;

  for (let idx = 0; idx < EXTRACTION_MODELS.length; idx++) {
    if (ctx.isCancelled()) throw createCancelledError();
    if (getRemainingBudgetMs(ctx) < 10_000) break;
    const model = EXTRACTION_MODELS[idx];
    try {
      const rawText = await runStreamWithBudgetRetries(
        () =>
          ai.models.generateContentStream({
            model,
            contents: `Extract all farmer registration details, residential address, land ownership rows, and consent metadata from this ${pageCount}-page AgriStack document ("${fileName}"). Return strictly valid JSON matching the schema.\n\nDOCUMENT TEXT:\n${clippedText}`,
            config: {
              systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
              responseMimeType: 'application/json',
              responseSchema: EXTRACTION_RESPONSE_SCHEMA,
              thinkingConfig: {
                thinkingLevel: idx === 0 ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
              },
            },
          }),
        ctx,
        idx === 0 ? 1 : 0,
      );
      return safeParseModelJson(rawText);
    } catch (err: unknown) {
      lastErr = err;
      const e = err as {status?: number; message?: string; name?: string};
      if (e?.name === 'AbortError') throw err;
      if (idx === 0 && isFastRetryableUpstreamError(err)) {
        primaryTransientErr = err;
      }
      if (e?.status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(e?.message || '')) {
        throw err;
      }
    }
  }
  throw primaryTransientErr || lastErr || new Error('Online text extraction failed.');
}

interface ValidatedExtractInput {
  fileName: string;
  mimeType: string;
  dataBase64: string;
  rawBytes: Uint8Array | null;
}

function sanitizeFileName(raw: unknown): string {
  if (typeof raw !== 'string') return 'document';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const clean = decoded.replace(/[/\\]/g, '_').trim().slice(0, 180);
  return clean || 'document';
}

function validateExtractRequest(
  req: express.Request,
): {ok: true; input: ValidatedExtractInput} | {ok: false; status: number; error: string} {
  // Fast path: raw binary upload (zero base64 JSON inflation over network)
  if (Buffer.isBuffer(req.body)) {
    const rawHeaderMime = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const mimeType = rawHeaderMime === 'image/jpg' ? 'image/jpeg' : rawHeaderMime;

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return {
        ok: false,
        status: 400,
        error: 'Unsupported file type. Please upload a PDF, JPG, PNG, or WebP file.',
      };
    }

    if (req.body.byteLength < 16) {
      return {ok: false, status: 400, error: 'Invalid or empty file payload.'};
    }

    if (req.body.byteLength > MAX_DECODED_BYTES) {
      return {
        ok: false,
        status: 413,
        error: 'File exceeds the 20 MB online extraction limit. Please compress or split the PDF.',
      };
    }

    const fileName = sanitizeFileName(req.headers['x-file-name']);
    const rawBytes = new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength);
    return {
      ok: true,
      input: {
        fileName,
        mimeType,
        dataBase64: req.body.toString('base64'),
        rawBytes,
      },
    };
  }

  // Standard JSON path ({ fileName, mimeType, dataBase64 })
  const b = (req.body && typeof req.body === 'object' ? req.body : {}) as {
    fileName?: unknown;
    mimeType?: unknown;
    dataBase64?: unknown;
  };

  const fileName = sanitizeFileName(b.fileName);
  const rawMime = typeof b.mimeType === 'string' ? b.mimeType.trim().toLowerCase() : '';
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const dataBase64 = typeof b.dataBase64 === 'string' ? b.dataBase64.replace(/\s+/g, '') : '';

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported file type. Please upload a PDF, JPG, PNG, or WebP file.',
    };
  }

  if (!dataBase64 || dataBase64.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(dataBase64)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid or empty encoded file payload.',
    };
  }

  const estimatedBytes = Math.floor((dataBase64.length * 3) / 4);
  if (estimatedBytes > MAX_DECODED_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'File exceeds the 20 MB online extraction limit. Please compress or split the PDF.',
    };
  }

  return {
    ok: true,
    input: {fileName, mimeType, dataBase64, rawBytes: null},
  };
}

async function executeExtractionPipeline(
  input: ValidatedExtractInput,
  isCancelled: () => boolean,
  onProgress: (percent: number, message: string) => void,
): Promise<ExtractSuccessPayload> {
  const {fileName, mimeType, dataBase64} = input;

  let pdfBytes: Uint8Array | null = null;
  if (mimeType === 'application/pdf') {
    pdfBytes = input.rawBytes ?? new Uint8Array(Buffer.from(dataBase64, 'base64'));
    // Instant O(1) PDF magic header check before launching Gemini
    if (!hasPdfMagicHeader(pdfBytes)) {
      throw new InvalidPdfError(
        'This file does not have a valid PDF header. Please check that the file is a real PDF.',
      );
    }
  }

  let fatalRamError: PdfPasswordError | InvalidPdfError | null = null;
  const ctx: ExtractionRunContext = {
    deadlineAt: Date.now() + TOTAL_EXTRACT_BUDGET_MS,
    pageCount: 1,
    isCancelled: () => isCancelled() || fatalRamError !== null,
    onProgress,
  };

  onProgress(32, 'Connected to fast online extraction engine — reading fields...');

  // Launch PDF RAM inspection (page count, portrait photo, text fallback) IN PARALLEL with Gemini
  // so PDF inspection adds ZERO sequential wait time!
  const ramPdfPromise: Promise<ServerRamPdfResult | null> = pdfBytes
    ? withTimeout(extractPdfInRam(pdfBytes), PDF_RAM_INSPECT_TIMEOUT_MS, 'PDF RAM inspection')
        .then((res) => {
          ctx.pageCount = Math.max(1, res.pageCount || 1);
          return res;
        })
        .catch((err: unknown) => {
          if (err instanceof PdfPasswordError || err instanceof InvalidPdfError) {
            fatalRamError = err;
          }
          return null;
        })
    : Promise.resolve(null);

  let parsed: Record<string, unknown> | null = null;
  let engineUsed: 'online-multimodal' | 'online-text' | 'server-ram-parser' = 'online-multimodal';
  let primaryErr: unknown = null;

  try {
    const ai = getGeminiClient();
    parsed = await runGeminiInlineExtraction(ai, mimeType, dataBase64, fileName, ctx);
  } catch (err: unknown) {
    primaryErr = err;
  }

  // Wait for parallel RAM inspection (usually already finished while Gemini was running!)
  const ramPdf = await ramPdfPromise;

  if (fatalRamError) {
    throw fatalRamError;
  }

  if (!parsed) {
    const e = primaryErr as {status?: number; message?: string; name?: string};
    if (e?.name === 'AbortError' || isCancelled()) {
      throw primaryErr;
    }

    const hasSelectablePdfText = Boolean(ramPdf && ramPdf.combinedText.trim().length >= 60);
    const isQuotaOrAuthError =
      e?.status === 429 ||
      e?.status === 403 ||
      /RESOURCE_EXHAUSTED|PERMISSION_DENIED|API_KEY_INVALID/i.test(e?.message || '');

    if (
      hasSelectablePdfText &&
      ramPdf &&
      !isQuotaOrAuthError &&
      getRemainingBudgetMs(ctx) >= 12_000
    ) {
      try {
        onProgress(38, 'Retrying extraction using server RAM text layer...');
        const ai = getGeminiClient();
        parsed = await runGeminiTextExtraction(
          ai,
          ramPdf.combinedText,
          fileName,
          ramPdf.pageCount,
          ctx,
        );
        engineUsed = 'online-text';
      } catch {
        // Continue to deterministic RAM fallback
      }
    }

    if (!parsed && hasSelectablePdfText && ramPdf) {
      onProgress(88, 'Using server RAM parser fallback for searchable PDF...');
      parsed = buildFallbackOnlinePayloadFromPages(ramPdf.pages) as Record<string, unknown>;
      engineUsed = 'server-ram-parser';
    }
  }

  if (!parsed) {
    throw primaryErr || new Error('Online extraction could not parse this document.');
  }

  if (ramPdf && ramPdf.pageCount > 0) {
    parsed.pageCount = ramPdf.pageCount;
  }

  const extractedPhotoDataUrl = ramPdf?.extractedPhotoDataUrl ?? null;
  const includeFirstPageForCrop =
    !extractedPhotoDataUrl && Boolean(ramPdf?.firstPageImageDataUrl);

  return {
    ok: true,
    fileName,
    engine: engineUsed,
    extractedPhotoDataUrl,
    firstPageImageDataUrl: includeFirstPageForCrop ? ramPdf?.firstPageImageDataUrl ?? null : null,
    firstPageImagePlacement: includeFirstPageForCrop
      ? ramPdf?.firstPageImagePlacement ?? null
      : null,
    extracted: parsed as ExtractSuccessPayload['extracted'],
  };
}

interface RamExtractionJob {
  id: string;
  createdAt: number;
  updatedAt: number;
  status: 'running' | 'done' | 'error';
  cancelled: boolean;
  percent: number;
  message: string;
  result: ExtractSuccessPayload | null;
  error: {statusCode: number; message: string; retryable: boolean} | null;
  listeners: Set<() => void>;
}

function notifyJobListeners(job: RamExtractionJob): void {
  if (job.listeners.size === 0) return;
  const fns = Array.from(job.listeners);
  job.listeners.clear();
  for (const fn of fns) {
    fn();
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.raw({
      type: ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
      limit: '22mb',
    }),
  );
  app.use(express.json({limit: '35mb'}));

  // Ephemeral RAM-only job registry (zero disk writes; purged immediately upon fetch or TTL expiry)
  const ramJobs = new Map<string, RamExtractionJob>();
  const janitor = setInterval(() => {
    const now = Date.now();
    for (const [id, job] of ramJobs.entries()) {
      if (now - job.updatedAt > JOB_TTL_MS) {
        job.cancelled = true;
        notifyJobListeners(job);
        ramJobs.delete(id);
      }
    }
  }, 30_000);
  janitor.unref();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'online',
      ramOnly: true,
      jobPolling: true,
      binaryUpload: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  // Start an asynchronous RAM-only extraction job and return jobId immediately (supports raw binary or JSON)
  app.post('/api/extract/start', (req, res) => {
    const validated = validateExtractRequest(req);
    if (!validated.ok) {
      res.status(validated.status).json({error: validated.error});
      return;
    }

    if (ramJobs.size >= MAX_ACTIVE_RAM_JOBS) {
      const oldestKey = ramJobs.keys().next().value;
      if (oldestKey) {
        const oldJob = ramJobs.get(oldestKey);
        if (oldJob) {
          oldJob.cancelled = true;
          notifyJobListeners(oldJob);
        }
        ramJobs.delete(oldestKey);
      }
    }

    const jobId = crypto.randomUUID();
    const now = Date.now();
    const job: RamExtractionJob = {
      id: jobId,
      createdAt: now,
      updatedAt: now,
      status: 'running',
      cancelled: false,
      percent: 26,
      message: 'Document received in RAM — starting fast extraction...',
      result: null,
      error: null,
      listeners: new Set(),
    };
    ramJobs.set(jobId, job);

    res.setHeader('Cache-Control', 'no-store');
    res.status(202).json({
      ok: true,
      jobId,
      percent: job.percent,
      message: job.message,
    });

    // Run extraction asynchronously in RAM; notify waiting status listeners instantly on every change
    void (async () => {
      try {
        const payload = await executeExtractionPipeline(
          validated.input,
          () => job.cancelled,
          (percent, message) => {
            if (job.cancelled || job.status !== 'running') return;
            const nextPct = Math.max(job.percent, Math.min(95, Math.round(percent)));
            const changed = nextPct !== job.percent || message !== job.message;
            job.percent = nextPct;
            job.message = message;
            job.updatedAt = Date.now();
            if (changed) notifyJobListeners(job);
          },
        );
        if (job.cancelled) {
          notifyJobListeners(job);
          ramJobs.delete(jobId);
          return;
        }
        job.status = 'done';
        job.percent = 95;
        job.message = 'Extraction complete — sending structured farmer data...';
        job.result = payload;
        job.updatedAt = Date.now();
        notifyJobListeners(job);
      } catch (err: unknown) {
        if (job.cancelled) {
          notifyJobListeners(job);
          ramJobs.delete(jobId);
          return;
        }
        const classified = classifyGeminiError(err);
        job.status = 'error';
        job.error = {
          statusCode: classified.status,
          message: classified.message,
          retryable: Boolean(classified.retryable),
        };
        job.updatedAt = Date.now();
        notifyJobListeners(job);
      }
    })();
  });

  // Event-driven short long-poll (returns in 0ms the instant progress advances or extraction finishes; max 1.5s hold)
  app.get('/api/extract/status/:jobId', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const jobId = String(req.params.jobId || '').trim();
    const job = ramJobs.get(jobId);
    if (!job) {
      res.status(404).json({
        ok: false,
        status: 'error',
        statusCode: 404,
        error: 'Extraction session expired or not found.',
        retryable: true,
      } satisfies ExtractJobStatusResponse);
      return;
    }

    const sendCurrentState = () => {
      if (res.headersSent || res.writableEnded) return;
      const current = ramJobs.get(jobId);
      if (!current) {
        res.status(404).json({
          ok: false,
          status: 'error',
          statusCode: 404,
          error: 'Extraction session expired or not found.',
          retryable: true,
        } satisfies ExtractJobStatusResponse);
        return;
      }

      if (current.status === 'running') {
        current.updatedAt = Date.now();
        res.json({
          ok: true,
          status: 'running',
          percent: current.percent,
          message: current.message,
          elapsedSec: Math.max(1, Math.round((Date.now() - current.createdAt) / 1000)),
        } satisfies ExtractJobStatusResponse);
        return;
      }

      if (current.status === 'done' && current.result) {
        const payload = current.result;
        ramJobs.delete(jobId); // Purge immediately from server RAM
        res.json({
          status: 'done',
          ...payload,
        } satisfies ExtractJobStatusResponse);
        return;
      }

      const errInfo = current.error ?? {
        statusCode: 502,
        message: 'Online extraction could not parse this document. Please retry.',
        retryable: true,
      };
      ramJobs.delete(jobId); // Purge immediately from server RAM
      res.json({
        ok: false,
        status: 'error',
        statusCode: errInfo.statusCode,
        error: errInfo.message,
        retryable: errInfo.retryable,
      } satisfies ExtractJobStatusResponse);
    };

    const waitMs = Math.max(0, Math.min(1500, Number(req.query.wait ?? 0) || 0));
    const sincePct = Number(req.query.since ?? -1);

    if (
      job.status !== 'running' ||
      waitMs <= 0 ||
      (Number.isFinite(sincePct) && sincePct >= 0 && job.percent > sincePct)
    ) {
      sendCurrentState();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      job.listeners.delete(finish);
      sendCurrentState();
    };

    const timer = setTimeout(finish, waitMs);
    job.listeners.add(finish);
    req.on('close', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        job.listeners.delete(finish);
      }
    });
  });

  app.post('/api/extract/cancel/:jobId', (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    const job = ramJobs.get(jobId);
    if (job) {
      job.cancelled = true;
      notifyJobListeners(job);
      ramJobs.delete(jobId);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ok: true});
  });

  // Direct / streaming fallback endpoint (supports raw binary or JSON)
  app.post('/api/extract', async (req, res) => {
    const wantsStream =
      typeof req.headers.accept === 'string' &&
      req.headers.accept.includes('application/x-ndjson');

    let streamStarted = false;
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendStreamEvent = (event: ExtractStreamEvent) => {
      if (!wantsStream || clientClosed || res.writableEnded) return;
      if (!streamStarted) {
        streamStarted = true;
        res.status(200);
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }
      res.write(`${JSON.stringify(event)}\n`);
    };

    const emitProgress = (percent: number, message: string) => {
      sendStreamEvent({
        type: 'progress',
        percent: Math.max(0, Math.min(99, Math.round(percent))),
        message,
      });
    };

    try {
      const validated = validateExtractRequest(req);
      if (!validated.ok) {
        res.status(validated.status).json({error: validated.error});
        return;
      }

      const responsePayload = await executeExtractionPipeline(
        validated.input,
        () => clientClosed,
        emitProgress,
      );

      if (wantsStream) {
        emitProgress(94, 'Extraction complete — sending structured farmer data...');
        sendStreamEvent({
          type: 'result',
          ...responsePayload,
        } as ExtractStreamEvent);
        if (!res.writableEnded) res.end();
      } else {
        res.json(responsePayload);
      }
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      if (wantsStream && streamStarted) {
        sendStreamEvent({
          type: 'error',
          status: classified.status,
          error: classified.message,
          retryable: Boolean(classified.retryable),
        });
        if (!res.writableEnded) res.end();
      } else if (!res.writableEnded) {
        res.status(classified.status).json({
          error: classified.message,
          retryable: Boolean(classified.retryable),
        });
      }
    }
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Farmer ID Studio server listening on http://0.0.0.0:${PORT} (fast online extraction enabled)`);
    prewarmPdfJs();
  });
}

void startServer();
