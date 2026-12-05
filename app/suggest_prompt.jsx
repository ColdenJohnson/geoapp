import { useCallback, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';

import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { suggestDailyPrompt } from '@/lib/api';
import { goBackOrHome } from '@/lib/navigation';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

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
      setSent(true);
    } else {
      setError(result.error);
    }
  }, [trimmed, sending]);

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.container}>
          <Pressable onPress={() => goBackOrHome(router)} style={styles.iconButton} accessibilityLabel="Back">
            <MaterialIcons name="arrow-back" size={22} color={colors.text} />
          </Pressable>

          {sent ? (
            <View style={styles.centered}>
              <MaterialIcons name="check-circle" size={44} color={colors.success} />
              <Text style={styles.title}>Thanks!</Text>
              <Text style={styles.body}>We'll review your challenge. If it's picked, it'll show up as a daily challenge.</Text>
              <CTAButton title="Done" onPress={() => goBackOrHome(router)} style={styles.doneButton} />
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.title}>Suggest a challenge</Text>
              <Text style={styles.body}>What should the next daily challenge be?{'\n'}Style points if it's clever.</Text>
              <TextInput
                style={styles.input}
                placeholder="Something in its natural habitat"
                // 'B3' = 70% alpha on the 6-digit hex textMuted, so the example reads as a hint.
                placeholderTextColor={`${colors.textMuted}B3`}
                selectionColor={colors.primary}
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
              <CTAButton title="Send suggestion" onPress={handleSubmit} loading={sending} disabled={!trimmed} />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    flex: { flex: 1 },
    container: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
    iconButton: {
      width: 44, height: 44, borderRadius: 16,
      borderWidth: 1, borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center', justifyContent: 'center',
    },
    form: { gap: spacing.sm, marginTop: spacing.xl },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingBottom: spacing['4xl'] },
    title: { ...textStyles.heading, color: colors.text },
    body: { ...textStyles.body, color: colors.textMuted },
    input: {
      ...textStyles.input,
      color: colors.text,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      marginTop: spacing.sm,
    },
    counter: { ...textStyles.bodySmall, color: colors.textMuted, alignSelf: 'flex-end' },
    error: { ...textStyles.bodySmallStrong, color: colors.danger || colors.text },
    doneButton: { minWidth: 160, marginTop: spacing.md },
  });
}
