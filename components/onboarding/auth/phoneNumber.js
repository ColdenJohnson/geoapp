// Reading and formatting a phone number while it is typed, pasted or filled in by iOS. Always ends in E.164.
import { getLocales } from 'expo-localization';
import {
  AsYouType, getCountries, getCountryCallingCode, isSupportedCountry, Metadata, parsePhoneNumberFromString, validatePhoneNumberLength,
} from 'libphonenumber-js';

const MAX_DIGITS = 15;
const digitsOf = (text) => text.replace(/\D/g, '');
const countriesOf = (code) => new Metadata().getCountryCodesForCallingCode(code);

export const COUNTRIES = getCountries();
export const callingCode = (country) => getCountryCallingCode(country);
export const flag = (country) => String.fromCodePoint(...[...country].map((letter) => 0x1F1A5 + letter.charCodeAt(0)));

export function deviceCountry() {
  const region = getLocales()[0]?.regionCode;
  return region && isSupportedCountry(region) ? region : 'US';
}

// The country to show for a full number. Codes such as 44 are shared (GB, Guernsey, Jersey): keep the one already chosen,
// else take the main one. +1 and +7 can be told apart by the number itself.
function countryOf(code, number, current) {
  if (callingCode(current) === code) return current;
  const exact = ['1', '7'].includes(code) ? parsePhoneNumberFromString(number)?.country : null;
  return exact || countriesOf(code)[0];
}

// '4479...' -> the country and the rest. Null while the country code isn't complete. No code is the start of another.
function splitInternational(digits, current) {
  for (let length = 1; length <= Math.min(3, digits.length); length += 1) {
    const code = digits.slice(0, length);
    if (countriesOf(code)) return { country: countryOf(code, `+${digits}`, current), digits: digits.slice(length) };
  }
  return null;
}

function format(digits, country) {
  const national = new AsYouType(country).input(digits);
  if (national !== digits) return national;
  // Many countries only have a format for numbers with their leading 0. Without it, use the international one.
  const code = `+${callingCode(country)}`;
  return new AsYouType().input(code + digits).slice(code.length).trim();
}

// What the field becomes when its text changes from `value.text` to `next`. value: { country, text }.
export function editNumber({ country, text }, next) {
  let digits = digitsOf(next);
  // Backspace on a bracket or space that formatting added: take the digit before it.
  if (next.length < text.length && digits === digitsOf(text)) digits = digits.slice(0, -1);
  digits = digits.slice(0, MAX_DIGITS);

  if (next.trim().startsWith('+')) {
    const split = splitInternational(digits, country);
    return split ? { country: split.country, text: format(split.digits, split.country) } : { country, text: `+${digits}` };
  }
  // Someone abroad typing their full number without the +: it's too long for this country and right for another.
  if (validatePhoneNumberLength(digits, country) === 'TOO_LONG') {
    const full = digits.replace(/^00/, '');
    if (parsePhoneNumberFromString(`+${full}`)?.isValid()) return editNumber({ country, text: '' }, `+${full}`);
  }
  return { country, text: format(digits, country) };
}

// The same digits, in another country's format.
export const changeCountry = ({ text }, country) => ({ country, text: format(digitsOf(text), country) });

// The right length is enough to send: Firebase decides, and our number tables can be older than a new number range.
export function readNumber({ country, text }) {
  const parsed = parsePhoneNumberFromString(text, country);
  return { e164: parsed?.isPossible() ? parsed.number : null, isValid: Boolean(parsed?.isValid()) };
}

export const formatInternational = (e164) => parsePhoneNumberFromString(e164)?.formatInternational() || e164;
