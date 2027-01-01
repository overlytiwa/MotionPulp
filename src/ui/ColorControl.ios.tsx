import { ColorPicker, Host } from '@expo/ui/swift-ui';
import { accessibilityLabel, labelsHidden } from '@expo/ui/swift-ui/modifiers';
import { Pressable, ScrollView, View } from 'react-native';
import type { ColorControlProps } from './ColorControl';
import { colorSwatches } from '@/core/editorColors';
import { useTheme } from '@/state/theme';

export function ColorControl({ color, onChange, allowAlpha }: ColorControlProps) {
  const { dark } = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
      {colorSwatches.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value} accessibilityState={{ checked: color === value }}
        onPress={() => onChange(value)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 23, height: 23, borderRadius: 12, backgroundColor: value, borderWidth: color === value ? 2 : 1, borderColor: color === value ? '#1BAAFF' : '#858891' }} />
      </Pressable>)}
    </ScrollView>
    <Host style={{ width: 46, height: 44 }} colorScheme={dark ? 'dark' : 'light'}>
      <ColorPicker label="Custom color" selection={color} supportsOpacity={allowAlpha ?? false} onSelectionChange={onChange}
        modifiers={[labelsHidden(), accessibilityLabel('Custom color')]} />
    </Host>
  </View>;
}
