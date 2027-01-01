import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Media, id } from './model';

export type VisualType = 'video' | 'image';
export type VisualSource = {
  id: string;
  type: VisualType;
  name: string;
  previewUri: string;
  duration: number;
  width?: number;
  height?: number;
  resolve?: () => Promise<string>;
};

const vault = new Directory(Paths.document, 'media');

export async function selectVisualSources(type: VisualType): Promise<VisualSource[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: [type === 'video' ? 'videos' : 'images'],
    allowsMultipleSelection: true,
    quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
  });
  return result.canceled ? [] : result.assets.map(asset => ({
    id: asset.assetId ?? asset.uri,
    previewUri: asset.uri,
    type,
    name: asset.fileName ?? (type === 'video' ? 'Video' : 'Image'),
    duration: (asset.duration ?? 0) / 1000,
    width: asset.width,
    height: asset.height,
  }));
}

export async function importVisualSources(sources: VisualSource[]): Promise<Media[]> {
  vault.create({ idempotent: true, intermediates: true });
  const staged: File[] = [];
  const imported: Media[] = [];
  try {
    for (const source of sources) {
      const uri = source.resolve ? await source.resolve() : source.previewUri;
      const ext = source.name.match(/\.([a-z0-9]{2,8})$/i)?.[1] ?? (source.type === 'video' ? 'mp4' : 'jpg');
      const key = id();
      const target = new File(vault, `${key}.${ext}`);
      staged.push(target);
      await new File(uri).copy(target);

      let { width, height } = source;
      if (source.type === 'video') {
        const { default: native } = await import('../../modules/my-module/src/MotionPulpExportModule');
        try {
          ({ width, height } = await native.videoDisplaySizeAsync(target.uri));
        } catch (error) {
          throw new Error('Could not read the display dimensions of ' + source.name, { cause: error });
        }
      }
      imported.push({
        id: key,
        uri: target.uri,
        type: source.type,
        name: source.name,
        duration: source.type === 'video' ? Math.max(.2, source.duration) : 4,
        width,
        height,
        displaySizeVerified: source.type === 'video',
      });
    }
    return imported;
  } catch (error) {
    for (const file of staged) {
      try { if (file.exists) file.delete(); } catch { /* Preserve the original import error. */ }
    }
    throw error;
  }
}
