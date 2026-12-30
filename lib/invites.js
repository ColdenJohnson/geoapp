// Inviting people: the text, the ways to send it (Messages, or the iOS share sheet), and telling the server, which matches the invited number at sign-up.
import { Alert, Share } from 'react-native';
import { randomUUID } from 'expo-crypto';
import * as SMS from 'expo-sms';

import { deviceRegion, toE164 } from '@/lib/contactDiscovery';
import { recordInvite } from '@/lib/onboarding/api';
import { getDev } from '@/lib/onboarding/dev';

const RETRY_MS = 4000;

export const inviteText = (url) => `down for a side quest? ${url}`;

// The simulator has no Messages, so dev builds with simulated prompts can stand in for it.
const isSimulating = () => __DEV__ && getDev().simulate;
const askSimulatedMessages = (text) => new Promise((resolve) => {
  Alert.alert('SIMULATED Messages', text, [
    { text: 'Cancel', style: 'cancel', onPress: () => resolve({ result: 'cancelled' }) },
    { text: 'Send', onPress: () => resolve({ result: 'sent' }) },
  ]);
});

export const canText = async () => isSimulating() || SMS.isAvailableAsync().catch(() => false);

// Each resolves 'sent', 'opened' (we can't know) or 'cancelled'. `phone`: of the contact the user picked, or null.
const CHANNELS = {
  async sms({ text, phone, number }) {
    const { result } = await (isSimulating() ? askSimulatedMessages(text) : SMS.sendSMSAsync(phone ? [number || phone.number] : [], text));
    return result === 'unknown' ? 'opened' : result;
  },
  async share({ text }) {
    const { action, activityType } = await Share.share({ message: text });
    if (action === Share.dismissedAction) return 'cancelled';
    // iOS says which way was used, once it is done. A copied link hasn't gone to anyone yet.
    return activityType && !/CopyToPasteboard/.test(activityType) ? 'sent' : 'opened';
  },
};

// Without this record the invited number can't be matched, so try a few times. Repeats are harmless: same client_id.
async function record(body, attempts = 3) {
  const { ok, status } = await recordInvite(body);
  if (ok || attempts <= 1 || (status >= 400 && status < 500)) return;
  globalThis.setTimeout(() => record(body, attempts - 1), RETRY_MS);
}

export async function sendInvite(channel, { url, phone = null, ownPhone }) {
  const region = deviceRegion();
  const number = phone ? toE164(phone, { region, ownPhone }) : null;
  const result = await CHANNELS[channel]({ text: inviteText(url), phone, number });
  if (result !== 'cancelled') {
    record({ client_id: randomUUID(), channel, region, result, ...(number ? { phone_numbers: [number] } : null) });
  }
  return result;
}
