/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
}));

jest.mock('@/lib/api', () => ({
  sendQuestChallenge: jest.fn(),
}));

const mockFriends = Array.from({ length: 12 }, (_, i) => ({
  uid: `f${i}`,
  handle: `user${i}`,
  display_name: `Friend ${i}`,
  accepted_at: new Date(2026, 0, i + 1).toISOString(),
}));
mockFriends.push({ uid: 'zed', handle: 'zedhandle', display_name: 'Zora Quinn', accepted_at: null });

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({ friends: mockFriends }) };
});

jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));

const { sendQuestChallenge } = require('@/lib/api');
const { showGlobalToast } = require('@/lib/globalToast');
const { default: FriendPickerSheet, rankFriendsForPicker } = require('../FriendPickerSheet');

describe('rankFriendsForPicker', () => {
  it('limits empty query to recent recipients then newest friends', () => {
    const rows = rankFriendsForPicker(mockFriends, '', ['f2', 'zed']);
    expect(rows).toHaveLength(8);
    expect(rows.slice(0, 4).map((f) => f.uid)).toEqual(['f2', 'zed', 'f11', 'f10']);
  });

  it('matches handle or display name, prefix first, ignoring @ and case', () => {
    expect(rankFriendsForPicker(mockFriends, '@ZED').map((f) => f.uid)).toEqual(['zed']);
    expect(rankFriendsForPicker(mockFriends, 'quinn').map((f) => f.uid)).toEqual(['zed']);
    expect(rankFriendsForPicker(mockFriends, 'user1').map((f) => f.uid)).toEqual(['f1', 'f10', 'f11']);
  });
});

describe('FriendPickerSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of Object.keys(mockStore)) delete mockStore[key];
  });

  it('shows a limited list, filters by search and shows the reward hint', async () => {
    const screen = render(<FriendPickerSheet visible pinId="pin-1" prompt="Find a red door" onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId('friend-picker-row-f11')).toBeTruthy());
    expect(screen.queryAllByTestId(/friend-picker-row-/)).toHaveLength(8);
    expect(screen.getByText('+1 vote for you both when they complete it')).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('friend-picker-search'), 'zora');
    expect(screen.queryAllByTestId(/friend-picker-row-/)).toHaveLength(1);
    expect(screen.getByTestId('friend-picker-row-zed')).toBeTruthy();
  });

  it('marks a friend as sent and persists the marker per pin', async () => {
    sendQuestChallenge.mockResolvedValue({ success: true });
    const onSent = jest.fn();
    const screen = render(<FriendPickerSheet visible pinId="pin-1" onClose={jest.fn()} onSent={onSent} />);
    await waitFor(() => expect(screen.getByTestId('friend-picker-row-f11')).toBeTruthy());

    fireEvent.press(screen.getByTestId('friend-picker-row-f11'));
    await waitFor(() => expect(screen.getByTestId('friend-picker-sent-f11')).toBeTruthy());
    expect(sendQuestChallenge).toHaveBeenCalledWith('pin-1', 'f11');
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ uid: 'f11' }));
    await waitFor(() => expect(JSON.parse(mockStore['challenge_sent_pin-1'])).toEqual(['f11']));

    // Re-opening restores the sent state from storage and does not resend.
    screen.unmount();
    const again = render(<FriendPickerSheet visible pinId="pin-1" onClose={jest.fn()} />);
    await waitFor(() => expect(again.getByTestId('friend-picker-sent-f11')).toBeTruthy());
    fireEvent.press(again.getByTestId('friend-picker-row-f11'));
    expect(sendQuestChallenge).toHaveBeenCalledTimes(1);
  });

  it('treats 409 already_sent as sent without calling onSent', async () => {
    sendQuestChallenge.mockResolvedValue({ success: false, code: 'already_sent' });
    const onSent = jest.fn();
    const screen = render(<FriendPickerSheet visible pinId="pin-2" onClose={jest.fn()} onSent={onSent} />);
    await waitFor(() => expect(screen.getByTestId('friend-picker-row-f10')).toBeTruthy());

    fireEvent.press(screen.getByTestId('friend-picker-row-f10'));
    await waitFor(() => expect(screen.getByTestId('friend-picker-sent-f10')).toBeTruthy());
    expect(onSent).not.toHaveBeenCalled();
  });

  it('does not retry a server refusal and ignores a same-frame double tap', async () => {
    sendQuestChallenge.mockResolvedValue({ success: false, code: null, network: false, error: 'nope' });
    const screen = render(<FriendPickerSheet visible pinId="pin-4" onClose={jest.fn()} />);
    await waitFor(() => expect(screen.getByTestId('friend-picker-row-f9')).toBeTruthy());

    const row = screen.getByTestId('friend-picker-row-f9');
    fireEvent.press(row);
    fireEvent.press(row);
    await waitFor(() => expect(showGlobalToast).toHaveBeenCalled());
    expect(sendQuestChallenge).toHaveBeenCalledTimes(1);
  });

  it('checks instantly, retries network failures, then reverts and toasts', async () => {
    jest.useFakeTimers();
    try {
      sendQuestChallenge.mockResolvedValue({ success: false, network: true, error: 'offline' });
      const screen = render(<FriendPickerSheet visible pinId="pin-3" onClose={jest.fn()} />);
      await waitFor(() => expect(screen.getByTestId('friend-picker-row-f9')).toBeTruthy());

      fireEvent.press(screen.getByTestId('friend-picker-row-f9'));
      expect(screen.getByTestId('friend-picker-sent-f9')).toBeTruthy();
      await act(async () => { await jest.advanceTimersByTimeAsync(10000); });
      expect(sendQuestChallenge).toHaveBeenCalledTimes(3);
      expect(screen.queryByTestId('friend-picker-sent-f9')).toBeNull();
      expect(showGlobalToast).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
