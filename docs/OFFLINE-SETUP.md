# Offline PWA Setup & Usage Guide

## Initial Installation (Requires Internet Once)
1. Open Farmer ID Studio in Chrome, Edge, Brave, or Android Chrome while online.
2. Wait for the Service Worker to install and precache the app shell, bundled fonts, PDF.js worker, and Tesseract WASM core.
3. Click **Install App** in the top bar (or use the browser address-bar install prompt).

## Optional Offline OCR Language Packs
- Standard searchable AgriStack PDFs extract text via PDF.js and do **not** require OCR.
- For scanned image-only PDFs or photos while offline, open **Settings → Offline Assets** and import local `eng.traineddata.gz` and/or `ben.traineddata.gz` files into browser CacheStorage.

## Printing CR80 Cards
- **PVC Card Printer:** Download **Two-Sided CR80 PDF** at 600 DPI (exact 85.60 × 53.98 mm).
- **A4 Inkjet/Laser:** Download **Print-Ready PDF** or **A4 Sheet PDF** with bleed & crop marks enabled, and print at **100% / Actual Size** (never Fit to Page).
