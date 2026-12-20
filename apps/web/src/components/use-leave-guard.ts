import { useEffect } from 'react';
import { useBlocker, type Blocker } from 'react-router';

// Asks before a page with unsaved edits is left. Any in-app navigation to
// another page (a button, a nav link, back/forward) waits for the returned
// blocker, which the page wires to its own ConfirmDialog (EN-129). Reloading
// or closing the tab shows the browser's own prompt, whose text is not ours
// to set (EN-131). Needs the data router set up in App.tsx.
export function useLeaveGuard(hasUnsavedEdits: boolean): Blocker {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedEdits && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!hasUnsavedEdits) {
      return;
    }
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      // Legacy browsers (Chrome/Edge before 119) need returnValue set.
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedEdits]);

  // The edits were saved while the question was open: there is nothing left
  // to lose, so the question is withdrawn and the user stays on the page.
  useEffect(() => {
    if (!hasUnsavedEdits && blocker.state === 'blocked') {
      blocker.reset();
    }
  }, [hasUnsavedEdits, blocker]);

  return blocker;
}
