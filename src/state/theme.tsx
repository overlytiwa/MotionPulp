import React, { createContext, useContext, useState } from 'react';
import { useColorScheme } from 'react-native';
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
  const setMode = (v: Mode) => { setPreference('theme', v); rawSet(v); };
  return <Ctx.Provider value={{ mode, setMode, dark: mode === 'dark' || (mode === 'system' && system === 'dark') }}>{children}</Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);
export function colors(dark: boolean) { return dark ? { bg: '#08080A', surface: '#1C1C1F', text: '#FAFAFC', muted: '#B1B1BB', blue: '#64C4FD', line: '#36363C' } : { bg: '#FFFFFF', surface: '#F2F2F7', text: '#101014', muted: '#64646C', blue: '#0067B2', line: '#D8D8DE' }; }
