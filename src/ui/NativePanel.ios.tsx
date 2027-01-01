import { BottomSheet, Group, Host, RNHostView } from '@expo/ui/swift-ui';
import { presentationCornerRadius, presentationDetents, presentationDragIndicator } from '@expo/ui/swift-ui/modifiers';
import { useWindowDimensions } from 'react-native';
import { useTheme } from '@/state/theme';
import type { NativePanelProps } from './NativePanel';

export function NativePanel({ visible, onDismiss, children, fraction = .60 }: NativePanelProps) {
  const { width } = useWindowDimensions();
  const { dark } = useTheme();
  return <Host style={{ position: 'absolute', top: 0, bottom: 0, width }} pointerEvents="none"
    colorScheme={dark ? 'dark' : 'light'} seedColor="#1BAAFF">
    <BottomSheet isPresented={visible} onIsPresentedChange={presented => { if (!presented) onDismiss(); }}>
      <Group modifiers={[presentationDetents([{ fraction }, 'large']), presentationDragIndicator('visible'), presentationCornerRadius(29)]}>
        <RNHostView>{children}</RNHostView>
      </Group>
    </BottomSheet>
  </Host>;
}
