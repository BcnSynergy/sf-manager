import { useCallback, useRef } from 'react';

// EN-299: a confirmed action can remove the row that held the button with the
// keyboard focus, which then falls back to the document body. Give headingRef
// to the page's PageHeader and call focusHeading once the row is gone. It does
// not scroll, so a mouse user stays where they were in the list.
export function useHeadingFocus() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = useCallback(() => headingRef.current?.focus({ preventScroll: true }), []);

  return { headingRef, focusHeading };
}
