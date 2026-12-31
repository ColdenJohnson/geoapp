/* eslint-env jest */
// The first quest's page, with and without the tour, and the watcher that ends the tour elsewhere.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
  useFocusEffect: (effect) => require('react').useEffect(effect, [effect]),
}));
jest.mock('@/lib/api', () => ({
  fetchChallengeByPinId: jest.fn(), fetchPhotosByPinId: jest.fn(), fetchSavedQuests: jest.fn(async () => []),
}));
const mockQueue = { listener: null };
jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: jest.fn((listener) => { mockQueue.listener = listener; return jest.fn(); }),
  syncQueuedPhotosForPin: jest.fn(async () => null),
}));
jest.mock('@/lib/pinChallengeCache', () => ({
  readPinMetaCache: jest.fn(async () => ({})), readPinPhotosCache: jest.fn(async () => ({ photos: null, hadCache: false })),
  writePinMetaCache: jest.fn(async () => {}), writePinPhotosCache: jest.fn(async () => {}),
  readSentChallengeUids: jest.fn(async () => []), readRecentChallengeRecipients: jest.fn(async () => []),
}));
jest.mock('@/lib/apiClient', () => ({ PUBLIC_WEB_URL: 'https://x' }));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({ user: { uid: 'me' }, friends: [] }) }));
jest.mock('@/lib/postUploadDuels', () => ({ prefetchPostUploadDuels: jest.fn(async () => {}) }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
const mockOnboarding = { value: null };
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => mockOnboarding.value }));

const expoRouter = require('expo-router');
const { useIsFocused } = require('@react-navigation/native');
const { fetchChallengeByPinId, fetchPhotosByPinId } = require('@/lib/api');
const { trackStep } = require('@/lib/analytics');
const { FIRST_QUEST_ID } = require('@/lib/firstQuest/quest');
const Page = require('@/app/view_photochallenge').default;
const FirstQuestGuide = require('../FirstQuestGuide').default;

const finishGuide = jest.fn();
const tour = (guideStep = 'page') => ({ phase: 'guide', guideStep, finishGuide, setGuideStep: jest.fn() });
const off = { phase: 'off', guideStep: null, finishGuide, setGuideStep: jest.fn() };
const mine = { _id: 'mine', file_url: 'https://x/mine.jpg', created_by: 'me', created_by_handle: 'me' };
const other = (id) => ({ _id: id, file_url: `https://x/${id}.jpg`, created_by: id, created_by_handle: id, global_elo: 1200 });
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(value, photos, params = {}) {
  mockOnboarding.value = value;
  fetchPhotosByPinId.mockResolvedValue(photos);
  expoRouter.useLocalSearchParams.mockReturnValue({ pinId: FIRST_QUEST_ID, message: 'Your first side quest', ...params });
  const screen = render(<Page />);
  await settle(5);
  return screen;
}
const tree = (screen) => JSON.stringify(screen.toJSON(), (key, value) => (key === '_owner' ? undefined : value));
const CONTROLS = ['quest-save-button', 'quest-share-button', 'challenge-friend-cta', 'quest-shoot-button', 'quest-fab-wrap'];

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useIsFocused.mockReturnValue(true);
  fetchChallengeByPinId.mockResolvedValue({ _id: FIRST_QUEST_ID, message: 'Your first side quest', first_quest: true });
});
afterEach(() => jest.useRealTimers());

describe('the first quest page', () => {
  it('alone: your photo large, empty tiles, and an honest line', async () => {
    const screen = await open(tour(), [mine], { justUploaded: '1' });
    expect(screen.getByTestId('first-quest-alone')).toBeTruthy();
    expect(screen.getAllByTestId('first-quest-empty-tile', { includeHiddenElements: true })).toHaveLength(5);
    expect(screen.getByText('You’re one of the first. More will show up here.')).toBeTruthy();
    CONTROLS.forEach((id) => expect(screen.queryByTestId(id)).toBeNull());
    screen.unmount();
  });

  it('with others: yours first, whatever its score', async () => {
    const screen = await open(tour(), [other('a'), mine, other('b')], { justUploaded: '1' });
    expect(screen.getByTestId('first-quest-own-tile')).toBeTruthy();
    expect(screen.getByText('Everyone starts somewhere. Here’s how others did.')).toBeTruthy();
    expect(screen.getAllByText(/^@/).map((node) => node.props.children)).toEqual(['@me', '@a', '@b']);
    screen.unmount();
  });

  it('points at Back after a moment, once, and ends when they leave', async () => {
    const screen = await open(tour(), [mine], { justUploaded: '1' });
    expect(screen.queryByTestId('first-quest-back-ring')).toBeNull();
    await settle(2600);
    expect(screen.getByTestId('first-quest-back-ring')).toBeTruthy();
    fireEvent.press(screen.getByTestId('first-quest-exit'));
    expect(expoRouter.router.back).toHaveBeenCalled();
    expect(finishGuide).not.toHaveBeenCalled();
    screen.unmount();
    expect(finishGuide).toHaveBeenCalledTimes(1);
    expect(finishGuide).toHaveBeenCalledWith('finished');
    expect(trackStep.mock.calls).toEqual([['onb_fq_page_viewed', { flow: 1 }]]);
  });

  it('waits under the vote, and ends after a look at a photo', async () => {
    useIsFocused.mockReturnValue(false);
    const screen = await open(tour(), [mine], { justUploaded: '1' });
    await settle(5000);
    expect(trackStep).not.toHaveBeenCalled();
    const focus = async (isFocused) => { useIsFocused.mockReturnValue(isFocused); screen.rerender(<Page />); await settle(5); };
    await focus(true);
    expect(trackStep).toHaveBeenCalledTimes(1);
    await focus(false);
    expect(finishGuide).not.toHaveBeenCalled();
    await focus(true);
    expect(finishGuide).toHaveBeenCalledWith('finished');
    screen.unmount();
  });

  it('without the tour: no hints, and Join while you have not posted', async () => {
    const screen = await open(off, [other('a')]);
    await settle(5000);
    expect(screen.getByTestId('quest-shoot-button')).toBeTruthy();
    expect(screen.queryByTestId('challenge-friend-cta')).toBeNull();
    expect(screen.queryByTestId('first-quest-back-ring')).toBeNull();
    expect(screen.queryByTestId('first-quest-note')).toBeNull();
    screen.unmount();
    expect(finishGuide).not.toHaveBeenCalled();
    expect(trackStep).not.toHaveBeenCalled();
  });

  it('any other quest is as it was, whoever looks at it', async () => {
    fetchChallengeByPinId.mockResolvedValue({ _id: 'pin-1', message: 'Red door', created_by_handle: 'amy' });
    const screen = await open(off, [mine, other('a')], { pinId: 'pin-1', message: 'Red door' });
    CONTROLS.forEach((id) => expect(screen.getByTestId(id)).toBeTruthy());
    const before = tree(screen);
    expect(before).not.toMatch(/first-quest/);
    await settle(10000);
    expect(tree(screen)).toBe(before);
    screen.unmount();
    expect(finishGuide).not.toHaveBeenCalled();
    expect(trackStep).not.toHaveBeenCalled();
  });
});

describe('the watcher', () => {
  const at = (pathname, value = tour('card')) => {
    mockOnboarding.value = value;
    expoRouter.usePathname = jest.fn(() => pathname);
    return render(<FirstQuestGuide />);
  };

  it('lets people look around for two minutes, then ends the tour', async () => {
    at('/friends_tab');
    await settle(119000);
    expect(finishGuide).not.toHaveBeenCalled();
    await settle(2000);
    expect(finishGuide).toHaveBeenCalledWith('skipped', 'wandered');
  });

  it('never ends it on the Quests tab or while the camera is open', async () => {
    at('/active_challenges').unmount();
    at('/upload', tour('camera'));
    await settle(10 * 60 * 1000);
    expect(finishGuide).not.toHaveBeenCalled();
  });

  it.each([
    ['another quest', { type: 'add_photo', pinId: 'pin-1' }, ['skipped', 'posted_elsewhere']],
    ['the first quest from before', { type: 'add_photo', pinId: FIRST_QUEST_ID }, ['finished']],
  ])('ends when a photo goes to %s', (_, item, result) => {
    at('/active_challenges');
    act(() => mockQueue.listener([]));
    expect(finishGuide).not.toHaveBeenCalled();
    act(() => mockQueue.listener([item]));
    expect(finishGuide).toHaveBeenCalledWith(...result);
  });
});
