/* eslint-env jest */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const { useEffect } = require('react');
  return { useIsFocused: () => true, useFocusEffect: (callback) => { useEffect(() => callback(), [callback]); } };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
let mockQueueListener;
jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: (listener) => { mockQueueListener = listener; return () => {}; },
}));
jest.mock('@/lib/voteWallet', () => ({ showVoteReward: jest.fn() }));
jest.mock('@/lib/api', () => ({ fetchDailyPromptState: jest.fn(), markDailyFeaturedSeen: jest.fn() }));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({ user: { uid: 'me' } }) }));

const AsyncStorage = require('@react-native-async-storage/async-storage');
const { router } = require('expo-router');
const api = require('@/lib/api');
const { showVoteReward } = require('@/lib/voteWallet');
const daily = require('@/lib/dailyPrompt');
const { DailyPromptTab } = require('../DailyPromptTab');

const today = (extra) => ({ challengeId: 'c1', prompt: 'Best shadow', creator: null, submissionsCloseAt: null, viewerHasSubmitted: false, ...extra });
const respond = (extra) => api.fetchDailyPromptState.mockResolvedValue({ today: null, yesterday: null, twoDaysAgo: null, featured: null, ...extra });

// The shell (tab bar) with both dots, and Daily when `open`.
function App({ open, uid = 'me' }) {
  daily.useDailyPromptSync(uid);
  const tab = daily.useQuestsTabDot();
  const segment = daily.useDailySegmentDot();
  return (
    <>
      <Text testID="dots">{`tab:${tab} segment:${segment}`}</Text>
      {open ? <DailyPromptTab /> : null}
    </>
  );
}
const dots = (screen) => screen.getByTestId('dots').props.children;

beforeEach(() => {
  jest.clearAllMocks();
  AsyncStorage.getItem.mockResolvedValue(null);
  daily.__resetDailyPromptForTests();
});

describe('new daily dots', () => {
  it('opening Daily clears the tab dot only; submitting clears the segment dot', async () => {
    respond({ today: today() });
    const screen = render(<App open={false} />);
    await waitFor(() => expect(dots(screen)).toBe('tab:true segment:true'));

    await act(async () => { screen.rerender(<App open />); });
    expect(dots(screen)).toBe('tab:false segment:true');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('daily_opened_v1:me', 'c1');

    respond({ today: today({ viewerHasSubmitted: true }) });
    await act(async () => { mockQueueListener([{ type: 'daily_submit' }]); });
    await act(async () => { mockQueueListener([]); });
    expect(dots(screen)).toBe('tab:false segment:false');
  });

  it('remembers an opened daily across launches, and lights up again for the next one', async () => {
    AsyncStorage.getItem.mockResolvedValue('c1');
    respond({ today: today() });
    const screen = render(<App />);
    await waitFor(() => expect(dots(screen)).toBe('tab:false segment:true'));
    respond({ today: today({ challengeId: 'c2' }) });
    await act(async () => { await daily.refreshDailyPrompt(); });
    expect(dots(screen)).toBe('tab:true segment:true');
  });

  it('shows no dots without a daily, and keeps them when a refresh fails', async () => {
    respond({});
    const screen = render(<App />);
    await act(async () => {});
    expect(dots(screen)).toBe('tab:false segment:false');
    respond({ today: today() });
    await act(async () => { await daily.refreshDailyPrompt(); });
    api.fetchDailyPromptState.mockResolvedValue(null);
    await act(async () => { await daily.refreshDailyPrompt(); });
    expect(dots(screen)).toBe('tab:true segment:true');
  });

  it('starts over for another account', async () => {
    respond({ today: today() });
    const screen = render(<App open />);
    await waitFor(() => expect(dots(screen)).toBe('tab:false segment:true'));
    screen.rerender(<App uid="other" />);
    await waitFor(() => expect(dots(screen)).toBe('tab:true segment:true'));
  });
});

describe('featured pop-up', () => {
  it('queues the pop-up when the viewer\'s suggestion went live', async () => {
    respond({ featured: { challengeId: 'c1', prompt: 'Best shadow' } });
    render(<App />);
    await waitFor(() => expect(showVoteReward).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'daily_featured:c1', source: 'daily_featured', prompt: 'Best shadow', onSeen: api.markDailyFeaturedSeen }),
      { markSeen: true },
    ));
  });
});

describe('DailyPromptTab', () => {
  it('always offers to suggest a daily, below any cards', async () => {
    respond({});
    const empty = render(<App open />);
    expect(await empty.findByText('No challenge yet.')).toBeTruthy();
    fireEvent.press(empty.getByText('Suggest a daily challenge'));
    expect(router.push).toHaveBeenCalledWith('/suggest_prompt');
    empty.unmount();

    respond({ today: today(), twoDaysAgo: { challengeId: 'c0', prompt: 'Old one', creator: null } });
    const full = render(<App open />);
    await full.findByText('Old one');
    const texts = full.UNSAFE_getAllByType(Text).map((node) => node.props.children);
    expect(texts.indexOf('Suggest a daily challenge')).toBeGreaterThan(texts.indexOf('Old one'));
  });

  it('credits the suggester and opens their profile; admin prompts show nobody', async () => {
    respond({ today: today({ creator: { uid: 'sam', handle: 'sam', photo_url: null } }) });
    const screen = render(<App open />);
    fireEvent.press(await screen.findByTestId('daily-creator'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/user_profile/[uid]', params: { uid: 'sam' } });
    respond({ today: today() });
    await act(async () => { await daily.refreshDailyPrompt(); });
    expect(screen.queryByTestId('daily-creator')).toBeNull();
  });
});

describe('did it before it was the daily', () => {
  const open = async () => {
    const screen = render(<App open />);
    await waitFor(() => expect(screen.getByText('Best shadow')).toBeTruthy());
    await act(async () => {});
    return screen;
  };

  it('says so on opening Daily, and Go again starts the camera', async () => {
    respond({ today: today({ viewerDidBefore: true }) });
    const screen = await open();
    expect(screen.getByText('Look at you, ahead of the game.')).toBeTruthy();
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('daily_ahead_seen_v1:me', 'c1');
    fireEvent.press(screen.getByTestId('daily-ahead-go'));
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/daily_prompt_submit' }));
    expect(screen.queryByTestId('daily-ahead')).toBeNull();
  });

  it('only once per quest', async () => {
    AsyncStorage.getItem.mockImplementation(async (key) => (key.startsWith('daily_ahead') ? 'c1' : null));
    respond({ today: today({ viewerDidBefore: true }) });
    expect((await open()).queryByTestId('daily-ahead')).toBeNull();
  });

  it('not for someone new to it, or on a backend without the field', async () => {
    respond({ today: today() });
    expect((await open()).queryByTestId('daily-ahead')).toBeNull();
  });
});
