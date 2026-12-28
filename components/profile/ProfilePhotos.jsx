// components/profile/ProfilePhotos.jsx
// The photo sections under a profile header, identical for your own profile and anyone else's:
// "Top" (most-voted photos) and a label for the "All" grid that PhotoGrid renders below.
import React from 'react';
import { Text, View, useWindowDimensions } from 'react-native';

import { GRID_GAP, GRID_PAD, Tile, gridTileSize } from '@/components/profile/PhotoGrid';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export const TOP_PHOTOS_LIMIT = 6;

export function SectionLabel({ children }) {
  const colors = usePalette();
  return <Text style={[type.title, { color: colors.text, marginTop: space.s6, marginBottom: space.s3 }]}>{children}</Text>;
}

export default function ProfilePhotos({ topPhotos, onPressPhoto, hidden = false, showAllLabel = false }) {
  const colors = usePalette();
  const { width: windowWidth } = useWindowDimensions();
  const tile = gridTileSize(Math.min(windowWidth, 520) - GRID_PAD * 2);
  const top = Array.isArray(topPhotos) ? topPhotos.slice(0, TOP_PHOTOS_LIMIT) : [];

  return (
    <View>
      {top.length ? (
        <>
          <SectionLabel>Top</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: GRID_GAP }} testID="profile-top-photos">
            {top.map((photo, index) => (
              <Tile key={String(photo._id)} photo={photo} size={tile} index={index} onPress={onPressPhoto} showElo testIDPrefix="top-photo" />
            ))}
          </View>
        </>
      ) : null}
      {hidden ? (
        <View style={{ alignItems: 'center', paddingVertical: space.s6 }} testID="gallery-hidden">
          <IconSymbol name="lock" size={18} color={colors.textMuted} />
        </View>
      ) : showAllLabel ? (
        <SectionLabel>All</SectionLabel>
      ) : null}
    </View>
  );
}
