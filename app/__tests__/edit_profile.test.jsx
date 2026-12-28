/* eslint-env jest */
import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import EditProfileScreen from '@/app/edit_profile';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@/lib/api', () => ({
  updateUserProfile: jest.fn(async (_uid, updates) => ({ _id: 'user-1', ...updates })),
  setUserHandle: jest.fn(async (handle) => ({ success: true, handle })),
  deleteMyAccount: jest.fn(async () => ({ success: true })),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  removeItem: jest.fn(async () => {}),
}));

jest.mock('@react-native-firebase/auth', () => () => ({
  onAuthStateChanged: jest.fn(() => jest.fn()),
  onIdTokenChanged: jest.fn(() => jest.fn()),
  signOut: jest.fn(async () => {}),
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })),
  MediaTypeOptions: { Images: 'Images' },
}));

jest.mock('@react-native-firebase/storage', () => () => ({
  ref: () => ({
    put: jest.fn(async () => {}),
    getDownloadURL: jest.fn(async () => 'https://example.com/photo.jpg'),
  }),
}));

const { setUserHandle, updateUserProfile } = require('@/lib/api');

function renderScreen(overrides = {}) {
  const themePreference = overrides.themePreference || overrides.profile?.theme_preference || 'dark';
  const value = {
    user: { uid: 'user-1' },
    profile: {
      handle: 'valid_name',
      display_name: 'Tester',
      bio: 'Hello',
      hide_gallery: false,
      theme_preference: themePreference,
      ...overrides.profile,
    },
    themePreference,
    setProfile: jest.fn(),
    setUser: jest.fn(),
  };

  return render(
    <AuthContext.Provider value={value}>
      <EditProfileScreen />
    </AuthContext.Provider>
  );
}

describe('EditProfileScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the current values in grouped rows', () => {
    const { getByText } = renderScreen();
    expect(getByText('Tester')).toBeTruthy();
    expect(getByText('@valid_name')).toBeTruthy();
    expect(getByText('Hello')).toBeTruthy();
  });

  it('blocks invalid handles on the client', () => {
    const { getByTestId, getByText, getByLabelText } = renderScreen();

    fireEvent.press(getByTestId('edit-handle'));
    fireEvent.changeText(getByTestId('field-editor-input'), 'bad handle');

    expect(getByText('Handle must be 3-20 letters, numbers, or underscores.')).toBeTruthy();
    fireEvent.press(getByLabelText('Save'));
    expect(setUserHandle).not.toHaveBeenCalled();
  });

  it('saves a valid handle and closes the editor', async () => {
    const { getByTestId, getByLabelText, queryByTestId } = renderScreen();

    fireEvent.press(getByTestId('edit-handle'));
    fireEvent.changeText(getByTestId('field-editor-input'), 'valid_name_2');
    await act(async () => { fireEvent.press(getByLabelText('Save')); });

    expect(setUserHandle).toHaveBeenCalledWith('valid_name_2');
    await waitFor(() => expect(queryByTestId('field-editor-input')).toBeNull());
  });

  it('keeps the editor open and shows the server error when the handle is taken', async () => {
    setUserHandle.mockResolvedValueOnce({ success: false, error: 'Handle already taken' });
    const { getByTestId, getByLabelText, getByText } = renderScreen();

    fireEvent.press(getByTestId('edit-handle'));
    fireEvent.changeText(getByTestId('field-editor-input'), 'taken_name');
    await act(async () => { fireEvent.press(getByLabelText('Save')); });

    expect(getByText('Handle already taken')).toBeTruthy();
    expect(getByTestId('field-editor-input')).toBeTruthy();
  });

  it('saves the display name and the bio (with a character count)', async () => {
    const { getByTestId, getByLabelText, getByText } = renderScreen();

    fireEvent.press(getByTestId('edit-name'));
    fireEvent.changeText(getByTestId('field-editor-input'), 'New Name');
    await act(async () => { fireEvent.press(getByLabelText('Save')); });
    expect(updateUserProfile).toHaveBeenCalledWith('user-1', { display_name: 'New Name' });

    fireEvent.press(getByTestId('edit-bio'));
    expect(getByText('5/100')).toBeTruthy();
    fireEvent.changeText(getByTestId('field-editor-input'), 'Hi there');
    expect(getByText('8/100')).toBeTruthy();
    await act(async () => { fireEvent.press(getByLabelText('Save')); });
    expect(updateUserProfile).toHaveBeenCalledWith('user-1', { bio: 'Hi there' });
  });

  it('persists theme preference changes immediately', async () => {
    const { getByText } = renderScreen();

    fireEvent.press(getByText('Light'));

    await waitFor(() => expect(updateUserProfile).toHaveBeenCalledWith('user-1', { theme_preference: 'light' }));
  });

  it('shows hide gallery on for a new user and lets them turn it off', async () => {
    const { getByRole } = renderScreen({ profile: { hide_gallery: true } });
    expect(getByRole('switch').props.value).toBe(true);
    fireEvent(getByRole('switch'), 'valueChange', false);
    await waitFor(() => expect(updateUserProfile).toHaveBeenCalledWith('user-1', { hide_gallery: false }));
  });

  it('persists the hide gallery toggle and drops the removed settings', async () => {
    const { getByRole, queryByText } = renderScreen();

    expect(queryByText('New pins private by default')).toBeNull();
    expect(queryByText('Save photo attribution')).toBeNull();

    fireEvent(getByRole('switch'), 'valueChange', true);

    await waitFor(() => expect(updateUserProfile).toHaveBeenCalledWith('user-1', { hide_gallery: true }));
  });
});
