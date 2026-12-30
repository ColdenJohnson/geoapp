// The sign-up page. The film's last picture turns into the phone button, then slogans move above it. Phone first, Apple second,
// a small email login. Signing in moves the flow on through the auth listener.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Afterglow from '@/components/onboarding/auth/Afterglow';
import { signInWithApple } from '@/components/onboarding/auth/appleSignIn';
import EmailSheet from '@/components/onboarding/auth/EmailSheet';
import { errorText, isOffline, OFFLINE } from '@/components/onboarding/auth/errors';
import { musicAfter, takeFilmEnd } from '@/components/onboarding/auth/filmEnd';
import FilmToButton from '@/components/onboarding/auth/FilmToButton';
import FormStatus from '@/components/onboarding/auth/FormStatus';
import Legal from '@/components/onboarding/auth/Legal';
import { callingCode, deviceCountry, flag } from '@/components/onboarding/auth/phoneNumber';
import PhotoStrip from '@/components/onboarding/auth/PhotoStrip';
import RingButton from '@/components/onboarding/RingButton';
import Slogans from '@/components/onboarding/Slogans';
import { StepContext } from '@/components/onboarding/stepContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { trackStep } from '@/lib/analytics';
import { heavy, motion, outExpo, pop } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const SLOGANS = [
  'FORGET THE SCROLL.', 'REMEMBER THE FEELING.', 'GO OUTSIDE.', 'BRING PROOF.', 'LESS FEED. MORE FIELD.', 'YOUR FRIENDS ARE OUT THERE.',
];
const FORM_DELAY_MS = 80;
const NO_BUTTON_MS = 1000; // the film's last picture must not stay if the button is never measured
const FORM_AT_THE_LATEST_MS = 1800; // whatever happens to the slogans
const FORM_IN_MS = 420;
const MIN_SLOGANS = 180;
const STRIP = 132; // the row of photos, where the screen is tall enough for it
const STRIP_NEEDS = 440;

export default function LoginStep({ active, onNext, flow, reduceMotion }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const context = useContext(StepContext);
  const [film, setFilm] = useState(() => (reduceMotion ? null : takeFilmEnd()));
  const [musicMs] = useState(film ? musicAfter(film.cues) : 0);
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

  useEffect(() => {
    if (reduceMotion) setFormShown(true);
    const timer = globalThis.setTimeout(() => setFormShown(true), FORM_AT_THE_LATEST_MS);
    return () => globalThis.clearTimeout(timer);
  }, [reduceMotion]);
  useEffect(() => {
    if (formShown) shown.value = withTiming(1, { duration: reduceMotion ? motion.reduced : FORM_IN_MS, easing: outExpo });
  }, [formShown, reduceMotion, shown]);

  const showForm = useCallback(() => setFormShown(true), []);
  const handleLanded = useCallback(() => {
    heavy();
    setFilm(null);
    bump.value = withSequence(withTiming(1.04, { duration: 70 }), withSpring(1, pop));
  }, [bump]);
  const handleWord = useCallback((index) => {
    // After a film the buttons are already there. Skipped it, or back again: no waiting.
    if (index === 0) globalThis.setTimeout(showForm, FORM_DELAY_MS);
  }, [showForm]);
  const measureButton = () => {
    if (!film || target) return;
    phoneButton.current?.measureInWindow((x, y, w, h) => { if (w) setTarget({ x, y, width: w, height: h }); });
  };

  const isStuck = Boolean(film) && !target;
  useEffect(() => {
    if (!isStuck) return undefined;
    const timer = globalThis.setTimeout(() => { setFilm(null); showForm(); }, NO_BUTTON_MS);
    return () => globalThis.clearTimeout(timer);
  }, [isStuck, showForm]);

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
      setError(errorText(failure));
    } finally {
      setAppleBusy(false);
    }
  };

  // No transform here: the film measures the button where it will end up.
  const form = useAnimatedStyle(() => ({ opacity: 0.02 + shown.value * 0.98 }));
  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * 48 }] }));
  const landing = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  const hasStrip = room >= STRIP_NEEDS;
  const sloganHeight = room - (hasStrip ? STRIP + space.s8 : 0) - space.s4;
  const sloganContext = useMemo(() => ({ ...context, active: active && !emailOpen }), [active, context, emailOpen]);

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]} testID="step-login">
      <Afterglow musicMs={musicMs} reduceMotion={reduceMotion} />
      <ScrollView
        alwaysBounceVertical={false}
        contentContainerStyle={[styles.page, { paddingTop: insets.top + space.s4, paddingBottom: Math.max(insets.bottom, space.s4) }]}
      >
        <View style={styles.slogans} onLayout={(event) => setRoom(event.nativeEvent.layout.height)}>
          {room && !film ? (
            <StepContext.Provider value={sloganContext}>
              <Slogans lines={SLOGANS} width={width - space.s5 * 2} height={sloganHeight} onWord={handleWord} />
              {hasStrip ? <View style={styles.strip}><PhotoStrip height={STRIP} glideMs={musicMs} /></View> : null}
            </StepContext.Provider>
          ) : null}
        </View>
        <Animated.View style={form}>
          <Text style={[type.body, styles.small, { color: colors.textMuted }]}>side quests with your friends</Text>
          <Animated.View ref={phoneButton} collapsable={false} onLayout={measureButton} style={landing}>
            <RingButton label="Your phone number" ring onPress={choosePhone} testID="login-phone">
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
            <PressableScale onPress={() => { setError(null); setEmailOpen(true); }} hitSlop={8} style={styles.email} testID="login-email">
              <Text style={[type.label, { color: colors.textMuted }]}>Log in with email</Text>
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
  slogans: { flex: 1, minHeight: MIN_SLOGANS },
  strip: { position: 'absolute', left: -space.s5, right: -space.s5, bottom: space.s4, overflow: 'hidden' },
  small: { textAlign: 'center', marginBottom: space.s3 },
  phone: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 48 },
  country: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, borderRadius: 20, paddingHorizontal: space.s3, marginLeft: -space.s3 },
  flag: { fontSize: 18 },
  code: { fontFamily: displayFonts.bold, fontSize: 17 },
  phoneLabel: { flex: 1, fontFamily: displayFonts.extraBold, fontSize: 19 },
  others: { marginTop: space.s3 },
  apple: { width: '100%', height: 50 },
  email: { alignSelf: 'center', marginTop: space.s2, paddingVertical: space.s2, paddingHorizontal: space.s4 },
  legal: { textAlign: 'center', marginTop: space.s1 },
});
