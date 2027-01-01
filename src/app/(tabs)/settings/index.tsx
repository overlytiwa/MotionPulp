import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { usePalette } from '@/ui/primitives';
import { selectedModel } from '@/core/modelFiles';
import { useTheme } from '@/state/theme';

type Row = [string, keyof typeof MaterialIcons.glyphMap, string?];
export default function Settings() {
  const c = usePalette(), router = useRouter(), ios = Platform.OS === 'ios', { mode } = useTheme();
  const navigate = (name: string) => router.push({ pathname: '/settings/[name]', params: { name } });
  const sections: [string, Row[]][] = [
    ['Plan & billing', [['MotionPulp Pro', 'workspace-premium', '$9.99/month'], ['AI credits', 'toll', 'Pay as you go'], ['Ad-free access', 'light-mode', 'Free plan']]],
    ['On this device', [['On-device AI', 'memory', selectedModel()?.title ?? 'No model selected'], ['Auto-analyze clips', 'center-focus-strong'], ['Storage & cache', 'storage']]],
    ['General', [['Appearance', 'contrast', mode[0].toUpperCase() + mode.slice(1)], ['Export defaults', 'share'], ['Accessibility', 'accessibility-new'], ['Privacy', 'lock-outline'], ['Help & support', 'help-outline'], ['About', 'info-outline']]],
  ];
  return <ScrollView style={{ flex: 1, backgroundColor: ios ? c.surface : c.bg }} contentContainerStyle={{ paddingBottom: 24 }}>
    <View style={{ minHeight: 68, justifyContent: 'center', paddingHorizontal: ios ? 20 : 16 }}><Text accessibilityRole="header" style={{ fontSize: ios ? 34 : 24, color: c.text, fontWeight: ios ? '700' : '400' }}>Settings</Text></View>
    <Pressable accessibilityRole="button" onPress={() => navigate('Account & sign-in')} style={{ marginHorizontal: 14, marginTop: 5, borderRadius: 20, padding: 13, flexDirection: 'row', alignItems: 'center', backgroundColor: ios ? c.bg : c.surface, gap: 14 }}>
      <View style={{ height: 50, width: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tonal }}><MaterialIcons name="person" size={25} color={c.onTonal} /></View>
      <View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>Account</Text><Text style={{ color: c.muted, fontSize: 13 }}>Free · Account & sign-in</Text></View>
      <MaterialIcons name="chevron-right" size={21} color={c.muted} />
    </Pressable>
    {sections.map(([title, rows]) => <View key={title} style={{ paddingHorizontal: ios ? 20 : 0 }}>
      <Text style={{ paddingHorizontal: ios ? 13 : 20, paddingTop: 16, paddingBottom: 4, color: ios ? c.muted : c.blue, fontSize: 14, fontWeight: '600' }}>{title}</Text>
      <View style={ios ? { backgroundColor: c.bg, borderRadius: 20, overflow: 'hidden' } : undefined}>
        {rows.map(([label, icon, detail], index) => <Pressable accessibilityRole="button" key={label} onPress={() => navigate(label)} style={{ flexDirection: 'row', minHeight: 58, alignItems: 'center', paddingHorizontal: ios ? 14 : 20, gap: ios ? 13 : 20, borderTopWidth: ios && index ? .5 : 0, borderColor: c.line }}>
          <MaterialIcons name={icon} size={23} color={c.muted} /><View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: ios ? 17 : 16 }}>{label}</Text>{detail && <Text style={{ color: c.muted, fontSize: 14 }}>{detail}</Text>}</View>
          {ios && <MaterialIcons name="chevron-right" size={18} color={c.muted} />}
        </Pressable>)}
      </View>
    </View>)}
  </ScrollView>;
}
