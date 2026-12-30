/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockAuth = {
  settings: {},
  signInWithPhoneNumber: jest.fn(),
  verifyPhoneNumber: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signInWithCredential: jest.fn(),
  signOut: jest.fn(async () => {}),
  currentUser: { linkWithCredential: jest.fn(), getIdToken: jest.fn(async () => 'token') },
};
jest.mock('@react-native-firebase/auth', () => {
  const auth = () => mockAuth;
  auth.PhoneAuthProvider = { credential: (id, code) => ({ id, code }) };
  auth.AppleAuthProvider = { credential: (token, nonce) => ({ token, nonce }) };
  return auth;
});
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: true })) }));
jest.mock('react-native-country-picker-modal', () => ({ __esModule: true, default: () => null, DARK_THEME: {}, DEFAULT_THEME: {} }));
jest.mock('expo-apple-authentication', () => {
  const { Text } = require('react-native');
  return {
    isAvailableAsync: jest.fn(async () => true),
    signInAsync: jest.fn(),
    AppleAuthenticationScope: {},
    AppleAuthenticationButtonType: {},
    AppleAuthenticationButtonStyle: {},
    AppleAuthenticationButton: ({ onPress, testID }) => <Text testID={testID} onPress={onPress}>Apple</Text>,
  };
});
jest.mock('@/components/onboarding/auth/filmSound', () => ({ closeFilm: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'raw', digestStringAsync: async () => 'hashed', CryptoDigestAlgorithm: {} }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@/lib/onboarding/api', () => ({ syncPhone: jest.fn(async () => ({ ok: true })) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));

const NetInfo = require('@react-native-community/netinfo');
const Apple = require('expo-apple-authentication');
const { trackStep } = require('@/lib/analytics');
const { syncPhone } = require('@/lib/onboarding/api');
const { setBanned } = require('@/lib/banned');

let steps; // fresh modules per test: the pending code and the typed number live in them
let onNext;
let onBack;
let onSkip;
const flow = { get: jest.fn(), set: jest.fn() };
const confirm = jest.fn();
const failWith = (code) => Object.assign(new Error(code), { code });
const flush = () => act(async () => { await jest.advanceTimersByTimeAsync(0); });
const show = async (name) => {
  const Step = steps[name];
  render(<Step active onNext={onNext} onSkip={onSkip} onBack={onBack} flow={flow} reduceMotion={false} />);
  await flush();
};
const typeNumber = (text) => fireEvent.changeText(screen.getByTestId('phone-number-input'), text);
const press = async (id) => { fireEvent.press(screen.getByTestId(id)); await flush(); };
const typeCode = async (text) => { fireEvent.changeText(screen.getByTestId('sms-code-input'), text); await flush(); };

beforeAll(() => {
  steps = {
    Login: require('@/components/onboarding/steps/LoginStep').default,
    Number: require('@/components/onboarding/steps/NumberStep').default,
    Code: require('@/components/onboarding/steps/CodeStep').default,
    PhoneLink: require('@/components/onboarding/steps/PhoneLinkStep').default,
  };
});
let start = Date.parse('2026-12-30');
beforeEach(() => {
  start += 3600_000; // an hour later each time, so no text is "recent"
  jest.useFakeTimers({ now: start });
  jest.clearAllMocks();
  confirm.mockReset();
  mockAuth.signInWithPhoneNumber.mockReset().mockResolvedValue({ confirm });
  mockAuth.verifyPhoneNumber.mockReset().mockResolvedValue({ verificationId: 'v1' });
  mockAuth.currentUser.linkWithCredential.mockReset();
  require('../NumberForm').clearDraft();
  onNext = jest.fn();
  onBack = jest.fn();
  onSkip = jest.fn();
  setBanned(false);
});
afterEach(() => jest.useRealTimers());

const requestCode = async () => {
  await show('Number');
  typeNumber('6505553434');
  await press('number-next');
  screen.unmount();
};

describe('number', () => {
  it('sends E.164 once, also on a double tap', async () => {
    await show('Number');
    typeNumber('4155550100');
    fireEvent.press(screen.getByTestId('number-next'));
    fireEvent.press(screen.getByTestId('number-next'));
    await flush();
    expect(mockAuth.signInWithPhoneNumber.mock.calls).toEqual([['+14155550100']]);
    expect(onNext.mock.calls).toEqual([['sent']]);
    expect(trackStep).toHaveBeenCalledWith('code_requested');
  });

  it('turns app verification off for the test number only', async () => {
    await requestCode();
    expect(mockAuth.settings.appVerificationDisabledForTesting).toBe(true);
    await show('Number');
    typeNumber('4155550100');
    await press('number-next');
    expect(mockAuth.settings.appVerificationDisabledForTesting).toBe(false);
  });

  it('keeps the number on the way back, and sends no second text for it within 30 s', async () => {
    await requestCode();
    await show('Number');
    expect(screen.getByTestId('phone-number-input').props.value).toBe('(650) 555-3434');
    await press('number-next');
    expect(mockAuth.signInWithPhoneNumber).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['auth/invalid-phone-number', 'That number doesn’t look right.'],
    ['auth/too-many-requests', 'Too many tries. Give it a few minutes.'],
    ['auth/network-request-failed', 'No connection. Try again when you’re back online.'],
  ])('%s: says so and stays', async (code, text) => {
    mockAuth.signInWithPhoneNumber.mockRejectedValue(failWith(code));
    await requestCode();
    await show('Number');
    await press('number-next');
    expect(screen.getByTestId('form-status')).toHaveTextContent(text);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('asks Firebase nothing when the number is too short or the phone is offline', async () => {
    await show('Number');
    typeNumber('415555');
    await press('number-next');
    expect(screen.getByTestId('form-status')).toHaveTextContent('That number doesn’t look right.');
    typeNumber('4155550100');
    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false });
    await press('number-next');
    expect(screen.getByTestId('form-status')).toHaveTextContent(/No connection/);
    expect(mockAuth.signInWithPhoneNumber).not.toHaveBeenCalled();
  });

  it('has the legal line', async () => {
    await show('Number');
    expect(screen.getByText(/13 or older/)).toBeTruthy();
  });
});

describe('code', () => {
  it('checks itself once on the sixth digit', async () => {
    await requestCode();
    onNext.mockClear();
    await show('Code');
    expect(screen.getByText('Sent to +1 650 555 3434')).toBeTruthy();
    await typeCode('12345');
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByTestId('sms-code-input'), '123456');
    fireEvent.changeText(screen.getByTestId('sms-code-input'), '123456');
    await flush();
    expect(confirm.mock.calls).toEqual([['123456']]);
    expect(onNext.mock.calls).toEqual([['verified']]);
    expect(screen.getByTestId('form-status')).toHaveTextContent('You’re in');
  });

  it('clears a wrong code and takes the next one', async () => {
    await requestCode();
    onNext.mockClear();
    confirm.mockRejectedValueOnce(failWith('auth/invalid-verification-code'));
    await show('Code');
    await typeCode('000000');
    expect(screen.getByTestId('form-status')).toHaveTextContent('Wrong code. Try again.');
    expect(screen.getByTestId('sms-code-input').props.value).toBe('');
    await typeCode('123456');
    expect(onNext).toHaveBeenCalledWith('verified');
  });

  it('keeps the code when offline, to try again', async () => {
    await requestCode();
    onNext.mockClear();
    await show('Code');
    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false });
    await typeCode('123456');
    expect(screen.getByTestId('sms-code-input').props.value).toBe('123456');
    await press('code-retry');
    expect(onNext).toHaveBeenCalledWith('verified');
  });

  it('offers a new text after 30 s, or at once when the code expired', async () => {
    await requestCode();
    await show('Code');
    expect(screen.queryByTestId('code-resend')).toBeNull();
    await act(async () => { await jest.advanceTimersByTimeAsync(30500); });
    await press('code-resend');
    expect(mockAuth.signInWithPhoneNumber).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('code-resend')).toBeNull();
    confirm.mockRejectedValueOnce(failWith('auth/session-expired'));
    await typeCode('123456');
    expect(screen.getByTestId('form-status')).toHaveTextContent('That code expired. Get a new one.');
    expect(screen.getByTestId('code-resend')).toBeTruthy();
  });
});

describe('login', () => {
  it('goes to the number, and never offers an email sign-up', async () => {
    await show('Login');
    expect(trackStep).toHaveBeenCalledWith('login_viewed');
    expect(screen.getByText(/13 or older/)).toBeTruthy();
    await press('login-phone');
    expect(onNext.mock.calls).toEqual([['phone']]);
    expect(screen.queryByText(/sign up with email/i)).toBeNull();
  });

  it('offers the film again, and has no text from before', async () => {
    await show('Login');
    expect(screen.queryByText(/side quests with your friends/i)).toBeNull();
    expect(screen.getByText('I need to log in with email')).toBeTruthy();
    await press('login-replay');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('logs in with email, and says when it is wrong', async () => {
    await show('Login');
    await press('login-email');
    fireEvent.changeText(screen.getByTestId('email-input'), ' a@example.test ');
    fireEvent.changeText(screen.getByTestId('password-input'), 'secret');
    mockAuth.signInWithEmailAndPassword.mockRejectedValueOnce(failWith('auth/invalid-credential'));
    await press('email-submit');
    expect(screen.getByTestId('form-status')).toHaveTextContent('That email and password don’t match.');
    mockAuth.signInWithEmailAndPassword.mockResolvedValueOnce({});
    await press('email-submit');
    expect(mockAuth.signInWithEmailAndPassword).toHaveBeenLastCalledWith('a@example.test', 'secret');
    expect(onNext.mock.calls).toEqual([['email']]);
  });

  it('signs in with Apple and keeps the name', async () => {
    Apple.signInAsync.mockResolvedValueOnce({ identityToken: 'id', fullName: { givenName: 'Ada', familyName: 'Example' } });
    await show('Login');
    await press('apple-sign-in-button');
    expect(Apple.signInAsync.mock.calls[0][0].nonce).toBe('hashed');
    expect(mockAuth.signInWithCredential).toHaveBeenCalledWith({ token: 'id', nonce: 'raw' });
    expect(flow.set).toHaveBeenCalledWith('appleName', 'Ada Example');
    expect(onNext).toHaveBeenCalledWith('apple');
  });

  it('stays quiet when Apple’s sheet is closed', async () => {
    Apple.signInAsync.mockRejectedValueOnce(failWith('ERR_REQUEST_CANCELED'));
    await show('Login');
    await press('apple-sign-in-button');
    expect(screen.queryByTestId('form-status')).toBeNull();
    expect(onNext).not.toHaveBeenCalled();
  });
});

describe('phone_link', () => {
  const link = async () => {
    await show('PhoneLink');
    typeNumber('4155550100');
    await press('number-next');
  };

  it('links the number, refreshes the token, then tells the server', async () => {
    await link();
    expect(mockAuth.signInWithPhoneNumber).not.toHaveBeenCalled(); // that would switch accounts
    await typeCode('123456');
    expect(mockAuth.currentUser.linkWithCredential).toHaveBeenCalledWith({ id: 'v1', code: '123456' });
    expect(mockAuth.currentUser.getIdToken).toHaveBeenCalledWith(true);
    expect(syncPhone).toHaveBeenCalledTimes(1);
    await act(async () => { await jest.advanceTimersByTimeAsync(700); });
    expect(onNext.mock.calls).toEqual([['linked']]);
    expect(trackStep).not.toHaveBeenCalledWith('code_requested'); // that one counts sign-ins
  });

  it('explains a number that has an account, and offers to log out or skip', async () => {
    mockAuth.currentUser.linkWithCredential.mockRejectedValueOnce(failWith('auth/credential-already-in-use'));
    await link();
    await typeCode('123456');
    expect(screen.getByTestId('form-status')).toHaveTextContent(/already has an account/);
    await press('phone-link-logout');
    expect(mockAuth.signOut).toHaveBeenCalled();
    await press('phone-link-skip');
    expect(onSkip).toHaveBeenCalled();
  });

  it('counts a phone that was linked before as done', async () => {
    mockAuth.currentUser.linkWithCredential.mockRejectedValueOnce(failWith('auth/provider-already-linked'));
    await link();
    await typeCode('123456');
    await act(async () => { await jest.advanceTimersByTimeAsync(700); });
    expect(onNext).toHaveBeenCalledWith('linked');
  });

  it('skips in one tap', async () => {
    await show('PhoneLink');
    await press('phone-link-skip');
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
