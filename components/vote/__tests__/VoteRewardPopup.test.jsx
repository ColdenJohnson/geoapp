/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({ canvas: '#000', surface: '#111', scrim: '#000', text: '#fff', textMuted: '#aaa', accent: '#f00', accentTextOn: '#fff' }),
}));

jest.mock('@/lib/globalDuelQueue', () => ({
  hydrateGlobalDuelPool: jest.fn(() => Promise.resolve()),
  ensurePreloadedGlobalDuels: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/postUploadDuels', () => ({
  hydratePostUploadStash: jest.fn(() => Promise.resolve()),
  ensurePostUploadStash: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/lib/api', () => ({
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(() => Promise.resolve(true)),
}));

const api = require('@/lib/api');
const pool = require('@/lib/globalDuelQueue');
const postUpload = require('@/lib/postUploadDuels');
const VoteRewardPopup = require('../VoteRewardPopup').default;
const { showVoteReward } = require('../VoteRewardPopup');

const friend = (handle) => ({ uid: handle, handle, display_name: handle, photo_url: null });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('VoteRewardPopup', () => {
  it('warms the pool and shows unseen wallet rewards one at a time, marking each seen', async () => {
    api.fetchVoteWallet.mockResolvedValue({
      balance: 2,
      unseenRewards: [
        { id: 'w1', source: 'challenge_sender', amount: 1, friend: friend('ana') },
        { id: 'w2', source: 'challenge_sender', amount: 1, friend: friend('bo') },
      ],
    });
    const screen = render(<VoteRewardPopup uid="u1" />);
    expect(pool.hydrateGlobalDuelPool).toHaveBeenCalledWith('u1');
    expect(postUpload.hydratePostUploadStash).toHaveBeenCalledWith('u1');
    expect(screen.queryByTestId('vote-reward-popup')).toBeNull();

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(pool.ensurePreloadedGlobalDuels).toHaveBeenCalled();
    expect(postUpload.ensurePostUploadStash).toHaveBeenCalled();
    expect(screen.getByText('@ana completed your challenge')).toBeTruthy();
    expect(screen.getByText('+1 vote')).toBeTruthy();

    fireEvent.press(screen.getByTestId('vote-reward-popup'));
    expect(api.markVoteRewardsSeen).toHaveBeenCalledWith(['w1']);
    expect(screen.getByText('@bo completed your challenge')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(3000); // auto-dismiss
    });
    expect(api.markVoteRewardsSeen).toHaveBeenCalledWith(['w2']);
    expect(screen.queryByTestId('vote-reward-popup')).toBeNull();
    screen.unmount();
  });

  it('shows a challenge and a first photo from one upload as a single +2', () => {
    api.fetchVoteWallet.mockResolvedValue({ balance: 1, unseenRewards: [] });
    const screen = render(<VoteRewardPopup uid="u1" />);
    act(() => {
      showVoteReward([
        { id: 'both1', source: 'challenge_completed', amount: 1, pin_id: 'p9', friend: friend('di') },
        { id: 'both2', source: 'first_upload', amount: 1, pin_id: 'p9' },
      ]);
    });
    expect(screen.getByText('+2 votes')).toBeTruthy();
    expect(screen.getByText('Challenge from @di done\nFirst photo in this quest')).toBeTruthy();
    fireEvent.press(screen.getByTestId('vote-reward-popup'));
    expect(screen.queryByTestId('vote-reward-popup')).toBeNull();
    screen.unmount();
  });

  it('showVoteReward from an upload result pops immediately', () => {
    api.fetchVoteWallet.mockResolvedValue({ balance: 1, unseenRewards: [] });
    const screen = render(<VoteRewardPopup uid="u1" />);
    act(() => {
      showVoteReward([{ id: 'up1', source: 'challenge_completed', amount: 1, friend: friend('cy') }]);
    });
    expect(screen.getByText('Challenge from @cy done')).toBeTruthy();
    fireEvent.press(screen.getByTestId('vote-reward-popup'));
    expect(api.markVoteRewardsSeen).not.toHaveBeenCalled();
    screen.unmount();
  });

  it('shows the featured daily quest without touching the vote balance, and marks it seen its own way', () => {
    api.fetchVoteWallet.mockResolvedValue({ balance: 1, unseenRewards: [] });
    const onSeen = jest.fn();
    const screen = render(<VoteRewardPopup uid="u1" />);
    act(() => {
      showVoteReward({ id: 'daily_featured:c1', source: 'daily_featured', prompt: 'Best shadow', onSeen }, { markSeen: true });
    });
    expect(screen.getByText('Your daily quest was featured')).toBeTruthy();
    expect(screen.getByText('Best shadow')).toBeTruthy();
    expect(screen.queryByText(/vote/)).toBeNull();
    fireEvent.press(screen.getByTestId('vote-reward-popup'));
    expect(onSeen).toHaveBeenCalledTimes(1);
    expect(api.markVoteRewardsSeen).not.toHaveBeenCalled();
    screen.unmount();
  });
});
