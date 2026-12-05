import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePalette } from '@/hooks/usePalette';
import { buildDailyPromptShareCardUrl, fetchDailyPromptResults } from '@/lib/api';
import { getAuthHeader, PUBLIC_BASE_URL } from '@/lib/apiClient';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const GOLD = '#D4AF37';
const SILVER = '#B8B8B8';
const BRONZE = '#CD7F32';

function placeColor(place) {
  if (place === 1) return GOLD;
  if (place === 2) return SILVER;
  if (place === 3) return BRONZE;
  return null;
}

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
  const insets = useSafeAreaInsets();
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
      await FileSystem.downloadAsync(cardUrl, localUri, { headers });
      const label = placeLabelFor(slide.place).replace(' Place', '') || 'Ranked';
      await Share.share({
        url: localUri,
        message: `${label} place on SideQuest today. can u beat me? ${PUBLIC_BASE_URL}`,
      });
    } catch (error) {
      console.warn('Failed to share daily prompt result', error);
    } finally {
      setSharingId(null);
    }
  }, [challengeId, sharingId]);

  const renderSlide = useCallback(({ item }) => {
    if (item.kind === 'final') {
      return (
        <View style={[styles.slide, styles.finalSlide]}>
          <Image source={{ uri: item.file_url }} style={styles.finalImage} contentFit="cover" />
          <Text style={styles.finalPlaceText}>You finished in {placeLabelFor(item.place).replace(' Place', '')} place.</Text>
          <Text style={styles.blurbText}>{item.blurb}</Text>
          <Pressable
            style={({ pressed }) => [styles.shareButton, pressed && styles.pressed]}
            onPress={() => handleShare(item)}
            disabled={!!sharingId}
          >
            {sharingId ? (
              <ActivityIndicator size="small" color={colors.primaryTextOn} />
            ) : (
              <>
                <MaterialIcons name="ios-share" size={18} color={colors.primaryTextOn} />
                <Text style={styles.shareButtonText}>Share</Text>
              </>
            )}
          </Pressable>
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
              <MaterialIcons name="person" size={28} color={colors.textMuted} />
            </View>
          )}
        </View>
        <Text style={styles.username}>{item.handle ? `@${item.handle}` : 'anon'}</Text>
        <Text style={[styles.placeText, color ? { color } : null]}>{placeLabelFor(item.place)}</Text>
      </View>
    );
  }, [colors, handleShare, sharingId, styles]);

  return (
    <SafeAreaView style={styles.safe}>
      <Pressable
        // dismissTo pops back to the Daily tab if it's in the stack, otherwise opens it, so a
        // results push notification (opened from anywhere, or a cold start) also lands there.
        onPress={() => router.dismissTo({ pathname: '/active_challenges', params: { scope: 'daily' } })}
        style={[styles.backButton, { top: insets.top + spacing.sm }]}
        hitSlop={10}
      >
        <MaterialIcons name="arrow-back" size={20} color={colors.text} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <Text style={styles.prompt} numberOfLines={2}>"{data?.prompt || ''}"</Text>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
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
    </SafeAreaView>
  );
}

function createStyles(colors, windowWidth, windowHeight) {
  const PFP_SIZE = 88;
  const topImageHeight = Math.min(windowHeight * 0.58, 560);
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    // Same back button as app/upload.jsx; `top` comes from the safe-area inset at render.
    backButton: {
      position: 'absolute',
      left: spacing.md,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingRight: spacing.sm,
      paddingLeft: spacing.xs,
    },
    backText: { ...textStyles.navLabel, color: colors.text },
    prompt: {
      ...textStyles.title,
      color: colors.text,
      fontStyle: 'italic',
      textAlign: 'center',
      marginTop: spacing['4xl'],
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    centeredText: { ...textStyles.body, color: colors.textMuted },
    slide: {
      width: windowWidth,
      alignItems: 'center',
      paddingBottom: spacing.xl,
    },
    topImage: {
      width: windowWidth - spacing.lg * 2,
      height: topImageHeight,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
    },
    pfpWrap: {
      marginTop: -PFP_SIZE / 2,
      width: PFP_SIZE,
      height: PFP_SIZE,
      borderRadius: PFP_SIZE / 2,
      borderWidth: 3,
      borderColor: colors.bg,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    pfp: { width: '100%', height: '100%' },
    pfpFallback: { alignItems: 'center', justifyContent: 'center' },
    username: { ...textStyles.bodyStrong, color: colors.text, marginTop: spacing.xs },
    placeText: { ...textStyles.headingLg, color: colors.text, marginTop: spacing.xs },
    finalSlide: { paddingTop: spacing.xl, gap: spacing.xs },
    finalImage: {
      width: windowWidth * 0.45,
      aspectRatio: 3 / 4,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    finalPlaceText: { ...textStyles.headingLg, color: colors.text, textAlign: 'center', marginTop: spacing.md, paddingHorizontal: spacing.lg },
    blurbText: { ...textStyles.body, color: colors.textMuted, fontStyle: 'italic', textAlign: 'center', paddingHorizontal: spacing.lg },
    shareButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.lg,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.sm,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
    },
    shareButtonText: { ...textStyles.buttonSmall, color: colors.primaryTextOn },
    pressed: { opacity: 0.8 },
  });
}
