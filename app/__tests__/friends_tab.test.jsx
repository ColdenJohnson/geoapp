/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { declineQuestChallenge, fetchFeed, reportFeedViews, requestFriend } from '@/lib/api';
import { getNotificationPermissionStatus } from '@/hooks/usePushNotifications';
import { feedCacheKey, hydrateFeed } from '@/lib/feedStore';
import { resetNavigationLock } from '@/lib/navigation';
import FriendsTabScreen from '@/app/(tabs)/friends_tab';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    removeItem: jest.fn(async (key) => { store.delete(key); }),
    __store: store,
  };
});

jest.mock('expo-image', () => {
  const { Image } = require('react-native');
  Image.prefetch = jest.fn(() => Promise.resolve(true));
  return { Image };
});

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({}),
  };
});

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (callback) => { React.useEffect(() => callback(), [callback]); } };
});

jest.mock('@/hooks/usePushNotifications', () => ({
  ensurePushRegistration: jest.fn(async () => 'token'),
  getNotificationPermissionStatus: jest.fn(async () => 'granted'),
  requestNotificationPermission: jest.fn(async () => 'granted'),
}));

jest.mock('@/lib/api', () => ({
  fetchReactionUnlocks: jest.fn(async () => null),
  fetchFeed: jest.fn(),
  reportFeedViews: jest.fn(async () => {}),
  declineQuestChallenge: jest.fn(async () => ({ success: true })),
  dismissFriendSuggestion: jest.fn(async () => ({ success: true })),
  requestFriend: jest.fn(async () => ({ success: true })),
}));
const { router } = require('expo-router');

const photoItem = (id, overrides = {}) => ({
  id,
  type: 'photo',
  source: 'friend',
  actor: { uid: `u-${id}`, handle: `ana_${id}`, display_name: 'Ana', photo_url: null },
  pin_id: `pin-${id}`,
  prompt: `Prompt ${id}`,
  photo: { _id: `photo-${id}`, file_url: `https://img/${id}.jpg`, thumb_url: `https://img/${id}_t.jpg` },
  comment_text: null,
  created_at: new Date().toISOString(),
  ...overrides,
});

const emptyPage = { items: [], nextCursor: null, pendingChallenges: [], suggestions: [] };

function renderScreen(overrides = {}) {
  const value = {
    user: { uid: 'me' },
    friendRequests: { incoming: [], outgoing: [] },
    refreshFriendRequests: jest.fn(async () => null),
    markFriendActivitySeen: jest.fn(),
    ...overrides,
  };
  return render(
    <AuthContext.Provider value={value}>
      <FriendsTabScreen />
    </AuthContext.Provider>
  );
}

async function renderSettled(overrides) {
  const result = renderScreen(overrides);
  await act(async () => {});
  return result;
}

describe('FriendsTabScreen (feed)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetNavigationLock();
    AsyncStorage.__store.clear();
    await hydrateFeed(null);
  });

  it('renders the cached feed immediately while the refresh is still in flight', async () => {
    AsyncStorage.__store.set(feedCacheKey('me'), JSON.stringify({ ...emptyPage, items: [photoItem('a')] }));
    fetchFeed.mockReturnValue(new Promise(() => {}));
    await act(async () => { await hydrateFeed('me'); });

    const { getByTestId, getByText, queryByTestId } = await renderSettled();

    expect(getByTestId('feed-card-a')).toBeTruthy();
    expect(getByText('Prompt a')).toBeTruthy();
    expect(queryByTestId('feed-skeleton')).toBeNull();
    expect(fetchFeed).toHaveBeenCalled();
  });

  it('never shows a count, "0" or the empty state while the first load is in flight', async () => {
    let resolveFetch;
    fetchFeed.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));
    await act(async () => { await hydrateFeed('me'); });

    const { getByTestId, queryByTestId, queryByText } = await renderSettled();

    expect(getByTestId('feed-skeleton')).toBeTruthy();
    expect(queryByTestId('feed-empty')).toBeNull();
    expect(queryByText('0')).toBeNull();

    await act(async () => { resolveFetch(emptyPage); });
    await waitFor(() => expect(getByTestId('feed-empty')).toBeTruthy());
    expect(queryByText('0')).toBeNull();
  });

  it('shows a retry instead of an endless skeleton when the first load fails with no cache', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    fetchFeed.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { await hydrateFeed('me'); });

    const { getByTestId, queryByTestId } = await renderSettled();
    await waitFor(() => expect(getByTestId('feed-error')).toBeTruthy());
    expect(queryByTestId('feed-skeleton')).toBeNull();

    fetchFeed.mockResolvedValueOnce({ ...emptyPage, items: [photoItem('a')] });
    await act(async () => { fireEvent.press(getByTestId('feed-error')); });
    await waitFor(() => expect(getByTestId('feed-card-a')).toBeTruthy());
    console.warn.mockRestore();
  });

  it('opens a photo item instantly with its quest beneath', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('a')] });
    await act(async () => { await hydrateFeed('me'); });
    const { findByTestId } = await renderSettled();

    fireEvent.press(await findByTestId('feed-photo-a'));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(2));

    expect(router.push).toHaveBeenNthCalledWith(1, expect.objectContaining({ pathname: '/view_photochallenge' }));
    expect(router.push).toHaveBeenNthCalledWith(2, {
      pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
      params: { pinId: 'pin-a', photoId: 'photo-a', instant: '1' },
    });
  });

  it('opens just the quest from the quest chip', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('a')] });
    await act(async () => { await hydrateFeed('me'); });
    const { findByText } = await renderSettled();

    fireEvent.press(await findByText('Prompt a'));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/view_photochallenge' }));
  });

  it('opens just the quest for items without a photo', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('q', { type: 'quest_created', photo: null })] });
    await act(async () => { await hydrateFeed('me'); });
    const { findByText } = await renderSettled();

    fireEvent.press(await findByText('Prompt q'));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/view_photochallenge' }));
  });

  it('labels global items with a source badge', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('t', { source: 'trending' }), photoItem('s', { source: 'same_quest' })] });
    await act(async () => { await hydrateFeed('me'); });
    const { findByText } = await renderSettled();
    expect(await findByText(/Trending/)).toBeTruthy();
    expect(await findByText(/Same quest/)).toBeTruthy();
  });

  it('shows pending challenges with capture and decline actions', async () => {
    fetchFeed.mockResolvedValue({
      ...emptyPage,
      pendingChallenges: [{
        id: 'ch1', pin_id: 'pin-9', prompt: 'Find a red door',
        sender: { uid: 'f1', handle: 'bo' }, created_at: new Date().toISOString(),
        cover_photo: { file_url: 'https://img/c.jpg', thumb_url: null },
      }],
    });
    await act(async () => { await hydrateFeed('me'); });
    const { findByTestId, getByLabelText, queryByTestId } = await renderSettled();

    fireEvent.press(await findByTestId('pending-challenge-sender-ch1'));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/user_profile/[uid]', params: { uid: 'f1' } });

    fireEvent.press(await findByTestId('pending-challenge-capture-ch1'));
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({
      pathname: '/upload',
      params: expect.objectContaining({ pinId: 'pin-9', prompt: 'Find a red door' }),
    }));

    fireEvent.press(getByLabelText('Decline challenge'));
    expect(declineQuestChallenge).toHaveBeenCalledWith('ch1');
    expect(queryByTestId('pending-challenge-ch1')).toBeNull();
  });

  it('keeps friend suggestions in the feed and sends a request', async () => {
    fetchFeed.mockResolvedValue({
      ...emptyPage,
      items: [photoItem('a')],
      suggestions: [{ uid: 's1', handle: 'cat', mutual_count: 2 }],
    });
    await act(async () => { await hydrateFeed('me'); });
    const { findByTestId } = await renderSettled();

    fireEvent.press(await findByTestId('suggestion-add-s1'));
    await waitFor(() => expect(requestFriend).toHaveBeenCalledWith({ target_uid: 's1' }));
  });

  it('badges incoming requests on the hub button and opens the hub', async () => {
    fetchFeed.mockResolvedValue(emptyPage);
    await act(async () => { await hydrateFeed('me'); });
    const { getByTestId } = await renderSettled({ friendRequests: { incoming: [{ uid: 'x' }, { uid: 'y' }], outgoing: [] } });

    expect(getByTestId('unread-dot')).toBeTruthy();
    fireEvent.press(getByTestId('open-friends-hub'));
    expect(router.push).toHaveBeenCalledWith('/friends');
  });

  it('marks activity seen on focus, and never asks for notifications (the onboarding does)', async () => {
    getNotificationPermissionStatus.mockResolvedValueOnce('undetermined');
    fetchFeed.mockResolvedValue(emptyPage);
    await act(async () => { await hydrateFeed('me'); });
    const markFriendActivitySeen = jest.fn();
    const { queryByTestId } = await renderSettled({ markFriendActivitySeen });

    expect(markFriendActivitySeen).toHaveBeenCalled();
    expect(queryByTestId('notifications-consent-overlay')).toBeNull();
  });

  it('ends with "That\'s everything for now", only when there is no next page', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('a')], nextCursor: 'c1' });
    await act(async () => { await hydrateFeed('me'); });
    const { queryByTestId, UNSAFE_getByType } = await renderSettled();
    expect(queryByTestId('feed-end')).toBeNull();

    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('b')] });
    const list = UNSAFE_getByType(FlatList);
    await act(async () => { list.props.onScrollBeginDrag(); list.props.onEndReached(); });
    expect(queryByTestId('feed-end')).toBeTruthy();
  });

  it('shows the all-caught-up line, switches what is below it and back, and offers older posts again at the end', async () => {
    const line = { id: 'caught_up', type: 'caught_up', older_cursor: 'old', suggested_cursor: 'sug' };
    const pages = {
      first: { ...emptyPage, items: [photoItem('new'), line, photoItem('s1')] },
      old: { ...emptyPage, items: [photoItem('o1')] },
      sug: { ...emptyPage, items: [photoItem('s1')] },
    };
    fetchFeed.mockImplementation(async ({ cursor } = {}) => pages[cursor || 'first']);
    await act(async () => { await hydrateFeed('me'); });
    const { findByText, getByText, getByTestId, queryByText, queryByTestId, UNSAFE_getByType } = await renderSettled();
    const rowIds = () => UNSAFE_getByType(FlatList).props.data.map((row) => row.item?.id); // the test list only draws the first 3
    expect(await findByText("You're all caught up on friends' posts")).toBeTruthy();
    expect(getByText('Suggested')).toBeTruthy();
    expect(getByText("That's everything for now")).toBeTruthy();

    await act(async () => { fireEvent.press(getByTestId('feed-line-button')); });
    expect(getByText('Show suggested only')).toBeTruthy();
    expect(queryByText('Suggested')).toBeNull();
    expect(getByTestId('feed-card-o1')).toBeTruthy();
    expect(queryByTestId('feed-card-s1')).toBeNull();
    expect(queryByTestId('feed-end-older')).toBeNull();

    await act(async () => { fireEvent.press(getByTestId('feed-line-button')); });
    expect(getByTestId('feed-card-s1')).toBeTruthy();

    await act(async () => { fireEvent.press(getByTestId('feed-end-older')); });
    expect(rowIds()).toEqual(['new', 'caught_up', 's1', 'older_start', 'o1']); // suggestions stay; older posts go below
    expect(queryByTestId('feed-end-older')).toBeNull();
  });

  it('has no older-posts button without older posts', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [{ id: 'caught_up', type: 'caught_up', older_cursor: null, suggested_cursor: 'sug' }, photoItem('s1')] });
    await act(async () => { await hydrateFeed('me'); });
    const { findByTestId, queryByTestId } = await renderSettled();
    expect(await findByTestId('feed-line')).toBeTruthy();
    expect(queryByTestId('feed-line-button')).toBeNull();
    expect(queryByTestId('feed-end-older')).toBeNull();
  });

  it('reports a card after a second half on screen, not on load', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('a'), photoItem('b')] });
    await act(async () => { await hydrateFeed('me'); });
    const { UNSAFE_getByType } = await renderSettled();
    const seen = UNSAFE_getByType(FlatList).props.viewabilityConfigCallbackPairs
      .find((pair) => pair.viewabilityConfig.itemVisiblePercentThreshold === 50);
    jest.useFakeTimers();
    try {
      seen.onViewableItemsChanged({ viewableItems: [{ item: { key: 'item-a', item: photoItem('a') } }, { item: { key: 'suggestions' } }] });
      jest.advanceTimersByTime(900);
      expect(reportFeedViews).not.toHaveBeenCalled();
      jest.advanceTimersByTime(100 + 3000);
      expect(reportFeedViews).toHaveBeenCalledWith(['a']);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a locked daily card opens the submit camera for that quest', async () => {
    fetchFeed.mockResolvedValue({
      ...emptyPage,
      items: [photoItem('d', { type: 'daily_locked', photo: null, pin_id: null, daily: { challenge_id: 'dc1', place: null } })],
    });
    await act(async () => { await hydrateFeed('me'); });
    const { findByTestId } = await renderSettled();
    fireEvent.press(await findByTestId('feed-daily-locked'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/daily_prompt_submit', params: { challengeId: 'dc1', prompt: 'Prompt d' } });
  });

  it('an unpublished daily photo opens on its own, and its quest is the Daily tab', async () => {
    fetchFeed.mockResolvedValue({
      ...emptyPage,
      items: [photoItem('d', { type: 'daily', daily: { challenge_id: 'pin-d', place: null }, photo: { _id: 's1', file_url: 'https://img/d.jpg', daily_unpublished: true } })],
    });
    await act(async () => { await hydrateFeed('me'); });
    const { getByTestId } = await renderSettled();
    router.push.mockClear();
    fireEvent.press(getByTestId('feed-prompt'));
    expect(router.push.mock.calls).toEqual([[{ pathname: '/(tabs)/active_challenges', params: { scope: 'daily' } }]]);
    router.push.mockClear();
    fireEvent.press(getByTestId('feed-photo-d'));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(router.push.mock.calls.map(([route]) => route.pathname)).toEqual(['/view_photochallenge/[pinId]/view_photo/[photoId]']);
    expect(router.push.mock.calls[0][0].params).toMatchObject({ pinId: 'pin-d', photoId: 's1' });
  });

  it('coming back halfway down keeps your place; at the top it refreshes', async () => {
    fetchFeed.mockResolvedValue({ ...emptyPage, items: [photoItem('a')] });
    await act(async () => { await hydrateFeed('me'); });
    const first = await renderSettled();
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000);
    fetchFeed.mockClear();
    const scroll = (y) => first.UNSAFE_getByType(FlatList).props.onScroll({ nativeEvent: { contentOffset: { y } } });
    const refocus = () => act(async () => {
      first.rerender(
        <AuthContext.Provider value={{ user: { uid: 'me' }, refreshFriendRequests: jest.fn(), markFriendActivitySeen: jest.fn() }}>
          <FriendsTabScreen />
        </AuthContext.Provider>
      );
    });
    scroll(2000);
    await refocus();
    expect(fetchFeed).not.toHaveBeenCalled();
    scroll(0);
    await refocus();
    expect(fetchFeed).toHaveBeenCalledTimes(1);

    // After a long break it starts over, wherever you were.
    clock.mockReturnValue(now + 60 * 60 * 1000);
    scroll(2000);
    await refocus();
    expect(fetchFeed).toHaveBeenCalledTimes(2);
    clock.mockRestore();
  });
});
