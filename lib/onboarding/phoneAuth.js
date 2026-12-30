// Phone sign-in, and linking a phone to an Apple account (SPEC 5.2). Everything stays in memory: numbers and codes are never stored.
// sendCode and confirmCode throw Firebase's errors: see components/onboarding/auth/errors.js.
import auth from '@react-native-firebase/auth';

// Firebase test number for e2e_tester (no SMS, code 123456).
const E2E_TEST_PHONE_NUMBER = '+16505553434';
export const RESEND_AFTER_MS = 30000;

let pending = null; // { e164, mode, sentAt, confirmation | verificationId }
let sending = null; // { e164, mode, promise }

async function request(e164, mode) {
  // This triggers app verification (silent APNs / reCAPTCHA) and sends the SMS. See docs/AUTH_RECAPTCHA.md.
  // Dev builds skip that verification for the e2e test number: on a fresh simulator it is a
  // reCAPTCHA challenge, which blocks scripted logins (docs/NEW_USER_TESTING.md).
  auth().settings.appVerificationDisabledForTesting = __DEV__ && e164 === E2E_TEST_PHONE_NUMBER;
  const sent = mode === 'link'
    ? { verificationId: (await auth().verifyPhoneNumber(e164)).verificationId }
    : { confirmation: await auth().signInWithPhoneNumber(e164) };
  pending = { ...sent, e164, mode, sentAt: Date.now() };
}

function start(e164, mode) {
  if (sending?.e164 === e164 && sending.mode === mode) return sending.promise; // a double tap
  const promise = request(e164, mode).finally(() => { if (sending?.promise === promise) sending = null; });
  sending = { e164, mode, promise };
  return promise;
}

// Back and "Get me in" again within 30 s for the same number: the first text still counts, so no second one.
export function sendCode(e164, { mode = 'signin' } = {}) {
  if (pending?.e164 === e164 && pending.mode === mode && resendIn() > 0) return Promise.resolve();
  return start(e164, mode);
}
export const resend = () => start(pending.e164, pending.mode);

export const pendingNumber = () => pending?.e164 ?? null;
// Whole seconds until another text may be sent.
export const resendIn = () => (pending ? Math.max(0, Math.ceil((pending.sentAt + RESEND_AFTER_MS - Date.now()) / 1000)) : 0);

export async function confirmCode(code) {
  if (!pending) throw Object.assign(new Error('No code was sent'), { code: 'auth/session-expired' });
  if (pending.mode === 'signin') {
    await pending.confirmation.confirm(code);
  } else {
    const user = auth().currentUser;
    try {
      await user.linkWithCredential(auth.PhoneAuthProvider.credential(pending.verificationId, code));
    } catch (error) {
      if (error?.code !== 'auth/provider-already-linked') throw error; // it has a phone already: nothing left to do
    }
    await user.getIdToken(true); // the token that carries the number, for syncPhone()
  }
  pending = null;
}
