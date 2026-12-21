/* eslint-env jest */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));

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
}));

jest.mock('@/lib/uploadQueue', () => ({
  subscribeUploadQueue: jest.fn(() => jest.fn()),
  syncQueuedPhotosForPin: jest.fn(async () => null),
}));

jest.mock('@/lib/apiClient', () => ({ PUBLIC_WEB_URL: 'https://example.com' }));

jest.mock('@/hooks/usePalette', () => ({
  usePalette: () => ({
    surface: '#111', bg: '#000', border: '#333', text: '#fff', textMuted: '#999',
    primary: '#EB0A46', primaryTextOn: '#fff', danger: '#f00', barBorder: '#222',
  }),
}));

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
const { fetchChallengeByPinId } = require('@/lib/api');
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
    expect(screen.getByTestId('challenge-friend-icon')).toBeTruthy();
    expect(screen.queryByTestId('challenge-friend-cta')).toBeNull();
  });

  it('shows the Challenge a friend CTA after an upload and opens the picker', async () => {
    useLocalSearchParams.mockReturnValue({ pinId: 'pin-1', message: 'Red door', justUploaded: '1' });
    const screen = render(<ViewPhotoChallengeScreen />);

    const cta = await screen.findByTestId('challenge-friend-cta');
    expect(screen.getByText('Challenge a friend')).toBeTruthy();
    expect(screen.queryByTestId('challenge-friend-icon')).toBeNull();

    fireEvent.press(cta);
    expect(await screen.findByText('+1 vote for you both when they complete it')).toBeTruthy();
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
