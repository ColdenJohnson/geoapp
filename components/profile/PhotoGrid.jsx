import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';

import DailyPlaceBadge from '@/components/dailyPrompt/DailyPlaceBadge';
import { MediaPill } from '@/components/quests/MediaChrome';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import { countPhotoLoad } from '@/lib/photoLoads';

export const GRID_COLUMNS = 3;
export const GRID_GAP = space.s2;
export const GRID_PAD = space.s5;

// Portrait 3:4 tiles; every row has the same height so getItemLayout is exact.
// `width` is the width of the content area (screen minus the side padding).
export function gridTileSize(width) {
  const tileWidth = Math.floor((width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
  return { width: tileWidth, height: Math.round((tileWidth * 4) / 3) };
}

// `showElo` adds the score pill (a smaller version of the one on quest photo tiles).
export const Tile = memo(function Tile({ photo, size, index, onPress, showElo = false, testIDPrefix = 'grid-photo' }) {
  const colors = usePalette();
  const uri = photo?.thumb_url || photo?.file_url;
  return (
    <PressableScale
      onPress={() => onPress?.(photo)}
      haptic={null}
      scaleTo={0.97}
      style={[
        size,
        { marginLeft: index % GRID_COLUMNS === 0 ? 0 : GRID_GAP, backgroundColor: colors.surface, borderRadius: radii.media, overflow: 'hidden' },
      ]}
      testID={`${testIDPrefix}-${photo?._id}`}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={countPhotoLoad}
          recyclingKey={String(photo._id)}
          transition={100}
        />
      ) : null}
      {showElo ? (
        <MediaPill
          pointerEvents="none"
          style={{ position: 'absolute', right: space.s2, bottom: space.s2, height: 22, paddingHorizontal: space.s2, flexDirection: 'row', alignItems: 'center', gap: 3 }}
        >
          <IconSymbol name="trophy.fill" size={10} color={colors.onMedia} />
          <Text style={[type.meta, { color: colors.onMedia, fontWeight: '600', fontSize: 12, lineHeight: 16 }]} maxFontSizeMultiplier={1.2}>
            {Number.isFinite(photo?.global_elo) ? photo.global_elo : 1000}
          </Text>
        </MediaPill>
      ) : null}
      <DailyPlaceBadge place={photo?.daily_place} size={22} style={{ position: 'absolute', top: 6, left: 6 }} />
    </PressableScale>
  );
});

// Virtualized photo grid. `header` scrolls with the grid; its measured height keeps
// getItemLayout offsets exact. `bottomInset` pads the end (e.g. under the floating tab bar).
export default function PhotoGrid({
  photos,
  header = null,
  footer = null,
  empty = null,
  onPressPhoto,
  onEndReached,
  refreshControl,
  bottomInset = space.s6,
  maxWidth = 520,
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, maxWidth);
  const tile = useMemo(() => gridTileSize(width - GRID_PAD * 2), [width]);
  const rowHeight = tile.height + GRID_GAP;
  const [headerHeight, setHeaderHeight] = useState(0);

  const getItemLayout = useCallback(
    (_data, rowIndex) => ({ length: rowHeight, offset: headerHeight + rowHeight * rowIndex, index: rowIndex }),
    [headerHeight, rowHeight]
  );
  const renderItem = useCallback(
    ({ item, index }) => <Tile photo={item} size={tile} index={index} onPress={onPressPhoto} />,
    [onPressPhoto, tile]
  );

  return (
    <FlatList
      data={photos}
      keyExtractor={(photo) => String(photo._id)}
      renderItem={renderItem}
      numColumns={GRID_COLUMNS}
      getItemLayout={getItemLayout}
      columnWrapperStyle={{ marginBottom: GRID_GAP }}
      contentContainerStyle={{ paddingHorizontal: GRID_PAD, paddingBottom: bottomInset }}
      ListHeaderComponent={header ? (
        <View onLayout={(e) => setHeaderHeight(Math.round(e.nativeEvent.layout.height))}>{header}</View>
      ) : null}
      ListFooterComponent={footer}
      ListEmptyComponent={empty}
      onEndReached={onEndReached}
      onEndReachedThreshold={1}
      refreshControl={refreshControl}
      initialNumToRender={18}
      maxToRenderPerBatch={12}
      windowSize={9}
      removeClippedSubviews
      showsVerticalScrollIndicator={false}
      style={{ width, alignSelf: 'center' }}
    />
  );
}
