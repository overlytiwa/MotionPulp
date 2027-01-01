import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Media, Project, id, reconcile } from './model';
import { applyTool } from './commands';
import native from '../../modules/my-module/src/MotionPulpExportModule';

const vault = new Directory(Paths.document, 'media');

async function saveAudio(name: string, extension: string, write: (target: File) => void | Promise<void>): Promise<Media> {
  vault.create({ idempotent: true, intermediates: true });
  const key = id();
  const target = new File(vault, `${key}.${extension}`);
  try {
    await write(target);
    if (!target.exists || !target.size) throw new Error('No audio was saved.');
    const duration = await native.mediaDurationAsync(target.uri);
    if (!Number.isFinite(duration) || duration < .1) throw new Error('The audio is too short.');
    return { id: key, uri: target.uri, type: 'audio', name, duration };
  } catch (error) {
    if (target.exists) target.delete();
    throw error;
  }
}

export function discardAudio(media: Media) {
  const file = new File(media.uri);
  if (file.exists) file.delete();
}

export async function chooseAudio(): Promise<Media[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  const media: Media[] = [];
  try {
    for (const asset of result.assets) {
      const extension = asset.name.match(/\.([a-z\d]{1,6})$/i)?.[1].toLowerCase() ?? 'm4a';
      media.push(await saveAudio(asset.name, extension, target => new File(asset.uri).copy(target)));
    }
    return media;
  } catch (error) {
    media.forEach(discardAudio);
    throw error;
  }
}

export function keepRecordedAudio(uri: string): Promise<Media> {
  return saveAudio(`Voice recording ${new Date().toLocaleTimeString()}`, 'm4a', target => new File(uri).copy(target));
}

export function extractAudioFromMedia(media: Media): Promise<Media> {
  return saveAudio(`${media.name.replace(/\.[^.]+$/, '')} audio`, 'm4a', target => native.extractAudioAsync(media.uri, target.uri));
}

export async function extractClipAudio(project: Project, targetId?: string, latest = () => project) {
  const target = project.items.find(item => item.id === targetId);
  const source = project.media.find(media => media.id === target?.mediaId);
  if (!target || source?.type !== 'video' || !['video', 'overlay'].includes(target.kind)) {
    throw new Error('Select a video with audio.');
  }
  const audio = await extractAudioFromMedia(source);
  try {
    const current = latest();
    if (current.id !== project.id || current.items.find(item => item.id === targetId)?.mediaId !== source.id) {
      throw new Error('The source clip changed during extraction.');
    }
    return applyTool({ ...current, media: [...current.media, audio] }, { tool: 'extractAudio', targetId, mediaId: audio.id });
  } catch (error) {
    discardAudio(audio);
    throw error;
  }
}

export async function reduceClipNoise(project: Project, targetId: string | undefined, latest: () => Project) {
  const target = project.items.find(item => item.id === targetId);
  const source = project.media.find(media => media.id === target?.mediaId);
  if (!target || !source || source.type === 'image') throw new Error('Select a clip with audio.');
  const extracted = source.type === 'video' ? await extractAudioFromMedia(source) : undefined;
  try {
    const input = extracted ?? source;
    const clean = await saveAudio(`${input.name.replace(/\.[^.]+$/, '')} · Noise reduced`, 'm4a', file => native.cleanAudioAsync(input.uri, file.uri));
    try {
      const current = latest();
      const selected = current.items.find(item => item.id === targetId && item.mediaId === source.id);
      if (!selected || current.id !== project.id) throw new Error('The source clip changed while processing.');
      const next = { ...current, media: [...current.media, clean] };
      if (source.type === 'video') return applyTool(next, { tool: 'extractAudio', targetId, mediaId: clean.id });
      if (clean.duration + .02 < selected.sourceStart + selected.duration * (selected.speed ?? 1)) throw new Error('The cleaned audio is shorter than the selected range.');
      return reconcile({ ...next, items: next.items.map(item => item.id === targetId ? { ...item, mediaId: clean.id, reduceNoise: undefined } : item) });
    } catch (error) {
      discardAudio(clean);
      throw error;
    }
  } finally { if (extracted) discardAudio(extracted); }
}
