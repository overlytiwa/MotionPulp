import type { ReactElement } from 'react';
import { useWindowDimensions } from 'react-native';
import { Host, ModalBottomSheet, RNHostView } from '@expo/ui/jetpack-compose';
import { useTheme } from '@/state/theme';
import { usePalette } from './primitives';

export type NativePanelProps = { visible: boolean; onDismiss: () => void; children: ReactElement; fraction?: number };

export function NativePanel({ visible, onDismiss, children }: NativePanelProps) {
  const { width } = useWindowDimensions();
  const { dark } = useTheme(), c = usePalette();
  if (!visible) return null;
  return <Host style={{ position: 'absolute', top: 0, bottom: 0, width }} pointerEvents="none"
    seedColor="#1BAAFF" colorScheme={dark ? 'dark' : 'light'} colorOverrides={{ primary: c.blue, surface: c.panel, onSurface: c.text }}>
    <ModalBottomSheet onDismissRequest={onDismiss} skipPartiallyExpanded containerColor={c.panel} contentColor={c.text}>
      <RNHostView matchContents={{ vertical: true }}>{children}</RNHostView>
    </ModalBottomSheet>
  </Host>;
}
