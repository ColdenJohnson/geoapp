// The first quest's card while the quest itself still loads. We already have its photo and title, so they are there from the
// first frame; the camera button and the hint appear in the space left for them once there is something to join.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { usePalette } from '@/hooks/usePalette';
import { COPY, FIRST_QUEST_COVER } from '@/lib/firstQuest/guide';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export const HINT_HEIGHT = 68;

export default function CardSkeleton({ width, height }) {
  const colors = usePalette();
  return (
    <View
      testID="first-quest-skeleton"
      accessible
      accessibilityLabel="Loading your first side quest"
      style={{ width, height, borderRadius: radii.card, overflow: 'hidden' }}
    >
      <Image source={FIRST_QUEST_COVER} style={StyleSheet.absoluteFill} contentFit="cover" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
      <Text style={[type.displayL, styles.title, { color: colors.onMedia }]}>{COPY.title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { position: 'absolute', left: space.s5, right: space.s5, bottom: space.s5 + HINT_HEIGHT + space.s3 },
});
