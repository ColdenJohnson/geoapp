import { Modal, SafeAreaView, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Full-screen pre-permission explainer: icon, title, one short line, Continue / Not now.
// `icon` is a MaterialIcons name (friends_tab passes one too).
export default function ConsentModal({ visible, icon, title, body, primaryLabel, onPrimary, onSkip, loading, testID }) {
  const colors = usePalette();
  return (
    <Modal visible={visible} transparent={false} animationType="fade" onRequestClose={onSkip}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View
          testID={testID}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s8 }}
        >
          <View
            style={{
              width: 96,
              height: 96,
              borderRadius: radii.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surface,
              marginBottom: space.s6,
            }}
          >
            <MaterialIcons name={icon} size={42} color={colors.text} />
          </View>
          <Text style={[type.displayM, { color: colors.text, textAlign: 'center' }]}>{title}</Text>
          <Text style={[type.body, { color: colors.textMuted, textAlign: 'center', marginTop: space.s2 }]}>{body}</Text>
        </View>
        <View style={{ paddingHorizontal: space.s5, paddingBottom: space.s5, gap: space.s2 }}>
          <PillButton label={primaryLabel} onPress={onPrimary} loading={loading} disabled={loading} />
          <PillButton label="Not now" variant="ghost" onPress={onSkip} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
