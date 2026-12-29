// Sends the contacts' phone numbers to the server, which keeps keyed hashes of them to suggest friends and to say when someone
// joins. Never the names. Only runs after the user agreed on a card that says so (SPEC 2.4 and 10).
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import { randomUUID } from 'expo-crypto';

import { fetchContactMatches } from '@/lib/api';
import { deviceRegion, loadContacts, toPhoneNumbers } from '@/lib/contactDiscovery';
import { syncContacts } from '@/lib/onboarding/api';
import { getContacts } from '@/lib/onboarding/permissions';

const CHUNK = 500; // numbers per request
const MAX_NUMBERS = 5000; // what the server keeps per person
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const syncedKey = (uid) => `contacts_synced_v1:${uid}`; // when this account last synced, so also: it agreed to the new wording

const lastSyncedAt = async (uid) => Number(await AsyncStorage.getItem(syncedKey(uid)).catch(() => null)) || 0;
export const hasSyncedContacts = async (uid) => (await lastSyncedAt(uid)) > 0;

async function run({ region }) {
  const user = auth().currentUser;
  if (!user) return { ok: false, count: 0 };
  const numbers = (await toPhoneNumbers(await loadContacts(), { region, ownPhone: user.phoneNumber })).slice(0, MAX_NUMBERS);
  const syncId = randomUUID();
  let matches;
  // One after another: the last one tells the server which contacts are gone.
  for (let i = 0; i === 0 || i < numbers.length; i += CHUNK) {
    // eslint-disable-next-line no-await-in-loop
    const result = await syncContacts({ syncId, region, numbers: numbers.slice(i, i + CHUNK), last: i + CHUNK >= numbers.length });
    if (!result.ok) return { ok: false, count: 0 };
    if (result.data?.enabled === false) {
      // The server can't store contacts right now, but it can still look them up once.
      matches = await fetchContactMatches({ phoneNumbers: numbers, defaultCountry: region }); // eslint-disable-line no-await-in-loop
      break;
    }
  }
  await AsyncStorage.setItem(syncedKey(user.uid), String(Date.now())).catch(() => {});
  return { ok: true, count: numbers.length, ...(matches ? { matches } : null) };
}

let running = null;
// Resolves { ok, count, matches? }, never throws. `matches`: people found, only when the server can't store contacts.
export function syncContactsNow({ region = deviceRegion() } = {}) {
  running ??= run({ region })
    .catch((error) => {
      console.warn('Contacts sync failed', error?.message);
      return { ok: false, count: 0 };
    })
    .finally(() => { running = null; });
  return running;
}

// Weekly, for accounts that agreed before. Never for someone who only allowed contacts in an older version.
export async function maybeResyncContacts(uid) {
  const at = await lastSyncedAt(uid);
  if (!at || Date.now() - at < WEEK_MS) return;
  const { status } = await getContacts().catch(() => ({}));
  if (status === 'granted' || status === 'limited') await syncContactsNow();
}
