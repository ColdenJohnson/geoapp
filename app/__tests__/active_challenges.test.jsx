/* eslint-env jest */
import React from 'react';
import { Share } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const ReactActual = require('react');
  return {
    useIsFocused: () => true,
    useFocusEffect: (callback) => { ReactActual.useEffect(() => callback(), [callback]); },
  };
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(() => Promise.resolve({ isConnected: true, isInternetReachable: true })),
  addEventListener: jest.fn(() => jest.fn()),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => {}),
  selectionAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: jest.fn(() => jest.fn()),
}));

jest.mock('@/lib/api', () => ({
  fetchRankedQuests: jest.fn(),
  fetchSavedQuests: jest.fn(),
  saveQuest: jest.fn(async () => ({ success: true })),
  unsaveQuest: jest.fn(async () => ({ success: true })),
  reportContent: jest.fn(async () => true),
}));

jest.mock('@/lib/apiClient', () => ({
  PUBLIC_BASE_URL: 'https://example.com',
  PUBLIC_WEB_URL: 'https://example.com',
}));

jest.mock('@/components/ui/Toast', () => ({
  Toast: () => null,
  useToast: () => ({ message: null, show: jest.fn() }),
}));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    APP_TUTORIAL_STEPS: { QUESTS_TAB: 'quests-tab' },
    AuthContext: React.createContext({
      user: { uid: 'user-1' },
      isAppTutorialStepVisible: () => false,
      advanceAppTutorial: jest.fn(),
    }),
  };
});

jest.mock('@/lib/pinChallengeCache', () => ({
  readPinCommentsCache: jest.fn(async () => ({ comments: [], hadCache: false, isFresh: false })),
  readSentChallengeUids: jest.fn(async () => []),
  readRecentChallengeRecipients: jest.fn(async () => []),
  markChallengeSent: jest.fn(async () => {}),
}));

jest.mock('@/lib/photoCommentRanking', () => ({
  getTopRankedPhotoComment: jest.fn(() => null),
}));

const { fetchRankedQuests, fetchSavedQuests } = require('@/lib/api');
const { saveQuest } = require('@/lib/api');
const { unsaveQuest } = require('@/lib/api');
const AsyncStorage = require('@react-native-async-storage/async-storage');
const NetInfo = require('@react-native-community/netinfo');
const Haptics = require('expo-haptics');
const { router } = require('expo-router');
const { __resetHapticsForTests } = require('@/lib/haptics');
const { AuthContext } = require('@/hooks/AuthContext');
const {
  default: ActiveChallengesScreen,
  mergeRefreshedChallengesWithSessionQueue,
} = require('@/app/(tabs)/active_challenges');

function renderScreen(contextOverrides = {}) {
  const defaultValue = {
    user: { uid: 'user-1' },
    isAppTutorialStepVisible: () => false,
    advanceAppTutorial: jest.fn(),
  };

  return render(
    <AuthContext.Provider value={{ ...defaultValue, ...contextOverrides }}>
      <ActiveChallengesScreen />
    </AuthContext.Provider>
  );
}

function createCachedChallenge(pinId, prompt) {
  return {
    pinId,
    prompt,
    creatorHandle: `@${pinId}`,
    creatorHandleRaw: pinId,
    featuredPhotoHandle: `@${pinId}`,
    creatorName: `${pinId} user`,
    uploadsCount: 2,
    teaserPhoto: null,
    teaserPhotoId: null,
    teaserTopComment: null,
    friendParticipantCount: 0,
    isSaved: false,
  };
}

describe('ActiveChallengesScreen search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    require('@/lib/navigation').resetNavigationLock();
    AsyncStorage.getItem.mockResolvedValue(null);
    AsyncStorage.setItem.mockResolvedValue();
    NetInfo.fetch.mockResolvedValue({ isConnected: true, isInternetReachable: true });
    NetInfo.addEventListener.mockImplementation(() => jest.fn());
    router.push.mockClear();
    fetchSavedQuests.mockResolvedValue([]);
    fetchRankedQuests.mockResolvedValue([
      {
        _id: 'quest-1',
        message: 'Cat quest',
        created_by_handle: 'maker',
        created_by_name: 'Maker',
        photo_count: 3,
        tags: ['nature'],
        createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        _id: 'quest-2',
        message: 'AB public quest',
        created_by_handle: 'maker',
        created_by_name: 'Maker',
        photo_count: 5,
        tags: ['common', 'food', 'social'],
        createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ]);
  });

  it('filters immediately at three characters and can manually search shorter queries', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent.press(getByTestId('quest-search-button'));
    const searchInput = getByTestId('quest-search-input');
    fireEvent.changeText(searchInput, 'ab');

    expect(queryByText(/Cat quest/)).toBeTruthy();
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent(searchInput, 'submitEditing');

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeNull());
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent.changeText(searchInput, '');

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

    fireEvent.changeText(searchInput, 'xyz');

    await waitFor(() => expect(queryByText(/No quests found for that search./)).toBeTruthy());
  });

  it('filters quests by stored tag chips', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent.press(getByTestId('quest-filter-food'));

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeNull());
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent.press(getByTestId('quest-filter-all'));

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText(/AB public quest/)).toBeTruthy();
  });

  it('applies computed new and stored common quest filters', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText(/AB public quest/)).toBeTruthy();

    fireEvent.press(getByTestId('quest-filter-new'));

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText(/AB public quest/)).toBeNull();

    fireEvent.press(getByTestId('quest-filter-common'));

    await waitFor(() => expect(queryByText(/AB public quest/)).toBeTruthy());
    fireEvent.press(getByTestId('quest-card-save-button-quest-2'));

    await waitFor(() => expect(saveQuest).toHaveBeenCalledWith('quest-2'));
  });

  it('renders computed and stored quest tags on cards instead of creator handles', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

    expect(getByTestId('quest-card-tag-quest-1-new')).toBeTruthy();
    expect(getByTestId('quest-card-tag-quest-1-nature')).toBeTruthy();
    expect(queryByText('@maker')).toBeNull();
  });

  it('toggles the active quest saved state from the card save button', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

    fireEvent.press(getByTestId('quest-card-save-button-quest-1'));

    await waitFor(() => expect(saveQuest).toHaveBeenCalledWith('quest-1'));

    fireEvent.press(getByTestId('quest-card-save-button-quest-1'));

    await waitFor(() => expect(unsaveQuest).toHaveBeenCalledWith('quest-1'));
  });

  it('shows and clears the saved quests hint dot after a save', async () => {
    const { getByTestId, queryByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByTestId('quest-saved-queue-dot')).toBeNull();

    fireEvent.press(getByTestId('quest-card-save-button-quest-1'));

    await waitFor(() => expect(saveQuest).toHaveBeenCalledWith('quest-1'));
    expect(queryByTestId('quest-saved-queue-dot')).toBeTruthy();

    fireEvent.press(getByTestId('quest-saved-queue-button'));

    await waitFor(() => expect(queryByTestId('quest-saved-queue-dot')).toBeNull());
  });

  it('triggers haptics for the card share and save buttons', async () => {
    jest.spyOn(Share, 'share').mockResolvedValue({});

    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

    Haptics.selectionAsync.mockClear();
    __resetHapticsForTests();

    fireEvent.press(getByTestId('quest-card-share-button-quest-1'));
    await waitFor(() => expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1));

    // lib/haptics drops anything within 120ms of the previous haptic.
    __resetHapticsForTests();
    fireEvent.press(getByTestId('quest-card-save-button-quest-1'));
    await waitFor(() => expect(Haptics.selectionAsync).toHaveBeenCalledTimes(2));
  });

  it('opens the friend picker sheet from the card send button', async () => {
    const { getByTestId, findByTestId, queryByText } = renderScreen({
      friends: [{ uid: 'f1', handle: 'amy', display_name: 'Amy' }],
    });

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    expect(queryByText('+1 vote for you both when they complete it')).toBeNull();

    fireEvent.press(getByTestId('quest-card-send-button-quest-1'));

    expect(await findByTestId('friend-picker-row-f1')).toBeTruthy();
    expect(queryByText('+1 vote for you both when they complete it')).toBeTruthy();
  });

  it('uses the teaser thumbnail as a placeholder for the card image', async () => {
    fetchRankedQuests.mockResolvedValue([
      {
        _id: 'quest-t',
        message: 'Thumb quest',
        photo_count: 1,
        top_global_photo: { photo_id: 'p1', file_url: 'https://x/full.jpg', thumb_url: 'https://x/thumb.jpg' },
      },
    ]);
    const { Image } = require('react-native');
    Image.prefetch = jest.fn(() => Promise.resolve(true));
    // Fresh uid so the module-level session quest cache from earlier tests isn't reused.
    const { UNSAFE_getAllByType, queryByText } = renderScreen({ user: { uid: 'user-thumb' } });
    await waitFor(() => expect(queryByText(/Thumb quest/)).toBeTruthy());

    const cardImage = UNSAFE_getAllByType(Image).find((img) => img.props.source?.uri === 'https://x/full.jpg');
    expect(cardImage.props.placeholder).toEqual({ uri: 'https://x/thumb.jpg' });
  });

  it('opens quest photos from the card photo count chip', async () => {
    const { getByTestId, queryByText } = renderScreen();

    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

    fireEvent.press(getByTestId('quest-card-view-photos-button-quest-1'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/view_photochallenge',
      params: {
        pinId: 'quest-1',
        message: 'Cat quest',
        created_by_handle: 'maker',
      },
    });
  });

  it('renders cached quests before the fresh network response resolves', async () => {
    AsyncStorage.getItem.mockResolvedValue(JSON.stringify({
      challenges: [
        {
          pinId: 'cached-quest-1',
          prompt: 'Cached quest',
          creatorHandle: '@cached',
          creatorHandleRaw: 'cached',
          featuredPhotoHandle: '@cached',
          creatorName: 'Cached User',
          uploadsCount: 2,
          teaserPhoto: null,
          teaserPhotoId: null,
          teaserTopComment: null,
          friendParticipantCount: 0,
          isSaved: false,
        },
      ],
      fetchedAt: Date.now(),
    }));

    let resolveRankedQuests;
    fetchRankedQuests.mockImplementation(() => new Promise((resolve) => {
      resolveRankedQuests = resolve;
    }));

    const { queryByText } = renderScreen({ user: { uid: 'user-cached' } });

    await waitFor(() => expect(queryByText(/Cached quest/)).toBeTruthy());
    expect(queryByText(/Fresh quest/)).toBeNull();

    resolveRankedQuests([
      {
        _id: 'fresh-quest-1',
        message: 'Fresh quest',
        created_by_handle: 'fresh',
        created_by_name: 'Fresh User',
        photo_count: 4,
      },
    ]);

    await waitFor(() => expect(queryByText(/Fresh quest/)).toBeTruthy());
    expect(AsyncStorage.setItem).toHaveBeenCalled();
  });

  it('shows an offline banner while displaying cached quests', async () => {
    AsyncStorage.getItem.mockResolvedValue(JSON.stringify({
      challenges: [
        createCachedChallenge('cached-quest-1', 'Cached quest'),
      ],
      fetchedAt: Date.now(),
    }));
    NetInfo.fetch.mockResolvedValue({ isConnected: false, isInternetReachable: false });

    const { findByText } = renderScreen({ user: { uid: 'user-offline' } });

    expect(await findByText('Offline mode. Quests may be outdated.')).toBeTruthy();
  });

  it('does not show the offline banner when only the reachability probe fails', async () => {
    AsyncStorage.getItem.mockResolvedValue(JSON.stringify({
      challenges: [createCachedChallenge('cached-quest-1', 'Cached quest')],
      fetchedAt: Date.now(),
    }));
    NetInfo.fetch.mockResolvedValue({ isConnected: true, isInternetReachable: false });

    const { findByText, queryByText } = renderScreen({ user: { uid: 'user-probe' } });

    expect(await findByText(/Cat quest/)).toBeTruthy();
    expect(queryByText('Offline mode. Quests may be outdated.')).toBeNull();
  });

  it('leads with a challenged quest and labels who challenged you', async () => {
    fetchRankedQuests.mockResolvedValue([
      { _id: 'plain-1', message: 'Plain quest', photo_count: 1 },
      {
        _id: 'challenged-1',
        message: 'Challenged quest',
        photo_count: 1,
        challenge_banner: { challenge_id: 'c1', sender_uid: 'u2', sender_handle: 'amy' },
      },
    ]);
    const { findByText, getByTestId, queryByTestId } = renderScreen({ user: { uid: 'user-challenged' } });

    expect(await findByText('@amy challenged you')).toBeTruthy();
    expect(getByTestId('quest-card-challenge-label-challenged-1')).toBeTruthy();
    expect(queryByTestId('quest-card-challenge-label-plain-1')).toBeNull();
  });

  it('reloads from the reload button', async () => {
    const { getByTestId, queryByText } = renderScreen({ user: { uid: 'user-reload' } });
    await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());
    fetchRankedQuests.mockClear();

    fireEvent.press(getByTestId('quest-refresh-button'));

    await waitFor(() => expect(fetchRankedQuests).toHaveBeenCalledTimes(1));
  });

  // Drives the card's PanResponder with a stationary touch (a tap).
  function tapCard(card) {
    const touch = (active) => ({
      touchActive: active,
      startPageX: 100, startPageY: 100, startTimeStamp: 1,
      currentPageX: 100, currentPageY: 100, currentTimeStamp: 2,
      previousPageX: 100, previousPageY: 100, previousTimeStamp: 1,
    });
    const event = (active) => ({
      nativeEvent: { touches: [], changedTouches: [] },
      touchHistory: {
        indexOfSingleActiveTouch: active ? 0 : -1,
        mostRecentTimeStamp: 2,
        numberActiveTouches: active ? 1 : 0,
        touchBank: [touch(active)],
      },
    });
    fireEvent(card, 'responderGrant', event(true));
    fireEvent(card, 'responderRelease', event(false));
  }

  it('opens View photos on a single tap and the options popup on a double tap', async () => {
    jest.useFakeTimers();
    try {
      const { getByTestId, queryByTestId, queryByText } = renderScreen({ user: { uid: 'user-tap' } });
      await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

      tapCard(getByTestId('quest-card-quest-1'));
      expect(router.push).not.toHaveBeenCalled(); // waits out the short double-tap window
      act(() => { jest.advanceTimersByTime(300); });
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/view_photochallenge' }));
      expect(queryByTestId('quest-options-popup')).toBeNull();

      router.push.mockClear();
      tapCard(getByTestId('quest-card-quest-1'));
      act(() => { jest.advanceTimersByTime(100); });
      tapCard(getByTestId('quest-card-quest-1'));
      expect(queryByTestId('quest-options-popup')).toBeTruthy();
      act(() => { jest.advanceTimersByTime(800); }); // also clears the navigation lock from the first push
      expect(router.push).not.toHaveBeenCalled();

      fireEvent.press(getByTestId('quest-options-view-photos'));
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(queryByTestId('quest-options-popup')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not push the quest twice when a slow second tap lands while it is still opening', async () => {
    jest.useFakeTimers();
    try {
      const { getByTestId, queryByText } = renderScreen({ user: { uid: 'user-slow-tap' } });
      await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

      tapCard(getByTestId('quest-card-quest-1'));
      act(() => { jest.advanceTimersByTime(300); }); // first tap pushes the quest
      tapCard(getByTestId('quest-card-quest-1')); // second tap during the slide-in
      act(() => { jest.advanceTimersByTime(300); });
      expect(router.push).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a pending single tap is cancelled when the send button is pressed', async () => {
    jest.useFakeTimers();
    try {
      const { getByTestId, queryByText } = renderScreen({ user: { uid: 'user-send' } });
      await waitFor(() => expect(queryByText(/Cat quest/)).toBeTruthy());

      tapCard(getByTestId('quest-card-quest-1'));
      fireEvent.press(getByTestId('quest-card-send-button-quest-1'));
      act(() => { jest.advanceTimersByTime(500); });
      expect(router.push).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('reporting from the popup hides the quest and reports its lead photo', async () => {
    const { reportContent } = require('@/lib/api');
    fetchRankedQuests.mockResolvedValue([
      { _id: 'q-r', message: 'Reportable quest', photo_count: 1, top_global_photo: { photo_id: 'photo-9', file_url: 'https://x/f.jpg' } },
      { _id: 'q-ok', message: 'Fine quest', photo_count: 1 },
    ]);
    jest.useFakeTimers();
    try {
      const { getByTestId, queryByText } = renderScreen({ user: { uid: 'user-report' } });
      await waitFor(() => expect(queryByText(/Reportable quest/)).toBeTruthy());

      tapCard(getByTestId('quest-card-q-r'));
      tapCard(getByTestId('quest-card-q-r')); // double tap = options popup
      await act(async () => { fireEvent.press(getByTestId('quest-options-report')); });

      expect(reportContent).toHaveBeenCalledWith('photo', 'photo-9');
      expect(queryByText(/Reportable quest/)).toBeNull();
      expect(queryByText(/Fine quest/)).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('preserves the visible stack while keeping deferred quests at the back on refresh', () => {
    const currentChallenges = [
      createCachedChallenge('cached-quest-2', 'Cached quest 2'),
      createCachedChallenge('cached-quest-3', 'Cached quest 3'),
      createCachedChallenge('cached-quest-4', 'Cached quest 4'),
      createCachedChallenge('cached-quest-1', 'Cached quest 1'),
    ];
    const freshChallenges = [
      createCachedChallenge('fresh-top', 'Fresh top quest'),
      createCachedChallenge('cached-quest-1', 'Cached quest 1'),
      createCachedChallenge('cached-quest-2', 'Cached quest 2'),
      createCachedChallenge('cached-quest-3', 'Cached quest 3'),
      createCachedChallenge('cached-quest-4', 'Cached quest 4'),
    ];

    const { challenges, deferredPinIds } = mergeRefreshedChallengesWithSessionQueue(
      currentChallenges,
      freshChallenges,
      ['cached-quest-1']
    );

    expect(challenges.map((challenge) => challenge.pinId)).toEqual([
      'cached-quest-2',
      'cached-quest-3',
      'cached-quest-4',
      'fresh-top',
      'cached-quest-1',
    ]);
    expect(deferredPinIds).toEqual(['cached-quest-1']);
  });

  it('persists canonical backend order to cache instead of the local deferred queue', async () => {
    AsyncStorage.getItem.mockResolvedValue(JSON.stringify({
      challenges: [
        createCachedChallenge('cached-quest-1', 'Cached quest 1'),
        createCachedChallenge('cached-quest-2', 'Cached quest 2'),
        createCachedChallenge('cached-quest-3', 'Cached quest 3'),
        createCachedChallenge('cached-quest-4', 'Cached quest 4'),
      ],
      fetchedAt: Date.now(),
    }));

    fetchRankedQuests.mockResolvedValue([
      {
        _id: 'fresh-top',
        message: 'Fresh top quest',
        created_by_handle: 'fresh',
        created_by_name: 'Fresh User',
        photo_count: 6,
      },
      {
        _id: 'cached-quest-1',
        message: 'Cached quest 1',
        created_by_handle: 'cached-quest-1',
        created_by_name: 'cached-quest-1 user',
        photo_count: 2,
      },
      {
        _id: 'cached-quest-2',
        message: 'Cached quest 2',
        created_by_handle: 'cached-quest-2',
        created_by_name: 'cached-quest-2 user',
        photo_count: 2,
      },
      {
        _id: 'cached-quest-3',
        message: 'Cached quest 3',
        created_by_handle: 'cached-quest-3',
        created_by_name: 'cached-quest-3 user',
        photo_count: 2,
      },
      {
        _id: 'cached-quest-4',
        message: 'Cached quest 4',
        created_by_handle: 'cached-quest-4',
        created_by_name: 'cached-quest-4 user',
        photo_count: 2,
      },
    ]);

    renderScreen({ user: { uid: 'user-session-merge' } });

    await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalled());

    const rankedQuestCacheWrite = AsyncStorage.setItem.mock.calls.find(
      ([key]) => key === 'ranked_quests_cache_user-session-merge'
    );
    expect(rankedQuestCacheWrite).toBeTruthy();

    const persistedPayload = JSON.parse(rankedQuestCacheWrite[1]);
    expect(persistedPayload.challenges.map((challenge) => challenge.pinId)).toEqual([
      'fresh-top',
      'cached-quest-1',
      'cached-quest-2',
      'cached-quest-3',
      'cached-quest-4',
    ]);
  });
});
