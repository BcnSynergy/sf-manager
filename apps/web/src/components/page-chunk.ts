import { lazy } from 'react';
import type { ComponentType } from 'react';

// EN-51: a page whose chunk failed to download. PageSuspense tells it apart
// from a page that crashed while rendering by this type, never by the error
// text, which differs between browsers ("Failed to fetch dynamically imported
// module", "Importing a module script failed", ...). An error thrown while the
// chunk's module first evaluates also lands here; recovering from either is
// the same reload.
export class PageChunkLoadError extends Error {
  constructor(cause: unknown) {
    super('A page chunk failed to load.', { cause });
    this.name = 'PageChunkLoadError';
  }
}

// TD-8 + EN-51: every lazy page goes through here, so a failed dynamic import
// always reaches the boundary as a PageChunkLoadError.
export function lazyWithChunkError(load: () => Promise<ComponentType>) {
  return lazy(() =>
    load().then(
      (component) => ({ default: component }),
      (error: unknown) => {
        throw new PageChunkLoadError(error);
      },
    ),
  );
}
