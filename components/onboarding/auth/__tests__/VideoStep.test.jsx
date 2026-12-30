/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { DEFAULT_VIDEO_ID } from '@/assets/onboarding/videos';

const mockListeners = {};
const mockPlayer = {
  play: jest.fn(), pause: jest.fn(), currentTime: 0, muted: false, status: 'readyToPlay',
  addListener: (name, run) => { mockListeners[name] = run; return { remove: jest.fn() }; },
};
jest.mock('expo-video', () => ({ useVideoPlayer: () => mockPlayer, VideoView: () => null }));
jest.mock('@/lib/onboarding/feel', () => ({ ...jest.requireActual('@/lib/onboarding/feel'), playCue: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));

const { playCue } = require('@/lib/onboarding/feel');
const { takeFilmEnd } = require('../filmEnd');
const VideoStep = require('@/components/onboarding/steps/VideoStep').default;

let onNext;
let onAppState;
const element = (props) => <VideoStep active onNext={onNext} reduceMotion={false} {...props} />;
const pass = (ms) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  Object.assign(mockPlayer, { currentTime: 0, muted: false, status: 'readyToPlay' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, run) => { onAppState = run; return { remove: jest.fn() }; });
  onNext = jest.fn();
  takeFilmEnd();
});
afterEach(() => jest.useRealTimers());

it('waits behind the card, then plays, and hands its last frame to the login page', async () => {
  render(element({ active: false }));
  await pass(100);
  expect(mockPlayer.play).not.toHaveBeenCalled();
  screen.rerender(element());
  await pass(50);
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  mockPlayer.currentTime = 0.01;
  await pass(20);
  expect(playCue).toHaveBeenCalledTimes(1); // the cue at 0
  act(() => { mockListeners.playToEnd(); });
  expect(onNext.mock.calls).toEqual([['finished', { variant: DEFAULT_VIDEO_ID, muted: false }]]);
  expect(takeFilmEnd()).toMatchObject({ cues: { id: DEFAULT_VIDEO_ID } });
});

it('mutes without starting the haptics over', async () => {
  render(element());
  mockPlayer.currentTime = 0.01;
  await pass(20);
  fireEvent.press(screen.getByTestId('video-mute'));
  expect(mockPlayer.muted).toBe(true);
  await pass(100);
  expect(playCue).toHaveBeenCalledTimes(1);
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
});

it('shows Skip for 3 s after a tap, and skipping leaves no last frame', async () => {
  render(element());
  const skip = () => screen.queryByTestId('video-skip', { includeHiddenElements: false });
  expect(skip()).toBeNull();
  fireEvent.press(screen.getByTestId('video-tap'));
  expect(skip()).toBeTruthy();
  await pass(3000);
  expect(skip()).toBeNull();
  fireEvent.press(screen.getByTestId('video-tap'));
  fireEvent.press(screen.getByTestId('video-skip'));
  fireEvent.press(screen.getByTestId('video-skip'));
  await pass(200);
  expect(onNext.mock.calls).toEqual([['skipped', { variant: DEFAULT_VIDEO_ID, muted: false }]]);
  expect(takeFilmEnd()).toBeNull();
});

it('moves on when the video cannot start or fails', async () => {
  render(element());
  await pass(4200);
  expect(onNext.mock.calls).toEqual([['error', { variant: DEFAULT_VIDEO_ID, muted: false }]]);
  screen.unmount();
  onNext.mockClear();
  mockPlayer.status = 'error'; // it failed behind the card
  render(element());
  await pass(200);
  expect(onNext).toHaveBeenCalledWith('error', expect.anything());
});

it('pauses in the background and goes on afterwards', async () => {
  render(element());
  mockPlayer.currentTime = 0.5;
  await pass(20);
  act(() => onAppState('background'));
  expect(mockPlayer.pause).toHaveBeenCalled();
  await pass(10000);
  expect(onNext).not.toHaveBeenCalled();
  act(() => onAppState('active'));
  expect(mockPlayer.play).toHaveBeenCalledTimes(2);
});

it('shows a still with a button when motion is reduced', async () => {
  render(element({ reduceMotion: true }));
  await pass(6500);
  expect(mockPlayer.play).not.toHaveBeenCalled();
  expect(onNext).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('video-continue'));
  expect(onNext).toHaveBeenCalledWith('finished', { variant: DEFAULT_VIDEO_ID, muted: false });
});

it('waits for the Reduce Motion setting, and survives a player that is released before it is paused', async () => {
  const { unmount } = render(element({ reduceMotion: null }));
  await pass(50);
  expect(mockPlayer.play).not.toHaveBeenCalled();
  screen.rerender(element({ reduceMotion: false }));
  await pass(50);
  expect(mockPlayer.play).toHaveBeenCalled();
  mockPlayer.pause.mockImplementationOnce(() => { throw new Error('released'); });
  expect(() => unmount()).not.toThrow();
});
