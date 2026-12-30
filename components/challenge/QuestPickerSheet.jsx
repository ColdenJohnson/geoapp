import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { GroupedFlatList, RowAction, SearchField } from '@/components/challenge/PickerParts';
import SheetShell from '@/components/challenge/SheetShell';
import Avatar, { userHandle } from '@/components/friends/Avatar';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { sendChallengeInBackground } from '@/components/challenge/sendChallenge';
import { readRankedQuestCache } from '@/lib/questCache';
import { filterChallengesByPrompt } from '@/lib/questSearch';
import { success } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const DEFAULT_VISIBLE = 20;

// Same cache the Quests tab persists its ranked list to, so this works offline.
export async function readCachedQuests(uid) {
  const cached = await readRankedQuestCache(uid);
  return (cached?.challenges || []).filter((quest) => quest.prompt && !quest.firstQuest); // the first quest can't be sent
}

// Pick one of the cached quests and challenge `friend` to it.
export default function QuestPickerSheet({ visible, friend, onClose, onSent }) {
  const { user } = useContext(AuthContext);
  const colors = usePalette();
  const [quests, setQuests] = useState(null);
  const [query, setQuery] = useState('');
  const [statusByPin, setStatusByPin] = useState({});
  const claimedPins = useRef(new Set()); // synchronous double-tap guard (state lags a frame)

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setQuery('');
    setStatusByPin({});
    claimedPins.current = new Set();
    readCachedQuests(user?.uid).then((list) => {
      if (!cancelled) setQuests(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, visible]);

  const rows = useMemo(() => {
    const list = quests || [];
    return query.trim() ? filterChallengesByPrompt(list, query) : list.slice(0, DEFAULT_VISIBLE);
  }, [query, quests]);

  // Instant: check + haptic now, the send (with retries) runs in the background and reverts on failure.
  const send = useCallback((quest) => {
    const pinId = quest.pinId;
    if (!friend?.uid || statusByPin[pinId] || claimedPins.current.has(pinId)) return;
    claimedPins.current.add(pinId);
    success();
    setStatusByPin((prev) => ({ ...prev, [pinId]: 'sent' }));
    void sendChallengeInBackground(pinId, friend, {
      onRollback: () => {
        claimedPins.current.delete(pinId);
        setStatusByPin((prev) => ({ ...prev, [pinId]: undefined }));
      },
    }).then(({ ok, alreadySent }) => {
      if (ok && !alreadySent) onSent?.(quest);
    });
  }, [friend, onSent, statusByPin]);

  const renderRow = useCallback(({ item: quest }) => {
    const status = statusByPin[quest.pinId];
    const thumb = quest.teaserThumb || quest.teaserPhoto;
    return (
      <PressableScale
        onPress={() => send(quest)}
        disabled={status === 'sent'}
        haptic="primary"
        scaleTo={0.985}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 72, paddingHorizontal: space.s4, paddingVertical: space.s2 }}
        accessibilityLabel={`Challenge with: ${quest.prompt}`}
        testID={`quest-picker-row-${quest.pinId}`}
      >
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={{ width: 42, height: 56, borderRadius: radii.sm, backgroundColor: colors.chip }}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(quest.pinId)}
            transition={100}
          />
        ) : (
          <View style={{ width: 42, height: 56, borderRadius: radii.sm, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' }}>
            <IconSymbol name="flag.fill" size={16} color={colors.textMuted} />
          </View>
        )}
        <Text style={[type.bodyStrong, { color: colors.text, flex: 1 }]} numberOfLines={2}>{quest.prompt}</Text>
        <RowAction
          status={status}
          sentTestID={`quest-picker-sent-${quest.pinId}`}
        />
      </PressableScale>
    );
  }, [colors, send, statusByPin]);

  return (
    <SheetShell visible={visible} onClose={onClose} overlayTestID="quest-picker-overlay">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, marginBottom: space.s4 }}>
        <Avatar user={friend} size={32} />
        <Text style={[type.title, { color: colors.text, flex: 1 }]} numberOfLines={1}>{userHandle(friend)}</Text>
      </View>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder="Search quests"
        testID="quest-picker-search"
      />
      {quests === null ? (
        <ActivityIndicator style={{ paddingVertical: space.s6 }} color={colors.textMuted} />
      ) : (
        <GroupedFlatList data={rows} keyExtractor={(quest) => String(quest.pinId)} renderItem={renderRow} />
      )}
    </SheetShell>
  );
}
