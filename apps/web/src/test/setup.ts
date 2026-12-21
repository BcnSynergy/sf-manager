import '@testing-library/jest-dom/vitest';

// jsdom 30's HTMLDialogElement is a bare stub (extends HTMLElement with no
// overrides) — `showModal`/`close` are simply undefined, not "not
// implemented" stubs. Verified empirically against this repo's jsdom
// version: node_modules/jsdom/lib/jsdom/living/nodes/HTMLDialogElement-impl.js
// has no method overrides at all. Minimal polyfill so components built on
// the native <dialog> element (design.md Decision 4, ConfirmDialog) are
// testable under RTL. Toggles the reflected `open` attribute and moves focus —
// jsdom does not need to simulate real modality for component tests.
if (
  typeof HTMLDialogElement !== 'undefined' &&
  typeof HTMLDialogElement.prototype.showModal !== 'function'
) {
  // Focus goes in and comes back as in a browser: to the first control, then to
  // the one focused before, or to the document body if that one cannot take it.
  const focusedBefore = new WeakMap<HTMLDialogElement, Element | null>();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    focusedBefore.set(this, document.activeElement);
    this.setAttribute('open', '');
    this.querySelector<HTMLElement>('button')?.focus();
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    // Like a browser, a dialog already out of the document gives nothing back.
    if (!this.isConnected) {
      return;
    }
    const previous = focusedBefore.get(this);
    (document.activeElement as HTMLElement | null)?.blur();
    if (previous instanceof HTMLElement) {
      previous.focus();
    }
    this.dispatchEvent(new Event('close'));
  };
}

// jsdom has no layout: its scrollTo only logs "Not implemented". React Router's
// ScrollRestoration (App.tsx) calls it on every navigation.
if (typeof window !== 'undefined') {
  window.scrollTo = () => {};
}
