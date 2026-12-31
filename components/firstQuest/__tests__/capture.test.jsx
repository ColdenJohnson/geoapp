/* eslint-env jest */
// Camera, review, permission and vote for the first quest, next to what everybody else gets.
import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('@/lib/postUploadDuels', () => ({
  prefetchPostUploadDuels: jest.fn(async () => {}), peekPostUploadPair: jest.fn(), consumePostUploadPair: jest.fn(),
}));
jest.mock('@/lib/promiseStore', () => ({ resolveUpload: jest.fn(), resolveUploadSubmit: jest.fn() }));
jest.mock('@/lib/uploadQueue', () => ({
  enqueueAddPhotoUpload: jest.fn(async () => ({ id: 'q1' })),
  waitForUploadQueueItem: jest.fn(async () => null),
  enqueuePostUploadVote: jest.fn(async () => {}),
}));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({ profile: { handle: 'me' } }) }));
jest.mock('@/lib/captureDrafts', () => ({
  saveCaptureDraft: jest.fn(), removeCaptureDraft: jest.fn(), markDraftOpen: jest.fn(), markDraftClosed: jest.fn(),
  captureFileExists: jest.fn(async () => true),
}));
jest.mock('@/lib/voteWallet', () => ({ holdRewardPopups: jest.fn(() => jest.fn()) }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@/components/vote/DuelDeck', () => {
  const { Pressable } = require('react-native');
  return function MockDeck({ pair, onVote }) { return <Pressable testID="pick" onPress={() => onVote(0, pair)} />; };
});
const mockOnboarding = { value: null };
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => mockOnboarding.value }));

const camera = require('react-native-vision-camera');
const { router, useLocalSearchParams } = require('expo-router');
const { trackStep } = require('@/lib/analytics');
const { peekPostUploadPair } = require('@/lib/postUploadDuels');
const { FIRST_QUEST_ID } = require('@/lib/firstQuest/quest');
const Upload = require('@/app/upload').default;
const VoteNow = require('@/app/vote_now').default;

const setGuideStep = jest.fn();
const tour = (guideStep) => ({ phase: 'guide', guideStep, setGuideStep, finishGuide: jest.fn() });
const off = { phase: 'off', guideStep: null, setGuideStep, finishGuide: jest.fn() };
const PAIR = { photos: [{ _id: 'a' }, { _id: 'b' }], voteToken: 't' };
const events = () => trackStep.mock.calls.map(([name]) => name);
const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const show = (element, value, pinId = FIRST_QUEST_ID) => {
  mockOnboarding.value = value;
  useLocalSearchParams.mockReturnValue({ pinId, prompt: 'Your first side quest' });
  return render(element);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  camera.useCameraPermission.mockReturnValue({ hasPermission: true, requestPermission: jest.fn() });
  peekPostUploadPair.mockReturnValue(PAIR);
});
afterEach(() => jest.useRealTimers());

describe('camera', () => {
  it('says anything goes, and puts the card back when it is closed without a photo', () => {
    const screen = show(<Upload />, tour('card'));
    expect(screen.getByTestId('first-quest-camera-hint')).toBeTruthy();
    expect(setGuideStep).toHaveBeenLastCalledWith('camera');
    expect(events()).toEqual(['onb_fq_camera_viewed']);
    screen.unmount();
    expect(setGuideStep).toHaveBeenLastCalledWith('card');
  });

  it('posts once on a double tap, then opens the vote', async () => {
    const screen = show(<Upload initialUri="file://a.jpg" />, tour('camera'));
    fireEvent.press(screen.getByText('Post it'));
    fireEvent.press(screen.getByLabelText('Post it'));
    await settle();
    expect(events().filter((name) => name === 'onb_fq_uploaded')).toHaveLength(1);
    expect(setGuideStep).toHaveBeenLastCalledWith('vote');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/vote_now', params: { pinId: FIRST_QUEST_ID } });
    screen.unmount();
    expect(setGuideStep).toHaveBeenLastCalledWith('vote'); // not back to the card
  });

  it('goes straight to the quest page when there is nothing to vote on', async () => {
    peekPostUploadPair.mockReturnValue(null);
    const screen = show(<Upload initialUri="file://a.jpg" />, tour('camera'));
    fireEvent.press(screen.getByText('Post it'));
    await settle();
    expect(setGuideStep).toHaveBeenLastCalledWith('page');
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/view_photochallenge' }));
  });

  it('offers Settings and a way back once the camera is denied', async () => {
    camera.Camera.getCameraPermissionStatus = jest.fn(() => 'not-determined');
    const requestPermission = jest.fn(async () => false);
    camera.useCameraPermission.mockReturnValue({ hasPermission: false, requestPermission });
    jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const screen = show(<Upload />, tour('card'));
    fireEvent.press(screen.getByText('Continue'));
    await settle();
    fireEvent.press(screen.getByText('Open Settings'));
    expect(Linking.openSettings).toHaveBeenCalled();
    fireEvent.press(screen.getByText('Not now'));
    expect(router.back).toHaveBeenCalled();
    expect(events()).toEqual(['onb_fq_camera_denied']);
  });

  it('is unchanged for every other quest, and for existing users', async () => {
    const screen = show(<Upload />, off, 'pin-1');
    expect(screen.queryByTestId('first-quest-camera-hint')).toBeNull();
    expect(screen.getByText('Your first side quest')).toBeTruthy(); // the prompt, as always
    screen.unmount();
    peekPostUploadPair.mockReturnValue(null);
    const review = show(<Upload initialUri="file://a.jpg" />, off, 'pin-1');
    fireEvent.press(review.getByText('Upload'));
    await settle();
    expect(router.push).toHaveBeenCalledWith({ pathname: '/vote_now', params: { pinId: 'pin-1' } });
    review.unmount();
    camera.useCameraPermission.mockReturnValue({ hasPermission: false, requestPermission: jest.fn() });
    const gate = show(<Upload />, off, 'pin-1');
    expect(gate.getByText('Continue')).toBeTruthy();
    expect(gate.queryByText('Not now')).toBeNull();
    expect(setGuideStep).not.toHaveBeenCalled();
    expect(trackStep).not.toHaveBeenCalled();
  });
});

describe('vote', () => {
  it('explains the first vote, then moves on to the quest page', async () => {
    const screen = show(<VoteNow />, tour('vote'));
    expect(screen.getByText('Swipe to make the best one bigger')).toBeTruthy();
    fireEvent.press(screen.getByTestId('pick'));
    fireEvent.press(screen.getByTestId('pick'));
    await settle(400);
    expect(setGuideStep).toHaveBeenCalledWith('page');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(events()).toEqual(['onb_fq_vote_viewed', 'onb_fq_voted']);
  });

  it('is unchanged outside the tour', () => {
    const screen = show(<VoteNow />, off, 'pin-1');
    expect(screen.getByText('Pick the better shot')).toBeTruthy();
    expect(screen.queryByTestId('first-quest-vote-hint')).toBeNull();
    fireEvent.press(screen.getByTestId('pick'));
    jest.runAllTimers();
    expect(setGuideStep).not.toHaveBeenCalled();
    expect(trackStep).not.toHaveBeenCalled();
  });
});
