/* eslint-env jest */
import React from 'react';
import { ScrollView } from 'react-native';
import { Image } from 'expo-image';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AuthContext } from '@/hooks/AuthContext';
import AddFriendsStep from '../../steps/AddFriendsStep';
import ContactsStep from '../../steps/ContactsStep';
import InviteStep from '../../steps/InviteStep';
import WhoElseStep from '../../steps/WhoElseStep';
import { crewText } from '../CrewBar';
import { findPeople, forgetPeople, reasonText } from '../people';

jest.mock('@/hooks/AuthContext', () => ({ AuthContext: require('react').createContext({}) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));
jest.mock('expo-contacts', () => ({ Fields: {}, getContactByIdAsync: jest.fn(async () => null), presentAccessPickerAsync: jest.fn(async () => []) }));
jest.mock('@/lib/analytics', () => ({ trackStep: jest.fn() }));
jest.mock('@/lib/api', () => ({ removeFriend: jest.fn(async () => ({ success: true })), searchUserByHandle: jest.fn(async () => []) }));
jest.mock('@/lib/contactsSync', () => ({ syncContactsNow: jest.fn(async () => ({ ok: true, count: 3 })), hasSyncedContacts: jest.fn(async () => true) }));
jest.mock('@/lib/contactDiscovery', () => ({ ...jest.requireActual('@/lib/contactDiscovery'), loadContacts: jest.fn(async () => []) }));
jest.mock('@/lib/invites', () => ({ canText: jest.fn(async () => true), sendInvite: jest.fn() }));
jest.mock('@/lib/onboarding/api', () => ({ claimInvite: jest.fn(), getMyInvite: jest.fn(), getSuggestions: jest.fn(), requestFriends: jest.fn() }));
jest.mock('@/lib/onboarding/permissions', () => ({
  getContacts: jest.fn(async () => ({ status: 'granted' })),
  requestContacts: jest.fn(async () => ({ status: 'granted' })),
  getNotifications: jest.fn(async () => ({ status: 'granted' })),
  getFixtureContacts: jest.fn(async () => null),
}));

const { getContactByIdAsync } = require('expo-contacts');
const { removeFriend, searchUserByHandle } = require('@/lib/api');
const { loadContacts } = require('@/lib/contactDiscovery');
const { syncContactsNow } = require('@/lib/contactsSync');
const { canText, sendInvite } = require('@/lib/invites');
const { claimInvite, getMyInvite, getSuggestions, requestFriends } = require('@/lib/onboarding/api');
const { getContacts, getNotifications, requestContacts } = require('@/lib/onboarding/permissions');

const person = (uid, extra) => ({ uid, display_name: `${uid} Lima`, handle: uid, photo_url: null, degree: 1, reason: 'contact', mutual_count: 0, preselected: false, ...extra });
const suggest = (items, invited_by = []) => getSuggestions.mockResolvedValue({ ok: true, data: { items, invited_by } });
const OFFLINE = { ok: false, status: 0, error: 'Network Error' };

let values;
let onNext;
let onViewed;
const flow = { get: (key) => values[key], set: (key, value) => { values[key] = value; } };
const refreshFriends = jest.fn();
const wait = (ms) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
async function show(Step, props) {
  render(
    <AuthContext.Provider value={{ user: { uid: 'me' }, profile: { handle: 'me' }, refreshFriends }}>
      <Step active flow={flow} onNext={onNext} onSkip={(more) => onNext('skipped', more)} onViewed={onViewed} {...props} />
    </AuthContext.Provider>,
  );
  await wait(0);
}
const press = async (testID) => { fireEvent.press(screen.getByTestId(testID)); await wait(0); };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  forgetPeople();
  values = {};
  onNext = jest.fn();
  onViewed = jest.fn();
  requestFriends.mockImplementation(async (uids) => ({ ok: true, data: { results: uids.map((uid) => ({ uid, status: 'pending' })) } }));
  getMyInvite.mockResolvedValue({ ok: true, data: { code: 'k7m2p9x', url: 'https://newside.quest/invite/k7m2p9x', sent: 0, joined: [] } });
  getContacts.mockResolvedValue({ status: 'granted' });
  sendInvite.mockResolvedValue('sent');
});
afterEach(() => jest.useRealTimers());

describe('contacts', () => {
  it('says how many people it found, without the active strangers, and moves on', async () => {
    suggest([person('ana'), person('kai', { reason: 'active' })], [{ uid: 'sam', display_name: 'Sam' }]);
    await show(ContactsStep);
    await press('primer-loud');
    expect(screen.getByLabelText('Looking around')).toBeTruthy();
    await wait(1500);
    expect(screen.getByLabelText('Found 2 people you may know')).toBeTruthy();
    expect(onNext).not.toHaveBeenCalled();
    await wait(1900);
    expect(onNext.mock.calls).toEqual([['granted', { declines: 0 }]]);
    expect(values.contacts).toBe('full');
    expect(syncContactsNow).toHaveBeenCalledTimes(1);
  });

  it.each([['granted', 'You’re early. We’ll tell you when someone you know joins.'], ['denied', 'You’re early.']])(
    'promises to tell only if notifications are allowed: %s', async (status, text) => {
      suggest([person('kai', { reason: 'active' })]);
      getNotifications.mockResolvedValue({ status });
      await show(ContactsStep);
      await press('primer-loud');
      await wait(1500);
      expect(screen.getByLabelText(text)).toBeTruthy();
    },
  );

  it('nobody at all and nothing to promise: leaves “You’re early” to add friends', async () => {
    suggest([]);
    getNotifications.mockResolvedValue({ status: 'denied' });
    await show(ContactsStep);
    await press('primer-loud');
    await wait(1500);
    expect(screen.queryByLabelText(/early/)).toBeNull();
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('limited access counts as access', async () => {
    suggest([]);
    requestContacts.mockResolvedValueOnce({ status: 'limited' });
    await show(ContactsStep);
    await press('primer-loud');
    await wait(5000);
    expect(values.contacts).toBe('limited');
    expect(onNext.mock.calls).toEqual([['limited', { declines: 0 }]]);
  });

  it('says what happens with contacts, in the owner’s words', async () => {
    await show(ContactsStep);
    expect(screen.getByText('Numbers are stored encrypted. SideQuest will never share this information.')).toBeTruthy();
    fireEvent.press(screen.getAllByTestId('primer-quiet', { includeHiddenElements: true })[0]);
    fireEvent.press(screen.getAllByTestId('primer-quiet', { includeHiddenElements: true })[1]);
    await wait(0);
    ['Numbers are stored encrypted', 'We tell you when someone you know joins', 'SideQuest will never share this information']
      .forEach((line) => expect(screen.getByText(line)).toBeTruthy());
    expect(screen.queryByText(/hashed|on your phone|sent to/, { includeHiddenElements: true })).toBeNull();
  });

  it('declined twice: nothing is asked, read or sent', async () => {
    await show(ContactsStep);
    for (let i = 0; i < 3; i += 1) fireEvent.press(screen.getAllByTestId('primer-quiet', { includeHiddenElements: true })[i]);
    await wait(0);
    expect(onNext.mock.calls).toEqual([['declined', { declines: 2 }]]);
    expect(requestContacts).not.toHaveBeenCalled();
    expect(syncContactsNow).not.toHaveBeenCalled();
    expect(values.contacts).toBe('none');
  });

  it('a no, then back and yes: looks again, with the contacts this time', async () => {
    suggest([person('kai', { reason: 'active' })]);
    await findPeople({ uid: 'me', withContacts: false }); // add friends, after the no
    suggest([person('ana')]);
    await show(ContactsStep);
    await press('primer-loud');
    await wait(1500);
    expect(syncContactsNow).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Found 1 person you may know')).toBeTruthy();
  });

  it('claims nothing when it couldn’t look', async () => {
    getSuggestions.mockResolvedValue(OFFLINE);
    await show(ContactsStep);
    await press('primer-loud');
    await wait(1500);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(/early|Found/)).toBeNull();
  });
});

describe('add friends', () => {
  it('sends the preselected people in one batch, and reports counts once', async () => {
    suggest([person('ana', { preselected: true }), person('ben', { preselected: true }), person('kai', { reason: 'active' })]);
    await show(AddFriendsStep);
    expect(onViewed.mock.calls).toEqual([[{ shown: 3, preselected: 2, top_tier: 'contact' }]]);
    expect(screen.getByText('Add 2 friends')).toBeTruthy();
    fireEvent.press(screen.getByTestId('add-friends-next'));
    await press('add-friends-next');
    expect(requestFriends.mock.calls).toEqual([[['ana', 'ben']]]);
    expect(onNext.mock.calls).toEqual([['added', { added: 2 }]]);
    expect(values.addedUids).toEqual(['ana', 'ben']);
  });

  it('needs one: with active strangers only, nobody is preselected and the button waits', async () => {
    suggest([person('kai', { reason: 'active' })]);
    await show(AddFriendsStep);
    expect(screen.getByText('Out questing lately')).toBeTruthy();
    expect(screen.getByText('Pick at least one')).toBeTruthy();
    await press('add-friends-next');
    expect(onNext).not.toHaveBeenCalled();
    await press('person-kai');
    expect(screen.getByText('Add kai')).toBeTruthy();
    await press('add-friends-next');
    expect(onNext).toHaveBeenCalledWith('added', { added: 1 });
  });

  it('nobody at all: says so and lets them through', async () => {
    suggest([]);
    await show(AddFriendsStep);
    expect(screen.getByLabelText('You’re early')).toBeTruthy();
    await press('add-friends-next');
    expect(onNext.mock.calls).toEqual([['nobody', { added: 0 }]]);
  });

  it('couldn’t load, after one automatic retry: try again or continue', async () => {
    getSuggestions.mockResolvedValue(OFFLINE);
    await show(AddFriendsStep);
    await wait(1000);
    expect(getSuggestions).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Couldn’t load people.')).toBeTruthy();
    suggest([person('ana')]);
    await press('add-friends-retry');
    expect(screen.getByTestId('person-ana')).toBeTruthy();
    expect(onViewed).toHaveBeenCalled();
  });

  it('every request failed twice: lets them through as failed', async () => {
    suggest([person('ana', { preselected: true })]);
    requestFriends.mockResolvedValue(OFFLINE);
    await show(AddFriendsStep);
    await press('add-friends-next');
    await wait(1000);
    expect(requestFriends).toHaveBeenCalledTimes(2);
    expect(onNext.mock.calls).toEqual([['failed', { added: 0 }]]);
  });

  it('one that works is enough', async () => {
    suggest([person('ana', { preselected: true }), person('ben', { preselected: true })]);
    requestFriends.mockResolvedValue({ ok: true, data: { results: [{ uid: 'ana', status: 'accepted' }, { uid: 'ben', status: 'failed' }] } });
    await show(AddFriendsStep);
    await press('add-friends-next');
    expect(onNext.mock.calls).toEqual([['added', { added: 1 }]]);
    expect(values.addedUids).toEqual(['ana']);
  });

  it('an inviter counts as the one, until Undo removes the friend', async () => {
    suggest([person('kai', { reason: 'active' })], [{ uid: 'sam', display_name: 'Sam Lee', handle: 'sam', photo_url: null }]);
    await show(AddFriendsStep);
    expect(screen.getByText('Sam invited you. You’re friends now.')).toBeTruthy();
    expect(screen.getByText('Continue')).toBeTruthy();
    await press('undo-sam');
    expect(removeFriend).toHaveBeenCalledWith('sam');
    expect(screen.queryByTestId('invited-by-sam')).toBeNull();
    await press('add-friends-next');
    expect(onNext).not.toHaveBeenCalled();
  });

  it('adds someone found by handle', async () => {
    suggest([]);
    searchUserByHandle.mockResolvedValue([{ uid: 'me', handle: 'me' }, { uid: 'zoe', handle: 'zoe', display_name: 'Zoe' }]);
    await show(AddFriendsStep);
    fireEvent.changeText(screen.getByTestId('add-friends-search'), '@zoe');
    await wait(250);
    expect(screen.queryByTestId('search-result-me')).toBeNull();
    await press('search-result-zoe');
    expect(screen.getByText('Add Zoe')).toBeTruthy();
  });

  it('an invite code makes a friend, which is enough to continue', async () => {
    suggest([]);
    claimInvite.mockResolvedValue({ ok: true, data: { status: 'friends', inviter: { uid: 'sam', display_name: 'Sam Lee', handle: 'sam' } } });
    await show(AddFriendsStep);
    const scrollTo = jest.spyOn(screen.UNSAFE_getByType(ScrollView).instance, 'scrollTo');
    await press('have-code');
    fireEvent.changeText(screen.getByTestId('invite-code-input'), 'K7M 2P9X');
    await wait(0);
    expect(claimInvite).toHaveBeenCalledWith('k7m2p9x', 'code');
    expect(screen.getByText('You and Sam are friends now.')).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith({ y: 0 }); // it is above the people, the code link below
    await press('add-friends-next');
    expect(onNext.mock.calls).toEqual([['added', { added: 0 }]]);
  });

  it('doesn’t wait for a slow contacts sync, and adds its people when they come', async () => {
    values.contacts = 'full';
    let finish;
    syncContactsNow.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    suggest([]);
    await show(AddFriendsStep);
    expect(screen.getByTestId('people-loading')).toBeTruthy();
    await wait(8000);
    expect(screen.queryByTestId('people-loading')).toBeNull();
    suggest([person('ana', { preselected: true })]);
    finish({ ok: true, count: 5000 });
    await wait(0);
    expect(screen.getByText('Add ana')).toBeTruthy();
    expect(onViewed).toHaveBeenCalledTimes(1);
  });

  it('a connection that never answers: people can continue after 5 s', async () => {
    getSuggestions.mockReturnValue(new Promise(() => {}));
    await show(AddFriendsStep);
    await wait(4000);
    fireEvent.press(screen.getByTestId('add-friends-next'));
    expect(onNext).not.toHaveBeenCalled();
    await wait(1500);
    await act(async () => { fireEvent.press(screen.getByTestId('add-friends-next')); });
    expect(onNext).toHaveBeenCalledWith('failed', { added: 0 });
  });

  it('the bar', () => expect([0, 1, 2, 3, 4, 5, 40].map(crewText)).toEqual([
    'Pick at least one', 'That’s a start', 'That’s a start', 'Now it’s a party', 'Now it’s a party', 'Good crew', 'Good crew',
  ]));

  it('the bar shows who was picked, five at most', async () => {
    suggest('abcdefg'.split('').map((uid) => person(uid, { preselected: true })));
    await show(AddFriendsStep);
    expect(screen.getByLabelText('Good crew. 7 picked')).toBeTruthy();
    expect(screen.getByText('+2')).toBeTruthy();
  });

  it.each([
    [{ reason: 'contact' }, 'In your contacts'], [{ reason: 'contact', display_name: 'Sam', contact_name: 'Sam' }, 'In your contacts'],
    [{ reason: 'contact', display_name: 'sunny', contact_name: 'Sam' }, 'Sam in your contacts'],
    [{ reason: 'may_know' }, 'You may know them'], [{ reason: 'mutual', mutual_count: 1 }, '1 mutual friend'],
    [{ reason: 'mutual', mutual_count: 0 }, '2nd degree'], [{ reason: 'extended' }, '3rd degree'], [{ reason: 'active' }, 'Out questing lately'],
  ])('why: %j', (person_, text) => expect(reasonText(person_)).toBe(text));
});

describe('who else', () => {
  const preload = { items: [person('gia', { reason: 'mutual', mutual_count: 2, preselected: true }), person('hugo', { reason: 'mutual', mutual_count: 1 })] };

  it('adds the picked ones to those added before', async () => {
    values.addedUids = ['ana'];
    await show(WhoElseStep, { preload });
    expect(onViewed).toHaveBeenCalledWith({ shown: 2 });
    expect(screen.getByText('2 mutual friends')).toBeTruthy();
    expect(screen.getByText('Add 1 more')).toBeTruthy();
    await press('who-else-next');
    expect(onNext.mock.calls).toEqual([['added', { added: 1 }]]);
    expect(values.addedUids).toEqual(['ana', 'gia']);
  });

  it('nobody picked: continue', async () => {
    await show(WhoElseStep, { preload });
    await press('person-gia');
    await press('who-else-next');
    expect(requestFriends).not.toHaveBeenCalled();
    expect(onNext.mock.calls).toEqual([['none', { added: 0 }]]);
  });
});

describe('invite', () => {
  const ana = { id: '1', name: 'Ana Lima', first: 'Ana', phones: [{ number: '(415) 555-2671', country: null }], key: 'ana lima 4155552671' };
  const bo = { id: '2', name: 'Bo', first: 'Bo', phones: [{ number: '(415) 555-2672', country: null }], key: 'bo 4155552672' };
  beforeEach(() => loadContacts.mockResolvedValue([ana, bo]));

  it('texts the tapped contact and fills a place', async () => {
    await show(InviteStep);
    expect(screen.queryByText(/Invite three|Your code|They’ll get|down for a side quest/)).toBeNull();
    expect(screen.getByText('0 of 3 invited')).toBeTruthy();
    await press('contact-1');
    expect(sendInvite).toHaveBeenCalledWith('sms', expect.objectContaining({ phone: ana.phones[0] }));
    expect(screen.getByText('1 of 3 invited')).toBeTruthy();
    expect(screen.getByLabelText('Ana Lima, invited')).toBeTruthy();
    await press('invite-send');
    expect(sendInvite).toHaveBeenLastCalledWith('share', expect.objectContaining({ url: 'https://newside.quest/invite/k7m2p9x', phone: undefined }));
    expect(screen.getByText('2 of 3 invited')).toBeTruthy();
    await press('invite-next');
    expect(onNext.mock.calls).toEqual([['invited', { opened: 2, channel: 'sms' }]]);
  });

  it('a cancelled text doesn’t count', async () => {
    sendInvite.mockResolvedValue('cancelled');
    await show(InviteStep);
    await press('contact-1');
    expect(screen.getByText('0 of 3 invited')).toBeTruthy();
    expect(screen.getByTestId('invite-skip')).toBeTruthy();
  });

  it('copying doesn’t claim someone was invited', async () => {
    sendInvite.mockResolvedValue('opened');
    await show(InviteStep);
    await press('invite-send');
    expect(screen.getByText('Link ready to send')).toBeTruthy();
    expect(screen.getByTestId('invite-next')).toBeTruthy();
  });

  it('shows the photo the contact has on the phone', async () => {
    getContactByIdAsync.mockResolvedValue({ image: { uri: 'file:///ana.jpg' } });
    await show(InviteStep);
    await press('contact-1');
    await wait(300);
    const inProgress = within(screen.getByTestId('invite-progress')).UNSAFE_getAllByType(Image);
    expect(inProgress.map((image) => image.props.source.uri)).toEqual(['file:///ana.jpg']);
  });

  it('without Messages, a contact gets the share sheet', async () => {
    canText.mockResolvedValueOnce(false);
    await show(InviteStep);
    await press('contact-1');
    expect(sendInvite).toHaveBeenCalledWith('share', expect.objectContaining({ phone: ana.phones[0] }));
  });

  it('skipping takes two taps', async () => {
    await show(InviteStep);
    await press('invite-skip');
    expect(onNext).not.toHaveBeenCalled();
    expect(screen.getByText('Going solo? You can invite people later.')).toBeTruthy();
    await press('invite-skip'); // a double tap doesn't count as the answer
    expect(onNext).not.toHaveBeenCalled();
    await wait(500);
    await press('invite-skip');
    expect(onNext.mock.calls).toEqual([['skipped', { opened: 0 }]]);
  });

  it('offers contacts again after our own no, and Settings after an iOS no', async () => {
    getContacts.mockResolvedValue({ status: 'undetermined' });
    await show(InviteStep);
    expect(screen.queryByTestId('contact-1')).toBeNull();
    expect(screen.getByText('Allow contacts to pick from your list and find friends')).toBeTruthy();
    expect(screen.queryByText(/stored|encrypted/)).toBeNull();
    requestContacts.mockResolvedValueOnce({ status: 'denied' });
    await press('invite-allow');
    expect(syncContactsNow).not.toHaveBeenCalled();
    expect(screen.getByText('Open Settings')).toBeTruthy();
  });

  it('allowing shows the list and syncs', async () => {
    getContacts.mockResolvedValue({ status: 'undetermined' });
    await show(InviteStep);
    await press('invite-allow');
    expect(screen.getByTestId('contact-1')).toBeTruthy();
    expect(syncContactsNow).toHaveBeenCalledTimes(1);
    expect(values.contacts).toBe('full');
  });

  it('searches', async () => {
    await show(InviteStep);
    fireEvent.changeText(screen.getByTestId('invite-search'), 'an');
    await wait(0);
    expect(screen.queryByTestId('contact-2')).toBeNull();
    expect(screen.getByTestId('contact-1')).toBeTruthy();
  });

  it('offline: says so instead of sending a text without a link', async () => {
    getMyInvite.mockResolvedValue(OFFLINE);
    await show(InviteStep);
    await press('contact-1');
    expect(sendInvite).not.toHaveBeenCalled();
    expect(screen.getByText('No connection. Try again when you’re back online.')).toBeTruthy();
  });

  it('shows friends who joined, and keeps the places of invites sent before the app was closed', async () => {
    getMyInvite.mockResolvedValue({ ok: true, data: { code: 'k7m2p9x', url: 'https://newside.quest/invite/k7m2p9x', sent: 3, joined: [{ uid: 'sam', display_name: 'Sam Lee', photo_url: 'https://x.test/sam.jpg' }] } });
    await show(InviteStep);
    expect(screen.getByText('3 of 3 invited')).toBeTruthy();
    expect(within(screen.getByTestId('invite-progress')).queryByText('3')).toBeNull();
    await press('invite-send');
    expect(screen.getByText('4 invited')).toBeTruthy();
    expect(screen.getByLabelText('3 of 3 invited')).toBeTruthy(); // the line is full
    expect(screen.UNSAFE_getAllByType(Image).map((image) => image.props.source?.uri)).toContain('https://x.test/sam.jpg');
  });
});
