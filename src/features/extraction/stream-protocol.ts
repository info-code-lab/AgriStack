import type {OnlineExtractionPayload} from './online-normalizer';

export interface PageImagePlacement {
  leftRatio: number;
  topRatio: number;
  widthRatio: number;
  heightRatio: number;
}

export interface ExtractSuccessPayload {
  ok: true;
  fileName: string;
  engine: 'online-multimodal' | 'online-text' | 'server-ram-parser';
  extractedPhotoDataUrl: string | null;
  firstPageImageDataUrl: string | null;
  firstPageImagePlacement: PageImagePlacement | null;
  extracted: OnlineExtractionPayload;
}

export type ExtractStreamEvent =
  | {
      type: 'progress';
      percent: number;
      message: string;
    }
  | ({
      type: 'result';
    } & ExtractSuccessPayload)
  | {
      type: 'error';
      status: number;
      error: string;
      retryable?: boolean;
    };

export interface ExtractJobStartResponse {
  ok: true;
  jobId: string;
  percent: number;
  message: string;
}

export type ExtractJobStatusResponse =
  | {
      ok: true;
      status: 'running';
      percent: number;
      message: string;
      elapsedSec: number;
    }
  | ({
      status: 'done';
    } & ExtractSuccessPayload)
  | {
      ok: false;
      status: 'error';
      statusCode: number;
      error: string;
      retryable: boolean;
    };

/**
 * Pure NDJSON chunk splitter that handles arbitrary TCP/stream boundaries cleanly.
 */
export function parseNdjsonChunk(
  previousRemainder: string,
  incomingChunk: string,
): {events: ExtractStreamEvent[]; remainder: string} {
  const combined = previousRemainder + incomingChunk;
  const lines = combined.split('\n');
  const remainder = lines.pop() ?? '';
  const events: ExtractStreamEvent[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as ExtractStreamEvent;
      if (parsed && typeof parsed === 'object' && typeof parsed.type === 'string') {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed partial/heartbeat lines
    }
  }

  return {events, remainder};
}

/**
 * Smoothly maps streamed JSON byte volume from Gemini into 42%..91%
 * so the progress bar moves continuously with real received data.
 */
export function computeStreamingPercent(receivedBytes: number, pageCount = 1): number {
  const safeBytes = Math.max(0, receivedBytes);
  const safePages = Math.max(1, Math.min(25, pageCount || 1));
  const expectedBytes = 1400 + safePages * 1500;
  const ratio = 1 - Math.exp((-2.4 * safeBytes) / expectedBytes);
  return Math.min(91, Math.max(42, Math.round(42 + ratio * 49)));
}

/**
 * Computes monotonic progress while awaiting a non-streaming fallback response
 * (asymptotically approaches ceiling without ever freezing early at 28%).
 */
export function computeWaitingPercent(
  elapsedMs: number,
  startPercent = 30,
  ceilingPercent = 88,
): number {
  const safeMs = Math.max(0, elapsedMs);
  const ratio = 1 - Math.exp(-safeMs / 16_000);
  return Math.min(
    ceilingPercent,
    Math.max(startPercent, Math.round(startPercent + ratio * (ceilingPercent - startPercent))),
  );
}
