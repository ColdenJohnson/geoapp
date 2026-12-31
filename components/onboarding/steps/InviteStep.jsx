// Invite friends: tap a contact to text them, or send the link with the iOS share sheet. Nobody is ever preselected, and nothing is
// sent without the user doing it. Skipping takes two taps.
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Contacts from 'expo-contacts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ContactRow from '@/components/onboarding/friends/ContactRow';
import FooterFade from '@/components/onboarding/friends/FooterFade';
import InviteProgress, { PLACES } from '@/components/onboarding/friends/InviteProgress';
import SearchField from '@/components/onboarding/friends/SearchField';
import { useMe } from '@/components/onboarding/friends/useMe';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { loadContacts, searchContacts } from '@/lib/contactDiscovery';
import { syncContactsNow } from '@/lib/contactsSync';
import { canText, sendInvite } from '@/lib/invites';
import { getMyInvite } from '@/lib/onboarding/api';
import { light, soft } from '@/lib/onboarding/feel';
import { getContacts, requestContacts } from '@/lib/onboarding/permissions';
import { radii, sizes, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const READ_MS = 500;
const OFFLINE = 'No connection. Try again when you’re back online.';
const HAS_ACCESS = ['granted', 'limited'];
const BAR = sizes.iconButton + space.s2; // the bar at the top of StepScreen
const NOBODY = [];
const keyOf = (contact) => contact.id;

// The contacts to pick from, and what to offer when we can't see them.
function useContactList(flow) {
  const [status, setStatus] = useState(null); // granted | limited | denied | undetermined
  const [contacts, setContacts] = useState(null); // null while loading
  const latest = useRef(null);

  const read = useCallback(async (next) => {
    latest.current = next;
    setStatus(next);
    if (!HAS_ACCESS.includes(next)) return;
    setContacts(await loadContacts().catch((error) => {
      console.warn('Couldn’t read contacts', error?.message);
      return NOBODY;
    }));
  }, []);

  const agree = useCallback((next) => {
    if (HAS_ACCESS.includes(next)) {
      flow.set('contacts', next === 'granted' ? 'full' : 'limited');
      syncContactsNow(); // in the background: it finds friends for later
    }
    return read(next);
  }, [flow, read]);

  useEffect(() => {
    getContacts().then(({ status: now }) => read(now)).catch(() => read('denied'));
    // Back from Settings.
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active' || latest.current !== 'denied') return;
      const { status: now } = await getContacts().catch(() => ({}));
      if (HAS_ACCESS.includes(now)) agree(now);
    });
    return () => subscription.remove();
  }, [agree, read]);

  const allow = useCallback(async () => {
    if (latest.current === 'denied') {
      Linking.openSettings();
      return;
    }
    const { status: now } = await requestContacts().catch(() => ({ status: 'denied' }));
    agree(now);
  }, [agree]);
  const chooseMore = useCallback(async () => {
    await Contacts.presentAccessPickerAsync().catch(() => {});
    agree('limited');
  }, [agree]);

  return { status, contacts, allow, chooseMore };
}

export default function InviteStep({ onNext, onSkip, flow }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { phoneNumber } = useMe(flow);
  const { status, contacts, allow, chooseMore } = useContactList(flow);
  const [link, setLink] = useState(null); // { code, url }
  const [withMessages, setWithMessages] = useState(true);
  const [query, setQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [invited, setInvited] = useState([]); // who was surely sent one: { contactId, display_name }, or {} when we don't know who
  const [states, setStates] = useState({}); // contact id -> 'sent' | 'opened'
  const [composers, setComposers] = useState([]); // channels used, in order
  const [problem, setProblem] = useState(null);
  const [isSure, setIsSure] = useState(false);
  const askedAt = useRef(0); // when Skip asked “Going solo?”
  const busy = useRef(false);
  const list = useRef(null);
  const searchBox = useRef(null);
  const scrolled = useRef(0);

  const loadLink = useCallback(async () => {
    const result = await getMyInvite();
    if (!result.ok) return null;
    setLink(result.data);
    // Friends who joined already, and invites sent before the app was closed: those places stay filled.
    const { joined = [], sent = 0 } = result.data;
    setInvited((now) => (now.length ? now : [...joined, ...Array(Math.max(0, sent - joined.length)).fill({})]));
    return result.data;
  }, []);
  useEffect(() => {
    loadLink();
    canText().then(setWithMessages);
  }, [loadLink]);

  const send = useCallback(async (channel, contact) => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    try {
      const ready = link || await loadLink();
      if (!ready) {
        setProblem(OFFLINE);
        return;
      }
      const result = await sendInvite(channel, { url: ready.url, phone: contact?.phones[0], ownPhone: phoneNumber });
      if (result === 'cancelled') return;
      setComposers((now) => [...now, channel]);
      if (contact) setStates((now) => ({ ...now, [contact.id]: result }));
      if (result === 'sent') setInvited((now) => [...now, contact ? { contactId: contact.id, display_name: contact.name } : {}]);
      else light();
    } catch (error) {
      console.warn('Invite failed', error?.message);
    } finally {
      busy.current = false;
    }
  }, [link, loadLink, phoneNumber]);

  const handleContact = useCallback((contact) => {
    // No Messages on this device: the share sheet can still reach them.
    send(withMessages ? 'sms' : 'share', contact);
  }, [send, withMessages]);

  const search = useDeferredValue(query);
  const found = useMemo(() => searchContacts(contacts || NOBODY, search), [contacts, search]);
  const renderItem = useCallback(({ item }) => <ContactRow contact={item} state={states[item.id]} onPress={handleContact} />, [handleContact, states]);

  const handleSearchFocus = () => {
    setIsTyping(true);
    // Bring the field to the top, so the results show above the keyboard. After the footer has made room.
    globalThis.setTimeout(() => searchBox.current?.measureInWindow((x, y) => {
      list.current?.scrollToOffset({ offset: scrolled.current + y - insets.top - BAR, animated: true });
    }), 60);
  };

  const hasInvited = invited.length > 0 || composers.length > 0;
  const handleContinue = () => onNext('invited', { opened: Math.min(composers.length, 99), ...(composers.length ? { channel: composers[0] } : null) });
  const handleSkip = () => {
    if (Date.now() - askedAt.current < READ_MS) return; // a double tap must not answer the question
    if (isSure) {
      onSkip({ opened: 0 });
      return;
    }
    soft();
    askedAt.current = Date.now();
    setIsSure(true);
  };

  const footer = isTyping ? null : (
    <>
      <FooterFade />
      {problem ? <Text accessibilityLiveRegion="polite" style={[type.meta, styles.centered, { color: colors.danger }]}>{problem}</Text> : null}
      <PillButton
        label="Send invite"
        icon="paperplane.fill"
        variant={hasInvited ? 'secondary' : 'primary'}
        onPress={() => send('share')}
        testID="invite-send"
      />
      {hasInvited ? <PillButton label="Continue" onPress={handleContinue} testID="invite-next" /> : (
        <>
          {isSure ? <Text accessibilityLiveRegion="polite" style={[type.meta, styles.centered, { color: colors.textMuted }]}>Going solo? You can invite people later.</Text> : null}
          <PillButton label={isSure ? 'Skip anyway' : 'Skip'} variant="ghost" haptic={null} onPress={handleSkip} testID="invite-skip" />
        </>
      )}
    </>
  );

  let counter = invited.length > PLACES ? `${invited.length} invited` : `${invited.length} of ${PLACES} invited`;
  if (!invited.length && composers.length) counter = 'Link ready to send';
  const canSee = HAS_ACCESS.includes(status);

  return (
    <StepScreen
      testID="step-invite"
      heading="Side questing is more fun with friends"
      accentWord="friends"
      keyboard
      footer={footer}
      list={{
        ref: list,
        data: canSee ? found : NOBODY,
        renderItem,
        keyExtractor: keyOf,
        keyboardDismissMode: 'on-drag',
        onScroll: (event) => { scrolled.current = event.nativeEvent.contentOffset.y; },
        scrollEventThrottle: 32,
        initialNumToRender: 8,
        maxToRenderPerBatch: 12,
        windowSize: 9,
        ListEmptyComponent: canSee && contacts ? (
          <Text style={[type.body, styles.empty, { color: colors.textMuted }]}>{search.trim() ? 'No one by that name.' : 'No contacts to show.'}</Text>
        ) : null,
        // While typing, there is always enough room to keep the search field at the top.
        ListFooterComponent: isTyping ? <View style={{ height }} /> : null,
      }}
    >
      <View style={styles.header}>
        <InviteProgress friends={invited} />
        <Text accessibilityLiveRegion="polite" style={[type.label, styles.centered, { color: colors.textMuted }]}>{counter}</Text>
        {status && !canSee ? (
          <View style={[styles.access, { backgroundColor: colors.surface }]}>
            <Text style={[type.bodyStrong, styles.fill, { color: colors.text }]}>Allow contacts to pick from your list and find friends</Text>
            <RingButton label={status === 'denied' ? 'Open Settings' : 'Allow'} ring={!hasInvited} on="surface" onPress={allow} testID="invite-allow" />
          </View>
        ) : null}
        {canSee ? (
          <View ref={searchBox} style={styles.search}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="Search contacts"
              busy={!contacts}
              onFocus={handleSearchFocus}
              onBlur={() => setIsTyping(false)}
              testID="invite-search"
            />
            {status === 'limited' ? <PillButton label="Choose more" size="sm" variant="secondary" onPress={chooseMore} style={styles.more} testID="invite-choose-more" /> : null}
          </View>
        ) : null}
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { gap: space.s3, marginBottom: space.s2 },
  centered: { textAlign: 'center' },
  access: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s4, borderRadius: radii.group },
  search: { gap: space.s2, paddingTop: space.s1 },
  more: { alignSelf: 'center' },
  empty: { textAlign: 'center', paddingVertical: space.s6 },
});
