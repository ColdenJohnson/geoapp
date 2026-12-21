/* eslint-env jest */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('@react-native-firebase/auth', () => {
  const state = { uid: 'u1' };
  const auth = jest.fn(() => ({ currentUser: state.uid ? { uid: state.uid } : null }));
  auth.__state = state;
  return auth;
});

jest.mock('expo-file-system', () => {
  const files = new Map();
  return {
    documentDirectory: 'file:///docs/',
    makeDirectoryAsync: jest.fn(async () => {}),
    getInfoAsync: jest.fn(async (uri) => ({ exists: files.has(uri) })),
    moveAsync: jest.fn(async ({ from, to }) => {
      if (!files.has(from)) throw new Error(`missing ${from}`);
      files.set(to, files.get(from));
      files.delete(from);
    }),
    deleteAsync: jest.fn(async (uri) => { files.delete(uri); }),
    readDirectoryAsync: jest.fn(async (dir) => (
      [...files.keys()].filter((uri) => uri.startsWith(dir)).map((uri) => uri.slice(dir.length))
    )),
    __files: files,
  };
});

const AsyncStorage = require('@react-native-async-storage/async-storage');
const FileSystem = require('expo-file-system');
const auth = require('@react-native-firebase/auth');
const drafts = require('@/lib/captureDrafts');

const DIR = 'file:///docs/capture-drafts/u1/';

let captureCount = 0;
function capture() {
  captureCount += 1;
  const uri = `file:///tmp/capture-${captureCount}.jpg`;
  FileSystem.__files.set(uri, `bytes-${captureCount}`);
  return uri;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  FileSystem.__files.clear();
  auth.__state.uid = 'u1';
  jest.clearAllMocks();
});

describe('capture drafts', () => {
  it('moves the capture into documentDirectory so it survives an app kill', async () => {
    const source = capture();
    const draft = await drafts.saveCaptureDraft(source);

    expect(draft.uri.startsWith(DIR)).toBe(true);
    expect(FileSystem.__files.has(source)).toBe(false); // camera temp file is gone
    expect(FileSystem.__files.get(draft.uri)).toBe('bytes-1');

    // Nothing is held in memory: the list is rebuilt from the persisted index + disk on relaunch.
    expect(JSON.parse(await AsyncStorage.getItem('capture_drafts_v1:u1'))).toEqual([
      { id: draft.id, createdAt: draft.createdAt },
    ]);
    expect(await drafts.listCaptureDrafts()).toEqual([expect.objectContaining({ id: draft.id, uri: draft.uri })]);
  });

  it('keeps only the newest 3, deleting the evicted file', async () => {
    const saved = [];
    for (let i = 0; i < 4; i += 1) {
      saved.push(await drafts.saveCaptureDraft(capture()));
    }
    const list = await drafts.listCaptureDrafts();
    expect(list.map((d) => d.id)).toEqual([saved[3].id, saved[2].id, saved[1].id]);
    expect(FileSystem.__files.has(saved[0].uri)).toBe(false);
    expect(drafts.MAX_CAPTURE_DRAFTS).toBe(3);
  });

  it('never evicts a draft that is open on screen, letting the store exceed 3', async () => {
    const open = await drafts.saveCaptureDraft(capture());
    drafts.markDraftOpen(open.id);
    const later = [];
    for (let i = 0; i < 3; i += 1) later.push(await drafts.saveCaptureDraft(capture()));

    expect(FileSystem.__files.has(open.uri)).toBe(true);
    expect((await drafts.listCaptureDrafts()).map((d) => d.id)).toEqual([...later.reverse().map((d) => d.id), open.id]);

    // Once closed it is evicted normally on the next save.
    drafts.markDraftClosed(open.id);
    await drafts.saveCaptureDraft(capture());
    expect(FileSystem.__files.has(open.uri)).toBe(false);
    expect(await drafts.listCaptureDrafts()).toHaveLength(3);
  });

  it('captureFileExists reports whether the file is still on disk', async () => {
    const draft = await drafts.saveCaptureDraft(capture());
    expect(await drafts.captureFileExists(draft.uri)).toBe(true);
    FileSystem.__files.delete(draft.uri);
    expect(await drafts.captureFileExists(draft.uri)).toBe(false);
    expect(await drafts.captureFileExists(null)).toBe(false);
  });

  it('removes a draft and its file (enqueued or discarded)', async () => {
    const a = await drafts.saveCaptureDraft(capture());
    const b = await drafts.saveCaptureDraft(capture());
    await drafts.removeCaptureDraft(a.id);
    expect((await drafts.listCaptureDrafts()).map((d) => d.id)).toEqual([b.id]);
    expect(FileSystem.__files.has(a.uri)).toBe(false);
    expect(FileSystem.__files.has(b.uri)).toBe(true);
  });

  it('cleans up orphan files and index entries whose file is missing', async () => {
    const kept = await drafts.saveCaptureDraft(capture());
    const lost = await drafts.saveCaptureDraft(capture());
    FileSystem.__files.delete(lost.uri);
    FileSystem.__files.set(`${DIR}orphan.jpg`, 'stray');

    const list = await drafts.listCaptureDrafts();
    expect(list.map((d) => d.id)).toEqual([kept.id]);
    expect(FileSystem.__files.has(`${DIR}orphan.jpg`)).toBe(false);
    expect(JSON.parse(await AsyncStorage.getItem('capture_drafts_v1:u1'))).toEqual([
      { id: kept.id, createdAt: kept.createdAt },
    ]);
  });

  it('serializes overlapping saves so none are lost from the index', async () => {
    const results = await Promise.all([capture(), capture(), capture()].map((uri) => drafts.saveCaptureDraft(uri)));
    const ids = (await drafts.listCaptureDrafts()).map((d) => d.id).sort();
    expect(ids).toEqual(results.map((d) => d.id).sort());
  });

  it('keeps drafts per user', async () => {
    await drafts.saveCaptureDraft(capture());
    auth.__state.uid = 'u2';
    expect(await drafts.listCaptureDrafts()).toEqual([]);
    auth.__state.uid = 'u1';
    expect(await drafts.listCaptureDrafts()).toHaveLength(1);
  });

  it('returns null when signed out instead of throwing', async () => {
    auth.__state.uid = null;
    await expect(drafts.saveCaptureDraft(capture())).resolves.toBeNull();
  });

  it('a failed move rejects and leaves the index untouched', async () => {
    await expect(drafts.saveCaptureDraft('file:///tmp/missing.jpg')).rejects.toThrow('missing');
    expect(await drafts.listCaptureDrafts()).toEqual([]);
  });
});
