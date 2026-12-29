/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchUserGalleryPage, fetchUserTopPhotos, fetchUsersByUID } from '@/lib/api';
import PublicUserProfileScreen from '@/app/user_profile/[uid]';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({}) };
});

jest.mock('@/lib/activity', () => ({ refreshActivityUnread: jest.fn() }));
jest.mock('@/lib/api', () => ({
  acceptFriendRequest: jest.fn(),
  fetchUserStats: jest.fn(async () => ({ photo_count: 3 })),
  fetchUserTopPhotos: jest.fn(),
  fetchUsersByUID: jest.fn(),
  fetchUserGalleryPage: jest.fn(),
  removeFriend: jest.fn(),
  requestFriend: jest.fn(),
  sendQuestChallenge: jest.fn(),
}));
const { useLocalSearchParams } = require('expo-router');

const photo = (id) => ({ _id: id, pin_id: `pin-${id}`, file_url: `https://img/${id}.jpg`, thumb_url: `https://img/${id}_t.jpg` });

async function renderProfile({ friends = [], incoming = [], refreshFriendRequests = jest.fn(async () => null), profile = { uid: 'them', handle: 'them', display_name: 'Them' } } = {}) {
  fetchUsersByUID.mockResolvedValue(profile);
  const value = {
    user: { uid: 'me' },
    friends,
    friendsLoading: false,
    friendRequests: { incoming, outgoing: [] },
    refreshFriendRequests,
    achievementCatalog: [],
    refreshFriends: jest.fn(async () => null),
    applyUploadResult: jest.fn(),
  };
  const utils = render(
    <AuthContext.Provider value={value}>
      <PublicUserProfileScreen />
    </AuthContext.Provider>
  );
  await act(async () => {});
  await act(async () => {});
  return utils;
}

describe('PublicUserProfileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.__store.clear();
    useLocalSearchParams.mockReturnValue({ uid: 'them' });
    fetchUserTopPhotos.mockResolvedValue([photo('t1'), photo('t2')]);
  });

  afterAll(() => {
    useLocalSearchParams.mockReturnValue({});
  });

  it('opened from a friend request: checks for the request, and accepting it updates the Profile dot', async () => {
    const { acceptFriendRequest } = require('@/lib/api');
    const { refreshActivityUnread } = require('@/lib/activity');
    acceptFriendRequest.mockResolvedValue({ success: true });
    const refreshFriendRequests = jest.fn(async () => null);
    const screen = await renderProfile({ incoming: [{ uid: 'them' }], refreshFriendRequests });
    expect(refreshFriendRequests).toHaveBeenCalledWith({ force: true });
    await act(async () => { fireEvent.press(screen.getByText('Accept')); });
    expect(acceptFriendRequest).toHaveBeenCalledWith('them');
    expect(refreshActivityUnread).toHaveBeenCalledWith({ force: true });
  });

  it('shows top photos to non-friends without requesting the gallery or a challenge button', async () => {
    const { getByTestId, queryByTestId } = await renderProfile();
    expect(fetchUserTopPhotos).toHaveBeenCalledWith('them', { limit: 6 });
    expect(getByTestId('top-photo-t1')).toBeTruthy();
    expect(fetchUserGalleryPage).not.toHaveBeenCalled();
    expect(queryByTestId('profile-challenge-button')).toBeNull();
  });

  it('shows the full gallery for friends', async () => {
    fetchUserGalleryPage.mockResolvedValue({ photos: [photo('g1'), photo('g2')], nextCursor: null, hidden: null });
    const { findByTestId } = await renderProfile({ friends: [{ uid: 'them' }] });
    expect(await findByTestId('grid-photo-g1')).toBeTruthy();
    expect(fetchUserGalleryPage).toHaveBeenCalledWith('them', expect.objectContaining({ limit: expect.any(Number) }));
  });

  it('handles a hidden gallery (403) quietly with just a lock', async () => {
    fetchUserGalleryPage.mockResolvedValue({ photos: [], nextCursor: null, hidden: 'gallery_hidden' });
    const { findByTestId, queryByText } = await renderProfile({ friends: [{ uid: 'them' }] });
    expect(await findByTestId('gallery-hidden')).toBeTruthy();
    expect(queryByText(/hidden|forbidden|error/i)).toBeNull();
  });

  it('opens the quest picker from the challenge button for friends', async () => {
    fetchUserGalleryPage.mockResolvedValue({ photos: [], nextCursor: null, hidden: null });
    const { getByTestId, findByTestId } = await renderProfile({ friends: [{ uid: 'them' }] });
    fireEvent.press(getByTestId('profile-challenge-button'));
    expect(await findByTestId('quest-picker-search')).toBeTruthy();
  });

  it('renders a cached profile before the network answers', async () => {
    AsyncStorage.__store.set('public_profile_cache_v1_them', JSON.stringify({
      profile: { uid: 'them', handle: 'cached_them', display_name: 'Cached' }, stats: null, topPhotos: [],
    }));
    fetchUsersByUID.mockReturnValue(new Promise(() => {}));
    const value = {
      user: { uid: 'me' }, friends: [], friendsLoading: false, friendRequests: { incoming: [], outgoing: [] },
      achievementCatalog: [], refreshFriends: jest.fn(), refreshFriendRequests: jest.fn(), applyUploadResult: jest.fn(),
    };
    const { findByText } = render(
      <AuthContext.Provider value={value}><PublicUserProfileScreen /></AuthContext.Provider>
    );
    expect(await findByText('Cached')).toBeTruthy();
  });
});
