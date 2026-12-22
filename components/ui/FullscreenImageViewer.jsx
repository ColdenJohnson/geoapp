import { Modal, Pressable, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import IconButton from '@/components/ui/IconButton';
import { space } from '@/theme/tokens';

// Edge-to-edge photo on black; tap anywhere or the round close button to dismiss.
export function FullscreenImageViewer({ visible, imageUrl, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Image
          source={imageUrl ? { uri: imageUrl } : undefined}
          style={styles.image}
          contentFit="contain"
          cachePolicy="memory-disk"
        />
        <IconButton
          name="xmark"
          onPress={onClose}
          accessibilityLabel="Close"
          style={[styles.close, { top: insets.top + space.s2 }]}
        />
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#000000', // always black behind a photo, in both modes
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  close: {
    position: 'absolute',
    right: space.s4,
  },
});
