import { useRef } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, Text, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import PrimerCard from '@/components/onboarding/PrimerCard';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// The explainer, then the contacts already on SideQuest: all preselected, tap to toggle, then add.
// One modal for both: iOS doesn't open a second one while the first is closing.
export default function ContactsSheet({ flow, onInvite }) {
  const colors = usePalette();
  const { consentVisible, sheetVisible, accept, matches, selection, selectedCount, loading, toggle, sendSelected, dismiss } = flow;

  const sheet = (
    <Pressable style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }} onPress={dismiss}>
      <Animated.View entering={SlideInDown.duration(280)} style={{ maxHeight: '80%' }}>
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
            flexShrink: 1,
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
      </Animated.View>
    </Pressable>
  );
  const showsSheet = useRef(false); // stays the same while the modal fades out
  if (sheetVisible) showsSheet.current = true;
  else if (consentVisible) showsSheet.current = false;

  return (
    <Modal visible={consentVisible || sheetVisible} animationType="fade" transparent onRequestClose={dismiss}>
      {showsSheet.current ? sheet : (
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: space.s5, backgroundColor: colors.scrim }} testID="contacts-consent-overlay">
          <PrimerCard
            title="Find friends from contacts"
            body="We’ll match your contacts and tell you when someone joins. Phone numbers are stored hashed; names stay on your phone."
            quietLabel="Not now"
            loudLabel="Continue"
            onQuiet={dismiss}
            onLoud={accept}
          />
        </View>
      )}
    </Modal>
  );
}
