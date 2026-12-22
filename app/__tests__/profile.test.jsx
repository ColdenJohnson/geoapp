/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import { fetchUserGalleryPage, fetchUserTopPhotos } from '@/lib/api';
import { fetchActivity } from '@/lib/activity';
import { setProfileUnread } from '@/lib/tabBadges';
import ProfileScreen from '@/app/(tabs)/profile';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({}),
    APP_TUTORIAL_STEPS: { PROFILE_EDIT: 'profile_edit' },
  };
});
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return { useFocusEffect: (callback) => { React.useEffect(() => callback(), [callback]); } };
});
jest.mock('@/lib/apiClient', () => ({ apiGet: jest.fn(), apiPost: jest.fn(), PUBLIC_WEB_URL: 'https://web.test' }));
jest.mock('@/lib/api', () => ({ fetchUserGalleryPage: jest.fn(), fetchUserTopPhotos: jest.fn() }));
jest.mock('@/lib/activity', () => ({ ...jest.requireActual('@/lib/activity'), fetchActivity: jest.fn() }));
const { router } = require('expo-router');

const photo = (id) => ({ _id: id, pin_id: `pin-${id}`, file_url: `https://img/${id}.jpg`, thumb_url: `https://img/${id}_t.jpg` });
const reaction = { id: 'reaction:1', type: 'reaction', emoji: '🦆', actor: { uid: 'u1', display_name: 'Ava' }, photo: { id: 'p1', thumb_url: 'https://img/p1.jpg' }, pin: { id: 'q1', prompt: 'Blue' }, created_at: new Date().toISOString() };

async function renderProfile({ incoming = [] } = {}) {
  const value = {
    user: { uid: 'me' },
    profile: { display_name: 'Me Myself', handle: 'me', bio: '' },
    friendRequests: { incoming, outgoing: [] },
    stats: { photo_count: 4, friend_count: 9, current_streak: 3, earned_achievements: [{ id: 'photos_1' }] },
    achievementCatalog: [{ id: 'photos_1', label: 'First Photo', icon: 'camera-alt', metric: 'photo_count', threshold: 1 }],
    refreshStats: jest.fn(async () => null),
    isAppTutorialStepVisible: () => false,
    advanceAppTutorial: jest.fn(),
  };
  const utils = render(<AuthContext.Provider value={value}><ProfileScreen /></AuthContext.Provider>);
  await act(async () => {});
  await act(async () => {});
  return utils;
}

describe('ProfileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setProfileUnread(false);
    fetchUserTopPhotos.mockResolvedValue([photo('t1')]);
    fetchUserGalleryPage.mockResolvedValue({ photos: [photo('g1'), photo('t1')], nextCursor: null, hidden: null });
    fetchActivity.mockResolvedValue({ items: [reaction], nextCursor: null });
    require('@/lib/navigation').resetNavigationLock();
  });

  it('shows the header, requests row, activity summary, achievements and the gallery as friends see it', async () => {
    const { getByText, getByTestId } = await renderProfile({ incoming: [{ uid: 'x' }, { uid: 'y' }] });
    expect(getByText('Me Myself')).toBeTruthy();
    expect(getByText('@me')).toBeTruthy();
    expect(getByText('2')).toBeTruthy(); // request count
    expect(getByTestId('activity-reaction:1')).toBeTruthy();
    expect(getByTestId('achievements-row')).toBeTruthy();
    expect(getByTestId('top-photo-t1')).toBeTruthy();
    expect(getByTestId('grid-photo-g1')).toBeTruthy();
    expect(fetchUserTopPhotos).toHaveBeenCalledWith('me', { limit: 6 });
  });

  it('routes the bell, see-all, requests row and edit button', async () => {
    const { getByTestId } = await renderProfile();
    fireEvent.press(getByTestId('profile-activity-button'));
    expect(router.push).toHaveBeenLastCalledWith('/activity');
    fireEvent.press(getByTestId('activity-see-all'));
    expect(router.push).toHaveBeenLastCalledWith('/activity');
    fireEvent.press(getByTestId('profile-friends-button'));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/friends', params: { section: 'requests' } });
    fireEvent.press(getByTestId('profile-edit-button'));
    expect(router.push).toHaveBeenLastCalledWith('/edit_profile');
  });

  it('shows the unread dot on the bell', async () => {
    const { queryAllByTestId } = await renderProfile();
    const before = queryAllByTestId('unread-dot').length;
    await act(async () => { setProfileUnread(true); });
    expect(queryAllByTestId('unread-dot').length).toBe(before + 1);
  });
});
