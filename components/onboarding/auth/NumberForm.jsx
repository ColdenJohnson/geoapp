// The country from the phone's region, the number formatted as it is typed, one button. Used to sign in and to add a number
// to an Apple account.
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import CountryPicker, { DARK_THEME, DEFAULT_THEME } from 'react-native-country-picker-modal';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { BAD_NUMBER, errorText, isOffline, OFFLINE } from '@/components/onboarding/auth/errors';
import FormStatus from '@/components/onboarding/auth/FormStatus';
import {
  callingCode, changeCountry, COUNTRIES, deviceCountry, editNumber, flag, readNumber,
} from '@/components/onboarding/auth/phoneNumber';
import { useIsDarkMode, usePalette } from '@/hooks/usePalette';
import { trackStep } from '@/lib/analytics';
import { light, tick } from '@/lib/onboarding/feel';
import { sendCode } from '@/lib/onboarding/phoneAuth';
import { radii, space } from '@/theme/tokens';
import { displayFonts } from '@/theme/typography';

let draft = null; // what was typed, for coming back from the code or the login page. Never stored.
export const clearDraft = () => { draft = null; };

export default function NumberForm({ testID, heading, accentWord, sub, buttonLabel, mode, active, onSent, onBack, onSkip, legal }) {
  const colors = usePalette();
  const isDark = useIsDarkMode();
  const [value, setValue] = useState(() => draft || { country: deviceCountry(), text: '' });
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState(false);
  const input = useRef(null);
  const { e164, isValid } = readNumber(value);
  const wasValid = useRef(isValid);

  useEffect(() => { light(); }, []);
  useEffect(() => {
    if (isValid && !wasValid.current) tick();
    wasValid.current = isValid;
  }, [isValid]);

  const change = (next) => {
    if (sending) return;
    draft = next;
    setValue(next);
    setError(null);
  };

  const send = async () => {
    if (sending) return;
    if (!e164) {
      setError(BAD_NUMBER);
      return;
    }
    setError(null);
    setSending(true);
    try {
      if (await isOffline()) {
        setError(OFFLINE);
        return;
      }
      await sendCode(e164, { mode });
      if (mode === 'signin') trackStep('code_requested');
      onSent();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setSending(false);
    }
  };

  const code = `+${callingCode(value.country)}`;
  return (
    <StepScreen
      testID={testID}
      heading={heading}
      accentWord={accentWord}
      sub={sub}
      onBack={onBack}
      keyboard
      footer={(
        <>
          {legal}
          <RingButton label={buttonLabel} onPress={send} loading={sending} disabled={!value.text} testID="number-next" />
          {onSkip ? <PillButton label="Not now" variant="ghost" onPress={onSkip} testID="phone-link-skip" /> : null}
        </>
      )}
    >
      <View style={styles.row}>
        <PressableScale
          accessibilityLabel={`Country code ${code}`}
          accessibilityHint="Changes the country"
          onPress={() => setPicking(true)}
          testID="country-button"
          style={[styles.box, styles.country, { backgroundColor: colors.surfaceRaised }]}
        >
          <Text maxFontSizeMultiplier={1.3} style={styles.flag}>{flag(value.country)}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.number, { color: colors.text }]}>{code}</Text>
          <IconSymbol name="chevron.down" size={12} color={colors.textMuted} />
        </PressableScale>
        <TextInput
          ref={input}
          testID="phone-number-input"
          accessibilityLabel="Your phone number"
          autoFocus={active}
          value={value.text}
          onChangeText={(text) => change(editNumber(value, text))}
          placeholder="Your phone number"
          placeholderTextColor={colors.textMuted}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          maxFontSizeMultiplier={1.3}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          style={[styles.box, styles.input, styles.number, { backgroundColor: colors.surfaceRaised, color: colors.text }]}
        />
      </View>
      <FormStatus text={error} />
      {picking ? (
        <CountryPicker
          visible
          withFilter
          withFlag
          withEmoji
          withCallingCode
          renderFlagButton={() => null}
          countryCode={value.country}
          countryCodes={COUNTRIES}
          filterProps={{ keyboardAppearance: isDark ? 'dark' : 'light', autoFocus: true, placeholder: 'Search countries' }}
          theme={isDark ? DARK_THEME : DEFAULT_THEME}
          onClose={() => { setPicking(false); input.current?.focus(); }}
          onSelect={({ cca2 }) => change(changeCountry(value, cca2))}
        />
      ) : null}
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.s2 },
  box: { height: 60, borderRadius: radii.media, paddingHorizontal: space.s4 },
  country: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.s3 },
  flag: { fontSize: 22 },
  input: { flex: 1, minWidth: 0 },
  number: { fontFamily: displayFonts.bold, fontSize: 20 },
});
