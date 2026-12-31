import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AuthContext, AuthProvider } from '../AuthContext';

const mockAuthState = {
  currentUser: null,
  onAuthStateChanged: jest.fn((callback) => {
    callback(null);
    return jest.fn();
  }),
  onIdTokenChanged: jest.fn(() => jest.fn()),
  signOut: jest.fn(() => Promise.resolve()),
};

jest.mock('@react-native-firebase/auth', () => {
  return jest.fn(() => mockAuthState);
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/api', () => ({
  fetchAchievementCatalog: jest.fn(() => Promise.resolve([])),
  fetchUsersByUID: jest.fn(),
  fetchFriends: jest.fn(() => Promise.resolve([])),
  fetchFriendRequests: jest.fn(() => Promise.resolve({ incoming: [], outgoing: [] })),
  fetchFeed: jest.fn(() => Promise.resolve({ items: [], suggestions: [], pendingChallenges: [], nextCursor: null })),
  fetchUserStats: jest.fn(() => Promise.resolve(null)),
  fetchUserTopPhotos: jest.fn(() => Promise.resolve([])),
}));

jest.mock('@/lib/keptPhotos', () => ({ forgetOtherUsersPhotos: jest.fn(async () => {}) }));

const { forgetOtherUsersPhotos } = require('@/lib/keptPhotos');
const { fetchAchievementCatalog, fetchUsersByUID, fetchFeed } = require('@/lib/api');
const AsyncStorage = require('@react-native-async-storage/async-storage');
describe('AuthProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.currentUser = null;
    AsyncStorage.getItem.mockResolvedValue(null);
    AsyncStorage.setItem.mockResolvedValue();
    AsyncStorage.removeItem.mockResolvedValue();
    fetchAchievementCatalog.mockResolvedValue([]);
    fetchFeed.mockResolvedValue({ items: [], suggestions: [], pendingChallenges: [], nextCursor: null });
  });

  it('hydrates a cached achievement catalog without waiting on a network fetch', async () => {
    const cachedCatalog = [
      {
        id: 'photos_1',
        label: 'First Photo',
        description: 'Upload your first photo',
        icon: 'camera-alt',
        metric: 'photo_count',
        threshold: 1,
      },
    ];
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'achievement_catalog_cache_v4'
        ? JSON.stringify({ catalog: cachedCatalog, fetchedAt: Date.now() })
        : null
    ));

    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });

    await waitFor(() => {
      expect(result.current.achievementCatalog).toEqual(cachedCatalog);
    });

    expect(fetchAchievementCatalog).not.toHaveBeenCalled();
  });

  it('loads profile when user with uid is set and clears when unset', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue({ uid: 'abc', name: 'Jane', theme_preference: 'light' });

    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });

    expect(result.current.profile).toBeNull();
    expect(result.current.themePreference).toBe('dark');

    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });

    expect(fetchUsersByUID).toHaveBeenCalledWith('abc');
    expect(result.current.profile).toEqual({ uid: 'abc', name: 'Jane', theme_preference: 'light' });
    expect(result.current.themePreference).toBe('light');

    await act(async () => {
      result.current.setUser(null);
    });

    expect(result.current.profile).toBeNull();
    expect(result.current.themePreference).toBe('dark');
  });

  it('shows the friends tab dot on session start and clears it when marked seen', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue({ uid: 'abc', name: 'Jane', theme_preference: 'light' });
    fetchFeed.mockResolvedValue({
      items: [{ id: 'activity-1', source: 'friend', created_at: '2026-04-07T00:00:00.000Z' }],
      suggestions: [],
      pendingChallenges: [],
      nextCursor: null,
    });

    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });

    expect(result.current.hasUnseenFriendActivity).toBe(false);

    await act(async () => {
      mockAuthState.currentUser = { uid: 'abc', metadata: {} };
      result.current.setUser({ uid: 'abc' });
    });

    await waitFor(() => expect(result.current.hasUnseenFriendActivity).toBe(true));

    act(() => {
      result.current.markFriendActivitySeen();
    });

    expect(result.current.hasUnseenFriendActivity).toBe(false);
  });

  it('the friends tab dot compares the newest friend post, wherever it is on the page', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue({ uid: 'dot', name: 'Jane' });
    // Unseen posts come first, so an older one can be above the newest (already seen) one.
    fetchFeed.mockResolvedValue({
      items: [
        { id: 'unseen', source: 'friend', created_at: '2026-04-01T00:00:00.000Z' },
        { id: 'suggested', source: 'trending', created_at: '2026-04-09T00:00:00.000Z' },
        { id: 'seen', source: 'friend', created_at: '2026-04-07T00:00:00.000Z' },
      ],
      suggestions: [], pendingChallenges: [], nextCursor: null,
    });
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => { result.current.setUser({ uid: 'dot' }); });
    await waitFor(() => expect(result.current.hasUnseenFriendActivity).toBe(true));
    await act(async () => { result.current.markFriendActivitySeen(); });
    const saved = AsyncStorage.setItem.mock.calls.filter(([key]) => /dot$/.test(key) && /activity|friend/i.test(key)).map(([, value]) => value);
    expect(saved).toContain('2026-04-07T00:00:00.000Z');
  });

  it('never reports a settled profile load before the profile is ready (no username-gate flash)', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    let resolveProfile;
    fetchUsersByUID.mockReturnValue(new Promise((resolve) => { resolveProfile = resolve; }));
    const seen = [];
    const { result } = renderHook(() => {
      const value = React.useContext(AuthContext);
      if (value.user?.uid) seen.push({ loading: value.loadingProfile, hasProfile: !!value.profile });
      return value;
    }, { wrapper });

    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    expect(result.current.loadingProfile).toBe(true);

    await act(async () => {
      resolveProfile({ uid: 'abc', handle: 'jane' });
    });
    expect(result.current.loadingProfile).toBe(false);
    expect(seen.some((s) => !s.loading && !s.hasProfile)).toBe(false);
  });

  // fetchUsersByUID returns null on any failure. A new user has no cached profile, so the app has nothing to show.
  it('reports a failed first profile load, without calling it settled, and recovers on retry', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue(null);
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    expect(result.current.profileError).toBe(true);
    // Still "loading": otherwise an existing user on a bad network would be taken for a new one.
    expect(result.current.loadingProfile).toBe(true);

    let resolveProfile;
    fetchUsersByUID.mockReturnValue(new Promise((resolve) => { resolveProfile = resolve; }));
    await act(async () => {
      result.current.retryProfile();
    });
    expect(result.current.retryingProfile).toBe(true);
    await act(async () => {
      resolveProfile({ uid: 'abc' });
    });
    expect(result.current.profileError).toBe(false);
    expect(result.current.retryingProfile).toBe(false);
    expect(result.current.loadingProfile).toBe(false);
    expect(result.current.profile).toEqual({ uid: 'abc' });
  });

  it('can fail again on retry', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue(null);
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    await act(async () => {
      result.current.retryProfile();
    });
    expect(fetchUsersByUID).toHaveBeenCalledTimes(2);
    expect(result.current.profileError).toBe(true);
    expect(result.current.retryingProfile).toBe(false);
  });

  it('keeps showing the cached profile when the refresh fails', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    const cached = { uid: 'abc', handle: 'jane' };
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'profile_cache_abc' ? JSON.stringify({ profile: cached, cachedAt: Date.now() }) : null
    ));
    fetchUsersByUID.mockResolvedValue(null);
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    expect(result.current.profile).toEqual(cached);
    expect(result.current.loadingProfile).toBe(false);
    expect(result.current.profileError).toBe(false);
  });

  it('asks the server when the cached profile has no handle: it may have been claimed since', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'profile_cache_abc' ? JSON.stringify({ profile: { uid: 'abc' }, cachedAt: Date.now() }) : null
    ));
    fetchUsersByUID.mockResolvedValue(null);
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    expect(result.current.profileError).toBe(true);
    expect(result.current.loadingProfile).toBe(true);
  });

  it('patches the profile and its cache', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue({ uid: 'abc' });
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    await act(async () => {
      result.current.patchProfile({ handle: 'jane' });
      result.current.patchProfile({ display_name: 'Jane' });
    });
    const expected = { uid: 'abc', handle: 'jane', display_name: 'Jane' };
    expect(result.current.profile).toEqual(expected);
    const [key, value] = AsyncStorage.setItem.mock.calls.filter(([k]) => k === 'profile_cache_abc').at(-1);
    expect(key).toBe('profile_cache_abc');
    expect(JSON.parse(value).profile).toEqual(expected);
  });

  it('keeps a stable context value and action identities across unrelated renders', async () => {
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    fetchUsersByUID.mockResolvedValue({ uid: 'abc', handle: 'jane' });
    const { result, rerender } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    const before = result.current;
    rerender({});
    expect(result.current).toBe(before);
    expect(result.current.refreshFriends).toBe(before.refreshFriends);
  });

  it('celebrates a predicted challenge achievement at once and skips the server copy', async () => {
    const catalog = [
      { id: 'quest_friend_1', label: 'Challenge Accepted', icon: 'flag', metric: 'quest_challenge_count', threshold: 1 },
      { id: 'quest_friend_10', label: 'Quest Champion', icon: 'flag', metric: 'quest_challenge_count', threshold: 10 },
    ];
    AsyncStorage.getItem.mockImplementation((key) => Promise.resolve(
      key === 'achievement_catalog_cache_v4' ? JSON.stringify({ catalog, fetchedAt: Date.now() }) : null
    ));
    fetchUsersByUID.mockResolvedValue({ uid: 'abc', handle: 'jane' });
    const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
    const { result } = renderHook(() => React.useContext(AuthContext), { wrapper });
    await waitFor(() => expect(result.current.achievementCatalog).toEqual(catalog));
    await act(async () => {
      result.current.setUser({ uid: 'abc' });
    });
    await act(async () => {
      await result.current.applyStatsSnapshot({ quest_challenge_count: 0, earned_achievements: [] });
    });

    act(() => result.current.celebrateChallengeCompletions(1));
    expect(result.current.achievementCelebration).toEqual({ id: 'quest_friend_1' });
    act(() => result.current.dismissAchievementCelebration());

    // The upload lands: the server lists the same achievement, which was already celebrated.
    await act(async () => {
      await result.current.applyUploadResult({
        stats: { quest_challenge_count: 1, earned_achievements: [{ id: 'quest_friend_1', earned_at: '2026-12-22T00:00:00.000Z' }] },
        newly_earned_achievements: [{ id: 'quest_friend_1', earned_at: '2026-12-22T00:00:00.000Z' }],
      });
    });
    expect(result.current.achievementCelebration).toBeNull();
  });
  describe('when the Firebase account was deleted server-side', () => {
    const signInAs = (fbUser) => {
      mockAuthState.onAuthStateChanged.mockImplementationOnce((callback) => {
        callback(fbUser);
        return jest.fn();
      });
    };
    const makeFbUser = (overrides = {}) => ({
      uid: 'gone',
      metadata: {},
      getIdToken: jest.fn(() => Promise.resolve('cached-token')),
      reload: jest.fn(() => Promise.resolve()),
      ...overrides,
    });
    const renderAuth = () => renderHook(() => React.useContext(AuthContext), {
      wrapper: ({ children }) => <AuthProvider>{children}</AuthProvider>,
    });

    it('clears the full-size photos of everyone but the signed-in user, on every auth change', async () => {
      renderAuth();
      expect(forgetOtherUsersPhotos).toHaveBeenLastCalledWith(null);
      signInAs(makeFbUser({ uid: 'u2' }));
      renderAuth();
      expect(forgetOtherUsersPhotos).toHaveBeenLastCalledWith('u2');
      await act(async () => {});
    });

    it('signs out and clears local data when reload reports user-not-found', async () => {
      const fbUser = makeFbUser({
        reload: jest.fn(() => Promise.reject(Object.assign(new Error('gone'), { code: 'auth/user-not-found' }))),
      });
      signInAs(fbUser);
      renderAuth();

      await waitFor(() => expect(AsyncStorage.clear).toHaveBeenCalled());
      expect(fbUser.reload).toHaveBeenCalled();
      expect(mockAuthState.signOut).toHaveBeenCalled();
    });

    it('signs out and clears local data when the token refresh reports user-disabled', async () => {
      signInAs(makeFbUser({
        getIdToken: jest.fn(() => Promise.reject(Object.assign(new Error('disabled'), { code: 'auth/user-disabled' }))),
      }));
      renderAuth();

      await waitFor(() => expect(AsyncStorage.clear).toHaveBeenCalled());
      expect(mockAuthState.signOut).toHaveBeenCalled();
    });

    it('keeps the session and local data when reload fails offline', async () => {
      const fbUser = makeFbUser({
        reload: jest.fn(() => Promise.reject(Object.assign(new Error('offline'), { code: 'auth/network-request-failed' }))),
      });
      signInAs(fbUser);
      const { result } = renderAuth();

      await waitFor(() => expect(result.current.user?.idToken).toBe('cached-token'));
      expect(fbUser.reload).toHaveBeenCalled();
      expect(result.current.user?.uid).toBe('gone');
      expect(mockAuthState.signOut).not.toHaveBeenCalled();
      expect(AsyncStorage.clear).not.toHaveBeenCalled();
    });
  });
});
