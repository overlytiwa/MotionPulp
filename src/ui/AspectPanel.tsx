import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { GlassControl, Glyph, usePalette } from './primitives';
import { NativePanel } from './NativePanel';

const ratios = [[1, 1], [9, 16], [16, 9], [4, 5], [4, 3], [3, 4], [21, 9], [2, 3], [3, 2]];

export function AspectPanel({ visible, width, height, onClose, onApply }: {
  visible: boolean; width: number; height: number; onClose: () => void; onApply: (width: number, height: number) => boolean;
}) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const [horizontal, setHorizontal] = useState(String(width));
  const [vertical, setVertical] = useState(String(height));
  useEffect(() => { if (visible) { setHorizontal(String(width)); setVertical(String(height)); } }, [visible, width, height]);
  const valid = [Number(horizontal), Number(vertical)].every(value => Number.isInteger(value) && value > 0 && value <= 7680);
  const confirm = <Pressable accessibilityRole="button" accessibilityLabel="Apply aspect ratio" disabled={!valid}
    onPress={() => { if (onApply(Number(horizontal), Number(vertical))) onClose(); }}
    style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center', opacity: valid ? 1 : .4 }}>
    <Ionicons name="checkmark" size={24} color={ios ? '#032439' : c.onPrimary} />
  </Pressable>;
  const close = <Glyph label="Close aspect ratio" icon="close" onPress={onClose} />;
  return <NativePanel visible={visible} onDismiss={onClose} fraction={.55}>
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 17, paddingBottom: 17 }}>
      <View style={{ minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {ios && <GlassControl style={{ borderRadius: 23 }}>{close}</GlassControl>}
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: ios ? 17 : 22, textAlign: ios ? 'center' : 'left', fontWeight: ios ? '600' : '400', flex: 1 }}>Aspect Ratio</Text>
        {!ios && close}
        <GlassControl tint="#1BAAFF" style={{ borderRadius: 24, backgroundColor: ios && isLiquidGlassAvailable() ? 'transparent' : ios ? '#1BAAFF' : c.blue }}>{confirm}</GlassControl>
      </View>
      {[0, 3, 6].map(first => <View key={first} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
        {ratios.slice(first, first + 3).map(([w, h]) => {
          const selected = Number(horizontal) * h === Number(vertical) * w;
          const size = Math.min(51 / w, 34 / h);
          return <Pressable key={`${w}:${h}`} accessibilityRole="radio" accessibilityLabel={`${w} by ${h}`} accessibilityState={{ checked: selected }}
            onPress={() => { setHorizontal(String(w)); setVertical(String(h)); }}
            style={{ flex: 1, minHeight: 73, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 15, backgroundColor: selected ? c.tonal : ios ? c.bg : 'transparent' }}>
            <View style={{ width: w * size, height: h * size, borderWidth: 1.6, borderRadius: 3, borderColor: selected ? c.blue : c.text }} />
            <Text style={{ color: selected ? c.blue : c.text, fontSize: 13 }}>{w}:{h}</Text>
          </Pressable>;
        })}
      </View>)}
      <Text style={{ color: c.muted, marginTop: 2, marginBottom: 8 }}>Custom dimensions or ratio</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <TextInput accessibilityLabel="Width" keyboardType="number-pad" value={horizontal} maxLength={4} onChangeText={setHorizontal}
          style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: ios ? 13 : 5, color: c.text, backgroundColor: c.bg, paddingHorizontal: 12 }} />
        <Text style={{ color: c.muted }}>×</Text>
        <TextInput accessibilityLabel="Height" keyboardType="number-pad" value={vertical} maxLength={4} onChangeText={setVertical}
          style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: ios ? 13 : 5, color: c.text, backgroundColor: c.bg, paddingHorizontal: 12 }} />
      </View>
    </ScrollView>
  </NativePanel>;
}
