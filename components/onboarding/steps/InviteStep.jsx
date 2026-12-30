// Invite three friends: tap a contact to text them, or send the link some other way. Nobody is ever preselected, and nothing is
// sent without the user doing it. Skipping takes two taps.
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as Contacts from 'expo-contacts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Channels from '@/components/onboarding/friends/Channels';
import ContactRow from '@/components/onboarding/friends/ContactRow';
import FooterFade from '@/components/onboarding/friends/FooterFade';
import SearchField from '@/components/onboarding/friends/SearchField';
import Tickets, { TICKETS } from '@/components/onboarding/friends/Tickets';
import { useMe } from '@/components/onboarding/friends/useMe';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { loadContacts, searchContacts } from '@/lib/contactDiscovery';
import { syncContactsNow } from '@/lib/contactsSync';
import { canText, inviteText, sendInvite } from '@/lib/invites';
import { getMyInvite } from '@/lib/onboarding/api';
import { light, soft } from '@/lib/onboarding/feel';
import { getContacts, requestContacts } from '@/lib/onboarding/permissions';
import { radii, sizes, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const SMALL_PHONE = 860;
const READ_MS = 500;
const COPIED_MS = 1800;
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
  const [names, setNames] = useState([]); // of invites that were surely sent
  const [states, setStates] = useState({}); // contact id -> 'sent' | 'opened'
  const [composers, setComposers] = useState([]); // channels used, in order
  const [picked, setPicked] = useState(null); // the last contact tapped: WhatsApp goes to them
  const [copied, setCopied] = useState(false);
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
    // Sent before the app was closed: those tickets stay filled.
    setNames((now) => (now.length ? now : Array(Math.min(result.data.sent || 0, TICKETS)).fill('')));
    return result.data;
  }, []);
  useEffect(() => {
    loadLink();
    canText().then(setWithMessages);
  }, [loadLink]);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = globalThis.setTimeout(() => setCopied(false), COPIED_MS);
    return () => globalThis.clearTimeout(timer);
  }, [copied]);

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
      if (result === 'sent') setNames((now) => [...now, contact?.first || '']);
      else light();
      if (channel === 'copy') setCopied(true);
    } catch (error) {
      console.warn('Invite failed', error?.message);
    } finally {
      busy.current = false;
    }
  }, [link, loadLink, phoneNumber]);

  const handleContact = useCallback((contact) => {
    setPicked(contact);
    // No Messages on this device: the share sheet can still reach them.
    send(withMessages ? 'sms' : 'share', contact);
  }, [send, withMessages]);
  const handleChannel = (channel) => {
    const isForPicked = channel === 'whatsapp' && picked && states[picked.id] !== 'sent';
    send(channel, isForPicked ? picked : null);
  };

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

  const hasInvited = names.length > 0 || composers.length > 0;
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
      <Channels onPress={handleChannel} withMessages={withMessages} copied={copied} />
      {hasInvited ? <RingButton label="Continue" onPress={handleContinue} testID="invite-next" /> : (
        <>
          {isSure ? <Text accessibilityLiveRegion="polite" style={[type.meta, styles.centered, { color: colors.textMuted }]}>Going solo? You can invite people later.</Text> : null}
          <PillButton label={isSure ? 'Skip anyway' : 'Skip'} variant="ghost" haptic={null} onPress={handleSkip} style={styles.skip} testID="invite-skip" />
        </>
      )}
    </>
  );

  let counter = `${Math.min(names.length, TICKETS)} of ${TICKETS} invited`;
  if (!names.length && composers.length) counter = 'Link ready to send';
  const canSee = HAS_ACCESS.includes(status);
  // On small phones the contacts matter more, and Messages shows the text anyway.
  const showsPreview = height >= SMALL_PHONE || !canSee;

  return (
    <StepScreen
      testID="step-invite"
      heading="Side questing is more fun with friends"
      accentWord="friends"
      sub="Invite three and get going."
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
        <Tickets names={names} />
        <View>
          <Text accessibilityLiveRegion="polite" style={[type.label, styles.centered, { color: colors.textMuted }]}>{counter}</Text>
          {link ? <Text style={[type.meta, styles.centered, { color: colors.textMuted }]}>{`Your code: ${link.code}`}</Text> : null}
        </View>
        {showsPreview ? (
          <View style={[styles.preview, { backgroundColor: colors.surface }]}>
            <Text style={[type.meta, { color: colors.textMuted }]}>They’ll get</Text>
            <Text style={[type.body, { color: colors.text }]}>{inviteText(link?.url || '').trim()}</Text>
          </View>
        ) : null}
        {status && !canSee ? (
          <View style={[styles.access, { backgroundColor: colors.surface }]}>
            <View style={styles.fill}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>Allow contacts to pick from your list and find friends</Text>
              <Text style={[type.meta, { color: colors.textMuted }]}>Phone numbers are sent to SideQuest and stored hashed. Names stay on your phone.</Text>
            </View>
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
  preview: { padding: space.s4, gap: space.s1, borderRadius: radii.media, borderBottomLeftRadius: space.s1 },
  access: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s4, borderRadius: radii.group },
  search: { gap: space.s2, paddingTop: space.s1 },
  skip: { marginVertical: 4 }, // as tall as Continue, so nothing moves when they swap
  more: { alignSelf: 'center' },
  empty: { textAlign: 'center', paddingVertical: space.s6 },
});
