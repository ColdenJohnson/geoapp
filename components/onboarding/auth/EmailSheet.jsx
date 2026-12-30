// Logging in with email, for accounts that have it. There is no sign-up here.
import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import auth from '@react-native-firebase/auth';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { errorText, isOffline, OFFLINE } from '@/components/onboarding/auth/errors';
import FormStatus from '@/components/onboarding/auth/FormStatus';
import WordsIn from '@/components/onboarding/WordsIn';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { createFormStyles } from '@/components/ui/FormStyles';
import { useIsDarkMode, usePalette } from '@/hooks/usePalette';
import { light, motion, outExpo } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function EmailSheet({ reduceMotion, onClose, onSignedIn, onUsePhone }) {
  const colors = usePalette();
  const isDark = useIsDarkMode();
  const insets = useSafeAreaInsets();
  const form = createFormStyles(colors);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef(null);
  const shown = useSharedValue(0);

  useEffect(() => {
    light();
    shown.value = withTiming(1, { duration: motion.sheetIn, easing: outExpo });
  }, [shown]);

  const close = (then) => {
    Keyboard.dismiss();
    shown.value = withTiming(0, { duration: motion.sheetOut }, () => { runOnJS(then)(); });
  };

  const isFilled = email.trim() !== '' && password !== '';
  const logIn = async () => {
    if (!isFilled || busy) return;
    setError(null);
    setBusy(true);
    try {
      if (await isOffline()) {
        setError(OFFLINE);
        return;
      }
      await auth().signInWithEmailAndPassword(email.trim(), password);
      onSignedIn();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const scrim = useAnimatedStyle(() => ({ opacity: shown.value }));
  const card = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: reduceMotion ? 0 : (1 - shown.value) * 80 }],
  }));
  const field = [form.input, styles.field, { backgroundColor: colors.surfaceRaised }];
  const edit = (set) => (text) => { set(text); setError(null); };

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal testID="email-sheet">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrim]}>
        <Pressable style={styles.fill} accessible={false} onPress={() => close(onClose)} />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={styles.bottom}>
        <Animated.View style={[styles.card, { backgroundColor: colors.surface }, card]}>
          <ScrollView
            alwaysBounceVertical={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, space.s5) }]}
          >
            <View style={styles.top}>
              <View style={styles.fill}>
                <WordsIn text="Log in with email" style={[type.displayM, { color: colors.text }]} />
              </View>
              <IconButton name="xmark" accessibilityLabel="Close" onPress={() => close(onClose)} testID="email-close" />
            </View>
            <TextInput
              testID="email-input"
              accessibilityLabel="Email"
              placeholder="Email"
              placeholderTextColor={colors.textMuted}
              value={email}
              onChangeText={edit(setEmail)}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              keyboardAppearance={isDark ? 'dark' : 'light'}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
              selectionColor={colors.accent}
              style={field}
            />
            <TextInput
              ref={passwordInput}
              testID="password-input"
              accessibilityLabel="Password"
              placeholder="Password"
              placeholderTextColor={colors.textMuted}
              value={password}
              onChangeText={edit(setPassword)}
              secureTextEntry
              keyboardAppearance={isDark ? 'dark' : 'light'}
              textContentType="password"
              autoComplete="current-password"
              returnKeyType="go"
              onSubmitEditing={logIn}
              selectionColor={colors.accent}
              style={field}
            />
            <FormStatus text={error} />
            <PillButton label="Log in" onPress={logIn} disabled={!isFilled} loading={busy} testID="email-submit" />
            <Pressable accessibilityRole="button" onPress={() => close(onUsePhone)} hitSlop={8} style={styles.phone} testID="email-use-phone">
              <Text style={[type.meta, { color: colors.textMuted }]}>New here? Use your phone number.</Text>
            </Pressable>
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  card: { borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, maxHeight: '90%' },
  content: { padding: space.s6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s3, marginBottom: space.s4 },
  field: { marginBottom: space.s2 },
  phone: { alignSelf: 'center', marginTop: space.s4, paddingVertical: space.s1 },
});
