import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';

import { usePalette } from '@/hooks/usePalette';

export const GRID_COLUMNS = 3;
export const GRID_GAP = 2;

// Portrait 3:4 tiles; every row has the same height so getItemLayout is exact.
export function gridTileSize(width) {
  const tileWidth = Math.floor((width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);
  return { width: tileWidth, height: Math.round((tileWidth * 4) / 3) };
}

const Tile = memo(function Tile({ photo, size, index, onPress, background }) {
  const uri = photo?.thumb_url || photo?.file_url;
  return (
    <Pressable
      onPress={() => onPress?.(photo)}
      style={[size, { marginLeft: index % GRID_COLUMNS === 0 ? 0 : GRID_GAP, backgroundColor: background }]}
      testID={`grid-photo-${photo?._id}`}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={String(photo._id)}
          transition={100}
        />
      ) : null}
    </Pressable>
  );
});

// Virtualized photo grid. `header` scrolls with the grid; its measured height keeps
// getItemLayout offsets exact.
export default function PhotoGrid({
  photos,
  header = null,
  footer = null,
  empty = null,
  onPressPhoto,
  onEndReached,
  refreshControl,
  maxWidth = 520,
}) {
  const colors = usePalette();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, maxWidth);
  const tile = useMemo(() => gridTileSize(width), [width]);
  const rowHeight = tile.height + GRID_GAP;
  const [headerHeight, setHeaderHeight] = useState(0);

  const getItemLayout = useCallback(
    (_data, rowIndex) => ({ length: rowHeight, offset: headerHeight + rowHeight * rowIndex, index: rowIndex }),
    [headerHeight, rowHeight]
  );
  const renderItem = useCallback(
    ({ item, index }) => (
      <Tile photo={item} size={tile} index={index} onPress={onPressPhoto} background={colors.bg} />
    ),
    [colors.bg, onPressPhoto, tile]
  );

  return (
    <FlatList
      data={photos}
      keyExtractor={(photo) => String(photo._id)}
      renderItem={renderItem}
      numColumns={GRID_COLUMNS}
      getItemLayout={getItemLayout}
      columnWrapperStyle={{ marginBottom: GRID_GAP }}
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
