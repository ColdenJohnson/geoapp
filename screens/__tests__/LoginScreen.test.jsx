/* eslint-env jest */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockConfirmation = {
  confirm: jest.fn(),
};

const mockAppleCredentialFactory = jest.fn((token, secret) => ({
  providerId: 'apple.com',
  token,
  secret,
}));

const mockAuthInstance = {
  signInWithEmailAndPassword: jest.fn(),
  signInWithCredential: jest.fn(),
  signInWithPhoneNumber: jest.fn(),
  settings: {},
  currentUser: { getIdToken: jest.fn(() => Promise.resolve('token-123')) },
};

jest.mock('@react-native-firebase/auth', () => {
  const mock = jest.fn(() => mockAuthInstance);
  mock.AppleAuthProvider = {
    credential: mockAppleCredentialFactory,
  };
  return mock;
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(),
}));

jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(() => Promise.resolve({ isConnected: true, isInternetReachable: true })),
  addEventListener: jest.fn(() => jest.fn()),
}));

jest.mock('react-native-country-picker-modal', () => {
  const React = require('react');
  const MockCountryPicker = () => null;
  return {
    __esModule: true,
    default: MockCountryPicker,
    DARK_THEME: {},
    DEFAULT_THEME: {},
  };
});

const mockAppleSignInAsync = jest.fn();
const mockAppleIsAvailableAsync = jest.fn(() => Promise.resolve(true));

jest.mock('expo-apple-authentication', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');

  return {
    __esModule: true,
    isAvailableAsync: mockAppleIsAvailableAsync,
    signInAsync: mockAppleSignInAsync,
    AppleAuthenticationScope: {
      FULL_NAME: 'FULL_NAME',
      EMAIL: 'EMAIL',
    },
    AppleAuthenticationButtonType: {
      SIGN_IN: 'SIGN_IN',
    },
    AppleAuthenticationButtonStyle: {
      BLACK: 'BLACK',
      WHITE: 'WHITE',
    },
    AppleAuthenticationButton: ({ onPress, testID }) => (
      <Pressable onPress={onPress} testID={testID}>
        <Text>Sign in with Apple</Text>
      </Pressable>
    ),
  };
}, { virtual: true });

const mockDigestStringAsync = jest.fn(() => Promise.resolve('hashed-apple-nonce'));
const mockRandomUUID = jest.fn(() => 'raw-apple-nonce');

jest.mock('expo-crypto', () => ({
  __esModule: true,
  digestStringAsync: mockDigestStringAsync,
  randomUUID: mockRandomUUID,
  CryptoDigestAlgorithm: {
    SHA256: 'SHA-256',
  },
}), { virtual: true });

const auth = require('@react-native-firebase/auth');
const AsyncStorage = require('@react-native-async-storage/async-storage');
const NetInfo = require('@react-native-community/netinfo');
const LoginScreen = require('@/screens/LoginScreen').default;
const { AuthContext } = require('@/hooks/AuthContext');

function renderWithContext(ui, contextOverrides = {}) {
  const defaultValue = {
    user: null,
    setUser: jest.fn(),
    profile: null,
    setProfile: jest.fn(),
    loadingAuth: false,
  };

  const value = { ...defaultValue, ...contextOverrides };

  return {
    ...render(
      <AuthContext.Provider value={value}>
        {ui}
      </AuthContext.Provider>
    ),
    contextValue: value,
  };
}

describe('LoginScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConfirmation.confirm.mockReset();
    mockAppleCredentialFactory.mockClear();
    auth().signInWithEmailAndPassword.mockReset();
    auth().signInWithCredential.mockReset();
    auth().signInWithPhoneNumber.mockReset();
    auth().currentUser.getIdToken.mockReset();
    auth().currentUser.getIdToken.mockResolvedValue('token-123');
    NetInfo.fetch.mockResolvedValue({ isConnected: true, isInternetReachable: true });
    NetInfo.addEventListener.mockImplementation(() => jest.fn());
    mockAppleIsAvailableAsync.mockResolvedValue(true);
    mockAppleSignInAsync.mockReset();
    mockDigestStringAsync.mockReset();
    mockDigestStringAsync.mockResolvedValue('hashed-apple-nonce');
    mockRandomUUID.mockReset();
    mockRandomUUID.mockReturnValue('raw-apple-nonce');
  });

  it('starts on phone entry and only advances after a successful SMS request', async () => {
    auth().signInWithPhoneNumber.mockResolvedValue(mockConfirmation);

    const { getByTestId, getByText, queryByText } = renderWithContext(<LoginScreen />);

    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.changeText(getByTestId('phone-number-input'), '123');
    fireEvent.press(getByText('Continue').parent);
    expect(auth().signInWithPhoneNumber).not.toHaveBeenCalled();
    expect(queryByText('Verify your number')).toBeNull();

    fireEvent.changeText(getByTestId('phone-number-input'), '4155552671');
    fireEvent.press(getByText('Continue').parent);

    await waitFor(() =>
      expect(auth().signInWithPhoneNumber).toHaveBeenCalledWith('+14155552671')
    );
    expect(getByText('Verify your number')).toBeTruthy();
  });

  it('has the terms agreed by default, and unchecking them blocks login', async () => {
    const { getByTestId, getByText } = renderWithContext(<LoginScreen />);
    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    expect(getByTestId('terms-checkbox').props.accessibilityState.checked).toBe(true);
    fireEvent.press(getByTestId('terms-checkbox'));
    fireEvent.changeText(getByTestId('phone-number-input'), '4155552671');
    fireEvent.press(getByText('Continue').parent);
    expect(auth().signInWithPhoneNumber).not.toHaveBeenCalled();
  });

  it('keeps app verification for real numbers', async () => {
    auth().signInWithPhoneNumber.mockResolvedValue(mockConfirmation);
    const { getByTestId, getByText } = renderWithContext(<LoginScreen />);
    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.changeText(getByTestId('phone-number-input'), '4155552671');
    fireEvent.press(getByText('Continue').parent);
    await waitFor(() => expect(auth().signInWithPhoneNumber).toHaveBeenCalledWith('+14155552671'));
    expect(auth().settings.appVerificationDisabledForTesting).toBe(false);
  });

  it('disables app verification in dev for the e2e test number', async () => {
    auth().signInWithPhoneNumber.mockResolvedValue(mockConfirmation);
    const { getByTestId, getByText } = renderWithContext(<LoginScreen />);
    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.changeText(getByTestId('phone-number-input'), '6505553434');
    fireEvent.press(getByText('Continue').parent);
    await waitFor(() => expect(auth().signInWithPhoneNumber).toHaveBeenCalledWith('+16505553434'));
    expect(auth().settings.appVerificationDisabledForTesting).toBe(true);
  });

  it('stays on the phone screen and renders an inline error when SMS sending fails', async () => {
    auth().signInWithPhoneNumber.mockRejectedValue(new Error('Unable to send text'));

    const { getByTestId, getByText, findByText, queryByText } = renderWithContext(<LoginScreen />);

    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.changeText(getByTestId('phone-number-input'), '4155552671');
    fireEvent.press(getByText('Continue').parent);

    expect(await findByText('Unable to send text')).toBeTruthy();
    expect(queryByText('Verify your number')).toBeNull();
  });

  it('auto-confirms the code and stores the auth token once 6 digits are entered', async () => {
    auth().signInWithPhoneNumber.mockResolvedValue(mockConfirmation);
    mockConfirmation.confirm.mockResolvedValue({});
    auth().currentUser.getIdToken.mockResolvedValue('token-abc');

    const { getByTestId, getByText } = renderWithContext(<LoginScreen />);

    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.changeText(getByTestId('phone-number-input'), '4155552671');
    fireEvent.press(getByText('Continue').parent);

    await waitFor(() => expect(getByText('Verify your number')).toBeTruthy());

    fireEvent.changeText(getByTestId('sms-code-input'), '12345');
    expect(mockConfirmation.confirm).not.toHaveBeenCalled();

    fireEvent.changeText(getByTestId('sms-code-input'), '123456');

    await waitFor(() => expect(mockConfirmation.confirm).toHaveBeenCalledWith('123456'));
    expect(auth().currentUser.getIdToken).toHaveBeenCalled();
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('user_token', 'token-abc');
  });

  it('supports the email fallback login path', async () => {
    auth().signInWithEmailAndPassword.mockResolvedValue({});
    auth().currentUser.getIdToken.mockResolvedValue('token-email');

    const { getByTestId, getByText } = renderWithContext(<LoginScreen />);

    await waitFor(() => expect(NetInfo.fetch).toHaveBeenCalled());

    fireEvent.press(getByText('I need to log in with email'));
    fireEvent.changeText(getByTestId('email-input'), 'user@example.com');
    fireEvent.changeText(getByTestId('password-input'), 'secret');
    fireEvent.press(getByText('Log In').parent);

    await waitFor(() =>
      expect(auth().signInWithEmailAndPassword).toHaveBeenCalledWith('user@example.com', 'secret')
    );
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('user_token', 'token-email');
  });

  it('supports Apple sign-in on the phone entry screen', async () => {
    mockAppleSignInAsync.mockResolvedValue({ identityToken: 'apple-id-token' });
    auth().signInWithCredential.mockResolvedValue({});
    auth().currentUser.getIdToken.mockResolvedValue('token-apple');

    const { findByTestId } = renderWithContext(<LoginScreen />);

    const appleButton = await findByTestId('apple-sign-in-button');
    fireEvent.press(appleButton);

    await waitFor(() =>
      expect(mockDigestStringAsync).toHaveBeenCalledWith('SHA-256', 'raw-apple-nonce')
    );
    expect(auth.AppleAuthProvider.credential).toHaveBeenCalledWith('apple-id-token', 'raw-apple-nonce');
    await waitFor(() => expect(auth().signInWithCredential).toHaveBeenCalled());
    expect(AsyncStorage.setItem).toHaveBeenCalledWith('user_token', 'token-apple');
  });

  it('shows an offline banner when network connectivity is unavailable', async () => {
    NetInfo.fetch.mockResolvedValue({ isConnected: false, isInternetReachable: false });

    const { findByText } = renderWithContext(<LoginScreen />);

    expect(await findByText('No network connection. Reconnect to continue.')).toBeTruthy();
  });
});
