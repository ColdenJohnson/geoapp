// Suggested people as tiles, with "Select all" above. Few people get big tiles, so one friend looks like a find, not a leftover.
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import PersonTile from '@/components/onboarding/friends/PersonTile';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const GAP = space.s3;
const MAX_WIDTH = 520;
const LARGE_TEXT = 1.3;

export default function PeopleGrid({ people, selected, onToggle, onSelectAll, columns: most = 3 }) {
  const colors = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const columns = Math.min(fontScale > LARGE_TEXT ? 2 : most, Math.max(2, people.length));
  const inner = Math.min(width, MAX_WIDTH) - space.s6 * 2;
  const tile = Math.floor((inner - GAP * (columns - 1)) / columns);
  const allSelected = people.every((person) => selected.has(person.uid));

  return (
    <View style={styles.wrap}>
      {people.length > 1 ? (
        <PressableScale
          onPress={() => onSelectAll(!allSelected)}
          hitSlop={8}
          testID="select-all"
          style={[styles.all, { backgroundColor: colors.chip }]}
        >
          <Text style={[type.label, { color: colors.text }]}>{allSelected ? 'Deselect all' : 'Select all'}</Text>
        </PressableScale>
      ) : null}
      <View style={[styles.grid, people.length < columns && styles.few]}>
        {people.map((person, index) => (
          <PersonTile key={person.uid} person={person} index={index} width={tile} selected={selected.has(person.uid)} onToggle={onToggle} />
        ))}
      </View>
    </View>
  );
}

// While the people load: the same tiles, empty.
export function GridSkeleton() {
  const colors = usePalette();
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, MAX_WIDTH) - space.s6 * 2 - GAP * 2) / 3);
  return (
    <View style={styles.grid} testID="people-loading" accessible accessibilityLabel="Loading people">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ width: tile, gap: space.s2, opacity: 1 - i * 0.12 }}>
          <View style={{ width: tile, height: tile, borderRadius: radii.media, backgroundColor: colors.surface }} />
          <View style={{ width: tile * 0.6, height: 12, borderRadius: 6, alignSelf: 'center', backgroundColor: colors.surface }} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4 },
  all: { alignSelf: 'flex-end', borderRadius: radii.full, paddingHorizontal: space.s4, paddingVertical: space.s2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: space.s5 },
  few: { justifyContent: 'center' },
});
