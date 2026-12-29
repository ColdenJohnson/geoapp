import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthContext } from '@/hooks/AuthContext';
import {
  acceptFriendRequest,
  cancelFriendRequest,
  dismissFriendSuggestion,
  rejectFriendRequest,
  requestFriend,
  searchUserByHandle,
} from '@/lib/api';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';
import { refreshFeed, removeFeedSuggestion, useFeed } from '@/lib/feedStore';
import { showGlobalToast } from '@/lib/globalToast';
import { success } from '@/lib/haptics';
import { useContactsFlow } from '@/components/friends/useContactsFlow';
import ContactsSheet from '@/components/friends/ContactsSheet';
import UserRow from '@/components/friends/UserRow';
import InviteCodeSheet from '@/components/onboarding/friends/InviteCodeSheet';
import { firstName } from '@/components/onboarding/friends/people';
import PrimerCard from '@/components/onboarding/PrimerCard';
import SuggestionsRow from '@/components/feed/SuggestionsRow';
import Card from '@/components/ui/Card';
import { GroupedList } from '@/components/ui/GroupedList';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

function normalizeHandleQuery(value) {
  return typeof value === 'string' ? value.trim().replace(/^@+/, '') : '';
}

function filterFriends(friends, query) {
  const list = Array.isArray(friends) ? friends.filter((f) => f?.uid) : [];
  const q = normalizeHandleQuery(query).toLowerCase();
  const sorted = [...list].sort((a, b) => (a.display_name || a.handle || '').localeCompare(b.display_name || b.handle || ''));
  if (!q) return sorted;
  return sorted.filter((f) => [f.handle, f.display_name].some((v) => typeof v === 'string' && v.toLowerCase().includes(q)));
}

function SectionLabel({ label, count, colors }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.s2, paddingHorizontal: space.s5, marginBottom: space.s2 }}>
      <Text style={[type.title, { color: colors.text }]}>{label}</Text>
      {count ? <Text style={[type.meta, { color: colors.textMuted }]}>{count}</Text> : null}
    </View>
  );
}

function EmptyState({ icon, title, hint, action, colors }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.s10, paddingHorizontal: space.s8, gap: space.s2 }}>
      <View style={{ width: 72, height: 72, borderRadius: radii.full, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: space.s2 }}>
        <IconSymbol name={icon} size={30} color={colors.textMuted} weight="medium" />
      </View>
      <Text style={[type.title, { color: colors.text, textAlign: 'center' }]}>{title}</Text>
      {hint ? <Text style={[type.body, { color: colors.textMuted, textAlign: 'center' }]}>{hint}</Text> : null}
      {action}
    </View>
  );
}

// Friends hub, in discovery order: add by handle, incoming requests, the contacts CTA, suggestions, sent requests, friends.
// Route /friends is also a push-notification target. Params: `handle` prefills the search, `section=requests`
// scrolls to the incoming requests (suggestions still follow them).
export default function FriendsHubScreen() {
  const {
    user,
    friends,
    friendRequests,
    refreshFriends,
    refreshFriendRequests,
    applyUploadResult,
  } = useContext(AuthContext);
  const feed = useFeed();
  const { handle: handleParam, section: sectionParam } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const listRef = useRef(null);
  const requestsYRef = useRef(null);
  const scrolledToSectionRef = useRef(false);
  const [query, setQuery] = useState(() => normalizeHandleQuery(Array.isArray(handleParam) ? handleParam[0] : handleParam));
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busyUids, setBusyUids] = useState({});
  const [sentUids, setSentUids] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);

  const refreshAll = useCallback(
    () => Promise.all([refreshFriends({ force: true }), refreshFriendRequests({ force: true })]),
    [refreshFriends, refreshFriendRequests]
  );
  const contacts = useContactsFlow({ user, onRequestsSent: refreshAll });
  const { openIfFirstVisit } = contacts;

  useEffect(() => {
    refreshFriendRequests({ force: true });
    refreshFeed(); // suggestions come with the feed; no-op when it is fresh
    openIfFirstVisit().catch(() => {});
  }, [openIfFirstVisit, refreshFriendRequests]);

  useEffect(() => {
    const handle = normalizeHandleQuery(Array.isArray(handleParam) ? handleParam[0] : handleParam);
    if (handle) setQuery(handle);
  }, [handleParam]);

  const normalizedQuery = normalizeHandleQuery(query);
  useEffect(() => {
    if (normalizedQuery.length < 3) {
      setSearchResults([]);
      setSearching(false);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    const timer = globalThis.setTimeout(async () => {
      const results = await searchUserByHandle(normalizedQuery);
      if (cancelled) return;
      setSearchResults(Array.isArray(results) ? results.slice(0, 5) : []);
      setSearching(false);
    }, 250);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [normalizedQuery]);

  const incoming = useMemo(() => friendRequests?.incoming || [], [friendRequests?.incoming]);
  const outgoing = useMemo(() => friendRequests?.outgoing || [], [friendRequests?.outgoing]);
  const friendUids = useMemo(() => new Set((friends || []).map((f) => f?.uid)), [friends]);
  const visibleFriends = useMemo(() => filterFriends(friends, query), [friends, query]);
  const addResults = useMemo(
    () => searchResults.filter((r) => r?.uid && r.uid !== user?.uid && !friendUids.has(r.uid)),
    [friendUids, searchResults, user?.uid]
  );
  const pendingAddUids = useMemo(() => {
    const map = { ...sentUids };
    outgoing.forEach((r) => { map[r.uid] = true; });
    return map;
  }, [outgoing, sentUids]);

  const runAction = useCallback(async (uid, fn) => {
    setBusyUids((prev) => ({ ...prev, [uid]: true }));
    try {
      return await fn();
    } finally {
      setBusyUids((prev) => ({ ...prev, [uid]: false }));
    }
  }, []);

  const openProfile = useCallback((uid) => {
    if (uid) router.push({ pathname: '/user_profile/[uid]', params: { uid } });
  }, [router]);

  const addFriend = useCallback((uid) => runAction(uid, async () => {
    setSentUids((prev) => ({ ...prev, [uid]: true }));
    const resp = await requestFriend({ target_uid: uid });
    if (!resp?.success) {
      setSentUids((prev) => ({ ...prev, [uid]: false }));
      Alert.alert('Friend request', resp?.error || 'Could not send request.');
      return;
    }
    success();
    await (resp?.status === 'accepted' ? refreshAll() : refreshFriendRequests({ force: true }));
  }), [refreshAll, refreshFriendRequests, runAction]);

  const accept = useCallback((uid) => runAction(uid, async () => {
    const resp = await acceptFriendRequest(uid);
    if (!resp?.success) {
      Alert.alert('Friend request', resp?.error || 'Could not accept.');
      return;
    }
    success();
    void applyUploadResult?.(resp);
    await refreshAll();
  }), [applyUploadResult, refreshAll, runAction]);

  const reject = useCallback((uid) => runAction(uid, async () => {
    await rejectFriendRequest(uid);
    await refreshFriendRequests({ force: true });
  }), [refreshFriendRequests, runAction]);

  const cancel = useCallback((uid) => runAction(uid, async () => {
    setSentUids((prev) => ({ ...prev, [uid]: false }));
    await cancelFriendRequest(uid);
    await refreshFriendRequests({ force: true });
  }), [refreshFriendRequests, runAction]);

  const dismissSuggestion = useCallback((uid) => {
    removeFeedSuggestion(uid);
    dismissFriendSuggestion(uid);
  }, []);

  const shareInvite = useCallback(async () => {
    if (!user?.uid) return;
    try {
      await Share.share({
        title: 'Add me on SideQuest',
        message: "Let's Quest together. Join me on SideQuest!",
        url: `${PUBLIC_WEB_URL}/user_profile/${encodeURIComponent(user.uid)}`,
      });
    } catch (error) {
      console.warn('Failed to share profile', error);
    }
  }, [user?.uid]);

  const handleClaimed = useCallback(({ status, inviter }) => {
    setCodeOpen(false);
    const name = firstName(inviter);
    showGlobalToast(status === 'requested' ? `Request sent to ${name}.` : `You and ${name} are friends now.`);
    refreshAll();
  }, [refreshAll]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  }, [refreshAll]);

  const section = Array.isArray(sectionParam) ? sectionParam[0] : sectionParam;
  const scrollToRequests = useCallback((y) => {
    if (section !== 'requests' || scrolledToSectionRef.current) return;
    scrolledToSectionRef.current = true;
    listRef.current?.scrollToOffset({ offset: Math.max(0, y - insets.top - space.s4), animated: true });
  }, [section, insets.top]);

  const renderPills = (request, actions) => actions.map((a) => ({ ...a, disabled: busyUids[request.uid] || a.disabled }));
  const hasQuery = normalizedQuery.length > 0;
  const nothingFound = normalizedQuery.length >= 3 && !searching && !addResults.length && !visibleFriends.length;

  const header = (
    <View>
      <ScreenHeader
        title="Friends"
        back
        safeArea
        right={(
          <>
            {contacts.connected ? (
              <IconButton
                name="person.crop.circle.badge.plus"
                onPress={contacts.open}
                disabled={contacts.busy || contacts.loading}
                accessibilityLabel="Add from contacts"
                testID="hub-contacts-icon"
              />
            ) : null}
            <IconButton name="square.and.arrow.up" onPress={shareInvite} accessibilityLabel="Invite friends" testID="hub-invite" />
          </>
        )}
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s2,
          height: 48,
          marginHorizontal: space.s5,
          marginBottom: space.s5,
          paddingHorizontal: space.s4,
          borderRadius: radii.full,
          backgroundColor: colors.surface,
        }}
      >
        <IconSymbol name="magnifyingglass" size={16} color={colors.textMuted} weight="medium" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search or add by handle"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0 }]}
          selectionColor={colors.accent}
          testID="friends-search-input"
        />
        {searching ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
        {query && !searching ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <IconSymbol name="xmark.circle.fill" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {addResults.length ? (
        <View style={styles.section}>
          <SectionLabel label="Add" colors={colors} />
          <GroupedList style={styles.group}>
            {addResults.map((result) => {
              const pending = !!pendingAddUids[result.uid];
              return (
                <UserRow
                  key={`add-${result.uid}`}
                  user={result}
                  onPress={openProfile}
                  testID={`hub-add-${result.uid}`}
                  actions={renderPills(result, [{
                    label: pending ? 'Sent' : 'Add',
                    primary: !pending,
                    disabled: pending,
                    onPress: () => addFriend(result.uid),
                    testID: `hub-add-button-${result.uid}`,
                  }])}
                />
              );
            })}
          </GroupedList>
        </View>
      ) : null}

      {incoming.length ? (
        <View style={styles.section} onLayout={(e) => { requestsYRef.current = e.nativeEvent.layout.y; scrollToRequests(requestsYRef.current); }}>
          <SectionLabel label="Requests" count={incoming.length} colors={colors} />
          <GroupedList style={styles.group}>
            {incoming.map((request) => (
              <UserRow
                key={`in-${request.uid}`}
                user={request}
                onPress={openProfile}
                testID={`hub-incoming-${request.uid}`}
                actions={renderPills(request, [
                  { label: 'Decline', icon: 'xmark', onPress: () => reject(request.uid), testID: `hub-reject-${request.uid}` },
                  { label: 'Accept', onPress: () => accept(request.uid), testID: `hub-accept-${request.uid}` },
                ])}
              />
            ))}
          </GroupedList>
        </View>
      ) : null}

      {!hasQuery && !contacts.connected ? (
        <Card radius="card" padded style={styles.contactsCard} testID="hub-contacts-card">
          <View style={styles.contactsText}>
            <Text style={[type.title, { color: colors.text }]}>Find friends from contacts</Text>
            <Text style={[type.body, { color: colors.textMuted }]}>See who you know is already here.</Text>
          </View>
          <PillButton
            label="Find"
            size="sm"
            onPress={contacts.open}
            disabled={contacts.busy || contacts.loading}
            testID="hub-contacts"
          />
        </Card>
      ) : null}

      {!hasQuery ? (
        <SuggestionsRow
          suggestions={feed.suggestions}
          pendingUids={pendingAddUids}
          onAdd={addFriend}
          onDismiss={dismissSuggestion}
          onOpenProfile={openProfile}
          style={styles.suggestions}
        />
      ) : null}

      {!hasQuery ? (
        <PillButton label="Have an invite code?" size="sm" variant="ghost" onPress={() => setCodeOpen(true)} style={styles.code} testID="hub-invite-code" />
      ) : null}

      {outgoing.length ? (
        <View style={styles.section}>
          <SectionLabel label="Sent" count={outgoing.length} colors={colors} />
          <GroupedList style={styles.group}>
            {outgoing.map((request) => (
              <UserRow
                key={`out-${request.uid}`}
                user={request}
                onPress={openProfile}
                muted
                actions={renderPills(request, [{ label: 'Cancel', onPress: () => cancel(request.uid), testID: `hub-cancel-${request.uid}` }])}
              />
            ))}
          </GroupedList>
        </View>
      ) : null}

      {visibleFriends.length ? <SectionLabel label="Friends" count={(friends || []).length} colors={colors} /> : null}
    </View>
  );

  const empty = nothingFound ? (
    <EmptyState icon="person.fill.questionmark" title="No one found" hint="Check the handle and try again." colors={colors} />
  ) : !hasQuery && !(friends || []).length && !incoming.length && !outgoing.length ? (
    <EmptyState
      icon="person.2"
      title="No friends yet"
      hint="Search a handle, or invite someone."
      colors={colors}
      action={<PillButton label="Invite" size="sm" onPress={shareInvite} style={{ marginTop: space.s3 }} />}
    />
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <FlatList
        ref={listRef}
        data={visibleFriends}
        keyExtractor={(item) => item.uid}
        renderItem={({ item, index }) => {
          const first = index === 0;
          const last = index === visibleFriends.length - 1;
          return (
            <View
              style={{
                backgroundColor: colors.surface,
                marginHorizontal: space.s4,
                borderTopLeftRadius: first ? radii.group : 0,
                borderTopRightRadius: first ? radii.group : 0,
                borderBottomLeftRadius: last ? radii.group : 0,
                borderBottomRightRadius: last ? radii.group : 0,
                overflow: 'hidden',
              }}
            >
              <UserRow user={item} onPress={openProfile} last={last} testID={`hub-friend-${item.uid}`} />
            </View>
          );
        }}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />
      <Modal visible={contacts.consentVisible} transparent animationType="fade" onRequestClose={contacts.dismiss}>
        <View style={[styles.consent, { backgroundColor: colors.scrim }]} testID="contacts-consent-overlay">
          <PrimerCard
            title="Find friends from contacts"
            body="We’ll match your contacts and tell you when someone joins. Phone numbers are stored hashed; names stay on your phone."
            quietLabel="Not now"
            loudLabel="Continue"
            onQuiet={contacts.dismiss}
            onLoud={contacts.accept}
          />
        </View>
      </Modal>
      <InviteCodeSheet visible={codeOpen} onClose={() => setCodeOpen(false)} onClaimed={handleClaimed} />
      <ContactsSheet flow={contacts} onInvite={shareInvite} />
    </View>
  );
}

const styles = {
  content: { width: '100%', maxWidth: 520, alignSelf: 'center', paddingBottom: space.s16 },
  section: { marginBottom: space.s5 },
  group: { marginHorizontal: space.s4 },
  suggestions: { marginBottom: space.s5 },
  contactsCard: { marginHorizontal: space.s4, marginBottom: space.s5, flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  code: { alignSelf: 'center', marginBottom: space.s5 },
  consent: { flex: 1, justifyContent: 'center', paddingHorizontal: space.s5 },
  contactsText: { flex: 1, gap: space.s1 },
};
