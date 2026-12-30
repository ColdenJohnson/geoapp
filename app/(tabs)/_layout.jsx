import { Tabs } from 'expo-router';
import React, { useContext, useSyncExternalStore } from 'react';

import FloatingTabBar from '@/components/ui/FloatingTabBar';
import { AuthContext } from '@/hooks/AuthContext';
import { useActivityUnreadSync } from '@/lib/activity';
import { useDailyPromptSync, useQuestsTabDot } from '@/lib/dailyPrompt';
import { useHasUnlockNews, useReactionUnlocksSync } from '@/lib/reactionUnlocks';
import { useProfileUnread } from '@/lib/tabBadges';
import { hasNewDailyVotes, subscribeVoteWallet } from '@/lib/voteWallet';

export const unstable_settings = {
  initialRouteName: 'active_challenges',
};

// Floating pill tab bar + separate camera button live in components/ui/FloatingTabBar.jsx.
// Tabs here only declare the routes and titles (titles double as accessibility labels).
function ShellTabBar(props) {
  const { hasUnseenFriendActivity, user } = useContext(AuthContext);
  const profileUnread = useProfileUnread();
  const newDailyVotes = useSyncExternalStore(subscribeVoteWallet, hasNewDailyVotes);
  const newDaily = useQuestsTabDot();
  const hasUnlockNews = useHasUnlockNews();
  useActivityUnreadSync();
  useReactionUnlocksSync(user?.uid);
  useDailyPromptSync(user?.uid);
  return (
    <FloatingTabBar
      {...props}
      badges={{
        active_challenges: newDaily && 'sticky',
        friends_tab: Boolean(hasUnseenFriendActivity) || hasUnlockNews,
        profile: profileUnread,
        vote: newDailyVotes,
      }}
    />
  );
}

export default function TabLayout() {
  return (
    <Tabs
      initialRouteName="active_challenges"
      tabBar={(props) => <ShellTabBar {...props} />}
      screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="active_challenges" options={{ title: 'Quests' }} />
      <Tabs.Screen name="vote" options={{ title: 'Vote' }} />
      <Tabs.Screen name="friends_tab" options={{ title: 'Friends' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      <Tabs.Screen name="quick_capture" options={{ title: 'Photo', tabBarAccessibilityLabel: 'Quick capture' }} />
    </Tabs>
  );
}
