/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockStore = new Map();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn((k) => Promise.resolve(mockStore.has(k) ? mockStore.get(k) : null)),
  setItem: jest.fn((k, v) => {
    mockStore.set(k, v);
    return Promise.resolve();
  }),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-image', () => {
  const { Image } = require('react-native');
  Image.prefetch = jest.fn(() => Promise.resolve(true));
  return { Image };
});

jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useFocusEffect: (callback) => {
      React.useEffect(() => callback(), [callback]);
    },
    useIsFocused: () => true,
  };
});

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({
    surface: '#111', bg: '#000', border: '#222', text: '#fff', textMuted: '#aaa', primary: '#f00', primaryTextOn: '#fff',
  }),
}));

// Deck stand-in: one button per photo so a "swipe" is a press.
jest.mock('@/components/vote/DuelDeck', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');
  return function MockDuelDeck({ pair, onVote }) {
    return (
      <View testID="duel-deck">
        {pair.map((photo, i) => (
          <Pressable key={photo._id} testID={`pick-${photo._id}`} onPress={() => onVote(i, pair)}>
            <Text>{photo._id}</Text>
          </Pressable>
        ))}
      </View>
    );
  };
});

jest.mock('@/lib/api', () => ({
  fetchGlobalDuelPool: jest.fn(),
  fetchPostUploadDuels: jest.fn(),
  refreshGlobalDuelToken: jest.fn(),
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(),
  voteGlobalDuel: jest.fn(),
  isTokenFresh: (exp) => Date.parse(exp) - Date.now() > 15000,
}));

const api = require('@/lib/api');
const { router } = require('expo-router');
const poolModule = require('@/lib/globalDuelQueue');
const walletModule = require('@/lib/voteWallet');
const GlobalVoteScreen = require('../(tabs)/vote').default;

// Pending network calls, settled after each test so single-flight promises don't leak across tests.
const pending = [];
function hang(value) {
  return new Promise((resolve) => pending.push(() => resolve(value)));
}

const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString();
const pair = (a, b) => ({
  photos: [
    { _id: a, file_url: `f/${a}`, message: 'Best sunset', global_elo: 1010 },
    { _id: b, file_url: `f/${b}`, message: 'Best sunset' },
  ],
  photoIds: [a, b],
  pairKey: [a, b].sort().join(':'),
  voteToken: `tok-${a}${b}`,
  expiresAt: inDays(7),
  kind: 'global',
});

let uidCounter = 0;
async function seed({ pool = [], balance, ...wallet } = {}) {
  uidCounter += 1;
  const uid = `u${uidCounter}`;
  mockStore.set(`global_duel_pool_v2:${uid}`, JSON.stringify({ pool, stash: [], consumed: [] }));
  if (balance !== undefined) mockStore.set(`vote_wallet_v1:${uid}`, JSON.stringify({ balance, ...wallet }));
  await poolModule.hydrateGlobalDuelPool(uid);
  await walletModule.hydrateVoteWallet(uid);
}

beforeEach(() => {
  jest.clearAllMocks();
  api.fetchGlobalDuelPool.mockResolvedValue({ items: [], balance: null });
  api.fetchVoteWallet.mockImplementation(() => hang({ balance: null, unseenRewards: [] }));
});

afterEach(async () => {
  await act(async () => {
    pending.splice(0).forEach((settle) => settle());
  });
});

describe('vote tab', () => {
  it('renders the first persisted pair instantly with only the votes left above it', async () => {
    api.fetchGlobalDuelPool.mockImplementation(() => hang({ items: [], balance: null }));
    await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 5 });
    const screen = render(<GlobalVoteScreen />);
    expect(screen.getByTestId('duel-deck')).toBeTruthy();
    expect(screen.getByTestId('pick-a')).toBeTruthy();
    expect(screen.getByText('5 votes left')).toBeTruthy();
    expect(screen.queryAllByText(/\d/)).toHaveLength(1);
    expect(screen.queryByText(/doom/i)).toBeNull();
  });

  it('shows the first pair as soon as a background refill delivers one', async () => {
    let resolveFetch;
    api.fetchGlobalDuelPool.mockReturnValue(new Promise((r) => { resolveFetch = r; }));
    await seed({ pool: [] });
    const screen = render(<GlobalVoteScreen />);
    expect(screen.queryByTestId('duel-deck')).toBeNull();
    await act(async () => {
      resolveFetch({ items: [pair('x', 'y')], balance: 3 });
    });
    expect(screen.getByTestId('pick-x')).toBeTruthy();
    expect(screen.getByText('3 votes left')).toBeTruthy();
  });

  it('does not loop refills when a refill comes back empty (offline / 500)', async () => {
    api.fetchGlobalDuelPool.mockResolvedValue({ items: [], balance: null });
    await seed({ pool: [] });
    const screen = render(<GlobalVoteScreen />);
    await act(async () => {
      for (let i = 0; i < 20; i += 1) await new Promise((r) => setImmediate(r));
    });
    expect(api.fetchGlobalDuelPool).toHaveBeenCalledTimes(1);
    // Manual retry still works.
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Retry'));
    });
    expect(api.fetchGlobalDuelPool).toHaveBeenCalledTimes(2);
  });

  it('voting advances to the next pair and syncs the balance from the response', async () => {
    await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 5 });
    api.voteGlobalDuel.mockResolvedValue({ success: true, balance: 4 });
    const screen = render(<GlobalVoteScreen />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('pick-b'));
    });
    expect(api.voteGlobalDuel).toHaveBeenCalledWith(
      expect.objectContaining({ winnerPhotoId: 'b', loserPhotoId: 'a', voteToken: 'tok-ab' })
    );
    expect(screen.getByTestId('pick-c')).toBeTruthy();
    expect(screen.getByText('4 votes left')).toBeTruthy();
    expect(screen.queryAllByText(/\d/)).toHaveLength(1);
  });

  it('402 no_votes switches to the locked state and keeps the pair', async () => {
    await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 2 });
    api.voteGlobalDuel.mockResolvedValue({ success: false, error: 'no_votes', status: 402, balance: 0 });
    const screen = render(<GlobalVoteScreen />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('pick-a'));
    });
    expect(screen.getByTestId('vote-locked')).toBeTruthy();
    expect(poolModule.getCurrentGlobalDuelPair().pairKey).toBe('a:b');
  });

  it('a vote on a deleted photo is dropped quietly and the balance resyncs from the server', async () => {
    await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 5 });
    api.voteGlobalDuel.mockResolvedValue({ success: false, error: 'photo_gone', status: 404, balance: null });
    api.fetchVoteWallet.mockResolvedValue({ balance: 5, unseen_rewards: [] });
    const screen = render(<GlobalVoteScreen />);
    await act(async () => {
      fireEvent.press(screen.getByTestId('pick-a'));
    });
    expect(screen.getByTestId('pick-c')).toBeTruthy();
    expect(api.fetchVoteWallet).toHaveBeenCalled();
    expect(screen.getByText('5 votes left')).toBeTruthy();
  });

  it('while votes remain there is no countdown, even with a refill on the way', async () => {
    await seed({ pool: [pair('a', 'b')], balance: 1, refillAt: Date.now() + 60 * 1000 });
    const screen = render(<GlobalVoteScreen />);
    expect(screen.getByText('1 vote left')).toBeTruthy();
    expect(screen.queryByTestId('vote-countdown')).toBeNull();
  });

  it('drops at once with each swipe, and gives votes back when they fail offline', async () => {
    await seed({ pool: [pair('a', 'b'), pair('c', 'd'), pair('e', 'f')], balance: 2, refillAt: Date.now() + 60 * 1000 });
    api.fetchVoteWallet.mockRejectedValue(new Error('offline'));
    const answers = [];
    api.voteGlobalDuel.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const screen = render(<GlobalVoteScreen />);
    fireEvent.press(screen.getByTestId('pick-a'));
    expect(screen.getByText('1 vote left')).toBeTruthy();
    fireEvent.press(screen.getByTestId('pick-c'));
    expect(screen.getByTestId('vote-countdown')).toBeTruthy();
    expect(screen.queryByTestId('votes-left')).toBeNull();
    await act(async () => answers[0]({ success: false, balance: null }));
    expect(screen.getByText('1 vote left')).toBeTruthy();
    expect(screen.queryByTestId('vote-countdown')).toBeNull();
    await act(async () => answers[1]({ success: false, balance: null }));
    expect(screen.getByText('2 votes left')).toBeTruthy();
    expect(screen.getByTestId('pick-e')).toBeTruthy();
  });

  it('out of votes: says what to do instead, with one button that opens Friends', async () => {
    await seed({ pool: [pair('a', 'b')], balance: 0 });
    const screen = render(<GlobalVoteScreen />);
    expect(screen.getByText('We don’t do doomscrolling here.')).toBeTruthy();
    expect(screen.getByText('Touch some grass. Challenge a friend. Create!')).toBeTruthy();
    expect(screen.queryByTestId('duel-deck')).toBeNull();
    expect(screen.getByText('0 votes left')).toBeTruthy(); // the refill time isn't known yet
    expect(screen.queryByTestId('vote-countdown')).toBeNull();
    expect(screen.queryByLabelText('Upload a photo')).toBeNull();
    expect(screen.queryByLabelText('Complete a quest')).toBeNull();
    fireEvent.press(screen.getByLabelText('Invite a friend'));
    expect(router.push).toHaveBeenCalledWith('/friends');
  });

  it('spending the last vote starts the countdown, and the screen refills itself when it ends', async () => {
    jest.useFakeTimers();
    try {
      await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 1 });
      api.voteGlobalDuel.mockResolvedValue({ success: true, balance: 0, refillInMs: 90 * 1000, freeDay: '2026-12-29' });
      const screen = render(<GlobalVoteScreen />);
      await act(async () => {
        fireEvent.press(screen.getByTestId('pick-a'));
      });
      expect(screen.getByTestId('vote-locked')).toBeTruthy();
      expect(screen.getByLabelText('New votes in 01:30')).toBeTruthy();
      expect(screen.queryByTestId('votes-left')).toBeNull();
      act(() => jest.advanceTimersByTime(10 * 1000));
      expect(screen.getByLabelText('New votes in 01:20')).toBeTruthy();

      // Offline when it ends: stays locked, then retries.
      await act(async () => pending.splice(0).forEach((settle) => settle()));
      api.fetchVoteWallet.mockClear();
      api.fetchVoteWallet.mockRejectedValueOnce(new Error('offline'));
      api.fetchVoteWallet.mockResolvedValue({ balance: 5, refillInMs: 3600 * 1000, freeDay: '2026-12-29', unseenRewards: [] });
      await act(async () => jest.advanceTimersByTime(80 * 1000));
      expect(api.fetchVoteWallet).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('vote-locked')).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(15 * 1000));
      expect(api.fetchVoteWallet).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('vote-locked')).toBeNull();
      expect(screen.getByText('5 votes left')).toBeTruthy();
      expect(screen.queryByTestId('vote-countdown')).toBeNull();
      expect(screen.getByTestId('duel-deck')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('answers of quick votes that arrive while others are in flight do not bump the balance back up', async () => {
    await seed({ pool: [pair('a', 'b'), pair('c', 'd'), pair('e', 'f')], balance: 2 });
    const answers = [];
    api.voteGlobalDuel.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const screen = render(<GlobalVoteScreen />);
    fireEvent.press(screen.getByTestId('pick-a'));
    fireEvent.press(screen.getByTestId('pick-c'));
    expect(screen.getByTestId('vote-locked')).toBeTruthy();
    await act(async () => answers[0]({ success: true, balance: 1, refillInMs: 1000 }));
    expect(screen.getByTestId('vote-locked')).toBeTruthy();
    await act(async () => answers[1]({ success: true, balance: 0, refillInMs: 1000 }));
    expect(screen.getByTestId('vote-locked')).toBeTruthy();
  });

  it('a wallet fetched while a vote is on its way does not bump the number back up', async () => {
    // The first swipe also refills the pool, whose answer carries the balance from before the vote.
    let resolvePool;
    api.fetchGlobalDuelPool.mockReturnValue(new Promise((resolve) => { resolvePool = resolve; }));
    let resolveWallet;
    api.fetchVoteWallet.mockReturnValueOnce(new Promise((resolve) => { resolveWallet = resolve; }));
    await seed({ pool: [pair('a', 'b'), pair('c', 'd')], balance: 5 });
    let answer;
    api.voteGlobalDuel.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const screen = render(<GlobalVoteScreen />);
    await act(async () => {});
    fireEvent.press(screen.getByTestId('pick-a'));
    await act(async () => resolvePool({ items: [pair('e', 'f')], balance: 5 }));
    expect(screen.getByText('4 votes left')).toBeTruthy();
    await act(async () => answer({ success: true, balance: 4 }));
    await act(async () => resolveWallet({ balance: 5, unseenRewards: [] }));
    expect(screen.getByText('4 votes left')).toBeTruthy();
  });

  it('opening the tab clears its daily-reset dot', async () => {
    await seed({ pool: [pair('a', 'b')], balance: 3, freeDay: '2026-12-29', seenDay: '2026-12-28' });
    expect(walletModule.hasNewDailyVotes()).toBe(true);
    render(<GlobalVoteScreen />);
    expect(walletModule.hasNewDailyVotes()).toBe(false);
  });

  it('does not show a 0 or locked state while the balance is unknown', async () => {
    await seed({ pool: [pair('a', 'b')] });
    const screen = render(<GlobalVoteScreen />);
    expect(screen.queryByTestId('vote-locked')).toBeNull();
    expect(screen.queryByText(/votes? left/)).toBeNull();
    expect(screen.queryByTestId('vote-locked')).toBeNull();
    expect(screen.getByTestId('duel-deck')).toBeTruthy();
    await waitFor(() => expect(api.fetchVoteWallet).toHaveBeenCalled());
  });
});
