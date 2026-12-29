/* eslint-env jest */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

const AsyncStorage = require('@react-native-async-storage/async-storage');

const loadCacheModule = () => {
  let cacheModule;
  jest.isolateModules(() => {
    cacheModule = require('../pinChallengeCache');
  });
  return cacheModule;
};

describe('pinChallengeCache comments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('writes comment cache to memory and AsyncStorage', async () => {
    const { writePinCommentsCache, readPinCommentsCache } = loadCacheModule();
    const comments = [{ _id: 'comment-1', text: 'cached' }];

    await writePinCommentsCache('photo-1', comments, { fetchedAt: 123 });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'pin_comments_cache_photo-1',
      JSON.stringify({ comments, fetchedAt: 123, isDirty: false })
    );

    await expect(readPinCommentsCache('photo-1', { ttlMs: 1000 })).resolves.toEqual({
      comments,
      hadCache: true,
      isFresh: false,
      isDirty: false,
    });
  });

  it('hydrates comment cache from AsyncStorage and reports freshness', async () => {
    const now = Date.now();
    const comments = [{ _id: 'comment-2', text: 'from-storage' }];
    AsyncStorage.getItem.mockResolvedValue(
      JSON.stringify({ comments, fetchedAt: now })
    );

    const { readPinCommentsCache } = loadCacheModule();

    await expect(readPinCommentsCache('photo-2')).resolves.toEqual({
      comments,
      hadCache: true,
      isFresh: true,
      isDirty: false,
    });
  });

  it('treats dirty comment cache as immediately available but stale', async () => {
    const { writePinCommentsCache, readPinCommentsCache } = loadCacheModule();
    const comments = [{ _id: 'comment-3', text: 'optimistic' }];

    await writePinCommentsCache('photo-3', comments, { fetchedAt: Date.now(), isDirty: true });

    await expect(readPinCommentsCache('photo-3')).resolves.toEqual({
      comments,
      hadCache: true,
      isFresh: false,
      isDirty: true,
    });
  });
});

describe('pinChallengeCache photos', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('writes photo cache to memory and AsyncStorage', async () => {
    const { writePinPhotosCache, readPinPhotosCache } = loadCacheModule();
    const photos = [{ _id: 'photo-1', file_url: 'https://one' }];

    await writePinPhotosCache('pin-1', photos, { fetchedAt: 456 });

    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      'pin_photos_cache_pin-1',
      JSON.stringify({ photos, fetchedAt: 456, isDirty: false })
    );

    await expect(readPinPhotosCache('pin-1', { ttlMs: 1000 })).resolves.toEqual({
      photos,
      hadCache: true,
      isFresh: false,
      isDirty: false,
    });
  });

  it('treats optimistic photo cache as stale until the server catches up', async () => {
    const { writePinPhotosCache, readPinPhotosCache } = loadCacheModule();
    const photos = [{ _id: 'optimistic-1', file_url: 'file://local', optimistic: true }];

    await writePinPhotosCache('pin-2', photos, { fetchedAt: Date.now() });

    await expect(readPinPhotosCache('pin-2')).resolves.toEqual({
      photos,
      hadCache: true,
      isFresh: false,
      isDirty: true,
    });
  });

  it('never treats the photos of an unpublished daily quest as fresh: publishing changes the list', async () => {
    const { writePinPhotosCache, readPinPhotosCache } = loadCacheModule();
    await writePinPhotosCache('daily-1', [{ _id: 's1', daily_submission: true, daily_unpublished: true }]);
    await expect(readPinPhotosCache('daily-1')).resolves.toMatchObject({ hadCache: true, isFresh: false });
  });

  it('fetches the meta of a daily quest again until it is published', async () => {
    const { writePinMetaCache, readPinMetaCache } = loadCacheModule();
    await writePinMetaCache('daily-1', { message: 'Something blue', created_by: null, daily_unpublished: true });
    await expect(readPinMetaCache('daily-1')).resolves.toMatchObject({ hadCache: true, isFresh: false });
    await writePinMetaCache('daily-1', { message: 'Something blue', created_by: 'sam' });
    await expect(readPinMetaCache('daily-1')).resolves.toMatchObject({ isFresh: true });
  });

  it('seeds optimistic photo cache in memory before storage persistence completes', async () => {
    let releaseGetItem;
    AsyncStorage.getItem.mockImplementation(() => new Promise((resolve) => {
      releaseGetItem = resolve;
    }));
    const { seedPinPhotosCache, readPinPhotosCache } = loadCacheModule();
    const optimisticPhotos = seedPinPhotosCache('pin-optimistic', [
      { _id: 'optimistic-early', file_url: 'file://local', optimistic: true },
    ], { isDirty: true });

    await expect(readPinPhotosCache('pin-optimistic')).resolves.toEqual({
      photos: optimisticPhotos,
      hadCache: true,
      isFresh: false,
      isDirty: true,
    });

    releaseGetItem(null);
    await new Promise(setImmediate);

    expect(AsyncStorage.setItem).toHaveBeenCalled();
    const persistedEntry = AsyncStorage.setItem.mock.calls.find(
      ([key]) => key === 'pin_photos_cache_pin-optimistic'
    );
    expect(persistedEntry).toBeTruthy();
    expect(JSON.parse(persistedEntry[1])).toEqual({
      photos: optimisticPhotos,
      fetchedAt: expect.any(Number),
      isDirty: true,
    });
  });

  it('updates photo cache from the latest cached value', async () => {
    const { writePinPhotosCache, updatePinPhotosCache, readPinPhotosCache } = loadCacheModule();
    const initial = [{ _id: 'photo-2', file_url: 'https://two' }];

    await writePinPhotosCache('pin-3', initial, { fetchedAt: 789 });
    await updatePinPhotosCache('pin-3', (current) => [
      { _id: 'optimistic-2', file_url: 'file://local', optimistic: true },
      ...(Array.isArray(current) ? current : []),
    ]);

    await expect(readPinPhotosCache('pin-3')).resolves.toEqual({
      photos: [
        { _id: 'optimistic-2', file_url: 'file://local', optimistic: true },
        { _id: 'photo-2', file_url: 'https://two' },
      ],
      hadCache: true,
      isFresh: false,
      isDirty: true,
    });
  });
});

describe('pinChallengeCache challenge markers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const store = {};
    AsyncStorage.getItem.mockImplementation(async (key) => store[key] ?? null);
    AsyncStorage.setItem.mockImplementation(async (key, value) => { store[key] = value; });
    AsyncStorage.removeItem.mockImplementation(async (key) => { delete store[key]; });
  });

  it('persists sent markers per pin and bumps recent recipients', async () => {
    const { markChallengeSent, readSentChallengeUids, readRecentChallengeRecipients } = loadCacheModule();

    await markChallengeSent('pin-1', 'friend-a');
    await markChallengeSent('pin-1', 'friend-b');
    await markChallengeSent('pin-2', 'friend-a');

    await expect(readSentChallengeUids('pin-1')).resolves.toEqual(['friend-a', 'friend-b']);
    await expect(readSentChallengeUids('pin-2')).resolves.toEqual(['friend-a']);
    await expect(readSentChallengeUids('pin-3')).resolves.toEqual([]);
    await expect(readRecentChallengeRecipients()).resolves.toEqual(['friend-a', 'friend-b']);
  });

  it('moves placeholder-id markers to the real pin id', async () => {
    const { markChallengeSent, migrateChallengeMarkers, readSentChallengeUids } = loadCacheModule();

    await markChallengeSent('pending-q1', 'friend-a');
    await migrateChallengeMarkers('pending-q1', 'pin-9');

    await expect(readSentChallengeUids('pin-9')).resolves.toEqual(['friend-a']);
    await expect(readSentChallengeUids('pending-q1')).resolves.toEqual([]);
  });
});

describe('primePinPhotoCache', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.getItem.mockResolvedValue(null);
    AsyncStorage.setItem.mockResolvedValue();
  });

  it('adds a missing photo as a stale cache entry so it renders instantly and refreshes', async () => {
    const { primePinPhotoCache, readPinPhotosCache } = loadCacheModule();
    const photo = { _id: 'photo-9', file_url: 'https://x/9.jpg', thumb_url: 'https://x/9t.jpg' };

    primePinPhotoCache('pin-9', photo);

    const result = await readPinPhotosCache('pin-9');
    expect(result.photos).toEqual([photo]);
    expect(result.hadCache).toBe(true);
    expect(result.isFresh).toBe(false);
  });

  it('merges with the persisted list before any read can see the primed photo (offline quest screen)', async () => {
    const { primePinPhotoCache, readPinPhotosCache } = loadCacheModule();
    const persisted = [{ _id: 'x' }, { _id: 'y' }];
    let resolveStorage;
    AsyncStorage.getItem.mockImplementation((key) => (
      key === 'pin_photos_cache_pin-11'
        ? new Promise((resolve) => { resolveStorage = resolve; })
        : Promise.resolve(null)
    ));
    const photo = { _id: 'z', file_url: 'https://x/z.jpg' };

    primePinPhotoCache('pin-11', photo);
    const reading = readPinPhotosCache('pin-11');
    resolveStorage(JSON.stringify({ photos: persisted, fetchedAt: Date.now() }));

    const result = await reading;
    expect(result.photos.map((p) => p._id)).toEqual(['z', 'x', 'y']);
    expect(result.isFresh).toBe(false);
    expect(JSON.parse(AsyncStorage.setItem.mock.calls.at(-1)[1]).photos.map((p) => p._id)).toEqual(['z', 'x', 'y']);
  });

  it('leaves a cache that already contains the photo untouched', async () => {
    const { primePinPhotoCache, readPinPhotosCache, writePinPhotosCache } = loadCacheModule();
    const photos = [{ _id: 'a' }, { _id: 'b' }];
    await writePinPhotosCache('pin-10', photos);

    primePinPhotoCache('pin-10', { _id: 'b', file_url: 'x' });

    const result = await readPinPhotosCache('pin-10');
    expect(result.photos).toBe(photos);
    expect(result.isFresh).toBe(true);
  });

  it('peekPinPhoto returns a primed photo synchronously, before the async merge finishes', () => {
    const { primePinPhotoCache, peekPinPhoto } = loadCacheModule();
    AsyncStorage.getItem.mockImplementation(() => new Promise(() => {}));
    const photo = { _id: 'p1', file_url: 'https://x/p1.jpg' };

    expect(peekPinPhoto('pin-12', 'p1')).toBeNull();
    primePinPhotoCache('pin-12', photo);
    expect(peekPinPhoto('pin-12', 'p1')).toBe(photo);
  });

  it('peekPinPhoto prefers the in-memory pin cache', async () => {
    const { peekPinPhoto, writePinPhotosCache } = loadCacheModule();
    const cached = { _id: 'p2', file_url: 'https://x/p2.jpg', global_elo: 1200 };
    await writePinPhotosCache('pin-13', [cached]);
    expect(peekPinPhoto('pin-13', 'p2')).toBe(cached);
    expect(peekPinPhoto('pin-13', 'missing')).toBeNull();
  });
});
