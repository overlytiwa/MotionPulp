import { Platform, Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { exportQualities, type ExportQuality } from '@/core/exportQuality';
import { NativePanel } from './NativePanel';
import { Action, GlassControl, Glyph, usePalette } from './primitives';
import { ChoiceRows } from './ChoiceRows';

type Mode = 'export' | 'quality' | null;
export function ExportPanel({ mode, quality, duration, canvas, onChange, onMode, onExport }: {
  mode: Mode; quality: ExportQuality; duration: string; canvas: string;
  onChange: (quality: ExportQuality) => void; onMode: (mode: Mode) => void; onExport: () => void;
}) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const close = () => onMode(null);
  return <NativePanel visible={mode !== null} onDismiss={close} fraction={mode === 'quality' ? .42 : .49}>
    <View style={{ backgroundColor: c.panel, paddingHorizontal: 17, paddingBottom: 20 }}>
      <View style={{ minHeight: 62, flexDirection: 'row', alignItems: 'center' }}>
        {ios && <GlassControl style={{ borderRadius: 24 }}><Glyph label="Close" icon="close" onPress={close} /></GlassControl>}
        <Text accessibilityRole="header" style={{ flex: 1, marginEnd: ios ? 48 : 0, textAlign: ios ? 'center' : 'left', color: c.text, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400' }}>
          {mode === 'quality' ? 'Export Quality' : 'Export'}
        </Text>
        {!ios && <Glyph label="Close" icon="close" color={c.blue} onPress={close} />}
      </View>
      {mode === 'quality' ? <ChoiceRows sheet values={exportQualities.map(preset => preset.label)} selected={quality.label} onChoice={label => {
        const value = exportQualities.find(option => option.label === label);
        if (value) onChange(value);
        onMode('export');
      }} /> : <>
        <View style={{ borderRadius: 17, overflow: 'hidden', backgroundColor: c.bg }}>
          {([['Duration', duration], ['Canvas', canvas], ['Quality', quality.label]] as const).map(([label, value], index) => (
            <View key={label} style={{ paddingHorizontal: 16, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              borderTopWidth: index === 0 ? 0 : .5, borderColor: c.line }}>
              <Text style={{ fontSize: 15, color: c.text }}>{label}</Text><Text style={{ color: c.muted, fontSize: 14 }}>{value}</Text>
            </View>
          ))}
        </View>
        <Text style={{ marginVertical: 14, lineHeight: 21, color: c.muted }}>Choose your resolution and frame rate before exporting.</Text>
        <View style={{ gap: 9 }}>
          {ios ? <>
            <Action label="Change quality" onPress={() => onMode('quality')} />
            <Action label="Export video" icon="share-outline" primary onPress={onExport} />
          </> : <>
            <Pressable accessibilityRole="button" onPress={() => onMode('quality')} style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: c.blue, fontWeight: '600' }}>Change quality</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onExport} style={{ minHeight: 48, borderRadius: 24, backgroundColor: c.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <MaterialIcons name="share" size={19} color={c.onPrimary} /><Text style={{ color: c.onPrimary, fontWeight: '600' }}>Export video</Text>
            </Pressable>
          </>}
        </View>
      </>}
    </View>
  </NativePanel>;
}
