import { existsSync, readFileSync } from 'node:fs';
import { demoQrData, MANUAL_DEMO_QR_FILE } from './demo-manual-qr';

describe("the manual's demo QR data", () => {
  // Compared as data, so Prettier's layout of the file does not matter.
  it('matches the demo dataset (if not, run `npm run manual:demo-qr -w apps/api`)', () => {
    // The file is outside apps/api, so this test needs the whole repository.
    if (!existsSync(MANUAL_DEMO_QR_FILE)) {
      throw new Error(
        `${MANUAL_DEMO_QR_FILE} is missing: this test needs the whole repository checked out; run \`npm run manual:demo-qr -w apps/api\` to write it.`,
      );
    }
    const manual: unknown = JSON.parse(
      readFileSync(MANUAL_DEMO_QR_FILE, 'utf8'),
    );
    expect(manual).toEqual(demoQrData());
  });

  it('gives every extinguisher its fixed code', () => {
    const codes = demoQrData().communities.flatMap((c) =>
      c.extinguishers.map((e) => e.code),
    );
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z0-9]+$/);
    }
  });
});
