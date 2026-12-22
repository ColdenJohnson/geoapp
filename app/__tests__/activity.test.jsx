/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import { acceptFriendRequest, rejectFriendRequest } from '@/lib/api';
import { fetchActivity, markActivitySeen } from '@/lib/activity';
import ActivityScreen from '@/app/activity';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({}) };
});
jest.mock('@/lib/apiClient', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));
jest.mock('@/lib/api', () => ({ acceptFriendRequest: jest.fn(), rejectFriendRequest: jest.fn() }));
jest.mock('@/lib/activity', () => ({
  ...jest.requireActual('@/lib/activity'),
  fetchActivity: jest.fn(),
  markActivitySeen: jest.fn(),
  setPendingFriendRequests: jest.fn(),
}));
const { router } = require('expo-router');

const actor = { uid: 'u1', handle: 'ava', display_name: 'Ava', avatar: null };
const at = new Date().toISOString();
const item = (id, type, extra = {}) => ({
  id, type, actor, created_at: at,
  photo: { id: `p-${id}`, thumb_url: `https://img/${id}.jpg` }, pin: { id: 'q1', prompt: 'Something blue' }, emoji: null, text: null,
  ...extra,
});

function renderScreen(value = {}) {
  return render(
    <AuthContext.Provider value={{ refreshFriends: jest.fn(async () => null), applyUploadResult: jest.fn(), ...value }}>
      <ActivityScreen />
    </AuthContext.Provider>
  );
}

describe('ActivityScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    require('@/lib/navigation').resetNavigationLock();
  });

  it('marks activity seen on open and lists items', async () => {
    fetchActivity.mockResolvedValue({ items: [item('reaction:1', 'reaction', { emoji: '🦆' })], nextCursor: null });
    const { findByTestId } = renderScreen();
    expect(await findByTestId('activity-reaction:1')).toBeTruthy();
    expect(markActivitySeen).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state', async () => {
    fetchActivity.mockResolvedValue({ items: [], nextCursor: null });
    const { findByTestId } = renderScreen();
    expect(await findByTestId('activity-empty')).toBeTruthy();
  });

  it('opens the photo when an item is tapped', async () => {
    fetchActivity.mockResolvedValue({ items: [item('comment:1', 'comment', { text: 'hi' })], nextCursor: null });
    const { findByTestId } = renderScreen();
    fireEvent.press(await findByTestId('activity-comment:1'));
    expect(router.push).toHaveBeenLastCalledWith(expect.objectContaining({ params: { pinId: 'q1', photoId: 'p-comment:1', instant: '1' } }));
  });

  it('paginates with the cursor and drops duplicates', async () => {
    fetchActivity
      .mockResolvedValueOnce({ items: [item('reaction:1', 'reaction')], nextCursor: 'c2' })
      .mockResolvedValueOnce({ items: [item('reaction:1', 'reaction'), item('reaction:2', 'reaction')], nextCursor: null });
    const { findByTestId, getByTestId, UNSAFE_getByType } = renderScreen();
    await findByTestId('activity-reaction:1');
    const { FlatList } = require('react-native');
    await act(async () => { UNSAFE_getByType(FlatList).props.onEndReached(); });
    expect(fetchActivity).toHaveBeenLastCalledWith({ cursor: 'c2' });
    await waitFor(() => expect(getByTestId('activity-reaction:2')).toBeTruthy());
    expect(UNSAFE_getByType(FlatList).props.data).toHaveLength(2);
  });

  it('accepts and declines friend requests inline', async () => {
    fetchActivity.mockResolvedValue({
      items: [item('fr:1', 'friend_request', { photo: null, pin: null }), item('fr:2', 'friend_request', { photo: null, pin: null })],
      nextCursor: null,
    });
    acceptFriendRequest.mockResolvedValue({ success: true });
    rejectFriendRequest.mockResolvedValue({ success: true });
    const refreshFriends = jest.fn(async () => null);
    const { findByTestId } = renderScreen({ refreshFriends });
    fireEvent.press(await findByTestId('activity-accept-fr:1'));
    expect(await findByTestId('activity-resolved-fr:1')).toHaveTextContent('Friends');
    expect(acceptFriendRequest).toHaveBeenCalledWith('u1');
    fireEvent.press(await findByTestId('activity-decline-fr:2'));
    expect(await findByTestId('activity-resolved-fr:2')).toHaveTextContent('Declined');
    expect(rejectFriendRequest).toHaveBeenCalledWith('u1');
    expect(refreshFriends).toHaveBeenCalledWith({ force: true });
  });
});
