import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { FREE_FONTS, type FreeFont } from '@/core/fontCatalog';
import { importedFonts, importCustomFont, installFreeFont, isFreeFontInstalled, loadProjectFont, previewFreeFont, type InstalledFont } from '@/core/fonts';
import { GlassControl, Glyph, usePalette } from './primitives';
import { NativePanel } from './NativePanel';
import { useTheme } from '@/state/theme';

type Entry = { id: string; label: string; catalog?: FreeFont; local?: InstalledFont };
const leading = ['Inter', 'Roboto', 'Bebas Neue', 'Playfair Display', 'Montserrat', 'Lora', 'Archivo', 'Anton'];
const catalog = [...leading.flatMap(name => FREE_FONTS.filter(font => font.family === name)), ...FREE_FONTS.filter(font => !leading.includes(font.family))];

function FontRow({ entry, onPress, disabled }: { entry: Entry; onPress: () => void; disabled: boolean }) {
  const c = usePalette();
  const [preview, setPreview] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const load = entry.local ? loadProjectFont(entry.local.family, entry.local.uri).then(() => entry.local!.family) : previewFreeFont(entry.catalog!);
    void load.then(family => { if (active) setPreview(family); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [entry.id]);
  const installed = !!entry.local || !!entry.catalog && isFreeFontInstalled(entry.catalog);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Use ${entry.label}`} onPress={onPress} disabled={disabled}
    style={{ minHeight: Platform.OS === 'ios' ? 48 : 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderBottomWidth: .5, borderColor: c.line }}>
    <Text numberOfLines={2} style={{ flex: 1, fontFamily: preview, fontSize: 16, color: c.text }}>{entry.label}</Text>
    <Text style={{ fontSize: 12, color: c.muted }}>{installed ? 'Installed' : failed ? 'Preview offline' : preview ? 'Available' : 'Loading'}</Text>
  </Pressable>;
}

export function FontPanel({ visible, onClose, onSelect }: { visible: boolean; onClose: () => void; onSelect: (font: InstalledFont) => boolean }) {
  const c = usePalette(), { dark } = useTheme(), ios = Platform.OS === 'ios';
  const { height } = useWindowDimensions();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState<InstalledFont[]>(importedFonts);
  useEffect(() => { if (visible) { setSearch(''); setCustom(importedFonts()); } }, [visible]);
  const entries = useMemo<Entry[]>(() => ([
    ...custom.map(font => ({ id: font.family, label: font.name, local: font })),
    ...catalog.map(font => ({ id: font.family, label: font.family, catalog: font })),
  ]).filter(font => font.label.toLowerCase().includes(search.trim().toLowerCase())), [search, custom]);
  const apply = async (entry?: Entry) => {
    if (busy) return;
    setBusy(true);
    try {
      const font = entry?.local ?? (entry?.catalog ? await installFreeFont(entry.catalog) : await importCustomFont());
      if (font && onSelect(font)) onClose();
    } catch (error) { Alert.alert('Could not open font', error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  const upload = <Pressable accessibilityRole="button" accessibilityLabel="Import a TTF or OTF font" onPress={() => void apply()} disabled={busy}
    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
    {ios ? <Ionicons name="share-outline" size={23} color={c.text} /> : <MaterialIcons name="file-upload" size={22} color={c.blue} />}
  </Pressable>;
  return <NativePanel visible={visible} onDismiss={onClose} fraction={.69}>
    <View style={{ paddingHorizontal: ios ? 17 : 24, paddingBottom: 16, maxHeight: height * .68, minHeight: height * .58 }}>
      <View style={{ minHeight: 51, flexDirection: 'row', alignItems: 'center' }}>
        {ios && <GlassControl style={{ borderRadius: 24 }}><Glyph label="Close Fonts" icon="close" onPress={onClose} /></GlassControl>}
        <Text accessibilityRole="header" style={{ flex: 1, textAlign: ios ? 'center' : 'left', color: c.text, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400' }}>Fonts</Text>
        {ios ? <View style={{ width: 48 }} /> : <Glyph label="Close Fonts" icon="close" onPress={onClose} />}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 7 }}>
        <TextInput accessibilityLabel="Search font families" placeholder={`Search ${FREE_FONTS.length + custom.length} font families`} value={search} onChangeText={setSearch}
          autoCapitalize="none" autoCorrect={false} placeholderTextColor={c.muted}
          style={{ flex: 1, minHeight: 47, backgroundColor: c.bg, borderRadius: ios ? 13 : 5, borderWidth: 1, borderColor: ios ? c.line : c.muted, color: c.text, paddingHorizontal: 13, fontSize: 16 }} />
        {ios ? <GlassControl style={{ borderRadius: 22 }}>{upload}</GlassControl> : upload}
      </View>
      <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, margin: 10 }}>Choose a font or import a TTF or OTF file.</Text>
      {busy && <ActivityIndicator accessibilityLabel="Opening font" color={c.blue} />}
      <FlatList data={entries} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" initialNumToRender={8} maxToRenderPerBatch={5}
        style={{ flex: 1, backgroundColor: ios && dark ? '#303036' : c.bg, borderRadius: ios ? 18 : 12 }} contentContainerStyle={{ paddingHorizontal: 16 }}
        renderItem={({ item }) => <FontRow entry={item} disabled={busy} onPress={() => void apply(item)} />} />
    </View>
  </NativePanel>;
}
