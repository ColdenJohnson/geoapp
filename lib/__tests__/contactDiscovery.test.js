import * as Contacts from 'expo-contacts';
import { loadContacts, inferDefaultCountryFromPhone, normalizePhoneForMatching, searchContacts, toE164, toNamedNumbers, toPhoneNumbers } from '../contactDiscovery';

jest.mock('@/lib/onboarding/permissions', () => ({ getFixtureContacts: jest.fn(async () => null) }));

const load = (data) => {
  Contacts.getContactsAsync.mockResolvedValueOnce({ data });
  return loadContacts();
};

describe('contactDiscovery', () => {
  it('infers the default country from an E.164 phone number', () => {
    expect(inferDefaultCountryFromPhone('+14155552671')).toBe('US');
  });

  it('normalizes local phone numbers into E.164', () => {
    expect(normalizePhoneForMatching('(415) 555-2671', 'US')).toBe('+14155552671');
  });

  it.each([
    ['the phone’s region', { number: '(415) 555-2671' }, '+14155552671'],
    ['the contact’s country', { number: '020 7946 0018', country: 'GB' }, '+442079460018'],
    ['the user’s own number', { number: '07911 123456', country: 'US' }, '+447911123456'],
    ['nothing: it has a country code', { number: '+49 30 901820' }, '+4930901820'],
    ['nothing: not a phone number', { number: '*611' }, null],
  ])('finds the country from %s', (_, phone, expected) => {
    expect(toE164(phone, { region: 'US', ownPhone: '+447911123457' })).toBe(expected);
  });

  it('reads people with a number, mobile first, and nameless ones by number', async () => {
    const people = await load([
      { id: '1', name: 'Ana Lima', firstName: 'Ana', phoneNumbers: [{ number: '(415) 555-2671', label: 'home' }, { number: '(415) 555-2672', label: 'mobile' }] },
      { id: '2', name: 'No Number' },
      { id: '3', phoneNumbers: [{ number: '020 7946 0018', countryCode: 'gb' }] },
    ]);
    expect(people.map(({ name, first, phones }) => [name, first, phones[0].number])).toEqual([
      ['Ana Lima', 'Ana', '(415) 555-2672'], ['020 7946 0018', '020', '020 7946 0018'],
    ]);
  });

  it('gives each number once', async () => {
    const people = await load([{ phoneNumbers: [{ number: '(415) 555-2671' }, { number: '+1 415 555 2671' }, { number: 'nope' }] }]);
    await expect(toPhoneNumbers(people, { region: 'US' })).resolves.toEqual(['+14155552671']);
  });

  it('gives each number the name it is saved under, never the number as a name', async () => {
    const people = await load([
      { phoneNumbers: [{ number: '(415) 555-2671' }, { number: '(415) 555-2673' }] },
      { name: 'Ana Lima', phoneNumbers: [{ number: '+1 415 555 2671' }, { number: '(415) 555-2672' }] },
      { name: 'Ana Work', phoneNumbers: [{ number: '(415) 555-2672' }] },
    ]);
    await expect(toNamedNumbers(people, { region: 'US' })).resolves.toEqual([
      { number: '+14155552671', name: 'Ana Lima' }, { number: '+14155552673', name: null }, { number: '+14155552672', name: 'Ana Lima' },
    ]);
  });

  it('searches by the start of any name, or by number', async () => {
    const people = await load([
      { name: 'Ana Lima', phoneNumbers: [{ number: '(415) 555-2671' }] },
      { name: 'Joana', phoneNumbers: [{ number: '(212) 555-0100' }] },
    ]);
    const find = (query) => searchContacts(people, query).map((person) => person.name);
    expect(find('ana')).toEqual(['Ana Lima']);
    expect(find('lim an')).toEqual(['Ana Lima']);
    expect(find('(212) 5')).toEqual(['Joana']);
    expect(find(' ')).toHaveLength(2);
    expect(find('zoe')).toEqual([]);
  });

  it('copes with 6,000 contacts', async () => {
    const people = await load(Array.from({ length: 6000 }, (_, i) => ({ name: `Person ${i}`, phoneNumbers: [{ number: `(415) 555-${String(i).padStart(4, '0')}` }] })));
    const started = Date.now();
    expect(searchContacts(people, 'person 59')).toHaveLength(111);
    expect(Date.now() - started).toBeLessThan(100);
    await expect(toPhoneNumbers(people, { region: 'US' })).resolves.toHaveLength(6000);
  });
});
