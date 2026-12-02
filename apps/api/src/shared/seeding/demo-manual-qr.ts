import * as path from 'node:path';
import { DEMO_LOGIN_ACCOUNTS } from '../../modules/demo/demo-accounts';
import { DEMO_DATASET, DEMO_SEED_PASSWORD } from './demo-dataset';

// user-manual spec "QR Codes of the Demo": the manual's QR page and demo
// tour are built from manual/src/data/demo-qr.json. The manual lives outside
// the npm workspaces and cannot import the dataset, so this projection is
// written there by `npm run manual:demo-qr -w apps/api`, and a test keeps the
// two equal.
export const MANUAL_DEMO_QR_FILE = path.resolve(
  __dirname,
  '../../../../../manual/src/data/demo-qr.json',
);

export function demoQrData() {
  const { communities, elements, assignments } = DEMO_DATASET;
  const assigned = (community: string, as: 'TECHNICIAN' | 'REPRESENTATIVE') =>
    assignments
      .filter((a) => a.communityName === community && a.as === as)
      .map((a) => a.userEmail);
  return {
    password: DEMO_SEED_PASSWORD,
    // The accounts the demo's login page offers, one per role (demo tour).
    accounts: DEMO_LOGIN_ACCOUNTS.map(({ email, role }) => ({ email, role })),
    communities: communities.map(({ name, address }) => ({
      name,
      address,
      technicians: assigned(name, 'TECHNICIAN'),
      representatives: assigned(name, 'REPRESENTATIVE'),
      extinguishers: elements
        .filter(
          (e) => e.communityName === name && e.elementType === 'EXTINGUISHER',
        )
        .map(({ code, name: elementName, location }) => ({
          code,
          name: elementName,
          location,
        })),
    })),
  };
}

export const demoQrJson = (): string =>
  `${JSON.stringify(demoQrData(), null, 2)}\n`;
