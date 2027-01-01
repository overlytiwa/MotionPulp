import { Stack } from 'expo-router';
import { usePalette } from '@/ui/primitives';
export default function SettingsStack() {
  const c = usePalette();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />;
}
