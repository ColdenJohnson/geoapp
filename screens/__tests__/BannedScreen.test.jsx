import React from 'react';
import { Linking, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import axios from 'axios';
import '@/lib/apiClient';
import { setBanned, useBanned } from '@/lib/banned';
import BannedScreen from '../BannedScreen';

const mockSignOut = jest.fn(() => Promise.resolve());
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: null, signOut: mockSignOut })));

function Probe() {
  return <Text>{useBanned() ? 'banned' : 'fine'}</Text>;
}
// Runs the real axios interceptor chain with a made-up server reply.
const reply = (status, data) => axios.get('http://test', {
  adapter: async (config) => { throw Object.assign(new Error('refused'), { config, response: { status, data } }); },
}).catch((error) => error);

afterEach(() => act(() => setBanned(false)));

it('only the ban reply from the server turns the banned screen on', async () => {
  const { getByText } = render(<Probe />);
  let error;
  await act(async () => { error = await reply(403, { error: 'Forbidden' }); });
  expect(getByText('fine')).toBeTruthy();
  await act(async () => { await reply(401, { error: 'account_banned' }); });
  expect(getByText('fine')).toBeTruthy();
  await act(async () => { error = await reply(403, { error: 'account_banned' }); });
  expect(getByText('banned')).toBeTruthy();
  expect(error.response.status).toBe(403); // callers still see the failure
});

it('says what happened, how to appeal, and logs out', async () => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue();
  setBanned(true);
  const { getByText } = render(<><BannedScreen signedIn /><Probe /></>);
  expect(getByText('Your account is banned')).toBeTruthy();
  fireEvent.press(getByText('Email us'));
  expect(Linking.openURL).toHaveBeenCalledWith('mailto:hq_sidequest@proton.me');
  fireEvent.press(getByText('Log out'));
  await waitFor(() => expect(getByText('fine')).toBeTruthy());
  expect(mockSignOut).toHaveBeenCalled();
});
