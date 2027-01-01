import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Media, id } from './model';
import { createAudioPlayer } from 'expo-audio';

const vault = new Directory(Paths.document, 'media');

export async function audioDuration(uri: string): Promise<number> {
  const player = createAudioPlayer({ uri });
  try {
    if (player.isLoaded && player.duration > 0) return player.duration;
    return await new Promise<number>(resolve => {
      let settled = false;
      const done = (value: number) => { if (settled) return; settled = true; listener.remove(); clearTimeout(timer); resolve(value); };
      const listener = player.addListener('playbackStatusUpdate', status => { if (status.isLoaded && status.duration > 0) done(status.duration); });
      const timer = setTimeout(() => done(0), 8000);
    });
  } finally { player.remove(); }
}

export async function chooseAudio(): Promise<Media[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  vault.create({ idempotent: true, intermediates: true });
  return Promise.all(result.assets.map(async asset => {
    const extension = asset.name.split('.').pop()?.toLowerCase() || 'm4a';
    const target = new File(vault, `${id()}.${extension}`);
    await new File(asset.uri).copy(target);
    return { id: id(), uri: target.uri, type: 'audio' as const, name: asset.name, duration: await audioDuration(target.uri) };
  }));
}

export async function keepRecordedAudio(uri: string): Promise<Media> {
  vault.create({ idempotent: true, intermediates: true });
  const target = new File(vault, `${id()}.m4a`);
  await new File(uri).copy(target);
  return { id: id(), uri: target.uri, type: 'audio', name: `Voice recording ${new Date().toLocaleTimeString()}`, duration: 0 };
}
