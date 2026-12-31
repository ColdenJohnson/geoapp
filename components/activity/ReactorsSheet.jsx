// components/activity/ReactorsSheet.jsx
// Who reacted to your photo and with what: opens from a grouped reactions row in Notifications.
// `item` is that row, or null when closed. The photo at the top opens it; a person opens their profile.
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

import { openActivityItem } from '@/components/activity/openActivityItem';
import { GroupedFlatList } from '@/components/challenge/PickerParts';
import SheetShell from '@/components/challenge/SheetShell';
import Avatar, { userHandle, userLabel } from '@/components/friends/Avatar';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { fetchPhotoReactors } from '@/lib/api';
import { claimNavigation } from '@/lib/navigation';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function ReactorsSheet({ item, onClose }) {
  const colors = usePalette();
  const router = useRouter();
  const [people, setPeople] = useState(null); // null while loading
  const [failed, setFailed] = useState(false);
  const photoId = item?.photo?.id;

  const load = useCallback(() => {
    if (!photoId) return undefined;
    let cancelled = false;
    setPeople(null);
    setFailed(false);
    fetchPhotoReactors(photoId)
      .then((list) => { if (!cancelled) setPeople(list); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [photoId]);
  useEffect(load, [load]);

  const openPhoto = () => { onClose(); openActivityItem(router, { ...item, type: 'reaction' }); };
  const openProfile = (uid) => {
    if (!claimNavigation()) return;
    onClose();
    router.push(`/user_profile/${uid}`);
  };

  const renderPerson = ({ item: person }) => (
    <PressableScale
      onPress={() => openProfile(person.uid)}
      scaleTo={0.985}
      accessibilityLabel={`${userLabel(person)} reacted ${person.emoji}`}
      testID={`reactor-${person.uid}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 60, paddingHorizontal: space.s4 }}
    >
      <Avatar user={person} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>{userLabel(person)}</Text>
        {person.display_name && person.handle ? <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{userHandle(person)}</Text> : null}
      </View>
      <Text allowFontScaling={false} style={{ fontSize: 26 }}>{person.emoji}</Text>
    </PressableScale>
  );

  return (
    <SheetShell visible={!!item} onClose={onClose} overlayTestID="reactors-overlay">
      <PressableScale
        onPress={openPhoto}
        scaleTo={0.985}
        accessibilityLabel="Open your photo"
        testID="reactors-photo"
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, marginBottom: space.s4 }}
      >
        <Image
          source={{ uri: item?.photo?.thumb_url }}
          style={{ width: 56, height: 56, borderRadius: radii.media / 2, backgroundColor: colors.chip }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
        <View style={{ flex: 1 }}>
          <Text style={[type.title, { color: colors.text }]}>Reactions</Text>
          {item?.pin?.prompt ? <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{item.pin.prompt}</Text> : null}
        </View>
        <IconSymbol name="chevron.right" size={16} color={colors.textMuted} />
      </PressableScale>
      {failed ? (
        <View style={{ alignItems: 'center', gap: space.s3, paddingVertical: space.s6 }}>
          <Text style={[type.body, { color: colors.textMuted }]}>{"Couldn't load the reactions."}</Text>
          <PillButton label="Try again" variant="secondary" size="sm" onPress={load} testID="reactors-retry" />
        </View>
      ) : people ? (
        <GroupedFlatList data={people} keyExtractor={(person) => person.uid} renderItem={renderPerson} />
      ) : <ActivityIndicator style={{ paddingVertical: space.s6 }} color={colors.textMuted} />}
    </SheetShell>
  );
}
