import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthContext, AuthProvider } from '../hooks/AuthContext';
import CreateUsernameScreen from '../screens/CreateUsernameScreen';
import LoginScreen from '../screens/LoginScreen';
import BannedScreen from '../screens/BannedScreen';
import ProfileLoadFailedScreen from '../screens/ProfileLoadFailedScreen';
import '../config/logging';
import { useColorScheme } from '@/hooks/useColorScheme';
import { usePalette } from '@/hooks/usePalette';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { initializeUploadQueue } from '@/lib/uploadQueue';
import { AchievementCelebrationModal } from '@/components/ui/AchievementCelebrationModal';
import { getAchievementDefinition } from '@/lib/achievements';
import VoteRewardPopup from '@/components/vote/VoteRewardPopup';
import UpdatePrompt from '@/components/ui/UpdatePrompt';
import { Toast, useToast } from '@/components/ui/Toast';
import { instantAnimationOptions } from '@/lib/navigation';
import { useFonts } from 'expo-font';
import NetInfo from '@react-native-community/netinfo';
import { PUBLIC_BASE_URL } from '@/lib/apiClient';
import { useSessionTracking } from '@/lib/analytics';
import { useBanned } from '@/lib/banned';
import { setGlobalToastListener } from '@/lib/globalToast';
import { Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';

const INTRO_VIDEO_SEEN_STORAGE_KEY = 'app_intro_video_seen_v2';
// Display font (titles only). Never hold the app for long: after this we render with the system fallback.
const FONT_WAIT_MS = 1500;
// NetInfo's default probe (clients3.google.com) is blocked or flaky behind proxies/VPNs, which made
// the app think it was offline. Probe our own backend instead (cheap, unauthenticated).
NetInfo.configure({
  reachabilityUrl: `${PUBLIC_BASE_URL}/healthz`,
  reachabilityTest: async (response) => response.status === 200,
});

const FORCE_INTRO_VIDEO = process.env.EXPO_PUBLIC_FORCE_STARTUP_VIDEO === 'true';

function IntroVideoGate({ onComplete }) {
  const [didFinishVideo, setDidFinishVideo] = useState(false);
  const [isSoundEnabled, setIsSoundEnabled] = useState(true);
  const introPlayer = useVideoPlayer(require('../assets/videos/intro.mp4'), (player) => {
    player.loop = false;
    player.audioMixingMode = 'auto';
    player.staysActiveInBackground = false;
    player.play();
  });

  useEffect(() => {
    introPlayer.muted = !isSoundEnabled;
  }, [introPlayer, isSoundEnabled]);

  useEffect(() => {
    const playToEndSubscription = introPlayer.addListener('playToEnd', () => {
      setDidFinishVideo(true);
      introPlayer.pause();
    });
    return () => {
      playToEndSubscription.remove();
    };
  }, [introPlayer]);

  const handleToggleSound = useCallback(() => {
    setIsSoundEnabled((prev) => !prev);
  }, []);

  const handleReplay = useCallback(() => {
    setDidFinishVideo(false);
    introPlayer.currentTime = 0;
    introPlayer.play();
  }, [introPlayer]);

  return (
    <View style={styles.introRoot}>
      <VideoView contentFit="cover" nativeControls={false} player={introPlayer} style={styles.introVideo} />
      <Pressable onPress={didFinishVideo ? onComplete : undefined} style={styles.introTapToSkipLayer} />
      <View pointerEvents="box-none" style={styles.introOverlay}>
        <View style={styles.introLeftControls}>
          <Pressable onPress={handleToggleSound} style={styles.introIconButton}>
            <MaterialIcons
              name={isSoundEnabled ? 'volume-up' : 'volume-off'}
              size={22}
              color="#fff"
            />
          </Pressable>
          {didFinishVideo ? (
            <Pressable onPress={handleReplay} style={[styles.introIconButton, styles.introReplayButton]}>
              <MaterialIcons name="replay" size={22} color="#fff" />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.introBottomCtaWrap}>
          <Pressable onPress={onComplete} style={styles.introCtaButton}>
            <Text style={styles.introCtaText}>{didFinishVideo ? 'NEXT>' : 'SKIP>'}</Text>
          </Pressable>
        </View>
      </View>
      <StatusBar style="light" backgroundColor="#000" />
    </View>
  );
}

function RootLayoutContent() {
  const colorScheme = useColorScheme();
  const colors = usePalette();
  const [shouldShowIntroGate, setShouldShowIntroGate] = useState(false);
  const [fontsLoaded, fontError] = useFonts({ Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  const [fontWaitOver, setFontWaitOver] = useState(false);
  const { message: globalToast, show: showGlobalToast } = useToast(2000);
  useEffect(() => setGlobalToastListener(showGlobalToast), [showGlobalToast]);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setFontWaitOver(true), FONT_WAIT_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);
  const fontsSettled = fontsLoaded || Boolean(fontError) || fontWaitOver;
  const introDismissedRef = useRef(false);
  const {
    user,
    profile,
    loadingAuth,
    loadingProfile,
    profileLoadFailed,
    retryingProfileLoad,
    retryProfileLoad,
    achievementCatalog,
    achievementCelebration,
    dismissAchievementCelebration,
  } = useContext(AuthContext);
  useSessionTracking(user?.uid);
  const banned = useBanned();

  useEffect(() => {
    let isActive = true;
    const hydrateIntroGate = async () => {
      try {
        const hasSeenIntroVideo = await AsyncStorage.getItem(INTRO_VIDEO_SEEN_STORAGE_KEY);
        if (!isActive) return;
        setShouldShowIntroGate(FORCE_INTRO_VIDEO || hasSeenIntroVideo !== 'true');
      } catch (error) {
        if (!isActive) return;
        console.warn('Failed to load intro video state', error);
      }
    };

    hydrateIntroGate();
    return () => { isActive = false; };
  }, []);

  const navigationTheme = useMemo(() => {
    const baseTheme = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        primary: colors.primary,
        background: colors.bg,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.primary,
      },
    };
  }, [colorScheme, colors]);

  useEffect(() => {
    if (!user?.uid) {
      return undefined;
    }
    return initializeUploadQueue();
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid || FORCE_INTRO_VIDEO) {
      return;
    }
    setShouldShowIntroGate(false);
    AsyncStorage.setItem(INTRO_VIDEO_SEEN_STORAGE_KEY, 'true').catch((error) => {
      console.warn('Failed to persist intro video state', error);
    });
  }, [user?.uid]);

  const handleCompleteIntroGate = useCallback(() => {
    if (introDismissedRef.current) {
      return;
    }
    introDismissedRef.current = true;
    setShouldShowIntroGate(false);
  }, []);

  const shouldShowCreateUsernameGate = Boolean(user?.uid && !loadingProfile && !profile?.handle);
  const shouldShieldAuthedApp = Boolean(user?.uid && (loadingProfile || shouldShowCreateUsernameGate));
  usePushNotifications(user, {
    ready: !loadingAuth && fontsSettled && !banned && !shouldShowIntroGate && !shouldShieldAuthedApp,
  });

  // Show splash screen while Firebase auth state resolves
  if (loadingAuth || !fontsSettled) {
    return (
      <>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
          <Image source={require('../assets/images/icon.png')} style={{ width: 200, height: 200 }} />
        </View>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} backgroundColor={colors.bg} />
      </>
    );
  }

  if (banned) {
    return (
      <>
        <BannedScreen signedIn={Boolean(user)} />
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} backgroundColor={colors.bg} />
      </>
    );
  }

  if (shouldShowIntroGate) {
    return <IntroVideoGate onComplete={handleCompleteIntroGate} />;
  }

  return (
    <ThemeProvider value={navigationTheme}>
      <>
        {user ? (
          <View style={styles.authedRoot}>
            {/* Two fast swipe-backs (e.g. photo, then the quest beneath it) used to slide the second screen
                back in: see patches/react-native-screens+4.11.1.patch. */}
            <Stack
              screenOptions={{
                headerShown: false,
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title:"Map"}} />
              <Stack.Screen name="edit_profile" options={{ headerShown: false }} />
              <Stack.Screen name="friends" options={{ headerShown: false }} />
              <Stack.Screen name="activity" options={{ headerShown: false }} />
              <Stack.Screen name="admin/quest-tags" options={{ headerShown: false }} />
              <Stack.Screen name="admin/daily-prompt" options={{ headerShown: false }} />
              <Stack.Screen name="suggest_prompt" options={{ headerShown: false }} />
              <Stack.Screen name="user_profile/[uid]" options={{ headerShown: false }} />
              <Stack.Screen name="enter_message" options={{ title: 'Create a new Quest' }} />
              <Stack.Screen name="upload" options={{ title: 'Upload Photo' }} />
              <Stack.Screen
                name="view_photochallenge"
                options={{
                  title: 'View Quest',
                }} />
              {/* FE-SOCIAL: feed/gallery taps open a photo with no slide (see openPhotoInstant). */}
              <Stack.Screen name="view_photochallenge/[pinId]/view_photo/[photoId]" options={instantAnimationOptions} />
              {/* FE-VOTE: post-upload vote; no close button, the user must pick. */}
              <Stack.Screen
                name="vote_now"
                options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }}
              />
            </Stack>
            <Toast message={globalToast} />
            {shouldShieldAuthedApp ? <View pointerEvents="auto" style={[styles.authedShield, { backgroundColor: colors.surface }]} /> : null}
            {profileLoadFailed ? (
              <View style={styles.gateWrap}>
                <ProfileLoadFailedScreen retrying={retryingProfileLoad} onRetry={retryProfileLoad} />
              </View>
            ) : null}
            {shouldShowCreateUsernameGate ? <View style={styles.gateWrap}><CreateUsernameScreen /></View> : null}
            <AchievementCelebrationModal
              achievement={achievementCelebration}
              achievementCatalog={achievementCatalog}
              colors={colors}
              visible={!!getAchievementDefinition(achievementCatalog, achievementCelebration?.id)}
              onClose={dismissAchievementCelebration}
            />
            {/* FE-VOTE: vote pool/wallet warm-up + "+1 vote" reward pop-up. */}
            {shouldShieldAuthedApp ? null : <VoteRewardPopup uid={user.uid} />}
            {/* Soft App Store update prompt; waits for gates and the achievement modal to clear. */}
            <UpdatePrompt
              enabled={!shouldShieldAuthedApp && !getAchievementDefinition(achievementCatalog, achievementCelebration?.id)}
            />
          </View>
        ) : (
          <LoginScreen />
        )}
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} backgroundColor={colors.bg} />
      </>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  authedRoot: {
    flex: 1,
  },
  authedShield: {
    ...StyleSheet.absoluteFillObject,
  },
  gateWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  introRoot: {
    flex: 1,
    backgroundColor: '#000',
  },
  introVideo: {
    ...StyleSheet.absoluteFillObject,
  },
  introTapToSkipLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  introOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    alignItems: 'stretch',
    paddingTop: 52,
    paddingHorizontal: 20,
    paddingBottom: 36,
  },
  introLeftControls: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
  },
  introBottomCtaWrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  introIconButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    borderRadius: 20,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introReplayButton: {
    marginLeft: 12,
  },
  introCtaButton: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 8,
  },
  introCtaText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
});

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <RootLayoutContent />
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
