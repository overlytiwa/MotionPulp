import { NativeTabs } from 'expo-router/native-tabs';
import { useTheme } from '@/state/theme';
export default function Tabs() { const { dark } = useTheme(); return <NativeTabs tintColor={dark ? '#64C4FD' : '#0067B2'}>
  <NativeTabs.Trigger name="index"><NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon sf="folder.fill" md="folder" /></NativeTabs.Trigger>
  <NativeTabs.Trigger name="settings"><NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label><NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" /></NativeTabs.Trigger>
</NativeTabs>; }
