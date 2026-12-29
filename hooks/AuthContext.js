import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import auth from '@react-native-firebase/auth';
import {
  fetchAchievementCatalog,
  fetchUsersByUID,
  fetchFriends,
  fetchFriendRequests,
  fetchUserStats,
  fetchUserTopPhotos,
} from '@/lib/api';
import { getFeedState, hydrateFeed, refreshFeed, subscribeFeed } from '@/lib/feedStore';
import {
  getAchievementDefinition,
  predictQuestChallengeAchievements,
  normalizeAchievementCatalog,
} from '@/lib/achievements';
import {
  DEFAULT_THEME_PREFERENCE,
  getThemePreferenceStorageKey,
  normalizeThemePreference,
} from '@/theme/themePreference';
import { ThemeContext } from '@/hooks/ThemeContext';
import { trackSignedIn, trackStep } from '@/lib/analytics';
import { isAccountDisabledError, setBanned } from '@/lib/banned';
import { clearDailyVoteOptions, prefetchDailyVoteOptions } from '@/lib/dailyVoteCache';

// Delay after sign-in before warming daily vote options, so app load stays unaffected.
const DAILY_VOTE_PREFETCH_DELAY_MS = 4000;
// Non-critical startup fetches are staggered behind the first-paint ones (profile, friends, feed).
const TOP_PHOTOS_PREFETCH_DELAY_MS = 1500;
const ACHIEVEMENT_CATALOG_REFRESH_DELAY_MS = 2500;

export const AuthContext = createContext();
const TOP_PHOTOS_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const PROFILE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ACHIEVEMENT_CATALOG_CACHE_KEY = 'achievement_catalog_cache_v3';
const ACHIEVEMENT_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
export const APP_TUTORIAL_STEPS = Object.freeze({
  QUESTS_TAB: 'quests_tab',
  FRIENDS_ADD: 'friends_add',
  PROFILE_EDIT: 'profile_edit',
});
const APP_TUTORIAL_STEP_LIST = Object.values(APP_TUTORIAL_STEPS);
const TUTORIAL_ANALYTICS_STEPS = {
  [APP_TUTORIAL_STEPS.QUESTS_TAB]: 'tip_quests',
  [APP_TUTORIAL_STEPS.FRIENDS_ADD]: 'tip_friends',
  [APP_TUTORIAL_STEPS.PROFILE_EDIT]: 'tip_profile',
};
const NEW_ACCOUNT_TUTORIAL_WINDOW_MS = 60 * 1000;
// Firebase errors meaning the signed-in account was deleted or disabled server-side
// (e.g. scripts/reset-new-user.sh). The device then signs out and drops local state, as a new user.
const GONE_ACCOUNT_ERROR_CODES = new Set(['auth/user-not-found', 'auth/user-disabled']);

function getAppTutorialSeenStorageKey(uid) {
  return `app_tutorial_seen_${uid}`;
}

function getAppTutorialProgressStorageKey(uid) {
  return `app_tutorial_progress_${uid}`;
}

function getFriendActivityWatermarkKey(uid) {
  return `friend_activity_watermark_${uid}`;
}

function createAppTutorialVisibilityState(visibleSteps = []) {
  const visibleSet = new Set(Array.isArray(visibleSteps) ? visibleSteps : []);
  return APP_TUTORIAL_STEP_LIST.reduce((accumulator, step) => {
    accumulator[step] = visibleSet.has(step);
    return accumulator;
  }, {});
}

function isTruthyEnvFlag(value) {
  if (typeof value !== 'string') return false;
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on';
}

function getForcedAppTutorialStep() {
  const debugForcedStep = globalThis.__DEV_FORCE_APP_TUTORIAL_STEP__;
  if (Object.values(APP_TUTORIAL_STEPS).includes(debugForcedStep)) {
    return debugForcedStep;
  }

  const forcedStep = process.env.EXPO_PUBLIC_FORCE_APP_TUTORIAL_STEP;
  if (Object.values(APP_TUTORIAL_STEPS).includes(forcedStep)) {
    return forcedStep;
  }
  return null;
}

function getForcedAppTutorialVisibility() {
  const forcedStep = getForcedAppTutorialStep();
  if (forcedStep) {
    return createAppTutorialVisibilityState([forcedStep]);
  }
  if (globalThis.__DEV_FORCE_APP_TUTORIAL__ === true || isTruthyEnvFlag(process.env.EXPO_PUBLIC_FORCE_APP_TUTORIAL)) {
    return createAppTutorialVisibilityState(APP_TUTORIAL_STEP_LIST);
  }
  return null;
}

function getVisibleTutorialSteps(visibilityState) {
  return APP_TUTORIAL_STEP_LIST.filter((step) => visibilityState?.[step]);
}

function parseTutorialProgress(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) {
      return null;
    }

    const validSteps = parsed.filter((step) => APP_TUTORIAL_STEP_LIST.includes(step));
    return validSteps.length ? validSteps : [];
  } catch (error) {
    console.warn('Failed to parse app tutorial progress', error);
    return null;
  }
}

function isNewAccountSession(metadata) {
  const createdAtMs = Date.parse(metadata?.creationTime || '');
  const lastSignInAtMs = Date.parse(metadata?.lastSignInTime || '');
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(lastSignInAtMs)) {
    return false;
  }
  return Math.abs(lastSignInAtMs - createdAtMs) <= NEW_ACCOUNT_TUTORIAL_WINDOW_MS;
}

function getNewestFriendFeedCreatedAt(items) {
  // Not simply the first one: unseen posts come before newer ones that were already seen.
  const times = (Array.isArray(items) ? items : [])
    .filter((item) => !item?.source || item.source === 'friend')
    .map((item) => item?.created_at || '');
  return times.sort().at(-1) || null;
}

function parseAchievementCatalogCache(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return { catalog: null, fetchedAt: null };
  }

  try {
    const parsed = JSON.parse(rawValue);
    const catalog = normalizeAchievementCatalog(parsed?.catalog);
    const fetchedAt = Number(parsed?.fetchedAt);
    return {
      catalog: catalog.length ? catalog : null,
      fetchedAt: Number.isFinite(fetchedAt) ? fetchedAt : null,
    };
  } catch (error) {
    console.warn('Failed to parse cached achievement catalog', error);
    return { catalog: null, fetchedAt: null };
  }
}

function isAchievementCatalogFresh(fetchedAt, now = Date.now()) {
  return Number.isFinite(fetchedAt) && now - fetchedAt < ACHIEVEMENT_CATALOG_TTL_MS;
}

function collectAchievementIds(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (typeof item?.id === 'string' ? item.id : null))
    .filter(Boolean);
}

function collectAchievementIdsFromStats(stats) {
  return collectAchievementIds(stats?.earned_achievements);
}

function isAchievementCatalogMissingIds(catalog, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return false;
  if (!Array.isArray(catalog) || catalog.length === 0) return true;
  const knownIds = new Set(
    catalog
      .map((item) => (typeof item?.id === 'string' ? item.id : null))
      .filter(Boolean)
  );
  return ids.some((id) => !knownIds.has(id));
}

function isAchievementCatalogMissingDescriptions(catalog) {
  if (!Array.isArray(catalog) || catalog.length === 0) return true;
  return catalog.some(
    (item) => typeof item?.description !== 'string' || !item.description.trim()
  );
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);           // Firebase user
  const [profile, setProfile] = useState(null);     // Mongo profile
  const profileRef = useRef(null);
  profileRef.current = profile;
  // uid whose profile load has settled (cache hit or fetch done). Deriving
  // loadingProfile from it avoids a render where the user is set but loading is still false,
  // which flashed the create-username gate on every sign-in.
  const [profileReadyUid, setProfileReadyUid] = useState(null);
  // The load that failed with no cached profile to fall back on. It isn't "settled": that would show the
  // handle step to existing users. ResolvingGate offers a retry instead.
  const [profileFailure, setProfileFailure] = useState(null); // { uid, attempt }
  const [profileLoadAttempt, setProfileLoadAttempt] = useState(0);
  const retryProfile = useCallback(() => setProfileLoadAttempt((attempt) => attempt + 1), []);
  const [themePreference, setThemePreference] = useState(DEFAULT_THEME_PREFERENCE);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [friends, setFriends] = useState([]);
  const [friendRequests, setFriendRequests] = useState({ incoming: [], outgoing: [] });
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsDirty, setFriendsDirty] = useState(false);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsDirty, setStatsDirty] = useState(false);
  const [achievementCatalog, setAchievementCatalog] = useState(null);
  const [achievementCatalogFetchedAt, setAchievementCatalogFetchedAt] = useState(null);
  const [achievementCatalogCacheReady, setAchievementCatalogCacheReady] = useState(false);
  const [achievementCelebrationQueue, setAchievementCelebrationQueue] = useState([]);
  const [topPhotos, setTopPhotos] = useState([]);
  const [topPhotosLoading, setTopPhotosLoading] = useState(false);
  const [topPhotosDirty, setTopPhotosDirty] = useState(false);
  const [topPhotosFetchedAt, setTopPhotosFetchedAt] = useState(null);
  const [hasUnseenFriendActivity, setHasUnseenFriendActivity] = useState(false);
  const [appTutorialVisibility, setAppTutorialVisibility] = useState(createAppTutorialVisibilityState());
  const appTutorialVisibilityRef = useRef(appTutorialVisibility);
  const preloadRef = useRef({ friends: false, stats: false, topPhotos: false, feed: false });
  const pendingStatsRefreshRef = useRef(false);
  const latestFriendsRef = useRef([]);
  const latestFriendRequestsRef = useRef({ incoming: [], outgoing: [] });
  const friendRequestsInFlightRef = useRef(false);
  const friendRequestsHasLoadedRef = useRef(false);
  const achievementCatalogRefreshInFlightRef = useRef(null);
  const latestActionsRef = useRef({});
  // `${uid}:${achievementId}` already celebrated from a local prediction; the server's copy is skipped.
  const predictedAchievementKeysRef = useRef(new Set());

  const friendsCacheKey = (uid) => `friends_cache_${uid}`;
  const statsCacheKey = (uid) => `stats_cache_${uid}`;
  const topPhotosCacheKey = (uid) => `top_photos_cache_${uid}`;
  const profileCacheKey = (uid) => `profile_cache_${uid}`;
  const achievementCelebration = achievementCelebrationQueue[0] || null;

  const applyStatsSnapshot = useCallback(async (nextStats) => {
    if (!user?.uid || !nextStats) return null;
    setStats(nextStats);
    setStatsDirty(false);
    try {
      await AsyncStorage.setItem(
        `stats_cache_${user.uid}`,
        JSON.stringify({ stats: nextStats })
      );
    } catch (error) {
      console.warn('Failed to persist stats cache', error);
    }
    return nextStats;
  }, [user?.uid]);

  const refreshAchievementCatalog = useCallback(async ({ force = false } = {}) => {
    if (!user?.uid) {
      return Array.isArray(achievementCatalog) ? achievementCatalog : [];
    }

    const hasFreshCatalog = Array.isArray(achievementCatalog)
      && achievementCatalog.length > 0
      && isAchievementCatalogFresh(achievementCatalogFetchedAt)
      && !isAchievementCatalogMissingDescriptions(achievementCatalog);
    if (!force && hasFreshCatalog) {
      return achievementCatalog;
    }

    if (achievementCatalogRefreshInFlightRef.current) {
      return achievementCatalogRefreshInFlightRef.current;
    }

    const request = (async () => {
      try {
        const nextCatalog = normalizeAchievementCatalog(await fetchAchievementCatalog());
        if (!nextCatalog.length) {
          return Array.isArray(achievementCatalog) ? achievementCatalog : [];
        }

        const fetchedAt = Date.now();
        setAchievementCatalog(nextCatalog);
        setAchievementCatalogFetchedAt(fetchedAt);
        await AsyncStorage.setItem(
          ACHIEVEMENT_CATALOG_CACHE_KEY,
          JSON.stringify({ catalog: nextCatalog, fetchedAt })
        );
        return nextCatalog;
      } catch (error) {
        console.warn('Failed to refresh achievement catalog', error);
        return Array.isArray(achievementCatalog) ? achievementCatalog : [];
      } finally {
        achievementCatalogRefreshInFlightRef.current = null;
      }
    })();

    achievementCatalogRefreshInFlightRef.current = request;
    return request;
  }, [achievementCatalog, achievementCatalogFetchedAt, user?.uid]);

  const queueAchievementCelebrations = useCallback((items) => {
    const nextItems = Array.isArray(items)
      ? items.filter((item) => typeof item?.id === 'string' && item.id)
      : [];
    if (!nextItems.length) return;

    setAchievementCelebrationQueue((current) => {
      const existingKeys = new Set(
        current.map((item) => `${item?.id || ''}:${item?.earned_at || ''}`)
      );
      const dedupedIncoming = nextItems.filter((item) => {
        const key = `${item?.id || ''}:${item?.earned_at || ''}`;
        if (existingKeys.has(key)) {
          return false;
        }
        existingKeys.add(key);
        return true;
      });
      return dedupedIncoming.length ? [...current, ...dedupedIncoming] : current;
    });
  }, []);

  const dismissAchievementCelebration = useCallback(() => {
    setAchievementCelebrationQueue((current) => current.slice(1));
  }, []);

  const applyUploadResult = useCallback(async (result) => {
    const achievementIds = Array.from(
      new Set([
        ...collectAchievementIds(result?.newly_earned_achievements),
        ...collectAchievementIdsFromStats(result?.stats),
      ])
    );
    let resolvedCatalog = achievementCatalog;
    if (achievementIds.length > 0 && isAchievementCatalogMissingIds(resolvedCatalog, achievementIds)) {
      resolvedCatalog = await refreshAchievementCatalog({ force: true });
    }
    if (result?.stats) {
      await applyStatsSnapshot(result.stats);
    }
    const queueableAchievements = Array.isArray(result?.newly_earned_achievements)
      ? result.newly_earned_achievements.filter((item) => (
        getAchievementDefinition(resolvedCatalog, item?.id)
        && !predictedAchievementKeysRef.current.has(`${user?.uid}:${item.id}`)
      ))
      : [];
    queueAchievementCelebrations(queueableAchievements);
    return result?.stats || null;
  }, [achievementCatalog, applyStatsSnapshot, queueAchievementCelebrations, refreshAchievementCatalog, user?.uid]);

  // A photo was just queued that completes `count` friend challenges: celebrate the achievements
  // that will unlock now rather than when the upload's response arrives.
  const celebrateChallengeCompletions = useCallback((count) => {
    if (!user?.uid) return;
    const predicted = predictQuestChallengeAchievements(achievementCatalog, stats, count).filter((item) => {
      const key = `${user.uid}:${item.id}`;
      if (predictedAchievementKeysRef.current.has(key)) return false;
      predictedAchievementKeysRef.current.add(key);
      return true;
    });
    queueAchievementCelebrations(predicted);
  }, [achievementCatalog, queueAchievementCelebrations, stats, user?.uid]);

  const prefetchTopPhotoUrls = (photos) => {
    if (!Array.isArray(photos)) return;
    for (const photo of photos) {
      const url = photo?.file_url;
      if (typeof url !== 'string' || !url) continue;
      Image.prefetch(url).catch((error) => {
        console.warn('Failed to prefetch top photo', error);
      });
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function loadAchievementCatalogCache() {
      try {
        const rawValue = await AsyncStorage.getItem(ACHIEVEMENT_CATALOG_CACHE_KEY);
        if (cancelled) return;
        const { catalog, fetchedAt } = parseAchievementCatalogCache(rawValue);
        setAchievementCatalog(catalog);
        setAchievementCatalogFetchedAt(fetchedAt);
      } catch (error) {
        console.warn('Failed to load cached achievement catalog', error);
      } finally {
        if (!cancelled) {
          setAchievementCatalogCacheReady(true);
        }
      }
    }

    loadAchievementCatalogCache();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Returns true when `error` says the account is gone; then signs out and clears AsyncStorage.
    const handleGoneAccount = async (error) => {
      if (!GONE_ACCOUNT_ERROR_CODES.has(error?.code)) return false;
      if (isAccountDisabledError(error)) setBanned(true);
      console.warn('Firebase account no longer exists; signing out and clearing local data', error.code);
      try {
        await auth().signOut();
      } catch {
        // The native SDK may already have signed the user out.
      }
      try {
        await AsyncStorage.clear();
      } catch (clearError) {
        console.warn('Failed to clear local data for deleted account', clearError);
      }
      return true;
    };

    const applyTokenForUser = async (fbUser) => {
      if (!fbUser) return;
      try {
        const idToken = await fbUser.getIdToken();
        if (cancelled) return;
        setUser((prev) => {
          const base = prev && prev.uid
            ? prev
            : { uid: fbUser.uid, email: fbUser.email ?? null, phoneNumber: fbUser.phoneNumber ?? null }; // if prev (user) is null, then create new base from fbUser
          return { ...base, idToken, isNewAccountSession: isNewAccountSession(fbUser?.metadata) };
        });
        await SecureStore.setItemAsync('user_token', idToken);
      } catch (error) {
        if (await handleGoneAccount(error)) return;
        console.warn('Failed to hydrate auth token', error);
        // Offline or token refresh failed — fall back to the last cached token so the
        // user state is not left with idToken: null, which would cause incorrect gates to show.
        try {
          const cachedToken = await SecureStore.getItemAsync('user_token');
          if (cachedToken && !cancelled) {
            setUser((prev) => {
              if (!prev?.uid) return prev;
              return { ...prev, idToken: cachedToken };
            });
          }
        } catch (cacheError) {
          console.warn('Failed to read cached token as offline fallback', cacheError);
        }
      }
    };

    const unsubAuth = auth().onAuthStateChanged((fbUser) => {
      if (!fbUser) {
        setUser(null);
        setProfile(null);
        setAchievementCelebrationQueue([]);
        setLoadingAuth(false);
        Promise.resolve(SecureStore.deleteItemAsync('user_token')).catch((error) => {
          console.warn('Failed to clear auth token from cache', error);
        });
        return;
      }
      setUser({
        uid: fbUser.uid,
        email: fbUser.email ?? null,
        phoneNumber: fbUser.phoneNumber ?? null,
        idToken: null,
        isNewAccountSession: isNewAccountSession(fbUser?.metadata),
      });
      setLoadingAuth(false);
      applyTokenForUser(fbUser);
      trackSignedIn(fbUser, isNewAccountSession(fbUser?.metadata));
      // A cached session survives server-side deletion until its token expires (up to an hour);
      // reload() asks the server now. Other failures (offline) keep the session as is.
      Promise.resolve(fbUser.reload()).catch(handleGoneAccount);
    });

    const unsubToken = auth().onIdTokenChanged(async (fbUser) => {
      if (fbUser) {
        await applyTokenForUser(fbUser);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      unsubToken();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      if (!user?.uid) {
        setProfile(null);
        setProfileReadyUid(null);
        setProfileFailure(null);
        return;
      }

      setProfile(null);

      // Phase 1: serve from cache immediately to unblock the UI shield
      let hadCachedProfile = false;
      try {
        const raw = await AsyncStorage.getItem(profileCacheKey(user.uid));
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          const cachedAt = Number(parsed?.cachedAt);
          const isProfileCacheFresh = Number.isFinite(cachedAt) && Date.now() - cachedAt < PROFILE_CACHE_TTL_MS;
          // Without a handle the cache can be older than the handle, so ask the server before showing sign-up again.
          if (parsed?.profile?.handle && isProfileCacheFresh) {
            hadCachedProfile = true;
            setProfile(parsed.profile);
            setProfileReadyUid(user.uid);
            if (parsed.profile?.photo_url) {
              Image.prefetch(parsed.profile.photo_url).catch(() => {});
            }
          }
        }
      } catch (error) {
        console.warn('Failed to read profile cache', error);
      }

      // Phase 2: background refresh — always fetch fresh data, no loading state shown
      const p = await fetchUsersByUID(user.uid); // null when it failed
      if (cancelled) return;
      if (p) {
        if (p?.photo_url) {
          Image.prefetch(p.photo_url).catch((error) => {
            console.warn('Failed to prefetch profile photo', error);
          });
        }
        setProfile(p);
        setProfileReadyUid(user.uid);
        AsyncStorage.setItem(
          profileCacheKey(user.uid),
          JSON.stringify({ profile: p, cachedAt: Date.now() })
        ).catch((error) => {
          console.warn('Failed to write profile cache', error);
        });
      } else if (!hadCachedProfile) {
        // Network failed. If we had a cached profile it's already showing; otherwise offer a retry
        // so the app doesn't block behind an unavailable network.
        setProfileFailure({ uid: user.uid, attempt: profileLoadAttempt });
      }
    }

    loadProfile();

    return () => {
      cancelled = true;
    };
  }, [user?.uid, profileLoadAttempt]);

  useEffect(() => {
    if (!achievementCatalogCacheReady || !user?.uid) return undefined;
    if (
      Array.isArray(achievementCatalog)
      && achievementCatalog.length > 0
      && isAchievementCatalogFresh(achievementCatalogFetchedAt)
      && !isAchievementCatalogMissingDescriptions(achievementCatalog)
    ) {
      return undefined;
    }
    const timer = globalThis.setTimeout(() => {
      refreshAchievementCatalog({ force: true }).catch((error) => {
        console.warn('Failed to refresh achievement catalog from auth bootstrap', error);
      });
    }, ACHIEVEMENT_CATALOG_REFRESH_DELAY_MS);
    return () => globalThis.clearTimeout(timer);
  }, [
    achievementCatalog,
    achievementCatalogCacheReady,
    achievementCatalogFetchedAt,
    refreshAchievementCatalog,
    user?.uid,
  ]);

  useEffect(() => {
    let cancelled = false;

    async function loadThemePreference() {
      if (!user?.uid) {
        setThemePreference(DEFAULT_THEME_PREFERENCE);
        return;
      }

      setThemePreference(DEFAULT_THEME_PREFERENCE);

      try {
        const cached = await AsyncStorage.getItem(getThemePreferenceStorageKey(user.uid));
        if (!cancelled) {
          setThemePreference(normalizeThemePreference(cached));
        }
      } catch (error) {
        console.warn('Failed to load cached theme preference', error);
      }
    }

    loadThemePreference();

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || !profile) return;

    const normalizedThemePreference = normalizeThemePreference(profile.theme_preference);
    setThemePreference((prev) => (
      prev === normalizedThemePreference ? prev : normalizedThemePreference
    ));

    Promise.resolve(
      AsyncStorage.setItem(
        getThemePreferenceStorageKey(user.uid),
        normalizedThemePreference
      )
    ).catch((error) => {
      console.warn('Failed to cache theme preference', error);
    });
  }, [profile, user?.uid]);

  // On app open / sign-in: warm yesterday's daily vote options + photos; drop another account's.
  // Never awaited, and deferred so it doesn't compete with the first-load requests (profile,
  // friends, quests) or the image queue; the vote screen fetches on demand if it isn't warm yet.
  useEffect(() => {
    clearDailyVoteOptions();
    if (!user?.uid) return undefined;
    const timer = globalThis.setTimeout(() => {
      prefetchDailyVoteOptions().catch((error) => {
        console.warn('Failed to prefetch daily vote options', error);
      });
    }, DAILY_VOTE_PREFETCH_DELAY_MS);
    return () => globalThis.clearTimeout(timer);
  }, [user?.uid]);

  useEffect(() => {
    preloadRef.current = { friends: false, stats: false, topPhotos: false, feed: false };
    setTopPhotosDirty(false);
    pendingStatsRefreshRef.current = false;
    latestFriendsRef.current = [];
    latestFriendRequestsRef.current = { incoming: [], outgoing: [] };
    friendRequestsInFlightRef.current = false;
    friendRequestsHasLoadedRef.current = false;
    setHasUnseenFriendActivity(false);
    // Render this user's cached feed page right away (before any network).
    hydrateFeed(user?.uid || null);
    setAppTutorialVisibility(createAppTutorialVisibilityState());
  }, [user?.uid]);

  useEffect(() => {
    let cancelled = false;

    async function syncTutorialState() {
      if (!user?.uid) {
        setAppTutorialVisibility(createAppTutorialVisibilityState());
        return;
      }

      const forcedVisibility = getForcedAppTutorialVisibility();
      if (forcedVisibility) {
        setAppTutorialVisibility(forcedVisibility);
        return;
      }

      try {
        const [hasSeenTutorial, storedProgress] = await Promise.all([
          AsyncStorage.getItem(getAppTutorialSeenStorageKey(user.uid)),
          AsyncStorage.getItem(getAppTutorialProgressStorageKey(user.uid)),
        ]);
        if (cancelled || hasSeenTutorial === 'true') {
          return;
        }

        const visibleSteps = parseTutorialProgress(storedProgress);
        if (visibleSteps) {
          setAppTutorialVisibility(createAppTutorialVisibilityState(visibleSteps));
          return;
        }

        if (!user?.isNewAccountSession) {
          return;
        }

        setAppTutorialVisibility(createAppTutorialVisibilityState(APP_TUTORIAL_STEP_LIST));
        await AsyncStorage.setItem(
          getAppTutorialProgressStorageKey(user.uid),
          JSON.stringify(APP_TUTORIAL_STEP_LIST)
        );
      } catch (error) {
        console.warn('Failed to load app tutorial state', error);
      }
    }

    syncTutorialState();

    return () => {
      cancelled = true;
    };
  }, [user?.isNewAccountSession, user?.uid]);

  useEffect(() => {
    latestFriendsRef.current = friends;
  }, [friends]);

  useEffect(() => {
    latestFriendRequestsRef.current = friendRequests;
  }, [friendRequests]);

  useEffect(() => {
    appTutorialVisibilityRef.current = appTutorialVisibility;
  }, [appTutorialVisibility]);

  useEffect(() => {
    async function loadFriendsCache() {
      if (!user?.uid) {
        setFriends([]);
        setFriendRequests({ incoming: [], outgoing: [] });
        return;
      }
      const raw = await AsyncStorage.getItem(friendsCacheKey(user.uid));
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.friends)) setFriends(parsed.friends);
        if (parsed?.friendRequests) setFriendRequests(parsed.friendRequests);
      } catch (error) {
        console.warn('Failed to parse friends cache', error);
      }
    }
    loadFriendsCache();
  }, [user?.uid]);

  useEffect(() => {
    async function loadStatsCache() {
      if (!user?.uid) {
        setStats(null);
        return;
      }
      const raw = await AsyncStorage.getItem(statsCacheKey(user.uid));
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.stats) setStats(parsed.stats);
      } catch (error) {
        console.warn('Failed to parse stats cache', error);
      }
    }
    loadStatsCache();
  }, [user?.uid]);

  useEffect(() => {
    async function loadTopPhotosCache() {
      if (!user?.uid) {
        setTopPhotos([]);
        setTopPhotosFetchedAt(null);
        return;
      }
      setTopPhotos([]);
      setTopPhotosFetchedAt(null);
      const raw = await AsyncStorage.getItem(topPhotosCacheKey(user.uid));
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        const cachedPhotos = Array.isArray(parsed?.photos) ? parsed.photos : [];
        setTopPhotos(cachedPhotos);
        setTopPhotosFetchedAt(Number.isFinite(parsed?.fetchedAt) ? parsed.fetchedAt : null);
        prefetchTopPhotoUrls(cachedPhotos);
      } catch (error) {
        console.warn('Failed to parse top photos cache', error);
      }
    }
    loadTopPhotosCache();
  }, [user?.uid]);

  async function refreshFriends({ force = false } = {}) {
    if (!user?.uid) return null;
    if (friendsLoading) return null;
    if (!force && !friendsDirty) return null;
    setFriendsLoading(true);
    try {
      const [friendsData, requestsData] = await Promise.all([
        fetchFriends(),
        fetchFriendRequests()
      ]);
      const nextFriends = Array.isArray(friendsData) ? friendsData : [];
      const nextRequests = requestsData || { incoming: [], outgoing: [] };
      setFriends(nextFriends);
      setFriendRequests(nextRequests);
      friendRequestsHasLoadedRef.current = true;
      setFriendsDirty(false);
      await AsyncStorage.setItem(
        friendsCacheKey(user.uid),
        JSON.stringify({ friends: nextFriends, friendRequests: nextRequests })
      );
      return nextFriends;
    } finally {
      setFriendsLoading(false);
    }
  }

  async function refreshFriendRequests({ force = false } = {}) {
    if (!user?.uid) return null;
    if (friendRequestsInFlightRef.current) return null;
    if (!force && friendRequestsHasLoadedRef.current) return latestFriendRequestsRef.current;
    friendRequestsInFlightRef.current = true;
    try {
      const requestsData = await fetchFriendRequests();
      const nextRequests = requestsData || { incoming: [], outgoing: [] };
      setFriendRequests(nextRequests);
      friendRequestsHasLoadedRef.current = true;
      await AsyncStorage.setItem(
        friendsCacheKey(user.uid),
        JSON.stringify({ friends: latestFriendsRef.current, friendRequests: nextRequests })
      );
      return nextRequests;
    } finally {
      friendRequestsInFlightRef.current = false;
    }
  }

  async function refreshStats({ force = false } = {}) {
    if (!user?.uid) return null;
    if (statsLoading) {
      if (force) {
        setStatsDirty(true);
        pendingStatsRefreshRef.current = true;
      }
      return null;
    }
    if (!force && !statsDirty) return null;
    setStatsLoading(true);
    try {
      const data = await fetchUserStats(user.uid);
      if (data) {
        if (isAchievementCatalogMissingIds(achievementCatalog, collectAchievementIdsFromStats(data))) {
          await refreshAchievementCatalog({ force: true });
        }
        await applyStatsSnapshot(data);
      }
      return data;
    } finally {
      setStatsLoading(false);
    }
  }

  async function refreshTopPhotos({ force = false, limit = 2 } = {}) {
    if (!user?.uid) return null;
    if (topPhotosLoading) return null;
    const isStale =
      !Number.isFinite(topPhotosFetchedAt) ||
      Date.now() - topPhotosFetchedAt > TOP_PHOTOS_CACHE_TTL_MS;
    if (!force && !topPhotosDirty && !isStale) return topPhotos;
    setTopPhotosLoading(true);
    try {
      const rows = await fetchUserTopPhotos(user.uid, { limit });
      const nextPhotos = Array.isArray(rows) ? rows : [];
      const fetchedAt = Date.now();
      setTopPhotos(nextPhotos);
      setTopPhotosDirty(false);
      setTopPhotosFetchedAt(fetchedAt);
      prefetchTopPhotoUrls(nextPhotos);
      await AsyncStorage.setItem(
        topPhotosCacheKey(user.uid),
        JSON.stringify({
          photos: nextPhotos,
          fetchedAt,
          limit: Number.isFinite(limit) ? limit : 2,
        })
      );
      return nextPhotos;
    } finally {
      setTopPhotosLoading(false);
    }
  }

  const invalidateFriends = () => {
    setFriendsDirty(true);
    refreshFriends({ force: true });
  };

  const invalidateStats = () => {
    setStatsDirty(true);
    refreshStats({ force: true });
  };

  const invalidateTopPhotos = () => {
    const currentPhotoCount = Number(stats?.photo_count ?? profile?.photo_count ?? 0);
    if (Number.isFinite(currentPhotoCount) && currentPhotoCount < 2) {
      setTopPhotosDirty(true);
    }
  };

  const markFriendActivitySeen = useCallback(() => {
    setHasUnseenFriendActivity(false);
    if (!user?.uid) return;
    const watermark = getNewestFriendFeedCreatedAt(getFeedState().items) ?? new Date().toISOString();
    const key = getFriendActivityWatermarkKey(user.uid);
    // Only ever moves forward: page 1 can hold older posts than last time (unseen ones come first).
    AsyncStorage.getItem(key)
      .then((saved) => (!saved || watermark > saved ? AsyncStorage.setItem(key, watermark) : null))
      .catch((e) => {
        console.warn('Failed to save friend activity watermark', e);
      });
  }, [user?.uid]);

  // Friends tab dot: after each network refresh of the feed, compare its newest friend item
  // with the last-seen watermark.
  useEffect(() => {
    if (!user?.uid) return undefined;
    const uid = user.uid;
    let lastFetchedAt = null;
    return subscribeFeed(() => {
      const feed = getFeedState();
      if (feed.uid !== uid || !feed.fetchedAt || feed.fetchedAt === lastFetchedAt) return;
      lastFetchedAt = feed.fetchedAt;
      const newestCreatedAt = getNewestFriendFeedCreatedAt(feed.items);
      if (!newestCreatedAt) {
        setHasUnseenFriendActivity(false);
        return;
      }
      AsyncStorage.getItem(getFriendActivityWatermarkKey(uid))
        .then((watermark) => setHasUnseenFriendActivity(!watermark || newestCreatedAt > watermark))
        .catch(() => {});
    });
  }, [user?.uid]);

  const isAppTutorialStepVisible = useCallback((step) => {
    return Boolean(appTutorialVisibility?.[step]);
  }, [appTutorialVisibility]);

  const advanceAppTutorial = useCallback(async (expectedStep) => {
    const currentVisibility = appTutorialVisibilityRef.current;
    if (!currentVisibility?.[expectedStep]) {
      return;
    }

    const nextVisibility = {
      ...currentVisibility,
      [expectedStep]: false,
    };
    appTutorialVisibilityRef.current = nextVisibility;
    setAppTutorialVisibility(nextVisibility);

    if (getForcedAppTutorialVisibility() || !user?.uid) {
      return;
    }
    trackStep(TUTORIAL_ANALYTICS_STEPS[expectedStep]);

    const visibleSteps = getVisibleTutorialSteps(nextVisibility);

    try {
      if (visibleSteps.length > 0) {
        await AsyncStorage.setItem(
          getAppTutorialProgressStorageKey(user.uid),
          JSON.stringify(visibleSteps)
        );
        return;
      }

      await AsyncStorage.setItem(getAppTutorialSeenStorageKey(user.uid), 'true');
      await AsyncStorage.removeItem(getAppTutorialProgressStorageKey(user.uid));
    } catch (error) {
      console.warn('Failed to persist app tutorial state', error);
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) return;
    if (!preloadRef.current.friends) {
      preloadRef.current.friends = true;
      refreshFriends({ force: true });
    }
    if (!preloadRef.current.stats) {
      preloadRef.current.stats = true;
      refreshStats({ force: true });
    }
    if (!preloadRef.current.feed) {
      preloadRef.current.feed = true;
      // Cached page is already on screen via hydrateFeed; this revalidates in the background.
      hydrateFeed(user.uid).then(() => refreshFeed({ force: true }));
    }
    if (!preloadRef.current.topPhotos) {
      preloadRef.current.topPhotos = true;
      const timer = globalThis.setTimeout(() => {
        latestActionsRef.current.refreshTopPhotos({ force: false });
      }, TOP_PHOTOS_PREFETCH_DELAY_MS);
      return () => globalThis.clearTimeout(timer);
    }
    return undefined;
  }, [user?.uid]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user?.uid) return;
    if (statsLoading) return;
    if (!pendingStatsRefreshRef.current) return;
    pendingStatsRefreshRef.current = false;
    latestActionsRef.current.refreshStats({ force: true });
  }, [user?.uid, statsLoading]);

  // Stable wrappers around the latest implementations, so consumers' effect deps don't churn.
  latestActionsRef.current = {
    refreshFriends,
    refreshFriendRequests,
    refreshStats,
    refreshTopPhotos,
    invalidateFriends,
    invalidateStats,
    invalidateTopPhotos,
    applyStatsSnapshot,
    applyUploadResult,
    celebrateChallengeCompletions,
  };
  const stableActions = useMemo(() => {
    const call = (name) => (...args) => latestActionsRef.current[name](...args);
    return {
      refreshFriends: call('refreshFriends'),
      refreshFriendRequests: call('refreshFriendRequests'),
      refreshStats: call('refreshStats'),
      refreshTopPhotos: call('refreshTopPhotos'),
      invalidateFriends: call('invalidateFriends'),
      invalidateStats: call('invalidateStats'),
      invalidateTopPhotos: call('invalidateTopPhotos'),
      applyStatsSnapshot: call('applyStatsSnapshot'),
      applyUploadResult: call('applyUploadResult'),
      celebrateChallengeCompletions: call('celebrateChallengeCompletions'),
    };
  }, []);

  const loadingProfile = Boolean(user?.uid) && profileReadyUid !== user.uid;
  // Merge fields the server has just saved into the profile and its cache, without another request.
  const patchProfile = useCallback((patch) => {
    if (!user?.uid) return;
    const next = { ...profileRef.current, ...patch };
    profileRef.current = next;
    setProfile(next);
    AsyncStorage.setItem(`profile_cache_${user.uid}`, JSON.stringify({ profile: next, cachedAt: Date.now() }))
      .catch((error) => console.warn('Failed to write profile cache', error));
  }, [user?.uid]);
  const profileError = loadingProfile && profileFailure?.uid === user.uid;
  const retryingProfile = profileError && profileFailure.attempt !== profileLoadAttempt;
  const value = useMemo(() => ({
    user,
    setUser,
    profile,
    loadingProfile,
    profileError,
    retryingProfile,
    retryProfile,
    patchProfile,
    setProfile,
    themePreference,
    loadingAuth,
    friends,
    friendRequests,
    friendsLoading,
    stats,
    statsLoading,
    achievementCatalog,
    achievementCelebration,
    topPhotos,
    topPhotosLoading,
    hasUnseenFriendActivity,
    isAppTutorialStepVisible,
    markFriendActivitySeen,
    advanceAppTutorial,
    dismissAchievementCelebration,
    ...stableActions,
  }), [
    user,
    profile,
    loadingProfile,
    profileError,
    retryingProfile,
    retryProfile,
    patchProfile,
    themePreference,
    loadingAuth,
    friends,
    friendRequests,
    friendsLoading,
    stats,
    statsLoading,
    achievementCatalog,
    achievementCelebration,
    topPhotos,
    topPhotosLoading,
    hasUnseenFriendActivity,
    isAppTutorialStepVisible,
    markFriendActivitySeen,
    advanceAppTutorial,
    dismissAchievementCelebration,
    stableActions,
  ]);

  return (
    <AuthContext.Provider value={value}>
      <ThemeContext.Provider value={themePreference}>
        {children}
      </ThemeContext.Provider>
    </AuthContext.Provider>
  );
}
