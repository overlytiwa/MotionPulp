import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { chooseMedia } from '@/core/import';
import { reconcile } from '@/core/model';
import { useProjects } from '@/state/projects';
import { Action, Heading, usePalette } from '@/ui/primitives';
export default function Picker() {
  const router = useRouter(), store = useProjects(), c = usePalette();
  const [name, setName] = useState('Untitled Project'), [type, setType] = useState<'video' | 'image'>('video'), [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<Awaited<ReturnType<typeof chooseMedia>>>([]);
  const choose = async () => { try { setBusy(true); const items = await chooseMedia(type); setMedia(x => [...x, ...items]); } catch (e) { Alert.alert('Could not import media', String(e)); } finally { setBusy(false); } };
  const create = (empty: boolean) => { const p = store.create(name.trim() || 'Untitled Project'); const next = reconcile({ ...p, media: empty ? [] : media }); store.save(next); router.replace({ pathname: '/project/[id]', params: { id: p.id } }); };
  return <View style={{ flex: 1, backgroundColor: c.bg, padding: 18, gap: 16 }}><Heading title="New Project" back={() => router.back()} />
    <TextInput value={name} onChangeText={setName} accessibilityLabel="Project name" style={{ backgroundColor: c.surface, color: c.text, borderRadius: 12, padding: 15, fontSize: 16 }} />
    <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Action label="Videos" onPress={() => setType('video')} primary={type === 'video'} /></View><View style={{ flex: 1 }}><Action label="Images" onPress={() => setType('image')} primary={type === 'image'} /></View></View>
    <Action label={`Choose ${type}s from device`} icon="images-outline" onPress={choose} />
    {busy && <ActivityIndicator color={c.blue} />}
    <Text style={{ color: c.muted }}>{media.length ? `${media.length} selected. These will be added to the project library.` : 'Choose media from your device, or start empty.'}</Text>
    <View style={{ flex: 1 }} /><Action label="Create Project" primary onPress={() => create(false)} /><Action label="Start empty" onPress={() => create(true)} />
  </View>;
}
