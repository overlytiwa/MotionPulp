import React, { createContext, useContext, useEffect, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import * as SQLite from 'expo-sqlite';
export type Mode = 'system' | 'light' | 'dark';
const db = SQLite.openDatabaseSync('motionpulp.db');
db.execSync('CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)');
export const getPreference = (key: string, fallback = '') => db.getFirstSync<{ value: string }>('SELECT value FROM preferences WHERE key = ?', [key])?.value ?? fallback;
export const setPreference = (key: string, value: string) => db.runSync('INSERT OR REPLACE INTO preferences VALUES (?, ?)', [key, value]);
const Ctx = createContext({ mode: 'system' as Mode, setMode: (_: Mode) => {}, dark: false });
export function ThemeStore({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [mode, rawSet] = useState<Mode>(() => getPreference('theme', 'system') as Mode);
  useEffect(() => { Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode); }, [mode]);
  const setMode = (v: Mode) => { setPreference('theme', v); rawSet(v); };
  return <Ctx.Provider value={{ mode, setMode, dark: mode === 'dark' || (mode === 'system' && system === 'dark') }}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);
type Palette = Record<'bg' | 'surface' | 'dock' | 'track' | 'text' | 'muted' | 'blue' | 'onPrimary' | 'tonal' | 'onTonal' | 'panel' | 'line', `#${string}`>;
export function colors(dark: boolean): Palette {
  if (Platform.OS === 'android') return dark
    ? { bg: '#000000', surface: '#1C2025', dock: '#20262D', track: '#222830', text: '#E0E3E9', muted: '#C0C7CF', blue: '#91CEFF', onPrimary: '#003351', tonal: '#004B72', onTonal: '#CEE6FF', panel: '#1C2025', line: '#434A53' }
    : { bg: '#F8F9FF', surface: '#EEF2F9', dock: '#E6EBF2', track: '#E6EBF2', text: '#181C20', muted: '#414750', blue: '#005F91', onPrimary: '#FFFFFF', tonal: '#C9E6FF', onTonal: '#003553', panel: '#F0F3F9', line: '#C1C7D0' };
  return dark
    ? { bg: '#000000', surface: '#1C1C1E', dock: '#000000', track: '#16171B', text: '#F9F9FB', muted: '#B1B1BB', blue: '#65C2FF', onPrimary: '#032439', tonal: '#143954', onTonal: '#CEE6FF', panel: '#222226', line: '#36363C' }
    : { bg: '#FFFFFF', surface: '#F2F2F7', dock: '#FFFFFF', track: '#F2F4F7', text: '#101014', muted: '#5D626C', blue: '#0067B2', onPrimary: '#032439', tonal: '#D8EDFF', onTonal: '#032439', panel: '#F4F5F8', line: '#D8D8DE' };
}
