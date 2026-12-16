import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeFromDob,
  cleanExtractedValue,
  containsBengaliScript,
  isMissingPlaceholder,
  normalizeGender,
  splitBilingualValue,
} from '../features/extraction/normalizer';
import {classifyPageSections} from '../features/extraction/page-classifier';
import {extractFieldsFromPages} from '../features/extraction/field-extractor';
import {extractLandRecordsFromPages} from '../features/extraction/table-extractor';
import {
  buildFarmerRecordFromExtraction,
  recalculateLandCount,
  validateFarmerRecord,
} from '../features/extraction/validator';
import {validateInputFile} from '../features/pdf-import/file-validator';
import {BUILT_IN_TEMPLATES} from '../features/card-generator/default-templates';
import {
  getEightColumnTableDefinitions,
  resolveFarmerFieldValue,
} from '../features/card-generator/card-renderer';
import {buildQrPayload} from '../features/qr-generator/qr-service';
import {buildExportBaseFilename} from '../features/export/export-engine';
import {normalizeOnlineExtractionPayload} from '../features/extraction/online-normalizer';
import {
  computeStreamingPercent,
  computeWaitingPercent,
  parseNdjsonChunk,
} from '../features/extraction/stream-protocol';
import fs from 'node:fs';
import {
  buildFallbackOnlinePayloadFromPages,
  extractPdfInRam,
  hasPdfMagicHeader,
  mapPdfPagePhotoBoxToImageBox,
  safeParseModelJson,
} from '../server/pdf-ram-extractor';
import type {PageExtractionResult} from '../types/extraction';

function makeMockPages(): PageExtractionResult[] {
  const page1Text = [
    'AgriStack Farmer Registration Summary',
    'Farmer Enrollment Number: WB202601984421',
    'Farmer ID: -',
    'Registration Date: 14/02/2026',
    'Farmer Name (English): Subrata Kumar Mondal',
    'Farmer Name (Local): সুব্রত কুমার মণ্ডল',
    'Gender: Male',
    'Date of Birth: 15/06/1984',
    'Caste Category: OBC',
    'Identifier Name: Haradhan Mondal',
    'Mobile Number: 9830123456',
    'Email Address: subrata@example.org',
    'Farmer Type: Small Farmer',
    'Occupation: Agriculture',
  ].join('\n');

  const page2Text = [
    'Residential Details',
    'Address: Vill- Kalipur, PO- Sonarpur, Dist- South 24 Parganas',
    'Address (Local): গ্রাম- কালিপুর, পোস্ট- সোনারপুর',
    'Care Of: Haradhan Mondal',
    'Village: Kalipur',
    'Post Office: Sonarpur',
    'Police Station: Sonarpur',
    'Sub-District: Sonarpur',
    'District: South 24 Parganas',
    'State: West Bengal',
    'PIN Code: 700150',
    'Area Classification: Rural',
    'Land Ownership Details',
    'State   District   Sub-District   Village   Survey No   Sub-Survey   Khata No   Area   Unit   Owner Name   Owner Type',
    'West Bengal   South 24 Parganas   Sonarpur   Kalipur   412   1   88   0.45   Acre   Subrata Kumar Mondal   Single',
    'West Bengal   South 24 Parganas   Sonarpur   Kalipur   413   2   88   0.60   Acre   Subrata Kumar Mondal   Single',
  ].join('\n');

  const page8Text = [
    'Land Ownership Details (Continued)',
    'West Bengal   South 24 Parganas   Sonarpur   Kalipur   419   -   92   0.35   Acre   Subrata Kumar Mondal   Joint',
    'Total Land Area Owned: 1.40 Acre',
    'Number of Lands Owned: 3',
  ].join('\n');

  const page9Text = [
    'Farmer Consent Declaration',
    'I hereby declare and consent that the land and personal registration details submitted above are accurate.',
    'Consent Date: 14/02/2026',
    'Farmer Name: Subrata Kumar Mondal',
  ].join('\n');

  return [
    {
      pageNumber: 1,
      width: 595,
      height: 842,
      rawText: page1Text,
      lines: page1Text.split('\n').map((t, i) => ({text: t, x: 40, y: 800 - i * 18, width: 400, height: 12})),
      method: 'pdf-text',
      sections: classifyPageSections(page1Text),
    },
    {
      pageNumber: 2,
      width: 595,
      height: 842,
      rawText: page2Text,
      lines: page2Text.split('\n').map((t, i) => ({text: t, x: 40, y: 800 - i * 18, width: 500, height: 12})),
      method: 'pdf-text',
      sections: classifyPageSections(page2Text),
    },
    {
      pageNumber: 8,
      width: 595,
      height: 842,
      rawText: page8Text,
      lines: page8Text.split('\n').map((t, i) => ({text: t, x: 40, y: 800 - i * 18, width: 500, height: 12})),
      method: 'pdf-text',
      sections: classifyPageSections(page8Text),
    },
    {
      pageNumber: 9,
      width: 595,
      height: 842,
      rawText: page9Text,
      lines: page9Text.split('\n').map((t, i) => ({text: t, x: 40, y: 800 - i * 18, width: 500, height: 12})),
      method: 'pdf-text',
      sections: classifyPageSections(page9Text),
    },
  ];
}

test('normalizer handles dash/missing sentinels and preserves Bengali script', () => {
  assert.equal(isMissingPlaceholder('-'), true);
  assert.equal(isMissingPlaceholder('---'), true);
  assert.equal(isMissingPlaceholder('N/A'), true);
  assert.equal(cleanExtractedValue(' - '), '');
  assert.equal(containsBengaliScript('সুব্রত কুমার মণ্ডল'), true);
  assert.equal(normalizeGender('পুরুষ'), 'Male');
  assert.equal(calculateAgeFromDob('15/06/1984', new Date(Date.UTC(2026, 11, 14))), '42');
  const split = splitBilingualValue('Subrata Das / সুব্রত দাস');
  assert.equal(split.english, 'Subrata Das');
  assert.equal(split.local, 'সুব্রত দাস');
});

test('extraction keeps missing Farmer ID empty and never confuses it with Enrollment Number', () => {
  const pages = makeMockPages();
  const {fields, fieldMeta} = extractFieldsFromPages(pages, new Date(Date.UTC(2026, 11, 14)));
  const landRecords = extractLandRecordsFromPages(pages);
  const record = buildFarmerRecordFromExtraction(
    'rec-1',
    'sample-agristack.pdf',
    pages,
    fields,
    fieldMeta,
    landRecords,
    null,
  );

  assert.equal(record.enrollmentNumber, 'WB202601984421');
  assert.equal(record.farmerId, '');
  assert.equal(record.fieldMeta.farmerId.level, 'missing');
  assert.equal(record.farmerNameEnglish, 'Subrata Kumar Mondal');
  assert.equal(record.farmerNameLocal, 'সুব্রত কুমার মণ্ডল');
  assert.equal(record.pinCode, '700150');
  assert.equal(record.totalLandArea, '1.40');
  assert.equal(record.totalLandAreaUnit, 'Acre');
  assert.equal(record.landRecords.length, 3);
  assert.equal(record.landRecords[2].sourcePage, 8);
  assert.equal(record.landRecords[2].subSurveyNumber, '');
  assert.equal(record.consentDate, '14/02/2026');
  assert.equal(recalculateLandCount(record), 3);
});

test('validation catches Farmer ID equal to Enrollment Number and missing required name', () => {
  const pages = makeMockPages();
  const {fields, fieldMeta} = extractFieldsFromPages(pages);
  const landRecords = extractLandRecordsFromPages(pages);
  const record = buildFarmerRecordFromExtraction(
    'rec-2',
    'test.pdf',
    pages,
    fields,
    fieldMeta,
    landRecords,
    null,
  );

  record.farmerId = record.enrollmentNumber;
  record.farmerNameEnglish = '';
  const warnings = validateFarmerRecord(record);
  assert.ok(warnings.some((w) => w.id === 'id-equals-enrollment'));
  assert.ok(warnings.some((w) => w.id === 'missing-name-en'));
});

test('privacy defaults hide Aadhaar, omit contact by default, and keep QR non-sensitive', () => {
  const pages = makeMockPages();
  const {fields, fieldMeta} = extractFieldsFromPages(pages);
  const landRecords = extractLandRecordsFromPages(pages);
  const record = buildFarmerRecordFromExtraction(
    'rec-3',
    'test.pdf',
    pages,
    fields,
    fieldMeta,
    landRecords,
    null,
  );
  record.aadhaarOptional = 'XXXX-XXXX-9988';

  const tpl = BUILT_IN_TEMPLATES[0];
  assert.equal(tpl.includeAadhaarOnFront, false);
  assert.equal(resolveFarmerFieldValue(record, 'aadhaarOptional', tpl), '');
  assert.equal(resolveFarmerFieldValue(record, 'mobileNumber', tpl), '');

  const qrPayload = buildQrPayload(record, tpl.qrConfig);
  assert.equal(qrPayload, 'FARMER-INFO-REF:WB202601984421');
  assert.ok(!qrPayload.includes('9830123456'));
  assert.ok(!qrPayload.includes('9988'));

  const anonFilename = buildExportBaseFilename(record, false);
  assert.ok(!anonFilename.includes('subrata'));
});

test('file validator rejects unsupported formats and flags session duplicates', () => {
  const bad = validateInputFile({name: 'notes.docx', size: 1200, type: 'application/msword'});
  assert.equal(bad.valid, false);

  const dupSet = new Set(['farmer.pdf::102400']);
  const dup = validateInputFile(
    {name: 'farmer.pdf', size: 102400, type: 'application/pdf'},
    dupSet,
  );
  assert.equal(dup.valid, true);
  assert.equal(dup.isDuplicate, true);
});

test('residential Area Classification before land section is never misparsed as a land record', () => {
  const mixedPage: PageExtractionResult = {
    pageNumber: 2,
    width: 595,
    height: 842,
    rawText: [
      'Residential Details',
      'Village: Madhyamgram',
      'Area Classification: Rural',
      'Land Ownership Details',
      'Land Record 1',
      'Village: Madhyamgram',
      'Khata No: 42',
      'Survey No: 104',
      'Area: 0.55 Acre',
      'Owner Type: Single',
    ].join('\n'),
    lines: [],
    method: 'pdf-text',
    sections: ['residential-land', 'land-table'],
  };
  const rows = extractLandRecordsFromPages([mixedPage]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].khataNumber, '42');
  assert.equal(rows[0].surveyOrRecordNumber, '104');
  assert.equal(rows[0].area, '0.55');
  assert.equal(rows[0].areaUnit, 'Acre');
});

test('WBFR AgriStack Classic is the default template with wbfr.agristack.gov.in and safe privacy defaults', () => {
  const wbfr = BUILT_IN_TEMPLATES[0];
  assert.equal(wbfr.templateId, 'builtin-wbfr-classic');
  assert.equal(wbfr.websiteUrl, 'www.wbfr.agristack.gov.in');
  assert.equal(wbfr.helplineText, '');
  assert.equal(wbfr.includeAadhaarOnFront, false);
  assert.equal(wbfr.frontBackground.botanicalBackdrop, 'wheat-right');
  assert.equal(wbfr.backBackground.botanicalBackdrop, 'wheat-left');

  const landTable = wbfr.backElements.find((e) => e.id === 'wb-b-land-table');
  assert.equal(landTable?.tableVariant, 'wbfr-8col');
  assert.deepEqual(
    getEightColumnTableDefinitions('wbfr-8col').map((c) => c.label),
    [
      'State/UT',
      'District',
      'Sub District',
      'Village',
      'S No.',
      'Owner Name',
      'Identifier name & Type',
      'Total Area',
    ],
  );

  const pages = makeMockPages();
  const {fields, fieldMeta} = extractFieldsFromPages(pages);
  const landRecords = extractLandRecordsFromPages(pages);
  const record = buildFarmerRecordFromExtraction(
    'rec-wbfr',
    'wbfr-sample.pdf',
    pages,
    fields,
    fieldMeta,
    landRecords,
    null,
  );

  assert.equal(resolveFarmerFieldValue(record, 'websiteUrl', wbfr), 'www.wbfr.agristack.gov.in');
  assert.equal(resolveFarmerFieldValue(record, 'helplineText', wbfr), '');
  assert.match(resolveFarmerFieldValue(record, 'downloadDate', wbfr), /^\d{2}\/\d{2}\/\d{4}$/);
  assert.equal(resolveFarmerFieldValue(record, 'approvalDate', wbfr), '14/02/2026');
  assert.ok(resolveFarmerFieldValue(record, 'careOfAddress', wbfr).startsWith('C/O Haradhan Mondal'));
});

test('normalizeOnlineExtractionPayload enforces Farmer ID != Enrollment Number, preserves Bengali, and filters empty land rows', () => {
  const record = normalizeOnlineExtractionPayload(
    'online-1',
    'wbfr-online.pdf',
    {
      pageCount: 4,
      enrollmentNumber: 'WB2026998877',
      farmerId: 'WB2026998877', // must be rejected because it mirrors enrollmentNumber
      approvalDate: '15/12/2025',
      farmerNameEnglish: 'SUBRATA MONDAL',
      farmerNameLocal: 'সুব্রত মণ্ডল',
      gender: 'পুরুষ',
      dateOfBirth: '15/06/1984',
      casteCategory: 'OBC',
      areaClassification: 'Rural',
      careOfName: 'Haradhan Mondal',
      addressEnglish: 'Vill- Kalipur, Dist- South 24 Parganas, West Bengal, 700150',
      aadhaarOptional: '-',
      landRecords: [
        {khataNumber: '12', khasraNumber: '405', area: '0.45', areaUnit: 'Acre', sourcePage: 2},
        {khataNumber: '-', khasraNumber: '-', area: '-', sourcePage: 2}, // empty sentinel row must be dropped
        {khataNumber: '18', surveyOrRecordNumber: '512', area: '0.60', areaUnit: 'Acre', sourcePage: 3},
      ],
    },
    null,
    undefined,
    new Date(Date.UTC(2026, 11, 14)),
  );

  assert.equal(record.sourcePageCount, 4);
  assert.equal(record.enrollmentNumber, 'WB2026998877');
  assert.equal(record.farmerId, '');
  assert.equal(record.fieldMeta.farmerId.level, 'missing');
  assert.equal(record.farmerNameEnglish, 'SUBRATA MONDAL');
  assert.equal(record.farmerNameLocal, 'সুব্রত মণ্ডল');
  assert.equal(record.gender, 'Male');
  assert.equal(record.age, '42');
  assert.equal(record.aadhaarOptional, '');
  assert.equal(record.landRecords.length, 2);
  assert.equal(record.landRecords[0].khasraNumber, '405');
  assert.equal(record.landRecords[1].khasraNumber, '512');
  assert.equal(record.landRecords[1].sourcePage, 3);
  assert.equal(record.totalLandRecords, 2);
});

test('server RAM PDF utilities validate headers, parse fenced JSON, and map fallback pages cleanly', () => {
  assert.equal(hasPdfMagicHeader(new Uint8Array(Buffer.from('%PDF-1.7\n...'))), true);
  assert.equal(hasPdfMagicHeader(new Uint8Array(Buffer.from('NOT_A_PDF'))), false);

  const fenced = 'Here is the JSON:\n```json\n{"farmerNameEnglish":"Subrata Das","farmerId":""}\n```';
  const parsed = safeParseModelJson(fenced);
  assert.equal(parsed.farmerNameEnglish, 'Subrata Das');
  assert.equal(parsed.farmerId, '');

  const pages = makeMockPages();
  const fallback = buildFallbackOnlinePayloadFromPages(pages);
  assert.equal(fallback.enrollmentNumber, 'WB202601984421');
  assert.equal(fallback.farmerId, '');
  assert.equal(fallback.farmerNameEnglish, 'Subrata Kumar Mondal');
  assert.equal(fallback.farmerNameLocal, 'সুব্রত কুমার মণ্ডল');
  assert.equal(fallback.landRecords?.length, 3);
});

test('real 9-page WBFR raster PDF opens cleanly in RAM and maps portrait photoBox to Page-1 image', async () => {
  const pdfPath = 'public/assets/aistudio/19_321_2390_331311_005103_14a50997.pdf';
  assert.equal(fs.existsSync(pdfPath), true);
  const rawBuffer = fs.readFileSync(pdfPath);

  const ram = await extractPdfInRam(rawBuffer);
  assert.equal(ram.pageCount, 9);
  assert.equal(ram.pages.length, 9);
  assert.ok(ram.firstPageImageDataUrl?.startsWith('data:image/jpeg;base64,'));
  assert.ok(ram.firstPageImagePlacement !== null);
  assert.ok(ram.firstPageImagePlacement!.widthRatio > 0.95);
  assert.ok(ram.firstPageImagePlacement!.heightRatio > 0.85);

  const mapped = mapPdfPagePhotoBoxToImageBox(
    {xmin: 844, ymin: 242, xmax: 958, ymax: 432},
    ram.firstPageImagePlacement,
  );
  assert.ok(mapped !== null);
  assert.equal(mapped!.xmin, 844);
  assert.equal(mapped!.xmax, 958);
  assert.ok(mapped!.ymin >= 210 && mapped!.ymin <= 235);
  assert.ok(mapped!.ymax >= 420 && mapped!.ymax <= 445);
});

test('built-in card templates omit enrollmentNumber, display Farmer ID, sanitize stacked decimal areas, and inspect Debulal PDF in RAM', async () => {
  for (const tpl of BUILT_IN_TEMPLATES) {
    const allEls = [...tpl.frontElements, ...tpl.backElements];
    assert.equal(
      allEls.some((el) => el.fieldBinding === 'enrollmentNumber'),
      false,
      `Template ${tpl.templateId} should not render enrollmentNumber on the card`,
    );
    assert.equal(
      allEls.some((el) => el.fieldBinding === 'disclaimer'),
      false,
      `Template ${tpl.templateId} should not render card disclaimer text`,
    );
    assert.equal(resolveFarmerFieldValue(null, 'disclaimer', tpl), '');
  }
  const wbfr = BUILT_IN_TEMPLATES[0];
  assert.equal(
    wbfr.frontElements.some((el) => el.fieldBinding === 'farmerId'),
    true,
  );
  assert.equal(
    wbfr.frontElements.find((el) => el.id === 'wb-f-emblem-right')?.imageDataUrl,
    '/assets/aistudio/Seal_of_West_Bengal.svg_b584c82e.png',
  );
  assert.equal(
    wbfr.backElements.find((el) => el.id === 'wb-b-emblem-right')?.imageDataUrl,
    '/assets/aistudio/Seal_of_West_Bengal.svg_b584c82e.png',
  );

  const normalized = normalizeOnlineExtractionPayload('online-debulal', 'debulal.pdf', {
    pageCount: 3,
    enrollmentNumber: '19_321_2387_330950_005026',
    farmerId: '12324858909',
    consentDate: '03/11/2026',
    farmerNameEnglish: 'DEBULAL KUIRI',
    farmerNameLocal: 'দেবুলাল কুইরী',
    identifierNameLocal: 'সনাতন কুইরী',
    addressEnglish: 'KUKURGORIA ,KUKURGORIA ,KUKURGORIA',
    addressLocal: 'কুকুরগড়িয়া, কুকুরগড়িয়া,কুকুরগড়িয়া,',
    totalLandArea: '0.012589',
    totalLandAreaUnit: 'Hectare',
    landRecords: [
      {
        state: 'WEST BENGAL',
        district: 'PURULIA',
        subDistrict: 'Purulia - I',
        village: 'Satar',
        surveyOrRecordNumber: '1319',
        subSurveyNumber: '*',
        ownerName: 'দেবুলাল কুইরী',
        identifierName: 'সনাতন',
        ownerType: 'Single',
        ownershipShare: 'Whole Share',
        area: '0.1130.280',
        areaUnit: 'Hectare',
        sourcePage: 2,
      },
    ],
  });
  assert.equal(normalized.farmerId, '12324858909');
  assert.equal(normalized.consentDate, '03/11/2026');
  assert.equal(normalized.approvalDate, '03/11/2026');
  assert.equal(resolveFarmerFieldValue(normalized, 'approvalDate', wbfr), '03/11/2026');
  assert.equal(normalized.areaClassification, 'Rural');
  assert.equal(resolveFarmerFieldValue(normalized, 'areaClassification', wbfr), 'Rural');
  assert.equal(normalized.addressEnglish, 'KUKURGORIA, KUKURGORIA, KUKURGORIA');
  assert.equal(normalized.addressLocal, 'কুকুরগড়িয়া, কুকুরগড়িয়া, কুকুরগড়িয়া');
  assert.equal(normalized.district, 'PURULIA');
  assert.equal(normalized.state, 'WEST BENGAL');
  assert.equal(normalized.landRecords[0].area, '0.113');
  assert.equal(normalized.landRecords[0].ownerType, 'Single');
  assert.equal(normalized.landRecords[0].ownershipShare, 'Whole Share');
  assert.equal(
    resolveFarmerFieldValue(normalized, 'careOfAddress', wbfr),
    'C/O সনাতন কুইরী, KUKURGORIA, Purulia - I, PURULIA, WEST BENGAL',
  );
  assert.equal(buildQrPayload(normalized, wbfr.qrConfig), 'FARMER-INFO-REF:12324858909');

  // Bengali-only address fallback on card back when addressEnglish is empty
  const bengaliOnly = normalizeOnlineExtractionPayload('online-bn', 'bn.pdf', {
    farmerNameEnglish: 'DEBULAL KUIRI',
    identifierNameLocal: 'সনাতন কুইরী',
    addressLocal: 'কুকুরগড়িয়া, কুকুরগড়িয়া,',
    consentDate: '12/12/2026',
  });
  assert.equal(bengaliOnly.approvalDate, '12/12/2026');
  assert.equal(bengaliOnly.areaClassification, 'Rural');
  assert.equal(
    resolveFarmerFieldValue(bengaliOnly, 'careOfAddress', wbfr),
    'C/O সনাতন কুইরী, কুকুরগড়িয়া',
  );

  const urbanSample = normalizeOnlineExtractionPayload('online-urban', 'urban.pdf', {
    farmerNameEnglish: 'RAMESH DAS',
    addressEnglish: 'Ward No 4, Purulia Municipality, West Bengal',
  });
  assert.equal(urbanSample.areaClassification, 'Urban');
  assert.equal(resolveFarmerFieldValue(urbanSample, 'areaClassification', wbfr), 'Urban');

  const pdfPath = 'public/assets/aistudio/19_321_2387_330950_005026_4645a457.pdf';
  assert.equal(fs.existsSync(pdfPath), true);
  const ram = await extractPdfInRam(fs.readFileSync(pdfPath));
  assert.equal(ram.pageCount, 3);
  assert.ok(ram.firstPageImageDataUrl?.startsWith('data:image/jpeg;base64,'));
});

test('AgriStack Digital Green PVC template is registered with 8-column land table and safe Aadhaar defaults', () => {
  const pvc = BUILT_IN_TEMPLATES.find((t) => t.templateId === 'builtin-agristack-pvc-green');
  assert.ok(pvc, 'Expected builtin-agristack-pvc-green in BUILT_IN_TEMPLATES');
  assert.equal(pvc!.includeAadhaarOnFront, false);
  assert.equal(
    pvc!.frontElements.some((e) => e.logoStyle === 'agristack-wordmark-light'),
    true,
  );
  assert.equal(
    pvc!.frontElements.some((e) => e.logoStyle === 'farmer-mascot'),
    true,
  );
  const landTable = pvc!.backElements.find((e) => e.type === 'land-table');
  assert.equal(landTable?.tableVariant, 'detailed-8col');
  assert.equal(
    [...pvc!.frontElements, ...pvc!.backElements].some((e) => e.fieldBinding === 'enrollmentNumber'),
    false,
  );
});

test('NDJSON stream parser handles split TCP chunks and streaming progress advances past 84% smoothly', () => {
  const part1 = parseNdjsonChunk('', '{"type":"progress","percent":36,"message":"Connected"}\n{"type":"pro');
  assert.equal(part1.events.length, 1);
  assert.equal(part1.events[0].type, 'progress');
  assert.equal(part1.remainder, '{"type":"pro');

  const part2 = parseNdjsonChunk(
    part1.remainder,
    'gress","percent":88,"message":"Receiving data"}\n{"type":"error","status":503,"error":"Busy","retryable":true}\n',
  );
  assert.equal(part2.events.length, 2);
  assert.equal(part2.events[0].type, 'progress');
  if (part2.events[0].type === 'progress') {
    assert.equal(part2.events[0].percent, 88);
  }
  assert.equal(part2.events[1].type, 'error');
  assert.equal(part2.remainder, '');

  const pStart = computeStreamingPercent(0, 3);
  const pMid = computeStreamingPercent(3200, 3);
  const pHigh = computeStreamingPercent(14000, 3);
  assert.equal(pStart, 42);
  assert.ok(pMid > pStart && pMid < pHigh);
  assert.ok(pHigh > 84 && pHigh <= 91);

  const w0 = computeWaitingPercent(0);
  const w5 = computeWaitingPercent(5000);
  const w20 = computeWaitingPercent(20000);
  const w60 = computeWaitingPercent(60000);
  assert.equal(w0, 30);
  assert.ok(w5 > 30 && w20 > w5 && w60 > w20 && w60 <= 88);
});






