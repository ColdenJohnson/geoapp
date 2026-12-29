import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { placeColor } from '@/components/dailyPrompt/DailyPlaceBadge';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { usePalette } from '@/hooks/usePalette';
import { buildDailyPromptShareCardUrl, fetchDailyPromptResults } from '@/lib/api';
import { getAuthHeader, PUBLIC_WEB_URL } from '@/lib/apiClient';
import { showGlobalToast } from '@/lib/globalToast';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Mirrors placeLabelFor in geoapp_backend/server.js: 11-13 take 'th', otherwise 1/2/3 -> st/nd/rd.
function placeLabelFor(place) {
  if (!place) return '';
  const mod100 = place % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[place % 10] || 'th');
  return `${place}${suffix} Place`;
}

export default function DailyPromptResultsScreen() {
  const { challengeId } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const styles = useMemo(() => createStyles(colors, windowWidth, windowHeight), [colors, windowWidth, windowHeight]);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [sharingId, setSharingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await fetchDailyPromptResults(String(challengeId));
      if (cancelled) return;
      setData(result);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [challengeId]);

  const slides = useMemo(() => {
    const top = Array.isArray(data?.top) ? data.top.map((s) => ({ ...s, kind: 'top' })) : [];
    if (data?.viewer) {
      return [...top, { ...data.viewer, kind: 'final' }];
    }
    return top;
  }, [data]);

  const handleShare = useCallback(async (slide) => {
    if (!challengeId || sharingId) return;
    setSharingId(slide._id || 'final');
    try {
      const cardUrl = buildDailyPromptShareCardUrl(String(challengeId));
      const headers = await getAuthHeader();
      const localUri = `${FileSystem.cacheDirectory}daily-prompt-share-${challengeId}.png`;
      const download = await FileSystem.downloadAsync(cardUrl, localUri, { headers });
      if (download?.status !== 200) throw new Error(`Share card failed with status ${download?.status}`);
      const label = placeLabelFor(slide.place).replace(' Place', '') || 'Ranked';
      // iOS: the image alone, because Instagram's share extension takes images and can go missing when text comes
      // along. Android's Share ignores `url`, so it gets the caption.
      await Share.share(Platform.OS === 'ios'
        ? { url: localUri }
        : { message: `${label} place on SideQuest today. can u beat me? ${PUBLIC_WEB_URL}` });
    } catch (error) {
      console.warn('Failed to share daily prompt result', error);
      showGlobalToast("Couldn't make your share image. Try again.", 2500);
    } finally {
      setSharingId(null);
    }
  }, [challengeId, sharingId]);

  const viewerId = data?.viewer?._id;
  const renderSlide = useCallback(({ item }) => {
    const shareButton = (
      <PillButton
        label="Share"
        icon="square.and.arrow.up"
        onPress={() => handleShare(item)}
        loading={!!sharingId}
        style={styles.shareButton}
      />
    );
    if (item.kind === 'final') {
      return (
        <View style={[styles.slide, styles.finalSlide]}>
          <Image source={{ uri: item.file_url }} style={styles.finalImage} contentFit="cover" />
          <Text style={styles.finalPlaceText}>You finished in {placeLabelFor(item.place).replace(' Place', '')} place.</Text>
          <Text style={styles.blurbText}>{item.blurb}</Text>
          {shareButton}
        </View>
      );
    }

    const color = placeColor(item.place);
    return (
      <View style={styles.slide}>
        <Image source={{ uri: item.file_url }} style={styles.topImage} contentFit="cover" />
        <View style={styles.pfpWrap}>
          {item.avatar_url ? (
            <Image source={{ uri: item.avatar_url }} style={styles.pfp} contentFit="cover" />
          ) : (
            <View style={[styles.pfp, styles.pfpFallback]}>
              <IconSymbol name="person.fill" size={28} color={colors.textMuted} />
            </View>
          )}
        </View>
        <Text style={styles.username}>{item.handle ? `@${item.handle}` : 'anon'}</Text>
        <Text style={[styles.placeText, color ? { color } : null]}>{placeLabelFor(item.place)}</Text>
        {/* Your own photo: the last slide has Share too, but the winner lands here first. */}
        {viewerId && item._id === viewerId ? shareButton : null}
      </View>
    );
  }, [colors, handleShare, sharingId, styles, viewerId]);

  return (
    <View style={styles.safe}>
      <ScreenHeader
        safeArea
        // dismissTo pops back to the Daily tab if it's in the stack, otherwise opens it, so a
        // results push notification (opened from anywhere, or a cold start) also lands there.
        onBack={() => router.dismissTo({ pathname: '/active_challenges', params: { scope: 'daily' } })}
      />

      <Text style={styles.prompt} numberOfLines={2}>{data?.prompt || ''}</Text>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.textMuted} />
        </View>
      ) : slides.length === 0 ? (
        <View style={styles.centered}>
          <Text style={styles.centeredText}>No results yet.</Text>
        </View>
      ) : (
        <FlatList
          data={slides}
          // The viewer's final slide reuses their top-5 submission's _id, so prefix with the slide kind.
          keyExtractor={(item, index) => `${item.kind}-${item._id || index}`}
          renderItem={renderSlide}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
        />
      )}
    </View>
  );
}

function createStyles(colors, windowWidth, windowHeight) {
  const PFP_SIZE = 88;
  const topImageHeight = Math.min(windowHeight * 0.52, 520);
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.canvas },
    prompt: { ...type.displayM, color: colors.text, textAlign: 'center', marginBottom: space.s3, paddingHorizontal: space.s5 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    centeredText: { ...type.body, color: colors.textMuted },
    slide: { width: windowWidth, alignItems: 'center', paddingBottom: space.s6 },
    topImage: {
      width: windowWidth - space.s5 * 2,
      height: topImageHeight,
      borderRadius: radii.card,
      backgroundColor: colors.surface,
    },
    pfpWrap: {
      marginTop: -PFP_SIZE / 2,
      width: PFP_SIZE,
      height: PFP_SIZE,
      borderRadius: PFP_SIZE / 2,
      borderWidth: 4,
      borderColor: colors.canvas,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    pfp: { width: '100%', height: '100%' },
    pfpFallback: { alignItems: 'center', justifyContent: 'center' },
    username: { ...type.bodyStrong, color: colors.text, marginTop: space.s1 },
    placeText: { ...type.displayL, color: colors.text, marginTop: space.s1 },
    finalSlide: { paddingTop: space.s4, gap: space.s1 },
    finalImage: {
      width: windowWidth * 0.5,
      aspectRatio: 3 / 4,
      borderRadius: radii.card,
      backgroundColor: colors.surface,
    },
    finalPlaceText: { ...type.displayL, color: colors.text, textAlign: 'center', marginTop: space.s4, paddingHorizontal: space.s5 },
    blurbText: { ...type.body, color: colors.textMuted, textAlign: 'center', paddingHorizontal: space.s5 },
    shareButton: { marginTop: space.s5, paddingHorizontal: space.s8 },
  });
}
