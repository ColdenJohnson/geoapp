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

jest.mock('@/lib/keptPhotos', () => ({ keepPhoto: jest.fn(async () => {}) }));
jest.mock('@/lib/autoSavePhotos', () => ({ autoSavePhoto: jest.fn(async () => {}) }));

jest.mock('@/lib/uploadHelpers', () => ({
  uploadImage: jest.fn(),
  uploadThumbnail: jest.fn(),
}));

jest.mock('@/lib/pinChallengeCache', () => ({
  migrateChallengeMarkers: jest.fn(async () => {}),
  readPinPhotosCache: jest.fn(async () => ({ photos: [] })),
  updatePinPhotosCache: jest.fn(async () => {}),
  writePinMetaCache: jest.fn(async () => {}),
  writePinPhotosCache: jest.fn(async () => {}),
}));

jest.mock('@/lib/dailyVoteCache', () => ({ clearDailyVoteOptions: jest.fn() }));

const mockUnlockDailyItems = jest.fn();
jest.mock('@/lib/feedStore', () => ({ ...jest.requireActual('@/lib/feedStore'), unlockDailyItems: (...args) => mockUnlockDailyItems(...args) }));

jest.mock('@/lib/voteWallet', () => ({
  DAILY_PROMPT_VOTES: 5,
  refreshVoteWallet: jest.fn(async () => []),
  setVoteBalance: jest.fn(),
  showVoteReward: jest.fn(),
}));

const SOURCE = 'file:///tmp/capture.jpg';
const serverError = () => Object.assign(new Error('unavailable'), { response: { status: 503 } });
const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });

let queue;
let api;
let helpers;
let NetInfo;
let FileSystem;
let AsyncStorage;
let wallet;
let autoSave;
let kept;
let Location;

function loadQueue() {
  jest.isolateModules(() => {
    queue = require('@/lib/uploadQueue');
    api = require('@/lib/api');
    helpers = require('@/lib/uploadHelpers');
    wallet = require('@/lib/voteWallet');
    autoSave = require('@/lib/autoSavePhotos');
    kept = require('@/lib/keptPhotos');
    Location = require('expo-location');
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

  it('keeps the capture until it is in the camera roll, and does not hold up the post', async () => {
    let saved;
    autoSave.autoSavePhoto.mockReturnValueOnce(new Promise((resolve) => { saved = resolve; }));
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(await storedItems()).toEqual([]);
    expect(FileSystem.__files.has(item.localUri)).toBe(true);
    saved();
    await settle();
    expect(FileSystem.__files.has(item.localUri)).toBe(false);
  });

  it('hands over the camera file of a quest photo, a new quest and a daily photo once posted', async () => {
    const answers = { photo: { _id: 'p1' }, newPhoto: { _id: 'p2' }, submission: { _id: 's1' } };
    api.newChallenge.mockResolvedValue({ pinId: 'pin-new', photo: answers.newPhoto });
    api.submitDailyPromptPhoto.mockResolvedValue({ success: true, submission: answers.submission });
    const items = [];
    for (const enqueue of [
      () => queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' }),
      () => queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: 'Hi' }),
      () => queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' }),
    ]) {
      items.push(await enqueue());
      await settle();
    }
    expect(kept.keepPhoto.mock.calls).toEqual([answers.photo, answers.newPhoto, answers.submission]
      .map((photo, i) => [photo, items[i].localUri, 'https://img/full.jpg']));
  });

  it('hands it over after a retry too, and not while the post is failing', async () => {
    api.addPhoto.mockRejectedValueOnce(Object.assign(new Error('bad'), { response: { status: 400 } }));
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(kept.keepPhoto).not.toHaveBeenCalled();
    expect(FileSystem.__files.has(item.localUri)).toBe(true);
    await queue.retryUploadQueueItem(item.id);
    await settle();
    expect(kept.keepPhoto).toHaveBeenCalledTimes(1);
  });

  it('offers each posted capture to the camera-roll setting once, also offline', async () => {
    online(false);
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    online(true);
    await queue.processUploadQueue();
    await settle();
    expect(autoSave.autoSavePhoto.mock.calls).toEqual([[item.localUri]]);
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

  it('seeds a placeholder quest (meta + your photo) and resolves it to the real pinId on success', async () => {
    const cache = require('@/lib/pinChallengeCache');
    let optimisticPins;
    jest.isolateModules(() => {
      // Same module instance the queue uses: load it after isolating, via a fresh queue.
      queue = require('@/lib/uploadQueue');
      api = require('@/lib/api');
      helpers = require('@/lib/uploadHelpers');
      optimisticPins = require('@/lib/optimisticPins');
    });
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    helpers.uploadThumbnail.mockResolvedValue('https://img/thumb.jpg');
    online(false);

    const item = await queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: ' Hi ', createdByHandle: 'me' });
    expect(item.pendingPinId).toBe(`pending-${item.id}`);
    expect(cache.writePinMetaCache).toHaveBeenCalledWith(item.pendingPinId, expect.objectContaining({
      message: 'Hi',
      created_by_handle: 'me',
      viewer_has_uploaded: true,
    }));
    expect(cache.writePinPhotosCache).toHaveBeenCalledWith(
      item.pendingPinId,
      [expect.objectContaining({ optimistic: true, created_by_handle: 'me' })],
      { isDirty: true }
    );
    expect(optimisticPins.resolvePinId(item.pendingPinId)).toBe(item.pendingPinId);

    online(true);
    api.newChallenge.mockResolvedValue({ pinId: 'real-pin', pin: { _id: 'real-pin' }, photo: { _id: 'p1' } });
    queue.initializeUploadQueue();
    NetInfo.__listeners[NetInfo.__listeners.length - 1]({ isConnected: true, isInternetReachable: true });
    await settle();
    expect(optimisticPins.resolvePinId(item.pendingPinId)).toBe('real-pin');
  });

  it('sends a photo queued against a placeholder quest to the real pin', async () => {
    let optimisticPins;
    jest.isolateModules(() => {
      queue = require('@/lib/uploadQueue');
      api = require('@/lib/api');
      helpers = require('@/lib/uploadHelpers');
      optimisticPins = require('@/lib/optimisticPins');
    });
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    helpers.uploadThumbnail.mockResolvedValue('https://img/thumb.jpg');
    optimisticPins.recordResolvedPin('abc', 'real-pin');

    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pending-abc' });
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('real-pin', 'https://img/full.jpg', expect.objectContaining({ clientUploadId: item.id }));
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

  it('shows a failed new quest on its placeholder page', async () => {
    const cache = require('@/lib/pinChallengeCache');
    api.newChallenge.mockRejectedValueOnce(Object.assign(new Error('nope'), {
      response: { status: 400, data: { error: 'Bad request' } },
    }));
    const item = await queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: 'Hi' });
    await settle();

    const updaters = cache.updatePinPhotosCache.mock.calls.filter(([pinId]) => pinId === item.pendingPinId);
    expect(updaters.length).toBeGreaterThan(0);
    const [, update] = updaters[updaters.length - 1];
    expect(update([])).toEqual([expect.objectContaining({ queue_id: item.id, upload_state: 'failed', upload_error: 'Bad request' })]);
  });

  it('uploads when connected even if the reachability probe says no', async () => {
    NetInfo.fetch.mockResolvedValue({ isConnected: true, isInternetReachable: false });
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(api.addPhoto).toHaveBeenCalledTimes(1);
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

  it('backs off a 5xx item without blocking the items behind it, then marks it failed after 5 attempts', async () => {
    api.addPhoto.mockRejectedValue(serverError());
    const photo = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(await storedItems()).toEqual([expect.objectContaining({ id: photo.id, state: 'pending', attempts: 1 })]);

    await queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: 'Next' });
    await settle();
    expect(api.newChallenge).toHaveBeenCalledTimes(1);
    expect(api.addPhoto).toHaveBeenCalledTimes(1); // still backing off: not retried yet
    expect((await storedItems()).map((item) => item.id)).toEqual([photo.id]);

    for (let attempt = 2; attempt <= queue.MAX_SERVER_ERROR_ATTEMPTS; attempt += 1) {
      jest.advanceTimersByTime(queue.BACKOFF_BASE_MS * 2 ** (attempt - 2));
      await settle();
      expect(api.addPhoto).toHaveBeenCalledTimes(attempt);
    }
    expect(await storedItems()).toEqual([
      expect.objectContaining({ id: photo.id, state: 'failed', attempts: queue.MAX_SERVER_ERROR_ATTEMPTS }),
    ]);
    expect(FileSystem.__files.has(photo.localUri)).toBe(true);

    // No more automatic attempts; a manual retry still works.
    jest.advanceTimersByTime(10 * 60 * 1000);
    await settle();
    expect(api.addPhoto).toHaveBeenCalledTimes(queue.MAX_SERVER_ERROR_ATTEMPTS);
    api.addPhoto.mockResolvedValue({ success: true });
    await queue.retryUploadQueueItem(photo.id);
    await settle();
    expect(await storedItems()).toEqual([]);
  });

  describe('the first quest', () => {
    const FIRST = require('@/lib/firstQuest/quest').FIRST_QUEST_ID;
    const refusal = (status) => Object.assign(new Error('no'), { response: { status } });

    it.each([403, 409])('drops the photo quietly when the server says %i: they already have one', async (status) => {
      api.addPhoto.mockRejectedValue(refusal(status));
      const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: FIRST });
      const waiter = queue.waitForUploadQueueItem(item.id);
      await settle();
      await expect(waiter).resolves.toBeNull();
      expect(await storedItems()).toEqual([]);
      expect(FileSystem.__files.has(item.localUri)).toBe(false);
      expect(console.error).not.toHaveBeenCalled();
      expect(api.addPhoto).toHaveBeenCalledTimes(1);
    });

    it('outlasts a claim held for two minutes (503), always with the same upload id', async () => {
      api.addPhoto.mockRejectedValue(serverError());
      const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: FIRST });
      await settle();
      let waited = 0;
      for (let attempt = 1; attempt < queue.FIRST_QUEST_ATTEMPTS; attempt += 1) {
        const wait = queue.BACKOFF_BASE_MS * 2 ** (attempt - 1);
        waited += wait;
        if (waited > 130000) api.addPhoto.mockResolvedValue({ success: true, photo: { _id: 'p1' } });
        jest.advanceTimersByTime(wait);
        await settle();
      }
      expect(await storedItems()).toEqual([]);
      expect(new Set(api.addPhoto.mock.calls.map(([, , options]) => options.clientUploadId))).toEqual(new Set([item.id]));
    });

    it('keeps other quests as they were: a 409 there stays as a failed upload', async () => {
      api.addPhoto.mockRejectedValue(refusal(409));
      const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
      await settle();
      expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'failed' })]);
    });
  });

  it('holds a post-upload vote behind its photo while the photo backs off', async () => {
    api.addPhoto.mockRejectedValueOnce(serverError());
    await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    await queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
    await settle();
    expect(api.submitPostUploadVote).not.toHaveBeenCalled();

    jest.advanceTimersByTime(queue.BACKOFF_BASE_MS);
    await settle();
    expect(api.addPhoto).toHaveBeenCalledTimes(2);
    expect(api.addPhoto.mock.invocationCallOrder[1]).toBeLessThan(api.submitPostUploadVote.mock.invocationCallOrder[0]);
    expect(await storedItems()).toEqual([]);
  });

  it('syncs the vote balance from post-upload vote and daily submit results', async () => {
    api.submitPostUploadVote.mockResolvedValue({ ok: true, counted: true, balance: 3 });
    await queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a', loserPhotoId: 'b' });
    await settle();
    expect(wallet.setVoteBalance).toHaveBeenCalledWith(3);

    const reward = { id: 'g1', source: 'daily_prompt', amount: 5 };
    api.submitDailyPromptPhoto.mockResolvedValue({ success: true, vote_rewards: [reward], balance: 8 });
    await queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' });
    await settle();
    // Only the optimistic +5 pops; the server's grant for it is not shown a second time.
    expect(wallet.showVoteReward).toHaveBeenCalledTimes(1);
    expect(wallet.setVoteBalance).toHaveBeenLastCalledWith(8);
    // The authoritative balance lands after the reward's local +5, so nothing is counted twice.
    expect(wallet.showVoteReward.mock.invocationCallOrder[0])
      .toBeLessThan(wallet.setVoteBalance.mock.invocationCallOrder[1]);
  });

  it('unlocks friends\' daily cards in the feed once the submission has landed, not before', async () => {
    mockUnlockDailyItems.mockClear();
    online(false);
    await queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' });
    await settle();
    expect(mockUnlockDailyItems).not.toHaveBeenCalled();
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    api.submitDailyPromptPhoto.mockResolvedValue({ success: true, vote_rewards: [], balance: 5 });
    online(true);
    await queue.processUploadQueue();
    await settle();
    expect(mockUnlockDailyItems).toHaveBeenCalledTimes(1);
  });

  it('pops the daily +5 the moment a submission is queued, before any upload', async () => {
    online(false);
    await queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' });
    expect(wallet.showVoteReward).toHaveBeenCalledWith({ id: 'daily_prompt:c1', source: 'daily_prompt', amount: 5 });
    await settle();
    expect(helpers.uploadImage).not.toHaveBeenCalled();
    expect((await storedItems())[0].rewardShown).toBe(true);
  });

  it('does not pop the daily +5 again when the submission finishes after a restart', async () => {
    online(false);
    await queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' });
    await settle();
    wallet.showVoteReward.mockClear();
    loadQueue(); // fresh module state, same persisted queue
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    api.submitDailyPromptPhoto.mockResolvedValue({
      success: true, vote_rewards: [{ id: 'g1', source: 'daily_prompt', amount: 5 }], balance: 5,
    });
    online(true);
    await queue.processUploadQueue();
    await settle();
    expect(api.submitDailyPromptPhoto).toHaveBeenCalled();
    expect(wallet.showVoteReward).not.toHaveBeenCalled();
    expect(wallet.setVoteBalance).toHaveBeenLastCalledWith(5);
  });

  it('rolls the daily +5 back quietly when the submission fails, and celebrates a retry that succeeds', async () => {
    api.submitDailyPromptPhoto.mockRejectedValue(
      Object.assign(new Error('closed'), { response: { status: 404, data: { error: 'Challenge is not open for submissions' } } })
    );
    const item = await queue.enqueueDailySubmitUpload({ sourceUri: SOURCE, challengeId: 'c1' });
    await settle();
    expect(wallet.refreshVoteWallet).toHaveBeenCalledTimes(1);
    expect((await storedItems())[0]).toMatchObject({ state: 'failed', rewardShown: false });

    const reward = { id: 'g1', source: 'daily_prompt', amount: 5 };
    api.submitDailyPromptPhoto.mockResolvedValue({ success: true, vote_rewards: [reward], balance: 5 });
    wallet.showVoteReward.mockClear();
    await queue.retryUploadQueueItem(item.id);
    await settle();
    expect(wallet.showVoteReward).toHaveBeenCalledWith([reward]);
    expect(wallet.refreshVoteWallet).toHaveBeenCalledTimes(1);
  });

  it('rejects incomplete post-upload votes', async () => {
    await expect(queue.enqueuePostUploadVote({ token: 'tok', winnerPhotoId: 'a' })).rejects.toThrow();
  });
});

describe('upload queue photo location', () => {
  const SPOT = { latitude: 31.23, longitude: 121.47, accuracy: 18 };
  function grantLocation() {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getLastKnownPositionAsync.mockResolvedValue({ coords: SPOT });
  }

  it('attaches the location to an upload when permission is granted', async () => {
    grantLocation();
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: item.id,
      photoLocation: SPOT,
    });

    const challenge = await queue.enqueueNewChallengeUpload({ sourceUri: SOURCE, message: 'Find a red door' });
    await settle();
    expect(api.newChallenge).toHaveBeenCalledWith('https://img/full.jpg', 'Find a red door', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: challenge.id,
      photoLocation: SPOT,
    });
  });

  it('sends no location and never prompts without permission', async () => {
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: item.id,
    });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
  });

  it('does not hold up the enqueue while the location is read', async () => {
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' });
    Location.getLastKnownPositionAsync.mockReturnValue(new Promise(() => {})); // never resolves
    online(false);
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    expect(item.id).toBeTruthy();
    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, state: 'pending' })]);
  });

  it('keeps the location on an offline item, across a restart, until it uploads', async () => {
    grantLocation();
    online(false);
    const item = await queue.enqueueAddPhotoUpload({ sourceUri: SOURCE, pinId: 'pin-1' });
    await settle();
    expect(api.addPhoto).not.toHaveBeenCalled();
    expect(await storedItems()).toEqual([expect.objectContaining({ id: item.id, photoLocation: SPOT })]);

    // App restart while offline; by the time it's back online, location is no longer available.
    loadQueue();
    helpers.uploadImage.mockResolvedValue('https://img/full.jpg');
    helpers.uploadThumbnail.mockResolvedValue('https://img/thumb.jpg');
    api.addPhoto.mockResolvedValue({ success: true, photo: { _id: 'p1' } });
    Location.getForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' });
    online(true);
    await queue.processUploadQueue();
    await settle();
    expect(api.addPhoto).toHaveBeenCalledWith('pin-1', 'https://img/full.jpg', {
      thumbUrl: 'https://img/thumb.jpg',
      clientUploadId: item.id,
      photoLocation: SPOT,
    });
  });
});
