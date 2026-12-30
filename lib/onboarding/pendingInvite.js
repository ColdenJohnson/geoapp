// Remembers the invite that opened the app until there is an account to claim it for (SPEC 1.6).
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { claimInvite } from './api';

const KEY = 'onb_pending_invite_v1';

// https://newside.quest/invite/<code> or sidequest://invite/<code>
export function parseInviteCode(url) {
  const match = /^(?:https:\/\/newside\.quest\/|sidequest:\/\/\/?)invite\/([^/?#]+)/i.exec(url || '');
  if (!match) return null;
  const code = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  return code.length === 7 ? code : null;
}

const store = (url) => {
  const code = parseInviteCode(url);
  return code ? AsyncStorage.setItem(KEY, code).catch(() => {}) : null;
};

export function watchInviteLinks(isWanted = () => true) {
  const handle = (url) => (isWanted() ? store(url) : null);
  Linking.getInitialURL().then(handle).catch(() => {});
  const subscription = Linking.addEventListener('url', ({ url }) => handle(url));
  return () => subscription.remove();
}

export const forgetPendingInvite = () => AsyncStorage.removeItem(KEY).catch(() => {});

// Called after the handle is claimed and again at later steps, until the server has answered.
export async function claimPendingInvite() {
  const code = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!code) return null;
  const result = await claimInvite(code, 'link');
  const willNeverWork = [400, 404].includes(result.status); // own invite, or unknown
  if (result.ok || willNeverWork) await AsyncStorage.removeItem(KEY).catch(() => {});
  return result.ok ? result.data : null;
}
