import { useCallback, useEffect, useRef, useState } from 'react';

// Focus is lost when it fell to the document body, or is still on a control
// that can no longer hold it: disabled, or inside a dialog that has closed
// (browsers move it away a moment later).
function isFocusLost(): boolean {
  const active = document.activeElement;
  return (
    active === null ||
    active === document.body ||
    active.matches(':disabled') ||
    active.closest('dialog:not([open])') !== null
  );
}

// EN-301, EN-302 (spec web-focus-management): an action can disable, replace or
// remove the very control that started it, and keyboard focus then falls to
// the document body. Call actionStarted when the user acts, before any dialog
// opens, and actionFinished in the same tick as the state updates that end the
// action. If focus was lost, it returns to the control when it is still usable
// (React keeps the element when one button replaces another in place), else to
// the heading given headingRef. A user who has moved elsewhere is left there.
// Nothing scrolls, so a mouse user stays where they were.
export function useActionFocus() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [finishedCount, setFinishedCount] = useState(0);

  const actionStarted = useCallback(() => {
    const active = document.activeElement;
    // Safari does not focus a clicked button: then there is no focus to keep.
    triggerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
  }, []);
  const actionFinished = useCallback(() => setFinishedCount((count) => count + 1), []);

  // An effect, so the control is already enabled, replaced or gone.
  useEffect(() => {
    const trigger = triggerRef.current;
    if (finishedCount === 0 || trigger === null || !isFocusLost()) {
      return;
    }
    const usable = trigger.isConnected && !trigger.matches(':disabled');
    (usable ? trigger : headingRef.current)?.focus({ preventScroll: true });
  }, [finishedCount]);

  return { headingRef, actionStarted, actionFinished };
}
