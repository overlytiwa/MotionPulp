import { useRef } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import type { Adjustment, Mask } from '@/core/model';
import type { Grade } from '@/core/visualEffects';
import { ValueSlider } from './ClipControls';
import { usePalette } from './primitives';

export const gradeTabs = {
  Brightness: 'brightness', Contrast: 'contrast', Saturation: 'saturation', Brilliance: 'brilliance', Sharpen: 'sharpen', Clarity: 'clarity', HSL: 'hslHue',
  'Color Wheel': 'wheelHue', Highlights: 'highlights', Shadows: 'shadows', Whites: 'whites', Blacks: 'blacks', Temperature: 'temperature',
  Hue: 'hue', Fade: 'fade', Vignette: 'vignette', Grain: 'grain',
} satisfies Record<string, Adjustment>;

const percent = (value: number) => String(Math.round(value * 100));

export function GradeControls({ tab, grade, onChange }: { tab: keyof typeof gradeTabs; grade: Grade; onChange: (grade: Grade) => void }) {
  const c = usePalette();
  const adjust = (key: Adjustment, value: number) => onChange({ ...grade, [key]: value });
  const slider = (name: string, key: Adjustment, positive = false, compact = false) => <ValueSlider name={name} value={grade[key] ?? 0} min={positive ? 0 : -1} max={1} step={.01} compact={compact}
    output={percent(grade[key] ?? 0)} onChange={v => adjust(key, v)} />;
  if (tab === 'HSL') {
    const hue = grade.hslHue ?? 0, light = grade.hslLightness ?? 0;
    const pointX = 112 + hue * 45, pointY = 48 - light * 35;
    return <View style={{ flexDirection: 'row', gap: 15, alignItems: 'center' }}>
      <View accessible={false} style={{ flex: .83, aspectRatio: 1.55, borderRadius: 8, backgroundColor: Platform.OS === 'ios' ? c.track : 'transparent', overflow: 'hidden' }}>
        {[1, 2, 3].map(i => <View key={`h${i}`} style={{ position: 'absolute', top: `${i * 25}%`, left: 0, right: 0, height: .5, backgroundColor: c.line }} />)}
        {[1, 2, 3].map(i => <View key={`v${i}`} style={{ position: 'absolute', left: `${i * 25}%`, top: 0, bottom: 0, width: .5, backgroundColor: c.line }} />)}
        {Array.from({ length: 96 }, (_, i) => {
          const t = (i % 48) / 47, u = 1 - t, first = i < 48;
          const x = first ? 2 * u * t * pointX / 2 + t * t * pointX : u * u * pointX + 2 * u * t * pointX * 1.5 + t * t * 224;
          const y = first ? u * u * 85 + 2 * u * t * 77 + t * t * pointY : u * u * pointY + 2 * u * t * (2 * pointY - 77) + t * t * 9;
          return <View key={i} style={{ position: 'absolute', left: `${x / 2.24}%`, top: `${y / .94}%`, width: 2, height: 2, borderRadius: 1, backgroundColor: '#FF603F' }} />;
        })}
        <View style={{ position: 'absolute', left: `${pointX / 2.24}%`, top: `${pointY / .94}%`, width: 6, height: 6, borderRadius: 3, marginLeft: -3, marginTop: -3, backgroundColor: c.text }} />
      </View>
      <View style={{ flex: 1.22 }}>{slider('Hue', 'hslHue', false, true)}{slider('Sat', 'hslSaturation', false, true)}{slider('Light', 'hslLightness', false, true)}</View>
    </View>;
  }
  if (tab === 'Color Wheel') {
    const hue = grade.wheelHue ?? 0;
    const wheel = (angle: number) => adjust('wheelHue', angle / Math.PI);
    return <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      <ColorWheel hue={hue * Math.PI} onChange={wheel} />
      <View style={{ flex: 1 }}>
        <ValueSlider name="Hue" min={-180} max={180} step={1} value={hue * 180} output={String(Math.round(hue * 180))} onChange={angle => adjust('wheelHue', angle / 180)} compact />
        {slider('Sat', 'wheelSaturation', false, true)}
      </View>
    </View>;
  }
  return slider(tab, gradeTabs[tab], ['Fade', 'Vignette', 'Grain', 'Sharpen'].includes(tab));
}

const wheelArt = require('../../assets/images/editor/color-wheel.png');
function ColorWheel({ hue, onChange }: { hue: number; onChange: (angle: number) => void }) {
  const current = useRef(onChange);
  current.current = onChange;
  const radius = 55;
  const set = (x: number, y: number) => { if (Math.hypot(x - radius, y - radius) > 5) current.current(Math.atan2(x - radius, radius - y)); };
  const touch = Gesture.Exclusive(Gesture.Pan().minDistance(2).runOnJS(true).onUpdate(e => set(e.x, e.y)), Gesture.Tap().runOnJS(true).onEnd((e, ok) => { if (ok) set(e.x, e.y); }));
  return <GestureDetector gesture={touch}><View accessible={false} style={{ width: radius * 2, height: radius * 2 }}>
    <Image source={wheelArt} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={{ position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#FFFFFF',
      left: radius - 8 + Math.sin(hue) * 37, top: radius - 8 - Math.cos(hue) * 37 }} />
  </View></GestureDetector>;
}

export function MaskControls({ mask, onChange }: { mask?: Mask; onChange: (value: Mask) => void }) {
  if (!mask) return null;
  return <>
    <ValueSlider name="Size" value={mask.size ?? 1} min={.20} max={1} step={.01} output={percent(mask.size ?? 1)} onChange={size => onChange({ ...mask, size })} />
    <ValueSlider name="Feather" value={mask.feather} min={0} max={.65} step={.01} output={percent(mask.feather)} onChange={feather => onChange({ ...mask, feather })} />
  </>;
}
