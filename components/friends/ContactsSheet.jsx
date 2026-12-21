import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// Contacts already on SideQuest, all preselected; tap to toggle, then add.
export default function ContactsSheet({ flow, onInvite }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { sheetVisible, matches, selection, selectedCount, loading, toggle, sendSelected, dismiss } = flow;

  return (
    <Modal visible={sheetVisible} animationType="slide" transparent onRequestClose={dismiss}>
      <Pressable style={styles.overlay} onPress={dismiss}>
        <Pressable style={styles.sheet} onPress={() => {}} testID="contacts-overlay">
          <View style={styles.dragHandle} />
          <View style={styles.titleRow}>
            <MaterialIcons name="contacts" size={18} color={colors.primary} />
            <Text style={styles.title}>From contacts</Text>
          </View>
          {loading ? (
            <ActivityIndicator style={styles.center} color={colors.textMuted} />
          ) : !matches.length ? (
            <View style={styles.center}>
              <MaterialIcons name="person-search" size={30} color={colors.textMuted} />
            </View>
          ) : (
            <FlatList
              data={matches}
              keyExtractor={(item) => item.uid}
              style={styles.list}
              renderItem={({ item }) => {
                const on = !!selection[item.uid];
                return (
                  <Pressable
                    onPress={() => toggle(item.uid)}
                    style={styles.row}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    testID={`contact-match-${item.uid}`}
                  >
                    <Avatar user={item} size={40} />
                    <Text style={styles.name} numberOfLines={1}>{userLabel(item)}</Text>
                    <MaterialIcons
                      name={on ? 'check-circle' : 'radio-button-unchecked'}
                      size={24}
                      color={on ? colors.primary : colors.border}
                    />
                  </Pressable>
                );
              }}
            />
          )}
          <View style={styles.footer}>
            <Pressable onPress={onInvite} style={styles.invite} hitSlop={6} accessibilityLabel="Invite friends">
              <MaterialIcons name="ios-share" size={20} color={colors.text} />
            </Pressable>
            <CTAButton
              title={selectedCount ? `Add ${selectedCount}` : 'Add'}
              variant="filled"
              onPress={sendSelected}
              disabled={!selectedCount}
              style={styles.add}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radii.lg,
      borderTopRightRadius: radii.lg,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing['2xl'],
      maxHeight: '80%',
    },
    dragHandle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: spacing.sm,
    },
    title: {
      ...textStyles.bodyStrong,
      color: colors.text,
    },
    center: {
      alignItems: 'center',
      paddingVertical: spacing['2xl'],
    },
    list: { flexGrow: 0 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: 8,
    },
    name: {
      ...textStyles.bodySmallBold,
      fontSize: 15,
      color: colors.text,
      flex: 1,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    invite: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
    },
    add: { flex: 1 },
  });
}
