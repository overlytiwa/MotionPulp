import { useRef } from 'react';
import { Host, Slider } from '@expo/ui/jetpack-compose';
import { fillMaxWidth, semantics, testID } from '@expo/ui/jetpack-compose/modifiers';
import { useTheme } from '@/state/theme';
import { usePalette } from './primitives';
import { editorHaptic } from './editorHaptics';

export type SliderProps = { name: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void };

export function NativeValueSlider({ name, value, min, max, step, onChange }: SliderProps) {
  const c = usePalette(), { dark } = useTheme();
  const lastTick = useRef(0);
  const interval = name === 'Speed' ? .5 : name === 'Rotate' ? 45 : (max - min) / 4;
  const tick = (position: number) => Math.floor((position - min + .0001) / interval);
  return <Host style={{ flex: 1, minWidth: 72, height: 44 }} colorScheme={dark ? 'dark' : 'light'} seedColor="#1BAAFF"
    colorOverrides={{ primary: c.blue, onPrimary: c.onPrimary, primaryContainer: c.tonal, onPrimaryContainer: c.onTonal, surface: c.surface, onSurface: c.text, background: c.bg, outline: c.line }}>
    <Slider value={value} min={min} max={max} steps={Math.max(0, Math.round((max - min) / step) - 1)}
      colors={{ activeTrackColor: c.blue, inactiveTrackColor: c.line, thumbColor: c.blue }}
      onValueChange={next => {
        if (tick(next) !== tick(value) && performance.now() - lastTick.current >= 100) {
          lastTick.current = performance.now();
          editorHaptic();
        }
        onChange(next);
      }} modifiers={[fillMaxWidth(), semantics({ contentDescription: name }), testID(name.toLowerCase() + '-slider')]} />
  </Host>;
}
