import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';

import { fetchContactMatches, requestFriend } from '@/lib/api';
import { deviceRegion, loadContacts, toPhoneNumbers } from '@/lib/contactDiscovery';
import { hasSyncedContacts, syncContactsNow } from '@/lib/contactsSync';
import { getContacts, requestContacts } from '@/lib/onboarding/permissions';

const CONTACTS_INTRO_SEEN_KEY_PREFIX = 'friends_contacts_intro_seen';
export const contactsIntroKey = (uid) => `${CONTACTS_INTRO_SEEN_KEY_PREFIX}_${uid}`;
const hasAccess = async (check) => ['granted', 'limited'].includes((await check()).status);

// "Add from contacts": consent explainer -> system permission -> matches sheet (all preselected)
// -> send requests. The numbers are synced (lib/contactsSync.js), so nothing is read before the user agrees to the explainer,
// also when an older version, which only looked contacts up once, was already allowed to.
export function useContactsFlow({ user, onRequestsSent }) {
  const [consentVisible, setConsentVisible] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [matches, setMatches] = useState([]);
  const [selection, setSelection] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  // Contacts allowed and the explainer agreed to: the hub swaps its "Find friends" card for a quiet header icon.
  const [connected, setConnected] = useState(false);
  const uid = user?.uid;
  const ownPhone = user?.phoneNumber;
  const introKey = contactsIntroKey(uid);

  const markSeen = useCallback(() => {
    if (uid) AsyncStorage.setItem(introKey, 'true').catch(() => {});
  }, [introKey, uid]);

  const isConnected = useCallback(async () => (await hasAccess(getContacts)) && hasSyncedContacts(uid), [uid]);
  useEffect(() => {
    isConnected().then(setConnected).catch(() => {});
  }, [isConnected]);

  const showMatches = useCallback(async () => {
    setConnected(true);
    setSheetVisible(true);
    setLoading(true);
    try {
      syncContactsNow(); // in the background
      const region = deviceRegion();
      const phoneNumbers = await toPhoneNumbers(await loadContacts(), { region, ownPhone });
      const list = phoneNumbers.length ? await fetchContactMatches({ phoneNumbers, defaultCountry: region }) : [];
      const next = Array.isArray(list) ? list.filter((item) => item?.uid) : [];
      setMatches(next);
      setSelection(Object.fromEntries(next.map((item) => [item.uid, true])));
    } catch (error) {
      console.warn('Failed to load contact matches', error);
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, [ownPhone]);

  const open = useCallback(async () => {
    if (await isConnected()) {
      markSeen();
      await showMatches();
    } else {
      setConsentVisible(true);
    }
  }, [isConnected, markSeen, showMatches]);

  const openIfFirstVisit = useCallback(async () => {
    if (!uid) return;
    const seen = await AsyncStorage.getItem(introKey).catch(() => null);
    if (seen !== 'true') await open();
  }, [introKey, open, uid]);

  const accept = useCallback(async () => {
    setConsentVisible(false);
    markSeen();
    if (await hasAccess(requestContacts)) await showMatches();
  }, [markSeen, showMatches]);

  const dismiss = useCallback(() => {
    setConsentVisible(false);
    setSheetVisible(false);
    markSeen();
  }, [markSeen]);

  const toggle = useCallback((targetUid) => {
    setSelection((prev) => ({ ...prev, [targetUid]: !prev[targetUid] }));
  }, []);

  const sendSelected = useCallback(async () => {
    const uids = matches.map((item) => item.uid).filter((id) => selection[id]);
    if (!uids.length) return;
    setSheetVisible(false);
    setBusy(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    try {
      const results = await Promise.allSettled(uids.map((id) => requestFriend({ target_uid: id })));
      if (results.some((r) => r.status === 'fulfilled' && r.value?.success)) await onRequestsSent?.();
    } finally {
      setBusy(false);
    }
  }, [matches, onRequestsSent, selection]);

  const selectedCount = matches.reduce((count, item) => (selection[item.uid] ? count + 1 : count), 0);

  return {
    consentVisible,
    sheetVisible,
    matches,
    selection,
    selectedCount,
    loading,
    busy,
    connected,
    open,
    openIfFirstVisit,
    accept,
    dismiss,
    toggle,
    sendSelected,
  };
}
