import { useMemo, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Ionicons } from '@expo/vector-icons';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Project, end, id } from '@/core/model';
import { useProjects } from '@/state/projects';
import { GlassControl, Glyph, usePalette } from './primitives';
import { MediaThumb } from './MediaThumb';
import { NativePanel } from './NativePanel';
import { useTheme } from '@/state/theme';

function cover(project: Project) {
  const first = [...project.items].sort((a, b) => a.start - b.start).find(item => item.kind === 'video' || item.kind === 'image');
  return { media: project.media.find(m => m.id === first?.mediaId) ?? project.media.find(m => m.type !== 'audio'), time: first?.sourceStart };
}
function duration(project: Project) {
  const seconds = Math.floor(end(project));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function projectDate(time: number) {
  const date = new Date(time);
  const today = new Date();
  if (today.toDateString() === date.toDateString()) return `Today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  today.setDate(today.getDate() - 1);
  return today.toDateString() === date.toDateString() ? 'Yesterday' : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}
function ProjectCover({ project, large = false }: { project: Project; large?: boolean }) {
  const c = usePalette(), android = Platform.OS === 'android';
  const source = cover(project);
  return <View style={{ aspectRatio: large ? 1.85 : 1.43, borderRadius: android ? 12 : 16, backgroundColor: c.track, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
    <MaterialIcons name="movie" size={28} color={c.muted} />
    <MediaThumb {...source} style={{ position: 'absolute', inset: 0 }} />
    {project.favorite && <MaterialIcons name="favorite" size={15} color="white" style={{ position: 'absolute', bottom: 10, left: 10, textShadowColor: '#000', textShadowRadius: 4 }} />}
    <Text style={{ position: 'absolute', bottom: 8, right: 9, color: source.media ? '#FFF' : c.muted, fontSize: 12, fontWeight: '600', textShadowColor: source.media ? '#000' : 'transparent', textShadowRadius: 4 }}>{duration(project)}</Text>
  </View>;
}
const orders = ['Recently edited', 'Name', 'Longest first'] as const;

export function ProjectGallery({ favorites = false }: { favorites?: boolean }) {
  const router = useRouter(), store = useProjects(), c = usePalette(), android = Platform.OS === 'android';
  const bottom = useSafeAreaInsets().bottom;
  const { fontScale, height } = useWindowDimensions();
  const { dark } = useTheme();
  const columns = fontScale > 1.45 ? 1 : 2;
  const [query, setQuery] = useState(''), [search, setSearch] = useState(false);
  const [order, setOrder] = useState<(typeof orders)[number]>(orders[0]), [sort, setSort] = useState(false);
  const [details, setDetails] = useState<string>(), [name, setName] = useState('');
  const project = store.projects.find(project => project.id === details);
  const list = useMemo(() => store.projects.filter(p => (!favorites || p.favorite) && p.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) =>
    order === 'Name' ? a.name.localeCompare(b.name) : order === 'Longest first' ? end(b) - end(a) : b.updatedAt - a.updatedAt), [store.projects, favorites, query, order]);
  const close = () => { setDetails(undefined); setSort(false); };
  const create = () => router.push('/picker');
  const save = () => { if (project) store.save({ ...project, name: name.trim() || project.name }); close(); };
  const duplicate = () => {
    if (!project) return;
    const now = Date.now();
    store.save({ ...project, id: id(), name: `${project.name} copy`, favorite: false, createdAt: now, updatedAt: now });
    close();
  };
  const remove = () => {
    if (!project) return;
    Alert.alert('Delete project?', project.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { store.remove(project.id); close(); } },
    ]);
  };
  const detailsAction = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, destructive = false) => {
    const color = destructive ? (dark ? '#FF8787' : '#BA1A32') : android ? c.blue : c.text;
    const content = <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ minHeight: 47, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
      <Ionicons name={icon} size={18} color={color} /><Text style={{ color, fontSize: android ? 14 : 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>;
    return android || destructive ? content : <GlassControl style={{ borderRadius: 24, backgroundColor: isLiquidGlassAvailable() ? 'transparent' : c.surface }}>{content}</GlassControl>;
  };
  const controls = <View style={{ flexDirection: 'row', alignItems: 'center' }}>
    <Glyph label={search ? 'Close search' : 'Search projects'} icon={search ? 'close' : 'search'} onPress={() => { setSearch(!search); setQuery(''); }} />
    <Pressable accessibilityRole="button" accessibilityLabel="Sort projects" onPress={() => setSort(true)} style={{ width: android ? 48 : 44, height: 48, alignItems: 'center', justifyContent: 'center', marginEnd: android ? -8 : 0 }}>
      {android ? <MaterialIcons name="sort" size={23} color={c.text} /> : <Ionicons name="filter-outline" size={23} color={c.text} />}
    </Pressable>
  </View>;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <View style={{ minHeight: android ? 68 : 64, paddingHorizontal: android ? 16 : 20, flexDirection: 'row', alignItems: 'center' }}>
      {search ? <TextInput autoFocus value={query} onChangeText={setQuery} accessibilityLabel="Search projects" placeholder="Search projects" placeholderTextColor={c.muted} style={{ flex: 1, minHeight: 48, fontSize: 17, color: c.text }} /> :
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: android ? 24 : 34, fontWeight: android ? '400' : '700' }}>{favorites ? 'Favorites' : 'Projects'}</Text>}
      {android ? controls : <GlassControl style={{ borderRadius: 24, backgroundColor: isLiquidGlassAvailable() ? 'transparent' : c.surface }}>{controls}</GlassControl>}
    </View>
    {!android && !favorites && <GlassControl tint="#1BAAFF" style={{ borderRadius: 28, marginHorizontal: 20, marginTop: 6, marginBottom: 15, backgroundColor: isLiquidGlassAvailable() ? 'transparent' : '#1BAAFF' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Create Project" onPress={create}
        style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14 }}>
        <Ionicons name="add" color="#032439" size={25} /><Text style={{ color: '#032439', fontSize: 17, fontWeight: '600' }}>Create Project</Text>
      </Pressable>
    </GlassControl>}
    <FlatList key={columns} data={list} keyExtractor={p => p.id} numColumns={columns} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: android ? 16 : 20, paddingTop: 8, paddingBottom: 88, gap: 17 }}
      columnWrapperStyle={columns === 2 ? { gap: 12 } : undefined}
      ListEmptyComponent={<View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 9, paddingBottom: 26 }}>
        <MaterialIcons name={query ? 'search' : favorites ? 'favorite-border' : 'folder-open'} color={c.muted} size={32} />
        <Text style={{ color: c.text, fontSize: 19, fontWeight: '600' }}>{query ? 'No matching projects' : favorites ? 'No favorites yet' : 'No projects yet'}</Text>
        <Text style={{ color: c.muted, fontSize: 14 }}>{query ? 'Try a different search.' : favorites ? 'Favorite a project to find it here.' : 'Create a project to start editing.'}</Text>
      </View>}
      renderItem={({ item }) => <View style={{ flex: 1, maxWidth: columns === 2 ? '49%' : undefined }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.name}`} onPress={() => router.push({ pathname: '/project/[id]', params: { id: item.id } })}>
          <ProjectCover project={item} />
          <View style={{ paddingTop: 8, paddingStart: 2, paddingEnd: 38 }}>
            <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: c.text }}>{item.name}</Text>
            <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13, marginTop: 3 }}>{projectDate(item.updatedAt)}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Project details for ${item.name}`} onPress={() => { setName(item.name); setDetails(item.id); }} style={{ position: 'absolute', end: -5, bottom: -2, width: 48, height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingEnd: 5 }}>
          <MaterialIcons name={android ? 'more-vert' : 'more-horiz'} size={21} color={c.muted} />
        </Pressable>
      </View>} />
    {android && !favorites && <View style={{ position: 'absolute', end: 16, bottom: 16 }}>
      <Pressable accessibilityRole="button" onPress={create} android_ripple={{ color: c.onTonal + '18' }} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 56, paddingHorizontal: 16, backgroundColor: c.tonal, elevation: 3, borderRadius: 16 }}>
        <MaterialIcons name="add" size={23} color={c.onTonal} /><Text style={{ color: c.onTonal, fontSize: 15, fontWeight: '600' }}>Create project</Text>
      </Pressable>
    </View>}
    <NativePanel visible={sort || !!project} onDismiss={close} fraction={sort ? .37 : .60}>
      <View style={{ maxHeight: height * .84, flexShrink: 1, paddingHorizontal: android ? 24 : 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: android ? 0 : 6, paddingBottom: 11 }}>
          {!android && <GlassControl style={{ borderRadius: 24, backgroundColor: isLiquidGlassAvailable() ? 'transparent' : c.surface }}><Glyph icon="close" label="Close" onPress={close} /></GlassControl>}
          <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: android ? 21 : 17, fontWeight: android ? '400' : '600', textAlign: android ? 'left' : 'center' }}>{sort ? 'Sort projects' : 'Project Details'}</Text>
          {android && <Glyph icon="close" label="Close" onPress={close} />}
          {project ? <GlassControl tint="#1BAAFF" style={{ borderRadius: 24, backgroundColor: !android && isLiquidGlassAvailable() ? 'transparent' : android ? c.blue : '#1BAAFF' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Save project details" onPress={save} style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark" color={android ? c.onPrimary : '#032439'} size={24} />
            </Pressable>
          </GlassControl> : !android && <View style={{ width: 48 }} />}
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: android ? 18 : bottom + 9 }}>
          {sort && orders.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === order }} onPress={() => { setOrder(value); close(); }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontSize: 16 }}>{value}</Text><MaterialIcons name={value === order ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={value === order ? c.blue : c.muted} />
          </Pressable>)}
          {project && <>
            <ProjectCover project={project} large />
            <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 16 }}>{projectDate(project.updatedAt)} · {duration(project)}</Text>
            <View style={{ minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, borderWidth: android || dark ? 1 : 0, borderColor: c.muted, borderRadius: android ? 5 : 15, backgroundColor: android ? 'transparent' : dark ? c.track : '#FFFFFF' }}>
              <Text style={{ color: c.muted, fontSize: 16 }}>Name</Text>
              <TextInput value={name} onChangeText={setName} accessibilityLabel="Project name" selectTextOnFocus maxLength={48} onSubmitEditing={save}
                returnKeyType="done" style={{ flex: 1, minHeight: 46, color: c.text, fontSize: 16, textAlign: 'right' }} />
            </View>
            <View style={{ gap: 9, paddingTop: 16 }}>
              {detailsAction(project.favorite ? 'heart' : 'heart-outline', project.favorite ? 'Remove from Favorites' : 'Add to Favorites', () => store.save({ ...project, favorite: !project.favorite }))}
              {detailsAction('copy-outline', 'Duplicate project', duplicate)}
              {detailsAction('trash-outline', 'Delete project', remove, true)}
            </View>
          </>}
        </ScrollView>
      </View>
    </NativePanel>
  </View>;
}
