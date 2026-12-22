import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { sendQuestChallenge } from '@/lib/api';
import { resolvePinId, useResolvedPinId } from '@/lib/optimisticPins';
import {
  markChallengeSent,
  readRecentChallengeRecipients,
  readSentChallengeUids,
} from '@/lib/pinChallengeCache';
import { GroupedFlatList, RowAction, SearchField } from '@/components/challenge/PickerParts';
import SheetShell from '@/components/challenge/SheetShell';
import Avatar from '@/components/friends/Avatar';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { success } from '@/lib/haptics';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export const FRIEND_PICKER_DEFAULT_LIMIT = 8;

function normalizeQuery(value) {
  return typeof value === 'string' ? value.trim().replace(/^@+/, '').toLowerCase() : '';
}

function acceptedAtMs(friend) {
  const ms = Date.parse(friend?.accepted_at);
  return Number.isFinite(ms) ? ms : 0;
}

/*
Empty query: recently challenged friends first, then newest friendships, capped at `limit`.
With a query: handle/display-name matches, prefix matches before substring matches.
*/
export function rankFriendsForPicker(friends, query, recentUids = [], limit = FRIEND_PICKER_DEFAULT_LIMIT) {
  const list = Array.isArray(friends) ? friends.filter((friend) => friend?.uid) : [];
  const q = normalizeQuery(query);

  if (!q) {
    const recentIndex = new Map(recentUids.map((uid, index) => [uid, index]));
    return [...list]
      .sort((a, b) => {
        const aRecent = recentIndex.has(a.uid) ? recentIndex.get(a.uid) : Infinity;
        const bRecent = recentIndex.has(b.uid) ? recentIndex.get(b.uid) : Infinity;
        if (aRecent !== bRecent) return aRecent - bRecent;
        return acceptedAtMs(b) - acceptedAtMs(a);
      })
      .slice(0, limit);
  }

  const scored = [];
  for (const friend of list) {
    const fields = [friend.handle, friend.display_name]
      .filter((value) => typeof value === 'string')
      .map((value) => value.toLowerCase());
    if (fields.some((field) => field.startsWith(q))) scored.push([0, friend]);
    else if (fields.some((field) => field.includes(q))) scored.push([1, friend]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, friend]) => friend);
}

export default function FriendPickerSheet({ visible, pinId: routePinId, prompt, onClose, onSent }) {
  // A quest still being created switches from its placeholder id to the real one mid-session.
  const pinId = useResolvedPinId(routePinId);
  const router = useRouter();
  const colors = usePalette();
  const { friends } = useContext(AuthContext);
  const [query, setQuery] = useState('');
  const [recentUids, setRecentUids] = useState([]);
  const [sentUids, setSentUids] = useState(() => new Set());
  const [statusByUid, setStatusByUid] = useState({});

  // Fresh search/status each time the sheet opens (not when the quest's id resolves under it).
  useEffect(() => {
    if (!visible) return;
    setQuery('');
    setStatusByUid({});
    setSentUids(new Set());
  }, [visible]);

  useEffect(() => {
    if (!visible || !pinId) return undefined;
    let cancelled = false;
    Promise.all([readSentChallengeUids(pinId), readRecentChallengeRecipients()]).then(([sent, recent]) => {
      if (cancelled) return;
      setSentUids((prev) => new Set([...prev, ...sent]));
      setRecentUids(recent);
    });
    return () => {
      cancelled = true;
    };
  }, [pinId, visible]);

  const rows = useMemo(
    () => rankFriendsForPicker(friends, query, recentUids),
    [friends, query, recentUids]
  );

  const handleSend = useCallback(async (friend) => {
    if (!pinId || !friend?.uid || sentUids.has(friend.uid) || statusByUid[friend.uid] === 'sending') return;
    setStatusByUid((prev) => ({ ...prev, [friend.uid]: 'sending' }));
    const result = await sendQuestChallenge(pinId, friend.uid);
    const ok = result?.success !== false || result?.code === 'already_sent';
    if (!ok) {
      setStatusByUid((prev) => ({ ...prev, [friend.uid]: 'error' }));
      return;
    }
    setStatusByUid((prev) => ({ ...prev, [friend.uid]: undefined }));
    setSentUids((prev) => new Set(prev).add(friend.uid));
    void markChallengeSent(resolvePinId(pinId), friend.uid); // sending waited for the real id
    if (result?.code !== 'already_sent') {
      success();
      onSent?.(friend);
    }
  }, [onSent, pinId, sentUids, statusByUid]);

  const renderRow = useCallback(({ item: friend }) => {
    const sent = sentUids.has(friend.uid);
    const status = sent ? 'sent' : statusByUid[friend.uid];
    const name = friend.display_name || friend.handle || 'Friend';
    return (
      <PressableScale
        onPress={() => handleSend(friend)}
        disabled={sent || status === 'sending'}
        haptic="primary"
        scaleTo={0.985}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 60, paddingHorizontal: space.s4 }}
        accessibilityLabel={sent ? `Challenged ${name}` : `Challenge ${name}`}
        testID={`friend-picker-row-${friend.uid}`}
      >
        <Avatar user={friend} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>{name}</Text>
          {friend.handle && friend.display_name ? (
            <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>@{friend.handle}</Text>
          ) : null}
        </View>
        <RowAction
          status={status}
          sentTestID={`friend-picker-sent-${friend.uid}`}
          retryTestID={`friend-picker-retry-${friend.uid}`}
        />
      </PressableScale>
    );
  }, [colors, handleSend, sentUids, statusByUid]);

  const hasFriends = Array.isArray(friends) && friends.length > 0;

  return (
    <SheetShell visible={visible} onClose={onClose} overlayTestID="friend-picker-overlay">
      {prompt ? (
        <Text style={[type.title, { color: colors.text }]} numberOfLines={2}>{prompt}</Text>
      ) : null}
      <Text style={[type.meta, { color: colors.textMuted, marginTop: space.s1, marginBottom: space.s4 }]}>
        +1 vote for you both when they complete it
      </Text>

      {!hasFriends ? (
        <PressableScale
          style={{ alignItems: 'center', gap: space.s2, paddingVertical: space.s8 }}
          onPress={() => {
            onClose?.();
            router.push('/friends');
          }}
          accessibilityLabel="Add friends"
        >
          <IconSymbol name="person.badge.plus" size={28} color={colors.textMuted} />
          <Text style={[type.bodyStrong, { color: colors.text }]}>Add friends</Text>
        </PressableScale>
      ) : (
        <>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search"
            autoCapitalize="none"
            testID="friend-picker-search"
          />
          <GroupedFlatList data={rows} keyExtractor={(item) => item.uid} renderItem={renderRow} />
        </>
      )}
    </SheetShell>
  );
}
