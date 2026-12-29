import AsyncStorage from '@react-native-async-storage/async-storage';

export const PIN_PHOTOS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
export const PIN_META_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
export const PIN_COMMENTS_CACHE_TTL_MS = 5 * 60 * 1000;

const pinPhotosMemoryCache = new Map();
const pinMetaMemoryCache = new Map();
const pinCommentsMemoryCache = new Map();
// primePinPhotoCache merges into the persisted list before anything is visible; reads wait for it.
const pendingPhotoPrimes = new Map();
// Photos handed to primePinPhotoCache, keyed by photo id, so the photo screen can render one on its
// first frame (peekPinPhoto) without waiting on the async read above.
const primedPhotosById = new Map();

const pinPhotosCacheKey = (pinId) => `pin_photos_cache_${pinId}`;
const pinMetaCacheKey = (pinId) => `pin_meta_cache_${pinId}`;
const pinCommentsCacheKey = (photoId) => `pin_comments_cache_${photoId}`;

function normalizePinId(pinId) {
  if (!pinId) return null;
  return String(pinId);
}

function isFresh(fetchedAt, ttlMs) {
  return Number.isFinite(fetchedAt) && Date.now() - fetchedAt <= ttlMs;
}

function getFetchedAtOrNow(fetchedAt) {
  return Number.isFinite(fetchedAt) ? fetchedAt : Date.now();
}

function photosCacheIsDirty(photos, isDirty) {
  if (typeof isDirty === 'boolean') {
    return isDirty;
  }
  return Array.isArray(photos) && photos.some((photo) => photo?.optimistic === true);
}

export async function readPinPhotosCache(pinId, { ttlMs = PIN_PHOTOS_CACHE_TTL_MS } = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId) {
    return { photos: [], hadCache: false, isFresh: false, isDirty: false };
  }

  const pendingPrime = pendingPhotoPrimes.get(normalizedPinId);
  if (pendingPrime) await pendingPrime;

  const memoryCached = pinPhotosMemoryCache.get(normalizedPinId);
  if (Array.isArray(memoryCached?.photos)) {
    return {
      photos: memoryCached.photos,
      hadCache: true,
      isFresh: memoryCached.isDirty !== true && isFresh(memoryCached.fetchedAt, ttlMs),
      isDirty: memoryCached.isDirty === true,
    };
  }

  try {
    const raw = await AsyncStorage.getItem(pinPhotosCacheKey(normalizedPinId));
    if (!raw) {
      return { photos: [], hadCache: false, isFresh: false, isDirty: false };
    }
    const parsed = JSON.parse(raw);
    const cachedPhotos = Array.isArray(parsed?.photos) ? parsed.photos : null;
    if (!cachedPhotos) {
      return { photos: [], hadCache: false, isFresh: false, isDirty: false };
    }
    const fetchedAt = Number.isFinite(parsed?.fetchedAt) ? parsed.fetchedAt : null;
    const isDirty = parsed?.isDirty === true;
    pinPhotosMemoryCache.set(normalizedPinId, { photos: cachedPhotos, fetchedAt, isDirty });
    return {
      photos: cachedPhotos,
      hadCache: true,
      isFresh: !isDirty && isFresh(fetchedAt, ttlMs),
      isDirty,
    };
  } catch (error) {
    console.warn('Failed to read pin photos cache', error);
    return { photos: [], hadCache: false, isFresh: false, isDirty: false };
  }
}

export async function writePinPhotosCache(pinId, photos, { fetchedAt = Date.now(), isDirty } = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || !Array.isArray(photos)) return;

  // A daily quest turns into a normal quest with other photos in it, so until then this list is never fresh.
  const safeFetchedAt = photos.some((photo) => photo?.daily_unpublished) ? 0 : getFetchedAtOrNow(fetchedAt);
  const safeIsDirty = photosCacheIsDirty(photos, isDirty);
  pinPhotosMemoryCache.set(normalizedPinId, {
    photos,
    fetchedAt: safeFetchedAt,
    isDirty: safeIsDirty,
  });

  try {
    await AsyncStorage.setItem(
      pinPhotosCacheKey(normalizedPinId),
      JSON.stringify({ photos, fetchedAt: safeFetchedAt, isDirty: safeIsDirty })
    );
  } catch (error) {
    console.warn('Failed to write pin photos cache', error);
  }
}

export function seedPinPhotosCache(pinId, updater, options = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId) return [];

  const existingMemoryCache = pinPhotosMemoryCache.get(normalizedPinId);
  const basePhotos = Array.isArray(existingMemoryCache?.photos) ? existingMemoryCache.photos : [];
  const nextPhotos = typeof updater === 'function' ? updater(basePhotos) : updater;
  const normalizedPhotos = Array.isArray(nextPhotos) ? nextPhotos : [];
  const safeFetchedAt = getFetchedAtOrNow(options?.fetchedAt);
  const safeIsDirty = photosCacheIsDirty(normalizedPhotos, options?.isDirty);
  const writeToken = Symbol(`pin-photo-seed-${normalizedPinId}`);

  pinPhotosMemoryCache.set(normalizedPinId, {
    photos: normalizedPhotos,
    fetchedAt: safeFetchedAt,
    isDirty: safeIsDirty,
    writeToken,
  });

  void (async () => {
    let photosToPersist = normalizedPhotos;

    if (!Array.isArray(existingMemoryCache?.photos)) {
      try {
        const raw = await AsyncStorage.getItem(pinPhotosCacheKey(normalizedPinId));
        if (raw) {
          const parsed = JSON.parse(raw);
          const persistedPhotos = Array.isArray(parsed?.photos) ? parsed.photos : [];
          if (persistedPhotos.length > 0 && typeof updater === 'function') {
            const mergedPersistedPhotos = updater(persistedPhotos);
            if (Array.isArray(mergedPersistedPhotos)) {
              photosToPersist = mergedPersistedPhotos;
            }
          }
        }
      } catch (error) {
        console.warn('Failed to hydrate pin photos cache before persisting optimistic photo', error);
      }
    }

    const latestMemoryCache = pinPhotosMemoryCache.get(normalizedPinId);
    if (latestMemoryCache?.writeToken !== writeToken) {
      return;
    }

    await writePinPhotosCache(normalizedPinId, photosToPersist, {
      fetchedAt: safeFetchedAt,
      isDirty: safeIsDirty,
    });
  })();

  return normalizedPhotos;
}

// Lets a screen that already holds a photo (e.g. a feed card) open it instantly: adds the photo to the
// pin's cached photos if missing and marks the cache stale so the next read refreshes in the background.
export function primePinPhotoCache(pinId, photo) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || !photo?._id) return;
  primedPhotosById.set(String(photo._id), photo);
  const hasPhoto = (rows) => rows.some((row) => String(row?._id) === String(photo._id));
  const addPhoto = (rows) => (hasPhoto(rows) ? rows : [photo, ...rows]);
  const memoryCached = pinPhotosMemoryCache.get(normalizedPinId);
  if (Array.isArray(memoryCached?.photos)) {
    if (!hasPhoto(memoryCached.photos)) seedPinPhotosCache(normalizedPinId, addPhoto, { fetchedAt: 0 });
    return;
  }
  if (pendingPhotoPrimes.has(normalizedPinId)) return;
  // Nothing in memory yet: merge with the persisted list first, so a screen reading meanwhile
  // (e.g. the quest screen offline) never sees just this one photo.
  const prime = (async () => {
    let persisted = [];
    try {
      const parsed = JSON.parse(await AsyncStorage.getItem(pinPhotosCacheKey(normalizedPinId)));
      if (Array.isArray(parsed?.photos)) persisted = parsed.photos;
    } catch (error) {
      console.warn('Failed to read pin photos cache before priming', error);
    }
    const latest = pinPhotosMemoryCache.get(normalizedPinId);
    const base = Array.isArray(latest?.photos) ? latest.photos : persisted;
    await writePinPhotosCache(normalizedPinId, addPhoto(base), { fetchedAt: 0 });
  })().finally(() => pendingPhotoPrimes.delete(normalizedPinId));
  pendingPhotoPrimes.set(normalizedPinId, prime);
}

// Synchronous lookup for a photo's first render: the in-memory pin cache, else a primed photo.
export function peekPinPhoto(pinId, photoId) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || photoId == null || photoId === '') return null;
  const id = String(photoId);
  const memoryPhotos = pinPhotosMemoryCache.get(normalizedPinId)?.photos;
  const cached = Array.isArray(memoryPhotos) ? memoryPhotos.find((row) => String(row?._id) === id) : null;
  return cached || primedPhotosById.get(id) || null;
}

export async function updatePinPhotosCache(pinId, updater, options = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId) return [];

  const { photos } = await readPinPhotosCache(normalizedPinId, { ttlMs: Number.MAX_SAFE_INTEGER });
  const nextPhotos = typeof updater === 'function' ? updater(photos) : updater;
  const normalizedPhotos = Array.isArray(nextPhotos) ? nextPhotos : [];
  await writePinPhotosCache(normalizedPinId, normalizedPhotos, options);
  return normalizedPhotos;
}

export async function readPinCommentsCache(photoId, { ttlMs = PIN_COMMENTS_CACHE_TTL_MS } = {}) {
  const normalizedPhotoId = normalizePinId(photoId);
  if (!normalizedPhotoId) {
    return { comments: [], hadCache: false, isFresh: false, isDirty: false };
  }

  const memoryCached = pinCommentsMemoryCache.get(normalizedPhotoId);
  if (Array.isArray(memoryCached?.comments)) {
    return {
      comments: memoryCached.comments,
      hadCache: true,
      isFresh: memoryCached.isDirty !== true && isFresh(memoryCached.fetchedAt, ttlMs),
      isDirty: memoryCached.isDirty === true,
    };
  }

  try {
    const raw = await AsyncStorage.getItem(pinCommentsCacheKey(normalizedPhotoId));
    if (!raw) {
      return { comments: [], hadCache: false, isFresh: false, isDirty: false };
    }
    const parsed = JSON.parse(raw);
    const cachedComments = Array.isArray(parsed?.comments) ? parsed.comments : null;
    if (!cachedComments) {
      return { comments: [], hadCache: false, isFresh: false, isDirty: false };
    }
    const fetchedAt = Number.isFinite(parsed?.fetchedAt) ? parsed.fetchedAt : null;
    const isDirty = parsed?.isDirty === true;
    pinCommentsMemoryCache.set(normalizedPhotoId, { comments: cachedComments, fetchedAt, isDirty });
    return {
      comments: cachedComments,
      hadCache: true,
      isFresh: !isDirty && isFresh(fetchedAt, ttlMs),
      isDirty,
    };
  } catch (error) {
    console.warn('Failed to read pin comments cache', error);
    return { comments: [], hadCache: false, isFresh: false, isDirty: false };
  }
}

export async function writePinCommentsCache(photoId, comments, { fetchedAt = Date.now(), isDirty = false } = {}) {
  const normalizedPhotoId = normalizePinId(photoId);
  if (!normalizedPhotoId || !Array.isArray(comments)) return;

  const safeFetchedAt = getFetchedAtOrNow(fetchedAt);
  pinCommentsMemoryCache.set(normalizedPhotoId, {
    comments,
    fetchedAt: safeFetchedAt,
    isDirty: isDirty === true,
  });

  try {
    await AsyncStorage.setItem(
      pinCommentsCacheKey(normalizedPhotoId),
      JSON.stringify({ comments, fetchedAt: safeFetchedAt, isDirty: isDirty === true })
    );
  } catch (error) {
    console.warn('Failed to write pin comments cache', error);
  }
}

export async function readPinMetaCache(pinId, { ttlMs = PIN_META_CACHE_TTL_MS } = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId) {
    return { meta: null, hadCache: false, isFresh: false };
  }

  const memoryCached = pinMetaMemoryCache.get(normalizedPinId);
  if (memoryCached?.meta && typeof memoryCached.meta === 'object') {
    return {
      meta: memoryCached.meta,
      hadCache: true,
      isFresh: isFresh(memoryCached.fetchedAt, ttlMs),
    };
  }

  try {
    const raw = await AsyncStorage.getItem(pinMetaCacheKey(normalizedPinId));
    if (!raw) {
      return { meta: null, hadCache: false, isFresh: false };
    }
    const parsed = JSON.parse(raw);
    const cachedMeta = parsed?.meta && typeof parsed.meta === 'object' ? parsed.meta : null;
    if (!cachedMeta) {
      return { meta: null, hadCache: false, isFresh: false };
    }
    const fetchedAt = Number.isFinite(parsed?.fetchedAt) ? parsed.fetchedAt : null;
    pinMetaMemoryCache.set(normalizedPinId, { meta: cachedMeta, fetchedAt });
    return {
      meta: cachedMeta,
      hadCache: true,
      isFresh: isFresh(fetchedAt, ttlMs),
    };
  } catch (error) {
    console.warn('Failed to read pin meta cache', error);
    return { meta: null, hadCache: false, isFresh: false };
  }
}

export async function writePinMetaCache(pinId, meta, { fetchedAt = Date.now() } = {}) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || !meta || typeof meta !== 'object') return;

  // Same for a daily quest's stand-in meta: publishing gives the quest its creator.
  const safeFetchedAt = meta.daily_unpublished ? 0 : getFetchedAtOrNow(fetchedAt);
  pinMetaMemoryCache.set(normalizedPinId, { meta, fetchedAt: safeFetchedAt });

  try {
    await AsyncStorage.setItem(
      pinMetaCacheKey(normalizedPinId),
      JSON.stringify({ meta, fetchedAt: safeFetchedAt })
    );
  } catch (error) {
    console.warn('Failed to write pin meta cache', error);
  }
}

// Keeps what's cached for a quest on screen but makes the next read fetch it again (a push about it was tapped).
export async function expirePinCaches(pinId) {
  const [{ photos, hadCache, isDirty }, { meta, hadCache: hadMeta }] = await Promise.all([
    readPinPhotosCache(pinId),
    readPinMetaCache(pinId),
  ]);
  await Promise.all([
    hadCache ? writePinPhotosCache(pinId, photos, { fetchedAt: 0, isDirty }) : null,
    hadMeta ? writePinMetaCache(pinId, meta, { fetchedAt: 0 }) : null,
  ]);
}

/* ---------- Friend challenge markers (sent per pin + recent recipients) ---------- */

const MAX_RECENT_CHALLENGE_RECIPIENTS = 20;
const sentChallengesCacheKey = (pinId) => `challenge_sent_${pinId}`;
const RECENT_CHALLENGE_RECIPIENTS_KEY = 'challenge_recent_recipients';

async function readUidList(key) {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(key)) || '[]');
    return Array.isArray(parsed) ? parsed.filter((uid) => typeof uid === 'string') : [];
  } catch (error) {
    console.warn('Failed to read challenge markers', error);
    return [];
  }
}

export async function readSentChallengeUids(pinId) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId) return [];
  return readUidList(sentChallengesCacheKey(normalizedPinId));
}

export function readRecentChallengeRecipients() {
  return readUidList(RECENT_CHALLENGE_RECIPIENTS_KEY);
}

// Records that `friendUid` was challenged to `pinId` and bumps them to the front of the recent list.
export async function markChallengeSent(pinId, friendUid) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || !friendUid) return;
  const [sent, recent] = await Promise.all([
    readSentChallengeUids(normalizedPinId),
    readRecentChallengeRecipients(),
  ]);
  const nextSent = sent.includes(friendUid) ? sent : [...sent, friendUid];
  const nextRecent = [friendUid, ...recent.filter((uid) => uid !== friendUid)]
    .slice(0, MAX_RECENT_CHALLENGE_RECIPIENTS);
  try {
    await Promise.all([
      AsyncStorage.setItem(sentChallengesCacheKey(normalizedPinId), JSON.stringify(nextSent)),
      AsyncStorage.setItem(RECENT_CHALLENGE_RECIPIENTS_KEY, JSON.stringify(nextRecent)),
    ]);
  } catch (error) {
    console.warn('Failed to write challenge markers', error);
  }
}

// Rolls back an optimistic marker when the background send ultimately failed.
export async function unmarkChallengeSent(pinId, friendUid) {
  const normalizedPinId = normalizePinId(pinId);
  if (!normalizedPinId || !friendUid) return;
  const sent = await readSentChallengeUids(normalizedPinId);
  if (!sent.includes(friendUid)) return;
  try {
    await AsyncStorage.setItem(sentChallengesCacheKey(normalizedPinId), JSON.stringify(sent.filter((uid) => uid !== friendUid)));
  } catch (error) {
    console.warn('Failed to clear challenge marker', error);
  }
}

// A quest created on this device is challenged under its placeholder id until its upload lands:
// move those markers to the real pin id.
export async function migrateChallengeMarkers(fromPinId, toPinId) {
  const from = normalizePinId(fromPinId);
  const to = normalizePinId(toPinId);
  if (!from || !to || from === to) return;
  const [moved, existing] = await Promise.all([readSentChallengeUids(from), readSentChallengeUids(to)]);
  if (!moved.length) return;
  try {
    await AsyncStorage.setItem(sentChallengesCacheKey(to), JSON.stringify([...new Set([...existing, ...moved])]));
    await AsyncStorage.removeItem(sentChallengesCacheKey(from));
  } catch (error) {
    console.warn('Failed to migrate challenge markers', error);
  }
}
