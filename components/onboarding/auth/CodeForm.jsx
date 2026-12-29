// Six cells, filled by iOS from the text message or by hand. Checks itself on the sixth digit.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, {
  interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import PillButton from '@/components/ui/PillButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { CODE_EXPIRED, errorText, isOffline, OFFLINE } from '@/components/onboarding/auth/errors';
import FormStatus from '@/components/onboarding/auth/FormStatus';
import { formatInternational } from '@/components/onboarding/auth/phoneNumber';
import { useIsDarkMode, usePalette } from '@/hooks/usePalette';
import { pop, success, tick, warning } from '@/lib/onboarding/feel';
import { confirmCode, pendingNumber, resend, resendIn } from '@/lib/onboarding/phoneAuth';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const LENGTH = 6;
const CELL_STAGGER_MS = 60;

function Cell({ digit, isNext, index, done, reduceMotion }) {
  const colors = usePalette();
  const scale = useSharedValue(1);
  const lit = useSharedValue(0);
  useEffect(() => {
    if (digit && !reduceMotion) scale.value = withSequence(withTiming(1.08, { duration: 60 }), withSpring(1, pop));
  }, [digit, reduceMotion, scale]);
  useEffect(() => {
    if (done) lit.value = withDelay(reduceMotion ? 0 : index * CELL_STAGGER_MS, withTiming(1, { duration: 120 }));
  }, [done, index, lit, reduceMotion]);
  const base = digit ? colors.chip : colors.surfaceRaised;
  const animated = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lit.value, [0, 1], [base, colors.accent]),
    transform: [{ scale: scale.value }],
  }), [base, colors.accent]);
  return (
    <Animated.View style={[styles.cell, { borderColor: isNext ? colors.accent : 'transparent' }, animated]}>
      <Text maxFontSizeMultiplier={1.3} style={[type.displayM, { color: digit ? colors.text : colors.textMuted }]}>{digit || '•'}</Text>
    </Animated.View>
  );
}

// onSkip adds "Not now". notice(error): something to show next to an error.
export default function CodeForm({ testID, active, reduceMotion, doneText = 'You’re in', onVerified, onBack, onSkip, notice }) {
  const colors = usePalette();
  const isDark = useIsDarkMode();
  const [code, setCode] = useState('');
  const [state, setState] = useState('typing'); // typing | checking | done
  const [error, setError] = useState(null);
  const [wait, setWait] = useState(resendIn);
  const [resending, setResending] = useState(false);
  const [number] = useState(pendingNumber);
  const input = useRef(null);
  const busy = useRef(false);
  const x = useSharedValue(0);

  useEffect(() => {
    const timer = globalThis.setInterval(() => setWait(resendIn()), 500);
    return () => globalThis.clearInterval(timer);
  }, []);

  const check = useCallback(async (digits) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setState('checking');
    try {
      if (await isOffline()) throw Object.assign(new Error('offline'), { code: 'auth/network-request-failed' });
      await confirmCode(digits);
      setState('done');
      success();
      Keyboard.dismiss();
      onVerified();
    } catch (failure) {
      busy.current = false;
      const text = errorText(failure);
      setState('typing');
      setError(text);
      if (text === OFFLINE) return; // the code may be right: keep it
      setCode('');
      warning();
      if (!reduceMotion) {
        const leg = (to) => withTiming(to, { duration: 60 });
        x.value = withSequence(leg(-8), leg(8), leg(-8), leg(8), leg(0));
      }
    }
  }, [onVerified, reduceMotion, x]);

  const change = (text) => {
    if (busy.current) return;
    const digits = text.replace(/\D/g, '').slice(0, LENGTH);
    if (digits.length > code.length) tick();
    setCode(digits);
    setError(null);
    if (digits.length === LENGTH && digits !== code) check(digits);
  };

  const sendAgain = async () => {
    if (!pendingNumber()) { // nothing was sent, e.g. after a reload
      onBack();
      return;
    }
    setResending(true);
    setError(null);
    setCode('');
    try {
      if (await isOffline()) setError(OFFLINE);
      else await resend();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setResending(false);
      setWait(resendIn());
      input.current?.focus();
    }
  };

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const isTyping = state === 'typing';
  const canResend = isTyping && (wait === 0 || error === CODE_EXPIRED);
  const status = { checking: 'Checking', done: doneText }[state];

  return (
    <StepScreen
      testID={testID}
      heading="Check your texts"
      accentWord="texts"
      sub={number ? `Sent to ${formatInternational(number)}` : 'Sent to your phone'}
      onBack={isTyping ? onBack : undefined}
      keyboard
      footer={onSkip && isTyping ? <PillButton label="Not now" variant="ghost" onPress={onSkip} testID="phone-link-skip" /> : null}
    >
      <Pressable accessible={false} onPress={() => input.current?.focus()}>
        <Animated.View style={[styles.cells, shake]}>
          {Array.from({ length: LENGTH }, (_, index) => (
            <Cell
              // The cells never move.
              key={index}
              index={index}
              digit={code[index]}
              isNext={isTyping && index === code.length}
              done={state === 'done'}
              reduceMotion={reduceMotion}
            />
          ))}
          <TextInput
            ref={input}
            testID="sms-code-input"
            accessibilityLabel="Six-digit code"
            autoFocus={active}
            value={code}
            onChangeText={change}
            keyboardAppearance={isDark ? 'dark' : 'light'}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            caretHidden
            style={styles.input}
          />
        </Animated.View>
      </Pressable>
      <FormStatus text={status || error} tone={{ checking: 'quiet', done: 'good' }[state] || 'error'} />
      <View style={styles.actions}>
        {error ? notice?.(error) : null}
        {error === OFFLINE && code.length === LENGTH ? (
          <PillButton label="Try again" variant="secondary" size="sm" onPress={() => check(code)} testID="code-retry" />
        ) : null}
        {canResend ? (
          <PillButton label="Resend code" variant="secondary" size="sm" loading={resending} onPress={sendAgain} testID="code-resend" />
        ) : null}
        {isTyping && !canResend ? (
          <Text style={[type.label, { color: colors.textMuted }]}>{`Resend in 0:${String(wait).padStart(2, '0')}`}</Text>
        ) : null}
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  cells: { flexDirection: 'row', gap: space.s2 },
  cell: { flex: 1, height: 64, borderRadius: radii.media, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  // Over the cells and almost invisible, so iOS offers the code and a long press can paste it.
  input: { ...StyleSheet.absoluteFillObject, opacity: 0.02, color: 'transparent' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s2, minHeight: 40, alignItems: 'center', marginTop: space.s1 },
});
