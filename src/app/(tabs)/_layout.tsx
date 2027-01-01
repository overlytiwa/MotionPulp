import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';
import { usePalette } from '@/ui/primitives';
export default function Tabs() { const c = usePalette(); return <NativeTabs tintColor={Platform.OS === 'android' ? c.onTonal : c.blue} {...(Platform.OS === 'android' ? { backgroundColor: c.dock, indicatorColor: c.tonal } : {})}>
  <NativeTabs.Trigger name="index"><NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon sf="folder.fill" md="folder" /></NativeTabs.Trigger>
  <NativeTabs.Trigger name="favorites"><NativeTabs.Trigger.Label>Favorites</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon sf="heart.fill" md="favorite" /></NativeTabs.Trigger>
  <NativeTabs.Trigger name="settings"><NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" /></NativeTabs.Trigger>
</NativeTabs>; }
