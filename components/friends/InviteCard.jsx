// Friends hub: your invite code (copy, share), the emojis you unlock when friends join with it, what's new, and the way
// to type in someone else's code. Without unlocks from the server it is just the codes.
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';

import Card from '@/components/ui/Card';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { showGlobalToast } from '@/lib/globalToast';
import { getMyInvite } from '@/lib/onboarding/api';
import { useReactionUnlocks } from '@/lib/reactionUnlocks';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const codeKey = (uid) => `my_invite_code_v1:${uid}`; // it never changes, so it also shows offline

// `news`: what was new when the hub opened, { emojis, joined }.
export default function InviteCard({ uid, news, onShare, onEnterCode, style }) {
  const colors = usePalette();
  const unlocks = useReactionUnlocks();
  const [code, setCode] = useState(null);

  const loadCode = useCallback(async () => {
    const result = await getMyInvite();
    if (!result.ok || !result.data?.code) return null;
    setCode(result.data.code);
    AsyncStorage.setItem(codeKey(uid), result.data.code).catch(() => {});
    return result.data.code;
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    AsyncStorage.getItem(codeKey(uid)).then((saved) => { if (saved) setCode((current) => current || saved); }).catch(() => {});
    loadCode();
  }, [loadCode, uid]);

  const copy = async () => {
    const value = code || await loadCode();
    if (value) await Clipboard.setStringAsync(value);
    showGlobalToast(value ? 'Code copied' : 'No connection. Try again.');
  };

  const tiers = (unlocks?.items || []).filter((item) => item.kind === 'invite').sort((a, b) => a.threshold - b.threshold);
  const joined = unlocks?.invitesJoined || 0;
  const next = tiers.find((tier) => !tier.unlocked);
  const progress = next
    ? `${joined} joined · ${next.threshold - joined} more for ${next.emoji}`
    : `${joined} joined · all unlocked`;
  const newEmojis = news?.emojis || [];
  const newsText = newEmojis.length
    ? `New reaction${newEmojis.length > 1 ? 's' : ''} unlocked: ${newEmojis.join(' ')}`
    : news?.joined ? `${news.joined === 1 ? 'A friend' : `${news.joined} friends`} joined from your invite` : null;

  return (
    <Card padded style={[styles.card, style]} testID="invite-card">
      {newsText ? (
        <View style={[styles.news, { backgroundColor: colors.surfaceRaised }]} testID="invite-news">
          <View style={[styles.newsDot, { backgroundColor: colors.accent }]} />
          <Text style={[type.label, styles.fill, { color: colors.text }]}>{newsText}</Text>
        </View>
      ) : null}

      {tiers.length ? (
        <>
          <Text style={[type.title, { color: colors.text }]}>Invite friends, unlock emojis</Text>
          <View style={styles.tiers}>
            {tiers.map((tier) => (
              <View
                key={tier.id}
                accessible
                accessibilityLabel={`${tier.emoji}, ${tier.threshold} ${tier.threshold === 1 ? 'friend' : 'friends'}, ${tier.unlocked ? 'unlocked' : 'locked'}`}
                style={styles.tier}
                testID={`invite-tier-${tier.threshold}`}
              >
                <View style={[styles.tierEmoji, { backgroundColor: colors.surfaceRaised, borderColor: tier.unlocked ? colors.accent : 'transparent' }]}>
                  <Text allowFontScaling={false} style={[styles.emoji, !tier.unlocked && styles.lockedEmoji]}>{tier.emoji}</Text>
                </View>
                <Text style={[type.meta, { color: tier.unlocked ? colors.text : colors.textMuted }]}>
                  {tier.threshold === 1 ? '1 friend' : `${tier.threshold} friends`}
                </Text>
              </View>
            ))}
          </View>
          <Text style={[type.meta, { color: colors.textMuted }]} testID="invite-progress">{progress}</Text>
        </>
      ) : null}

      <View style={[styles.codeRow, { backgroundColor: colors.surfaceRaised }]}>
        <PressableScale onPress={copy} scaleTo={0.98} accessibilityLabel={`Your invite code${code ? `, ${code}` : ''}. Copy`} style={styles.fill} testID="invite-code">
          <Text style={[type.meta, { color: colors.textMuted }]}>Your invite code</Text>
          <Text style={[styles.code, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>{code || '·······'}</Text>
        </PressableScale>
        <IconButton name="doc.on.doc" onPress={copy} accessibilityLabel="Copy code" testID="invite-code-copy" />
        <PillButton label="Share" size="sm" onPress={onShare} style={styles.share} testID="invite-share" />
      </View>

      <PillButton label="Enter a friend’s code" size="sm" variant="ghost" onPress={onEnterCode} style={styles.enter} testID="hub-invite-code" />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3, paddingBottom: space.s2 },
  fill: { flex: 1 },
  news: { flexDirection: 'row', alignItems: 'center', gap: space.s2, borderRadius: radii.media, paddingHorizontal: space.s3, paddingVertical: space.s3 },
  newsDot: { width: 9, height: 9, borderRadius: 5 },
  tiers: { flexDirection: 'row', justifyContent: 'space-between' },
  tier: { alignItems: 'center', gap: space.s1, minWidth: 64 },
  tierEmoji: { width: 52, height: 52, borderRadius: radii.full, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 26 },
  lockedEmoji: { opacity: 0.4 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s2, borderRadius: radii.media, paddingLeft: space.s4, paddingRight: space.s3, paddingVertical: space.s3 },
  code: { fontFamily: displayFonts.black, fontSize: 24, lineHeight: 30, letterSpacing: 2 },
  share: { height: 44, borderRadius: 22 },
  enter: { alignSelf: 'center' },
});
