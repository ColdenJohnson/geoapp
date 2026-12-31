/* eslint-env jest */
// The first quest's card in the deck: the tour, the card without it, and an existing user's deck (nothing new).
import React from 'react';
import { PanResponder } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => {
  const ReactActual = require('react');
  return {
    useIsFocused: jest.fn(() => true),
    useFocusEffect: (callback) => { ReactActual.useEffect(() => callback(), [callback]); },
  };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}),
}));
jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(async () => ({ isConnected: true })), addEventListener: jest.fn(() => jest.fn()),
}));
const mockQueue = { listener: null };
jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: jest.fn((listener) => { mockQueue.listener = listener; return jest.fn(); }),
}));
jest.mock('@/lib/api', () => ({ fetchRankedQuests: jest.fn(), fetchSavedQuests: jest.fn(async () => []), saveQuest: jest.fn() }));
jest.mock('@/lib/apiClient', () => ({ PUBLIC_BASE_URL: 'https://x', PUBLIC_WEB_URL: 'https://x' }));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({ user: { uid: 'u1' } }) }));
jest.mock('@/lib/pinChallengeCache', () => ({
  readPinCommentsCache: jest.fn(async () => ({ comments: [] })),
  readSentChallengeUids: jest.fn(async () => []),
  readRecentChallengeRecipients: jest.fn(async () => []),
}));
jest.mock('@/lib/locationConsent', () => ({ useLocationPrompt: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
const mockOnboarding = { value: null };
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => mockOnboarding.value }));

const { fetchRankedQuests, saveQuest } = require('@/lib/api');
const { trackStep } = require('@/lib/analytics');
const { useLocationPrompt } = require('@/lib/locationConsent');
const { router } = require('expo-router');
const { FIRST_QUEST_ID } = require('@/lib/firstQuest/quest');
const model = require('@/components/quests/questModel');
const { AuthContext } = require('@/hooks/AuthContext');
const Screen = require('@/app/(tabs)/active_challenges').default;

const FIRST = { _id: FIRST_QUEST_ID, message: 'Your first side quest', photo_count: 2, first_quest: true };
const CAT = { _id: 'cat', message: 'Cat quest', photo_count: 3 };
const finishGuide = jest.fn();
const onboarding = (phase, guideStep = null) => ({ phase, guideStep, finishGuide, setGuideStep: jest.fn() });

let uid = 0;
let gesture;
let view;
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function open(value, quests) {
  uid += 1;
  mockOnboarding.value = value;
  fetchRankedQuests.mockResolvedValue(quests);
  const tree = () => <AuthContext.Provider value={{ user: { uid: `u${uid}` } }}><Screen /></AuthContext.Provider>;
  view = render(tree());
  await settle(5);
  return { ...view, again: async (next) => { mockOnboarding.value = next; view.rerender(tree()); await settle(5); } };
}
const swipe = async (dx, dy = 0) => {
  await act(async () => {
    gesture.onPanResponderGrant?.({}, { dx: 0, dy: 0 });
    gesture.onPanResponderMove({}, { dx, dy });
    gesture.onPanResponderRelease({}, { dx, dy });
  });
  await settle(400);
};
const topCard = () => model.SESSION_CHALLENGE_CACHE.all[0].pinId;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  require('@/lib/navigation').resetNavigationLock();
  jest.spyOn(PanResponder, 'create').mockImplementation((config) => { gesture = config; return { panHandlers: {} }; });
});
afterEach(() => {
  view?.unmount();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('during the tour', () => {
  const tour = () => onboarding('guide', 'card');

  it('shows the first quest on top with one hint, and nothing it cannot do', async () => {
    const screen = await open(tour(), [CAT, FIRST]);
    expect(topCard()).toBe(FIRST_QUEST_ID);
    expect(screen.getByText('Start here')).toBeTruthy();
    expect(screen.getByTestId('first-quest-hint')).toBeTruthy();
    expect(screen.queryByTestId(`quest-card-save-button-${FIRST_QUEST_ID}`)).toBeNull();
    expect(screen.queryByTestId(`quest-card-send-button-${FIRST_QUEST_ID}`)).toBeNull();
    expect(screen.queryByTestId(`quest-card-share-button-${FIRST_QUEST_ID}`)).toBeNull();
    expect(trackStep).toHaveBeenCalledWith('onb_fq_card_viewed', { flow: 1 });
    expect(useLocationPrompt).toHaveBeenLastCalledWith(expect.objectContaining({ blocked: true }));
  });

  it('opens the camera on a swipe right and on the camera button', async () => {
    const screen = await open(tour(), [FIRST, CAT]);
    await swipe(200);
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/upload' }));
    require('@/lib/navigation').resetNavigationLock();
    fireEvent.press(screen.getByTestId(`quest-card-join-button-${FIRST_QUEST_ID}`));
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(finishGuide).not.toHaveBeenCalled();
  });

  it('corrects the first swipe left, and believes the second', async () => {
    await open(tour(), [FIRST, CAT]);
    await swipe(-200);
    expect(topCard()).toBe(FIRST_QUEST_ID);
    expect(finishGuide).not.toHaveBeenCalled();
    await swipe(-200);
    expect(finishGuide).toHaveBeenCalledWith('skipped', 'swiped_away');
    expect(topCard()).toBe('cat');
  });

  it('springs back from a swipe up, and a tap opens nothing', async () => {
    await open(tour(), [FIRST, CAT]);
    await swipe(0, -300);
    await swipe(0, 0);
    expect(saveQuest).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(topCard()).toBe(FIRST_QUEST_ID);
  });

  it('can be skipped', async () => {
    const screen = await open(tour(), [FIRST, CAT]);
    fireEvent.press(screen.getByText('Skip the tour'));
    expect(finishGuide).toHaveBeenCalledWith('skipped', 'button');
  });

  it('asks again while the quest is missing, then gives up', async () => {
    const screen = await open(tour(), [CAT]);
    expect(screen.getByTestId('first-quest-skeleton')).toBeTruthy();
    await settle(2100);
    expect(finishGuide).not.toHaveBeenCalled();
    fetchRankedQuests.mockResolvedValue([CAT, FIRST]);
    await settle(2100);
    expect(screen.getByTestId('first-quest-hint')).toBeTruthy();
    await settle(10000);
    expect(finishGuide).not.toHaveBeenCalled();
  });

  it('ends as unavailable when the quest never comes', async () => {
    await open(tour(), [CAT]);
    await settle(7000);
    expect(finishGuide).toHaveBeenCalledWith('unavailable');
  });

  it('goes back to the plain Explore deck when it starts', async () => {
    const screen = await open(onboarding('off'), [CAT]);
    fireEvent.press(screen.getByTestId('quest-filter-food'));
    expect(screen.queryByText('Cat quest')).toBeNull();
    fetchRankedQuests.mockResolvedValue([CAT, FIRST]);
    await screen.again(tour());
    expect(screen.getByTestId('first-quest-hint')).toBeTruthy();
  });
});

describe('after the tour', () => {
  it('keeps the card, without the hints, until it is posted', async () => {
    const screen = await open(onboarding('off'), [CAT, FIRST]);
    expect(screen.getByText('Start here')).toBeTruthy();
    expect(screen.queryByTestId('first-quest-hint')).toBeNull();
    expect(screen.queryByText('Skip the tour')).toBeNull();
    await swipe(-200);
    expect(topCard()).toBe('cat');
  });

  it('is gone as soon as its photo is queued, also from the stored list', async () => {
    const AsyncStorage = require('@react-native-async-storage/async-storage');
    const screen = await open(onboarding('off'), [CAT, FIRST]);
    AsyncStorage.setItem.mockClear();
    await act(async () => mockQueue.listener([{ id: 'q', type: 'add_photo', pinId: FIRST_QUEST_ID, state: 'pending' }]));
    expect(screen.queryByText('Your first side quest')).toBeNull();
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
    expect(AsyncStorage.setItem.mock.calls[0][1]).not.toContain(FIRST_QUEST_ID);
    await settle(3 * 60 * 1000);
    expect(screen.queryByText('Your first side quest')).toBeNull();
  });
});

describe('an existing user', () => {
  const CHALLENGED = { ...CAT, _id: 'dog', message: 'Dog quest', challenge_banner: { challenge_id: 'c1', sender_handle: 'amy' } };

  it('sees the deck exactly as it was: every control, no first quest, nothing moving by itself, no events', async () => {
    const screen = await open(onboarding('off'), [CAT, CHALLENGED]);
    expect(topCard()).toBe('dog');
    ['share', 'save', 'send', 'join', 'view-photos'].forEach((name) => {
      expect(screen.getByTestId(`quest-card-${name}-button-dog`)).toBeTruthy();
    });
    const before = JSON.stringify(screen.toJSON());
    await settle(20000);
    expect(JSON.stringify(screen.toJSON())).toBe(before);
    expect(before).not.toMatch(/first-quest|Start here|Skip the tour|Swipe right/);
    expect(trackStep).not.toHaveBeenCalled();
    expect(finishGuide).not.toHaveBeenCalled();
    expect(useLocationPrompt).toHaveBeenLastCalledWith(expect.objectContaining({ blocked: false }));
  });

  it('skips on one swipe left, saves on a swipe up and joins on a swipe right', async () => {
    saveQuest.mockResolvedValue({ success: true });
    await open(onboarding('off'), [CAT, CHALLENGED]);
    await swipe(-200);
    expect(topCard()).toBe('cat');
    await swipe(0, -300);
    expect(saveQuest).toHaveBeenCalledWith('cat');
    await swipe(200);
    expect(router.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/upload' }));
  });
});
