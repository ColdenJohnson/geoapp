/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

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

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({ surface: '#111', bg: '#000', border: '#222', text: '#fff', textMuted: '#aaa', primary: '#f00' }),
}));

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

// FE-CAMERA owns the real implementation; this is the agreed signature.
jest.mock('@/lib/uploadQueue', () => ({ enqueuePostUploadVote: jest.fn(() => Promise.resolve()) }));

jest.mock('@/lib/api', () => ({
  fetchGlobalDuelPool: jest.fn(() => Promise.resolve({ items: [], balance: null })),
  fetchPostUploadDuels: jest.fn(),
  refreshGlobalDuelToken: jest.fn(),
  fetchVoteWallet: jest.fn(),
  markVoteRewardsSeen: jest.fn(),
  isTokenFresh: (exp) => Date.parse(exp) - Date.now() > 15000,
}));

const api = require('@/lib/api');
const { router, useLocalSearchParams } = require('expo-router');
const { enqueuePostUploadVote } = require('@/lib/uploadQueue');
const poolModule = require('@/lib/globalDuelQueue');
const postUpload = require('@/lib/postUploadDuels');
const wallet = require('@/lib/voteWallet');
const VoteNowScreen = require('../vote_now').default;

const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString();
const pair = (a, b, kind = 'global') => ({
  photos: [{ _id: a, file_url: `f/${a}` }, { _id: b, file_url: `f/${b}` }],
  photoIds: [a, b],
  pairKey: [a, b].sort().join(':'),
  voteToken: `tok-${a}${b}`,
  expiresAt: inDays(7),
  kind,
});

let uidCounter = 0;
async function seed({ pool = [], stash = [] }) {
  uidCounter += 1;
  const uid = `vn${uidCounter}`;
  mockStore.set(`global_duel_pool_v2:${uid}`, JSON.stringify({ pool, stash, consumed: [] }));
  await poolModule.hydrateGlobalDuelPool(uid);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  postUpload.clearPostUploadDuels();
  useLocalSearchParams.mockReturnValue({ pinId: 'pin-1' });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('/vote_now', () => {
  it('renders a pair instantly from the offline stash, with only the header and no close button', async () => {
    await seed({ stash: [pair('s', 't')] });
    const screen = render(<VoteNowScreen />);
    expect(screen.getByTestId('pick-s')).toBeTruthy();
    expect(screen.getByText('Pick the better shot')).toBeTruthy();
    expect(screen.queryByText('close')).toBeNull();
    expect(screen.queryByLabelText(/close/i)).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('shows each photo\'s quest prompt under the deck, or one prompt when both share a quest', async () => {
    const mixed = pair('m', 'n');
    mixed.photos[0].message = 'A tiny plant';
    mixed.photos[1].message = 'Tallest building';
    await seed({ stash: [mixed] });
    const screen = render(<VoteNowScreen />);
    expect(screen.getByText('A tiny plant')).toBeTruthy();
    expect(screen.getByText('vs')).toBeTruthy();
    expect(screen.getByText('Tallest building')).toBeTruthy();
    screen.unmount();

    const same = pair('o', 'r');
    same.photos[0].message = 'Coffee art';
    same.photos[1].message = 'Coffee art';
    await seed({ stash: [same] });
    const again = render(<VoteNowScreen />);
    expect(again.getByTestId('vote-now-prompt')).toBeTruthy();
    expect(again.queryByText('vs')).toBeNull();
  });

  it('prefers the pair prefetched for the pin', async () => {
    await seed({ pool: [pair('g', 'h')] });
    api.fetchPostUploadDuels.mockResolvedValue({ items: [pair('p', 'q', 'post_upload')], balance: null });
    await postUpload.prefetchPostUploadDuels('pin-1');
    const screen = render(<VoteNowScreen />);
    expect(screen.getByTestId('pick-p')).toBeTruthy();
  });

  it('enqueues the vote, consumes the pair and closes', async () => {
    await seed({ pool: [pair('a', 'b')] });
    const screen = render(<VoteNowScreen />);
    fireEvent.press(screen.getByTestId('pick-b'));
    fireEvent.press(screen.getByTestId('pick-a')); // double pick is ignored
    expect(enqueuePostUploadVote).toHaveBeenCalledTimes(1);
    expect(enqueuePostUploadVote).toHaveBeenCalledWith({ token: 'tok-ab', winnerPhotoId: 'b', loserPhotoId: 'a' });
    expect(poolModule.isPairConsumed('a:b')).toBe(true);
    act(() => {
      jest.runAllTimers();
    });
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('holds reward pop-ups while open', async () => {
    await seed({ pool: [pair('c', 'd')] });
    const screen = render(<VoteNowScreen />);
    wallet.showVoteReward({ id: 'r-hold' });
    expect(wallet.getActiveVoteReward()).toBeNull();
    screen.unmount();
    expect(wallet.getActiveVoteReward().id).toBe('r-hold');
    wallet.dismissActiveVoteReward();
  });

  it('backs out when no pair exists anywhere rather than trapping the user', async () => {
    await seed({});
    render(<VoteNowScreen />);
    expect(router.back).toHaveBeenCalled();
  });
});
