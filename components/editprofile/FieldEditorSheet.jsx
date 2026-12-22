import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';

import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Small focused editor for one profile field: a bottom sheet with a single input and an accent Save pill.
//   onSave(draft) -> Promise<string | undefined>: resolve with an error message to keep the sheet open, or nothing on success.
//   validate(draft) -> string | null: inline message that disables Save (shown in danger color).
export default function FieldEditorSheet({
  visible,
  title,
  initialValue,
  placeholder,
  maxLength,
  multiline = false,
  prefix,
  autoCapitalize = 'sentences',
  validate,
  onSave,
  onClose,
}) {
  const colors = usePalette();
  const [draft, setDraft] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState(null);

  useEffect(() => {
    if (visible) {
      setDraft(initialValue);
      setServerError(null);
    }
  }, [visible, initialValue]);

  const changed = draft !== initialValue;
  const validationMessage = changed ? validate?.(draft) ?? null : null;
  const message = validationMessage || serverError;

  const save = async () => {
    if (saving || !changed || validationMessage) return;
    setSaving(true);
    const error = await onSave(draft);
    setSaving(false);
    if (error) setServerError(error);
    else onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }} onPress={onClose}>
          <Pressable
            onPress={() => {}}
            testID="field-editor-sheet"
            style={{
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.card,
              borderTopRightRadius: radii.card,
              paddingHorizontal: space.s5,
              paddingTop: space.s2,
              paddingBottom: space.s8,
            }}
          >
            <View
              style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.chip, alignSelf: 'center', marginBottom: space.s4 }}
            />
            <Text style={[type.displayM, { color: colors.text, marginBottom: space.s4 }]}>{title}</Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: multiline ? 'flex-start' : 'center',
                backgroundColor: colors.canvas,
                borderRadius: radii.media,
                paddingHorizontal: space.s4,
                minHeight: multiline ? 96 : 52,
                paddingVertical: multiline ? space.s3 : 0,
              }}
            >
              {prefix ? <Text style={[type.body, { color: colors.textMuted }]}>{prefix}</Text> : null}
              <TextInput
                testID="field-editor-input"
                value={draft}
                onChangeText={(value) => {
                  setDraft(maxLength ? value.slice(0, maxLength) : value);
                  if (serverError) setServerError(null);
                }}
                placeholder={placeholder}
                placeholderTextColor={colors.textMuted}
                autoFocus
                autoCapitalize={autoCapitalize}
                autoCorrect={autoCapitalize !== 'none'}
                multiline={multiline}
                maxLength={maxLength}
                selectionColor={colors.accent}
                cursorColor={colors.text}
                returnKeyType={multiline ? 'default' : 'done'}
                onSubmitEditing={multiline ? undefined : save}
                style={[type.body, { flex: 1, color: colors.text, paddingVertical: 0, minHeight: multiline ? 72 : undefined, textAlignVertical: 'top' }]}
              />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.s2, minHeight: 18 }}>
              <Text style={[type.meta, { color: colors.danger, flex: 1 }]}>{message || ''}</Text>
              {maxLength ? <Text style={[type.meta, { color: colors.textMuted }]}>{`${draft.length}/${maxLength}`}</Text> : null}
            </View>
            <PillButton
              label="Save"
              onPress={save}
              loading={saving}
              disabled={!changed || !!validationMessage}
              style={{ marginTop: space.s3 }}
            />
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
