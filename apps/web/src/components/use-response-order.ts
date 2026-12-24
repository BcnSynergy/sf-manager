import { useCallback, useRef } from 'react';

// EN-308: orders the responses of a request that can be sent again before the
// previous one ends. Call the returned function when sending; it gives back a
// check to call once when that request ends, which is false when the page has
// already shown a newer response, so the late one must be ignored. An older
// response that arrives first is accepted: it is still newer than the page.
export function useResponseOrder(): () => () => boolean {
  const lastSent = useRef(0);
  const lastShown = useRef(0);

  return useCallback(() => {
    lastSent.current += 1;
    const sent = lastSent.current;

    return () => {
      if (sent < lastShown.current) {
        return false;
      }
      lastShown.current = sent;
      return true;
    };
  }, []);
}
