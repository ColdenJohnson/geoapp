/* eslint-env jest */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import PermissionPrimer from '../PermissionPrimer';
import ResolvingGate from '../ResolvingGate';
import StepScreen from '../StepScreen';
import Slogans from '../Slogans';
import { StepContext } from '../stepContext';
import WordsIn from '../WordsIn';
import { AuthContext } from '@/hooks/AuthContext';

const mockSignOut = jest.fn(async () => {});
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ signOut: mockSignOut })));
const mockTrack = jest.fn();
jest.mock('@/lib/analytics', () => ({ trackStep: (...args) => mockTrack(...args) }));
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext(null) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));

const Haptics = require('expo-haptics');

let clock = Date.now();
beforeEach(() => {
  jest.useFakeTimers();
  clock += 3600 * 1000; // past the haptics floor of the test before
  jest.setSystemTime(clock);
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());
const wait = (ms) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

describe('PermissionPrimer', () => {
  const copy = (n) => ({ title: `Card ${n}`, quietLabel: `No ${n}`, loudLabel: `Yes ${n}` });
  const setup = (status) => {
    const request = jest.fn(async () => ({ status }));
    const onResult = jest.fn();
    render(<PermissionPrimer card={copy(0)} declines={[copy(1), copy(2)]} request={request} onResult={onResult} />);
    return { request, onResult };
  };

  it('never reaches the system prompt after no, no, no', async () => {
    const { request, onResult } = setup('granted');
    fireEvent.press(screen.getByLabelText('No 0'));
    fireEvent.press(screen.getByLabelText('No 1'));
    expect(onResult).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('No 2'));
    expect(onResult).toHaveBeenCalledWith('declined', { declines: 2 });
    expect(request).not.toHaveBeenCalled();
  });

  it('reports a no that brings up another card, and leaves the last answer to the step', () => {
    render(<PermissionPrimer stepId="contacts" card={copy(0)} declines={[copy(1), copy(2)]} request={jest.fn()} onResult={jest.fn()} />);
    ['No 0', 'No 1', 'No 2'].forEach((label) => fireEvent.press(screen.getByLabelText(label)));
    expect(mockTrack.mock.calls.map(([name]) => name)).toEqual(['onb_contacts_no1', 'onb_contacts_no2']);
  });

  it.each([['granted', 'granted'], ['limited', 'limited'], ['denied', 'denied_ios']])('system says %s after one no: %s', async (status, result) => {
    const { request, onResult } = setup(status);
    fireEvent.press(screen.getByLabelText('No 0'));
    fireEvent.press(screen.getByLabelText('Yes 1'));
    fireEvent.press(screen.getByLabelText('Yes 1'));
    await wait(0);
    expect(request).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls).toEqual([[result, { declines: 1 }]]);
  });
});

describe('the back button', () => {
  const inStep = (child, onBack) => render(<StepContext.Provider value={{ active: true, leaving: false, reduceMotion: false, onBack }}>{child}</StepContext.Provider>);
  const press = () => fireEvent.press(screen.getByTestId('onb-back'));

  it('goes to the step before by itself, or does what the step wants, or is not there', () => {
    const toStepBefore = jest.fn();
    const inside = jest.fn();
    inStep(<StepScreen heading="Hi" />, toStepBefore);
    press();
    expect(toStepBefore).toHaveBeenCalledTimes(1);
    screen.unmount();
    inStep(<StepScreen heading="Hi" onBack={inside} />, toStepBefore);
    press();
    expect(inside).toHaveBeenCalledTimes(1);
    expect(toStepBefore).toHaveBeenCalledTimes(1);
    screen.unmount();
    inStep(<StepScreen heading="Hi" onBack={null} />, toStepBefore);
    expect(screen.queryByTestId('onb-back')).toBeNull();
    screen.unmount();
    inStep(<StepScreen heading="Hi" />);
    expect(screen.queryByTestId('onb-back')).toBeNull();
  });

  it('goes from the second permission card to the first', () => {
    render(<PermissionPrimer card={{ title: 'One', quietLabel: 'No', loudLabel: 'Yes' }} declines={[{ title: 'Two', quietLabel: 'No, no', loudLabel: 'Yes' }]} onResult={jest.fn()} />);
    expect(screen.queryByTestId('onb-back')).toBeNull();
    fireEvent.press(screen.getByLabelText('No'));
    expect(screen.getByText(/Two/)).toBeTruthy();
    press();
    expect(screen.queryByText(/Two/)).toBeNull();
  });
});

describe('WordsIn', () => {
  it('is one sentence for VoiceOver, ticks on the first and last word, and says when it is done', async () => {
    const onDone = jest.fn();
    render(<WordsIn text="Know when it’s your turn" accentWord="your" onDone={onDone} />);
    expect(screen.getByLabelText('Know when it’s your turn')).toBeTruthy();
    await wait(539);
    expect(onDone).not.toHaveBeenCalled();
    await wait(2);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it('has no stagger and no haptics with Reduce Motion', async () => {
    const onDone = jest.fn();
    render(
      <StepContext.Provider value={{ active: true, leaving: false, reduceMotion: true }}>
        <WordsIn text="one two three four" onDone={onDone} />
      </StepContext.Provider>,
    );
    await wait(151);
    expect(onDone).toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });
});

describe('Slogans', () => {
  const WORDS = ['FORGET', 'THE', 'SCROLL.', 'REMEMBER', 'FEELING.', 'GO', 'OUTSIDE.', 'BRING', 'PROOF.'];
  const BEAT = 468.75;
  // In small steps: each word sets the timer for the next one.
  const play = async (ms) => {
    for (let left = ms; left > 0; left -= 25) await wait(Math.min(25, left));
  };
  const element = (context, props) => (
    <StepContext.Provider value={{ active: true, leaving: false, reduceMotion: false, ...context }}>
      <Slogans startAt={Date.now()} width={350} height={250} {...props} />
    </StepContext.Provider>
  );
  const setup = (context, props) => {
    render(element(context, props));
    WORDS.forEach((word) => { fireEvent(screen.getByText(word), 'layout', { nativeEvent: { layout: { width: word.length * 70 } } }); });
  };
  const shown = () => WORDS.filter((word) => screen.queryByText(word)).join(' ');
  const taps = () => Haptics.impactAsync.mock.calls.length;

  it('shows one slogan at a time, a word a beat, each slogan in place of the last, in a loop', async () => {
    setup();
    expect(screen.getByLabelText('Forget the scroll. Remember the feeling. Go outside. Bring proof.')).toBeTruthy();
    await play(5);
    const seen = [shown()];
    for (let beat = 1; beat <= 16; beat += 1) {
      await play(BEAT);
      seen.push(shown());
    }
    expect(seen).toEqual([
      'FORGET', 'FORGET THE', 'FORGET THE SCROLL.', 'FORGET THE SCROLL.',
      'REMEMBER', 'THE REMEMBER', 'THE REMEMBER FEELING.', 'THE REMEMBER FEELING.',
      'GO', 'GO OUTSIDE.', 'GO OUTSIDE.', 'GO OUTSIDE.',
      'BRING', 'BRING PROOF.', 'BRING PROOF.', 'BRING PROOF.',
      'FORGET',
    ]);
  });

  it('taps with every word of the first loop, then never again', async () => {
    setup();
    await play(5);
    expect(taps()).toBe(1);
    await play(BEAT * 2);
    expect(taps()).toBe(3);
    await play(BEAT * 14);
    expect(taps()).toBe(10);
    await play(BEAT * 32);
    expect(taps()).toBe(10);
  });

  it('is as wide as the page, or smaller to fit its height', async () => {
    const tall = () => ['FORGET', 'THE', 'SCROLL.'].reduce((sum, word) => sum + StyleSheet.flatten(screen.getByText(word).props.style).fontSize * 0.8, 0);
    setup();
    await play(BEAT * 2 + 5);
    expect(tall()).toBeCloseTo(250);
    screen.unmount();
    setup({}, { height: 1000 });
    await play(BEAT * 2 + 5);
    ['FORGET', 'THE', 'SCROLL.'].forEach((word) => {
      expect(StyleSheet.flatten(screen.getByText(word).props.style).fontSize * word.length * 0.7).toBeCloseTo(343);
    });
  });

  it('waits for the film, pauses under the email sheet, and goes on without a second tap', async () => {
    const startAt = Date.now();
    setup({}, { startAt: null });
    await play(3000);
    expect(shown()).toBe('');
    screen.rerender(element({}, { startAt: startAt + 3000 }));
    await play(BEAT + 5);
    expect([shown(), taps()]).toEqual(['FORGET THE', 2]);
    screen.rerender(element({}, { startAt: startAt + 3000, paused: true }));
    await play(5000);
    expect([shown(), taps()]).toEqual(['FORGET THE', 2]);
    screen.rerender(element({}, { startAt: startAt + 3000 }));
    await play(5);
    expect(taps()).toBe(2);
    await play(BEAT);
    expect([shown(), taps()]).toEqual(['FORGET THE SCROLL.', 3]);
  });

  it('with Reduce Motion shows whole slogans, 3 s each, and no haptics', async () => {
    setup({ reduceMotion: true });
    await play(5);
    expect(shown()).toBe('FORGET THE SCROLL.');
    await play(3000);
    expect(shown()).toBe('THE REMEMBER FEELING.');
    expect(taps()).toBe(0);
  });
});

describe('ResolvingGate', () => {
  const setup = (auth) => render(<AuthContext.Provider value={auth}><ResolvingGate /></AuthContext.Provider>);

  it('is quiet, then offers a retry after 8 s', async () => {
    setup({ profileError: false, retryProfile: jest.fn() });
    await wait(7900);
    expect(screen.queryByText('Try again')).toBeNull();
    await wait(200);
    expect(screen.getByText('Try again')).toBeTruthy();
  });

  it('offers a retry and a way out as soon as the load fails', () => {
    const retryProfile = jest.fn();
    setup({ profileError: true, retryProfile });
    fireEvent.press(screen.getByText('Try again'));
    expect(retryProfile).toHaveBeenCalled();
    fireEvent.press(screen.getByText('Log out'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});
