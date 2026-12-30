/* eslint-env jest */
const mockStore = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key) => mockStore[key] ?? null),
  setItem: jest.fn(async (key, value) => { mockStore[key] = value; }),
}));
let mockUser = { uid: 'me', phoneNumber: '+14155550000' };
jest.mock('@react-native-firebase/auth', () => jest.fn(() => ({ currentUser: mockUser })));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'sync-1') }));
jest.mock('@/lib/api', () => ({ fetchContactMatches: jest.fn(async () => [{ uid: 'ana' }]) }));
jest.mock('@/lib/onboarding/api', () => ({ syncContacts: jest.fn() }));
jest.mock('@/lib/onboarding/permissions', () => ({ getContacts: jest.fn(async () => ({ status: 'granted' })), getFixtureContacts: jest.fn(async () => null) }));

const Contacts = require('expo-contacts');
const { fetchContactMatches } = require('@/lib/api');
const { syncContacts } = require('@/lib/onboarding/api');
const { getContacts } = require('@/lib/onboarding/permissions');
const { hasSyncedContacts, maybeResyncContacts, syncContactsNow } = require('../contactsSync');

const people = (count) => ({ data: Array.from({ length: count }, (_, i) => ({ name: `P ${i}`, phoneNumbers: [{ number: `(415) 555-${String(i).padStart(4, '0')}` }] })) });
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockStore).forEach((key) => delete mockStore[key]);
  syncContacts.mockResolvedValue({ ok: true, data: { enabled: true } });
});

it('sends numbers with their names, in chunks of 500 with one id, and marks the last', async () => {
  Contacts.getContactsAsync.mockResolvedValueOnce(people(1200));
  await expect(syncContactsNow()).resolves.toEqual({ ok: true, count: 1200 });
  const calls = syncContacts.mock.calls.map(([call]) => call);
  expect(calls.map(({ numbers, last, syncId, region }) => [numbers.length, last, syncId, region])).toEqual([
    [500, false, 'sync-1', 'US'], [500, false, 'sync-1', 'US'], [200, true, 'sync-1', 'US'],
  ]);
  calls.forEach(({ numbers, names }) => expect(names).toHaveLength(numbers.length));
  expect([calls[1].numbers[1], calls[1].names[1]]).toEqual(['+14155550501', 'P 501']);
  await expect(hasSyncedContacts('me')).resolves.toBe(true);
});

it('names never shift against numbers: repeated, unreadable and nameless numbers, across chunks', async () => {
  const number = (i) => `(415) 555-${String(i).padStart(4, '0')}`;
  const data = [];
  for (let i = 0; i < 1100; i += 1) {
    data.push({ ...(i % 7 ? { name: `P ${i}` } : null), phoneNumbers: [{ number: number(i) }, { number: 'nope' }] });
    if (i % 5 === 0) data.push({ name: `Again ${i}`, phoneNumbers: [{ number: number(i) }] });
  }
  Contacts.getContactsAsync.mockResolvedValueOnce({ data });
  await syncContactsNow();
  const calls = syncContacts.mock.calls.map(([call]) => call);
  expect(calls.map(({ numbers, names }) => [numbers.length, names.length])).toEqual([[500, 500], [500, 500], [100, 100]]);
  calls.forEach(({ numbers, names }) => numbers.forEach((value, at) => {
    const i = Number(value.slice(-4));
    // A nameless contact gets the name of a second entry with the same number, if there is one.
    const nameless = i % 5 ? null : `Again ${i}`;
    expect(names[at]).toBe(i % 7 ? `P ${i}` : nameless);
  }));
});

it('cuts very long names, without breaking an emoji', async () => {
  Contacts.getContactsAsync.mockResolvedValueOnce({ data: [{ name: '🦄'.repeat(80), phoneNumbers: [{ number: '(415) 555-2671' }] }] });
  await syncContactsNow();
  expect(syncContacts.mock.calls[0][0].names).toEqual(['🦄'.repeat(60)]);
});

it('stops at the 5,000 the server keeps', async () => {
  Contacts.getContactsAsync.mockResolvedValueOnce(people(6000));
  await expect(syncContactsNow()).resolves.toMatchObject({ count: 5000 });
  expect(syncContacts).toHaveBeenCalledTimes(10);
});

it('an empty address book still tells the server, so removed contacts disappear', async () => {
  Contacts.getContactsAsync.mockResolvedValueOnce({ data: [] });
  await syncContactsNow();
  expect(syncContacts.mock.calls).toEqual([[{ syncId: 'sync-1', region: 'US', numbers: [], names: [], last: true }]]);
});

it('looks people up once when the server can’t store contacts', async () => {
  Contacts.getContactsAsync.mockResolvedValueOnce(people(600));
  syncContacts.mockResolvedValue({ ok: true, data: { enabled: false } });
  await expect(syncContactsNow()).resolves.toMatchObject({ ok: true, matches: [{ uid: 'ana' }] });
  expect(fetchContactMatches).toHaveBeenCalledTimes(1);
  expect(fetchContactMatches.mock.calls[0][0].phoneNumbers).toHaveLength(600);
});

it('never throws, and a failed sync doesn’t count as one', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  Contacts.getContactsAsync.mockRejectedValueOnce(new Error('no access'));
  await expect(syncContactsNow()).resolves.toEqual({ ok: false, count: 0 });
  Contacts.getContactsAsync.mockResolvedValueOnce(people(1));
  syncContacts.mockResolvedValue({ ok: false, status: 0 });
  await expect(syncContactsNow()).resolves.toEqual({ ok: false, count: 0 });
  await expect(hasSyncedContacts('me')).resolves.toBe(false);
});

describe('weekly resync', () => {
  const syncedDaysAgo = (days) => { mockStore['contacts_synced_v2:me'] = String(Date.now() - days * DAY); };

  it('never for someone who hasn’t agreed to the new wording, even with access to contacts', async () => {
    await maybeResyncContacts('me');
    expect(Contacts.getContactsAsync).not.toHaveBeenCalled();
  });

  it('not for someone who was told that names stay on the phone', async () => {
    mockStore['contacts_synced_v1:me'] = String(Date.now() - 8 * DAY);
    await maybeResyncContacts('me');
    expect(syncContacts).not.toHaveBeenCalled();
  });

  it.each([[6, 'granted', 0], [8, 'granted', 1], [8, 'limited', 1], [8, 'denied', 0]])('%s days later, access %s: %s', async (days, status, times) => {
    syncedDaysAgo(days);
    getContacts.mockResolvedValue({ status });
    await maybeResyncContacts('me');
    expect(syncContacts).toHaveBeenCalledTimes(times);
  });
});
