/* eslint-env jest */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import InviteScreen from '@/app/invite/[code]';
import { AuthContext } from '@/hooks/AuthContext';
import { showGlobalToast } from '@/lib/globalToast';
import { claimInvite, lookupInvite } from '@/lib/onboarding/api';

let mockPhase = 'off';
jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({}) }));
jest.mock('@/hooks/useOnboarding', () => ({ useOnboarding: () => ({ phase: mockPhase }) }));
jest.mock('@/lib/onboarding/api', () => ({ claimInvite: jest.fn(), lookupInvite: jest.fn(), getSuggestions: jest.fn() }));
jest.mock('@/lib/contactsSync', () => ({ syncContactsNow: jest.fn() }));
jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));

const { routerMock } = require('expo-router').__mocks__;
const inviter = { uid: 'sam', display_name: 'Sam Lee', handle: 'sam', photo_url: null };
const refreshFriends = jest.fn();
const open = async () => {
  require('expo-router').useLocalSearchParams.mockReturnValue({ code: 'k7m2p9x' });
  render(<AuthContext.Provider value={{ refreshFriends }}><InviteScreen /></AuthContext.Provider>);
  await act(async () => {});
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPhase = 'off';
  lookupInvite.mockResolvedValue({ ok: true, data: { inviter, is_me: false } });
});

it('asks before adding, and says it was only a request', async () => {
  claimInvite.mockResolvedValue({ ok: true, data: { status: 'requested', inviter } });
  await open();
  expect(screen.getByText('Sam wants to go on side quests with you')).toBeTruthy();
  expect(claimInvite).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByTestId('invite-add')); });
  expect(claimInvite).toHaveBeenCalledWith('k7m2p9x', 'link');
  expect(showGlobalToast).toHaveBeenCalledWith('Request sent to Sam.');
  expect(routerMock.replace).toHaveBeenCalledWith({ pathname: '/user_profile/[uid]', params: { uid: 'sam' } });
});

it.each([
  ['an unknown code', { ok: false, status: 404, error: 'invite_not_found' }, 'This invite doesn’t work anymore.'],
  ['your own', { ok: true, data: { inviter, is_me: true } }, 'That’s your own code.'],
  ['no connection', { ok: false, status: 0 }, 'No connection. Try again when you’re back online.'],
])('%s', async (_, result, text) => {
  lookupInvite.mockResolvedValue(result);
  await open();
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByTestId('invite-add')).toBeNull();
  fireEvent.press(screen.getByTestId('invite-leave'));
  expect(routerMock.replace).toHaveBeenCalledWith('/');
});

it('does nothing under the onboarding, which claims the code itself', async () => {
  mockPhase = 'post';
  await open();
  expect(lookupInvite).not.toHaveBeenCalled();
});
