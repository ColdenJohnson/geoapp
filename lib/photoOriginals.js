// The high-quality copy of each photo you post (1440 px, for "Save photo"). It goes up after the post is live, on its own
// list, so a slow or failed one never holds up a post. The queue's copy of the capture is kept until it has arrived.
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import NetInfo from '@react-native-community/netinfo';
import * as FileSystem from 'expo-file-system';

import { attachPhotoOriginal } from '@/lib/api';
import { uploadOriginal } from '@/lib/uploadHelpers';

const GIVE_UP_AFTER_MS = 7 * 24 * 60 * 60 * 1000; // then the normal photo is what gets saved
const storageKey = (uid) => `photo_originals_v1:${uid}`;
const currentUid = () => auth().currentUser?.uid || null;
// Only the file name is stored: iOS moves the app's folder on updates.
const localPath = (item) => `${FileSystem.documentDirectory}queued-uploads/${item.file}`;
const deleteFile = (uri) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

let chain = Promise.resolve();
let isSending = false;

async function readList(uid) {
  const list = JSON.parse(await AsyncStorage.getItem(storageKey(uid)) || '[]');
  return Array.isArray(list) ? list : [];
}

// One change at a time, so two can't overwrite each other.
function changeList(uid, change) {
  const run = chain.then(async () => AsyncStorage.setItem(storageKey(uid), JSON.stringify(change(await readList(uid)))));
  chain = run.catch(() => {});
  return run;
}

// Takes over the queue's copy of a posted photo.
export async function keepOriginal({ id, photoId, localUri }) {
  const uid = currentUid();
  const file = localUri.split('/').pop();
  try {
    if (!uid || !photoId) throw new Error('no photo to attach it to');
    await changeList(uid, (list) => [...list.filter((item) => item.id !== id), { id, photoId: String(photoId), file, at: Date.now() }]);
  } catch (error) {
    console.warn('Original not kept', error?.message);
    await deleteFile(localUri);
  }
}

async function drop(uid, item) {
  await changeList(uid, (list) => list.filter((entry) => entry.id !== item.id));
  await deleteFile(localPath(item));
}

async function send(uid, item) {
  let { url } = item;
  if (Date.now() - item.at > GIVE_UP_AFTER_MS || !(url || (await FileSystem.getInfoAsync(localPath(item))).exists)) {
    await drop(uid, item);
    return;
  }
  if (!url) {
    url = await uploadOriginal(localPath(item), { uid, uploadKey: item.id });
    await changeList(uid, (list) => list.map((entry) => (entry.id === item.id ? { ...entry, url } : entry)));
  }
  if (currentUid() !== uid) return; // signed out meanwhile: it goes on when they're back
  try {
    await attachPhotoOriginal(item.photoId, url);
  } catch (error) {
    if (![400, 403, 404].includes(error?.response?.status)) throw error;
    // The photo is gone (the server deletes the file).
  }
  await drop(uid, item);
}

// Each waiting original once. What fails stays for the next time: a new post, back online, or the app opened again.
// `isBusy`: photos are being posted, and those go first.
export async function sendOriginals(isBusy = () => false) {
  const uid = currentUid();
  if (!uid || isSending) return;
  isSending = true;
  try {
    const tried = new Set();
    /* eslint-disable no-await-in-loop */
    while (!isBusy() && currentUid() === uid && (await NetInfo.fetch())?.isConnected) {
      const item = (await readList(uid)).find((entry) => !tried.has(entry.id));
      if (!item) break;
      tried.add(item.id);
      await send(uid, item).catch((error) => console.warn('Original not sent yet', error?.message));
    }
    /* eslint-enable no-await-in-loop */
  } catch (error) {
    console.warn('Could not send originals', error?.message);
  } finally {
    isSending = false;
  }
}

// The capture itself, while its original is still on the way.
export async function waitingOriginalUri(photoId) {
  const uid = currentUid();
  if (!uid) return null;
  try {
    const item = (await readList(uid)).find((entry) => entry.photoId === String(photoId));
    return item && (await FileSystem.getInfoAsync(localPath(item))).exists ? localPath(item) : null;
  } catch {
    return null;
  }
}
