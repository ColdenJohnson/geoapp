// First-party usage tracking, sent only to our own backend (geoapp_backend/utils/tracking.js).
// 1. Steps: how far a new install gets through sign-in and onboarding. Each step is recorded once per install.
//    New onboarding step: call trackStep('<id>') here in the app and add the id to
//    geoapp_backend/utils/journeySteps.js.
// 2. Sessions: how long the app is open.
// Nothing here may ever break or slow the app: failures are ignored and steps are retried on the next launch.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { apiPost } from '@/lib/apiClient';

const STORAGE_KEY = 'analytics_install_v1';
const HEARTBEAT_MS = 60 * 1000;
const NEW_SESSION_AFTER_MS = 30 * 60 * 1000;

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
  const unsent = Object.entries(install.steps).filter(([, step]) => !step.sent);
  if (!unsent.length) return;
  await apiPost('/app/events', {
    anonId: install.anonId,
    events: unsent.map(([name, { at, props }]) => ({ name, at, props })),
  }, { timeout: 10000 });
  unsent.forEach(([, step]) => { step.sent = true; });
  await saveInstall();
}

export function trackStep(name, props) {
  const at = Date.now();
  return inOrder(async () => {
    const { steps, known } = await loadInstall();
    // `known`: this install was already signed in when tracking arrived, so its journey can't be measured.
    if (known || steps[name]) return;
    steps[name] = { at, props };
    await saveInstall();
    await sendSteps();
  });
}

const METHODS = { phone: 'phone', 'apple.com': 'apple', password: 'email' };

// Called whenever there is a signed-in user, including one restored at launch.
export function trackSignedIn(fbUser, isNewAccount) {
  const provider = fbUser?.providerData?.[0]?.providerId;
  inOrder(async () => {
    const { steps } = await loadInstall();
    if (steps.login_viewed || install.known) return;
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
    inOrder(async () => { await loadInstall(); await sendSteps(); }); // steps that failed to send last time
    const tracker = createSessionTracker({
      send: (body) => { apiPost('/app/session', body, { timeout: 10000 }).catch(() => {}); },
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

export const resetForTests = () => { install = null; };
