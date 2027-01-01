import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, LayoutAnimation, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { VideoView, useVideoPlayer } from 'expo-video';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { audioDuration, chooseAudio, keepRecordedAudio } from '@/core/audioImport';
import { Project, Item, Track, Adjustment, Crop, addToLibrary, effectiveCanvas, end, id, insertVideo, keyframeValue, layerPosition, moveItem, reconcile, reorderTrack, snappedMoveDelta, trim, visualLayers } from '@/core/model';
import { exportProject } from '@/core/export';
import { applyTool } from '@/core/commands';
import { runOneLocalEdit } from '@/core/localAI';
import { useProjects } from '@/state/projects';
import { Action, Glyph, Heading, usePalette } from '@/ui/primitives';
import { EditorTimeline, formatTime } from '@/ui/EditorTimeline';
import { MediaLibrary, LibraryMode } from '@/ui/MediaLibrary';
import { ControlPanel, CropHandles, CropRatios, FULL_CROP, ValueSlider } from '@/ui/ClipControls';
import { MediaThumb } from '@/ui/MediaThumb';
import { useTheme } from '@/state/theme';
import { AudioLayer } from '@/ui/AudioLayer';
import { FREE_FONTS } from '@/core/fontCatalog';
import { importCustomFont, installFreeFont, loadProjectFont } from '@/core/fonts';

const tools = ['Edit', 'Audio', 'Text', 'Overlay', 'Adjust', 'Aspect Ratio', 'Background'] as const;
const subtools: Record<string, string[]> = {
  Edit: ['Split', 'Volume', 'Delete', 'Speed', 'Beats', 'Crop', 'Duplicate', 'Replace', 'Overlay', 'Adjust clip', 'Opacity', 'Mirror', 'Rotate', 'Extract Audio', 'Reduce Noise', 'Freeze', 'Reverse', 'Mask', 'Trim start', 'Trim end'],
  Audio: ['Import audio', 'Extract from clip', 'Record', 'Insert audio'],
  Text: ['Add Text', 'Edit Text', 'Font family', 'Text color', 'Font size'],
  Overlay: ['Insert overlay', 'Layer order'],
  Adjust: ['Brightness', 'Contrast', 'Saturation', 'Brilliance', 'Sharpen', 'Clarity', 'Highlights', 'Shadows', 'Whites', 'Blacks', 'Temperature', 'Hue', 'Fade', 'Vignette', 'Grain'],
  'Aspect Ratio': ['Original', '9:16', '16:9', '1:1', '4:5', '4:3', '3:4', '21:9', 'Custom'],
  Background: ['Black', 'White', 'Custom color', 'Image'],
};
const unsupported = new Set(['Adjust', 'Adjust clip', 'Mask', 'Freeze', 'Reverse', 'Reduce Noise']);
const toolIcons: Record<string, keyof typeof Ionicons.glyphMap> = { Edit: 'cut-outline', Audio: 'musical-notes-outline', Text: 'text-outline', Overlay: 'layers-outline', Adjust: 'options-outline', 'Aspect Ratio': 'resize-outline', Background: 'color-palette-outline', Split: 'cut-outline', 'Trim start': 'return-up-back-outline', 'Trim end': 'return-up-forward-outline', Delete: 'trash-outline', Duplicate: 'copy-outline', Volume: 'volume-medium-outline', Speed: 'speedometer-outline', Beats: 'radio-button-on-outline', Crop: 'crop-outline', Replace: 'swap-horizontal-outline', 'Adjust clip': 'options-outline', Opacity: 'contrast-outline', Mirror: 'swap-horizontal-outline', Rotate: 'refresh-outline', 'Extract Audio': 'musical-note-outline', 'Reduce Noise': 'pulse-outline', Freeze: 'snow-outline', Reverse: 'play-back-outline', Mask: 'ellipse-outline', 'Import audio': 'folder-open-outline', 'Extract from clip': 'musical-note-outline', Record: 'mic-outline', 'Insert audio': 'add-outline', 'Add Text': 'add-outline', 'Edit Text': 'create-outline', 'Font family': 'text-outline', 'Text color': 'color-palette-outline', 'Font size': 'text-outline', 'Insert overlay': 'add-outline', 'Layer order': 'layers-outline' };
function ToolChoice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  if (!ios) {
    const material: Partial<Record<string, keyof typeof MaterialIcons.glyphMap>> = {
      Edit: 'content-cut', Split: 'content-cut', Text: 'title', Overlay: 'layers', Adjust: 'tune',
      'Aspect Ratio': 'aspect-ratio', Background: 'color-lens', Delete: 'delete-outline',
      Volume: 'volume-up', Speed: 'speed', Crop: 'crop', Replace: 'swap-horiz', Duplicate: 'content-copy',
    };
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={{ width: 71, height: 64, alignItems: 'center', justifyContent: 'center', gap: 5 }}>
      <View style={{ width: 64, height: 32, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? c.tonal : 'transparent' }}>
        {label === 'Audio' || label === 'Beats' ? <MaterialCommunityIcons name="waveform" size={24} color={active ? c.onTonal : c.muted} /> :
          material[label] ? <MaterialIcons name={material[label]} size={24} color={active ? c.onTonal : c.muted} /> : <Ionicons name={toolIcons[label] ?? 'ellipse-outline'} color={active ? c.onTonal : c.muted} size={22} />}
      </View>
      <Text numberOfLines={1} style={{ color: active ? c.onTonal : c.muted, fontSize: 12, fontWeight: '500' }}>{label}</Text>
    </Pressable>;
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress}
    style={{ width: 65, height: 64, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={toolIcons[label] ?? 'ellipse-outline'} size={24} color={active ? c.text : c.muted} /></Pressable>;
}
function ToolDock({ names, selected, onSelect }: { names: readonly string[]; selected: string; onSelect: (tool: string) => void }) {
  const c = usePalette(), { dark } = useTheme();
  const index = names.indexOf(selected);
  const translate = useRef(new Animated.Value(Math.max(0, index) * 65)).current;
  const ios = Platform.OS === 'ios';
  useEffect(() => {
    if (!ios || index < 0) return;
    const animation = Animated.timing(translate, { toValue: index * 65, duration: 285, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, ios, translate]);
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 8 }}>
    {ios && index >= 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 12, width: 57, height: 46, borderRadius: 25, transform: [{ translateX: translate }] }}>
      {isLiquidGlassAvailable() ? <GlassView colorScheme={dark ? 'dark' : 'light'} style={{ flex: 1, borderRadius: 25 }} /> : <View style={{ flex: 1, borderRadius: 25, backgroundColor: c.surface }} />}
    </Animated.View>}
    {names.map(name => <ToolChoice key={name} label={name} active={name === selected} onPress={() => onSelect(name)} />)}
  </ScrollView>;
}
function Preview({ uri, time, playing, speed = 1, volume = 1, crop, sourceRatio = 16 / 9, containerRatio = 16 / 9 }: { uri: string; time: number; playing: boolean; speed?: number; volume?: number; crop?: Crop; sourceRatio?: number; containerRatio?: number }) {
  const player = useVideoPlayer({ uri }, p => { p.loop = false; });
  useEffect(() => { if (Math.abs(player.currentTime - time) > .25) player.currentTime = time; }, [player, time]);
  useEffect(() => { if (playing) player.play(); else player.pause(); }, [player, playing]);
  useEffect(() => { player.playbackRate = speed; player.volume = volume; }, [player, speed, volume]);
  if (!crop) return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls={false} surfaceType="textureView" />;
  const ratio = sourceRatio * crop.width / crop.height;
  const width = Math.min(1, ratio / containerRatio);
  const height = Math.min(1, containerRatio / ratio);
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ width: `${width * 100}%`, height: `${height * 100}%`, overflow: 'hidden' }}>
      <VideoView player={player} style={{ position: 'absolute', width: `${100 / crop.width}%`, height: `${100 / crop.height}%`, left: `${-100 * crop.x / crop.width}%`, top: `${-100 * crop.y / crop.height}%` }} contentFit="fill" nativeControls={false} surfaceType="textureView" />
    </View>
  </View>;
}
export default function Editor() {
  const { id: projectId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter(), store = useProjects(), c = usePalette();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const android = Platform.OS === 'android';
  const [project, setProject] = useState<Project | undefined>(() => store.find(projectId));
  const latestProject = useRef(project);
  latestProject.current = project;
  useEffect(() => {
    if (latestProject.current?.id !== projectId) return;
    const first = latestProject.current.media.find(m => m.type === 'video');
    if (!first || first.displaySizeVerified || latestProject.current.sourceAspect) return;
    let cancelled = false;
    void import('../../../modules/my-module/src/MotionPulpExportModule').then(async ({ default: native }) => {
      const size = await native.videoDisplaySizeAsync(first.uri);
      const current = latestProject.current;
      if (cancelled || current?.id !== projectId || current.sourceAspect || current.media.find(m => m.type === 'video')?.id !== first.id) return;
      const next = { ...current, sourceAspect: size, media: current.media.map(m => m.id === first.id ? { ...m, ...size, displaySizeVerified: true } : m) };
      latestProject.current = next;
      setProject(next);
      store.save(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [projectId]);
  const [history, setHistory] = useState<Project[]>([]), [future, setFuture] = useState<Project[]>([]);
  const [selected, setSelected] = useState<string>(), [time, setTime] = useState(0), [playing, setPlaying] = useState(false), [menu, setMenu] = useState(''), [text, setText] = useState(''), [expanded, setExpanded] = useState(false), [full, setFull] = useState(false);
  const [activeTool, setActiveTool] = useState('Edit');
  const [panel, setPanel] = useState(''), [field, setField] = useState(''), [adjustScope, setAdjustScope] = useState<'clip' | 'project'>('project');
  const [crop, setCrop] = useState<Crop>(FULL_CROP);
  const [maskShape, setMaskShape] = useState<'circle' | 'rectangle' | 'ellipse'>('ellipse');
  const [fontOpen, setFontOpen] = useState(false), [fontSearch, setFontSearch] = useState(''), [fontBusy, setFontBusy] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [aiOpen, setAiOpen] = useState(false), [aiPrompt, setAiPrompt] = useState(''), [aiBusy, setAiBusy] = useState(false);
  const aiRunning = useRef(false);
  const [scale, setScale] = useState(42), [exporting, setExporting] = useState(false), [snap, setSnap] = useState(true);
  const clock = useRef(time);
  clock.current = time;
  const [library, setLibrary] = useState<LibraryMode | null>(null);
  const [tracksOpen, setTracksOpen] = useState(false);
  const item = project?.items.find(i => i.id === selected);
  useEffect(() => { for (const layer of project?.items ?? []) if (layer.textStyle?.fontFamily && layer.textStyle.fontUri) loadProjectFont(layer.textStyle.fontFamily, layer.textStyle.fontUri).catch(() => {}); }, [project?.id]);
  const current = project?.items.find(i => (i.kind === 'video' || i.kind === 'image') && i.start <= time && time < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden);
  const media = project?.media.find(m => m.id === current?.mediaId);
  const activeAudio = project?.items.filter(i => i.kind === 'audio' && i.start <= time && time < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden).map(i => ({ item: i, uri: project.media.find(m => m.id === i.mediaId)?.uri })).filter((x): x is { item: Item; uri: string } => !!x.uri) ?? [];
  const layers = project ? visualLayers(project) : [];
  const activeLayers = layers.filter(i => i.id !== current?.id && i.start <= time && time < i.start + i.duration);
  const duration = project ? end(project) : 0;
  const draftRate = panel === 'Speed' ? (Number(field) || 1) / (item?.speed ?? 1) : 1;
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    let position = clock.current;
    const timer = setInterval(() => {
      const now = performance.now();
      position += Math.min(250, now - previous) / 1000 * draftRate;
      previous = now;
      setTime(Math.min(position, duration));
      if (position >= duration) setPlaying(false);
    }, 33);
    return () => clearInterval(timer);
  }, [playing, duration, draftRate]);
  const update = (next: Project) => { if (!project || next === project) return; setHistory(xs => [...xs.slice(-49), project]); setFuture([]); const value = reconcile(next); setProject(value); store.save(value); Haptics.selectionAsync(); };
  const undo = () => { if (!history.length || !project) return; const prior = history.at(-1)!; setHistory(xs => xs.slice(0, -1)); setFuture(xs => [...xs, project]); setProject(prior); store.save(prior); };
  const redo = () => { if (!future.length || !project) return; const next = future.at(-1)!; setFuture(xs => xs.slice(0, -1)); setHistory(xs => [...xs, project]); setProject(next); store.save(next); };
  const addAudio = async () => { if (!project) return; try { const found = await chooseAudio(); if (found.length) { update({ ...project, media: [...project.media, ...found] }); setLibrary('audio'); } } catch (e) { Alert.alert('Import failed', String(e)); } };
  const recordAudio = async () => { if (!project) return; try { if (recording) { await recorder.stop(); setRecording(false); if (!recorder.uri) throw new Error('No recording was saved.'); const imported = await keepRecordedAudio(recorder.uri); imported.duration = await audioDuration(imported.uri); update({ ...project, media: [...project.media, imported] }); setLibrary('audio'); } else { const permission = await requestRecordingPermissionsAsync(); if (!permission.granted) throw new Error('Microphone permission is required to record audio.'); await recorder.prepareToRecordAsync(); recorder.record(); setRecording(true); } } catch (e) { setRecording(false); Alert.alert('Recording unavailable', String(e)); } };
  const insert = (mediaId: string, overlay = false) => { if (!project) return; const m = project.media.find(x => x.id === mediaId)!; if (overlay && m.type === 'audio') { Alert.alert('Choose visual media', 'An overlay must be a video or image.'); return; } if (m.type === 'video' && !overlay) { const next = insertVideo(project, mediaId, time); update(next); setSelected(next.items.at(-1)?.id); return; } const i: Item = { id: id(), kind: overlay ? 'overlay' : m.type, mediaId, start: time, duration: m.duration || 4, sourceStart: 0 }; update({ ...project, items: [...project.items, i] }); setSelected(i.id); };
  const run = (command: Parameters<typeof applyTool>[1]) => {
    if (!project) return false;
    try {
      update(applyTool(project, command));
      if (command.tool === 'delete') setSelected(undefined);
      return true;
    } catch (e) {
      Alert.alert('Edit unavailable', e instanceof Error ? e.message : String(e));
      return false;
    }
  };
  const choose = (name: string) => {
    if (!project) return;
    if (unsupported.has(name) || menu === 'Adjust') {
      Alert.alert('Tool unavailable', 'This effect is not yet supported by the preview and export renderer.');
      return;
    }
    setActiveTool(name); setPanel(''); setField('');
    if (name === 'Import audio') return void addAudio();
    if (name === 'Font family') { if (!item || item.kind !== 'text') { Alert.alert('Select text', 'Choose a text layer first.'); return; } setFontOpen(true); return; }
    if (name === 'Adjust clip') { if (!item) { Alert.alert('Select a clip', 'Choose a timeline item first.'); return; } setMenu('Adjust'); setAdjustScope('clip'); return; }
    if (name === 'Image') { setLibrary('background'); return; }
    if (name === 'Record') return void recordAudio();
    if (name === 'Insert audio' || name === 'Insert overlay' || name === 'Replace') { setPlaying(false); setLibrary(name === 'Insert audio' ? 'audio' : name === 'Insert overlay' ? 'overlay' : 'replace'); return; }
    if (name === 'Layer order') { setTracksOpen(true); return; }
    if (name === 'Original' && menu === 'Aspect Ratio') { update({ ...project, aspect: undefined }); return; }
    if (name === 'Crop') {
      if (item?.kind !== 'video') { Alert.alert('Select a video clip', 'Choose a main video clip to crop.'); return; }
      setPlaying(false);
      setExpanded(false);
      setCrop(item.transform?.crop ?? FULL_CROP);
      setPanel('Crop');
      return;
    }
    if (name === 'Speed' || name === 'Volume' || name === 'Opacity') {
      if (!item) { Alert.alert('Select a clip', 'Choose a timeline item first.'); return; }
      setPanel(name);
      setField(String(name === 'Speed' ? item.speed ?? 1 : name === 'Volume' ? item.volume ?? 1 : item.opacity ?? 1));
      return;
    }
    if (name === 'Extract from clip' || name === 'Extract Audio') return run({ tool: 'extractAudio', targetId: selected });
    if (name === 'Split') return run({ tool: 'split', targetId: selected, at: time });
    if (name === 'Delete') return run({ tool: 'delete', targetId: selected });
    if (name === 'Duplicate') return run({ tool: 'duplicate', targetId: selected });
    if (name === 'Overlay') return run({ tool: 'toOverlay', targetId: selected });
    if (name === 'Freeze' || name === 'Reverse' || name === 'Reduce Noise') return run({ tool: name === 'Freeze' ? 'freeze' : name === 'Reverse' ? 'reverse' : 'reduceNoise', targetId: selected });
    if (name === 'Mirror') return run({ tool: 'mirror', targetId: selected, axis: 'x' });
    if (name === 'Beats') return run({ tool: 'beatMarker', at: time });
    if (/^\d+:\d+$/.test(name)) { const [width, height] = name.split(':').map(Number); return run({ tool: 'aspect', width, height }); }
    if (name === 'Black' || name === 'White') return run({ tool: 'background', mode: 'color', color: name === 'Black' ? '#000000' : '#FFFFFF' });
    setPanel(name);
    setField(name === 'Font size' ? String(item?.textStyle?.fontSize ?? 27)
      : name === 'Edit Text' ? item?.text ?? ''
      : name === 'Add Text' ? ''
      : name === 'Text color' ? item?.textStyle?.color ?? '#FFFFFF'
      : name === 'Custom color' ? project.background?.color ?? '#000000'
      : name === 'Custom' ? '1080:1920' : '0');
  };
  const applyPanel = () => {
    const value = Number(field), targetId = selected;
    if (panel === 'Add Text') return run({ tool: 'addText', text: field, at: time });
    if (panel === 'Edit Text') return run({ tool: 'textStyle', targetId, text: field });
    if (panel === 'Text color') return run({ tool: 'textStyle', targetId, textStyle: { color: field } });
    if (panel === 'Font size') return run({ tool: 'textStyle', targetId, textStyle: { fontSize: value } });
    if (panel === 'Volume' || panel === 'Speed' || panel === 'Opacity' || panel === 'Rotate' || panel === 'Layer order') return run({ tool: panel === 'Layer order' ? 'layerOrder' : panel.toLowerCase() as 'volume' | 'speed' | 'opacity' | 'rotate', targetId, value });
    if (panel === 'Trim start' || panel === 'Trim end') return run({ tool: 'trim', targetId, edge: panel === 'Trim start' ? 'start' : 'end', delta: value });
    if (panel === 'Mask') return run({ tool: 'mask', targetId, shape: maskShape, value });
    if (panel === 'Crop') return run({ tool: 'crop', targetId, crop });
    if (panel === 'Custom') { const [width, height] = field.split(':').map(Number); return run({ tool: 'aspect', width, height }); }
    if (panel === 'Custom color') return run({ tool: 'background', mode: 'color', color: field });
    if (panel === 'Adjust clip' || subtools.Adjust.includes(panel)) return run({ tool: 'adjust', targetId, scope: panel === 'Adjust clip' ? 'clip' : adjustScope, parameter: (panel === 'Adjust clip' ? 'brightness' : panel.toLowerCase()) as Adjustment, value });
  };
  const doExport = async () => {
    if (!project || exporting) return;
    setPlaying(false); setExporting(true);
    try {
      const output = await exportProject(project);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(output, { mimeType: 'video/mp4', dialogTitle: 'Share edited video' });
      else Alert.alert('Export complete', output);
    } catch (error) { Alert.alert('Export unavailable', error instanceof Error ? error.message : String(error)); }
    finally { setExporting(false); }
  };
  const askLocalAI = async () => {
    if (!project || aiRunning.current) return;
    aiRunning.current = true;
    setAiBusy(true);
    try {
      const result = await runOneLocalEdit(project, aiPrompt, selected);
      update(result.project); setAiOpen(false); setAiPrompt('');
      Alert.alert('Edit applied', `One ${result.command.tool} action was added to your undo history.`);
    } catch (error) { Alert.alert('Local edit unavailable', error instanceof Error ? error.message : String(error)); }
    finally { aiRunning.current = false; setAiBusy(false); }
  };
  if (!project) return <View style={{ flex: 1, backgroundColor: c.bg }}><Heading title="Project unavailable" back={() => router.back()} /></View>;
  const canvas = effectiveCanvas(project);
  const previewHeight = windowWidth * .6;
  const previewWidth = Math.min(windowWidth, previewHeight * canvas.width / canvas.height);
  const canvasHeight = Math.min(previewHeight, previewWidth * canvas.height / canvas.width);
  const cropSource = panel === 'Crop' ? project.media.find(m => m.id === item?.mediaId) : undefined;
  const cropRatio = (cropSource?.width ?? 16) / (cropSource?.height ?? 9);
  const cropWidth = Math.min(windowWidth, previewHeight * cropRatio);
  const cropHeight = cropWidth / cropRatio;
  const renderPreview = (fullScreen = false) => <View style={{ flex: 1, backgroundColor: '#08080A', justifyContent: 'center', alignItems: 'center' }}><View style={{ width: fullScreen ? '100%' : previewWidth, height: fullScreen ? undefined : canvasHeight, aspectRatio: canvas.width / canvas.height, overflow: 'hidden', backgroundColor: project.background?.type === 'color' ? project.background.color : '#07080B', justifyContent: 'center' }}>
    {project.background?.type === 'image' && <Image source={{ uri: project.media.find(m => m.id === project.background?.mediaId)?.uri }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />}
    {media?.type === 'video' ? <Preview key={current?.id ?? media.uri} uri={media.uri} time={(time - (current?.start ?? 0)) * (current?.speed ?? 1) + (current?.sourceStart ?? 0)} speed={panel === 'Speed' && current?.id === selected ? Number(field) || 1 : current?.speed ?? 1} volume={panel === 'Volume' && current?.id === selected ? Number(field) : current?.volume ?? 1} crop={current?.transform?.crop} sourceRatio={(media.width ?? 16) / (media.height ?? 9)} containerRatio={canvas.width / canvas.height} playing={playing} /> : media ? <Image source={{ uri: media.uri }} resizeMode="contain" style={{ flex: 1 }} /> : !project.items.length ? <View style={{ flex: 1, backgroundColor: '#101418', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <MaterialIcons name="movie" size={34} color="#C0C7CF" />
      <Text style={{ color: '#F8F9FF', fontSize: 19, fontWeight: '600', marginTop: 5 }}>Your timeline is empty</Text>
      <Text style={{ color: '#C0C7CF', fontSize: 14 }}>Add clips or start with text.</Text>
    </View> : null}
    {activeLayers.map(layer => {
      const source = project.media.find(m => m.id === layer.mediaId);
      const isText = layer.kind === 'text';
      const { x, y } = layerPosition(layer, layers.indexOf(layer));
      const opacity = keyframeValue(layer, 'opacity', time, layer.opacity ?? 1);
      const rotation = keyframeValue(layer, 'rotation', time, layer.transform?.rotation ?? 0);
      const scale = keyframeValue(layer, 'scale', time, layer.transform?.scale ?? 1);
      const transform = [{ rotate: `${rotation}deg` }, { scaleX: scale * (layer.transform?.mirrorX ? -1 : 1) }, { scaleY: scale * (layer.transform?.mirrorY ? -1 : 1) }];
      const frame = { position: 'absolute' as const, width: isText ? '55%' as const : '18%' as const, height: isText ? '25%' as const : '18%' as const, left: `${x * 100 - (isText ? 27.5 : 9)}%` as const, top: `${y * 100 - (isText ? 12.5 : 9)}%` as const, opacity, transform };
      if (isText) return <View key={layer.id} pointerEvents="none" style={frame}><Text style={{ color: layer.textStyle?.color ?? '#fff', fontFamily: layer.textStyle?.fontFamily, fontSize: layer.textStyle?.fontSize ?? 27, fontWeight: layer.textStyle?.fontFamily ? undefined : '700', textAlign: 'center', letterSpacing: layer.textStyle?.letterSpacing, lineHeight: layer.textStyle?.lineHeight, textShadowColor: layer.textStyle?.shadowColor ?? '#000', textShadowRadius: layer.textStyle?.shadowRadius ?? 5 }}>{layer.text}</Text></View>;
      if (source?.type === 'image') return <Image key={layer.id} pointerEvents="none" source={{ uri: source.uri }} resizeMode="contain" style={frame} />;
      if (source?.type === 'video') return <View key={layer.id} pointerEvents="none" style={frame}><Preview uri={source.uri} time={(time - layer.start) * (layer.speed ?? 1) + layer.sourceStart} speed={layer.speed ?? 1} volume={layer.volume ?? 1} playing={playing} /></View>;
      return null;
    })}
    {activeAudio.map(({ item: audioItem, uri }) => <AudioLayer key={audioItem.id} uri={uri} item={audioItem} time={time} playing={playing} />)}
  </View></View>;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <View style={{ minHeight: 62, paddingStart: 6, paddingEnd: 15, flexDirection: 'row', alignItems: 'center' }}>
      <Glyph label="Close editor" icon="close" onPress={() => router.back()} />
      <Glyph label="Undo" icon="arrow-undo-outline" disabled={!history.length} onPress={undo} />
      <Glyph label="Redo" icon="arrow-redo-outline" disabled={!future.length} onPress={redo} />
      <View style={{ flex: 1 }} />
      {android ? <Pressable accessibilityRole="button" accessibilityLabel="Export" disabled={exporting} onPress={doExport} style={{ height: 48, borderRadius: 24, backgroundColor: c.blue, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {exporting ? <ActivityIndicator size="small" color={c.onPrimary} /> : <MaterialIcons name="share" size={19} color={c.onPrimary} />}
        <Text style={{ color: c.onPrimary, fontSize: 16, fontWeight: '600' }}>{exporting ? 'Exporting' : 'Export'}</Text>
      </Pressable> : <Action label={exporting ? 'Exporting' : 'Export'} disabled={exporting} primary onPress={doExport} />}
    </View>
    <View accessibilityElementsHidden={expanded} importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'} style={{ height: expanded ? 0 : previewHeight, overflow: 'hidden', backgroundColor: '#08080A', alignItems: 'center', justifyContent: 'center' }}>
      {cropSource ? <View style={{ width: cropWidth, height: cropHeight }}>
        <MediaThumb media={cropSource} time={(item?.sourceStart ?? 0) + Math.max(0, Math.min(item?.duration ?? 0, time - (item?.start ?? 0))) * (item?.speed ?? 1)} style={{ position: 'absolute', inset: 0 }} />
        <CropHandles value={crop} onChange={setCrop} width={cropWidth} height={cropHeight} />
      </View> : <View style={{ flex: 1, width: '100%' }}>{renderPreview()}</View>}
    </View>
    <View style={{ minHeight: 57, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
      <Glyph label="Full screen preview" icon="scan-outline" onPress={() => { setPlaying(false); setFull(true); }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Media Library" onPress={() => { setPlaying(false); setLibrary('insert'); }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        {android ? <MaterialIcons name="video-library" size={23} color={c.text} /> : <Ionicons name="images-outline" size={23} color={c.text} />}
      </Pressable>
      <Glyph label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} active={playing} disabled={!project.items.length} onPress={() => { if (time >= end(project)) setTime(0); setPlaying(!playing); }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Talk to AI" onPress={() => { setPlaying(false); setAiOpen(true); }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        {android ? <MaterialIcons name="forum" size={23} color={c.text} /> : <Ionicons name="chatbubble-ellipses-outline" size={23} color={c.text} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Add opacity keyframe" disabled={!item} onPress={() => { if (item) run({ tool: 'keyframe', targetId: item.id, at: time, property: 'opacity', value: item.opacity ?? 1 }); }} style={{ width: 48, height: 48, opacity: item ? 1 : .42, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 16, height: 16, borderWidth: 2, borderColor: c.text, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center' }}>
          <MaterialIcons name="add" size={13} color={c.text} style={{ transform: [{ rotate: '-45deg' }] }} />
        </View>
      </Pressable>
    </View>
    <View style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingStart: 14, paddingEnd: 5 }}>
      <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: c.text, flex: 1, fontWeight: '600', fontSize: 14, fontVariant: ['tabular-nums'] }}>{formatTime(time)}<Text style={{ color: c.muted, fontSize: 12 }}> / {formatTime(end(project))}</Text></Text>
      <Pressable accessibilityRole="button" accessibilityLabel={snap ? 'Disable snapping' : 'Enable snapping'} accessibilityState={{ selected: snap }} onPress={() => setSnap(!snap)} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name="magnet" size={22} color={snap ? c.blue : c.muted} />
      </Pressable>
      <Glyph label="Zoom out" icon="remove" onPress={() => setScale(v => Math.max(12, v / 1.25))} />
      <Glyph label="Zoom in" icon="add" onPress={() => setScale(v => Math.min(145, v * 1.25))} />
      <Glyph label={expanded ? 'Collapse timeline' : 'Expand timeline'} icon={expanded ? 'arrow-down' : 'arrow-up'} onPress={() => setExpanded(!expanded)} />
    </View>
    <EditorTimeline project={project} selected={selected} time={time} playing={playing} scale={scale} setScale={setScale} onSeek={setTime}
      onSelect={setSelected} onMove={(key, delta) => update(moveItem(project, key, snap ? snappedMoveDelta(project, key, delta, 6 / scale) : delta))}
      onTrim={(key, edge, delta) => update(trim(project, key, edge, delta))} onLibrary={() => setLibrary('insert')} onTracks={() => setTracksOpen(true)} />
    <MediaLibrary visible={!!library} mode={library ?? 'insert'} entries={project.media} onClose={() => setLibrary(null)}
      onAddAudio={() => void addAudio()} onAddMedia={items => update(addToLibrary(project, items))}
      onInsert={source => {
        if (library === 'replace') run({ tool: 'replace', targetId: selected, mediaId: source.id });
        else if (library === 'background') run({ tool: 'background', mode: 'image', mediaId: source.id });
        else insert(source.id, library === 'overlay');
        setLibrary(null);
      }}
      onRemove={source => {
        if (project.items.some(item => item.mediaId === source.id) || project.background?.mediaId === source.id) {
          Alert.alert('Media is in use', 'Remove it from the timeline before removing it from the library.');
          return;
        }
        update({ ...project, media: project.media.filter(media => media.id !== source.id) });
      }} />
    <Modal visible={tracksOpen} onRequestClose={() => setTracksOpen(false)} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Dismiss tracks" onPress={() => setTracksOpen(false)} style={{ flex: 1 }} />
        <View style={{ maxHeight: '75%', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.panel, paddingHorizontal: 22, paddingBottom: insets.bottom }}>
          <View style={{ width: 36, height: 4, alignSelf: 'center', marginTop: 7, backgroundColor: c.muted, borderRadius: 2 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 22, color: c.text, flex: 1 }}>Tracks</Text><Glyph icon="close" label="Close tracks" onPress={() => setTracksOpen(false)} />
          </View>
          <Text style={{ marginBottom: 12, color: c.muted }}>Higher layers appear in front. Tap a track icon to hide a layer or mute audio.</Text>
          <ScrollView>
            {project.tracks.map((track: Track, index) => <View key={track.id} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderColor: c.line }}>
              <Glyph icon={track.hidden ? 'eye-off-outline' : 'eye-outline'} label={track.hidden ? 'Show track' : 'Hide track'} onPress={() => update({ ...project, tracks: project.tracks.map(t => t.id === track.id ? { ...t, hidden: !t.hidden } : t) })} />
              <Text style={{ flex: 1, color: c.text, fontSize: 16, textTransform: 'capitalize' }}>{track.kind === 'video' ? 'Main video' : track.kind}</Text>
              {track.kind !== 'video' && <>
                <Glyph icon="arrow-up" label="Move track up" disabled={index === 0 || project.tracks[index - 1]?.kind === 'video'} onPress={() => update(reorderTrack(project, track.id, -1))} />
                <Glyph icon="arrow-down" label="Move track down" disabled={index === project.tracks.length - 1 || project.tracks[index + 1]?.kind === 'video'} onPress={() => update(reorderTrack(project, track.id, 1))} />
              </>}
            </View>)}
          </ScrollView>
        </View>
      </View>
    </Modal>
    {!!panel && <ControlPanel title={panel} onCancel={() => setPanel('')}
      onReset={() => { if (panel === 'Crop') setCrop(FULL_CROP); else setField(panel === 'Speed' || panel === 'Volume' || panel === 'Opacity' ? '1' : panel === 'Font size' ? '27' : '0'); }}
      onApply={() => { if (applyPanel()) setPanel(''); }}>
      {panel === 'Crop' ? <CropRatios ratio={cropRatio} onChange={setCrop} /> :
        panel === 'Text color' || panel === 'Custom color' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingBottom: 6 }}>
          {['#FFFFFF', '#121317', '#1BAAFF', '#89F5D6', '#FFE075', '#FF603F', '#FF7394', '#AE8BFF'].map(color =>
            <Pressable key={color} accessibilityRole="radio" accessibilityLabel={color} accessibilityState={{ checked: field === color }} onPress={() => setField(color)} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color, borderWidth: field === color ? 3 : 1, borderColor: field === color ? c.blue : c.line }} />)}
        </View> :
        panel === 'Add Text' || panel === 'Edit Text' || panel === 'Custom' ?
          <TextInput accessibilityLabel={panel === 'Custom' ? 'Width to height ratio' : panel} value={field} onChangeText={setField} style={{ backgroundColor: c.bg, color: c.text, padding: 12, borderWidth: 1, borderColor: c.line, borderRadius: 6 }} /> :
          <ValueSlider name={panel === 'Mask' ? 'Feather' : panel} value={Number(field) || 0}
            min={panel === 'Speed' ? .25 : panel === 'Rotate' ? -180 : panel === 'Font size' ? 10 : panel.startsWith('Trim') ? -5 : subtools.Adjust.includes(panel) ? -1 : 0}
            max={panel === 'Speed' ? 4 : panel === 'Rotate' ? 180 : panel === 'Font size' ? 86 : panel.startsWith('Trim') ? 5 : 1}
            step={panel === 'Speed' ? .25 : panel === 'Rotate' || panel === 'Font size' ? 1 : .01}
            output={panel === 'Speed' ? field + '×' : panel === 'Volume' || panel === 'Opacity' ? Math.round(Number(field) * 100) + '%' : field}
            onChange={value => setField(String(Math.round(value * 100) / 100))} />}
    </ControlPanel>}
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, alignItems: 'center', backgroundColor: c.dock, paddingBottom: insets.bottom }}>
      {menu && <Glyph label="Back to tools" icon={android ? 'arrow-back' : 'chevron-back'} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setMenu(''); setPanel(''); setActiveTool(menu); }} />}
      <ToolDock names={menu ? subtools[menu] : tools} selected={activeTool} onSelect={name => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        if (!menu && unsupported.has(name)) { Alert.alert('Tool unavailable', 'This effect is not yet supported by the preview and export renderer.'); }
        else if (!menu) { setMenu(name); setActiveTool(subtools[name][0]); }
        else choose(name);
      }} />
    </View>
    <Modal visible={full} onRequestClose={() => setFull(false)} animationType="fade"><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>{renderPreview(true)}<View style={{ position: 'absolute', top: insets.top, right: 12 }}><Glyph label="Close full screen" icon="close" onPress={() => setFull(false)} /></View></View></Modal>
    <Modal visible={aiOpen} transparent animationType="fade" onRequestClose={() => setAiOpen(false)}><View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end' }}><View style={{ backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12, borderTopWidth: 2, borderColor: '#1BAAFF' }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '700', flex: 1 }}>Talk to AI</Text><Glyph label="Close AI prompt" icon="close" onPress={() => setAiOpen(false)} /></View><Text style={{ color: c.muted }}>One editing action per request. Runs on this device with your selected model.</Text><TextInput multiline value={aiPrompt} onChangeText={setAiPrompt} placeholder="Describe one edit" placeholderTextColor={c.muted} style={{ color: c.text, backgroundColor: c.bg, minHeight: 92, borderRadius: 14, padding: 14, textAlignVertical: 'top' }} accessibilityLabel="Describe one edit" />{aiBusy ? <ActivityIndicator color="#1BAAFF" accessibilityLabel="Analyzing visual samples" /> : <Action label="Apply edit" primary onPress={askLocalAI} />}</View></View></Modal>
    <Modal visible={fontOpen} animationType="slide" onRequestClose={() => setFontOpen(false)}><View style={{ flex: 1, backgroundColor: c.bg, padding: 14 }}><Heading title="Fonts" back={() => setFontOpen(false)} /><TextInput accessibilityLabel="Search fonts" placeholder="Search 110 free fonts" placeholderTextColor={c.muted} value={fontSearch} onChangeText={setFontSearch} style={{ color: c.text, backgroundColor: c.surface, padding: 14, borderRadius: 12 }} /><Action label="Import .ttf or .otf" onPress={async () => { try { const font = await importCustomFont(); if (font) { run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: font.family, fontUri: font.uri } }); setFontOpen(false); } } catch (e) { Alert.alert('Font unavailable', String(e)); } }} />{fontBusy && <ActivityIndicator color="#1BAAFF" />}<ScrollView>{FREE_FONTS.filter(font => font.family.toLowerCase().includes(fontSearch.toLowerCase())).map(font => <View key={font.family} style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: c.line, minHeight: 58 }}><Pressable accessibilityRole="button" accessibilityLabel={`Use ${font.family}`} style={{ flex: 1, paddingVertical: 12 }} onPress={async () => { setFontBusy(true); try { const installed = await installFreeFont(font); run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: installed.family, fontUri: installed.uri } }); setFontOpen(false); } catch (e) { Alert.alert('Font unavailable', String(e)); } finally { setFontBusy(false); } }}><Text style={{ color: c.text, fontSize: 18 }}>{font.family}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{font.category} · Open Font License</Text></Pressable><Glyph label={`View ${font.family} license`} icon="information-circle-outline" onPress={() => Linking.openURL(font.license)} /></View>)}</ScrollView></View></Modal>
  </View>;
}
