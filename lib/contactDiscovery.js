// The phone's contacts: reading them and turning their numbers into E.164. Names and numbers are synced (lib/contactsSync.js).
import * as Contacts from 'expo-contacts';
import { getLocales } from 'expo-localization';
import { parsePhoneNumberFromString } from 'libphonenumber-js';

import { getFixtureContacts } from '@/lib/onboarding/permissions';

const PARSED_AT_ONCE = 80; // parsing thousands of numbers in one go would freeze the screen

function normalizeCountryCode(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  return trimmed || null;
}

export const deviceRegion = () => normalizeCountryCode(getLocales()[0]?.regionCode) || 'US';

export function inferDefaultCountryFromPhone(phoneNumber) {
  if (typeof phoneNumber !== 'string' || !phoneNumber.trim()) {
    return null;
  }

  try {
    const parsed = parsePhoneNumberFromString(phoneNumber);
    return parsed?.country || null;
  } catch (error) {
    return null;
  }
}

export function normalizePhoneForMatching(value, defaultCountry) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const parsed = defaultCountry
      ? parsePhoneNumberFromString(trimmed, defaultCountry)
      : parsePhoneNumberFromString(trimmed);
    if (!parsed?.isValid()) {
      return null;
    }
    return parsed.number;
  } catch (error) {
    return null;
  }
}

// A number saved without a country code: try the contact's own country, then the phone's region, then the user's number's country.
export function toE164(phone, { region, ownPhone } = {}) {
  const countries = new Set([phone.country, region, inferDefaultCountryFromPhone(ownPhone)].filter(Boolean));
  for (const country of countries.size ? countries : [undefined]) {
    const number = normalizePhoneForMatching(phone.number, country);
    if (number) return number;
  }
  return null;
}

// Mobile numbers first: they can get a text.
const isMobile = (label) => /mobile|iphone|cell/i.test(label || '');

// Everyone with a phone number: [{ id, name, first, phones: [{ number, country }], key, isNamed }]. `key` is what search looks through.
export async function loadContacts() {
  const result = { data: await getFixtureContacts() };
  if (!result.data) {
    Object.assign(result, await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers], sort: 'userDefault',
    }));
  }
  const people = [];
  for (const contact of Array.isArray(result.data) ? result.data : []) {
    const phones = (Array.isArray(contact?.phoneNumbers) ? contact.phoneNumbers : [])
      .map((entry) => ({ number: entry?.number || entry?.digits || '', country: normalizeCountryCode(entry?.countryCode), label: entry?.label }))
      .filter((phone) => phone.number)
      .sort((a, b) => isMobile(b.label) - isMobile(a.label));
    if (phones.length) {
      const ownName = (contact.name || [contact.firstName, contact.lastName].filter(Boolean).join(' ')).trim();
      const name = ownName || phones[0].number;
      people.push({
        id: String(contact.id ?? people.length),
        name,
        first: (contact.firstName || name.split(/\s+/)[0]).trim(),
        phones,
        isNamed: Boolean(ownName),
        key: `${name} ${phones.map((phone) => phone.number.replace(/\D/g, '')).join(' ')}`.toLowerCase(),
      });
    }
  }
  return people;
}

// Every word must start a name, or appear in a number.
export function searchContacts(people, query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return people;
  const digits = query.replace(/\D/g, '');
  const isNumber = digits.length >= 2 && !/[^\d\s()+.-]/.test(query);
  return people.filter(({ key }) => (
    isNumber ? key.includes(digits) : words.every((word) => key.startsWith(word) || key.includes(` ${word}`))
  ));
}

// The contacts' distinct numbers in E.164, each with the name it is saved under (null without one): [{ number, name }]. Pauses regularly, so animations keep running with thousands of contacts.
export async function toNamedNumbers(people, options) {
  const names = new Map();
  const phones = people.flatMap((person) => person.phones.map((phone) => ({ ...phone, name: person.isNamed ? person.name : null })));
  for (let i = 0; i < phones.length; i += PARSED_AT_ONCE) {
    for (const phone of phones.slice(i, i + PARSED_AT_ONCE)) {
      const number = toE164(phone, options);
      if (number && !names.get(number)) names.set(number, phone.name);
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => { globalThis.setTimeout(resolve, 0); });
  }
  return Array.from(names, ([number, name]) => ({ number, name }));
}

export const toPhoneNumbers = async (people, options) => (await toNamedNumbers(people, options)).map(({ number }) => number);
