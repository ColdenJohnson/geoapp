import { useCallback, useContext, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';

import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { goBackOrHome, openPhotoInstant } from '@/lib/navigation';
import PhotoGrid from '@/components/profile/PhotoGrid';
import { useGalleryPages } from '@/components/profile/useGalleryPages';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export default function GalleryScreen() {
  const { user } = useContext(AuthContext);
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const gallery = useGalleryPages(user?.uid);
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await gallery.refresh();
    setRefreshing(false);
  }, [gallery]);

  const onPressPhoto = useCallback((photo) => {
    openPhotoInstant(router, { pinId: photo?.pin_id, photoId: photo?._id, photo });
  }, [router]);

  const empty = gallery.loaded && !gallery.loading ? (
    <View style={styles.empty} testID="gallery-empty">
      <MaterialIcons name="photo-camera" size={36} color={colors.textMuted} />
    </View>
  ) : (
    <ActivityIndicator style={styles.empty} color={colors.textMuted} />
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => goBackOrHome(router)} hitSlop={10} accessibilityLabel="Back">
          <MaterialIcons name="arrow-back-ios-new" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title}>Gallery</Text>
      </View>
      <PhotoGrid
        photos={gallery.photos}
        onPressPhoto={onPressPhoto}
        onEndReached={gallery.loadMore}
        empty={empty}
        footer={gallery.loadingMore ? <ActivityIndicator style={styles.footer} color={colors.textMuted} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    title: {
      ...textStyles.pageTitleCompact,
      color: colors.primary,
    },
    empty: {
      alignItems: 'center',
      paddingTop: spacing['4xl'],
    },
    footer: {
      paddingVertical: spacing.lg,
    },
  });
}
