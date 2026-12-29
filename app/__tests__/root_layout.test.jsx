/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import 'react-native-gesture-handler/jestSetup';
import { Stack } from 'expo-router';
import RootLayout from '../_layout';

let mockAuth;
jest.mock('@/hooks/AuthContext', () => {
  const { createContext } = require('react');
  const AuthContext = createContext(null);
  return {
    AuthContext,
    ThemeContext: createContext('dark'),
    AuthProvider: ({ children }) => <AuthContext.Provider value={mockAuth}>{children}</AuthContext.Provider>,
  };
});
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: jest.fn() }));
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('@react-native-community/netinfo', () => ({ configure: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => 'true'),
  setItem: jest.fn(async () => {}),
}));
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: null })));
jest.mock('@/config/logging', () => ({}));
jest.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ useSessionTracking: jest.fn() }));
jest.mock('@/lib/uploadQueue', () => ({ initializeUploadQueue: jest.fn() }));
jest.mock('@/components/vote/VoteRewardPopup', () => () => null);
jest.mock('@/components/ui/UpdatePrompt', () => () => null);
jest.mock('@/components/ui/AchievementCelebrationModal', () => ({ AchievementCelebrationModal: () => null }));
jest.mock('@/screens/LoginScreen', () => () => null);
jest.mock('@/screens/BannedScreen', () => () => null);
jest.mock('@/screens/CreateUsernameScreen', () => {
  const { Text } = require('react-native');
  return () => <Text>username gate</Text>;
});

Stack.Screen = () => null; // jest.setup.js mocks Stack without it

const renderWith = async (auth) => {
  mockAuth = { user: { uid: 'abc' }, profile: null, loadingAuth: false, loadingProfile: false, ...auth };
  render(<RootLayout />);
  await act(async () => {});
};

describe('RootLayout when a signed-in user has no profile yet', () => {
  it('offers a retry instead of a blank screen when the first profile load fails', async () => {
    const retryProfileLoad = jest.fn();
    await renderWith({ loadingProfile: true, profileLoadFailed: true, retryProfileLoad });
    fireEvent.press(screen.getByText('Try again'));
    expect(retryProfileLoad).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('username gate')).toBeNull();
  });

  it('shows the username gate only once the profile has loaded without a handle', async () => {
    await renderWith({ profile: { uid: 'abc' } });
    expect(screen.getByText('username gate')).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
  });
});
