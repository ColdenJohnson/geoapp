/* eslint-env jest */
// Upload queue: offline enqueue, reconnect processing, FIFO, failure keeps the file, thumbnails,
// post-upload votes.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: { uid: 'u1' } })));

jest.mock('@react-native-community/netinfo', () => {
  const listeners = [];
  return {
    fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
    addEventListener: jest.fn((cb) => { listeners.push(cb); return () => {}; }),
    __listeners: listeners,
  };
});

jest.mock('expo-file-system', () => {
  const files = new Map();
  return {
    documentDirectory: 'file:///docs/',
    getInfoAsync: jest.fn(async (uri) => ({ exists: files.has(uri) || uri.endsWith('/') })),
    makeDirectoryAsync: jest.fn(async () => {}),
    copyAsync: jest.fn(async ({ from, to }) => {
      if (!files.has(from)) throw new Error(`missing ${from}`);
      files.set(to, files.get(from));
    }),
    deleteAsync: jest.fn(async (uri) => { files.delete(uri); }),
    __files: files,
  };
});

jest.mock('@/lib/api', () => ({
  addPhoto: jest.fn(),
  newChallenge: jest.fn(),
  submitDailyPromptPhoto: jest.fn(),
  submitDailyPromptVote: jest.fn(),
  submitPostUploadVote: jest.fn(),
}));

jest.mock('@/lib/uploadHelpers', () => ({
  uploadImage: jest.fn(),
  uploadThumbnail: jest.fn(),
}));

jest.mock('@/lib/pinChallengeCache', () => ({
  readPinPhotosCache: jest.fn(async () => ({ photos: [] })),
  updatePinPhotosCache: jest.fn(async () => {}),
  writePinMetaCache: jest.fn(async () => {}),
  writePinPhotosCache: jest.fn(async () => {}),
}));

jest.mock('@/lib/dailyVoteCache', () => ({ clearDailyVoteOptions: jest.fn() }));

const SOURCE = 'file:///tmp/capture.jpg';
const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

let queue;
let api;
let helpers;
let NetInfo;
let FileSystem;
let AsyncStorage;

function loadQueue() {
  jest.isolateModules(() => {
    queue = require('@/lib/uploadQueue');
    api = require('@/lib/api');
    helpers = require('@/lib/uploadHelpers');
  });
}

async function settle() {
  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function online(isOnline) {
  NetInfo.fetch.mockResolvedValue({ isConnected: isOnline, isInternetReachable: isOnline });
}

async function storedItems() {
  const raw = await AsyncStorage.getItem('upload_queue_v1:u1');
  return raw ? JSON.parse(raw).items : [];
}

beforeEach(async () => {
  // The queue's long completion/wait timers would keep Jest alive; fake them, keep setImmediate real.
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  NetInfo = require('@react-native-community/netinfo');
  FileSystem = require('expo-file-system');
  AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  FileSystem.__files.clear();
  FileSystem.__files.set(SOURCE, 'jpeg-bytes');
  jest.clearAllMocks();
  online(true);
  loadQueue();
  helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
  helpers.uploadThumbnail.mockResolvedValue('https://img/thumb.jpg');
  api.addPhoto.mockResolvedValue({ success: true, photo: { _id: 'p1' } });
  api.newChallenge.mockResolvedValue({ pinId: 'pin-new' });
  api.submitPostUploadVote.mockResolvedValue({ ok: true, counted: false });
});

afterEach(() => {
  jest.useRealTimers();
  console.error.mockRestore();
  console.warn.mockRestore();
});

describe('upload queue', () => {
  it('queues offline, keeps the copied file, and uploads on reconnect', async () => {
    online(false);
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1', createdByHandle: 'me' });
    await settle();

    expect(helpers.uploadImage).not.toHaveBeenCalled();
    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'pending' })]);
    expect(FileSystem.__files.has(item.localUri)).toBe(true);

    online(true);
    queue.initializeUploadQueue();
    NetInfo.__listeners[NetInfo.__listeners.length - 1]({ isConnected: true, isInternetReachable: true });
    await settle();

    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: item.id,
    });
    expect(await storedItems()).toEqual([]);
    expect(FileSystem.__files.has(item.localUri)).toBe(false);
  });

  it('never sends a location', async () => {
    await queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: ' Hi ' });
    await settle();
    expect(api.newChallenge).toHaveBeenCalledWith('https://img/full.jpg', 'Hi', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: expect.any(String),
    });
    expect(JSON.stringify(api.newChallenge.mock.calls)).not.toMatch(/location/i);
  });

  it('still uploads the main photo when thumbnail generation fails', async () => {
    helpers.uploadThumbnail.mockResolvedValue(null);
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', expect.objectContaining({
      thumbUrl: undefined,
    }));
    expect(await storedItems()).toEqual([]);
  });

  it('keeps the item pending and the file on disk after a network failure, then retries', async () => {
    helpers.uploadImage.mockRejectedValueOnce(networkError());
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();

    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'pending' })]);
    expect(FileSystem.__files.has(item.localUri)).toBe(true);

    await queue.processUploadQueue();
    await settle();
    expect(api.addPhoto).toHaveBeenCalledTimes(1);
    expect(await storedItems()).toEqual([]);
  });

  it('retries 5xx server errors instead of failing', async () => {
    api.addPhoto.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { response: { status: 503 } }));
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'pending' })]);
  });

  it('marks 4xx failures failed but keeps the item and file retryable', async () => {
    api.addPhoto.mockRejectedValueOnce(Object.assign(new Error('nope'), {
      response: { status: 400, data: { error: 'Bad request' } },
    }));
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    const waiter = queue.waitForUploadQueueItem(item.id).catch((error) => error);
    await settle();

    expect((await waiter).message).toBe('Bad request');
    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'failed', error: 'Bad request' })]);
    expect(FileSystem.__files.has(item.localUri)).toBe(true);
    // The storage upload already succeeded; a retry only re-sends /add_photo.
    expect(helpers.uploadImage).toHaveBeenCalledTimes(1);

    await queue.retryUploadQueueItem(item.id);
    await settle();
    expect(helpers.uploadImage).toHaveBeenCalledTimes(1);
    expect(api.addPhoto).toHaveBeenCalledTimes(2);
    expect(await storedItems()).toEqual([]);
  });

  it('gives failed items another automatic attempt after an app restart', async () => {
    api.addPhoto.mockRejectedValueOnce(Object.assign(new Error('nope'), { response: { status: 409 } }));
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect((await storedItems())[0].state).toBe('failed');

    loadQueue(); // simulate a cold start: fresh module state, same storage and files
    api.addPhoto.mockResolvedValue({ success: true });
    queue.initializeUploadQueue();
    await settle();
    expect(api.addPhoto).toHaveBeenCalledTimes(1);
    expect(helpers.uploadImage).not.toHaveBeenCalled(); // storage upload from the first run is reused
    expect(await storedItems()).toEqual([]);
  });

  it('resumes an item interrupted mid-upload after the app is killed', async () => {
    helpers.uploadImage.mockImplementationOnce(() => new Promise(() => {})); // app dies mid-upload
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect((await storedItems())[0].state).toBe('uploading');

    loadQueue();
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    helpers.uploadThumbnail.mockResolvedValue(null);
    api.addPhoto.mockResolvedValue({ success: true });
    queue.initializeUploadQueue();
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', expect.objectContaining({ clientUploadId: item.id }));
    expect(await storedItems()).toEqual([]);
  });

  it('re-bases a stale absolute file path (iOS container moved on app update)', async () => {
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(helpers.uploadImage).toHaveBeenCalledWith(item.localUri, { uploadKey: item.id });

    const staleItem = { ...item, localUri: item.localUri.replace('file:///docs/', 'file:///old-container/docs/'), state: 'pending' };
    await AsyncStorage.setItem('upload_queue_v1:u1', JSON.stringify({ items: [staleItem] }));
    loadQueue();
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    queue.initializeUploadQueue();
    await settle();
    expect(helpers.uploadImage).toHaveBeenLastCalledWith(item.localUri, { uploadKey: item.id });
  });

  it('processes in FIFO order, so a post-upload vote goes after the photo', async () => {
    online(false);
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
    online(true);

    const order = [];
    api.addPhoto.mockImplementation(async () => { order.push('photo'); return { success: true }; });
    api.submitPostUploadVote.mockImplementation(async () => { order.push('vote'); return { ok: true }; });
    await queue.processUploadQueue();
    await settle();

    expect(order).toEqual(['photo', 'vote']);
    expect(api.submitPostUploadVote).toHaveBeenCalledWith({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
  });

  it('does not let a vote overtake a photo that is waiting on the network', async () => {
    helpers.uploadImage.mockRejectedValueOnce(networkError());
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    await queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
    await settle();

    // The vote enqueue triggered a new pass, which uploaded the photo first, then the vote.
    expect(api.addPhoto.mock.invocationCallOrder[0]).toBeLessThan(api.submitPostUploadVote.mock.invocationCallOrder[0]);
  });

  it('treats {counted:false} as done and retries post-upload votes on network errors', async () => {
    api.submitPostUploadVote.mockRejectedValueOnce(networkError());
    await queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
    await settle();
    expect(await storedItems()).toEqual([expect.objectContaining({ type: 'post_upload_vote', state: 'pending' })]);

    await queue.processUploadQueue();
    await settle();
    expect(api.submitPostUploadVote).toHaveBeenCalledTimes(2);
    expect(await storedItems()).toEqual([]);
  });

  it('picks up items enqueued while a pass is already running', async () => {
    let releaseFirst;
    helpers.uploadImage.mockImplementationOnce(() => new Promise((resolve) => { releaseFirst = () => resolve('https://img/1.jpg'); }));
    FileSystem.__files.set('file:///tmp/second.jpg', 'jpeg-2');

    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    await queue.enqueueAddPhotoUpload({ sourceUri: 'file:///tmp/second.jpg', pinId: 'pin-2' });
    await settle();
    releaseFirst();
    await settle();

    expect(api.addPhoto).toHaveBeenCalledTimes(2);
    expect(api.addPhoto.mock.calls.map((call) => call[0])).toEqual(['pin-1', 'pin-2']);
    expect(await storedItems()).toEqual([]);
  });

  it('rejects incomplete post-upload votes', async () => {
    await expect(queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a' })).rejects.toThrow();
  });
});
