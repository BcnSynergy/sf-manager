import { createContext, useContext } from 'react';
import type { PrivacyNotice } from '../api/privacy-notice';

// TD-62 (spec `privacy-notice`): the API's answer, or why there is none yet.
// The page tells "no notice" from "could not read it"; the links only show
// when there is a notice. PrivacyNoticeProvider fills it.
export type PrivacyNoticeState = 'loading' | 'failed' | PrivacyNotice;

export const PrivacyNoticeContext = createContext<PrivacyNoticeState>('loading');

export function usePrivacyNotice(): PrivacyNoticeState {
  return useContext(PrivacyNoticeContext);
}
