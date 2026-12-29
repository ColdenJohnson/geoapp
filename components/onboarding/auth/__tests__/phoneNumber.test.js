/* eslint-env jest */
import { getLocales } from 'expo-localization';
import { changeCountry, deviceCountry, editNumber, flag, readNumber } from '../phoneNumber';

const type = (country, keys) => [...keys].reduce((value, key) => editNumber(value, value.text + key), { country, text: '' });
const paste = (country, text) => editNumber({ country, text: '' }, text);
const e164 = (value) => readNumber(value).e164;

it.each([
  ['US', '6505553434', '(650) 555-3434', '+16505553434'],
  ['US', '16505553434', '1 (650) 555-3434', '+16505553434'],
  ['GB', '07911123456', '07911 123456', '+447911123456'], // the old screen kept the 0; Firebase dropped it, so the account is this one
  ['GB', '7911123456', '7911 123456', '+447911123456'],
  ['DE', '01701234567', '0170 1234567', '+491701234567'],
  ['FR', '0612345678', '06 12 34 56 78', '+33612345678'],
  ['IT', '3123456789', '312 345 6789', '+393123456789'],
  ['RU', '89161234567', '8 (916) 123-45-67', '+79161234567'],
])('%s, typed %s', (country, keys, text, number) => {
  const value = type(country, keys);
  expect(value).toEqual({ country, text });
  expect(readNumber(value)).toEqual({ e164: number, isValid: true });
});

describe('a number from another country than the phone', () => {
  it.each([
    ['US', '+44 7911 123456', 'GB', '+447911123456'],
    ['US', '+4407911123456', 'GB', '+447911123456'],
    ['US', '447911123456', 'GB', '+447911123456'],
    ['US', '8613812345678', 'CN', '+8613812345678'],
    ['GB', '16505553434', 'US', '+16505553434'],
    ['GB', '+1 416 555 0123', 'CA', '+14165550123'],
    ['US', '+7 701 234 5678', 'KZ', '+77012345678'],
    ['FR', '+1 (650) 555-3434', 'US', '+16505553434'],
  ])('%s phone, %s', (country, text, found, number) => {
    const value = paste(country, text);
    expect(value.country).toBe(found);
    expect(e164(value)).toBe(number);
  });

  it('works key by key, with and without the +', () => {
    expect(type('US', '+447911123456')).toEqual({ country: 'GB', text: '7911 123456' });
    expect(e164(type('US', '447911123456'))).toBe('+447911123456');
  });

  it('keeps the chosen country when others share its code', () => {
    expect(paste('JE', '+44 7797 712345').country).toBe('JE');
    expect(paste('US', '+1 650 555 3434').country).toBe('US');
  });

  it('never leaves the country while a normal number is typed', () => {
    // 435 is Utah, and 43 is Austria.
    let value = { country: 'US', text: '' };
    for (const key of '4355551234') {
      value = editNumber(value, value.text + key);
      expect(value.country).toBe('US');
    }
  });
});

it('deletes a digit when backspace hits formatting', () => {
  expect(editNumber({ country: 'US', text: '(650)' }, '(650').text).toBe('65');
  expect(editNumber({ country: 'US', text: '+' }, '').text).toBe('');
});

it('is not sendable until it has the right length', () => {
  expect(e164(type('US', '650555'))).toBeNull();
  expect(e164({ country: 'US', text: '' })).toBeNull();
  expect(e164(type('US', '+'))).toBeNull();
});

it('reformats for a country picked by hand', () => {
  expect(e164(changeCountry(type('US', '7911123456'), 'GB'))).toBe('+447911123456');
});

it('starts from the region of the phone', () => {
  getLocales.mockReturnValueOnce([{ regionCode: 'GB' }]);
  expect(deviceCountry()).toBe('GB');
  getLocales.mockReturnValueOnce([{ regionCode: null }]);
  expect(deviceCountry()).toBe('US');
  getLocales.mockReturnValueOnce([{ regionCode: '419' }]);
  expect(deviceCountry()).toBe('US');
  expect(flag('GB')).toBe('🇬🇧');
});
