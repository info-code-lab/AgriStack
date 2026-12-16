# Privacy & Security Specification

## Core Guarantees
1. **Zero uploads:** No farmer PDF, photograph, personal detail, Aadhaar number, or land record is ever transmitted to any server or third-party API.
2. **No remote assets at runtime:** Fonts (`@fontsource/plus-jakarta-sans`, `@fontsource/dm-sans`, `@fontsource/ibm-plex-mono`, `@fontsource/noto-sans-bengali`), icons (`lucide-react`), PDF.js worker, Tesseract WASM core, QR generator, jsPDF, and JSZip are bundled locally.
3. **Volatile personal state:** Active farmer records exist strictly in browser RAM and are wiped on reload or when clicking **Clear Session**.
4. **No Aadhaar by default:** Aadhaar is hidden from generated cards and excluded from QR codes by default.
5. **Non-sensitive QR default:** Local QR codes default to a non-sensitive card reference (`FARMER-INFO-REF:...`) and never imply official government verification.
6. **Honest Information Card labeling:** Every template includes an editable disclaimer clarifying the output is a user-generated Farmer Information Card, not an officially issued government identity card.
7. **Optional AES-GCM local project saving:** Disabled by default in Settings. When explicitly enabled, uses Web Crypto PBKDF2 (150,000 iterations, SHA-256) + AES-GCM 256-bit encryption with a user-controlled passphrase; strips Aadhaar unless requested; never syncs.
