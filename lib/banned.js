// Whether the server has banned this account. Set from two places: the API's 403 `account_banned` (lib/apiClient.js)
// and Firebase's `auth/user-disabled` (hooks/AuthContext.js, components/onboarding/auth/errors.js).
// While it is on, app/_layout.jsx shows screens/BannedScreen.jsx instead of the app.
import { useSyncExternalStore } from 'react';

let banned = false;
const listeners = new Set();

export function setBanned(value) {
  if (banned === value) return;
  banned = value;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useBanned = () => useSyncExternalStore(subscribe, () => banned);

export const isAccountDisabledError = (error) => error?.code === 'auth/user-disabled';
export const isBannedResponse = (error) => error?.response?.status === 403 && error.response.data?.error === 'account_banned';
