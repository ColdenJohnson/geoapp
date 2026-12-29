// Firebase's auth errors in our words (SPEC 6.1). Null: nothing to say.
import NetInfo from '@react-native-community/netinfo';
import { isAccountDisabledError, setBanned } from '@/lib/banned';

export const OFFLINE = 'No connection. Try again when you’re back online.';
export const BAD_NUMBER = 'That number doesn’t look right.';
export const NUMBER_IN_USE = 'That number already has an account. Log out and use it to log in, or skip this.';
export const CODE_EXPIRED = 'That code expired. Get a new one.';
const WRONG_CODE = 'Wrong code. Try again.';
const BAD_LOGIN = 'That email and password don’t match.';
const TOO_MANY = 'Too many tries. Give it a few minutes.';

const TEXTS = {
  'auth/network-request-failed': OFFLINE,
  'auth/invalid-phone-number': BAD_NUMBER,
  'auth/missing-phone-number': BAD_NUMBER,
  'auth/too-many-requests': TOO_MANY,
  'auth/quota-exceeded': TOO_MANY,
  'auth/invalid-verification-code': WRONG_CODE,
  'auth/missing-verification-code': WRONG_CODE,
  'auth/code-expired': CODE_EXPIRED,
  'auth/session-expired': CODE_EXPIRED,
  'auth/invalid-verification-id': CODE_EXPIRED,
  'auth/credential-already-in-use': NUMBER_IN_USE,
  'auth/phone-number-already-exists': NUMBER_IN_USE,
  'auth/invalid-email': BAD_LOGIN,
  'auth/wrong-password': BAD_LOGIN,
  'auth/user-not-found': BAD_LOGIN,
  'auth/invalid-credential': BAD_LOGIN,
  'auth/invalid-login-credentials': BAD_LOGIN,
  'auth/web-context-cancelled': null, // closed the reCAPTCHA sheet
  ERR_REQUEST_CANCELED: null, // closed Apple's sheet
};

export function errorText(error) {
  if (isAccountDisabledError(error)) {
    setBanned(true); // app/_layout.jsx shows the banned screen
    return null;
  }
  if (error?.code in TEXTS) return TEXTS[error.code];
  console.warn('Sign-in failed', error?.code || error?.message);
  return 'Something went wrong. Try again.';
}

export async function isOffline() {
  const state = await NetInfo.fetch().catch(() => null);
  return state?.isConnected === false;
}
