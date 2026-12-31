import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Media, id } from './model';
const vault = new Directory(Paths.document, 'media');
export async function chooseMedia(type: 'video' | 'image'): Promise<Media[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [type === 'video' ? 'videos' : 'images'], allowsMultipleSelection: true, quality: 1, videoExportPreset: ImagePicker.VideoExportPreset.Passthrough });
  if (result.canceled) return [];
  vault.create({ idempotent: true, intermediates: true });
  return result.assets.map(asset => {
    const name = asset.fileName ?? `${type}-${Date.now()}`;
    const ext = name.includes('.') ? name.split('.').pop() : type === 'video' ? 'mov' : 'jpg';
    const target = new File(vault, `${id()}.${ext}`);
    new File(asset.uri).copy(target);
    return { id: id(), uri: target.uri, type, name, duration: type === 'video' ? Math.max(.2, (asset.duration ?? 0) / 1000) : 4, width: asset.width, height: asset.height };
  });
}
