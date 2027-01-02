import React, { type ElementRef, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Action, GlassControl, Glyph, usePalette } from '@/ui/primitives';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useTheme, getPreference, setPreference } from '@/state/theme';
import { ModelsPanel } from '@/ui/ModelsPanel';
import { StoragePanel } from '@/ui/StoragePanel';
import { ChoiceRows } from '@/ui/ChoiceRows';
import { exportQualities, exportQuality } from '@/core/exportQuality';
export default function Preference() {
 const { name, model: detail } = useLocalSearchParams<{ name: string; model?: string }>(), router = useRouter(), c = usePalette(), { mode, setMode, dark } = useTheme();
 const insets = useSafeAreaInsets();
 const [quality, setQuality] = useState<string>(() => exportQuality(getPreference('quality')).label);
 const [saveExports, setSaveExports] = useState(() => getPreference('saveExports', 'true') === 'true');
 const scroll = useRef<ElementRef<typeof ScrollView>>(null);
 useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [detail, name]);
 const ios = Platform.OS === 'ios';
 const back = () => router.back();
 const group = ios && dark ? c.surface : c.bg;
 const line = (title: string, value = '') => <View style={{ paddingHorizontal: ios ? 15 : 2, minHeight: 54, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: group, borderRadius: ios ? 14 : 0 }}><Text style={{ color: c.text, fontSize: 16 }}>{title}</Text><Text style={{ color: c.muted }}>{value}</Text></View>;
 const explain = (value: string) => <Text style={{ color: c.muted, lineHeight: 21, marginVertical: 14 }}>{value}</Text>;
 return <View style={{ flex: 1, backgroundColor: ios && !dark ? c.surface : c.bg }}>
 <View style={{ minHeight: 64, paddingHorizontal: ios ? 20 : 7, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
  {ios ? <GlassControl style={{ borderRadius: 24 }}><Glyph icon="chevron-back" label="Back" onPress={back} /></GlassControl> : <Glyph icon="arrow-back" label="Back" onPress={back} />}
  <Text accessibilityRole="header" style={{ flex: 1, marginEnd: ios ? 60 : 0, textAlign: ios ? 'center' : 'left', color: c.text, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400' }}>{detail === 'device' ? 'Device & storage' : detail ? 'Model details' : name}</Text>
 </View>
 <ScrollView ref={scroll} style={{ flex: 1 }} contentInsetAdjustmentBehavior={ios ? 'automatic' : 'never'} contentContainerStyle={{ paddingHorizontal: ios ? 20 : 16, paddingBottom: ios ? Math.max(68, insets.bottom + 42) : 35 }}>
 {name === 'Appearance' && <>
   <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginVertical: 25 }}>
    {(['light', 'dark', 'system'] as const).map(value => <Pressable accessibilityRole="radio" accessibilityState={{ checked: mode === value }} key={value} onPress={() => setMode(value)} style={{ gap: 8, alignItems: 'center' }}>
      <View style={{ width: 84, height: 134, borderRadius: 15, borderColor: mode === value ? c.blue : c.line, borderWidth: mode === value ? 2 : 1, backgroundColor: value === 'dark' ? '#14161A' : '#FFF', padding: 6, justifyContent: 'space-around', overflow: 'hidden' }}>
        {value === 'system' && <View style={{ width: '50%', top: 0, bottom: 0, right: 0, position: 'absolute', backgroundColor: '#14161A' }} />}
        <View style={{ width: 27, height: 5, borderRadius: 5, backgroundColor: '#838B98' }} />
        <View style={{ height: 9, borderRadius: 6, backgroundColor: '#1BAAFF' }} />
        <View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1].map(side => <View key={side} style={{ flex: 1, height: 42, borderRadius: 4, backgroundColor: value === 'dark' || value === 'system' && side === 1 ? '#373B43' : '#D7D8DE' }} />)}</View>
        <View style={{ height: 8, borderRadius: 5, backgroundColor: '#898E9A88' }} />
      </View>
      <Text style={{ color: mode === value ? c.blue : c.text, fontWeight: '600', textTransform: 'capitalize' }}>{value}</Text>
    </Pressable>)}
   </View>
   <ChoiceRows values={['Light', 'Dark', 'System']} selected={mode[0].toUpperCase() + mode.slice(1)}
     onChoice={value => setMode(value === 'Light' ? 'light' : value === 'Dark' ? 'dark' : 'system')} />
   <Text style={{ color: c.muted, paddingHorizontal: ios ? 15 : 4, marginTop: 8, marginBottom: 16, lineHeight: 18 }}>System follows the appearance of your device.</Text>
   <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/settings/[name]', params: { name: 'Accessibility' } })}
     style={{ minHeight: 52, paddingHorizontal: ios ? 16 : 4, borderRadius: ios ? 21 : 0, backgroundColor: ios ? group : 'transparent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
     <Text style={{ color: c.text, fontSize: 16 }}>Accessibility</Text><MaterialIcons name="chevron-right" color={c.muted} size={21} />
   </Pressable>
 </>}
 {name === 'On-device AI' && <ModelsPanel detail={detail} onSelectDetail={model => router.push({ pathname: '/settings/[name]', params: { name, model } })} />}
 {name === 'Auto-analyze clips' && <>{line('Local analysis', 'Unavailable')}{explain('Install a compatible local model to enable automatic clip analysis. No model is bundled with this build.')}</>}
 {name === 'Storage & cache' && <StoragePanel onModels={() => router.push({ pathname: '/settings/[name]', params: { name: 'On-device AI' } })} />}
 {name === 'Export defaults' && <>
   <Text style={{ color: ios ? c.muted : c.blue, fontWeight: ios ? '400' : '600', paddingHorizontal: ios ? 15 : 4, marginTop: 6, marginBottom: 8, fontSize: 14 }}>Resolution & frame rate</Text>
   <ChoiceRows values={exportQualities.map(preset => preset.label)} selected={quality} onChoice={value => { setQuality(value); setPreference('quality', value); }} />
   <Text style={{ color: c.muted, paddingHorizontal: ios ? 15 : 4, marginTop: 8, marginBottom: 16, lineHeight: 18 }}>
     Use these settings for new exports. Higher resolutions and frame rates increase file size.
   </Text>
   <View style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: ios ? 16 : 4, borderRadius: 21, backgroundColor: ios ? group : 'transparent' }}>
     <Text style={{ color: c.text, fontSize: 16 }}>{ios ? 'Save to Photos' : 'Save to gallery'}</Text>
     <Switch accessibilityLabel={ios ? 'Save to Photos' : 'Save to gallery'} value={saveExports}
       onValueChange={value => { setSaveExports(value); setPreference('saveExports', String(value)); }}
       trackColor={{ false: c.line, true: ios ? '#1BAAFF' : c.blue }} thumbColor={ios ? undefined : saveExports ? c.onPrimary : c.muted} />
   </View>
 </>}
 {name === 'Account & sign-in' && <>{line('Account', 'Not signed in')}{explain('Projects are stored on this device. Sign-in will be available after account services are connected.')}</>}
 {name === 'MotionPulp Pro' && <>{line('Price', '$9.99/month')}{explain('Advanced editing is planned for Pro. Credits for paid generation are purchased separately. Subscription purchases are not available yet.')}</>}
 {name === 'AI credits' && <>{line('Balance', 'Unavailable')}{explain('Cloud generation requires an account, billing and a connected provider. Credit purchases are unavailable in this build.')}</>}
 {name === 'Ad-free access' && <>{line('Status', 'Free')}{explain('Pro removes ads while active. A credit purchase grants 30 ad-free days. This build displays no ads.')}</>}
 {name === 'Accessibility' && <>{line('Text size', 'Device setting')}{line('Reduce motion', 'Device setting')}{explain('Controls have spoken labels and large touch targets.')}</>}
 {name === 'Privacy' && <>{line('Projects', 'On this device')}{line('Cloud transfer', 'None')}{explain('Selected media is copied into app storage. This build does not upload media or prompts.')}</>}
 {name === 'Help & support' && <>{explain('Import media, open a project, then insert clips from its library. Select a clip to split or trim it. Changes save automatically.')}<Action label="About MotionPulp" onPress={() => router.push({ pathname: '/settings/[name]', params: { name: 'About' } })} /></>}
 {name === 'About' && <>{line('MotionPulp', 'Native build 0.1')}{line('Brand', 'Press · #1BAAFF')}{explain('iOS and Android source built with Expo SDK 58.')}</>}
 </ScrollView></View>;
}
