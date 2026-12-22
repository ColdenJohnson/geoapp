import { Switch } from 'react-native';

import { ListRow } from '@/components/ui/GroupedList';
import { usePalette } from '@/hooks/usePalette';
import { tap } from '@/lib/haptics';

// A ListRow with a Switch on the right. Use as a direct child of <GroupedList>.
export function PreferenceToggleRow({ label, icon, value, onValueChange, disabled = false, last, testID }) {
  const colors = usePalette();
  return (
    <ListRow
      icon={icon}
      label={label}
      last={last}
      testID={testID}
      right={(
        <Switch
          value={!!value}
          onValueChange={(next) => { tap(); onValueChange?.(next); }}
          disabled={disabled}
          accessibilityLabel={label}
          trackColor={{ false: colors.chip, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      )}
    />
  );
}
