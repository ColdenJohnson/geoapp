// components/profile/ProfileHeader.jsx
// Frenzy-style header shared by the own profile and other users' profiles: big avatar, round action
// buttons on the right, big display-font name, @handle, bio and 2-3 small stats.
import React from 'react';
import { Text, View } from 'react-native';

import Avatar, { userLabel } from '@/components/friends/Avatar';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const AVATAR = 96;
// New accounts are created with this placeholder bio; it reads as empty.
const DEFAULT_BIO = 'empty bio';

const count = (value) => (Number.isFinite(value) ? Math.max(0, value) : 0);

// photos · friends · streak. `stats` is /user_stats (own or public); public profiles fall back to the profile doc.
export function buildProfileStats({ stats, profile }) {
  return [
    { key: 'photos', value: count(stats?.photo_count ?? profile?.photo_count), label: 'photos' },
    { key: 'friends', value: count(stats?.friend_count), label: 'friends' },
    { key: 'streak', value: count(stats?.current_streak), icon: 'flame.fill', label: 'day streak' },
  ];
}

export default function ProfileHeader({ profile, stats = [], actions = null, onPressAvatar = null }) {
  const colors = usePalette();
  const trimmedBio = typeof profile?.bio === 'string' ? profile.bio.trim() : '';
  const bio = trimmedBio === DEFAULT_BIO ? '' : trimmedBio;
  const avatar = <Avatar user={profile} size={AVATAR} />;

  return (
    <View style={{ paddingTop: space.s2 }} testID="profile-header">
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        {onPressAvatar ? (
          <PressableScale onPress={onPressAvatar} accessibilityLabel="Edit profile photo" scaleTo={0.97}>{avatar}</PressableScale>
        ) : avatar}
        {actions ? <View style={{ flexDirection: 'row', gap: space.s2 }}>{actions}</View> : null}
      </View>
      <Text style={[type.displayXL, { color: colors.text, marginTop: space.s4 }]} numberOfLines={2}>
        {profile ? userLabel(profile) : ' '}
      </Text>
      {profile?.handle ? (
        <Text style={[type.bodyStrong, { color: colors.textMuted, marginTop: 2 }]}>@{profile.handle}</Text>
      ) : null}
      {bio ? <Text style={[type.body, { color: colors.text, marginTop: space.s3 }]}>{bio}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s5, marginTop: space.s4 }}>
        {stats.map((stat) => (
          <View
            key={stat.key}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
            accessibilityLabel={`${stat.value} ${stat.label}`}
          >
            {stat.icon ? <IconSymbol name={stat.icon} size={14} color={colors.textMuted} /> : null}
            <Text style={[type.bodyStrong, { color: colors.text }]}>{stat.value}</Text>
            {stat.icon ? null : <Text style={[type.meta, { color: colors.textMuted }]}>{stat.label}</Text>}
          </View>
        ))}
      </View>
    </View>
  );
}
