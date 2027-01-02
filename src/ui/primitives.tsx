import React from 'react';
import { Pressable, Text, View, Platform, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useTheme, colors } from '@/state/theme';
export function usePalette() { return colors(useTheme().dark); }
export function GlassControl({ children, tint, style }: { children: React.ReactNode; tint?: string; style?: StyleProp<ViewStyle> }) {
  const { dark } = useTheme();
  return Platform.OS === 'ios' && isLiquidGlassAvailable()
    ? <GlassView isInteractive tintColor={tint} colorScheme={dark ? 'dark' : 'light'} style={style}>{children}</GlassView>
    : <View style={style}>{children}</View>;
}
export function Action({ label, icon, onPress, primary = false, disabled = false }: { label: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void; primary?: boolean; disabled?: boolean }) { const c = usePalette(); const glass = Platform.OS === 'ios' && isLiquidGlassAvailable(); const content = <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: Platform.OS === 'ios' ? 26 : 16, backgroundColor: glass ? 'transparent' : primary ? '#1BAAFF' : c.surface, opacity: disabled ? .42 : 1 }}>{icon && <Ionicons name={icon} size={20} color={primary ? '#032439' : c.text} />}<Text style={{ color: primary ? '#032439' : c.text, fontWeight: '600', fontSize: 16 }}>{label}</Text></Pressable>; return glass ? <GlassView isInteractive tintColor={primary ? '#1BAAFF' : undefined} colorScheme={c.bg === '#FFFFFF' ? 'light' : 'dark'} style={{ borderRadius: 26 }}>{content}</GlassView> : content; }
export function Glyph({ label, icon, onPress, active = false, disabled = false, color }: { label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void; active?: boolean; disabled?: boolean; color?: string }) { const c = usePalette(); return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={onPress} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: disabled ? .35 : 1 }}><Ionicons name={icon} size={23} color={color ?? (active ? c.blue : c.text)} /></Pressable>; }
export function Heading({ title, back }: { title: string; back?: () => void }) { const c = usePalette(); return <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 8 }}>{back && <Glyph label="Back" icon="chevron-back" onPress={back} />}<Text style={{ color: c.text, fontSize: back ? 22 : 34, fontWeight: '700', flex: 1 }}>{title}</Text></View>; }
