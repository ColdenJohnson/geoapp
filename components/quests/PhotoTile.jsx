// components/quests/PhotoTile.jsx
// One photo in the quest page grid: soft rounded image, handle pill bottom-left, score (or upload status for
// optimistic uploads) bottom-right. Tapping opens the photo instantly; the caller owns the navigation guard.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import DailyPlaceBadge from '@/components/dailyPrompt/DailyPlaceBadge';
import { MediaPill } from '@/components/quests/MediaChrome';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import { countPhotoLoad } from '@/lib/photoLoads';

export function gridImageUrl(photo) {
  return photo?.thumb_url || photo?.file_url || null;
}

export function getOptimisticUploadState(photo) {
  if (photo?.optimistic !== true) return null;
  const state = typeof photo?.upload_state === 'string' ? photo.upload_state.trim() : '';
  return state || 'pending';
}

function formatOptimisticUploadStateLabel(state) {
  switch (state) {
    case 'uploading':
      return 'Uploading';
    case 'finalizing':
      return 'Finalizing';
    case 'failed':
      return 'Failed';
    case 'pending':
    default:
      return 'Pending';
  }
}

export default function PhotoTile({ photo, width, height, onPress }) {
  const colors = usePalette();
  const pendingState = getOptimisticUploadState(photo);
  const failed = photo?.upload_state === 'failed';

  return (
    <PressableScale onPress={() => onPress(photo)} scaleTo={0.97} style={{ width, height }}>
      <View style={{ flex: 1, borderRadius: radii.media, overflow: 'hidden', backgroundColor: colors.surface }}>
        {/* TODO: For optimistic local file:// uploads, this memory-disk cache can persist the full-size queued image in SDImageCache. */}
        <Image
          source={{ uri: gridImageUrl(photo) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={countPhotoLoad}
          recyclingKey={photo?._id ? String(photo._id) : photo?.file_url}
          transition={120}
        />
        {pendingState ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} /> : null}
        <DailyPlaceBadge place={photo?.daily_place} style={styles.place} />
        <View style={styles.meta} pointerEvents="none">
          <MediaPill style={{ flexShrink: 1, height: 26, paddingHorizontal: space.s3, justifyContent: 'center' }}>
            <Text style={[type.meta, { color: colors.onMedia, fontWeight: '600' }]} numberOfLines={1}>
              {photo?.created_by_handle ? `@${photo.created_by_handle}` : 'anon'}
            </Text>
          </MediaPill>
          {pendingState ? (
            <MediaPill style={{ height: 26, paddingHorizontal: space.s3, justifyContent: 'center' }}>
              <Text style={[type.meta, { color: failed ? colors.danger : colors.onMedia, fontWeight: '600' }]}>
                {formatOptimisticUploadStateLabel(pendingState)}
              </Text>
            </MediaPill>
          ) : photo?.daily_submission ? null : ( // daily quest photos that weren't published aren't in duels
            <MediaPill style={{ height: 26, paddingHorizontal: space.s3, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <IconSymbol name="trophy.fill" size={11} color={colors.onMedia} />
              <Text style={[type.meta, { color: colors.onMedia, fontWeight: '600' }]}>
                {Number.isFinite(photo?.global_elo) ? photo.global_elo : 1000}
              </Text>
            </MediaPill>
          )}
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', top: space.s2, left: space.s2 },
  meta: {
    position: 'absolute',
    left: space.s2,
    right: space.s2,
    bottom: space.s2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s2,
  },
});
