// The only place onboarding reads or asks for the notification and contacts permissions (SPEC 5.2).
// Each call resolves { status: 'granted' | 'limited' | 'denied' | 'undetermined', simulated }.
import * as Contacts from 'expo-contacts';
import * as Notifications from 'expo-notifications';
import { askSimulated, FIXTURE_CONTACTS, getDev, whenDevLoaded } from './dev';

const toStatus = (response) => {
  if (response?.accessPrivileges === 'limited') return 'limited'; // iOS 18: only some contacts
  return ['granted', 'denied'].includes(response?.status) ? response.status : 'undetermined';
};
const real = async (response) => ({ status: toStatus(await response), simulated: false });

// iOS asks only once per install, so dev builds can put a stand-in where the system prompt would be.
async function isSimulating() {
  if (!__DEV__) return false;
  await whenDevLoaded();
  return getDev().simulate;
}

async function get(kind, module) {
  if (await isSimulating()) return { status: getDev().answers[kind] || 'undetermined', simulated: true };
  return real(module.getPermissionsAsync());
}

async function request(kind, module) {
  if (await isSimulating()) {
    // Like iOS: once answered, it never asks again.
    return { status: getDev().answers[kind] || await askSimulated(kind), simulated: true };
  }
  return real(module.requestPermissionsAsync());
}

export const getNotifications = () => get('notifications', Notifications);
export const requestNotifications = () => request('notifications', Notifications);
export const getContacts = () => get('contacts', Contacts);
export const requestContacts = () => request('contacts', Contacts);

// Made-up contacts to use instead of the phone's: "allowed" in a simulated prompt while iOS hasn't allowed it. Otherwise null.
export async function getFixtureContacts() {
  if (!(await isSimulating())) return null;
  const { status } = await Contacts.getPermissionsAsync();
  if (status === 'granted') return null;
  return getDev().answers.contacts === 'limited' ? FIXTURE_CONTACTS.slice(0, 5) : FIXTURE_CONTACTS;
}
