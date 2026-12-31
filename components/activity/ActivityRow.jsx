// components/activity/ActivityRow.jsx
// One activity item: avatar, one-line sentence + muted meta (time / quest prompt), thumb or request actions.
// Challenge rows put the quest prompt first (big); the rest are one sentence + muted detail.
import React from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';

import Avatar, { userHandle, userLabel } from '@/components/friends/Avatar';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { shortTimeAgo } from '@/lib/timeAgo';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const THUMB = 48;
const asUser = (actor) => ({ uid: actor?.uid, display_name: actor?.display_name, handle: actor?.handle, photo_url: actor?.avatar });

// "Ava", "Ava and Bo" or "12 people", for the reactions on one photo.
function reactorsLabel({ actors = [], count }) {
  if (count > 2) return `${count} people`;
  return actors.map(userLabel).join(' and ');
}

// [bold name, rest of the sentence, optional muted detail]
function describe(item) {
  switch (item.type) {
    case 'friend_request':
      return ['wants to be friends', null];
    case 'reaction':
      return [`reacted ${item.emoji || ''}`.trim(), null];
    case 'reactions':
      return [`reacted ${(item.emojis || []).join('')} to your photo`, item.pin?.prompt || null];
    case 'comment':
      return [item.mentioned ? 'mentioned you in a comment' : 'commented', item.text ? `\u201C${item.text}\u201D` : null];
    case 'challenge_received':
      return ['challenged you', item.pin?.prompt || null];
    case 'challenge_completed':
      return ['completed your challenge', item.pin?.prompt || null];
    default:
      return ['', null];
  }
}

export default function ActivityRow({
  item,
  onPress,
  onAccept,
  onDecline,
  resolved = null, // friend requests: 'accepted' | 'declined' once answered
  busy = false,
  style,
}) {
  const colors = usePalette();
  const [sentence, detail] = describe(item);
  const name = item.type === 'reactions' ? reactorsLabel(item) : userLabel(item.actor);
  const time = shortTimeAgo(item.created_at);
  const isRequest = item.type === 'friend_request';
  const thumb = item.photo?.thumb_url;
  const isChallenge = item.type === 'challenge_received' || item.type === 'challenge_completed';

  return (
    <PressableScale
      testID={`activity-${item.id}`}
      onPress={onPress}
      scaleTo={0.985}
      accessibilityLabel={`${name} ${sentence}`}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3, paddingHorizontal: space.s4 }, style]}
    >
      {item.count > 1 ? (
        <View style={{ width: 44, height: 44 }}>
          <Avatar user={asUser(item.actors?.[1])} size={30} style={{ position: 'absolute', top: 0, right: 0 }} />
          <Avatar user={asUser(item.actor)} size={32} style={{ position: 'absolute', bottom: 0, left: 0, borderWidth: 2, borderColor: colors.surface }} />
        </View>
      ) : <Avatar user={asUser(item.actor)} size={44} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        {isChallenge ? (
          <>
            <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>
              {[`${userHandle(item.actor)} ${sentence}`, time].filter(Boolean).join(' \u00B7 ')}
            </Text>
            <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={3}>{detail}</Text>
          </>
        ) : (
          <>
            <Text style={[type.body, { color: colors.text }]} numberOfLines={2}>
              <Text style={{ fontWeight: '700' }}>{name}</Text> {sentence}
            </Text>
            <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>
              {[detail, time].filter(Boolean).join(' \u00B7 ')}
            </Text>
          </>
        )}
      </View>
      {isRequest ? (
        resolved ? (
          <Text style={[type.meta, { color: colors.textMuted }]} testID={`activity-resolved-${item.id}`}>
            {resolved === 'accepted' ? 'Friends' : 'Declined'}
          </Text>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
            <IconButton
              name="xmark"
              accessibilityLabel="Decline"
              testID={`activity-decline-${item.id}`}
              disabled={busy}
              onPress={onDecline}
              style={{ width: 40, height: 40, borderRadius: 20 }}
            />
            <PillButton label="Accept" size="sm" variant="secondary" testID={`activity-accept-${item.id}`} disabled={busy} onPress={onAccept} />
          </View>
        )
      ) : thumb ? (
        <Image
          source={{ uri: thumb }}
          style={{ width: THUMB, height: THUMB, borderRadius: radii.media / 2, backgroundColor: colors.chip }}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={item.photo.id}
        />
      ) : null}
    </PressableScale>
  );
}
