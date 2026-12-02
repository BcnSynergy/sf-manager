import { writeFileSync } from 'node:fs';
import { demoQrJson, MANUAL_DEMO_QR_FILE } from './demo-manual-qr';

// `npm run manual:demo-qr -w apps/api`: rewrites the manual's demo QR data
// after a change to the demo dataset (see demo-manual-qr.ts).
writeFileSync(MANUAL_DEMO_QR_FILE, demoQrJson());
console.log(`Wrote ${MANUAL_DEMO_QR_FILE}`);
