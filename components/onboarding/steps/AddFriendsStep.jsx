// Pick people to add: closest first, the best guesses already picked. One is required, unless there is nobody (SPEC 1.2).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import Arrive from '@/components/onboarding/Arrive';
import CrewBar from '@/components/onboarding/friends/CrewBar';
import FooterFade from '@/components/onboarding/friends/FooterFade';
import InviteCodeSheet from '@/components/onboarding/friends/InviteCodeSheet';
import InvitedBy from '@/components/onboarding/friends/InvitedBy';
import Orbit from '@/components/onboarding/friends/Orbit';
import PeopleGrid, { GridSkeleton } from '@/components/onboarding/friends/PeopleGrid';
import { findPeople, firstName, forgetPeople } from '@/components/onboarding/friends/people';
import SearchField from '@/components/onboarding/friends/SearchField';
import { sendRequests } from '@/components/onboarding/friends/sendRequests';
import { useMe } from '@/components/onboarding/friends/useMe';
import { usePicks } from '@/components/onboarding/friends/usePicks';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { removeFriend, searchUserByHandle } from '@/lib/api';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const PATIENCE_MS = 5000;
const SEARCH_FROM = 3; // characters, like the friends hub
const merge = (now, more) => {
  const known = new Set(now.map((person) => person.uid));
  return [...now, ...more.filter((person) => !known.has(person.uid))];
};

function useHandleSearch(query, hiddenUids) {
  const [found, setFound] = useState({ query: '', people: [] });
  const wanted = query.trim().replace(/^@+/, '');
  useEffect(() => {
    if (wanted.length < SEARCH_FROM) return undefined;
    let cancelled = false;
    const timer = globalThis.setTimeout(async () => {
      const people = await searchUserByHandle(wanted);
      if (!cancelled) setFound({ query: wanted, people });
    }, 250);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [wanted]);
  const isOn = wanted.length >= SEARCH_FROM;
  return {
    isSearching: isOn && found.query !== wanted,
    results: isOn && found.query === wanted ? found.people.filter((person) => person?.uid && !hiddenUids.has(person.uid)) : null,
  };
}

function SearchResults({ results, onPick }) {
  const colors = usePalette();
  if (!results) return null;
  if (!results.length) return <Text style={[type.body, { color: colors.textMuted }]}>No one found. Check the handle and try again.</Text>;
  return (
    <View>
      {results.map((person) => (
        <PressableScale
          key={person.uid}
          haptic={null}
          scaleTo={0.98}
          onPress={() => onPick(person)}
          accessibilityLabel={`Add ${userLabel(person)}, @${person.handle}`}
          testID={`search-result-${person.uid}`}
          style={styles.result}
        >
          <Avatar user={person} size={44} />
          <View style={styles.fill}>
            <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>{userLabel(person)}</Text>
            <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{`@${person.handle}`}</Text>
          </View>
          <IconSymbol name="plus.circle.fill" size={28} color={colors.accent} />
        </PressableScale>
      ))}
    </View>
  );
}

export default function AddFriendsStep({ onNext, onViewed, flow, active }) {
  const colors = usePalette();
  const { me, refreshFriends } = useMe(flow);
  const [status, setStatus] = useState('loading'); // loading | ready | failed
  const [isSlow, setIsSlow] = useState(false); // still loading, but nobody has to wait for it
  const [items, setItems] = useState([]);
  const [invitedBy, setInvitedBy] = useState([]);
  const [query, setQuery] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [requested, setRequested] = useState(null); // an invite code that became a request instead of a friendship
  const [sending, setSending] = useState(false);
  const { picks, toggle, add, setAll, preselect } = usePicks();
  const touched = useRef(false);
  const alive = useRef(true);
  const scroll = useRef(null);
  const uid = me.uid;
  const withContacts = ['full', 'limited'].includes(flow.get('contacts'));

  const load = useCallback(async () => {
    setStatus('loading');
    const show = (people) => {
      const preselected = people.items.filter((item) => item.preselected);
      setItems((now) => merge(now, people.items));
      setInvitedBy((now) => merge(now, people.invitedBy));
      if (!touched.current) preselect(preselected.map((item) => item.uid));
      return preselected.length;
    };
    const people = await findPeople({ uid, withContacts });
    if (!alive.current) return;
    if (!people.ok) {
      setStatus('failed');
      onViewed({ shown: 0, preselected: 0, top_tier: 'none' });
      return;
    }
    const preselected = show(people);
    setStatus('ready');
    onViewed({ shown: Math.min(people.items.length, 99), preselected, top_tier: people.items[0]?.reason || 'none' });
    const rest = await people.later; // a slow contacts sync: its people join the list
    if (rest?.ok && alive.current) show(rest);
  }, [onViewed, preselect, uid, withContacts]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  useEffect(() => {
    setIsSlow(false);
    if (status !== 'loading') return undefined;
    const timer = globalThis.setTimeout(() => setIsSlow(true), PATIENCE_MS);
    return () => globalThis.clearTimeout(timer);
  }, [status]);

  const hiddenUids = useMemo(() => new Set([uid, ...invitedBy.map((person) => person.uid)]), [invitedBy, uid]);
  const { isSearching, results } = useHandleSearch(query, hiddenUids);
  const shown = useMemo(() => items.filter((item) => !hiddenUids.has(item.uid)), [hiddenUids, items]);
  const picked = shown.filter((item) => picks.has(item.uid));

  const handleToggle = useCallback((target) => { touched.current = true; toggle(target); }, [toggle]);
  const handleFound = (person) => {
    touched.current = true;
    setItems((now) => [person, ...now.filter((item) => item.uid !== person.uid)]);
    add(person.uid);
    setQuery('');
    Keyboard.dismiss();
  };
  const handleClaimed = ({ status: became, inviter }) => {
    setCodeOpen(false);
    if (became === 'requested') setRequested(inviter);
    else setInvitedBy((now) => merge(now, [{ ...inviter, byCode: true }]));
    scroll.current?.scrollTo({ y: 0 }); // the code link is below everyone, the new friend above
    refreshFriends({ force: true });
  };
  const handleUndo = async (person) => {
    setInvitedBy((now) => now.filter((other) => other.uid !== person.uid));
    const result = await removeFriend(person.uid);
    if (result?.success === false) setInvitedBy((now) => merge(now, [person]));
    else {
      setItems((now) => now.filter((item) => item.uid !== person.uid));
      refreshFriends({ force: true });
    }
  };

  const addedBefore = flow.get('addedUids') || []; // the app was closed right after sending
  const hasFriend = invitedBy.length > 0 || Boolean(requested) || addedBefore.length > 0;
  const nobody = status === 'ready' && !shown.length;

  const leave = (result, added) => {
    flow.set('addedUids', Array.from(new Set([...addedBefore, ...added])));
    flow.set('invitedBy', invitedBy.map((person) => person.uid));
    forgetPeople();
    onNext(result, { added: Math.min(added.length, 99) });
  };
  const handleContinue = async () => {
    if (sending) return;
    if (!picked.length) {
      if (hasFriend) leave('added', []);
      else leave(status === 'ready' ? 'nobody' : 'failed', []);
      return;
    }
    setSending(true);
    const added = await sendRequests(picked.map((person) => person.uid));
    if (!alive.current) return;
    if (added.length) refreshFriends({ force: true });
    leave(added.length || hasFriend ? 'added' : 'failed', added);
  };

  const needsOne = status === 'ready' && !picked.length && !hasFriend && !nobody;
  let label = 'Continue';
  if (picked.length === 1) label = `Add ${firstName(picked[0])}`;
  else if (picked.length) label = `Add ${picked.length} friends`;
  else if (needsOne) label = 'Add friends';

  const footer = isTyping ? null : (
    <>
      <FooterFade />
      {status !== 'loading' && shown.length ? <CrewBar count={picked.length + invitedBy.length} /> : null}
      <RingButton
        label={label}
        haptic="primary"
        loading={sending}
        disabled={(status === 'loading' && !isSlow) || needsOne}
        onPress={handleContinue}
        testID="add-friends-next"
      />
    </>
  );

  let sub = 'Pick at least one. More is better.';
  if (nobody) sub = 'Nobody to add yet. Search a handle, or bring your own friends next.';
  if (status === 'failed') sub = undefined;

  return (
    <StepScreen
      testID="step-add_friends"
      scrollRef={scroll}
      heading={nobody && !invitedBy.length ? 'You’re early' : 'Add your friends'}
      accentWord={nobody && !invitedBy.length ? 'early' : 'friends'}
      sub={sub}
      keyboard={active && !codeOpen}
      footer={footer}
    >
      <View style={styles.content}>
        {invitedBy.map((person) => <InvitedBy key={person.uid} person={person} me={me} onUndo={handleUndo} />)}
        {requested ? <Text style={[type.body, { color: colors.text }]}>{`Request sent to ${firstName(requested)}.`}</Text> : null}
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="Search by handle"
          busy={isSearching}
          onFocus={() => setIsTyping(true)}
          onBlur={() => setIsTyping(false)}
          testID="add-friends-search"
        />
        <SearchResults results={results} onPick={handleFound} />
        {status === 'loading' ? <GridSkeleton /> : null}
        {status === 'failed' ? (
          <View style={styles.failed}>
            <Text style={[type.title, { color: colors.text }]}>Couldn’t load people.</Text>
            <PillButton label="Try again" variant="secondary" onPress={load} testID="add-friends-retry" />
          </View>
        ) : null}
        {shown.length ? (
          <PeopleGrid
            people={shown}
            selected={picks}
            onToggle={handleToggle}
            onSelectAll={(on) => { touched.current = true; setAll(on ? shown.map((person) => person.uid) : []); }}
          />
        ) : null}
        {nobody && !isTyping ? <Arrive style={styles.scene}><Orbit uri={me.photo_url} name={me.display_name} stage="early" scale={0.72} photoSize={92} /></Arrive> : null}
        {status !== 'loading' ? (
          <PressableScale onPress={() => setCodeOpen(true)} hitSlop={8} style={styles.code} testID="have-code">
            <Text style={[type.label, { color: colors.text }]}>Have an invite code?</Text>
          </PressableScale>
        ) : null}
      </View>
      <InviteCodeSheet visible={codeOpen} onClose={() => setCodeOpen(false)} onClaimed={handleClaimed} />
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: space.s4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s2 },
  failed: { alignItems: 'center', gap: space.s4, paddingVertical: space.s8 },
  scene: { height: 270, overflow: 'hidden' },
  code: { alignSelf: 'center', paddingVertical: space.s3 },
});
