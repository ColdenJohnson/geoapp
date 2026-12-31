/* eslint-env jest */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { VIDEO } from '@/assets/onboarding/videos';

const mockPlayers = []; // the film, the tail, and again for every time the film is loaded
jest.mock('expo-video', () => ({
  VideoView: () => null,
  createVideoPlayer: (source) => {
    const listeners = [];
    const player = {
      source, play: jest.fn(), pause: jest.fn(), release: jest.fn(), currentTime: 0, muted: false, volume: 1, status: 'readyToPlay',
      addListener: (name, run) => { listeners.push([name, run]); return { remove: jest.fn() }; },
      emit: (name, event) => listeners.forEach(([own, run]) => { if (own === name) run(event); }),
    };
    mockPlayers.push(player);
    return player;
  },
}));
jest.mock('@/lib/onboarding/feel', () => ({ ...jest.requireActual('@/lib/onboarding/feel'), playCue: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));

const { playCue } = require('@/lib/onboarding/feel');
const { momentsAfter, takeFilmEnd } = require('../filmEnd');
const { closeFilm } = require('../filmSound');
const VideoStep = require('@/components/onboarding/steps/VideoStep').default;

const film = () => mockPlayers[0];
const tail = () => mockPlayers[1];
let onNext;
let onAppState;
const element = (props) => <VideoStep active onNext={onNext} reduceMotion={false} {...props} />;
const pass = (ms) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  VIDEO.cues.handoverMs = undefined; // the tests set their own
  const listeners = new Set();
  onAppState = (state) => [...listeners].forEach((run) => run(state));
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, run) => { listeners.add(run); return { remove: () => listeners.delete(run) }; });
  mockPlayers.length = 0;
  onNext = jest.fn();
  takeFilmEnd();
});
afterEach(() => {
  cleanup();
  closeFilm();
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

it('waits behind the card, then plays, and hands its last frame to the login page', async () => {
  render(element({ active: false }));
  await pass(100);
  expect(film().play).not.toHaveBeenCalled();
  screen.rerender(element());
  await pass(50);
  expect(film().play).toHaveBeenCalledTimes(1);
  film().currentTime = 0.01;
  await pass(20);
  expect(playCue).toHaveBeenCalledTimes(1); // the cue at 0
  act(() => { film().emit('playToEnd'); });
  expect(onNext.mock.calls).toEqual([['finished', { variant: VIDEO.id, muted: false, watched_pct: 100 }]]);
  expect(takeFilmEnd()).toMatchObject({ cues: { id: VIDEO.id } });
});

it('mutes without starting the haptics over', async () => {
  render(element());
  film().currentTime = 0.01;
  await pass(20);
  fireEvent.press(screen.getByTestId('video-mute'));
  expect(film().muted).toBe(true);
  await pass(100);
  expect(playCue).toHaveBeenCalledTimes(1);
  expect(film().play).toHaveBeenCalledTimes(1);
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
  expect(onNext.mock.calls).toEqual([['skipped', { variant: VIDEO.id, muted: false, watched_pct: 0 }]]);
  expect(takeFilmEnd()).toBeNull();
});

it('moves on when the video cannot start or fails', async () => {
  render(element());
  await pass(4200);
  expect(onNext.mock.calls).toEqual([['error', { variant: VIDEO.id, muted: false, watched_pct: 0 }]]);
  screen.unmount();
  onNext.mockClear();
  mockPlayers.length = 0;
  render(element({ active: false }));
  film().status = 'error'; // it failed behind the card
  screen.rerender(element());
  await pass(200);
  expect(onNext).toHaveBeenCalledWith('error', expect.anything());
});

it('pauses in the background and goes on afterwards', async () => {
  render(element());
  film().currentTime = 0.5;
  await pass(20);
  act(() => onAppState('background'));
  expect(film().pause).toHaveBeenCalled();
  await pass(10000);
  expect(onNext).not.toHaveBeenCalled();
  act(() => onAppState('active'));
  expect(film().play).toHaveBeenCalledTimes(2);
});

it('shows a still with a button when motion is reduced', async () => {
  render(element({ reduceMotion: true }));
  await pass(6500);
  expect(mockPlayers).toHaveLength(0);
  expect(onNext).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('video-continue'));
  expect(onNext).toHaveBeenCalledWith('finished', { variant: VIDEO.id, muted: false });
});

it('starts over from the replay button: picture, sound and haptics', async () => {
  render(element());
  film().currentTime = 0.01;
  await pass(20);
  fireEvent.press(screen.getByTestId('video-tap'));
  fireEvent.press(screen.getByTestId('video-replay'));
  fireEvent.press(screen.getByTestId('video-replay'));
  await pass(500);
  expect(mockPlayers).toHaveLength(4); // one new film and tail
  expect([film().release, tail().release].map((run) => run.mock.calls.length)).toEqual([1, 1]);
  expect(onNext).not.toHaveBeenCalled();
  const again = mockPlayers[2];
  expect(again.play).toHaveBeenCalledTimes(1);
  expect(again.volume).toBe(1);
  playCue.mockClear();
  again.currentTime = 0.01;
  await pass(20);
  expect(playCue).toHaveBeenCalledTimes(1);
  act(() => { again.emit('playToEnd'); });
  expect(onNext).toHaveBeenCalledTimes(1);
});

it('gives the login page the notes of the music, by where the film really was', async () => {
  const cues = { ...VIDEO.cues, handoverMs: 1000, tail: { startMs: 900, durationMs: 5000, accentsMs: [1200, 2000, 3100] } };
  render(element());
  film().currentTime = 1.05;
  act(() => { film().emit('playToEnd'); });
  const now = Date.now();
  expect(momentsAfter(cues, 3).map((time) => time - now)).toEqual([150, 950, 2050]);
  delete cues.tail.accentsMs; // spread over the first half
  const even = momentsAfter(cues, 2).map((time) => time - now + 1050);
  expect(even).toEqual([2225, 3450]);
});

it('waits for the Reduce Motion setting', async () => {
  render(element({ reduceMotion: null }));
  await pass(50);
  expect(mockPlayers).toHaveLength(0);
  screen.rerender(element({ reduceMotion: false }));
  await pass(50);
  expect(film().play).toHaveBeenCalled();
});

describe('the sound', () => {
  const { startMs, durationMs, volume } = VIDEO.cues.tail;
  // Plays the film, with a phone that needs about 200 ms to start the tail. It finds that out with a silent rehearsal.
  const start = async () => {
    render(element({ active: false }));
    tail().status = 'loading';
    screen.rerender(element());
    await pass(500);
    expect(tail().play).not.toHaveBeenCalled(); // loading time doesn't count
    tail().status = 'readyToPlay';
    await pass(20);
    expect(tail().volume).toBe(0);
    expect(tail().play).toHaveBeenCalledTimes(1);
    await pass(200);
    tail().currentTime = 0.01;
    await pass(20);
    expect(tail().currentTime).toBe(0);
    expect(tail().pause).toHaveBeenCalledTimes(1);
    tail().play.mockClear();
    tail().pause.mockClear();
  };
  const at = async (ms) => { film().currentTime = ms / 1000; await pass(20); };
  const skip = () => {
    fireEvent.press(screen.getByTestId('video-tap'));
    fireEvent.press(screen.getByTestId('video-skip'));
  };
  const filmEnds = () => act(() => film().emit('playToEnd'));
  const HANDOVER = startMs + 700;
  // The film gives the picture to the login page, and OnboardingHost takes its screen away.
  const watchUntilHandover = async (handoverMs = HANDOVER) => {
    VIDEO.cues.handoverMs = handoverMs;
    await start();
    await at(handoverMs - 200);
    await at(handoverMs + 5);
    screen.unmount();
  };
  const isSilent = () => expect([film().release.mock.calls.length, tail().release.mock.calls.length]).toEqual([1, 1]);
  const isAlive = () => expect([film().release, tail().release].some((run) => run.mock.calls.length)).toBe(false);

  it('hands the picture over at handoverMs, while the film’s sound plays to its end', async () => {
    VIDEO.cues.handoverMs = HANDOVER;
    await start();
    await at(HANDOVER - 200);
    expect(onNext).not.toHaveBeenCalled();
    await at(HANDOVER + 5);
    expect(onNext.mock.calls).toEqual([['finished', { variant: VIDEO.id, muted: false, watched_pct: 100 }]]);
    expect(takeFilmEnd()).toBe(VIDEO);
    screen.unmount();
    await pass(1000);
    expect(film().pause).not.toHaveBeenCalled();
    isAlive();
    filmEnds();
    expect(film().release).toHaveBeenCalledTimes(1);
    expect(tail().pause).not.toHaveBeenCalled(); // and it holds the audio session, so the user's music waits
    expect(onNext).toHaveBeenCalledTimes(1);
    tail().emit('playToEnd');
    isSilent();
    await pass(durationMs + 10000);
    isSilent();
  });

  it('plays no haptics after the handover', async () => {
    const { haptics } = VIDEO.cues;
    const last = haptics[haptics.length - 1].t;
    await watchUntilHandover(last - 100);
    playCue.mockClear();
    await at(last);
    expect(playCue).not.toHaveBeenCalled();
  });

  it('starts the tail once, at its place in the film', async () => {
    await start();
    expect(tail().source).toBe(VIDEO.tail);
    await at(startMs - 250);
    expect(tail().play).not.toHaveBeenCalled();
    await at(startMs - 180); // early by the time it needs
    expect(tail().play).toHaveBeenCalledTimes(1);
    expect(tail().volume).toBe(volume);
    await at(startMs + 25);
    expect(tail().play).toHaveBeenCalledTimes(1);
  });

  it('loads it behind the card, but plays nothing there, which would stop the user’s own music', async () => {
    render(element({ active: false }));
    await pass(100);
    expect(mockPlayers).toHaveLength(2);
    expect(tail().play).not.toHaveBeenCalled();
  });

  it('starts the tail in time when the picture was handed over before', async () => {
    await watchUntilHandover(startMs - 300);
    expect(tail().play).not.toHaveBeenCalled();
    await at(startMs + 5);
    expect(tail().play).toHaveBeenCalledTimes(1);
  });

  it('moves the words on the login page along with a tail that started late', async () => {
    VIDEO.cues.handoverMs = HANDOVER;
    await start();
    await at(startMs + 5);
    tail().currentTime = (HANDOVER - startMs - 120) / 1000; // 120 ms behind
    await at(HANDOVER);
    const [first] = momentsAfter(VIDEO.cues, 6);
    const off = first - Date.now() - (VIDEO.cues.tail.accentsMs[0] - HANDOVER + 120);
    expect(Math.abs(off)).toBeLessThanOrEqual(20); // read on a frame, up to 20 ms ago
  });

  it('never releases the film while its picture shows', async () => {
    await start();
    await at(startMs + 5);
    filmEnds(); // no handoverMs: the login page starts here
    expect(film().release).not.toHaveBeenCalled();
    screen.unmount();
    expect(film().release).toHaveBeenCalledTimes(1);
    expect(tail().release).not.toHaveBeenCalled();
  });

  it('plays no tail after a skip', async () => {
    await start();
    await at(5000);
    skip();
    await pass(450);
    await at(startMs + 5);
    screen.unmount();
    expect(tail().play).not.toHaveBeenCalled();
    isSilent();
  });

  it('fades both out when the film is skipped or left while the tail plays', async () => {
    await start();
    await at(startMs + 5);
    skip();
    await pass(200);
    expect(film().volume).toBeCloseTo(0.5, 0);
    expect(tail().volume).toBeCloseTo(0.5, 0);
    screen.unmount();
    isAlive();
    await pass(300);
    isSilent();
  });

  it('mutes both, and a muted film stops at the handover', async () => {
    VIDEO.cues.handoverMs = HANDOVER;
    await start();
    await at(startMs + 5);
    fireEvent.press(screen.getByTestId('video-mute'));
    expect([film().muted, tail().muted]).toEqual([true, true]);
    fireEvent.press(screen.getByTestId('video-mute'));
    expect([film().muted, tail().muted]).toEqual([false, false]);
    fireEvent.press(screen.getByTestId('video-mute'));
    await at(HANDOVER + 5);
    screen.unmount();
    isSilent();
  });

  it.each([['while the film’s sound still plays', false], ['during the tail', true]])('fades out when the login is done %s', async (_, isOver) => {
    await watchUntilHandover();
    if (isOver) filmEnds();
    closeFilm(); // OnboardingHost, when the flow moves on
    closeFilm();
    await pass(380);
    expect(tail().volume).toBeCloseTo(0.1);
    expect(tail().release).not.toHaveBeenCalled();
    await pass(100);
    isSilent();
  });

  it('stops both in the background after the handover, for good', async () => {
    await watchUntilHandover(startMs - 300);
    act(() => onAppState('inactive')); // Control Center: it goes on
    isAlive();
    act(() => onAppState('background'));
    isSilent();
    act(() => onAppState('active'));
    await at(startMs + 5);
    expect(tail().play).not.toHaveBeenCalled();
    expect(mockPlayers).toHaveLength(2);
  });

  it('goes on with the film after the background, but not with a tail that had started', async () => {
    await start();
    await at(startMs + 5);
    act(() => onAppState('inactive'));
    expect(tail().pause).toHaveBeenCalledTimes(1);
    act(() => onAppState('active'));
    expect(tail().play).toHaveBeenCalledTimes(2);
    act(() => onAppState('inactive'));
    act(() => onAppState('background'));
    act(() => onAppState('active'));
    await at(startMs + 500);
    expect(film().play).toHaveBeenCalledTimes(3);
    expect(tail().play).toHaveBeenCalledTimes(2);
    expect(tail().release).toHaveBeenCalledTimes(1);
  });

  it('is released if its end never comes, e.g. after a phone call', async () => {
    await watchUntilHandover();
    await pass(durationMs + 5000);
    isSilent();
  });
});
