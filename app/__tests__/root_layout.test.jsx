/* eslint-env jest */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import 'react-native-gesture-handler/jestSetup';
import { router, Stack } from 'expo-router';
import RootLayout from '../_layout';

let mockAuth;
let mockPhase;
jest.mock('@/hooks/AuthContext', () => {
  const { createContext } = require('react');
  const AuthContext = createContext(null);
  return {
    AuthContext,
    ThemeContext: createContext('dark'),
    AuthProvider: ({ children }) => <AuthContext.Provider value={mockAuth}>{children}</AuthContext.Provider>,
  };
});
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('@react-native-community/netinfo', () => ({ configure: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => 'true'),
  setItem: jest.fn(async () => {}),
}));
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: null })));
jest.mock('@/config/logging', () => ({}));
jest.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: jest.fn() }));
jest.mock('@/lib/analytics', () => ({ useSessionTracking: jest.fn(), useStepSending: jest.fn() }));
jest.mock('@/lib/profilePhoto', () => ({ resumeProfilePhoto: jest.fn() }));
jest.mock('@/lib/uploadQueue', () => ({ initializeUploadQueue: jest.fn() }));
jest.mock('@/hooks/useOnboarding', () => ({
  OnboardingProvider: ({ children }) => children,
  useOnboarding: () => ({ phase: mockPhase }),
}));
jest.mock('@/components/onboarding/OnboardingHost', () => {
  const { Text } = require('react-native');
  return () => <Text>onboarding host</Text>;
});
jest.mock('@/components/vote/VoteRewardPopup', () => {
  const { Text } = require('react-native');
  return () => <Text>vote reward</Text>;
});
jest.mock('@/components/ui/UpdatePrompt', () => {
  const { Text } = require('react-native');
  return ({ enabled }) => <Text>{`update prompt ${enabled}`}</Text>;
});
jest.mock('@/components/ui/AchievementCelebrationModal', () => {
  const { Text } = require('react-native');
  return { AchievementCelebrationModal: ({ visible }) => <Text>{`achievement ${visible}`}</Text> };
});
jest.mock('@/screens/BannedScreen', () => () => null);
jest.mock('@/lib/achievements', () => ({ getAchievementDefinition: (_catalog, id) => (id ? { id } : null) }));
const { usePushNotifications } = require('@/hooks/usePushNotifications');

Stack.Screen = () => null; // jest.setup.js mocks Stack without it

const renderIn = async (phase, auth) => {
  mockPhase = phase;
  mockAuth = { user: { uid: 'abc' }, loadingAuth: false, ...auth };
  render(<RootLayout />);
  await act(async () => {});
};
const hidden = { includeHiddenElements: true };

describe('RootLayout', () => {
  it.each(['resolving', 'post', 'guide'])('holds back everything that would interrupt while the phase is %s', async (phase) => {
    await renderIn(phase, { achievementCelebration: { id: 'photos_1' } });
    expect(screen.getByText('onboarding host')).toBeTruthy();
    expect(screen.queryByText('vote reward', hidden)).toBeNull();
    expect(screen.getByText('update prompt false', hidden)).toBeTruthy();
    expect(screen.getByText('achievement false', hidden)).toBeTruthy();
    expect(usePushNotifications).toHaveBeenLastCalledWith({ uid: 'abc' }, { ready: false });
  });

  it('shows the held-back achievement once onboarding is over', async () => {
    await renderIn('off', { achievementCelebration: { id: 'photos_1' } });
    expect(screen.getByText('achievement true')).toBeTruthy();
    expect(screen.getByText('vote reward')).toBeTruthy();
    expect(usePushNotifications).toHaveBeenLastCalledWith({ uid: 'abc' }, { ready: true });
  });

  it('leaves the app unmounted while the profile can’t load, so it loads fresh after a retry', async () => {
    await renderIn('resolving', { profileError: true });
    expect(screen.getByText('onboarding host')).toBeTruthy();
    expect(screen.queryByText('update prompt false', hidden)).toBeNull();
  });

  it('goes to Quests when the guide starts, wherever an invite link led', async () => {
    router.replace.mockClear();
    await renderIn('guide');
    expect(router.replace).toHaveBeenCalledWith('/(tabs)/active_challenges');
  });
});
