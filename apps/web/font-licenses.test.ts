// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { FONTS_DIR, fontLicenses } from './font-licenses.ts';
import viteConfig from './vite.config.ts';

// TD-58: the OFL requires each font's license to ship with it
// (web-visual-foundation, "Fonts Load From the App's Own Origin").
describe('fontLicenses build plugin', () => {
  const licenses = readdirSync(FONTS_DIR).filter((name) => name.endsWith('-OFL.txt'));

  async function emitted(fontsDir?: URL) {
    const emitFile = vi.fn();
    const plugin = fontLicenses(fontsDir);
    const hook = plugin.generateBundle as unknown as (this: {
      emitFile: typeof emitFile;
    }) => Promise<void>;
    await hook.call({ emitFile });
    return emitFile.mock.calls.map(([file]) => file as { fileName: string; source: Buffer });
  }

  it('is registered in the Vite config', () => {
    // Plugin options may nest arrays (react() returns one); flatten them.
    const plugins = ((viteConfig.plugins ?? []) as unknown[]).flat(3) as ({
      name?: string;
    } | null)[];
    expect(plugins.some((plugin) => plugin?.name === 'font-licenses')).toBe(true);
  });

  it('runs only for the production build', () => {
    expect(fontLicenses().apply).toBe('build');
  });

  it('emits every font license into fonts/, unchanged', async () => {
    expect(licenses).toEqual(['IBMPlexMono-OFL.txt', 'Montserrat-OFL.txt', 'PublicSans-OFL.txt']);

    const files = await emitted();

    expect(files.map((file) => file.fileName).sort()).toEqual(
      licenses.map((name) => `fonts/${name}`),
    );
    for (const file of files) {
      const name = file.fileName.replace('fonts/', '');
      expect(Buffer.from(file.source).toString('utf8'), name).toBe(
        readFileSync(new URL(name, FONTS_DIR), 'utf8'),
      );
    }
  });

  it('fails the build when no license file is found', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'font-licenses-'));
    try {
      await expect(emitted(pathToFileURL(`${empty}/`))).rejects.toThrow(
        'No font licenses (*-OFL.txt) found',
      );
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
