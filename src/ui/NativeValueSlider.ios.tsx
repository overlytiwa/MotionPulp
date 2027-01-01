import { Host, Slider } from '@expo/ui/swift-ui';
import { accessibilityLabel, tint } from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '@/state/theme';
import type { SliderProps } from './NativeValueSlider';
import { usePalette } from './primitives';

export function NativeValueSlider({ name, value, min, max, step, onChange }: SliderProps) {
  const c = usePalette(), { dark } = useTheme();
  return <Host style={{ flex: 1, minWidth: 72, height: 44 }} colorScheme={dark ? 'dark' : 'light'} seedColor="#1BAAFF">
    <Slider value={value} min={min} max={max} step={step} onValueChange={onChange} testID={name.toLowerCase() + '-slider'}
      modifiers={[accessibilityLabel(name), tint(c.blue)]} />
  </Host>;
}
