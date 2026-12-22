// components/activity/ActivitySummary.jsx
// The latest few activity items on your profile, compact, with "See all". Fetches its own first page
// (re-checked when `refreshKey` changes, e.g. on tab focus, but only refetched when the cached copy is older
// than SUMMARY_TTL_MS, `unread` is lit, or invalidateActivitySummary() ran on pull to refresh). Renders nothing when empty.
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
const SUMMARY_TTL_MS = 60000;

// Last result, so returning to the profile shows it instantly without another request.
let cached = { items: [], at: 0 };

export function invalidateActivitySummary() {
  cached = { ...cached, at: 0 };
}

export default function ActivitySummary({ refreshKey = 0, unread = false }) {
  const router = useRouter();
  const colors = usePalette();
  const [items, setItems] = useState(cached.items);

  useEffect(() => {
    let cancelled = false;
    if (!unread && Date.now() - cached.at < SUMMARY_TTL_MS) return undefined;
    fetchActivity()
      .then((page) => {
        cached = { items: page.items.slice(0, SUMMARY_COUNT), at: Date.now() };
        if (!cancelled) setItems(cached.items);
      })
      .catch((error) => console.warn('Failed to load activity summary', error));
    return () => {
      cancelled = true;
    };
  }, [refreshKey, unread]);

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
