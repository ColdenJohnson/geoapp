// One contact to invite. Rows are plain and memoized: the list can hold thousands.
import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Contacts from 'expo-contacts';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { getFixtureContacts } from '@/lib/onboarding/permissions';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const SETTLE_MS = 180; // rows that fly past don't load a photo
const AVATAR = 44;
export const ROW_HEIGHT = 64;

// Contact photos load one by one as rows come to rest: loading them with the list would write every one of them to disk.
const photos = new Map();
export function useContactPhoto(id) {
  const [photo, setPhoto] = useState(() => photos.get(id));
  useEffect(() => {
    if (!id) return undefined;
    if (photos.has(id)) { setPhoto(photos.get(id)); return undefined; }
    let cancelled = false;
    const timer = globalThis.setTimeout(async () => {
      if (await getFixtureContacts()) return; // made-up people have no photo, and asking would show the real iOS prompt
      const contact = await Contacts.getContactByIdAsync(id, [Contacts.Fields.Image]).catch(() => null);
      photos.set(id, contact?.image?.uri || null);
      if (!cancelled) setPhoto(photos.get(id));
    }, SETTLE_MS);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [id]);
  return photo;
}

// state: undefined | 'sent' | 'opened'
function ContactRow({ contact, state, onPress }) {
  const colors = usePalette();
  const photo = useContactPhoto(contact.id);
  return (
    <PressableScale
      onPress={() => onPress(contact)}
      disabled={state === 'sent'}
      haptic="tap"
      scaleTo={0.98}
      accessibilityLabel={state === 'sent' ? `${contact.name}, invited` : `Invite ${contact.name}`}
      testID={`contact-${contact.id}`}
      style={styles.row}
    >
      <View style={[styles.avatar, { backgroundColor: colors.chip }]}>
        <Text allowFontScaling={false} style={[type.title, { color: colors.text }]}>{contact.name.charAt(0).toUpperCase()}</Text>
        {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      </View>
      <View style={styles.text}>
        <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>{contact.name}</Text>
        <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{contact.phones[0].number}</Text>
      </View>
      {state ? <IconSymbol name="checkmark.circle.fill" size={26} color={state === 'sent' ? colors.accent : colors.textMuted} /> : (
        <View style={[styles.pill, { backgroundColor: colors.chip }]}>
          <Text allowFontScaling={false} style={[type.label, { color: colors.text }]}>Invite</Text>
        </View>
      )}
    </PressableScale>
  );
}

export default memo(ContactRow);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: ROW_HEIGHT },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  pill: { height: 34, borderRadius: 17, paddingHorizontal: space.s4, justifyContent: 'center' },
});
