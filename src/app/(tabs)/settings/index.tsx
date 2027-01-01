import { useCallback, useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { usePalette } from '@/ui/primitives';
import { installedModel, modelStorageUsed, selectedModel } from '@/core/modelFiles';
import { LOCAL_MODELS } from '@/core/modelCatalog';
import { getPreference, setPreference, useTheme } from '@/state/theme';

type Row = [string, keyof typeof MaterialIcons.glyphMap, string?];
export default function Settings() {
  const c = usePalette(), router = useRouter(), ios = Platform.OS === 'ios', { mode } = useTheme();
  const [, update] = useState(0);
  useFocusEffect(useCallback(() => { update(value => value + 1); }, []));
  const model = selectedModel();
  const canAnalyze = !!model && installedModel(model);
  const used = LOCAL_MODELS.reduce((total, candidate) => total + modelStorageUsed(candidate), 0);
  const navigate = (name: string) => router.push({ pathname: '/settings/[name]', params: { name } });
  const sections: [string, Row[]][] = [
    ['Plan & billing', [['MotionPulp Pro', 'workspace-premium', '$9.99/month'], ['AI credits', 'toll', 'Pay as you go'], ['Ad-free access', 'light-mode', 'Free plan']]],
    ['On this device', [['On-device AI', 'memory', canAnalyze ? model.title : 'No model selected'], ['Auto-analyze clips', 'center-focus-strong'], ['Storage & cache', 'storage', used < 1e9 ? `${Math.round(used / 1e6)} MB` : `${(used / 1e9).toFixed(2)} GB`]]],
    ['General', [['Appearance', 'contrast', mode[0].toUpperCase() + mode.slice(1)], ['Export defaults', 'share', getPreference('quality', '1080p · 30 fps')], ['Accessibility', 'accessibility-new'], ['Privacy', 'lock-outline'], ['Help & support', 'help-outline'], ['About', 'info-outline']]],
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
        {rows.map(([label, icon, detail], index) => label === 'Auto-analyze clips' ? <View key={label} style={{ flexDirection: 'row', minHeight: 58, alignItems: 'center', paddingHorizontal: 20, gap: 20 }}>
          <MaterialIcons name={icon} size={23} color={c.muted} />
          <Text style={{ color: c.text, fontSize: 16, flex: 1 }}>{label}</Text>
          <Switch accessibilityLabel={label} disabled={!canAnalyze} trackColor={{ false: c.line, true: c.blue }} thumbColor={canAnalyze && getPreference('autoAnalyzeClips') === 'true' ? c.onPrimary : c.muted}
            value={canAnalyze && getPreference('autoAnalyzeClips') === 'true'} onValueChange={enabled => { setPreference('autoAnalyzeClips', String(enabled)); update(n => n + 1); }} />
        </View> : <Pressable accessibilityRole="button" key={label} onPress={() => navigate(label)} style={{ flexDirection: 'row', minHeight: 58, alignItems: 'center', paddingHorizontal: ios ? 14 : 20, gap: ios ? 13 : 20, borderTopWidth: ios && index ? .5 : 0, borderColor: c.line }}>
          <MaterialIcons name={icon} size={23} color={c.muted} /><View style={{ flex: 1, gap: 3 }}><Text style={{ color: c.text, fontSize: ios ? 17 : 16 }}>{label}</Text>{detail && <Text style={{ color: c.muted, fontSize: 14 }}>{detail}</Text>}</View>
          {ios && <MaterialIcons name="chevron-right" size={18} color={c.muted} />}
        </Pressable>)}
      </View>
    </View>)}
  </ScrollView>;
}
