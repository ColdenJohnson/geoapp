// components/profile/AchievementsRow.jsx
// One compact row of monochrome badges (accent fill when earned, muted when locked) + "n/13".
// Tapping anywhere opens the catalog sheet.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { achievementSymbol } from '@/components/profile/achievementSymbols';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { getEarnedAchievementIds } from '@/lib/achievements';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const BADGE = 36;

export function useEarnedSet(earnedAchievements, earnedBadgeIds) {
  const ids = Array.isArray(earnedAchievements) ? getEarnedAchievementIds(earnedAchievements) : earnedBadgeIds;
  return new Set(Array.isArray(ids) ? ids : []);
}

export function Badge({ icon, earned, size = BADGE }) {
  const colors = usePalette();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: earned ? colors.accent : colors.chip,
      }}
    >
      <IconSymbol
        name={achievementSymbol(icon)}
        size={size * 0.46}
        color={earned ? colors.accentTextOn : colors.textMuted}
        weight="semibold"
      />
    </View>
  );
}

export default function AchievementsRow({ achievementCatalog, earnedAchievements, earnedBadgeIds, onPress }) {
  const colors = usePalette();
  const earned = useEarnedSet(earnedAchievements, earnedBadgeIds);
  const catalog = Array.isArray(achievementCatalog) ? achievementCatalog : [];
  if (!catalog.length) return null;
  const earnedCount = catalog.filter((badge) => earned.has(badge.id)).length;
  // Earned first so what you have is what you see; the rest scrolls.
  const badges = [...catalog.filter((badge) => earned.has(badge.id)), ...catalog.filter((badge) => !earned.has(badge.id))];

  return (
    <Card radius="group" style={{ paddingVertical: space.s3, flexDirection: 'row', alignItems: 'center' }} testID="achievements-row">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s2, paddingLeft: space.s4, paddingRight: space.s3 }}
        style={{ flex: 1 }}
      >
        {badges.map((badge) => (
          <PressableScale key={badge.id} onPress={onPress} accessibilityLabel={`${badge.label} achievement`}>
            <Badge icon={badge.icon} earned={earned.has(badge.id)} />
          </PressableScale>
        ))}
      </ScrollView>
      <PressableScale onPress={onPress} accessibilityLabel="Open achievements" testID="achievements-open" style={{ paddingRight: space.s4 }}>
        <Text style={[type.meta, { color: colors.textMuted }]}>{earnedCount}/{catalog.length}</Text>
      </PressableScale>
    </Card>
  );
}
