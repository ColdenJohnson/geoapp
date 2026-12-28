import { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { success as hapticSuccess } from '@/lib/haptics';
import { usePalette } from '@/hooks/usePalette';
import { suggestDailyPrompt } from '@/lib/api';
import { goBackOrHome } from '@/lib/navigation';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Must match SUGGESTION_MAX_LEN in geoapp_backend/server.js.
const MAX_LEN = 100;

// Standalone so any entry point can link here: the empty Daily tab today, contest winners later.
export default function SuggestPromptScreen() {
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const trimmed = prompt.trim();

  const handleSubmit = useCallback(async () => {
    if (!trimmed || sending) return;
    setSending(true);
    setError('');
    const result = await suggestDailyPrompt(trimmed);
    setSending(false);
    if (result.success) {
      hapticSuccess();
      setSent(true);
    } else {
      setError(result.error);
    }
  }, [trimmed, sending]);

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader back safeArea />

      {sent ? (
        <View style={styles.centered}>
          <IconSymbol name="checkmark.circle.fill" size={44} color={colors.success} />
          <Text style={styles.title}>Thanks!</Text>
          <Text style={[styles.body, { textAlign: 'center' }]}>We'll review it. If it's picked, it becomes a daily challenge.</Text>
          <PillButton label="Done" onPress={() => goBackOrHome(router)} style={styles.doneButton} />
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.title}>Suggest a challenge</Text>
          <Text style={styles.body}>What should the next daily challenge be?</Text>
          <TextInput
            style={styles.input}
            placeholder="Something in its natural habitat"
            // 'B3' = 70% alpha on the 6-digit hex textMuted, so the example reads as a hint.
            placeholderTextColor={`${colors.textMuted}B3`}
            selectionColor={colors.accent}
            cursorColor={colors.text}
            value={prompt}
            onChangeText={(text) => {
              setPrompt(text);
              if (error) setError('');
            }}
            maxLength={MAX_LEN}
            autoFocus
            returnKeyType="send"
            onSubmitEditing={handleSubmit}
            accessibilityLabel="Challenge suggestion"
          />
          <Text style={styles.counter}>{prompt.length}/{MAX_LEN}</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PillButton label="Send" onPress={handleSubmit} loading={sending} disabled={!trimmed} haptic={null} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.canvas },
    form: { gap: space.s2, paddingHorizontal: space.s5, marginTop: space.s2 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s3, paddingHorizontal: space.s8, paddingBottom: space.s16 },
    title: { ...type.displayL, color: colors.text },
    body: { ...type.body, color: colors.textMuted },
    input: {
      ...type.bodyStrong,
      color: colors.text,
      backgroundColor: colors.surface,
      borderRadius: radii.group,
      paddingHorizontal: space.s4,
      height: 56,
      marginTop: space.s2,
    },
    counter: { ...type.meta, color: colors.textMuted, alignSelf: 'flex-end' },
    error: { ...type.meta, color: colors.danger },
    doneButton: { minWidth: 160, marginTop: space.s2 },
  });
}
