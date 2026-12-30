// Sends the contacts' phone numbers and names to the server, which keeps keyed hashes of the numbers and encrypts the names. They
// are for suggesting friends and for saying who joined. Only runs after the user agreed on a card that says so (SPEC 2.4 and 10).
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import { randomUUID } from 'expo-crypto';

import { fetchContactMatches } from '@/lib/api';
import { deviceRegion, loadContacts, toNamedNumbers } from '@/lib/contactDiscovery';
import { syncContacts } from '@/lib/onboarding/api';
import { getContacts } from '@/lib/onboarding/permissions';

const CHUNK = 500; // numbers per request
const NAME_LENGTH = 60; // keeps a request under the 100 kB an older server takes
const MAX_NUMBERS = 5000; // what the server keeps per person
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const syncedKey = (uid) => `contacts_synced_v2:${uid}`; // when this account last synced, so also: it agreed to the new wording (v1 said that names stay on the phone)

const lastSyncedAt = async (uid) => Number(await AsyncStorage.getItem(syncedKey(uid)).catch(() => null)) || 0;
export const hasSyncedContacts = async (uid) => (await lastSyncedAt(uid)) > 0;

async function run({ region }) {
  const user = auth().currentUser;
  if (!user) return { ok: false, count: 0 };
  const contacts = (await toNamedNumbers(await loadContacts(), { region, ownPhone: user.phoneNumber })).slice(0, MAX_NUMBERS);
  const syncId = randomUUID();
  const chunks = [];
  for (let i = 0; i === 0 || i < contacts.length; i += CHUNK) chunks.push(contacts.slice(i, i + CHUNK));
  const send = (chunk, last) => syncContacts({
    syncId, region, numbers: chunk.map(({ number }) => number), names: chunk.map(({ name }) => (name ? Array.from(name).slice(0, NAME_LENGTH).join('') : null)), last,
  });
  // All at once, except the last: it tells the server which contacts are gone, so the others must be in.
  const results = await Promise.all(chunks.slice(0, -1).map((chunk) => send(chunk, false)));
  if (results.every((result) => result.ok)) results.push(await send(chunks[chunks.length - 1], true));
  if (!results.every((result) => result.ok)) return { ok: false, count: 0 };
  // The server can't store contacts right now, but it can still look them up once.
  const isOff = results.some((result) => result.data?.enabled === false);
  const matches = isOff ? await fetchContactMatches({ phoneNumbers: contacts.map(({ number }) => number), defaultCountry: region }) : undefined;
  await AsyncStorage.setItem(syncedKey(user.uid), String(Date.now())).catch(() => {});
  return { ok: true, count: contacts.length, ...(matches ? { matches } : null) };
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
