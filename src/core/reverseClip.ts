import { Directory, File, Paths } from 'expo-file-system';
import native from '../../modules/my-module/src/MotionPulpExportModule';
import { id, reconcile, type Item, type Media, type Project } from './model';

const vault = new Directory(Paths.document, 'media');

export async function reverseClip(project: Project, targetId: string | undefined, latest: () => Project) {
  const clip = project.items.find(item => item.id === targetId);
  const media = project.media.find(entry => entry.id === clip?.mediaId);
  if (!clip || media?.type !== 'video' || !['video', 'overlay'].includes(clip.kind)) throw new Error('Select a video clip before reversing.');
  const span = clip.duration * (clip.speed ?? 1);
  const revise = (current: Project, changed: Media, sourceStart: number) => {
    const original = current.items.find(item => item.id === clip.id);
    if (current.id !== project.id || original?.mediaId !== media.id || original.sourceStart !== clip.sourceStart || original.speed !== clip.speed || original.duration !== clip.duration) {
      throw new Error('The clip changed before Reverse finished.');
    }
    const updated: Item = { ...original, mediaId: changed.id, sourceStart, reverse: undefined };
    return reconcile({ ...current, media: current.media.some(entry => entry.id === changed.id) ? current.media : [...current.media, changed],
      items: current.items.map(item => item.id === updated.id ? updated : item) });
  };
  if (media.reversedFrom) {
    const original = project.media.find(entry => entry.id === media.reversedFrom?.id);
    if (!original) throw new Error('The original video is no longer in this project.');
    const from = media.reversedFrom.start + Math.max(0, media.reversedFrom.duration - clip.sourceStart - span);
    return revise(latest(), original, from);
  }
  const existing = project.media.find(entry => entry.reversedFrom?.id === media.id && entry.reversedFrom.start === clip.sourceStart && entry.reversedFrom.duration === span && new File(entry.uri).exists);
  if (existing) return revise(latest(), existing, 0);
  vault.create({ idempotent: true, intermediates: true });
  const key = id();
  const file = new File(vault, `${key}.mp4`);
  try {
    await native.reverseVideoAsync(media.uri, clip.sourceStart, span, file.uri);
    const [size, duration] = await Promise.all([native.videoDisplaySizeAsync(file.uri), native.mediaDurationAsync(file.uri)]);
    if (!file.exists || !Number.isFinite(duration) || duration + .02 < span) throw new Error('The reversed video ended before the selected clip.');
    return revise(latest(), { id: key, uri: file.uri, name: `${media.name.replace(/\.[^.]+$/, '')} · Reversed`, type: 'video', duration, ...size, displaySizeVerified: true,
      reversedFrom: { id: media.id, start: clip.sourceStart, duration: span } }, 0);
  } catch (error) {
    if (file.exists) file.delete();
    throw error;
  }
}
