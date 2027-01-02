import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ProjectsProvider } from '@/state/projects';
import { ThemeStore, useTheme, colors } from '@/state/theme';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { observeModelDownloadNetwork } from '@/core/modelDownloads';
function Navigation() {
  const { dark } = useTheme();
  const c = colors(dark);
  useEffect(observeModelDownloadNetwork, []);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let active = true;
    void import('../../modules/my-module/src/MotionPulpExportModule').then(({ default: native }) => {
      if (active) return native.setNavigationBarAppearanceAsync(dark);
    }).catch(() => {});
    return () => { active = false; };
  }, [dark]);

  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
    <ThemeProvider value={{ ...(dark ? DarkTheme : DefaultTheme), colors: { ...(dark ? DarkTheme.colors : DefaultTheme.colors), background: c.bg, card: c.surface, primary: c.blue, text: c.text, border: c.line } }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="welcome" />
        <Stack.Screen name="picker" />
        <Stack.Screen name="project/[id]" />
        <Stack.Screen name="preference/[name]" />
      </Stack>
    </ThemeProvider>
  </SafeAreaView>;
}
export default function Root() { return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ThemeStore><ProjectsProvider><Navigation /></ProjectsProvider></ThemeStore></SafeAreaProvider></GestureHandlerRootView>; }
