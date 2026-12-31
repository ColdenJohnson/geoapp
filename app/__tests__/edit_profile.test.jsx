/* eslint-env jest */
import 'react-native-gesture-handler/jestSetup';
import React from 'react';
import { Alert, Linking } from 'react-native';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import EditProfileScreen from '@/app/edit_profile';
import { AuthContext } from '@/hooks/AuthContext';

jest.mock('@/lib/api', () => ({
  updateUserProfile: jest.fn(async (_uid, updates) => ({ _id: 'user-1', ...updates })),
  setUserHandle: jest.fn(async (handle) => ({ success: true, handle })),
  deleteMyAccount: jest.fn(async () => ({ success: true })),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));

jest.mock('@react-native-firebase/auth', () => () => ({
  onAuthStateChanged: jest.fn(() => jest.fn()),
  onIdTokenChanged: jest.fn(() => jest.fn()),
  signOut: jest.fn(async () => {}),
}));

jest.mock('@/lib/profilePhoto', () => ({
  pickPhoto: jest.fn(async () => ({ status: 'canceled' })),
  cropPhoto: jest.fn(async () => 'file:///small.jpg'),
  sendProfilePhoto: jest.fn(async () => true),
}));
jest.mock('@/lib/autoSavePhotos', () => ({
  getAutoSave: jest.fn(async () => false),
  setAutoSave: jest.fn(async (_uid, on) => on),
}));
jest.mock('@/lib/onboarding/permissions', () => ({
  getNotifications: jest.fn(() => new Promise(() => {})), // unknown, unless a test says
  requestNotifications: jest.fn(async () => ({ status: 'granted' })),
}));

const { cropPhoto, pickPhoto, sendProfilePhoto } = require('@/lib/profilePhoto');
const { getNotifications, requestNotifications } = require('@/lib/onboarding/permissions');
const { setUserHandle, updateUserProfile } = require('@/lib/api');
const { getAutoSave, setAutoSave } = require('@/lib/autoSavePhotos');
const AUTO_SAVE = 'Save my photos to camera roll';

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
    const { getByLabelText } = renderScreen({ profile: { hide_gallery: true } });
    expect(getByLabelText('Hide gallery').props.value).toBe(true);
    fireEvent(getByLabelText('Hide gallery'), 'valueChange', false);
    await waitFor(() => expect(updateUserProfile).toHaveBeenCalledWith('user-1', { hide_gallery: false }));
  });

  it('persists the hide gallery toggle and drops the removed settings', async () => {
    const { getByLabelText, queryByText } = renderScreen();

    expect(queryByText('New pins private by default')).toBeNull();
    expect(queryByText('Save photo attribution')).toBeNull();

    fireEvent(getByLabelText('Hide gallery'), 'valueChange', true);

    await waitFor(() => expect(updateUserProfile).toHaveBeenCalledWith('user-1', { hide_gallery: true }));
  });

  it('suggests the user to new people unless they turn it off, and puts the switch back if saving fails', async () => {
    const { getByLabelText } = renderScreen();
    expect(getByLabelText('Suggest me to new people').props.value).toBe(true);
    updateUserProfile.mockResolvedValueOnce(null);
    await act(async () => { fireEvent(getByLabelText('Suggest me to new people'), 'valueChange', false); });
    expect(updateUserProfile).toHaveBeenCalledWith('user-1', { suggest_to_strangers: false });
  });

  it('saving posts to the camera roll is off until the user turns it on', async () => {
    const { getByLabelText } = renderScreen();
    await act(async () => {});
    expect(getByLabelText(AUTO_SAVE).props.value).toBe(false);
    expect(setAutoSave).not.toHaveBeenCalled();
    await act(async () => { fireEvent(getByLabelText(AUTO_SAVE), 'valueChange', true); });
    expect(setAutoSave).toHaveBeenCalledWith('user-1', true);
    expect(getByLabelText(AUTO_SAVE).props.value).toBe(true);
  });

  it('refused photo access puts the switch back and says how to allow it', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    setAutoSave.mockResolvedValueOnce(false);
    const { getByLabelText } = renderScreen();
    await act(async () => { fireEvent(getByLabelText(AUTO_SAVE), 'valueChange', true); });
    expect(getByLabelText(AUTO_SAVE).props.value).toBe(false);
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('shows the switch as on when it is', async () => {
    getAutoSave.mockResolvedValueOnce(true);
    const { getByLabelText } = renderScreen();
    await waitFor(() => expect(getByLabelText(AUTO_SAVE).props.value).toBe(true));
  });

  it('asks for notifications if iOS never did, else opens Settings', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockImplementation(async () => {});
    getNotifications.mockResolvedValueOnce({ status: 'undetermined' });
    const { getByTestId, findByText } = renderScreen();
    await findByText('Off');
    await act(async () => { fireEvent.press(getByTestId('edit-notifications')); });
    expect(requestNotifications).toHaveBeenCalledTimes(1);
    await findByText('On');
    await act(async () => { fireEvent.press(getByTestId('edit-notifications')); });
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('crops a new photo and uploads the small copy', async () => {
    const photo = { uri: 'file:///big.jpg', width: 3000, height: 4000 };
    pickPhoto.mockResolvedValueOnce({ status: 'picked', photo });
    const { getByTestId } = renderScreen();
    await act(async () => { fireEvent.press(getByTestId('edit-avatar')); });
    fireEvent(getByTestId('crop-stage'), 'layout', { nativeEvent: { layout: { width: 390, height: 500 } } });
    await act(async () => { fireEvent.press(getByTestId('crop-done')); });
    expect(cropPhoto).toHaveBeenCalledWith('user-1', photo, { originX: 0, originY: 500, width: 3000, height: 3000 }, null);
    expect(sendProfilePhoto).toHaveBeenCalledWith('user-1', 'file:///small.jpg', expect.any(Function));
  });
});
