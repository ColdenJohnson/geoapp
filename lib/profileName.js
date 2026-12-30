// Saves the name chosen in the onboarding in the background. One that didn't make it is kept on the phone and tried again at launch.
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';

import { updateUserProfile } from '@/lib/api';

const RETRY_AFTER_MS = [0, 2000, 8000];
const pendingKey = (uid) => `profile_name_pending_v1:${uid}`;
let latest = null; // the newest save; an older one stops retrying

export async function forgetPendingName(uid) {
  latest = null;
  await AsyncStorage.removeItem(pendingKey(uid)).catch(() => {});
}

export async function saveProfileName(uid, name) {
  const job = {};
  latest = job;
  await AsyncStorage.setItem(pendingKey(uid), name).catch(() => {});
  for (const delay of RETRY_AFTER_MS) {
    /* eslint-disable no-await-in-loop */
    if (delay) await new Promise((resolve) => { globalThis.setTimeout(resolve, delay); });
    if (latest !== job || auth().currentUser?.uid !== uid) return false;
    if (await updateUserProfile(uid, { display_name: name })) {
      if (latest === job) await forgetPendingName(uid);
      return true;
    }
    /* eslint-enable no-await-in-loop */
  }
  return false;
}

export async function resumeProfileName(uid, onSaved) {
  const name = await AsyncStorage.getItem(pendingKey(uid)).catch(() => null);
  if (name && !latest && await saveProfileName(uid, name)) onSaved({ display_name: name });
}
