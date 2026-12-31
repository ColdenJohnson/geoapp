// First-party usage tracking, sent only to our own backend (geoapp_backend/utils/tracking.js).
// 1. Steps: how far a new install gets through sign-in and onboarding. Each step is recorded once per install.
//    New onboarding step: call trackStep('<id>') here in the app and add the id to
//    geoapp_backend/utils/journeySteps.js. Deploy the backend first: it drops names it doesn't know, for good.
// 2. Sessions: how long the app is open.
// Nothing here may ever break or slow the app: failures are ignored and steps are retried on the next launch.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { apiPost } from '@/lib/apiClient';
import { returnPhotoLoads, takePhotoLoads } from '@/lib/photoLoads';

const STORAGE_KEY = 'analytics_install_v1';
const HEARTBEAT_MS = 60 * 1000;
const NEW_SESSION_AFTER_MS = 30 * 60 * 1000;
const SEND_AFTER_MS = 2000; // steps come in bursts; send them together
const MAX_EVENTS = 15; // per request; the backend accepts 20 events and 4 KB

/* ---------- Steps ---------- */

let install = null; // { anonId, steps: { [name]: { at, props, sent } }, known }
let queue = Promise.resolve(); // one change at a time, so steps recorded together can't overwrite each other

const inOrder = (task) => {
  queue = queue.then(task).catch(() => {});
  return queue;
};

async function loadInstall() {
  if (!install) {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    install = stored ? JSON.parse(stored) : { anonId: Crypto.randomUUID(), steps: {}, known: false };
  }
  return install;
}

const saveInstall = () => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(install));

async function sendSteps() {
  await inOrder(loadInstall); // and everything recorded so far
  if (!install) return;
  const { anonId, steps } = install;
  const unsent = Object.entries(steps).filter(([, step]) => !step.sent);
  for (let i = 0; i < unsent.length; i += MAX_EVENTS) {
    const chunk = unsent.slice(i, i + MAX_EVENTS);
    // eslint-disable-next-line no-await-in-loop
    await apiPost('/app/events', {
      anonId,
      events: chunk.map(([name, { at, props }]) => ({ name, at, props })),
    }, { timeout: 10000 });
    chunk.forEach(([, step]) => { step.sent = true; });
    // eslint-disable-next-line no-await-in-loop
    await inOrder(saveInstall);
  }
}

let sending = Promise.resolve(); // one at a time, but not in `queue`: a slow request must not hold up saving
let sendTimer = null;
export function flushSteps() {
  globalThis.clearTimeout(sendTimer);
  sendTimer = null;
  sending = sending.then(sendSteps).catch(() => {});
  return sending;
}

// Saved at once, sent 2 s after the last one (and when the app is left or launched: see useStepSending).
export function trackStep(name, props) {
  const at = Date.now();
  return inOrder(async () => {
    const { steps, known } = await loadInstall();
    // `known`: this install was already signed in when tracking arrived, so its journey can't be measured.
    if (known || steps[name]) return;
    steps[name] = { at, props };
    await saveInstall();
    globalThis.clearTimeout(sendTimer);
    sendTimer = globalThis.setTimeout(flushSteps, SEND_AFTER_MS);
  });
}

export function useStepSending() {
  useEffect(() => {
    flushSteps(); // steps that failed to send last time
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'background') flushSteps(); });
    return () => subscription.remove();
  }, []);
}

const METHODS = { phone: 'phone', 'apple.com': 'apple', password: 'email' };

// Called whenever there is a signed-in user, including one restored at launch.
export function trackSignedIn(fbUser, isNewAccount) {
  const provider = fbUser?.providerData?.[0]?.providerId;
  inOrder(async () => {
    const { steps } = await loadInstall();
    if (steps.login_viewed || install.known || Object.keys(steps).some((name) => name.startsWith('onb_'))) return;
    install.known = true;
    await saveInstall();
  });
  trackStep('signed_in', { method: METHODS[provider], new_account: isNewAccount });
}

/* ---------- Sessions ---------- */

// A visit to the app. Coming back within 30 minutes continues it. Sends the total seconds in the foreground
// when it starts, about once a minute, and when the app is left.
export function createSessionTracker({ send, now = Date.now, newId = Crypto.randomUUID }) {
  let session = null; // { id, activeMs }
  let activeSince = null;
  let leftAt = null;

  const beat = () => {
    if (!session) return;
    const activeMs = session.activeMs + (activeSince === null ? 0 : now() - activeSince);
    send({ sessionId: session.id, activeSeconds: Math.round(activeMs / 1000) });
  };
  return {
    beat,
    open() {
      if (activeSince !== null) return;
      if (!session || now() - leftAt >= NEW_SESSION_AFTER_MS) session = { id: newId(), activeMs: 0 };
      activeSince = now();
      beat();
    },
    leave() {
      if (activeSince === null) return;
      session.activeMs += now() - activeSince;
      activeSince = null;
      leftAt = now();
      beat();
    },
  };
}

export function useSessionTracking(uid) {
  useEffect(() => {
    if (!uid) return undefined;
    const tracker = createSessionTracker({
      send: (body) => {
        const photoLoads = takePhotoLoads();
        apiPost('/app/session', { ...body, photoLoads }, { timeout: 10000 }).catch(() => returnPhotoLoads(photoLoads));
      },
    });
    let timer = null;
    const update = (state) => {
      if (state === 'active') {
        tracker.open();
        timer ??= globalThis.setInterval(tracker.beat, HEARTBEAT_MS);
      } else if (state === 'background') {
        globalThis.clearInterval(timer);
        timer = null;
        tracker.leave();
      }
    };
    update(AppState.currentState);
    const subscription = AppState.addEventListener('change', update);
    return () => {
      globalThis.clearInterval(timer);
      subscription.remove();
    };
  }, [uid]);
}

export const resetForTests = () => { install = null; globalThis.clearTimeout(sendTimer); };
