import { useCallback, useContext, useState } from 'react';
import { ActivityIndicator, RefreshControl, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { openPhotoInstant } from '@/lib/navigation';
import PhotoGrid from '@/components/profile/PhotoGrid';
import { useGalleryPages } from '@/components/profile/useGalleryPages';
import { IconSymbol } from '@/components/ui/IconSymbol';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function GalleryScreen() {
  const { user } = useContext(AuthContext);
  const router = useRouter();
  const colors = usePalette();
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
    <View style={{ alignItems: 'center', paddingTop: space.s16, gap: space.s3 }} testID="gallery-empty">
      <IconSymbol name="camera" size={36} color={colors.textMuted} />
      <Text style={[type.body, { color: colors.textMuted }]}>No photos yet</Text>
    </View>
  ) : (
    <ActivityIndicator style={{ paddingTop: space.s16 }} color={colors.textMuted} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScreenHeader title="Gallery" back safeArea />
      <PhotoGrid
        photos={gallery.photos}
        onPressPhoto={onPressPhoto}
        onEndReached={gallery.loadMore}
        empty={empty}
        footer={gallery.loadingMore ? <ActivityIndicator style={{ paddingVertical: space.s4 }} color={colors.textMuted} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} />}
      />
    </View>
  );
}
