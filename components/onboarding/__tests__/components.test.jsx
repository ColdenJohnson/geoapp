/* eslint-env jest */
import React from 'react';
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
  const lines = ['GO OUTSIDE.', 'BRING PROOF.'];
  const setup = (context) => {
    const onWord = jest.fn();
    render(
      <StepContext.Provider value={{ active: true, leaving: false, reduceMotion: false, ...context }}>
        <Slogans lines={lines} width={350} height={300} onWord={onWord} />
      </StepContext.Provider>,
    );
    ['GO', 'OUTSIDE.', 'BRING', 'PROOF.'].forEach((word) => {
      fireEvent(screen.getByText(word), 'layout', { nativeEvent: { layout: { width: word.length * 70 } } });
    });
    return onWord;
  };

  it('brings a word every beat, loops, and buzzes in the first loop only', async () => {
    const onWord = setup();
    expect(screen.getByText('GO')).toBeTruthy();
    expect(screen.queryByText('OUTSIDE.')).toBeNull();
    await wait(500);
    expect(screen.getByText('OUTSIDE.')).toBeTruthy();
    await wait(1000);
    await wait(260);
    expect(screen.getByLabelText('BRING PROOF.')).toBeTruthy();
    await wait(500);
    await wait(1000);
    await wait(260);
    expect(screen.getByLabelText('GO OUTSIDE.')).toBeTruthy();
    expect(onWord).toHaveBeenCalledTimes(5);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(4);
  });

  it('shows a whole line every 3 s with Reduce Motion, and stops when covered', async () => {
    setup({ reduceMotion: true });
    expect(screen.getByText('OUTSIDE.')).toBeTruthy();
    await wait(3000);
    expect(screen.getByText('PROOF.')).toBeTruthy();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    screen.unmount();
    setup({ active: false });
    await wait(5000);
    expect(screen.getByLabelText('GO OUTSIDE.')).toBeTruthy();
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
