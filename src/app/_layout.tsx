import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ProjectsProvider } from '@/state/projects';
import { ThemeStore, useTheme } from '@/state/theme';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
function Navigation() { const { dark } = useTheme(); return <ThemeProvider value={dark ? DarkTheme : DefaultTheme}><StatusBar style={dark ? 'light' : 'dark'} /><Stack screenOptions={{ headerShown: false }}><Stack.Screen name="(tabs)" /><Stack.Screen name="welcome" /><Stack.Screen name="picker" options={{ presentation: 'modal' }} /><Stack.Screen name="project/[id]" /><Stack.Screen name="preference/[name]" /></Stack></ThemeProvider>; }
export default function Root() { return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ThemeStore><ProjectsProvider><SafeAreaView edges={['top']} style={{ flex: 1 }}><Navigation /></SafeAreaView></ProjectsProvider></ThemeStore></SafeAreaProvider></GestureHandlerRootView>; }
