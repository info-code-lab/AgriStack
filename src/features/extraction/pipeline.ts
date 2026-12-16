import type {ExtractionProgress} from '../../types/extraction';
import type {FarmerRecord} from '../../types/farmer';
import {validateInputFile} from '../pdf-import/file-validator';
import {
  normalizeOnlineExtractionPayload,
  type OnlineExtractionPayload,
} from './online-normalizer';
import {
  computeWaitingPercent,
  type ExtractJobStartResponse,
  type ExtractJobStatusResponse,
  type ExtractSuccessPayload,
  type PageImagePlacement,
} from './stream-protocol';

export interface PipelineOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ExtractionProgress) => void;
}

const UPLOAD_START_TIMEOUT_MS = 35_000;
const CLIENT_JOB_TIMEOUT_MS = 85_000;
const LONG_POLL_WAIT_MS = 1500;
const MAX_CONSECUTIVE_POLL_ERRORS = 4;
const FAST_RETRY_ELAPSED_LIMIT_MS = 22_000;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image from device.'));
    reader.readAsDataURL(file);
  });
}

function mapPdfPageBoxToImageBox(
  photoBox?: OnlineExtractionPayload['photoBox'],
  placement?: PageImagePlacement | null,
): OnlineExtractionPayload['photoBox'] | undefined {
  if (!photoBox) return undefined;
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
    xmax - xmin < 35
  ) {
    return undefined;
  }
  if (!placement || placement.widthRatio <= 0.05 || placement.heightRatio <= 0.05) {
    return {ymin, xmin, ymax, xmax};
  }
  const clamp = (v: number) => Math.max(0, Math.min(1000, Math.round(v)));
  return {
    xmin: clamp(((xmin / 1000 - placement.leftRatio) / placement.widthRatio) * 1000),
    ymin: clamp(((ymin / 1000 - placement.topRatio) / placement.heightRatio) * 1000),
    xmax: clamp(((xmax / 1000 - placement.leftRatio) / placement.widthRatio) * 1000),
    ymax: clamp(((ymax / 1000 - placement.topRatio) / placement.heightRatio) * 1000),
  };
}

async function tryCropPortraitFromImage(
  imageDataUrl: string,
  photoBox?: OnlineExtractionPayload['photoBox'],
): Promise<string | null> {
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

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const sx = Math.round((xmin / 1000) * img.naturalWidth);
      const sy = Math.round((ymin / 1000) * img.naturalHeight);
      const sw = Math.round(((xmax - xmin) / 1000) * img.naturalWidth);
      const sh = Math.round(((ymax - ymin) / 1000) * img.naturalHeight);
      if (sw < 40 || sh < 40) {
        resolve(null);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => resolve(null);
    img.src = imageDataUrl;
  });
}

function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) {
    const t = file.type.trim().toLowerCase();
    return t === 'image/jpg' ? 'image/jpeg' : t;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

interface AttemptOutcome {
  payload: ExtractSuccessPayload | null;
  errorMessage: string | null;
  status: number;
  retryable: boolean;
  elapsedMs: number;
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Extraction cancelled by user.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Extraction cancelled by user.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});
  });
}

function uploadBinaryWithProgress(
  url: string,
  file: File,
  mimeType: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onUploadProgress?: (ratio: number) => void,
): Promise<{status: number; json: Record<string, unknown> | null}> {
  const encodedFileName = encodeURIComponent(file.name || 'document');

  if (typeof XMLHttpRequest === 'undefined') {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, {once: true});
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': mimeType,
        'X-File-Name': encodedFileName,
        Accept: 'application/json',
      },
      body: file,
      signal: controller.signal,
    })
      .then(async (res) => {
        let json: Record<string, unknown> | null = null;
        try {
          json = (await res.json()) as Record<string, unknown>;
        } catch {
          json = null;
        }
        return {status: res.status, json};
      })
      .finally(() => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      });
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Extraction cancelled by user.', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Content-Type', mimeType);
    xhr.setRequestHeader('X-File-Name', encodedFileName);
    xhr.setRequestHeader('Accept', 'application/json');

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      xhr.abort();
      reject(new DOMException('Extraction cancelled by user.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, {once: true});

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onUploadProgress?.(Math.max(0, Math.min(1, ev.loaded / ev.total)));
      }
    };

    xhr.onload = () => {
      cleanup();
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        json = null;
      }
      resolve({status: xhr.status, json});
    };

    xhr.ontimeout = () => {
      cleanup();
      const err = new Error('Upload timed out while sending document to server.');
      err.name = 'TimeoutError';
      reject(err);
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network connection interrupted while uploading document.'));
    };

    // Send raw File binary directly — zero client base64 encoding, 33% smaller over the wire
    xhr.send(file);
  });
}

async function runDirectBinaryFallback(
  file: File,
  mimeType: string,
  userSignal: AbortSignal | undefined,
  onProgress: ((progress: ExtractionProgress) => void) | undefined,
  startedAt: number,
  initialPercent: number,
): Promise<AttemptOutcome> {
  const controller = new AbortController();
  let timedOut = false;

  const onUserAbort = () => controller.abort();
  if (userSignal?.aborted) {
    throw new DOMException('Extraction cancelled by user.', 'AbortError');
  }
  userSignal?.addEventListener('abort', onUserAbort, {once: true});

  const remainingMs = Math.max(15_000, CLIENT_JOB_TIMEOUT_MS - (Date.now() - startedAt));
  const timeoutTimer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, remainingMs);

  const fallbackStartedAt = Date.now();
  const ticker = setInterval(() => {
    if (controller.signal.aborted) return;
    const elapsedMs = Date.now() - fallbackStartedAt;
    const elapsedSec = Math.max(1, Math.round(elapsedMs / 1000));
    const pct = computeWaitingPercent(elapsedMs, Math.max(30, initialPercent), 88);
    onProgress?.({
      stage: 'extracting-text',
      currentPage: 1,
      totalPages: 1,
      percent: pct,
      message: `Analyzing document & Bengali fields online (${elapsedSec}s)...`,
    });
  }, 800);

  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: {
        'Content-Type': mimeType,
        'X-File-Name': encodeURIComponent(file.name || 'document'),
        Accept: 'application/json',
      },
      body: file,
      signal: controller.signal,
    });

    let jsonPayload:
      | (Partial<ExtractSuccessPayload> & {error?: string; retryable?: boolean})
      | null = null;
    try {
      jsonPayload = (await response.json()) as Partial<ExtractSuccessPayload> & {
        error?: string;
        retryable?: boolean;
      };
    } catch {
      jsonPayload = null;
    }

    if (response.ok && jsonPayload?.ok && jsonPayload.extracted) {
      return {
        payload: jsonPayload as ExtractSuccessPayload,
        errorMessage: null,
        status: response.status,
        retryable: false,
        elapsedMs: Date.now() - startedAt,
      };
    }

    return {
      payload: null,
      errorMessage:
        jsonPayload?.error ||
        `Online extraction failed (HTTP ${response.status}). Please retry.`,
      status: response.status,
      retryable:
        Boolean(jsonPayload?.retryable) ||
        response.status === 503 ||
        response.status === 504,
      elapsedMs: Date.now() - startedAt,
    };
  } catch (err: unknown) {
    if (userSignal?.aborted) {
      throw new DOMException('Extraction cancelled by user.', 'AbortError');
    }
    if (timedOut) {
      return {
        payload: null,
        errorMessage:
          'Online extraction timed out while waiting for the server response. Please retry in a few seconds.',
        status: 504,
        retryable: false,
        elapsedMs: Date.now() - startedAt,
      };
    }
    const e = err as {message?: string};
    return {
      payload: null,
      errorMessage:
        e?.message || 'Network connection interrupted during online extraction. Please retry.',
      status: 0,
      retryable: true,
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timeoutTimer);
    clearInterval(ticker);
    userSignal?.removeEventListener('abort', onUserAbort);
  }
}

async function runSingleExtractRequest(
  file: File,
  mimeType: string,
  userSignal: AbortSignal | undefined,
  onProgress: ((progress: ExtractionProgress) => void) | undefined,
  isRetry: boolean,
): Promise<AttemptOutcome> {
  const startedAt = Date.now();
  let lastPercent = isRetry ? 20 : 14;

  const emitProgress = (percent: number, message: string) => {
    lastPercent = Math.max(lastPercent, Math.min(95, Math.round(percent)));
    onProgress?.({
      stage: lastPercent >= 90 ? 'parsing-fields' : 'extracting-text',
      currentPage: 1,
      totalPages: 1,
      percent: lastPercent,
      message,
    });
  };

  let jobId: string | null = null;
  let cancelNotified = false;

  const notifyServerCancel = () => {
    if (!jobId || cancelNotified) return;
    cancelNotified = true;
    void fetch(`/api/extract/cancel/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  };

  const onUserAbort = () => notifyServerCancel();
  userSignal?.addEventListener('abort', onUserAbort, {once: true});

  try {
    // Step 1: Stream raw binary file directly into server RAM job (33% smaller & zero browser base64 delay)
    const startRes = await uploadBinaryWithProgress(
      '/api/extract/start',
      file,
      mimeType,
      userSignal,
      UPLOAD_START_TIMEOUT_MS,
      (ratio) => {
        const uploadPct = Math.round(12 + ratio * 12);
        emitProgress(
          uploadPct,
          ratio >= 0.99
            ? 'Document uploaded — starting fast extraction...'
            : `Uploading document (${Math.round(ratio * 100)}%)...`,
        );
      },
    );

    if (startRes.status === 404) {
      return await runDirectBinaryFallback(file, mimeType, userSignal, onProgress, startedAt, lastPercent);
    }

    const startJson = startRes.json as (Partial<ExtractJobStartResponse> & {error?: string}) | null;
    if (startRes.status >= 400 || !startJson?.ok || !startJson.jobId) {
      return {
        payload: null,
        errorMessage:
          startJson?.error ||
          `Unable to start online extraction (HTTP ${startRes.status}). Please retry.`,
        status: startRes.status,
        retryable: startRes.status === 503 || startRes.status === 502 || startRes.status === 504,
        elapsedMs: Date.now() - startedAt,
      };
    }

    jobId = startJson.jobId;
    emitProgress(
      startJson.percent ?? 26,
      startJson.message || 'Document received in RAM — starting fast extraction...',
    );

    // Step 2: Event-driven short long-polling (0ms lag on progress/completion; max 1.5s per tiny JSON request)
    let consecutivePollErrors = 0;

    while (true) {
      if (userSignal?.aborted) {
        notifyServerCancel();
        throw new DOMException('Extraction cancelled by user.', 'AbortError');
      }

      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs > CLIENT_JOB_TIMEOUT_MS) {
        notifyServerCancel();
        return {
          payload: null,
          errorMessage:
            'Online extraction timed out while waiting for the server response. Please retry in a few seconds.',
          status: 504,
          retryable: false,
          elapsedMs,
        };
      }

      let pollRes: Response;
      try {
        const pollController = new AbortController();
        const pollTimer = setTimeout(() => pollController.abort(), 12_000);
        const linkAbort = () => pollController.abort();
        userSignal?.addEventListener('abort', linkAbort, {once: true});
        try {
          pollRes = await fetch(
            `/api/extract/status/${encodeURIComponent(jobId)}?wait=${LONG_POLL_WAIT_MS}&since=${lastPercent}`,
            {
              method: 'GET',
              cache: 'no-store',
              headers: {Accept: 'application/json'},
              signal: pollController.signal,
            },
          );
        } finally {
          clearTimeout(pollTimer);
          userSignal?.removeEventListener('abort', linkAbort);
        }
      } catch {
        if (userSignal?.aborted) {
          notifyServerCancel();
          throw new DOMException('Extraction cancelled by user.', 'AbortError');
        }
        consecutivePollErrors++;
        if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
          return {
            payload: null,
            errorMessage: 'Network connection interrupted while checking extraction progress. Please retry.',
            status: 0,
            retryable: true,
            elapsedMs: Date.now() - startedAt,
          };
        }
        await sleepAbortable(300, userSignal);
        continue;
      }

      if (pollRes.status === 404) {
        jobId = null;
        return await runDirectBinaryFallback(file, mimeType, userSignal, onProgress, startedAt, lastPercent);
      }

      let statusData: ExtractJobStatusResponse | null = null;
      try {
        statusData = (await pollRes.json()) as ExtractJobStatusResponse;
      } catch {
        statusData = null;
      }

      if (!statusData) {
        consecutivePollErrors++;
        if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
          return {
            payload: null,
            errorMessage: 'Received an unexpected response while checking extraction progress. Please retry.',
            status: pollRes.status || 502,
            retryable: true,
            elapsedMs: Date.now() - startedAt,
          };
        }
        await sleepAbortable(300, userSignal);
        continue;
      }

      consecutivePollErrors = 0;

      if (statusData.status === 'running') {
        emitProgress(statusData.percent, statusData.message);
        continue;
      }

      if (statusData.status === 'done' && statusData.ok && statusData.extracted) {
        jobId = null;
        return {
          payload: statusData,
          errorMessage: null,
          status: 200,
          retryable: false,
          elapsedMs: Date.now() - startedAt,
        };
      }

      if (statusData.status === 'error') {
        jobId = null;
        return {
          payload: null,
          errorMessage: statusData.error || 'Online extraction failed. Please retry.',
          status: statusData.statusCode || 502,
          retryable: Boolean(statusData.retryable),
          elapsedMs: Date.now() - startedAt,
        };
      }
    }
  } catch (err: unknown) {
    if (userSignal?.aborted) {
      notifyServerCancel();
      throw new DOMException('Extraction cancelled by user.', 'AbortError');
    }
    const e = err as {name?: string; message?: string};
    if (e?.name === 'TimeoutError') {
      return {
        payload: null,
        errorMessage:
          'Uploading the document took too long. Check your internet connection or try a smaller PDF.',
        status: 504,
        retryable: false,
        elapsedMs: Date.now() - startedAt,
      };
    }
    return {
      payload: null,
      errorMessage:
        e?.message || 'Network connection interrupted during online extraction. Please retry.',
      status: 0,
      retryable: true,
      elapsedMs: Date.now() - startedAt,
    };
  } finally {
    userSignal?.removeEventListener('abort', onUserAbort);
  }
}

/**
 * Fast online-only document extraction pipeline powered by raw binary RAM upload
 * (/api/extract/start) + event-driven instant short long-polling (/api/extract/status/:jobId).
 */
export async function processDocumentOnline(
  file: File,
  options: PipelineOptions = {},
): Promise<FarmerRecord> {
  const {signal, onProgress} = options;

  const checkCancelled = () => {
    if (signal?.aborted) {
      throw new DOMException('Extraction cancelled by user.', 'AbortError');
    }
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Internet connection is required for online document extraction.');
  }

  onProgress?.({
    stage: 'validating',
    currentPage: 0,
    totalPages: 0,
    percent: 8,
    message: `Validating ${file.name}...`,
  });

  const validation = validateInputFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid input file.');
  }

  if (file.size > 20 * 1024 * 1024) {
    throw new Error('File exceeds the 20 MB online extraction limit.');
  }

  checkCancelled();
  const mimeType = inferMimeType(file);

  // Only read a local dataUrl for image files (in parallel with upload) for optional client portrait cropping
  const imageDataUrlPromise =
    validation.kind === 'image' ? fileToDataUrl(file).catch(() => '') : Promise.resolve('');

  onProgress?.({
    stage: 'extracting-text',
    currentPage: 1,
    totalPages: 1,
    percent: 12,
    message: 'Uploading document to server RAM...',
  });

  let outcome: AttemptOutcome | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    checkCancelled();
    outcome = await runSingleExtractRequest(file, mimeType, signal, onProgress, attempt > 0);

    if (outcome.payload) {
      break;
    }

    // Only auto-retry once if the first failure was a fast transient 503/network blip (never after a long timeout)
    const canAutoRetry =
      attempt === 0 &&
      outcome.retryable &&
      outcome.status !== 429 &&
      outcome.status !== 504 &&
      outcome.elapsedMs < FAST_RETRY_ELAPSED_LIMIT_MS;

    if (!canAutoRetry) {
      break;
    }

    onProgress?.({
      stage: 'extracting-text',
      currentPage: 1,
      totalPages: 1,
      percent: 22,
      message: 'Service briefly busy — retrying automatically...',
    });

    await sleepAbortable(1000, signal);
  }

  if (!outcome?.payload) {
    throw new Error(
      outcome?.errorMessage || 'Online extraction failed. Please check your file and retry.',
    );
  }

  const payload = outcome.payload;

  checkCancelled();
  onProgress?.({
    stage: 'parsing-fields',
    currentPage: 1,
    totalPages: 1,
    percent: 96,
    message: 'Finalizing farmer details, Bengali address & portrait...',
  });

  let extractedPhoto: string | null =
    typeof payload.extractedPhotoDataUrl === 'string' &&
    payload.extractedPhotoDataUrl.startsWith('data:image/')
      ? payload.extractedPhotoDataUrl
      : null;
  let previewDataUrl: string | undefined;
  if (validation.kind === 'image') {
    const dataUrl = await imageDataUrlPromise;
    if (dataUrl) {
      previewDataUrl = dataUrl;
      extractedPhoto =
        (await tryCropPortraitFromImage(dataUrl, payload.extracted.photoBox)) ?? extractedPhoto;
    }
  } else if (
    typeof payload.firstPageImageDataUrl === 'string' &&
    payload.firstPageImageDataUrl.startsWith('data:image/')
  ) {
    previewDataUrl = payload.firstPageImageDataUrl;
    if (!extractedPhoto && payload.extracted.photoBox) {
      const mappedBox = mapPdfPageBoxToImageBox(
        payload.extracted.photoBox,
        payload.firstPageImagePlacement,
      );
      extractedPhoto =
        (await tryCropPortraitFromImage(payload.firstPageImageDataUrl, mappedBox)) ?? null;
    }
  }

  const recordId = `farmer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const record = normalizeOnlineExtractionPayload(
    recordId,
    file.name,
    payload.extracted,
    extractedPhoto,
    previewDataUrl,
  );

  onProgress?.({
    stage: 'complete',
    currentPage: record.sourcePageCount,
    totalPages: record.sourcePageCount,
    percent: 100,
    message: 'Online extraction complete. Ready for verification.',
  });

  return record;
}
