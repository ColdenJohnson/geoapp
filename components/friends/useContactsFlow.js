import { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';

import { fetchContactMatches, requestFriend } from '@/lib/api';
import {
  getContactsPermissionStatus,
  inferDefaultCountryFromPhone,
  loadNormalizedContactPhoneNumbers,
  requestContactsPermission,
} from '@/lib/contactDiscovery';

const CONTACTS_INTRO_SEEN_KEY_PREFIX = 'friends_contacts_intro_seen';

// "Add from contacts": consent explainer -> system permission -> matches sheet (all preselected)
// -> send requests. Contacts are only used once for matching, never stored.
export function useContactsFlow({ user, onRequestsSent }) {
  const [consentVisible, setConsentVisible] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [matches, setMatches] = useState([]);
  const [selection, setSelection] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  // Contacts permission already granted: the hub swaps its "Find friends" card for a quiet header icon.
  const [connected, setConnected] = useState(false);
  const uid = user?.uid;
  const defaultCountry = useMemo(() => inferDefaultCountryFromPhone(user?.phoneNumber), [user?.phoneNumber]);
  const introKey = `${CONTACTS_INTRO_SEEN_KEY_PREFIX}_${uid}`;

  const markSeen = useCallback(() => {
    if (uid) AsyncStorage.setItem(introKey, 'true').catch(() => {});
  }, [introKey, uid]);

  useEffect(() => {
    getContactsPermissionStatus().then((status) => setConnected(status === 'granted')).catch(() => {});
  }, []);

  const showMatches = useCallback(async () => {
    setConnected(true);
    setSheetVisible(true);
    setLoading(true);
    try {
      const phoneNumbers = await loadNormalizedContactPhoneNumbers({ defaultCountry });
      const list = phoneNumbers.length ? await fetchContactMatches({ phoneNumbers, defaultCountry }) : [];
      const next = Array.isArray(list) ? list.filter((item) => item?.uid) : [];
      setMatches(next);
      setSelection(Object.fromEntries(next.map((item) => [item.uid, true])));
    } catch (error) {
      console.warn('Failed to load contact matches', error);
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, [defaultCountry]);

  const open = useCallback(async () => {
    const status = await getContactsPermissionStatus();
    if (status === 'granted') {
      markSeen();
      await showMatches();
    } else {
      setConsentVisible(true);
    }
  }, [markSeen, showMatches]);

  const openIfFirstVisit = useCallback(async () => {
    if (!uid) return;
    const seen = await AsyncStorage.getItem(introKey).catch(() => null);
    if (seen !== 'true') await open();
  }, [introKey, open, uid]);

  const accept = useCallback(async () => {
    setConsentVisible(false);
    markSeen();
    const status = await requestContactsPermission();
    if (status === 'granted') await showMatches();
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
