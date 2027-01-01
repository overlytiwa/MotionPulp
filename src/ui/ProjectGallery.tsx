import { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Project, end, id } from '@/core/model';
import { useProjects } from '@/state/projects';
import { Action, Glyph, usePalette } from './primitives';
import { MediaThumb } from './MediaThumb';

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
  const { fontScale } = useWindowDimensions();
  const columns = fontScale > 1.45 ? 1 : 2;
  const [query, setQuery] = useState(''), [search, setSearch] = useState(false);
  const [order, setOrder] = useState<(typeof orders)[number]>(orders[0]), [sort, setSort] = useState(false);
  const [details, setDetails] = useState<string>(), [name, setName] = useState('');
  const project = store.projects.find(project => project.id === details);
  const list = useMemo(() => store.projects.filter(p => (!favorites || p.favorite) && p.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) =>
    order === 'Name' ? a.name.localeCompare(b.name) : order === 'Longest first' ? end(b) - end(a) : b.updatedAt - a.updatedAt), [store.projects, favorites, query, order]);
  const close = () => { setDetails(undefined); setSort(false); };
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <View style={{ minHeight: android ? 68 : 64, paddingHorizontal: android ? 16 : 20, flexDirection: 'row', alignItems: 'center' }}>
      {search ? <TextInput autoFocus value={query} onChangeText={setQuery} accessibilityLabel="Search projects" placeholder="Search projects" placeholderTextColor={c.muted} style={{ flex: 1, minHeight: 48, fontSize: 17, color: c.text }} /> :
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: android ? 24 : 34, fontWeight: android ? '400' : '700' }}>{favorites ? 'Favorites' : 'Projects'}</Text>}
      <Glyph label={search ? 'Close search' : 'Search projects'} icon={search ? 'close' : 'search'} onPress={() => { setSearch(!search); setQuery(''); }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Sort projects" onPress={() => setSort(true)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginEnd: -8 }}><MaterialIcons name="sort" size={23} color={c.text} /></Pressable>
    </View>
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
          <MaterialIcons name="more-vert" size={21} color={c.muted} />
        </Pressable>
      </View>} />
    {!favorites && <View style={{ position: 'absolute', end: 16, bottom: 16 }}>
      {android ? <Pressable accessibilityRole="button" onPress={() => router.push('/picker')} android_ripple={{ color: c.onTonal + '18' }} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, height: 56, paddingHorizontal: 16, backgroundColor: c.tonal, elevation: 3, borderRadius: 16 }}>
        <MaterialIcons name="add" size={23} color={c.onTonal} /><Text style={{ color: c.onTonal, fontSize: 15, fontWeight: '600' }}>Create project</Text>
      </Pressable> : <Action icon="add" label="Create project" primary onPress={() => router.push('/picker')} />}
    </View>}
    <Modal visible={sort || !!project} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' }}>
        <Pressable accessibilityLabel="Dismiss" onPress={close} style={{ flex: 1 }} />
        <View style={{ paddingHorizontal: 24, paddingBottom: bottom + 12, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.panel }}>
          <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.muted, opacity: .6, alignSelf: 'center', marginTop: 7 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
            <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: 22 }}>{sort ? 'Sort projects' : 'Project Details'}</Text>
            <Glyph icon="close" label="Close" onPress={close} />
            {project && <Action icon="checkmark" label="Save" primary onPress={() => { store.save({ ...project, name: name.trim() || project.name }); close(); }} />}
          </View>
          {sort && orders.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === order }} onPress={() => { setOrder(value); close(); }} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontSize: 16 }}>{value}</Text><MaterialIcons name={value === order ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={value === order ? c.blue : c.muted} />
          </Pressable>)}
          {project && <>
            <ProjectCover project={project} large />
            <Text style={{ color: c.muted, textAlign: 'center', marginVertical: 14 }}>{projectDate(project.updatedAt)} · {duration(project)}</Text>
            <TextInput value={name} onChangeText={setName} accessibilityLabel="Project name" selectTextOnFocus style={{ color: c.text, borderWidth: 1, borderColor: c.muted, borderRadius: 5, paddingHorizontal: 14, minHeight: 48, fontSize: 16 }} />
            <Action icon={project.favorite ? 'heart' : 'heart-outline'} label={project.favorite ? 'Remove from Favorites' : 'Add to Favorites'} onPress={() => store.save({ ...project, favorite: !project.favorite })} />
            <Action icon="copy-outline" label="Duplicate project" onPress={() => { const now = Date.now(); store.save({ ...project, id: id(), name: `${project.name} copy`, favorite: false, createdAt: now, updatedAt: now }); close(); }} />
            <Action icon="trash-outline" label="Delete project" onPress={() => Alert.alert('Delete project?', project.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { store.remove(project.id); close(); } }])} />
          </>}
        </View>
      </View>
    </Modal>
  </View>;
}
