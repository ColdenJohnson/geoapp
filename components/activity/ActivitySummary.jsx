// components/activity/ActivitySummary.jsx
// The latest few activity items on your profile, compact, with "See all". Fetches its own first page
// (refetched when `refreshKey` changes, e.g. on tab focus / pull to refresh). Renders nothing when empty.
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import ActivityRow from '@/components/activity/ActivityRow';
import { openActivityItem } from '@/components/activity/openActivityItem';
import { SectionLabel } from '@/components/profile/ProfilePhotos';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { fetchActivity } from '@/lib/activity';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const SUMMARY_COUNT = 3;

export default function ActivitySummary({ refreshKey = 0 }) {
  const router = useRouter();
  const colors = usePalette();
  const [items, setItems] = useState([]);

  useEffect(() => {
    let cancelled = false;
    fetchActivity()
      .then((page) => {
        if (!cancelled) setItems(page.items.slice(0, SUMMARY_COUNT));
      })
      .catch((error) => console.warn('Failed to load activity summary', error));
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (!items.length) return null;

  return (
    <View testID="activity-summary">
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <SectionLabel>Activity</SectionLabel>
        <PressableScale onPress={() => router.push('/activity')} accessibilityLabel="See all activity" testID="activity-see-all">
          <Text style={[type.label, { color: colors.textMuted }]}>See all</Text>
        </PressableScale>
      </View>
      <Card radius="group">
        {items.map((item, index) => (
          <View key={item.id}>
            <ActivityRow compact showActions={false} item={item} onPress={() => openActivityItem(router, item)} />
            {index < items.length - 1 ? (
              <View style={{ height: 1, backgroundColor: colors.divider, marginLeft: space.s4 + 40 + space.s3 }} />
            ) : null}
          </View>
        ))}
      </Card>
    </View>
  );
}
