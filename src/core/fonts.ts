import * as DocumentPicker from 'expo-document-picker';
import * as Font from 'expo-font';
import { Directory, File, Paths } from 'expo-file-system';
import { FreeFont } from './fontCatalog';
import { id } from './model';

const folder = new Directory(Paths.document, 'fonts');
const loaded = new Set<string>();
const fontKey = (family: string) => `motionpulp-${family.replace(/[^a-zA-Z0-9]/g, '-')}`;

export async function installFreeFont(font: FreeFont) {
  folder.create({ idempotent: true, intermediates: true });
  const name = font.family.replace(/[^a-zA-Z0-9]/g, '-') + '.ttf';
  const file = new File(folder, name);
  if (!file.exists) await File.downloadFileAsync(font.file, file);
  if (file.size < 1024) { file.delete(); throw new Error('The font download was incomplete.'); }
  const family = fontKey(font.family);
  if (!loaded.has(family)) { await Font.loadAsync({ [family]: file.uri }); loaded.add(family); }
  return { family, uri: file.uri };
}

export async function importCustomFont() {
  const selected = await DocumentPicker.getDocumentAsync({ type: ['font/ttf', 'font/otf', 'application/x-font-ttf', 'application/x-font-opentype', 'application/octet-stream'], copyToCacheDirectory: true });
  if (selected.canceled) return null;
  const asset = selected.assets[0];
  if (!/\.(ttf|otf)$/i.test(asset.name)) throw new Error('Choose a .ttf or .otf font file.');
  folder.create({ idempotent: true, intermediates: true });
  const target = new File(folder, `${id()}-${asset.name.replace(/[^a-zA-Z0-9._-]/g, '-')}`);
  await new File(asset.uri).copy(target);
  const family = fontKey(target.name);
  await Font.loadAsync({ [family]: target.uri });
  loaded.add(family);
  return { family, uri: target.uri };
}

export async function loadProjectFont(family: string, uri: string) {
  if (loaded.has(family)) return;
  const file = new File(uri);
  if (!file.exists) throw new Error('A project font file is missing.');
  await Font.loadAsync({ [family]: uri });
  loaded.add(family);
}
