import type {FarmerRecord} from '../../types/farmer';
import type {CardElement, CardSide, CardTemplate, FarmerFieldBinding} from '../../types/template';
import {buildQrPayload, generateQrDataUrl} from '../qr-generator/qr-service';

export function mmToPx(mm: number, dpi: number): number {
  return Math.round((mm / 25.4) * dpi);
}

export function formatTodayDmy(now: Date = new Date()): string {
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Resolves a FarmerRecord field binding cleanly while respecting template privacy rules
 * (Aadhaar hidden by default, contact optional on back, missing fields never fabricated).
 */
export function resolveFarmerFieldValue(
  record: FarmerRecord | null,
  binding: FarmerFieldBinding,
  template: CardTemplate,
): string {
  if (binding === 'disclaimer') {
    return '';
  }
  if (binding === 'websiteUrl') {
    return (template.websiteUrl ?? 'www.wbfr.agristack.gov.in').trim();
  }
  if (binding === 'helplineText') {
    return (template.helplineText ?? '').trim();
  }
  if (binding === 'downloadDate') {
    return formatTodayDmy();
  }

  if (!record) {
    // Preview placeholder only in Template Studio when no active farmer record is loaded
    const studioLabels: Record<FarmerFieldBinding, string> = {
      farmerNameEnglish: '[Farmer Name — English]',
      farmerNameLocal: '[কৃষকের নাম — Local]',
      gender: '[Gender]',
      dateOfBirth: '[DD/MM/YYYY]',
      casteCategory: '[Category]',
      areaClassification: '[Rural / Urban]',
      farmerId: '[Farmer ID if present]',
      enrollmentNumber: '[Enrollment No.]',
      registrationDate: '[DD/MM/YYYY]',
      approvalDate: '[DD/MM/YYYY]',
      downloadDate: formatTodayDmy(),
      identifierNameEnglish: '[Guardian Name]',
      mobileNumber: '[Optional Mobile]',
      fullAddress: '[Village, Post Office, Sub-District, District, State - PIN]',
      careOfAddress: 'C/O [Guardian Name], [Village, District, State, PIN]',
      villagePostDist: '[Village, PO, District]',
      statePin: '[State - PIN]',
      farmerType: '[Farmer Type]',
      totalLandSummary: '[Total Area & Count]',
      totalLandRecords: '[Count]',
      aadhaarOptional: '[Hidden by Default]',
      websiteUrl: template.websiteUrl ?? 'www.wbfr.agristack.gov.in',
      helplineText: template.helplineText ?? '',
      disclaimer: '',
    };
    return studioLabels[binding];
  }

  // Strictly block Aadhaar unless explicitly enabled AND non-empty
  if (binding === 'aadhaarOptional') {
    if (!template.includeAadhaarOnFront || !record.aadhaarOptional.trim()) {
      return '';
    }
    return record.aadhaarOptional.trim();
  }

  // Optional contact on back side
  if (binding === 'mobileNumber') {
    if (!template.includeContactOnBack) return '';
    return record.mobileNumber.trim();
  }

  const dedupeAddressParts = (address: string): string => {
    const rawParts = address
      .split(/[,،]+/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const deduped: string[] = [];
    for (const part of rawParts) {
      const prev = deduped[deduped.length - 1];
      if (!prev || prev.toLowerCase() !== part.toLowerCase()) {
        deduped.push(part);
      }
    }
    return deduped.join(', ');
  };

  const appendMissingLocationParts = (baseAddress: string): string => {
    const cleanedBase = dedupeAddressParts(baseAddress);
    const lowerBase = cleanedBase.toLowerCase();
    const extras = [
      record.subDistrict.trim(),
      record.district.trim(),
      record.state.trim(),
      record.pinCode.trim(),
    ].filter((part) => {
      if (!part) return false;
      const needle = part.toLowerCase();
      // Skip if the address already mentions this locality (e.g. "JHALDA" already covers "Jhalda - I")
      if (lowerBase.includes(needle)) return false;
      const baseWord = needle.replace(/\s*-\s*[ivx\d]+$/i, '').trim();
      if (baseWord.length >= 3 && lowerBase.includes(baseWord)) return false;
      return true;
    });
    return [cleanedBase, ...extras].filter(Boolean).join(', ');
  };

  let raw = '';
  switch (binding) {
    case 'approvalDate': {
      raw =
        record.approvalDate.trim() ||
        record.consentDate.trim() ||
        record.registrationDate.trim();
      break;
    }
    case 'areaClassification': {
      const explicit = record.areaClassification.trim();
      if (explicit) {
        raw = explicit;
      } else {
        const loc = [
          record.addressEnglish,
          record.addressLocal,
          record.village,
          record.subDistrict,
          record.district,
          record.landRecords[0]?.village ?? '',
        ]
          .filter(Boolean)
          .join(' ');
        if (
          /\b(urban|municipality|municipal|corporation|ward\s*no\.?|town|nagar\s*nigam|paurasabha)\b|পৌরসভা|নগর/i.test(
            loc,
          )
        ) {
          raw = 'Urban';
        } else if (loc.trim() || record.landRecords.length > 0 || record.farmerType.trim()) {
          raw = 'Rural';
        }
      }
      break;
    }
    case 'careOfAddress': {
      const guardian =
        record.careOfName.trim() ||
        record.identifierNameEnglish.trim() ||
        record.identifierNameLocal.trim();
      const careOfPrefix = guardian ? `C/O ${guardian}` : '';
      const structuredParts = [
        record.village.trim() ? `Vill-${record.village.trim()}` : '',
        record.postOffice.trim() ? `PO-${record.postOffice.trim()}` : '',
        record.subDistrict.trim(),
        record.district.trim() ? `District-${record.district.trim()}` : '',
        record.state.trim(),
        record.pinCode.trim(),
      ].filter(Boolean);

      const primaryAddress = record.addressEnglish.trim() || record.addressLocal.trim();
      if (primaryAddress) {
        const hasCareOfAlready = /^c\/o\b/i.test(primaryAddress);
        const enriched = appendMissingLocationParts(primaryAddress);
        raw = [hasCareOfAlready ? '' : careOfPrefix, enriched].filter(Boolean).join(', ');
      } else {
        raw = [careOfPrefix, ...structuredParts].filter(Boolean).join(', ');
      }
      break;
    }
    case 'fullAddress': {
      const primaryAddress = record.addressEnglish.trim() || record.addressLocal.trim();
      if (primaryAddress) {
        raw = appendMissingLocationParts(primaryAddress);
      } else {
        raw = [
          record.careOfName ? `C/O ${record.careOfName}` : '',
          record.village,
          record.postOffice ? `PO: ${record.postOffice}` : '',
          record.policeStation ? `PS: ${record.policeStation}` : '',
          record.subDistrict,
          record.district,
          record.state,
          record.pinCode ? `PIN: ${record.pinCode}` : '',
        ]
          .filter((v) => v && v.trim())
          .join(', ');
      }
      break;
    }
    case 'villagePostDist': {
      raw = [record.village, record.postOffice, record.district].filter(Boolean).join(', ');
      break;
    }
    case 'statePin': {
      raw = [record.state, record.pinCode].filter(Boolean).join(' - ');
      break;
    }
    case 'totalLandSummary': {
      const areaPart = record.totalLandArea.trim()
        ? `${record.totalLandArea.trim()} ${record.totalLandAreaUnit.trim()}`.trim()
        : '';
      const countVal =
        record.landRecords.length > 0 ? record.landRecords.length : record.totalLandRecords;
      const countPart = countVal !== null ? `${countVal} ${countVal === 1 ? 'Parcel' : 'Parcels'}` : '';
      raw = [areaPart, countPart].filter(Boolean).join(' · ');
      break;
    }
    case 'totalLandRecords': {
      const c = record.landRecords.length > 0 ? record.landRecords.length : record.totalLandRecords;
      raw = c !== null ? String(c) : '';
      break;
    }
    default: {
      const val = record[binding as keyof FarmerRecord];
      raw = typeof val === 'string' ? val.trim() : '';
      break;
    }
  }

  if (!raw) {
    return template.missingFieldBehavior === 'not-available' ? 'Not available' : '';
  }

  return raw;
}

function getCanvasFontFamily(family: CardElement['fontFamily']): string {
  switch (family) {
    case 'serif':
      return 'Georgia, "Times New Roman", "Noto Sans Bengali", serif';
    case 'display':
      return '"Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif';
    case 'mono':
      return '"IBM Plex Mono", ui-monospace, monospace';
    case 'bengali':
      return '"Noto Sans Bengali", Georgia, sans-serif';
    case 'sans':
    default:
      return '"DM Sans", "Noto Sans Bengali", system-ui, sans-serif';
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (maxLines <= 1) return [text];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  return lines;
}

/**
 * Draws soft, translucent vector wheat-stalk botanical artwork locally on the card background.
 */
function drawWheatBackdrop(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  scale: number,
  variant: 'wheat-right' | 'wheat-left',
): void {
  ctx.save();

  // Subtle warm paper gradient wash
  const grad = ctx.createLinearGradient(0, 0, widthPx, heightPx);
  if (variant === 'wheat-right') {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.6, 'rgba(236, 234, 206, 0.14)');
    grad.addColorStop(1, 'rgba(205, 212, 165, 0.24)');
  } else {
    grad.addColorStop(0, 'rgba(205, 212, 165, 0.22)');
    grad.addColorStop(0.45, 'rgba(236, 234, 206, 0.12)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, widthPx, heightPx);

  const drawWheatEar = (
    baseXmm: number,
    baseYmm: number,
    lengthMm: number,
    angleDeg: number,
    alpha: number,
    earScale: number,
  ) => {
    ctx.save();
    ctx.translate(baseXmm * scale, baseYmm * scale);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.globalAlpha = alpha;

    // Stalk
    ctx.strokeStyle = '#9ea86a';
    ctx.lineWidth = 0.38 * earScale * scale;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(1.2 * earScale * scale, -lengthMm * 0.5 * scale, 0, -lengthMm * scale);
    ctx.stroke();

    // Wheat grains paired along the upper 65% of the stalk
    const grainCount = 9;
    for (let i = 0; i < grainCount; i++) {
      const t = 0.28 + (i / grainCount) * 0.68;
      const gy = -lengthMm * t * scale;
      const gx = Math.sin(t * Math.PI) * 0.45 * earScale * scale;
      const gw = (1.15 - i * 0.04) * earScale * scale;
      const gh = (2.35 - i * 0.07) * earScale * scale;

      for (const dir of [-1, 1]) {
        ctx.save();
        ctx.translate(gx + dir * 0.4 * earScale * scale, gy);
        ctx.rotate(dir * 0.52);
        ctx.fillStyle = i % 2 === 0 ? '#b7bd7e' : '#c9c484';
        ctx.beginPath();
        ctx.ellipse(0, -gh * 0.4, gw * 0.5, gh * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Fine whisker/awn
        ctx.strokeStyle = '#aeb373';
        ctx.lineWidth = 0.14 * earScale * scale;
        ctx.beginPath();
        ctx.moveTo(0, -gh * 0.85);
        ctx.lineTo(dir * 0.7 * earScale * scale, -gh * 1.9);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  };

  if (variant === 'wheat-right') {
    drawWheatEar(76.5, 55.0, 38, -14, 0.22, 1.05);
    drawWheatEar(83.5, 54.0, 42, -7, 0.18, 1.1);
    drawWheatEar(69.5, 55.5, 31, -24, 0.16, 0.92);
    drawWheatEar(60.0, 56.0, 26, -33, 0.12, 0.85);
  } else {
    drawWheatEar(9.0, 55.0, 41, 14, 0.22, 1.05);
    drawWheatEar(2.5, 54.5, 43, 6, 0.18, 1.08);
    drawWheatEar(16.0, 55.5, 33, 25, 0.16, 0.92);
    drawWheatEar(25.5, 56.0, 26, 36, 0.12, 0.84);
  }

  ctx.restore();
}

/**
 * Draws the stylized vector "AgriStack" wordmark (deep green or white "Agri" + dual-leaf green "S" + golden "tack").
 */
function drawAgriStackWordmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  lightOnDark = false,
): void {
  ctx.save();
  const fontSize = h * 0.58;
  const centerY = y + h * 0.56;
  ctx.font = `700 ${fontSize}px ${getCanvasFontFamily('display')}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // "Agri" in deep forest green (or crisp white on dark green headers)
  ctx.fillStyle = lightOnDark ? '#ffffff' : '#14532d';
  const agriText = 'Agri';
  ctx.fillText(agriText, x, centerY);
  const agriW = ctx.measureText(agriText).width;

  // Tiny leaf accent near "i"
  ctx.fillStyle = lightOnDark ? '#86efac' : '#65a30d';
  ctx.beginPath();
  ctx.ellipse(x + agriW - 0.55 * scale, centerY - fontSize * 0.44, 0.45 * scale, 0.24 * scale, -0.5, 0, Math.PI * 2);
  ctx.fill();

  // Stylized dual-leaf "S" icon
  const sx = x + agriW + 0.55 * scale;
  const sw = 2.6 * scale;
  const sh = h * 0.82;
  const sy = y + (h - sh) / 2;

  ctx.save();
  ctx.translate(sx + sw / 2, sy + sh / 2);

  // Upper green curved leaf forming top of S
  ctx.fillStyle = lightOnDark ? '#4ade80' : '#4d7c0f';
  ctx.beginPath();
  ctx.moveTo(sw * 0.35, -sh * 0.46);
  ctx.bezierCurveTo(-sw * 0.55, -sh * 0.42, -sw * 0.45, -sh * 0.02, sw * 0.18, sh * 0.04);
  ctx.bezierCurveTo(-sw * 0.12, -sh * 0.12, -sw * 0.05, -sh * 0.32, sw * 0.35, -sh * 0.46);
  ctx.fill();

  // Lower bright-green leaf forming bottom of S
  ctx.fillStyle = lightOnDark ? '#a3e635' : '#65a30d';
  ctx.beginPath();
  ctx.moveTo(-sw * 0.35, sh * 0.46);
  ctx.bezierCurveTo(sw * 0.55, sh * 0.42, sw * 0.45, sh * 0.02, -sw * 0.18, -sh * 0.04);
  ctx.bezierCurveTo(sw * 0.12, sh * 0.12, sw * 0.05, sh * 0.32, -sw * 0.35, sh * 0.46);
  ctx.fill();

  // Subtle leaf vein highlight
  ctx.strokeStyle = lightOnDark ? '#ecfccb' : '#bef264';
  ctx.lineWidth = 0.16 * scale;
  ctx.beginPath();
  ctx.moveTo(sw * 0.22, -sh * 0.34);
  ctx.quadraticCurveTo(-sw * 0.18, -sh * 0.15, sw * 0.15, sh * 0.08);
  ctx.stroke();

  ctx.restore();

  // "tack" in golden yellow
  const tackX = sx + sw + 0.35 * scale;
  ctx.fillStyle = lightOnDark ? '#facc15' : '#eab308';
  ctx.fillText('tack', tackX, centerY, Math.max(4, x + w - tackX));

  ctx.restore();
}

/**
 * Draws a crisp vector farmer mascot emblem with turban and golden wheat stalks
 * for the top-right corner of the AgriStack Digital Green PVC header.
 */
function drawFarmerMascot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
): void {
  ctx.save();
  const cx = x + w * 0.42;
  const cy = y + h * 0.54;
  const u = Math.min(w, h) * 0.1;

  // Golden wheat stalks behind right shoulder
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 0.24 * scale;
  ctx.beginPath();
  ctx.moveTo(cx + u * 1.4, cy + u * 2.2);
  ctx.quadraticCurveTo(cx + u * 3.1, cy - u * 0.3, cx + u * 4.2, cy - u * 2.4);
  ctx.moveTo(cx + u * 1.6, cy + u * 2.4);
  ctx.quadraticCurveTo(cx + u * 3.6, cy + u * 0.4, cx + u * 4.8, cy - u * 1.1);
  ctx.stroke();

  ctx.fillStyle = '#fde047';
  const grains: Array<[number, number, number]> = [
    [3.1, -0.9, -0.5],
    [3.6, -1.6, -0.4],
    [4.1, -2.2, -0.3],
    [3.5, 0.2, -0.8],
    [4.2, -0.5, -0.7],
    [4.6, -1.0, -0.6],
  ];
  for (const [gx, gy, rot] of grains) {
    ctx.save();
    ctx.translate(cx + u * gx, cy + u * gy);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, u * 0.55, u * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // White kurta torso & folded namaste hands
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 0.16 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - u * 2.5, cy + u * 4.1);
  ctx.quadraticCurveTo(cx - u * 2.7, cy + u * 0.9, cx - u * 0.9, cy + u * 0.4);
  ctx.lineTo(cx + u * 0.9, cy + u * 0.4);
  ctx.quadraticCurveTo(cx + u * 2.7, cy + u * 0.9, cx + u * 2.5, cy + u * 4.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Folded hands accent
  ctx.fillStyle = '#f5cfa0';
  ctx.beginPath();
  ctx.ellipse(cx, cy + u * 2.0, u * 0.75, u * 1.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face
  ctx.fillStyle = '#f5cfa0';
  ctx.beginPath();
  ctx.arc(cx, cy - u * 1.3, u * 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Friendly mustache & eyes
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx - u * 0.45, cy - u * 1.45, u * 0.16, 0, Math.PI * 2);
  ctx.arc(cx + u * 0.45, cy - u * 1.45, u * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - u * 0.55, cy - u * 0.85);
  ctx.quadraticCurveTo(cx, cy - u * 1.15, cx + u * 0.55, cy - u * 0.85);
  ctx.stroke();

  // Saffron/orange turban
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.ellipse(cx, cy - u * 2.6, u * 1.55, u * 0.95, 0, Math.PI, Math.PI * 2);
  ctx.quadraticCurveTo(cx + u * 1.5, cy - u * 1.9, cx, cy - u * 2.1);
  ctx.quadraticCurveTo(cx - u * 1.5, cy - u * 1.9, cx - u * 1.55, cy - u * 2.6);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws crisp monochrome vector prefix icon (globe or telephone) for the classic back footer.
 */
function drawPrefixIcon(
  ctx: CanvasRenderingContext2D,
  icon: 'globe' | 'phone',
  cx: number,
  cy: number,
  sizePx: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const r = sizePx * 0.46;

  if (icon === 'globe') {
    ctx.lineWidth = Math.max(1, sizePx * 0.075);
    // Outer circle
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Vertical meridian ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.48, r, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Center vertical line
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();
    // Horizontal equator & latitudes
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx - r * 0.85, cy - r * 0.46);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.46);
    ctx.moveTo(cx - r * 0.85, cy + r * 0.46);
    ctx.lineTo(cx + r * 0.85, cy + r * 0.46);
    ctx.stroke();
  } else {
    // Classic desk telephone silhouette
    ctx.lineWidth = Math.max(1, sizePx * 0.11);
    ctx.lineCap = 'round';
    // Handset arch
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.1, r * 0.78, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    // Handset earpieces
    ctx.beginPath();
    ctx.roundRect(cx - r * 0.9, cy - r * 0.5, r * 0.45, r * 0.42, r * 0.14);
    ctx.roundRect(cx + r * 0.45, cy - r * 0.5, r * 0.45, r * 0.42, r * 0.14);
    ctx.fill();
    // Base body
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.52, cy - r * 0.05);
    ctx.lineTo(cx + r * 0.52, cy - r * 0.05);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.82);
    ctx.lineTo(cx - r * 0.72, cy + r * 0.82);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function getEightColumnTableDefinitions(
  variant: 'detailed-8col' | 'wbfr-8col',
): Array<{label: string; ratio: number}> {
  if (variant === 'wbfr-8col') {
    return [
      {label: 'State/UT', ratio: 0.12},
      {label: 'District', ratio: 0.115},
      {label: 'Sub District', ratio: 0.115},
      {label: 'Village', ratio: 0.125},
      {label: 'S No.', ratio: 0.085},
      {label: 'Owner Name', ratio: 0.16},
      {label: 'Identifier name & Type', ratio: 0.165},
      {label: 'Total Area', ratio: 0.115},
    ];
  }
  return [
    {label: 'State/UT', ratio: 0.125},
    {label: 'District', ratio: 0.115},
    {label: 'Sub District', ratio: 0.115},
    {label: 'Village', ratio: 0.125},
    {label: 'S No.', ratio: 0.085},
    {label: 'Owner Name', ratio: 0.155},
    {label: 'Identifier name & Type', ratio: 0.155},
    {label: 'Extent Assigned Area (Hectare)', ratio: 0.125},
  ];
}

/**
 * Renders either side of a CR80 card onto an HTML5 Canvas at exact print DPI (300 or 600 DPI).
 */
export async function renderCardToCanvas(
  template: CardTemplate,
  record: FarmerRecord | null,
  side: CardSide,
  dpi = 300,
): Promise<HTMLCanvasElement> {
  const scale = dpi / 25.4; // px per mm
  const widthPx = Math.round(template.dimensionsMm.width * scale);
  const heightPx = Math.round(template.dimensionsMm.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create 2D rendering context.');

  // Background fill
  const bg = side === 'front' ? template.frontBackground : template.backBackground;
  ctx.fillStyle = bg.color || '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  if (bg.botanicalBackdrop === 'wheat-right' || bg.botanicalBackdrop === 'wheat-left') {
    drawWheatBackdrop(ctx, widthPx, heightPx, scale, bg.botanicalBackdrop);
  }

  if (bg.imageDataUrl) {
    const bgImg = await loadHtmlImage(bg.imageDataUrl);
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, widthPx, heightPx);
    }
  }

  const elements = [...(side === 'front' ? template.frontElements : template.backElements)]
    .filter((el) => el.visible)
    .sort((a, b) => a.zIndex - b.zIndex);

  // Detect if an Aadhaar element is actively rendering on this side (to avoid overlapping Enrolment row)
  const activeAadhaarY = elements
    .filter(
      (item) =>
        item.type === 'field' &&
        item.fieldBinding === 'aadhaarOptional' &&
        resolveFarmerFieldValue(record, 'aadhaarOptional', template).length > 0 &&
        record !== null,
    )
    .map((item) => item.y);

  // Check if helpline is empty so website footer can center cleanly when alone
  const hasVisibleHelpline = elements.some(
    (item) =>
      item.type === 'field' &&
      item.fieldBinding === 'helplineText' &&
      resolveFarmerFieldValue(record, 'helplineText', template).length > 0,
  );

  for (const el of elements) {
    // Prevent Enrolment row from colliding with authorized Aadhaar when both share the same Y row
    if (
      el.type === 'field' &&
      el.fieldBinding === 'enrollmentNumber' &&
      activeAadhaarY.some((ay) => Math.abs(ay - el.y) < 1.0)
    ) {
      continue;
    }

    // In Template Studio preview (record === null), hide the overlapped placeholder Aadhaar row if Enrollment occupies it
    if (
      record === null &&
      el.type === 'field' &&
      el.fieldBinding === 'aadhaarOptional' &&
      elements.some(
        (other) =>
          other.fieldBinding === 'enrollmentNumber' && Math.abs(other.y - el.y) < 1.0,
      )
    ) {
      continue;
    }

    const x = el.x * scale;
    const y = el.y * scale;
    const w = el.width * scale;
    const h = el.height * scale;
    const r = (el.borderRadius ?? 0) * scale;

    ctx.save();
    ctx.globalAlpha = el.opacity ?? 1;

    if (el.type === 'shape' || el.type === 'line') {
      drawRoundedRectPath(ctx, x, y, w, h, r);
      if (el.backgroundColor) {
        ctx.fillStyle = el.backgroundColor;
        ctx.fill();
      }
      if (el.borderColor && el.borderWidth) {
        ctx.strokeStyle = el.borderColor;
        ctx.lineWidth = el.borderWidth * scale;
        ctx.stroke();
      }
    } else if (el.type === 'logo') {
      drawRoundedRectPath(ctx, x, y, w, h, r);
      if (el.imageDataUrl) {
        ctx.clip();
        const img = await loadHtmlImage(el.imageDataUrl);
        if (img) {
          const ratio = Math.min(w / img.width, h / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        }
      } else if (el.logoStyle === 'agristack-wordmark') {
        drawAgriStackWordmark(ctx, x, y, w, h, scale, false);
      } else if (el.logoStyle === 'agristack-wordmark-light') {
        drawAgriStackWordmark(ctx, x, y, w, h, scale, true);
      } else if (el.logoStyle === 'farmer-mascot') {
        drawFarmerMascot(ctx, x, y, w, h, scale);
      } else if (el.logoStyle === 'emblem-slot') {
        // Never fabricate official government seals: keep clean on real cards; show dashed hint only in Studio without a record
        if (!record) {
          ctx.setLineDash([0.7 * scale, 0.5 * scale]);
          ctx.strokeStyle = '#d4d4d8';
          ctx.lineWidth = 0.22 * scale;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#a1a1aa';
          ctx.font = `500 ${Math.round(1.4 * scale)}px ${getCanvasFontFamily('sans')}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Logo', x + w / 2, y + h / 2 - 0.7 * scale);
          ctx.fillText('Slot', x + w / 2, y + h / 2 + 0.9 * scale);
        }
      } else {
        // Subtle editable monogram badge for standard colored headers
        ctx.fillStyle = el.backgroundColor || 'rgba(255,255,255,0.18)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 0.25 * scale;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round(h * 0.42)}px ${getCanvasFontFamily('display')}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FI', x + w / 2, y + h / 2 + 0.2 * scale);
      }
    } else if (el.type === 'photo') {
      drawRoundedRectPath(ctx, x, y, w, h, r);
      ctx.fillStyle = el.backgroundColor || '#f5f5f4';
      ctx.fill();
      ctx.save();
      ctx.clip();

      const photoSrc = el.imageDataUrl || record?.photographDataUrl || null;
      if (photoSrc) {
        const img = await loadHtmlImage(photoSrc);
        if (img) {
          const crop = record?.photoCrop ?? {zoom: 1, offsetX: 0, offsetY: 0};
          const baseScale = Math.max(w / img.width, h / img.height);
          const zoomed = baseScale * (crop.zoom || 1);
          const dw = img.width * zoomed;
          const dh = img.height * zoomed;
          const dx = x + (w - dw) / 2 + (crop.offsetX / 100) * w;
          const dy = y + (h - dh) / 2 + (crop.offsetY / 100) * h;
          ctx.drawImage(img, dx, dy, dw, dh);
        }
      } else {
        // Clean honest "No Photo" frame
        ctx.fillStyle = '#a8a29e';
        ctx.font = `500 ${Math.round(1.9 * scale)}px ${getCanvasFontFamily('sans')}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PHOTO', x + w / 2, y + h / 2 - 1.2 * scale);
        ctx.font = `400 ${Math.round(1.4 * scale)}px ${getCanvasFontFamily('sans')}`;
        ctx.fillText('Not provided', x + w / 2, y + h / 2 + 1.5 * scale);
      }
      ctx.restore();

      if (el.borderColor && el.borderWidth) {
        drawRoundedRectPath(ctx, x, y, w, h, r);
        ctx.strokeStyle = el.borderColor;
        ctx.lineWidth = el.borderWidth * scale;
        ctx.stroke();
      }
    } else if (el.type === 'qr') {
      if (template.qrConfig.enabled) {
        const payload = record
          ? buildQrPayload(record, template.qrConfig)
          : 'FARMER-INFO-REF:PREVIEW';
        const qrUrl = await generateQrDataUrl(payload, template.qrConfig, Math.max(256, Math.round(w)));
        const qrImg = await loadHtmlImage(qrUrl);

        ctx.save();
        if (el.shadow) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
          ctx.shadowBlur = 1.4 * scale;
          ctx.shadowOffsetX = 0.25 * scale;
          ctx.shadowOffsetY = 0.45 * scale;
        }
        drawRoundedRectPath(ctx, x, y, w, h, r);
        ctx.fillStyle = template.qrConfig.backgroundColor || '#ffffff';
        ctx.fill();
        ctx.restore();

        if (qrImg) {
          const pad = 0.55 * scale;
          ctx.drawImage(qrImg, x + pad, y + pad, w - pad * 2, h - pad * 2);
        }
        if (el.borderColor && el.borderWidth) {
          drawRoundedRectPath(ctx, x, y, w, h, r);
          ctx.strokeStyle = el.borderColor;
          ctx.lineWidth = el.borderWidth * scale;
          ctx.stroke();
        }
      }
    } else if (el.type === 'text' || el.type === 'field') {
      let rawValue =
        el.type === 'field' && el.fieldBinding
          ? resolveFarmerFieldValue(record, el.fieldBinding, template)
          : (el.text ?? '');

      if (!rawValue) {
        ctx.restore();
        continue;
      }

      if (el.uppercase) {
        rawValue = rawValue.toUpperCase();
      }

      const fontSizePx = ((el.fontSize ?? 7) / 2.8346) * scale; // pt to mm to px
      const fontFamily = getCanvasFontFamily(el.fontFamily);
      const fontWeight = el.fontWeight ?? '500';

      // Rotated margin text (e.g., vertical Approval Date / Download Date)
      if (el.rotation) {
        ctx.save();
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate((el.rotation * Math.PI) / 180);
        ctx.fillStyle = el.color || template.colorPalette.text;
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fullRotatedText =
          el.showLabel && el.label ? `${el.label} : ${rawValue}` : rawValue;
        ctx.fillText(fullRotatedText, 0, 0, h);
        ctx.restore();
        ctx.restore();
        continue;
      }

      // Prefix icon footer fields (e.g., globe + www.wbfr.agristack.gov.in, or phone + helpline)
      if (el.prefixIcon && el.prefixIcon !== 'none') {
        const iconSize = fontSizePx * 1.38;
        const gap = 1.2 * scale;
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        ctx.fillStyle = el.color || template.colorPalette.text;
        const textWidth = Math.min(ctx.measureText(rawValue).width, w - iconSize - gap);

        // If websiteUrl is shown without a helpline, center it elegantly across the card footer
        let startX = x;
        if (el.fieldBinding === 'websiteUrl' && !hasVisibleHelpline) {
          const totalW = iconSize + gap + textWidth;
          startX = (widthPx - totalW) / 2;
        }

        const midY = y + h * 0.5;
        drawPrefixIcon(ctx, el.prefixIcon, startX + iconSize * 0.5, midY, iconSize, el.color || '#18181b');
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(rawValue, startX + iconSize + gap, midY + 0.08 * scale, w - iconSize - gap);
        ctx.restore();
        continue;
      }

      ctx.textBaseline = 'top';
      const align = el.textAlign ?? 'left';
      ctx.textAlign = align;
      const drawX = align === 'center' ? x + w / 2 : align === 'right' ? x + w : x;

      // Aligned 2-column classic field row (label at x, value aligned at x + inlineLabelWidthMm)
      if (el.type === 'field' && el.showLabel && el.label && el.inlineLabelWidthMm) {
        ctx.textBaseline = 'alphabetic';
        const baselineY = y + fontSizePx * 0.92;
        const labelColPx = el.inlineLabelWidthMm * scale;

        ctx.fillStyle = el.labelColor || template.colorPalette.text;
        ctx.font = `700 ${fontSizePx}px ${fontFamily}`;
        ctx.fillText(el.label, x, baselineY, labelColPx - 0.8 * scale);

        ctx.fillStyle = el.color || template.colorPalette.text;
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        const valWidth = Math.max(8, w - labelColPx);
        ctx.fillText(rawValue, x + labelColPx, baselineY, valWidth);
      } else if (el.type === 'field' && el.showLabel && el.label) {
        const isFarmerIdBanner = el.fieldBinding === 'farmerId' && el.fontFamily === 'serif';
        const isCenteredFarmerId = el.fieldBinding === 'farmerId' && align === 'center';
        if (isFarmerIdBanner) {
          // Prominent green "Farmer ID : " followed by bold black ID value
          ctx.textBaseline = 'alphabetic';
          const baselineY = y + fontSizePx * 0.95;
          const labelText = `${el.label} : `;
          ctx.fillStyle = el.labelColor || '#15803d';
          ctx.font = `700 ${fontSizePx * 1.1}px ${fontFamily}`;
          ctx.fillText(labelText, x, baselineY);
          const labelW = ctx.measureText(labelText).width;

          ctx.fillStyle = el.color || '#18181b';
          ctx.font = `700 ${fontSizePx * 0.96}px ${fontFamily}`;
          ctx.fillText(rawValue, x + labelW + 0.5 * scale, baselineY, Math.max(10, w - labelW));
        } else if (isCenteredFarmerId) {
          // Bold centered "Farmer Id 593881588165" banner for Digital Green PVC layout
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'center';
          const baselineY = y + fontSizePx * 0.95;
          ctx.fillStyle = el.color || '#09090b';
          ctx.font = `700 ${fontSizePx}px ${fontFamily}`;
          ctx.fillText(`${el.label} ${rawValue}`, x + w / 2, baselineY, w);
        } else {
          const isSerifStacked = el.fontFamily === 'serif';
          const isBoldInline = !isSerifStacked && fontWeight === '700' && align === 'left' && h < 6 * scale;
          const labelPx =
            isSerifStacked || isBoldInline
              ? fontSizePx * 0.98
              : Math.max(fontSizePx * 0.82, 1.35 * scale);
          ctx.fillStyle = el.labelColor || template.colorPalette.mutedText;
          ctx.font = `${isSerifStacked || isBoldInline ? '700' : '500'} ${labelPx}px ${
            isSerifStacked || isBoldInline ? fontFamily : getCanvasFontFamily('sans')
          }`;
          const cleanLabel = el.label.endsWith(':') ? el.label : `${el.label}:`;
          if (align === 'left' && h < 6 * scale) {
            ctx.textBaseline = 'alphabetic';
            const baselineY = y + fontSizePx * 0.92;
            const inlineLabel = `${cleanLabel} `;
            ctx.fillText(inlineLabel, x, baselineY);
            const labelW = ctx.measureText(inlineLabel).width;
            ctx.fillStyle = el.color || template.colorPalette.text;
            ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
            const lines = wrapTextLines(ctx, rawValue, Math.max(10, w - labelW), 2);
            lines.forEach((line, idx) => {
              ctx.fillText(line, x + (idx === 0 ? labelW : 0), baselineY + idx * fontSizePx * 1.25);
            });
          } else {
            // Stacked label above value (e.g., Back Address:)
            ctx.textBaseline = 'top';
            ctx.fillText(cleanLabel, drawX, y);
            const valueStartY = y + labelPx * 1.24;
            const computedLines = Math.floor((h - labelPx * 1.15) / (fontSizePx * 1.22));
            const maxLines = Math.max(h >= 7.5 * scale ? 2 : 1, computedLines);

            // Bold "C/O" prefix if present in Care-Of Address
            if (el.fieldBinding === 'careOfAddress' && rawValue.startsWith('C/O ')) {
              const indentX = drawX + 0.8 * scale;
              ctx.font = `700 ${fontSizePx}px ${fontFamily}`;
              const coWidth = ctx.measureText('C/O ').width;
              ctx.fillStyle = el.color || template.colorPalette.text;
              ctx.fillText('C/O ', indentX, valueStartY);

              ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
              const restText = rawValue.slice(4);
              const firstLineMax = Math.max(12, w - coWidth - 0.8 * scale);
              const words = restText.split(/\s+/).filter(Boolean);
              let line1 = '';
              let idx = 0;
              while (idx < words.length) {
                const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
                if (ctx.measureText(candidate).width <= firstLineMax || !line1) {
                  line1 = candidate;
                  idx++;
                } else {
                  break;
                }
              }
              ctx.fillText(line1, indentX + coWidth, valueStartY, firstLineMax);
              if (idx < words.length && maxLines > 1) {
                const remaining = words.slice(idx).join(' ');
                const extraLines = wrapTextLines(ctx, remaining, w - 0.8 * scale, maxLines - 1);
                extraLines.forEach((line, li) => {
                  ctx.fillText(line, indentX, valueStartY + (li + 1) * fontSizePx * 1.24, w - 0.8 * scale);
                });
              }
            } else {
              ctx.fillStyle = el.color || template.colorPalette.text;
              ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
              const lines = wrapTextLines(ctx, rawValue, w, maxLines);
              lines.forEach((line, idx) => {
                ctx.fillText(line, drawX, valueStartY + idx * fontSizePx * 1.22, w);
              });
            }
          }
        }
      } else {
        ctx.fillStyle = el.color || template.colorPalette.text;
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        const maxLines = Math.max(1, Math.floor(h / (fontSizePx * 1.15)));
        const lines = wrapTextLines(ctx, rawValue, w, maxLines);
        lines.forEach((line, idx) => {
          ctx.fillText(line, drawX, y + idx * fontSizePx * 1.2, w);
        });
      }
    } else if (el.type === 'land-table') {
      const rows = record?.landRecords ?? [];

      if (el.tableVariant === 'compact-3col') {
        // Signature WBFR rounded 3-column Khata | Khasra | Area table
        const headerH = 4.4 * scale;
        const rowH = 4.5 * scale;
        const maxVisibleRows = Math.max(1, Math.floor((h - headerH) / rowH));
        const displayRows = rows.slice(0, maxVisibleRows);
        const visualRowCount = Math.max(1, displayRows.length);
        const actualTableH = Math.min(h, headerH + visualRowCount * rowH);
        const colW = w / 3;
        const tableRadius = (el.borderRadius ?? 1.4) * scale;
        const borderW = (el.borderWidth ?? 0.45) * scale;
        const tableFontFamily = getCanvasFontFamily(el.fontFamily ?? 'serif');
        const headFontPx = ((el.fontSize ?? 6.4) / 2.8346) * scale;

        // Crisp fill inside rounded border
        drawRoundedRectPath(ctx, x, y, w, actualTableH, tableRadius);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
        ctx.fill();

        ctx.save();
        ctx.clip();

        // Inner grid lines
        ctx.strokeStyle = '#52525b';
        ctx.lineWidth = 0.28 * scale;

        // Header bottom line
        ctx.beginPath();
        ctx.moveTo(x, y + headerH);
        ctx.lineTo(x + w, y + headerH);
        ctx.stroke();

        // Vertical column dividers
        for (let c = 1; c <= 2; c++) {
          ctx.beginPath();
          ctx.moveTo(x + colW * c, y);
          ctx.lineTo(x + colW * c, y + actualTableH);
          ctx.stroke();
        }

        // Column headers
        const colHeaders = ['Khata', 'Khasra', 'Area'];
        ctx.font = `700 ${headFontPx}px ${tableFontFamily}`;
        ctx.fillStyle = el.color || '#18181b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        colHeaders.forEach((lbl, cIdx) => {
          ctx.fillText(lbl, x + colW * cIdx + colW / 2, y + headerH / 2 + 0.1 * scale, colW - 1.5 * scale);
        });

        // Rows
        if (displayRows.length === 0) {
          ctx.font = `600 ${headFontPx * 0.88}px ${tableFontFamily}`;
          ctx.fillStyle = '#71717a';
          ctx.fillText(
            record ? '—' : 'Khata',
            x + colW * 0.5,
            y + headerH + rowH / 2,
          );
          ctx.fillText(
            record ? '—' : 'Khasra',
            x + colW * 1.5,
            y + headerH + rowH / 2,
          );
          ctx.fillText(
            record ? 'No land rows' : 'Area',
            x + colW * 2.5,
            y + headerH + rowH / 2,
          );
        } else {
          ctx.font = `700 ${headFontPx * 0.96}px ${tableFontFamily}`;
          ctx.fillStyle = el.color || '#18181b';
          displayRows.forEach((row, rIdx) => {
            const ry = y + headerH + rIdx * rowH;
            if (rIdx > 0) {
              ctx.beginPath();
              ctx.moveTo(x, ry);
              ctx.lineTo(x + w, ry);
              ctx.strokeStyle = '#71717a';
              ctx.lineWidth = 0.2 * scale;
              ctx.stroke();
            }

            const khataVal = row.khataNumber.trim() || '—';
            const cleanSubSurvey =
              row.subSurveyNumber.trim() === '*' ? '' : row.subSurveyNumber.trim();
            const khasraVal =
              [row.khasraNumber.trim() || row.surveyOrRecordNumber.trim(), cleanSubSurvey]
                .filter(Boolean)
                .join('/') || '—';
            const areaVal = [row.area.trim(), row.areaUnit.trim()].filter(Boolean).join(' ') || '—';

            const vals = [khataVal, khasraVal, areaVal];
            vals.forEach((v, cIdx) => {
              ctx.fillText(v, x + colW * cIdx + colW / 2, ry + rowH / 2 + 0.1 * scale, colW - 1.8 * scale);
            });
          });
        }

        ctx.restore();

        // Bold outer rounded border
        drawRoundedRectPath(ctx, x, y, w, actualTableH, tableRadius);
        ctx.strokeStyle = el.borderColor || '#18181b';
        ctx.lineWidth = borderW;
        ctx.stroke();

        // Summary / overflow note below table if total land area is summarized or more parcels exist in PDF
        const hasAnyRowArea = rows.some((r) => r.area.trim().length > 0);
        const totalAreaNote =
          !hasAnyRowArea && record?.totalLandArea.trim()
            ? `Total Area: ${record.totalLandArea.trim()}${record.totalLandAreaUnit.trim() ? ` ${record.totalLandAreaUnit.trim()}` : ''}`
            : '';
        const overflowNote =
          rows.length > maxVisibleRows
            ? `+${rows.length - maxVisibleRows} more parcel(s) in source PDF`
            : '';
        const footerNote = [totalAreaNote, overflowNote].filter(Boolean).join(' · ');

        if (footerNote) {
          ctx.fillStyle = '#52525b';
          ctx.font = `500 ${headFontPx * 0.72}px ${getCanvasFontFamily('sans')}`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(footerNote, x + w, y + actualTableH + 0.8 * scale, w);
        }
      } else if (el.tableVariant === 'detailed-8col' || el.tableVariant === 'wbfr-8col') {
        // Full 8-column AgriStack Land Ownership Details grid
        const isWbfr8Col = el.tableVariant === 'wbfr-8col';
        const cols = getEightColumnTableDefinitions(el.tableVariant);

        const headerH = (isWbfr8Col ? 4.8 : 5.4) * scale;
        const minRowH = (isWbfr8Col ? 4.8 : 5.6) * scale;
        const maxVisibleRows = Math.max(1, Math.min(4, Math.floor((h - headerH) / minRowH)));
        const displayRows = rows.slice(0, maxVisibleRows);
        const visualRows = Math.max(1, displayRows.length);
        const targetRowSlotCount = isWbfr8Col ? Math.max(visualRows, 3) : Math.max(visualRows, 4);
        const rowH = Math.min((isWbfr8Col ? 5.6 : 6.4) * scale, (h - headerH) / targetRowSlotCount);
        const actualTableH = headerH + visualRows * rowH;

        const gridFont = getCanvasFontFamily('sans');
        const headFontPx = ((el.fontSize ?? (isWbfr8Col ? 3.5 : 3.8)) / 2.8346) * scale;
        const bodyFontPx = ((el.fontSize ?? (isWbfr8Col ? 3.6 : 4.0)) / 2.8346) * scale;
        const tableRadius = (el.borderRadius ?? (isWbfr8Col ? 0.8 : 0)) * scale;

        // Crisp table background
        drawRoundedRectPath(ctx, x, y, w, actualTableH, tableRadius);
        ctx.fillStyle = el.backgroundColor || (isWbfr8Col ? 'rgba(255, 255, 255, 0.92)' : '#f8feff');
        ctx.fill();

        ctx.save();
        ctx.clip();

        // Header subtle tint
        ctx.fillStyle = isWbfr8Col ? '#f0fdf4' : '#edf8fa';
        ctx.fillRect(x, y, w, headerH);

        // Horizontal header line
        ctx.strokeStyle = el.borderColor || '#0f172a';
        ctx.lineWidth = (el.borderWidth ?? 0.24) * scale;
        ctx.beginPath();
        ctx.moveTo(x, y + headerH);
        ctx.lineTo(x + w, y + headerH);
        ctx.stroke();

        // Column dividers + centered wrapped header text
        let cx = x;
        ctx.fillStyle = el.color || '#09090b';
        ctx.font = `700 ${headFontPx}px ${gridFont}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        cols.forEach((col, cIdx) => {
          const cw = w * col.ratio;
          if (cIdx > 0) {
            ctx.beginPath();
            ctx.moveTo(cx, y);
            ctx.lineTo(cx, y + actualTableH);
            ctx.stroke();
          }
          const lines = wrapTextLines(ctx, col.label, cw - 0.9 * scale, 3);
          const lineStep = headFontPx * 1.16;
          const startY = y + headerH / 2 - ((lines.length - 1) * lineStep) / 2;
          lines.forEach((ln, li) => {
            ctx.fillText(ln, cx + cw / 2, startY + li * lineStep, cw - 0.7 * scale);
          });
          cx += cw;
        });

        // Data rows
        if (displayRows.length === 0) {
          ctx.font = `500 ${bodyFontPx}px ${gridFont}`;
          ctx.fillStyle = '#64748b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            record ? 'No land ownership rows extracted' : 'Land ownership details appear here',
            x + w / 2,
            y + headerH + rowH / 2,
            w - 2 * scale,
          );
        } else {
          ctx.font = `500 ${bodyFontPx}px ${gridFont}`;
          ctx.fillStyle = el.color || '#0f172a';
          displayRows.forEach((row, rIdx) => {
            const ry = y + headerH + rIdx * rowH;
            if (rIdx > 0) {
              ctx.beginPath();
              ctx.moveTo(x, ry);
              ctx.lineTo(x + w, ry);
              ctx.strokeStyle = el.borderColor || '#0f172a';
              ctx.lineWidth = (el.borderWidth ?? 0.22) * scale;
              ctx.stroke();
            }

            const cleanSubSurvey =
              row.subSurveyNumber.trim() === '*' ? '' : row.subSurveyNumber.trim();
            const surveyVal =
              [row.surveyOrRecordNumber.trim() || row.khasraNumber.trim(), cleanSubSurvey]
                .filter(Boolean)
                .join('/') || '—';
            const ownerVal =
              row.ownerName.trim() ||
              record?.farmerNameLocal.trim() ||
              record?.farmerNameEnglish.trim() ||
              '—';
            const idNameVal =
              [row.identifierName.trim(), row.identifierType.trim()].filter(Boolean).join(' ') ||
              record?.identifierNameLocal.trim() ||
              record?.identifierNameEnglish.trim() ||
              '—';
            const rawArea = row.area.trim() || (isWbfr8Col ? record?.totalLandArea.trim() || '' : '');
            const rawUnit = row.areaUnit.trim() || (isWbfr8Col ? record?.totalLandAreaUnit.trim() || '' : '');
            const shortUnit = /^hectares?$/i.test(rawUnit)
              ? 'Ha'
              : /^acres?$/i.test(rawUnit)
                ? 'Ac'
                : /^decimals?$/i.test(rawUnit)
                  ? 'Dec'
                  : rawUnit;
            const areaVal = isWbfr8Col
              ? [rawArea, shortUnit].filter(Boolean).join(' ') || '—'
              : rawArea || '—';

            const values = [
              row.state.trim() || record?.state.trim() || '—',
              row.district.trim() || record?.district.trim() || '—',
              row.subDistrict.trim() || record?.subDistrict.trim() || '—',
              row.village.trim() || record?.village.trim() || '—',
              surveyVal,
              ownerVal,
              idNameVal,
              areaVal,
            ];

            let rx = x;
            cols.forEach((col, cIdx) => {
              const cw = w * col.ratio;
              const lines = wrapTextLines(ctx, values[cIdx], cw - 0.9 * scale, 2);
              const lineStep = bodyFontPx * 1.2;
              const startY = ry + rowH / 2 - ((lines.length - 1) * lineStep) / 2;
              lines.forEach((ln, li) => {
                ctx.fillText(ln, rx + cw / 2, startY + li * lineStep, cw - 0.7 * scale);
              });
              rx += cw;
            });
          });
        }

        ctx.restore();

        // Crisp outer border
        drawRoundedRectPath(ctx, x, y, w, actualTableH, tableRadius);
        ctx.strokeStyle = el.borderColor || '#0f172a';
        ctx.lineWidth = (el.borderWidth ?? 0.24) * scale;
        ctx.stroke();

        if (rows.length > maxVisibleRows) {
          ctx.fillStyle = '#334155';
          ctx.font = `600 ${bodyFontPx * 0.92}px ${gridFont}`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          ctx.fillText(
            `+${rows.length - maxVisibleRows} more parcel(s) in source PDF`,
            x + w,
            y + actualTableH + 0.65 * scale,
            w,
          );
        }
      } else {
        // Standard 5-column land records table
        const headerH = 3.8 * scale;
        const rowH = 3.2 * scale;
        const cols = [
          {label: 'Village / Mouza', ratio: 0.28},
          {label: 'Khata', ratio: 0.16},
          {label: 'Survey / Khasra', ratio: 0.24},
          {label: 'Area', ratio: 0.16},
          {label: 'Owner Type', ratio: 0.16},
        ];

        ctx.fillStyle = el.backgroundColor || '#ffffff';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = el.borderColor || template.colorPalette.border;
        ctx.lineWidth = 0.22 * scale;
        ctx.strokeRect(x, y, w, h);

        ctx.fillStyle = template.colorPalette.primary;
        ctx.globalAlpha = 0.1;
        ctx.fillRect(x, y, w, headerH);
        ctx.globalAlpha = 1;

        const headFontPx = ((el.fontSize ?? 5) / 2.8346) * scale;
        ctx.font = `700 ${headFontPx}px ${getCanvasFontFamily('sans')}`;
        ctx.fillStyle = template.colorPalette.text;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        let cx = x;
        for (const col of cols) {
          const cw = w * col.ratio;
          ctx.fillText(col.label, cx + 0.8 * scale, y + headerH / 2, cw - 1.4 * scale);
          cx += cw;
        }

        ctx.beginPath();
        ctx.moveTo(x, y + headerH);
        ctx.lineTo(x + w, y + headerH);
        ctx.stroke();

        const maxVisibleRows = Math.max(1, Math.floor((h - headerH - 1 * scale) / rowH));
        const bodyFontPx = ((el.fontSize ?? 4.8) / 2.8346) * scale;
        ctx.font = `400 ${bodyFontPx}px ${getCanvasFontFamily('sans')}`;

        if (rows.length === 0) {
          ctx.fillStyle = template.colorPalette.mutedText;
          ctx.textAlign = 'center';
          ctx.fillText(
            record ? 'No land ownership rows extracted' : 'Land ownership rows appear here',
            x + w / 2,
            y + headerH + (h - headerH) / 2,
          );
        } else {
          const displayRows = rows.slice(0, maxVisibleRows);
          displayRows.forEach((row, idx) => {
            const ry = y + headerH + idx * rowH;
            if (idx > 0) {
              ctx.beginPath();
              ctx.moveTo(x, ry);
              ctx.lineTo(x + w, ry);
              ctx.strokeStyle = el.borderColor || template.colorPalette.border;
              ctx.lineWidth = 0.14 * scale;
              ctx.stroke();
            }

            const surveyVal = [row.khasraNumber || row.surveyOrRecordNumber, row.subSurveyNumber]
              .filter(Boolean)
              .join('/');
            const values = [
              row.village || '—',
              row.khataNumber || '—',
              surveyVal || '—',
              [row.area, row.areaUnit].filter(Boolean).join(' ') || '—',
              row.ownerType || '—',
            ];

            let rx = x;
            ctx.fillStyle = template.colorPalette.text;
            ctx.textAlign = 'left';
            cols.forEach((col, cIdx) => {
              const cw = w * col.ratio;
              ctx.fillText(values[cIdx], rx + 0.8 * scale, ry + rowH / 2, cw - 1.4 * scale);
              rx += cw;
            });
          });

          if (rows.length > maxVisibleRows) {
            ctx.fillStyle = template.colorPalette.mutedText;
            ctx.font = `500 ${bodyFontPx * 0.9}px ${getCanvasFontFamily('sans')}`;
            ctx.textAlign = 'right';
            ctx.fillText(
              `+${rows.length - maxVisibleRows} more record(s) in source PDF`,
              x + w - 0.8 * scale,
              y + h - 1.3 * scale,
            );
          }
        }
      }
    }

    ctx.restore();
  }

  // Crisp subtle card edge border
  ctx.save();
  ctx.strokeStyle = 'rgba(161, 161, 170, 0.45)';
  ctx.lineWidth = 0.25 * scale;
  ctx.strokeRect(0.12 * scale, 0.12 * scale, widthPx - 0.24 * scale, heightPx - 0.24 * scale);
  ctx.restore();

  return canvas;
}
