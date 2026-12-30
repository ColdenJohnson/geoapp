/* eslint-env jest */
import { Share } from 'react-native';
import * as SMS from 'expo-sms';
import { recordInvite } from '@/lib/onboarding/api';
import { inviteText, sendInvite } from '../invites';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'id-1') }));
jest.mock('@/lib/onboarding/api', () => ({ recordInvite: jest.fn(async () => ({ ok: true })) }));
jest.mock('@/lib/onboarding/dev', () => ({ getDev: () => ({ simulate: false }) }));
jest.mock('@/lib/onboarding/permissions', () => ({ getFixtureContacts: jest.fn(async () => null) }));

const url = 'https://newside.quest/invite/k7m2p9x';
const TEXT = 'down for a side quest? https://newside.quest/invite/k7m2p9x';
const phone = { number: '(415) 555-2671', country: null };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
});

it('the text is exactly this', () => expect(inviteText(url)).toBe(TEXT));

it.each([['sent', 'sent'], ['unknown', 'opened']])('Messages says %s: recorded as %s, with the picked number', async (said, result) => {
  SMS.sendSMSAsync.mockResolvedValueOnce({ result: said });
  await expect(sendInvite('sms', { url, phone })).resolves.toBe(result);
  expect(SMS.sendSMSAsync).toHaveBeenCalledWith(['+14155552671'], TEXT);
  expect(recordInvite).toHaveBeenCalledWith({ client_id: 'id-1', channel: 'sms', region: 'US', result, phone_numbers: ['+14155552671'] });
});

it('a cancelled message or share isn’t recorded', async () => {
  SMS.sendSMSAsync.mockResolvedValueOnce({ result: 'cancelled' });
  await expect(sendInvite('sms', { url, phone })).resolves.toBe('cancelled');
  Share.share.mockResolvedValueOnce({ action: Share.dismissedAction });
  await expect(sendInvite('share', { url })).resolves.toBe('cancelled');
  expect(recordInvite).not.toHaveBeenCalled();
});

it('a number we can’t read still gets the text, but isn’t recorded', async () => {
  await sendInvite('sms', { url, phone: { number: '12345' } });
  expect(SMS.sendSMSAsync).toHaveBeenCalledWith(['12345'], TEXT);
  expect(recordInvite.mock.calls[0][0]).not.toHaveProperty('phone_numbers');
});

it('the share sheet gets the same text', async () => {
  await expect(sendInvite('share', { url })).resolves.toBe('opened');
  expect(Share.share).toHaveBeenCalledWith({ message: TEXT });
});

it.each([
  ['com.apple.UIKit.activity.Message', 'sent'], ['net.whatsapp.WhatsApp.ShareExtension', 'sent'], ['com.apple.UIKit.activity.CopyToPasteboard', 'opened'],
])('the share sheet says %s: %s', async (activityType, result) => {
  Share.share.mockResolvedValueOnce({ action: Share.sharedAction, activityType });
  await expect(sendInvite('share', { url })).resolves.toBe(result);
});

it('tries again when the server couldn’t be reached, not when it said no', async () => {
  jest.useFakeTimers();
  recordInvite.mockResolvedValueOnce({ ok: false, status: 0 }).mockResolvedValueOnce({ ok: false, status: 429 });
  await sendInvite('share', { url });
  await jest.advanceTimersByTimeAsync(20000);
  expect(recordInvite).toHaveBeenCalledTimes(2);
  jest.useRealTimers();
});
