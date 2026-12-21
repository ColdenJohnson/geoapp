import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import * as FileSystem from 'expo-file-system';

// Captured-but-unsubmitted photos. Each capture is moved into documentDirectory right away so it
// survives app kills; a draft is removed once it is enqueued for upload (the queue keeps its own
// copy) or explicitly discarded. Only the newest MAX_CAPTURE_DRAFTS are kept (plus any still open).
export const MAX_CAPTURE_DRAFTS = 3;
const INDEX_KEY_PREFIX = 'capture_drafts_v1';

let chain = Promise.resolve();
// Drafts currently shown in a capture screen (quick_capture stays mounted as a tab). Eviction
// skips these, so the store may briefly exceed MAX_CAPTURE_DRAFTS; the tray shows the newest ones.
const openDraftIds = new Set();

export function markDraftOpen(id) {
  if (id) openDraftIds.add(id);
}

export function markDraftClosed(id) {
  openDraftIds.delete(id);
}

// For screens about to enqueue: the draft file can vanish (evicted elsewhere, OS cleanup).
export async function captureFileExists(uri) {
  if (!uri) return false;
  try {
    return Boolean((await FileSystem.getInfoAsync(uri))?.exists);
  } catch {
    return false;
  }
}

// Serialize index read-modify-writes so overlapping saves/removes can't clobber each other.
function serialize(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

function getUid() {
  const uid = auth().currentUser?.uid;
  return typeof uid === 'string' && uid ? uid : null;
}

function draftsDir(uid) {
  return `${FileSystem.documentDirectory}capture-drafts/${uid}/`;
}

function fileName(id) {
  return `${id}.jpg`;
}

// The index stores ids only: iOS moves the app container on updates, so absolute paths go stale.
async function readIndex(uid) {
  try {
    const parsed = JSON.parse(await AsyncStorage.getItem(`${INDEX_KEY_PREFIX}:${uid}`));
    return Array.isArray(parsed)
      ? parsed.filter((d) => d?.id).map((d) => ({ id: d.id, createdAt: d.createdAt, uri: `${draftsDir(uid)}${fileName(d.id)}` }))
      : [];
  } catch {
    return [];
  }
}

function writeIndex(uid, drafts) {
  const entries = drafts.map(({ id, createdAt }) => ({ id, createdAt }));
  return AsyncStorage.setItem(`${INDEX_KEY_PREFIX}:${uid}`, JSON.stringify(entries));
}

function deleteFile(uri) {
  return FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

// Moves the camera temp file into the drafts folder and returns the draft ({id, uri, createdAt}).
export function saveCaptureDraft(sourceUri) {
  return serialize(async () => {
    const uid = getUid();
    if (!uid || !sourceUri) return null;
    const dir = draftsDir(uid);
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const id = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const uri = `${dir}${fileName(id)}`;
    await FileSystem.moveAsync({ from: sourceUri, to: uri });
    const draft = { id, uri, createdAt: Date.now() };
    const drafts = [draft, ...(await readIndex(uid))];
    const isKept = (d, index) => index < MAX_CAPTURE_DRAFTS || openDraftIds.has(d.id);
    await writeIndex(uid, drafts.filter(isKept));
    await Promise.all(drafts.filter((d, i) => !isKept(d, i)).map((evicted) => deleteFile(evicted.uri)));
    return draft;
  });
}

export function removeCaptureDraft(id) {
  return serialize(async () => {
    const uid = getUid();
    if (!uid || !id) return;
    const drafts = await readIndex(uid);
    const target = drafts.find((d) => d.id === id);
    if (!target) return;
    await writeIndex(uid, drafts.filter((d) => d.id !== id));
    await deleteFile(target.uri);
  });
}

// Newest first. Also reconciles the index with disk: drops entries whose file is gone and
// deletes files no entry points at (e.g. app killed between the move and the index write).
export function listCaptureDrafts() {
  return serialize(async () => {
    const uid = getUid();
    if (!uid) return [];
    const dir = draftsDir(uid);
    const drafts = await readIndex(uid);
    const files = await FileSystem.readDirectoryAsync(dir).catch(() => []);
    const fileSet = new Set(files);
    const live = drafts.filter((d) => fileSet.has(fileName(d.id)));
    const known = new Set(live.map((d) => fileName(d.id)));
    await Promise.all(files.filter((name) => !known.has(name)).map((name) => deleteFile(`${dir}${name}`)));
    if (live.length !== drafts.length) {
      await writeIndex(uid, live);
    }
    return live;
  });
}
