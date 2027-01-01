import * as DocumentPicker from 'expo-document-picker';
import * as Font from 'expo-font';
import { Directory, File, Paths } from 'expo-file-system';
import { FreeFont } from './fontCatalog';
import { id } from './model';
import { getPreference, setPreference } from '@/state/theme';

const folder = new Directory(Paths.document, 'fonts');
const previews = new Directory(Paths.cache, 'font-previews');
const loaded = new Set<string>();
const fontKey = (family: string) => `motionpulp-${family.replace(/[^a-zA-Z0-9]/g, '-')}`;
export type InstalledFont = { family: string; uri: string; name: string };
const freeFileName = (font: FreeFont) => `${font.family.replace(/[^a-zA-Z0-9]/g, '-')}.ttf`;
const fontFile = (font: FreeFont) => new File(folder, freeFileName(font));
const pendingPreviews = new Map<string, Promise<string>>();

export const isFreeFontInstalled = (font: FreeFont) => fontFile(font).exists && fontFile(font).size > 1024;

export function importedFonts(): InstalledFont[] {
  try { return (JSON.parse(getPreference('importedFonts', '[]')) as InstalledFont[]).filter(font => new File(font.uri).exists); }
  catch { return []; }
}

export function previewFreeFont(font: FreeFont) {
  const family = `preview-${fontKey(font.family)}`;
  if (loaded.has(family)) return Promise.resolve(family);
  const pending = pendingPreviews.get(family);
  if (pending) return pending;
  const operation = (async () => {
    previews.create({ idempotent: true, intermediates: true });
    const file = isFreeFontInstalled(font) ? fontFile(font) : new File(previews, freeFileName(font));
    if (!file.exists) await File.downloadFileAsync(font.file, file, { idempotent: true });
    if (file.size < 1024) { file.delete(); throw new Error('Font preview could not be loaded.'); }
    await loadProjectFont(family, file.uri);
    return family;
  })().finally(() => pendingPreviews.delete(family));
  pendingPreviews.set(family, operation);
  return operation;
}

export async function installFreeFont(font: FreeFont) {
  folder.create({ idempotent: true, intermediates: true });
  const file = fontFile(font);
  const preview = new File(previews, freeFileName(font));
  if (!file.exists) {
    if (preview.exists && preview.size > 1024) await preview.copy(file);
    else await File.downloadFileAsync(font.file, file, { idempotent: true });
  }
  if (file.size < 1024) { file.delete(); throw new Error('The font download was incomplete.'); }
  const family = fontKey(font.family);
  if (!loaded.has(family)) { await Font.loadAsync({ [family]: file.uri }); loaded.add(family); }
  return { family, uri: file.uri, name: font.family };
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
  try { await loadProjectFont(family, target.uri); }
  catch (error) {
    if (target.exists) target.delete();
    throw error;
  }
  const font = { family, uri: target.uri, name: asset.name.replace(/\.[^.]+$/, '') };
  setPreference('importedFonts', JSON.stringify([...importedFonts(), font]));
  return font;
}

export async function loadProjectFont(family: string, uri: string) {
  if (loaded.has(family)) return;
  const file = new File(uri);
  if (!file.exists) throw new Error('A project font file is missing.');
  await Font.loadAsync({ [family]: uri });
  loaded.add(family);
}
