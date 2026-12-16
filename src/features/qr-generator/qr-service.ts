import QRCode from 'qrcode';
import type {FarmerRecord} from '../../types/farmer';
import type {QRCodeConfig} from '../../types/template';

/**
 * Builds a privacy-safe local QR code payload.
 * Never includes Aadhaar, full mobile number, or full residential address by default.
 * Never pretends to link to a government verification portal.
 */
export function buildQrPayload(record: FarmerRecord, config: QRCodeConfig): string {
  if (!config.enabled) return '';

  if (config.mode === 'custom') {
    return config.customText.trim() || 'FARMER-INFO-CARD';
  }

  if (config.mode === 'selected-fields') {
    const parts: string[] = ['INFO-CARD'];
    for (const field of config.includeFields) {
      const value = record[field];
      if (typeof value === 'string' && value.trim()) {
        const labelMap: Record<typeof field, string> = {
          enrollmentNumber: 'ENR',
          farmerId: 'FID',
          farmerNameEnglish: 'NAME',
          village: 'VILL',
          district: 'DIST',
          state: 'STATE',
        };
        parts.push(`${labelMap[field]}:${value.trim()}`);
      }
    }
    return parts.join('|');
  }

  // Default: non-sensitive card reference only
  const refCode =
    record.farmerId.trim() ||
    record.enrollmentNumber.trim() ||
    record.id.slice(-8).toUpperCase();
  return `FARMER-INFO-REF:${refCode}`;
}

export async function generateQrDataUrl(
  payload: string,
  config: Pick<QRCodeConfig, 'foregroundColor' | 'backgroundColor'>,
  pixelSize = 320,
): Promise<string> {
  const safeText = payload.trim() || 'FARMER-INFO-CARD';
  return QRCode.toDataURL(safeText, {
    width: pixelSize,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: config.foregroundColor || '#1c1917',
      light: config.backgroundColor || '#ffffff',
    },
  });
}
