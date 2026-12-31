import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Action, Heading, usePalette } from '@/ui/primitives';
import { useTheme, getPreference, setPreference } from '@/state/theme';
import { Paths } from 'expo-file-system';
import { ModelsPanel } from '@/ui/ModelsPanel';
export default function Preference() {
 const { name } = useLocalSearchParams<{ name: string }>(), router = useRouter(), c = usePalette(), { mode, setMode } = useTheme();
 const [wifi, setWifi] = useState(getPreference('wifiOnly', 'true') === 'true'), [quality, setQuality] = useState(getPreference('quality', '1080p · 30 fps'));
 const line = (title: string, value = '') => <View style={{ padding: 15, minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: c.surface, borderRadius: 12, marginBottom: 8 }}><Text style={{ color: c.text, fontSize: 16 }}>{title}</Text><Text style={{ color: c.muted }}>{value}</Text></View>;
 const explain = (value: string) => <Text style={{ color: c.muted, lineHeight: 21, marginVertical: 14 }}>{value}</Text>;
 return <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 18, paddingBottom: 60 }}><Heading title={name} back={() => router.back()} />
 {name === 'Appearance' && <>{(['light', 'dark', 'system'] as const).map(v => <View key={v} style={{ marginBottom: 8 }}><Action label={`${v[0].toUpperCase()}${v.slice(1)}${mode === v ? ' ✓' : ''}`} onPress={() => setMode(v)} /></View>)}{explain('System follows your device appearance.')}</>}
 {name === 'On-device AI' && <ModelsPanel />}
 {name === 'Auto-analyze clips' && <>{line('Local analysis', 'Unavailable')}{explain('Install a compatible local model to enable automatic clip analysis. No model is bundled with this build.')}</>}
 {name === 'Storage & cache' && <>{line('Available storage', `${(Paths.availableDiskSpace / 1e9).toFixed(1)} GB`)}{explain('Imported files are copied into app storage so projects can reopen offline.')}</>}
 {name === 'Export defaults' && <>{['720p · 30 fps', '1080p · 30 fps', '1080p · 60 fps', '4K · 30 fps'].map(v => <View key={v} style={{ marginBottom: 8 }}><Action label={`${v}${quality === v ? ' ✓' : ''}`} onPress={() => { setQuality(v); setPreference('quality', v); }} /></View>)}{explain('Video export is unavailable until the native renderer is connected.')}</>}
 {name === 'Account & sign-in' && <>{line('Account', 'Not signed in')}{explain('Projects are stored on this device. Sign-in will be available after account services are connected.')}</>}
 {name === 'MotionPulp Pro' && <>{line('Price', '$9.99/month')}{explain('Advanced editing is planned for Pro. Credits for paid generation are purchased separately. Subscription purchases are not available yet.')}</>}
 {name === 'AI credits' && <>{line('Balance', 'Unavailable')}{explain('Cloud generation requires an account, billing and a connected provider. Credit purchases are unavailable in this build.')}</>}
 {name === 'Ad-free access' && <>{line('Status', 'Free')}{explain('Pro removes ads while active. A credit purchase grants 30 ad-free days. This build displays no ads.')}</>}
 {name === 'Accessibility' && <>{line('Text size', 'Device setting')}{line('Reduce motion', 'Device setting')}{explain('Controls have spoken labels and large touch targets.')}</>}
 {name === 'Privacy' && <>{line('Projects', 'On this device')}{line('Cloud transfer', 'None')}{explain('Selected media is copied into app storage. This build does not upload media or prompts.')}</>}
 {name === 'Help & support' && <>{explain('Import media, open a project, then insert clips from its library. Select a clip to split or trim it. Changes save automatically.')}<Action label="About MotionPulp" onPress={() => router.push({ pathname: '/preference/[name]', params: { name: 'About' } })} /></>}
 {name === 'About' && <>{line('MotionPulp', 'Native build 0.1')}{line('Brand', 'Press · #1BAAFF')}{explain('iOS and Android source built with Expo SDK 58.')}</>}
 </ScrollView>;
}
