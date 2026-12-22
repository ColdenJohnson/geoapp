import { ActivityIndicator, FlatList, Modal, Pressable, Text, View } from 'react-native';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Contacts already on SideQuest, all preselected; tap to toggle, then add.
export default function ContactsSheet({ flow, onInvite }) {
  const colors = usePalette();
  const { sheetVisible, matches, selection, selectedCount, loading, toggle, sendSelected, dismiss } = flow;

  return (
    <Modal visible={sheetVisible} animationType="slide" transparent onRequestClose={dismiss}>
      <Pressable style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }} onPress={dismiss}>
        <Pressable
          onPress={() => {}}
          testID="contacts-overlay"
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radii.card,
            borderTopRightRadius: radii.card,
            paddingHorizontal: space.s4,
            paddingTop: space.s2,
            paddingBottom: space.s8,
            maxHeight: '80%',
          }}
        >
          <View
            style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.chip, alignSelf: 'center', marginBottom: space.s4 }}
          />
          <Text style={[type.displayM, { color: colors.text, marginBottom: space.s2, paddingHorizontal: space.s1 }]}>
            From contacts
          </Text>
          {loading ? (
            <ActivityIndicator style={{ paddingVertical: space.s8 }} color={colors.textMuted} />
          ) : !matches.length ? (
            <View style={{ alignItems: 'center', paddingVertical: space.s8, gap: space.s2 }}>
              <IconSymbol name="person.crop.circle.badge.questionmark" size={34} color={colors.textMuted} />
              <Text style={[type.body, { color: colors.textMuted }]}>No one here yet. Invite them.</Text>
            </View>
          ) : (
            <FlatList
              data={matches}
              keyExtractor={(item) => item.uid}
              style={{ flexGrow: 0 }}
              renderItem={({ item }) => {
                const on = !!selection[item.uid];
                return (
                  <PressableScale
                    onPress={() => toggle(item.uid)}
                    scaleTo={0.98}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    testID={`contact-match-${item.uid}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s2, paddingHorizontal: space.s1 }}
                  >
                    <Avatar user={item} size={44} />
                    <Text style={[type.bodyStrong, { color: colors.text, flex: 1 }]} numberOfLines={1}>{userLabel(item)}</Text>
                    <IconSymbol
                      name={on ? 'checkmark.circle.fill' : 'circle'}
                      size={26}
                      color={on ? colors.accent : colors.textMuted}
                    />
                  </PressableScale>
                );
              }}
            />
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2, marginTop: space.s4 }}>
            <IconButton name="square.and.arrow.up" size="lg" onPress={onInvite} accessibilityLabel="Invite friends" />
            <PillButton
              label={selectedCount ? `Add ${selectedCount}` : 'Add'}
              onPress={sendSelected}
              disabled={!selectedCount}
              style={{ flex: 1 }}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
