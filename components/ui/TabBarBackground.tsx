// Legacy shim: screens written for the old tab bar call useBottomTabOverflow() (height above the safe-area
// inset). The v2 floating bar reports the same thing. New code: useTabBarInset() from tabBarMetrics.
import { TAB_BAR_OVERFLOW } from '@/components/ui/tabBarMetrics';

export default undefined;

export function useBottomTabOverflow() {
  return TAB_BAR_OVERFLOW;
}
