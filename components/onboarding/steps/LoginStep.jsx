// The sign-up page. The film's last picture turns into the phone button, and above it our words come in with the notes of its music.
// Phone first, Apple second, a small email login. Signing in moves the flow on through the auth listener.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BAR } from '@/components/onboarding/BackButton';
import Afterglow from '@/components/onboarding/auth/Afterglow';
import { signInWithApple } from '@/components/onboarding/auth/appleSignIn';
import EmailSheet from '@/components/onboarding/auth/EmailSheet';
import { errorText, isOffline, OFFLINE } from '@/components/onboarding/auth/errors';
import { momentsAfter, musicAfter, takeFilmEnd } from '@/components/onboarding/auth/filmEnd';
import { closeFilm } from '@/components/onboarding/auth/filmSound';
import FilmToButton from '@/components/onboarding/auth/FilmToButton';
import FormStatus from '@/components/onboarding/auth/FormStatus';
import Legal from '@/components/onboarding/auth/Legal';
import { callingCode, deviceCountry, flag } from '@/components/onboarding/auth/phoneNumber';
import RingButton, { RING_EDGE } from '@/components/onboarding/RingButton';
import Slogans, { LINE_COUNT } from '@/components/onboarding/Slogans';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { trackStep } from '@/lib/analytics';
import { heavy, motion, outExpo, pop } from '@/lib/onboarding/feel';
import { FLOW_VERSION } from '@/lib/onboarding/steps';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const LINE_EVERY_MS = 160; // without the film
const NO_BUTTON_MS = 1000; // the film's last picture must not stay if the button is never measured
const FORM_IN_MS = 420;
const MIN_SLOGANS = 180;

export default function LoginStep({ active, onNext, onBack, flow, reduceMotion }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [film, setFilm] = useState(() => (reduceMotion ? null : takeFilmEnd()));
  const [musicMs] = useState(film ? musicAfter(film.cues) : 0);
  const [lineTimes] = useState(() => (film ? momentsAfter(film.cues, LINE_COUNT) : Array.from({ length: LINE_COUNT }, (_, i) => Date.now() + (i + 1) * LINE_EVERY_MS)));
  const [target, setTarget] = useState(null);
  const [room, setRoom] = useState(0); // height for the slogans
  const [formShown, setFormShown] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [error, setError] = useState(null);
  const [appleBusy, setAppleBusy] = useState(false);
  const [hasApple, setHasApple] = useState(Platform.OS === 'ios'); // at once: the film measures where the phone button is
  const [country] = useState(deviceCountry);
  const phoneButton = useRef(null);
  const shown = useSharedValue(0);
  const bump = useSharedValue(1);

  useEffect(() => { if (active) trackStep('login_viewed'); }, [active]);
  useEffect(() => { AppleAuthentication.isAvailableAsync().then(setHasApple).catch(() => {}); }, []);

  useEffect(() => { if (!film) setFormShown(true); }, [film]);
  useEffect(() => {
    if (formShown) shown.value = withTiming(1, { duration: reduceMotion ? motion.reduced : FORM_IN_MS, easing: outExpo });
  }, [formShown, reduceMotion, shown]);

  const showForm = useCallback(() => setFormShown(true), []);
  const handleLanded = useCallback(() => {
    heavy();
    setFilm(null);
    bump.value = withSequence(withTiming(1.04, { duration: 70 }), withSpring(1, pop));
  }, [bump]);
  const measureButton = () => {
    if (!film || target) return;
    phoneButton.current?.measureInWindow((x, y, w, h) => { if (w) setTarget({ x, y, width: w, height: h }); });
  };

  const isStuck = Boolean(film) && !target;
  useEffect(() => {
    if (!isStuck) return undefined;
    const timer = globalThis.setTimeout(() => setFilm(null), NO_BUTTON_MS);
    return () => globalThis.clearTimeout(timer);
  }, [isStuck]);

  const replay = () => { closeFilm(); onBack(); };
  const choosePhone = () => onNext('phone');
  const chooseApple = async () => {
    if (appleBusy) return;
    setError(null);
    setAppleBusy(true);
    try {
      if (await isOffline()) {
        setError(OFFLINE);
        return;
      }
      await signInWithApple({ onName: (name) => flow.set('appleName', name) });
      onNext('apple');
    } catch (failure) {
      trackStep('onb_login_apple_failed', { flow: FLOW_VERSION }); // cancelled counts too
      setError(errorText(failure));
    } finally {
      setAppleBusy(false);
    }
  };

  // No transform here: the film measures the button where it will end up.
  const form = useAnimatedStyle(() => ({ opacity: 0.02 + shown.value * 0.98 }));
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * 48 }] }));
  const landing = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]} testID="step-login">
      <Afterglow musicMs={musicMs} reduceMotion={reduceMotion} />
      <ScrollView
        alwaysBounceVertical={false}
        contentContainerStyle={[styles.page, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, space.s4) }]}
      >
        <Animated.View style={[styles.bar, form]}>
          {/* Not under the number sheet, whose back button would sit right below it. */}
          {active ? <IconButton name="arrow.counterclockwise" accessibilityLabel="Replay the video" onPress={replay} disabled={appleBusy} testID="login-replay" /> : null}
        </Animated.View>
        <View style={styles.slogans} onLayout={(event) => setRoom(event.nativeEvent.layout.height)}>
          {room ? <Slogans times={lineTimes} width={width - space.s5 * 2} height={room - space.s5 * 2} /> : null}
        </View>
        <Animated.View style={form}>
          <Animated.View ref={phoneButton} collapsable={false} onLayout={measureButton} style={landing}>
            <RingButton label="Your phone number" ring onPress={choosePhone} style={styles.ring} testID="login-phone">
              <View style={styles.phone}>
                <View style={[styles.country, { backgroundColor: colors.accentPressed }]}>
                  <Text maxFontSizeMultiplier={1.3} style={styles.flag}>{flag(country)}</Text>
                  <Text maxFontSizeMultiplier={1.3} style={[styles.code, { color: colors.accentTextOn }]}>{`+${callingCode(country)}`}</Text>
                </View>
                <Text maxFontSizeMultiplier={1.4} style={[styles.phoneLabel, { color: colors.accentTextOn }]}>Your phone number</Text>
                <IconSymbol name="arrow.right" size={20} color={colors.accentTextOn} weight="bold" />
              </View>
            </RingButton>
          </Animated.View>
          <Animated.View style={[styles.others, rise]}>
            {hasApple ? (
              <View pointerEvents={appleBusy ? 'none' : 'auto'} style={{ opacity: appleBusy ? 0.5 : 1 }}>
                <AppleAuthentication.AppleAuthenticationButton
                  testID="apple-sign-in-button"
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
                  cornerRadius={radii.full}
                  style={styles.apple}
                  onPress={chooseApple}
                />
              </View>
            ) : null}
            {error ? <FormStatus text={error} /> : null}
            <PressableScale onPress={() => { setError(null); setEmailOpen(true); }} style={styles.email} testID="login-email">
              <Text style={[type.meta, { color: colors.textMuted }]}>I need to log in with email</Text>
            </PressableScale>
            <Legal style={styles.legal} />
          </Animated.View>
        </Animated.View>
      </ScrollView>
      {film ? <FilmToButton film={film} target={target} onNear={showForm} onLanded={handleLanded} /> : null}
      {emailOpen ? (
        <EmailSheet
          reduceMotion={reduceMotion}
          onClose={() => setEmailOpen(false)}
          onSignedIn={() => onNext('email')}
          onUsePhone={() => { setEmailOpen(false); choosePhone(); }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, paddingHorizontal: space.s5 },
  bar: { height: BAR, justifyContent: 'center', alignItems: 'flex-start' },
  slogans: { flex: 1, minHeight: MIN_SLOGANS, justifyContent: 'center' },
  ring: { marginHorizontal: -RING_EDGE }, // so the red is as wide as Apple's button
  phone: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 48 },
  country: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, borderRadius: 20, paddingHorizontal: space.s3, marginLeft: -space.s3 },
  flag: { fontSize: 18 },
  code: { fontFamily: displayFonts.bold, fontSize: 17 },
  phoneLabel: { flex: 1, fontFamily: displayFonts.extraBold, fontSize: 19 },
  others: { marginTop: space.s3 },
  apple: { width: '100%', height: 50 },
  email: { alignSelf: 'center', marginTop: space.s1, minHeight: 44, justifyContent: 'center', paddingHorizontal: space.s4 },
  legal: { textAlign: 'center', marginTop: space.s1 },
});
