import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';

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
import { removeFeedSuggestion, useFeed } from '@/lib/feedStore';
import { goBackOrHome } from '@/lib/navigation';
import { useContactsFlow } from '@/components/friends/useContactsFlow';
import ConsentModal from '@/components/friends/ConsentModal';
import ContactsSheet from '@/components/friends/ContactsSheet';
import UserRow from '@/components/friends/UserRow';
import SuggestionsRow from '@/components/feed/SuggestionsRow';
import { usePalette } from '@/hooks/usePalette';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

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

function SectionLabel({ icon, label, count, styles, colors }) {
  return (
    <View style={styles.sectionLabel}>
      <MaterialIcons name={icon} size={15} color={colors.primary} />
      <Text style={styles.sectionLabelText}>{label}</Text>
      {count ? <Text style={styles.sectionCount}>{count}</Text> : null}
    </View>
  );
}

// Friends hub: add by handle, requests, contacts, suggestions, and the friends list.
// Route /friends is also a push-notification target.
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
  const { handle: handleParam } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState(() => normalizeHandleQuery(Array.isArray(handleParam) ? handleParam[0] : handleParam));
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busyUids, setBusyUids] = useState({});
  const [sentUids, setSentUids] = useState({});
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = useCallback(
    () => Promise.all([refreshFriends({ force: true }), refreshFriendRequests({ force: true })]),
    [refreshFriends, refreshFriendRequests]
  );
  const contacts = useContactsFlow({ user, onRequestsSent: refreshAll });
  const { openIfFirstVisit } = contacts;

  useEffect(() => {
    refreshFriendRequests({ force: true });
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
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await (resp?.status === 'accepted' ? refreshAll() : refreshFriendRequests({ force: true }));
  }), [refreshAll, refreshFriendRequests, runAction]);

  const accept = useCallback((uid) => runAction(uid, async () => {
    const resp = await acceptFriendRequest(uid);
    if (!resp?.success) {
      Alert.alert('Friend request', resp?.error || 'Could not accept.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  }, [refreshAll]);

  const header = (
    <View>
      <View style={styles.topBar}>
        <Pressable onPress={() => goBackOrHome(router)} hitSlop={10} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back-ios-new" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Friends</Text>
        <Pressable onPress={shareInvite} hitSlop={10} accessibilityLabel="Invite friends" testID="hub-invite">
          <MaterialIcons name="ios-share" size={22} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.search}>
          <MaterialIcons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search or add by handle"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            style={styles.searchInput}
            selectionColor={colors.primary}
            testID="friends-search-input"
          />
          {searching ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
          {query && !searching ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <MaterialIcons name="close" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={contacts.open}
          disabled={contacts.busy || contacts.loading}
          style={({ pressed }) => [styles.contactsButton, pressed && styles.pressed]}
          accessibilityLabel="Add from contacts"
          testID="hub-contacts"
        >
          {contacts.busy ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <MaterialIcons name="contacts" size={20} color={colors.primary} />
          )}
        </Pressable>
      </View>

      {addResults.length ? (
        <View style={styles.section}>
          <SectionLabel icon="person-add" label="Add" styles={styles} colors={colors} />
          {addResults.map((result) => {
            const pending = !!pendingAddUids[result.uid];
            return (
              <UserRow
                key={`add-${result.uid}`}
                user={result}
                onPress={openProfile}
                testID={`hub-add-${result.uid}`}
                actions={[{
                  icon: pending ? 'check' : 'person-add',
                  label: pending ? 'Request sent' : 'Add friend',
                  primary: !pending,
                  disabled: pending || busyUids[result.uid],
                  onPress: () => addFriend(result.uid),
                  testID: `hub-add-button-${result.uid}`,
                }]}
              />
            );
          })}
        </View>
      ) : null}

      {incoming.length ? (
        <View style={styles.section}>
          <SectionLabel icon="inbox" label="Requests" count={incoming.length} styles={styles} colors={colors} />
          {incoming.map((request) => (
            <UserRow
              key={`in-${request.uid}`}
              user={request}
              onPress={openProfile}
              testID={`hub-incoming-${request.uid}`}
              actions={[
                { icon: 'close', label: 'Decline', disabled: busyUids[request.uid], onPress: () => reject(request.uid), testID: `hub-reject-${request.uid}` },
                { icon: 'check', label: 'Accept', primary: true, disabled: busyUids[request.uid], onPress: () => accept(request.uid), testID: `hub-accept-${request.uid}` },
              ]}
            />
          ))}
        </View>
      ) : null}

      {outgoing.length ? (
        <View style={styles.section}>
          <SectionLabel icon="schedule" label="Sent" count={outgoing.length} styles={styles} colors={colors} />
          {outgoing.map((request) => (
            <UserRow
              key={`out-${request.uid}`}
              user={request}
              onPress={openProfile}
              muted
              actions={[{ icon: 'close', label: 'Cancel request', disabled: busyUids[request.uid], onPress: () => cancel(request.uid), testID: `hub-cancel-${request.uid}` }]}
            />
          ))}
        </View>
      ) : null}

      {!normalizedQuery ? (
        <SuggestionsRow
          suggestions={feed.suggestions}
          pendingUids={pendingAddUids}
          onAdd={addFriend}
          onDismiss={dismissSuggestion}
          onOpenProfile={openProfile}
          style={styles.suggestions}
        />
      ) : null}

      {visibleFriends.length ? (
        <View style={styles.friendsLabel}>
          <SectionLabel icon="people" label="Friends" count={(friends || []).length} styles={styles} colors={colors} />
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        data={visibleFriends}
        keyExtractor={(item) => item.uid}
        renderItem={({ item }) => (
          <View style={styles.friendRow}>
            <UserRow user={item} onPress={openProfile} testID={`hub-friend-${item.uid}`} />
          </View>
        )}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />
      <ConsentModal
        visible={contacts.consentVisible}
        icon="contacts"
        title="Find friends from contacts"
        body="Used once to match contacts already on SideQuest. Never stored."
        primaryLabel="Continue"
        onPrimary={contacts.accept}
        onSkip={contacts.dismiss}
        testID="contacts-consent-overlay"
      />
      <ContactsSheet flow={contacts} onInvite={shareInvite} />
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    content: {
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
      paddingBottom: spacing['4xl'],
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    title: {
      ...textStyles.pageTitleCompact,
      color: colors.primary,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    search: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      height: 42,
      borderRadius: radii.md,
      backgroundColor: colors.bg,
    },
    searchInput: {
      ...textStyles.input,
      flex: 1,
      color: colors.text,
      paddingVertical: 0,
    },
    contactsButton: {
      width: 42,
      height: 42,
      borderRadius: radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
    },
    pressed: { opacity: 0.6 },
    section: {
      paddingHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    sectionLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 2,
    },
    sectionLabelText: {
      ...textStyles.bodySmallBold,
      color: colors.text,
    },
    sectionCount: {
      ...textStyles.bodyXsBold,
      color: colors.textMuted,
      opacity: 0.7,
    },
    suggestions: {
      marginBottom: spacing.lg,
    },
    friendsLabel: {
      paddingHorizontal: spacing.md,
    },
    friendRow: {
      paddingHorizontal: spacing.md,
    },
  });
}
