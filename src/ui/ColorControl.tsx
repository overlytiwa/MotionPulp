import { Pressable, ScrollView, View } from 'react-native';
import { colorSwatches } from '@/core/editorColors';

export type ColorControlProps = { color: string; onChange: (color: string) => void; allowAlpha?: boolean };

export function ColorControl({ color, onChange }: ColorControlProps) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
    {colorSwatches.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityLabel={value} accessibilityState={{ checked: color === value }}
      onPress={() => onChange(value)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: value, borderWidth: color === value ? 3 : 1, borderColor: color === value ? '#005F91' : '#707780' }} />
    </Pressable>)}
  </ScrollView>;
}
