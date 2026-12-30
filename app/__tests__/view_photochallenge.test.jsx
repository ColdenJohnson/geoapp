/* eslint-env jest */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));

jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => ({ phase: 'off', guideStep: null }) })); // an existing user

jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@react-navigation/native', () => {
  const React = require('react');
  return {
    useIsFocused: jest.fn(() => true),
    useFocusEffect: (effect) => React.useEffect(effect, [effect]),
  };
});

jest.mock('@/lib/api', () => ({
  fetchChallengeByPinId: jest.fn(async () => ({ _id: 'pin-1', message: 'Red door', created_by_handle: 'amy' })),
  fetchPhotosByPinId: jest.fn(async () => [
    { _id: 'p1', file_url: 'https://x/full1.jpg', thumb_url: 'https://x/thumb1.jpg', global_elo: 1100 },
    { _id: 'p2', file_url: 'https://x/full2.jpg', global_elo: 1000 },
  ]),
  sendQuestChallenge: jest.fn(),
  fetchSavedQuests: jest.fn(async () => []),
  saveQuest: jest.fn(async () => ({ success: true })),
  unsaveQuest: jest.fn(async () => ({ success: true })),
}));

jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: jest.fn(() => jest.fn()),
  syncQueuedPhotosForPin: jest.fn(async () => null),
}));

jest.mock('@/lib/apiClient', () => ({ PUBLIC_WEB_URL: 'https://example.com' }));

jest.mock('@/components/ui/Toast', () => ({
  Toast: () => null,
  useToast: () => ({ message: null, show: jest.fn() }),
}));

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({ user: { uid: 'me' }, friends: [] }) };
});

const { useLocalSearchParams, __mocks__: { routerMock } } = require('expo-router');
const { useIsFocused } = require('@react-navigation/native');
const { fetchChallengeByPinId, saveQuest } = require('@/lib/api');
const { Image } = require('react-native');
const ViewPhotoChallengeScreen = require('../view_photochallenge').default;

describe('view_photochallenge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Image.prefetch = jest.fn(() => Promise.resolve(true));
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', message: 'Red door' });
  });

  it('renders the grid with thumbnails and has no map or privacy controls', async () => {
    const screen = render(<ViewPhotoChallengeScreen />);
    await waitFor(() => expect(screen.UNSAFE_getAllByType(Image).length).toBeGreaterThanOrEqual(2));

    const uris = screen.UNSAFE_getAllByType(Image).map((img) => img.props.source?.uri);
    expect(uris).toContain('https://x/thumb1.jpg');
    expect(uris).toContain('https://x/full2.jpg');
    expect(uris).not.toContain('https://x/full1.jpg');
    expect(screen.queryByText('map')).toBeNull();
    expect(screen.queryByLabelText('View quest photo map')).toBeNull();
    expect(screen.queryByText(/Private/)).toBeNull();
    expect(screen.getByTestId('challenge-friend-cta')).toBeTruthy();
    expect(screen.getByTestId('quest-shoot-button')).toBeTruthy();
  });

  it('shows the Challenge a friend CTA after an upload and opens the picker', async () => {
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', message: 'Red door', justUploaded: '1' });
    const screen = render(<ViewPhotoChallengeScreen />);

    const cta = await screen.findByTestId('challenge-friend-cta');

    fireEvent.press(cta);
    expect(await screen.findByText('+1 vote for you both when they complete it')).toBeTruthy();
  });

  it('shoots the quest from the header camera button (no bottom upload bar) and collapses it into a floating pill on scroll', async () => {
    const screen = render(<ViewPhotoChallengeScreen />);
    const shoot = await screen.findByTestId('quest-shoot-button');
    expect(screen.queryByText('Upload Photo')).toBeNull();

    fireEvent.press(shoot);
    expect(routerMock.push).toHaveBeenCalledWith({
      pathname: '/upload',
      params: { prompt: 'Red door', pinId: 'pin-1', created_by_handle: 'amy' },
    });

    expect(screen.getByTestId('quest-fab-shoot').props.accessibilityLabel).toBe('Shoot this quest');
    expect(screen.getByTestId('quest-fab-challenge').props.accessibilityLabel).toBe('Challenge a friend');
    expect(screen.getByTestId('quest-fab-wrap').props.pointerEvents).toBe('none');
    const list = screen.UNSAFE_getByType(require('react-native').FlatList);
    await waitFor(() => expect(list.props.onScroll).toBeTruthy());
    fireEvent.scroll(list, { nativeEvent: { contentOffset: { y: 400 } } });
    expect(screen.getByTestId('quest-fab-wrap').props.pointerEvents).toBe('box-none');
  });

  it('keeps Join and Challenge in place once you have posted (only the accent moves)', async () => {
    fetchChallengeByPinId.mockResolvedValueOnce({
      _id: 'pin-posted', message: 'Red door', created_by_handle: 'amy', viewer_has_uploaded: true,
    });
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-posted', message: 'Red door' });
    const screen = render(<ViewPhotoChallengeScreen />);

    expect(await screen.findByTestId('challenge-friend-cta')).toBeTruthy();
    expect(screen.getByTestId('quest-shoot-button')).toBeTruthy();
    expect(screen.getByTestId('quest-fab-shoot').props.accessibilityLabel).toBe('Shoot this quest');
    expect(screen.getByTestId('quest-fab-challenge').props.accessibilityLabel).toBe('Challenge a friend');
  });

  it('toggles save from the header', async () => {
    const screen = render(<ViewPhotoChallengeScreen />);
    fireEvent.press(await screen.findByTestId('quest-save-button'));
    await waitFor(() => expect(saveQuest).toHaveBeenCalledWith('pin-1'));
    await waitFor(() => expect(screen.getByLabelText('Unsave quest')).toBeTruthy());
  });

  it('does not navigate back for an unavailable quest when mounted beneath another screen', async () => {
    useIsFocused.mockReturnValue(false);
    fetchChallengeByPinId.mockResolvedValueOnce(null);
    // Fresh pin id so the in-memory meta cache from earlier tests doesn't short-circuit the fetch.
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-gone' });
    render(<ViewPhotoChallengeScreen />);
    await waitFor(() => expect(fetchChallengeByPinId).toHaveBeenCalled());
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    expect(routerMock.back).not.toHaveBeenCalled();
    useIsFocused.mockReturnValue(true);
  });
});
