import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

export const FONTS_DIR = new URL('./src/assets/fonts/', import.meta.url);

// The SIL Open Font License requires each font's license to ship with it
// (web-visual-foundation, "Fonts Load From the App's Own Origin"; TD-58).
// Vite bundles the .woff2 files into dist/assets/ but never the *-OFL.txt
// files, so this copies them to dist/fonts/, as the manual does. Not into
// dist/assets/: the Caddyfile caches that folder as immutable, which only
// holds for content-hashed names.
export function fontLicenses(fontsDir: URL = FONTS_DIR): Plugin {
  return {
    name: 'font-licenses',
    apply: 'build',
    async generateBundle() {
      const names = (await readdir(fontsDir)).filter((name) => name.endsWith('-OFL.txt'));
      if (names.length === 0) {
        throw new Error(`No font licenses (*-OFL.txt) found in ${fileURLToPath(fontsDir)}`);
      }
      for (const name of names) {
        this.emitFile({
          type: 'asset',
          fileName: `fonts/${name}`,
          source: await readFile(new URL(name, fontsDir)),
        });
      }
    },
  };
}
