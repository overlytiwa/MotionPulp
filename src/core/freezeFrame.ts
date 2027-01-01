import { Directory, File, Paths } from 'expo-file-system';
import { type Project, id, insertFreezeFrame } from './model';

export async function renderFreezeFrame(project: Project, clipId: string | undefined, time: number, latest: () => Project) {
  const clip = project.items.find(item => item.id === clipId);
  const media = project.media.find(item => item.id === clip?.mediaId);
  if (!clip || media?.type !== 'video' || time < clip.start || time >= clip.start + clip.duration) {
    throw new Error('Put the playhead inside a selected video clip.');
  }
  const folder = new Directory(Paths.document, 'media');
  folder.create({ idempotent: true, intermediates: true });
  const key = id();
  const file = new File(folder, `${key}.mp4`);
  const { default: native } = await import('../../modules/my-module/src/MotionPulpExportModule');
  try {
    const sourceTime = Math.min(media.duration - .016, clip.sourceStart + (time - clip.start) * (clip.speed ?? 1));
    await native.writeFreezeClipAsync(media.uri, Math.max(0, sourceTime), file.uri);
    const size = await native.videoDisplaySizeAsync(file.uri);
    const duration = await native.mediaDurationAsync(file.uri);
    const current = latest();
    if (current.id !== project.id || current.items.find(item => item.id === clipId) !== clip) throw new Error('The selected clip changed while saving the frame.');
    return insertFreezeFrame(current, clip, time, { id: key, uri: file.uri, type: 'video', name: 'Freeze frame', duration, ...size, displaySizeVerified: true });
  } catch (error) {
    if (file.exists) file.delete();
    throw error;
  }
}
