/* eslint-env jest */
import React from 'react';
import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  fetchContactMatches,
  fetchReactionUnlocks,
  rejectFriendRequest,
  requestFriend,
  searchUserByHandle,
} from '@/lib/api';
import { hasSyncedContacts, syncContactsNow } from '@/lib/contactsSync';
import { sendInvite } from '@/lib/invites';
import { claimInvite } from '@/lib/onboarding/api';
import { getContacts } from '@/lib/onboarding/permissions';
import FriendsHubScreen from '@/app/friends';
import { AuthContext } from '@/hooks/AuthContext';
import { hydrateReactionUnlocks, refreshReactionUnlocks, useHasUnlockNews } from '@/lib/reactionUnlocks';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});

jest.mock('@/hooks/AuthContext', () => {
  const React = require('react');
  return { AuthContext: React.createContext({}) };
});

jest.mock('@/lib/apiClient', () => ({ PUBLIC_WEB_URL: 'https://example.com' }));

jest.mock('@/lib/api', () => ({
  fetchFeed: jest.fn(),
  fetchReactionUnlocks: jest.fn(),
  acceptFriendRequest: jest.fn(async () => ({ success: true })),
  cancelFriendRequest: jest.fn(async () => ({ success: true })),
  rejectFriendRequest: jest.fn(async () => ({ success: true })),
  requestFriend: jest.fn(async () => ({ success: true, status: 'pending' })),
  searchUserByHandle: jest.fn(async () => []),
  dismissFriendSuggestion: jest.fn(async () => ({ success: true })),
  fetchContactMatches: jest.fn(async () => []),
}));

jest.mock('@/lib/contactDiscovery', () => ({
  deviceRegion: () => 'US',
  loadContacts: jest.fn(async () => []),
  toPhoneNumbers: jest.fn(async () => ['+15550001111']),
}));
jest.mock('@/lib/contactsSync', () => ({ hasSyncedContacts: jest.fn(async () => true), syncContactsNow: jest.fn(async () => ({ ok: true })) }));
jest.mock('@/lib/onboarding/permissions', () => ({
  getContacts: jest.fn(async () => ({ status: 'granted' })),
  requestContacts: jest.fn(async () => ({ status: 'granted' })),
}));
jest.mock('@/lib/onboarding/api', () => ({ claimInvite: jest.fn(), getSuggestions: jest.fn(), getMyInvite: jest.fn(async () => ({ ok: true, data: { code: 'fsm2345', url: 'https://x.test/i/abc' } })) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@/lib/invites', () => ({ sendInvite: jest.fn(async () => 'opened') }));

const friend = (uid, handle, display_name) => ({ uid, handle, display_name });

async function renderHub(overrides = {}) {
  const value = {
    user: { uid: 'me', phoneNumber: '+15551234567' },
    friends: [friend('f1', 'zed', 'Zed'), friend('f2', 'amy', 'Amy')],
    friendRequests: { incoming: [friend('in1', 'ian', 'Ian')], outgoing: [friend('out1', 'olga', 'Olga')] },
    refreshFriends: jest.fn(async () => null),
    refreshFriendRequests: jest.fn(async () => null),
    applyUploadResult: jest.fn(),
    ...overrides,
  };
  const utils = render(
    <AuthContext.Provider value={value}>
      <FriendsHubScreen />
    </AuthContext.Provider>
  );
  await act(async () => {});
  return { ...utils, value };
}

describe('Friends hub', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    AsyncStorage.__store.clear();
    fetchReactionUnlocks.mockResolvedValue(null);
    hydrateReactionUnlocks(null);
  });

  it('lists friends alphabetically and filters them by search', async () => {
    const { getByTestId, queryByTestId, getAllByTestId } = await renderHub();
    expect(getAllByTestId(/hub-friend-/).map((n) => n.props.testID)).toEqual(['hub-friend-f2', 'hub-friend-f1']);

    fireEvent.changeText(getByTestId('friends-search-input'), 'ze');
    expect(queryByTestId('hub-friend-f2')).toBeNull();
    expect(getByTestId('hub-friend-f1')).toBeTruthy();
  });

  it('accepts and declines incoming requests', async () => {
    const { getByTestId, value } = await renderHub();
    await act(async () => { fireEvent.press(getByTestId('hub-accept-in1')); });
    expect(acceptFriendRequest).toHaveBeenCalledWith('in1');
    expect(value.applyUploadResult).toHaveBeenCalled();
    expect(value.refreshFriends).toHaveBeenCalledWith({ force: true });

    await act(async () => { fireEvent.press(getByTestId('hub-reject-in1')); });
    expect(rejectFriendRequest).toHaveBeenCalledWith('in1');
  });

  it('cancels an outgoing request', async () => {
    const { getByTestId, value } = await renderHub();
    await act(async () => { fireEvent.press(getByTestId('hub-cancel-out1')); });
    expect(cancelFriendRequest).toHaveBeenCalledWith('out1');
    expect(value.refreshFriendRequests).toHaveBeenCalledWith({ force: true });
  });

  it('searches handles and sends a friend request', async () => {
    searchUserByHandle.mockResolvedValue([friend('n1', 'newbie', 'New'), friend('f1', 'zed', 'Zed')]);
    const { getByTestId, queryByTestId } = await renderHub();

    fireEvent.changeText(getByTestId('friends-search-input'), '@newb');
    await waitFor(() => expect(getByTestId('hub-add-n1')).toBeTruthy());
    expect(searchUserByHandle).toHaveBeenCalledWith('newb');
    expect(queryByTestId('hub-add-f1')).toBeNull(); // already a friend

    await act(async () => { fireEvent.press(getByTestId('hub-add-button-n1')); });
    expect(requestFriend).toHaveBeenCalledWith({ target_uid: 'n1' });
  });

  it('shows an empty state with an invite action when there are no friends or requests', async () => {
    const { getByText } = await renderHub({ friends: [], friendRequests: { incoming: [], outgoing: [] } });
    expect(getByText('No friends yet')).toBeTruthy();
    expect(getByText('Invite')).toBeTruthy();
  });

  it('prefills the search from a shared handle link', async () => {
    const { useLocalSearchParams } = require('expo-router');
    useLocalSearchParams.mockReturnValueOnce({ handle: '@sam' }).mockReturnValue({ handle: '@sam' });
    const { getByTestId } = await renderHub();
    expect(getByTestId('friends-search-input').props.value).toBe('sam');
    useLocalSearchParams.mockReturnValue({});
  });

  it('adds selected contacts after consent, which only the card asks for', async () => {
    AsyncStorage.__store.clear();
    getContacts.mockResolvedValueOnce({ status: 'undetermined' }).mockResolvedValueOnce({ status: 'undetermined' }); // mount check + open()
    fetchContactMatches.mockResolvedValue([friend('c1', 'cara', 'Cara'), friend('c2', 'cal', 'Cal')]);
    const { findByTestId, getByTestId, getByText, queryByTestId } = await renderHub();

    expect(queryByTestId('contacts-consent-overlay')).toBeNull();
    await act(async () => { fireEvent.press(getByTestId('hub-contacts')); });
    expect(await findByTestId('contacts-consent-overlay')).toBeTruthy();
    expect(syncContactsNow).not.toHaveBeenCalled();
    await act(async () => { fireEvent.press(getByText('Continue')); });
    expect(syncContactsNow).toHaveBeenCalledTimes(1);
    expect(await findByTestId('contacts-overlay')).toBeTruthy();

    fireEvent.press(getByTestId('contact-match-c2')); // deselect
    await act(async () => { fireEvent.press(getByText('Add 1')); });
    expect(requestFriend).toHaveBeenCalledTimes(1);
    expect(requestFriend).toHaveBeenCalledWith({ target_uid: 'c1' });
  });

  it('advertises contacts until they are connected, below requests and above sent', async () => {
    getContacts.mockResolvedValueOnce({ status: 'undetermined' });
    const { getByTestId, queryByTestId, toJSON } = await renderHub();
    expect(getByTestId('hub-contacts-card')).toBeTruthy();
    expect(queryByTestId('hub-contacts-icon')).toBeNull();
    const ids = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.props?.testID) ids.push(node.props.testID);
      (node.children || []).forEach(walk);
    };
    walk(toJSON());
    const at = (id) => ids.indexOf(id);
    expect(at('hub-incoming-in1')).toBeLessThan(at('hub-contacts-card'));
    expect(at('hub-contacts-card')).toBeLessThan(at('hub-cancel-out1'));
  });

  it('shares the invite link', async () => {
    const { getByTestId } = await renderHub();
    await act(async () => { fireEvent.press(getByTestId('hub-invite')); });
    expect(sendInvite).toHaveBeenCalledWith('share', { url: 'https://x.test/i/abc' });
  });

  it('swaps the contacts card for a header icon once contacts are connected', async () => {
    const { getByTestId, queryByTestId } = await renderHub();
    expect(queryByTestId('hub-contacts-card')).toBeNull();
    expect(getByTestId('hub-contacts-icon')).toBeTruthy();
  });

  it('doesn’t sync the contacts of someone who allowed them in an older version until they agree to the new card', async () => {
    hasSyncedContacts.mockResolvedValue(false);
    const { getByTestId, findByTestId } = await renderHub();
    expect(getByTestId('hub-contacts-card')).toBeTruthy();
    await act(async () => { fireEvent.press(getByTestId('hub-contacts')); });
    expect(await findByTestId('contacts-consent-overlay')).toBeTruthy();
    expect(syncContactsNow).not.toHaveBeenCalled();
    hasSyncedContacts.mockResolvedValue(true);
  });

  it('takes an invite code, also from a pasted link', async () => {
    claimInvite.mockResolvedValueOnce({ ok: false, status: 404, error: 'invite_not_found' })
      .mockResolvedValueOnce({ ok: true, data: { status: 'requested', inviter: friend('sam', 'sam', 'Sam Lee') } });
    const { getByTestId, getByText, queryByTestId, value } = await renderHub();
    fireEvent.press(getByTestId('hub-invite-code'));
    await act(async () => { fireEvent.changeText(getByTestId('invite-code-input'), 'zzz-zzzz'); });
    expect(claimInvite).toHaveBeenLastCalledWith('zzzzzzz', 'code');
    expect(getByText('No invite with that code.')).toBeTruthy();
    await act(async () => { fireEvent.changeText(getByTestId('invite-code-input'), 'https://newside.quest/invite/k7m2p9x'); });
    expect(claimInvite).toHaveBeenLastCalledWith('k7m2p9x', 'code');
    expect(queryByTestId('invite-code-input')).toBeNull();
    expect(value.refreshFriends).toHaveBeenCalled();
  });

  it('shows your invite code, copies and shares it, also when the server has no unlocks', async () => {
    const { getByText, getByTestId, queryByText } = await renderHub();
    expect(getByText('fsm2345')).toBeTruthy();
    expect(queryByText('Invite friends, unlock emojis')).toBeNull();
    await act(async () => { fireEvent.press(getByTestId('invite-code-copy')); });
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('fsm2345');
    await act(async () => { fireEvent.press(getByTestId('invite-share')); });
    expect(sendInvite).toHaveBeenCalledWith('share', { url: 'https://x.test/i/abc' });
  });

  it('shows the emojis to unlock and what is new; opening the hub clears the dot for good', async () => {
    const tier = (emoji, threshold, joined) => ({ emoji, kind: 'invite', id: `invites_${threshold}`, label: '', threshold, progress: joined, unlocked: joined >= threshold });
    const answer = (joined) => ({ invites_joined: joined, items: [tier('🤝', 1, joined), tier('🎉', 3, joined), tier('🐐', 5, joined), tier('🦄', 10, joined)] });
    const Dot = () => (useHasUnlockNews() ? <View testID="dot" /> : null);
    hydrateReactionUnlocks('me');
    fetchReactionUnlocks.mockResolvedValue(answer(0));
    const dot = render(<Dot />);
    await act(async () => { await refreshReactionUnlocks({ force: true }); });
    expect(dot.queryByTestId('dot')).toBeNull();
    fetchReactionUnlocks.mockResolvedValue(answer(1));
    await act(async () => { await refreshReactionUnlocks({ force: true }); });
    expect(dot.getByTestId('dot')).toBeTruthy();

    const { getByText, getByTestId } = await renderHub();
    expect(getByText('New reaction unlocked: 🤝')).toBeTruthy();
    expect(getByTestId('invite-progress')).toHaveTextContent('1 joined · 2 more for 🎉');
    expect(dot.queryByTestId('dot')).toBeNull();
    await act(async () => { await refreshReactionUnlocks({ force: true }); });
    expect(dot.queryByTestId('dot')).toBeNull();
  });
});
