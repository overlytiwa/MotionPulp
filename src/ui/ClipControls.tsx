import { ReactNode, useRef } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { SymbolView } from 'expo-symbols';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { NativeValueSlider } from './NativeValueSlider';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Crop } from '@/core/model';
import { GlassControl, usePalette } from './primitives';

export const FULL_CROP: Crop = { x: 0, y: 0, width: 1, height: 1 };
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function ControlPanel({ title, onCancel, onReset, onApply, children, approvedEffectLayout = false, bottomInset = 0 }: {
  title: string; onCancel: () => void; onReset: () => void; onApply: () => void; children: ReactNode;
  approvedEffectLayout?: boolean; bottomInset?: number;
}) {
  const c = usePalette();
  const ios = Platform.OS === 'ios' && approvedEffectLayout;
  if (ios) {
    const controls = (label: string, symbol: 'xmark' | 'arrow.counterclockwise' | 'checkmark', onPress: () => void, apply = false) =>
      <GlassControl tint={apply ? '#1BAAFF' : undefined} style={{ borderRadius: 22, backgroundColor: isLiquidGlassAvailable() ? undefined : apply ? '#1BAAFF' : c.surface }}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <SymbolView name={symbol} size={18} tintColor={apply ? '#032439' : c.text} />
        </Pressable>
      </GlassControl>;
    return <View style={{ backgroundColor: c.dock, paddingHorizontal: 15, paddingBottom: 7 + bottomInset }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 9 }}>
        {controls('Cancel', 'xmark', onCancel)}
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontWeight: '600', fontSize: 16 }}>{title}</Text>
        {controls('Reset', 'arrow.counterclockwise', onReset)}
        {controls('Apply', 'checkmark', onApply, true)}
      </View>
      {children}
    </View>;
  }
  return <View style={{ backgroundColor: c.dock, paddingHorizontal: 15, paddingBottom: 7 + bottomInset }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 9 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="close" color={c.blue} size={19} /></Pressable>
      <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontWeight: '600', fontSize: 16 }}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Reset" onPress={onReset} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="restart-alt" color={c.blue} size={19} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Apply" onPress={onApply} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.blue, alignItems: 'center', justifyContent: 'center' }}><MaterialIcons name="check" color={c.onPrimary} size={22} /></Pressable>
    </View>
    {children}
  </View>;
}

export function ValueSlider({ name, value, min, max, step, output, onChange, compact = false }: { name: string; value: number; min: number; max: number; step: number; output: string; onChange: (value: number) => void; compact?: boolean }) {
  const c = usePalette();
  return <View style={{ flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: compact ? 5 : 9 }}>
    <Text style={{ minWidth: compact ? 31 : 60, color: c.text, fontSize: compact ? 12 : 14 }}>{name}</Text>
    <NativeValueSlider name={name} value={clamp(value, min, max)} min={min} max={max} step={step} onChange={onChange} />
    <Text style={{ color: c.blue, textAlign: 'right', minWidth: compact ? 27 : 46, fontVariant: ['tabular-nums'], fontWeight: '600' }}>{output}</Text>
  </View>;
}

export function CropHandles({ value, onChange, width, height }: { value: Crop; onChange: (value: Crop) => void; width: number; height: number }) {
  const baseline = useRef(value);
  const minimum = .12;
  const x = value.x * width, y = value.y * height, w = value.width * width, h = value.height * height;
  const target = Platform.OS === 'android' ? 48 : 44;
  const gesture = (right: boolean, bottom: boolean) => Gesture.Pan().runOnJS(true)
    .onBegin(() => { baseline.current = value; })
    .onUpdate(e => {
      const src = baseline.current;
      const farX = src.x + src.width, farY = src.y + src.height;
      const left = right ? src.x : clamp(src.x + e.translationX / width, 0, farX - minimum);
      const top = bottom ? src.y : clamp(src.y + e.translationY / height, 0, farY - minimum);
      const endX = right ? clamp(farX + e.translationX / width, left + minimum, 1) : farX;
      const endY = bottom ? clamp(farY + e.translationY / height, top + minimum, 1) : farY;
      onChange({ x: left, y: top, width: endX - left, height: endY - top });
    });
  return <View pointerEvents="box-none" style={{ position: 'absolute', width, height }}>
    <View pointerEvents="none" style={{ position: 'absolute', width, height: y, backgroundColor: '#0008' }} />
    <View pointerEvents="none" style={{ position: 'absolute', top: y + h, width, height: height - y - h, backgroundColor: '#0008' }} />
    <View pointerEvents="none" style={{ position: 'absolute', top: y, width: x, height: h, backgroundColor: '#0008' }} />
    <View pointerEvents="none" style={{ position: 'absolute', left: x + w, top: y, width: width - x - w, height: h, backgroundColor: '#0008' }} />
    <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderWidth: 1, borderColor: 'white' }}>
      {[1, 2].map(line => <View key={line} style={{ position: 'absolute', left: w * line / 3, width: 1, height: '100%', backgroundColor: '#FFFFFF66' }} />)}
      {[1, 2].map(line => <View key={line} style={{ position: 'absolute', top: h * line / 3, height: 1, width: '100%', backgroundColor: '#FFFFFF66' }} />)}
    </View>
    {([['top left', false, false], ['top right', true, false], ['bottom left', false, true], ['bottom right', true, true]] as const).map(([label, right, bottom]) =>
      <GestureDetector key={label} gesture={gesture(right, bottom)}>
        <View accessibilityLabel={`Drag ${label} crop handle`} style={{ position: 'absolute', left: clamp(x + (right ? w : 0) - target / 2, 0, width - target), top: clamp(y + (bottom ? h : 0) - target / 2, 0, height - target), width: target, height: target, alignItems: 'center', justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: clamp(x + (right ? w : 0), target / 4, width - target / 4) - clamp(x + (right ? w : 0) - target / 2, 0, width - target) - 4.5, top: clamp(y + (bottom ? h : 0), target / 4, height - target / 4) - clamp(y + (bottom ? h : 0) - target / 2, 0, height - target) - 4.5, width: 9, height: 9, borderRadius: 3, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#032439' }} />
        </View>
      </GestureDetector>)}
  </View>;
}

export function CropRatios({ ratio, onChange }: { ratio: number; onChange: (value: Crop) => void }) {
  const c = usePalette();
  const presets = [
    { name: 'Original' },
    { name: 'TikTok', width: 9, height: 16 },
    { name: 'Reels', width: 9, height: 16 },
    { name: 'Shorts', width: 9, height: 16 },
    { name: 'YouTube', width: 16, height: 9 },
    { name: 'Instagram portrait', width: 4, height: 5 },
    { name: 'Instagram square', width: 1, height: 1 },
  ];
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
    {presets.map(({ name, width: w, height: h }) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={w && h ? `${name}, ${w} by ${h}` : name} onPress={() => {
      if (!w || !h) return onChange(FULL_CROP);
      const width = Math.min(1, w / h / ratio), height = Math.min(1, ratio / (w / h));
      onChange({ x: (1 - width) / 2, y: (1 - height) / 2, width, height });
    }} style={{ minWidth: 75, minHeight: 62, paddingHorizontal: 6, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
      {w && h ? <View style={{ width: 24 * w / Math.max(w, h), height: 24 * h / Math.max(w, h), borderWidth: 1.5, borderColor: c.blue, borderRadius: 2 }} /> : <MaterialIcons name="crop-free" color={c.blue} size={25} />}
      <Text style={{ color: c.text, fontSize: 12, textAlign: 'center' }}>{name}</Text>
      {w && h && <Text style={{ color: c.muted, fontSize: 10 }}>{w}:{h}</Text>}
    </Pressable>)}
  </ScrollView>;
}
