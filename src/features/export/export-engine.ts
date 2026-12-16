import {jsPDF} from 'jspdf';
import JSZip from 'jszip';
import type {FarmerRecord} from '../../types/farmer';
import type {CardSide, CardTemplate, ExportOptions} from '../../types/template';
import {renderCardToCanvas} from '../card-generator/card-renderer';
import {CR80_HEIGHT_MM, CR80_WIDTH_MM} from '../card-generator/default-templates';

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  dpi: 300,
  includeBleedAndCropMarks: true,
  bleedMm: 2,
  safeMarginMm: 3,
  pageSize: 'a4',
  includePersonalInfoInFilename: false,
  a4CardsPerPage: 8,
};

function sanitizeFilenameSegment(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

/**
 * Generates privacy-respecting export filenames.
 * Excludes farmer personal name unless the user explicitly enables it.
 */
export function buildExportBaseFilename(
  record: FarmerRecord,
  includePersonalInfo: boolean,
): string {
  const shortId = record.id.slice(-6);
  if (!includePersonalInfo) {
    return `farmer-info-card-${shortId}`;
  }
  const nameSlug = sanitizeFilenameSegment(record.farmerNameEnglish || 'farmer');
  const refSlug = sanitizeFilenameSegment(record.farmerId || record.enrollmentNumber || shortId);
  return `farmer-card-${nameSlug}-${refSlug}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode card canvas as PNG.'));
    }, 'image/png');
  });
}

function drawCropMarks(
  pdf: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  markLen = 3.5,
  offset = 1.2,
): void {
  pdf.setDrawColor(90, 90, 90);
  pdf.setLineWidth(0.15);

  // Top-left
  pdf.line(x - offset - markLen, y, x - offset, y);
  pdf.line(x, y - offset - markLen, x, y - offset);
  // Top-right
  pdf.line(x + w + offset, y, x + w + offset + markLen, y);
  pdf.line(x + w, y - offset - markLen, x + w, y - offset);
  // Bottom-left
  pdf.line(x - offset - markLen, y + h, x - offset, y + h);
  pdf.line(x, y + h + offset, x, y + h + offset + markLen);
  // Bottom-right
  pdf.line(x + w + offset, y + h, x + w + offset + markLen, y + h);
  pdf.line(x + w, y + h + offset, x + w, y + h + offset + markLen);
}

export async function exportCardSidePng(
  template: CardTemplate,
  record: FarmerRecord,
  side: CardSide,
  options: ExportOptions,
): Promise<string> {
  const canvas = await renderCardToCanvas(template, record, side, options.dpi);
  const blob = await canvasToPngBlob(canvas);
  const filename = `${buildExportBaseFilename(record, options.includePersonalInfoInFilename)}-${side}.png`;
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function generateTwoSidedCr80PdfBlob(
  template: CardTemplate,
  record: FarmerRecord,
  options: ExportOptions,
): Promise<Blob> {
  const w = template.dimensionsMm.width || CR80_WIDTH_MM;
  const h = template.dimensionsMm.height || CR80_HEIGHT_MM;

  const [frontCanvas, backCanvas] = await Promise.all([
    renderCardToCanvas(template, record, 'front', options.dpi),
    renderCardToCanvas(template, record, 'back', options.dpi),
  ]);

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [w, h],
    compress: true,
  });

  pdf.addImage(frontCanvas.toDataURL('image/png'), 'PNG', 0, 0, w, h, undefined, 'FAST');
  pdf.addPage([w, h], 'landscape');
  pdf.addImage(backCanvas.toDataURL('image/png'), 'PNG', 0, 0, w, h, undefined, 'FAST');

  return pdf.output('blob');
}

export async function exportTwoSidedPdf(
  template: CardTemplate,
  record: FarmerRecord,
  options: ExportOptions,
): Promise<string> {
  const blob = await generateTwoSidedCr80PdfBlob(template, record, options);
  const filename = `${buildExportBaseFilename(record, options.includePersonalInfoInFilename)}-cr80-two-sided.pdf`;
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function exportPrintReadyPdf(
  template: CardTemplate,
  record: FarmerRecord,
  options: ExportOptions,
): Promise<string> {
  const cardW = template.dimensionsMm.width || CR80_WIDTH_MM;
  const cardH = template.dimensionsMm.height || CR80_HEIGHT_MM;
  const bleed = options.includeBleedAndCropMarks ? options.bleedMm : 0;

  const [frontCanvas, backCanvas] = await Promise.all([
    renderCardToCanvas(template, record, 'front', options.dpi),
    renderCardToCanvas(template, record, 'back', options.dpi),
  ]);

  const pageDims: Record<ExportOptions['pageSize'], [number, number]> = {
    cr80: [cardW + bleed * 2 + 12, cardH + bleed * 2 + 12],
    a4: [210, 297],
    letter: [215.9, 279.4],
  };

  const [pw, ph] = pageDims[options.pageSize];
  const orientation = pw >= ph ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pw, ph],
    compress: true,
  });

  const drawCenteredCard = (dataUrl: string, label: string) => {
    const x = (pw - cardW) / 2;
    const y = (ph - cardH) / 2;

    // Optional bleed border box
    if (bleed > 0) {
      pdf.setFillColor(255, 255, 255);
      pdf.rect(x - bleed, y - bleed, cardW + bleed * 2, cardH + bleed * 2, 'F');
    }

    pdf.addImage(dataUrl, 'PNG', x, y, cardW, cardH, undefined, 'FAST');

    if (options.includeBleedAndCropMarks) {
      drawCropMarks(pdf, x, y, cardW, cardH);
    }

    if (options.pageSize !== 'cr80') {
      pdf.setFontSize(8);
      pdf.setTextColor(100, 100, 100);
      pdf.text(
        `${label} — CR80 (${cardW.toFixed(2)} × ${cardH.toFixed(2)} mm) · Print at 100% / Actual Size`,
        pw / 2,
        y + cardH + 11,
        {align: 'center'},
      );
    }
  };

  drawCenteredCard(frontCanvas.toDataURL('image/png'), 'FRONT SIDE');
  pdf.addPage([pw, ph], orientation);
  drawCenteredCard(backCanvas.toDataURL('image/png'), 'BACK SIDE');

  const blob = pdf.output('blob');
  const filename = `${buildExportBaseFilename(record, options.includePersonalInfoInFilename)}-print-ready-${options.pageSize}.pdf`;
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Generates an A4 multi-card print sheet (2 columns × 4 rows = 8 cards per A4 page,
 * or 4 cards per page) with Front pages and aligned Back pages for duplex printing.
 */
export async function exportA4MultiCardSheet(
  template: CardTemplate,
  records: FarmerRecord[],
  options: ExportOptions,
): Promise<string> {
  if (records.length === 0) {
    throw new Error('Select at least one verified farmer record to generate an A4 sheet.');
  }

  const cardW = template.dimensionsMm.width || CR80_WIDTH_MM;
  const cardH = template.dimensionsMm.height || CR80_HEIGHT_MM;
  const cols = 2;
  const rows = options.a4CardsPerPage === 4 ? 2 : 4;
  const perPage = cols * rows;
  const pageW = 210;
  const pageH = 297;
  const gapX = 12;
  const gapY = rows === 4 ? 12 : 24;

  const gridW = cols * cardW + (cols - 1) * gapX;
  const gridH = rows * cardH + (rows - 1) * gapY;
  const startX = (pageW - gridW) / 2;
  const startY = (pageH - gridH) / 2;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const chunks: FarmerRecord[][] = [];
  for (let i = 0; i < records.length; i += perPage) {
    chunks.push(records.slice(i, i + perPage));
  }

  for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
    const chunk = chunks[chunkIdx];
    if (chunkIdx > 0) pdf.addPage('a4', 'portrait');

    const rendered = await Promise.all(
      chunk.map(async (rec) => ({
        front: (await renderCardToCanvas(template, rec, 'front', options.dpi)).toDataURL('image/png'),
        back: (await renderCardToCanvas(template, rec, 'back', options.dpi)).toDataURL('image/png'),
      })),
    );

    // Front page
    pdf.setFontSize(8);
    pdf.setTextColor(90, 90, 90);
    pdf.text(
      `Farmer ID Studio — A4 Sheet ${chunkIdx + 1} (Front) · CR80 85.60 × 53.98 mm · Print at 100%`,
      pageW / 2,
      10,
      {align: 'center'},
    );

    rendered.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      pdf.addImage(item.front, 'PNG', x, y, cardW, cardH, undefined, 'FAST');
      if (options.includeBleedAndCropMarks) {
        drawCropMarks(pdf, x, y, cardW, cardH, 3, 1);
      }
    });

    // Back page (mirrored columns for standard long-edge duplex flip)
    pdf.addPage('a4', 'portrait');
    pdf.setFontSize(8);
    pdf.setTextColor(90, 90, 90);
    pdf.text(
      `Farmer ID Studio — A4 Sheet ${chunkIdx + 1} (Back — Duplex Mirrored) · CR80 85.60 × 53.98 mm`,
      pageW / 2,
      10,
      {align: 'center'},
    );

    rendered.forEach((item, idx) => {
      const col = cols - 1 - (idx % cols);
      const row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      pdf.addImage(item.back, 'PNG', x, y, cardW, cardH, undefined, 'FAST');
      if (options.includeBleedAndCropMarks) {
        drawCropMarks(pdf, x, y, cardW, cardH, 3, 1);
      }
    });
  }

  const blob = pdf.output('blob');
  const filename = `farmer-info-cards-a4-sheet-${records.length}-cards.pdf`;
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Bulk ZIP export: renders each approved farmer record independently into its own folder
 * containing front PNG, back PNG, and two-sided CR80 PDF. Never merges two farmers' records.
 */
export async function exportBulkCardsZip(
  template: CardTemplate,
  records: FarmerRecord[],
  options: ExportOptions,
  onProgress?: (completed: number, total: number) => void,
): Promise<string> {
  if (records.length === 0) {
    throw new Error('No approved farmer records available for ZIP export.');
  }

  const zip = new JSZip();

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const base = buildExportBaseFilename(rec, options.includePersonalInfoInFilename);
    const folder = zip.folder(`${String(i + 1).padStart(2, '0')}-${base}`);

    const [frontCanvas, backCanvas, pdfBlob] = await Promise.all([
      renderCardToCanvas(template, rec, 'front', options.dpi),
      renderCardToCanvas(template, rec, 'back', options.dpi),
      generateTwoSidedCr80PdfBlob(template, rec, options),
    ]);

    const [frontBlob, backBlob] = await Promise.all([
      canvasToPngBlob(frontCanvas),
      canvasToPngBlob(backCanvas),
    ]);

    folder?.file(`${base}-front.png`, frontBlob);
    folder?.file(`${base}-back.png`, backBlob);
    folder?.file(`${base}-cr80-two-sided.pdf`, pdfBlob);

    onProgress?.(i + 1, records.length);
  }

  const zipBlob = await zip.generateAsync({type: 'blob'});
  const filename = `farmer-info-cards-batch-${records.length}.zip`;
  triggerBlobDownload(zipBlob, filename);
  return filename;
}
