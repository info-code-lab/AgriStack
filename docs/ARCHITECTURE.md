# Farmer ID Studio — Architecture & Local Storage

## Client-Only Architecture
Farmer ID Studio is intentionally a **100% client-side Progressive Web App** with **no backend server and no cloud database**. Every PDF parse, OCR pass, QR generation, CR80 canvas composition, and PNG/PDF/ZIP export executes locally inside the user's browser.

## Module Separation
- `src/features/pdf-import/`: File validation (`file-validator.ts`) and local PDF.js wrapper (`pdf-loader.ts`) using bundled `/workers/pdf.worker.min.mjs`.
- `src/features/ocr/`: Local Tesseract.js worker manager (`local-ocr.ts`) using bundled `/ocr/worker.min.js` and `/ocr/tesseract-core-*.wasm`, plus local CacheStorage `.traineddata.gz` import.
- `src/features/extraction/`: Pure normalization (`normalizer.ts`), multi-signal page classification (`page-classifier.ts`), bilingual field extraction (`field-extractor.ts`), multi-page land table parsing (`table-extractor.ts`), validation (`validator.ts`), and 10-step orchestrator (`pipeline.ts`).
- `src/features/card-generator/`: 5 built-in CR80 (`85.60 × 53.98 mm`) templates (`default-templates.ts`) and high-DPI HTML5 Canvas renderer (`card-renderer.ts`).
- `src/features/qr-generator/`: Privacy-safe local QR payload builder and offline `qrcode` image generator (`qr-service.ts`).
- `src/features/export/`: Direct-download PNG, Two-Sided CR80 PDF, Print-Ready crop-mark PDF, A4 multi-card duplex sheet, and bulk ZIP engine (`export-engine.ts`).
- `src/database/`: Local IndexedDB (`farmer_id_studio_local`) repositories for non-personal settings, reusable templates, and optional opt-in AES-GCM encrypted projects.

## Local Data Lifecycle
- **RAM only (default):** Uploaded PDF bytes, `FarmerRecord` objects, photographs, page thumbnails, session history, and generated Blobs. Cleared on reload or via **Clear Session**.
- **IndexedDB (`farmer_id_studio_local`):** Stores `app_settings`, `templates`, `template_assets`, `user_preferences`, and (disabled by default, opt-in only) passphrase-encrypted `encrypted_projects`.
