# Farmer ID Studio — Offline Digital Farmer ID Card Maker

Privacy-first, offline-capable web application that converts AgriStack Farmer Registration PDFs into verified, customizable, print-ready CR80 (85.60 × 53.98 mm) Farmer Information Cards completely inside the browser.

## Development & Verification Commands
- Install dependencies: `npm install`
- Run dev server: `npm run dev`
- Type-check: `npm run lint`
- Production build: `npm run build`
- Run unit tests: `npx --yes tsx --test src/test/extraction-and-card.test.ts`

## Documentation
- `docs/ARCHITECTURE.md` — Client-only architecture and local IndexedDB schema.
- `docs/PRIVACY-AND-SECURITY.md` — Privacy guarantees and optional Web Crypto AES-GCM encryption.
- `docs/OFFLINE-SETUP.md` — PWA installation, offline OCR traineddata import, and CR80 printing.
