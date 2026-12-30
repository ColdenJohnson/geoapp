import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, usePathname, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AuthContext, AuthProvider } from '../hooks/AuthContext';
import BannedScreen from '../screens/BannedScreen';
import '../config/logging';
import OnboardingHost from '@/components/onboarding/OnboardingHost';
import { OnboardingProvider, useOnboarding } from '@/hooks/useOnboarding';
import { maybeResyncContacts } from '@/lib/contactsSync';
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
import { useSessionTracking, useStepSending } from '@/lib/analytics';
import { useBanned } from '@/lib/banned';
import { setGlobalToastListener } from '@/lib/globalToast';
import { resumeProfileName } from '@/lib/profileName';
import { resumeProfilePhoto } from '@/lib/profilePhoto';
import { Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black } from '@expo-google-fonts/nunito';

const FIRST_SCREEN = '/active_challenges';
// Display font (titles only). Never hold the app for long: after this we render with the system fallback.
const FONT_WAIT_MS = 1500;
// NetInfo's default probe (clients3.google.com) is blocked or flaky behind proxies/VPNs, which made
// the app think it was offline. Probe our own backend instead (cheap, unauthenticated).
NetInfo.configure({
  reachabilityUrl: `${PUBLIC_BASE_URL}/healthz`,
  reachabilityTest: async (response) => response.status === 200,
});

function RootLayoutContent() {
  const colorScheme = useColorScheme();
  const colors = usePalette();
  const [fontsLoaded, fontError] = useFonts({ Nunito_700Bold, Nunito_800ExtraBold, Nunito_900Black });
  const [fontWaitOver, setFontWaitOver] = useState(false);
  const { message: globalToast, show: showGlobalToast, onPress: globalToastPress } = useToast(2000);
  useEffect(() => setGlobalToastListener(showGlobalToast), [showGlobalToast]);
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setFontWaitOver(true), FONT_WAIT_MS);
    return () => globalThis.clearTimeout(timer);
  }, []);
  const fontsSettled = fontsLoaded || Boolean(fontError) || fontWaitOver;
  const router = useRouter();
  const pathname = usePathname();
  const { phase } = useOnboarding();
  // Everything that would interrupt onboarding waits for this.
  const isOnboarded = phase === 'off';
  const {
    user,
    profileError,
    patchProfile,
    loadingAuth,
    achievementCatalog,
    achievementCelebration,
    dismissAchievementCelebration,
  } = useContext(AuthContext);
  useSessionTracking(user?.uid);
  useStepSending();
  const banned = useBanned();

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
    if (isOnboarded && user?.uid) maybeResyncContacts(user.uid);
  }, [isOnboarded, user?.uid]);

  // A name from the onboarding that hasn't arrived yet. During the onboarding too: the app may have been closed right after it.
  useEffect(() => {
    if (user?.uid) resumeProfileName(user.uid, patchProfile);
  }, [user?.uid, patchProfile]);

  // A profile photo from the onboarding that hasn't arrived yet.
  useEffect(() => {
    if (isOnboarded && user?.uid) resumeProfilePhoto(user.uid, patchProfile);
  }, [isOnboarded, user?.uid, patchProfile]);

  // The guide starts on Quests. An invite link may have opened its own screen behind the onboarding.
  useEffect(() => {
    if (phase === 'guide' && pathname !== FIRST_SCREEN) router.replace(`/(tabs)${FIRST_SCREEN}`);
    // Only on entering the guide: after that it moves between screens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  usePushNotifications(user, { ready: !loadingAuth && fontsSettled && !banned && isOnboarded });

  // Show splash screen while Firebase auth state resolves
  if (loadingAuth || phase === 'loading' || !fontsSettled) {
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

  return (
    <ThemeProvider value={navigationTheme}>
      <>
        {/* Not while the profile can't load: the screens would load empty too, and stay empty after "Try again". */}
        {user && !profileError ? (
          <View
            style={styles.authedRoot}
            // Mounted under the onboarding so quests and votes load early, but not there for VoiceOver.
            accessibilityElementsHidden={!isOnboarded && phase !== 'guide'}
            importantForAccessibility={isOnboarded || phase === 'guide' ? 'auto' : 'no-hide-descendants'}
          >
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
            <Toast message={globalToast} onPress={globalToastPress} />
            <AchievementCelebrationModal
              achievement={achievementCelebration}
              achievementCatalog={achievementCatalog}
              colors={colors}
              visible={isOnboarded && !!getAchievementDefinition(achievementCatalog, achievementCelebration?.id)}
              onClose={dismissAchievementCelebration}
            />
            {/* FE-VOTE: vote pool/wallet warm-up + "+1 vote" reward pop-up. */}
            {isOnboarded ? <VoteRewardPopup uid={user.uid} /> : null}
            {/* Soft App Store update prompt; waits for gates and the achievement modal to clear. */}
            <UpdatePrompt
              enabled={isOnboarded && !getAchievementDefinition(achievementCatalog, achievementCelebration?.id)}
            />
          </View>
        ) : null}
        <OnboardingHost />
        <StatusBar style={colorScheme === 'dark' || phase === 'pre' ? 'light' : 'dark'} backgroundColor={colors.bg} />
      </>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  authedRoot: {
    flex: 1,
  },
});

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <OnboardingProvider>
          <RootLayoutContent />
        </OnboardingProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
