import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chooseAudio, discardAudio, extractClipAudio, keepRecordedAudio, reduceClipNoise } from '@/core/audioImport';
import { Project, Item, Track, Crop, addToLibrary, effectiveCanvas, end, id, insertVideo, keyframeValue, layerPosition, moveItem, reconcile, reorderTrack, snappedMoveDelta, trim, visualLayers } from '@/core/model';
import { exportProject } from '@/core/export';
import { applyTool } from '@/core/commands';
import { analyzeImportedMedia, runOneLocalEdit } from '@/core/localAI';
import { useProjects } from '@/state/projects';
import { Action, Glyph, Heading, usePalette } from '@/ui/primitives';
import { EditorTimeline, formatTime } from '@/ui/EditorTimeline';
import { MediaLibrary, LibraryMode } from '@/ui/MediaLibrary';
import { ControlPanel, CropHandles, CropRatios, FULL_CROP, ValueSlider } from '@/ui/ClipControls';
import { MediaThumb } from '@/ui/MediaThumb';
import { getPreference, useTheme } from '@/state/theme';
import { AudioLayer } from '@/ui/AudioLayer';
import { loadProjectFont } from '@/core/fonts';
import { ClipPreview } from '@/ui/ClipPreview';
import { detectAudioOnsets } from '@/core/beatDetection';
import { FontPanel } from '@/ui/FontPanel';
import { CanvasControls, type CanvasElement, type CanvasPose } from '@/ui/CanvasControls';
import { renderFreezeFrame } from '@/core/freezeFrame';
import { AspectPanel } from '@/ui/AspectPanel';
import { ColorControl } from '@/ui/ColorControl';
import { editorHaptic } from '@/ui/editorHaptics';

const tools = ['Edit', 'Audio', 'Text', 'Overlay', 'Aspect Ratio', 'Background'] as const;
const subtools: Record<string, string[]> = {
  Edit: ['Split', 'Volume', 'Delete', 'Speed', 'Beats', 'Crop', 'Duplicate', 'Replace', 'Overlay', 'Opacity', 'Mirror', 'Rotate', 'Extract Audio', 'Reduce Noise', 'Freeze'],
  Audio: ['Extract', 'Sounds', 'Record', 'Volume', 'Beats'],
  Text: ['Add Text', 'Edit Text', 'Font family', 'Text color', 'Font size'],
  Overlay: ['Insert overlay', 'Layer order'],
  Background: ['Color', 'Image'],
};
const toolIcons: Record<string, keyof typeof Ionicons.glyphMap> = { Edit: 'cut-outline', Audio: 'musical-notes-outline', Text: 'text-outline', Overlay: 'layers-outline', Adjust: 'options-outline', 'Aspect Ratio': 'resize-outline', Background: 'image-outline', Split: 'cut-outline', Delete: 'trash-outline', Duplicate: 'copy-outline', Volume: 'volume-medium-outline', Speed: 'speedometer-outline', Beats: 'analytics-outline', Crop: 'crop-outline', Replace: 'swap-horizontal-outline', 'Adjust clip': 'options-outline', Opacity: 'contrast-outline', Mirror: 'swap-horizontal-outline', Rotate: 'refresh-outline', 'Extract Audio': 'musical-note-outline', 'Reduce Noise': 'pulse-outline', Freeze: 'snow-outline', Reverse: 'play-back-outline', Mask: 'ellipse-outline', 'Import audio': 'folder-open-outline', 'Extract from clip': 'musical-note-outline', Record: 'mic-outline', 'Insert audio': 'add-outline', 'Add Text': 'add-outline', 'Edit Text': 'create-outline', 'Font family': 'book-outline', 'Text color': 'color-palette-outline', 'Font size': 'resize-outline', 'Insert overlay': 'add-outline', 'Layer order': 'layers-outline' };
function ToolChoice({ label, active, recording, width, onPress, onLongPress }: { label: string; active: boolean; recording: boolean; width: number; onPress: () => void; onLongPress?: () => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const shownLabel = label === 'Record' && recording ? 'Stop recording' : label;
  const glyph = label === 'Record' && recording ? 'stop-circle-outline' : label === 'Sounds' ? 'musical-note-outline' : toolIcons[label];
  if (!ios) {
    const material: Partial<Record<string, keyof typeof MaterialIcons.glyphMap>> = {
      Edit: 'content-cut', Split: 'content-cut', Text: 'title', Overlay: 'layers', Adjust: 'tune',
      'Aspect Ratio': 'aspect-ratio', Background: 'color-lens', Delete: 'delete-outline',
      Volume: 'volume-up', Speed: 'speed', Crop: 'crop', Replace: 'swap-horiz', Duplicate: 'content-copy', Extract: 'library-music', Sounds: 'music-note',
      'Add Text': 'add-box', 'Edit Text': 'edit', 'Font family': 'font-download', 'Text color': 'palette', 'Font size': 'format-size',
    };
    return <Pressable accessibilityRole="button" accessibilityLabel={shownLabel} accessibilityHint={onLongPress ? 'Long press to mark the playhead' : undefined} accessibilityState={{ selected: active }} onPress={onPress} onLongPress={onLongPress} style={{ width, minHeight: 67, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, gap: 4 }}>
      <View style={{ width: Math.min(64, width - 8), height: 32, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? c.tonal : 'transparent' }}>
        {label === 'Audio' || label === 'Beats' ? <MaterialCommunityIcons name="waveform" size={24} color={active ? c.onTonal : c.muted} /> :
          material[label] ? <MaterialIcons name={material[label]} size={24} color={active ? c.onTonal : c.muted} /> : <Ionicons name={glyph ?? 'options-outline'} color={active ? c.onTonal : c.muted} size={22} />}
      </View>
      <Text numberOfLines={2} style={{ textAlign: 'center', color: active ? c.onTonal : c.muted, fontSize: 11, fontWeight: '500' }}>{shownLabel}</Text>
    </Pressable>;
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={shownLabel} accessibilityHint={onLongPress ? 'Long press to mark the playhead' : undefined} accessibilityState={{ selected: active }} onPress={onPress} onLongPress={onLongPress}
    style={{ width, minHeight: 67, alignItems: 'center', paddingTop: 5, paddingBottom: 3, paddingHorizontal: 4, gap: 4 }}>
    <View style={{ height: 37, justifyContent: 'center' }}>
      {label === 'Extract' ? <MaterialCommunityIcons name="waveform" size={23} color={active ? c.text : c.muted} /> : <Ionicons name={glyph ?? 'options-outline'} size={23} color={active ? c.text : c.muted} />}
    </View>
    <Text numberOfLines={2} style={{ textAlign: 'center', color: active ? c.text : c.muted, fontSize: 11, fontWeight: '500' }}>{shownLabel}</Text>
  </Pressable>;
}
function ToolDock({ names, selected, recording, compact, onMarkBeat, onSelect }: { names: readonly string[]; selected: string; recording: boolean; compact: boolean; onMarkBeat: () => void; onSelect: (tool: string) => void }) {
  const c = usePalette(), { dark } = useTheme();
  const ios = Platform.OS === 'ios';
  const { width } = useWindowDimensions();
  const standardWidth = ios ? 76 : 78;
  const slotWidth = compact ? Math.max(48, Math.min(standardWidth, Math.floor((width - 64) / 5))) : standardWidth;
  const capsuleWidth = Math.min(58, slotWidth - 8);
  const index = names.indexOf(selected);
  const translate = useRef(new Animated.Value(Math.max(0, index) * slotWidth)).current;
  useEffect(() => {
    if (!ios || index < 0) return;
    const animation = Animated.timing(translate, { toValue: index * slotWidth, duration: 285, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [index, ios, slotWidth, translate]);
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ alignItems: 'stretch', paddingHorizontal: 8 }}>
    {ios && index >= 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 8 + (slotWidth - capsuleWidth) / 2, top: 5, width: capsuleWidth, height: 37, borderRadius: 19, transform: [{ translateX: translate }] }}>
      {isLiquidGlassAvailable() ? <GlassView colorScheme={dark ? 'dark' : 'light'} style={{ flex: 1, borderRadius: 19 }} /> : <View style={{ flex: 1, borderRadius: 19, backgroundColor: c.surface }} />}
    </Animated.View>}
    {names.map(name => <ToolChoice key={name} label={name} active={name === selected} recording={recording} width={slotWidth} onPress={() => onSelect(name)} onLongPress={name === 'Beats' ? onMarkBeat : undefined} />)}
  </ScrollView>;
}
export default function Editor() {
  const { id: projectId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter(), store = useProjects(), c = usePalette();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const android = Platform.OS === 'android';
  const [project, setProject] = useState<Project | undefined>(() => store.find(projectId));
  const latestProject = useRef(project);
  latestProject.current = project;
  useEffect(() => {
    if (latestProject.current?.id !== projectId) return;
    const initial = latestProject.current.items.filter(clip => clip.kind === 'video').sort((a, b) => a.start - b.start)[0];
    const first = latestProject.current.media.find(media => media.id === initial?.mediaId);
    if (!initial || !first || first.displaySizeVerified || latestProject.current.sourceAspect) return;
    let cancelled = false;
    void import('../../../modules/my-module/src/MotionPulpExportModule').then(async ({ default: native }) => {
      const size = await native.videoDisplaySizeAsync(first.uri);
      const current = latestProject.current;
      if (cancelled || current?.id !== projectId || current.sourceAspect || !current.items.some(clip => clip.id === initial.id && clip.mediaId === first.id)) return;
      const next = { ...current, sourceAspect: size, media: current.media.map(m => m.id === first.id ? { ...m, ...size, displaySizeVerified: true } : m) };
      latestProject.current = next;
      setProject(next);
      store.save(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [projectId]);
  const [history, setHistory] = useState<Project[]>([]), [future, setFuture] = useState<Project[]>([]);
  const [selection, setSelection] = useState<{ id: string; linkedAudio: boolean }>();
  const selected = selection?.id;
  const linkedAudioSelected = selection?.linkedAudio ?? false;
  const setSelected = useCallback((id?: string) => setSelection(id ? { id, linkedAudio: false } : undefined), []);
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(false), [menu, setMenu] = useState(''), [text, setText] = useState(''), [expanded, setExpanded] = useState(false), [full, setFull] = useState(false);
  const [activeTool, setActiveTool] = useState('Edit');
  const [seekRevision, setSeekRevision] = useState(0);
  const [canvasDraft, setCanvasDraft] = useState<{ id: string; pose: CanvasPose }>();
  const [textSizes, setTextSizes] = useState<Record<string, { width: number; height: number }>>({});
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const editing = useRef(true);
  const [panel, setPanel] = useState(''), [field, setField] = useState('');
  const [crop, setCrop] = useState<Crop>(FULL_CROP);
  const [fontOpen, setFontOpen] = useState(false);
  const [aspectOpen, setAspectOpen] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const recordingAt = useRef<number | null>(null);
  const recordingBusy = useRef(false);
  const extracting = useRef(false);
  const detectingBeats = useRef(false);
  const freezing = useRef(false);
  const analyzed = useRef(new Set<string>());
  const [aiOpen, setAiOpen] = useState(false), [aiPrompt, setAiPrompt] = useState(''), [aiBusy, setAiBusy] = useState(false);
  const aiRunning = useRef(false);
  const [scale, setScale] = useState(42), [exporting, setExporting] = useState(false), [snap, setSnap] = useState(true);
  const clock = useRef(time);
  clock.current = time;
  const [library, setLibrary] = useState<LibraryMode | null>(null);
  const [tracksOpen, setTracksOpen] = useState(false);
  const item = project?.items.find(i => i.id === selected);
  useEffect(() => { for (const layer of project?.items ?? []) if (layer.textStyle?.fontFamily && layer.textStyle.fontUri) loadProjectFont(layer.textStyle.fontFamily, layer.textStyle.fontUri).catch(() => {}); }, [project?.id]);
  useEffect(() => {
    if (getPreference('autoAnalyzeClips', 'false') !== 'true') return;
    for (const source of project?.media ?? []) {
      if (source.type === 'audio' || source.localDescription || analyzed.current.has(source.id)) continue;
      analyzed.current.add(source.id);
      void analyzeImportedMedia(source).then(localDescription => {
        const current = latestProject.current;
        if (!editing.current || !localDescription || !current?.media.some(media => media.id === source.id && media.uri === source.uri)) return;
        const next = { ...current, media: current.media.map(media => media.id === source.id ? { ...media, localDescription } : media) };
        latestProject.current = next;
        store.save(next);
        setProject(next);
      }).catch(() => {});
    }
  }, [project?.id, project?.media.length]);
  const duration = project ? end(project) : 0;
  const displayTime = duration > 0 ? Math.min(time, duration - .0001) : time;
  const current = project?.items.find(i => (i.kind === 'video' || i.kind === 'image') && i.start <= displayTime && displayTime < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden);
  const media = project?.media.find(m => m.id === current?.mediaId);
  const activeAudio = project?.items.filter(i => i.kind === 'audio' && i.start <= time && time < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden).map(i => ({ item: i, uri: project.media.find(m => m.id === i.mediaId)?.uri })).filter((x): x is { item: Item; uri: string } => !!x.uri) ?? [];
  const layers = project ? visualLayers(project) : [];
  const activeLayers = layers.filter(i => i.id !== current?.id && i.start <= time && time < i.start + i.duration);
  const nativeClock = media?.type === 'video' && panel !== 'Crop';
  useFocusEffect(useCallback(() => {
    editing.current = true;
    setPlaying(false);
    return () => {
      editing.current = false;
      setPlaying(false);
      if (recordingAt.current !== null) {
        recordingAt.current = null;
        void recorder.stop().catch(() => {}).finally(() => setAudioModeAsync({ allowsRecording: false }).catch(() => {}));
        setRecording(false);
      }
    };
  }, [recorder, projectId]));
  useEffect(() => {
    if (android) return;
    const shown = Keyboard.addListener('keyboardWillShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hidden = Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    return () => { shown.remove(); hidden.remove(); };
  }, [android]);
  useEffect(() => {
    if (!playing || nativeClock) return;
    const started = performance.now();
    const initial = clock.current;
    const timer = setInterval(() => {
      const position = initial + (performance.now() - started) / 1000;
      setTime(Math.min(position, duration));
      if (position >= duration) setPlaying(false);
    }, 80);
    return () => clearInterval(timer);
  }, [playing, duration, nativeClock, seekRevision]);
  const seek = useCallback((position: number) => {
    setTime(position);
    setSeekRevision(revision => revision + 1);
  }, []);
  const deselect = useCallback(() => {
    setSelection(undefined);
    setCanvasDraft(undefined);
    setPanel('');
    setMenu('');
    setActiveTool('Edit');
  }, []);
  useEffect(() => { if (selected && !item) deselect(); }, [deselect, item, selected]);
  const selectTimeline = (key: string, linkedAudio = false) => {
    const clip = latestProject.current?.items.find(i => i.id === key);
    if (!clip || (key === selected && linkedAudio === linkedAudioSelected && menu)) return;
    const audio = linkedAudio || clip.kind === 'audio';
    setSelection({ id: key, linkedAudio });
    setCanvasDraft(undefined);
    setPanel('');
    setMenu(audio ? 'Audio' : clip.kind === 'text' ? 'Text' : 'Edit');
    setActiveTool(audio ? 'Volume' : clip.kind === 'text' ? 'Edit Text' : 'Split');
    editorHaptic();
  };
  const update = (next: Project) => {
    const prior = latestProject.current;
    if (!prior || next === prior || next.id !== prior.id) return;
    setHistory(xs => [...xs.slice(-49), prior]);
    setFuture([]);
    const value = reconcile(next);
    latestProject.current = value;
    setProject(value);
    store.save(value);
    editorHaptic('confirm');
  };
  const undo = () => { if (!history.length || !project) return; const prior = history.at(-1)!; setHistory(xs => xs.slice(0, -1)); setFuture(xs => [...xs, project]); setProject(prior); store.save(prior); };
  const redo = () => { if (!future.length || !project) return; const next = future.at(-1)!; setFuture(xs => xs.slice(0, -1)); setHistory(xs => [...xs, project]); setProject(next); store.save(next); };
  const addAudio = async () => { if (!project) return; try { const found = await chooseAudio(); if (found.length) { update({ ...project, media: [...project.media, ...found] }); setLibrary('audio'); } } catch (e) { Alert.alert('Import failed', String(e)); } };
  const recordAudio = async () => {
    if (!project || recordingBusy.current) return;
    recordingBusy.current = true;
    setPlaying(false);
    try {
      const at = recordingAt.current;
      if (at !== null) {
        recordingAt.current = null;
        await recorder.stop();
        setRecording(false);
        await setAudioModeAsync({ allowsRecording: false });
        if (!recorder.uri) throw new Error('No recording was saved.');
        const media = await keepRecordedAudio(recorder.uri);
        const current = latestProject.current;
        if (!editing.current || current?.id !== project.id) { discardAudio(media); return; }
        const clip: Item = { id: id(), mediaId: media.id, kind: 'audio', start: at, sourceStart: 0, duration: media.duration };
        update({ ...current, media: [...current.media, media], items: [...current.items, clip] });
        setSelected(clip.id);
      } else {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) throw new Error('Allow microphone access to record a voiceover.');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (!editing.current) {
          await setAudioModeAsync({ allowsRecording: false });
          return;
        }
        recorder.record();
        recordingAt.current = clock.current;
        setRecording(true);
      }
    } catch (error) {
      recordingAt.current = null;
      setRecording(false);
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      if (editing.current) Alert.alert('Could not record audio', error instanceof Error ? error.message : String(error));
    } finally { recordingBusy.current = false; }
  };
  const extractAudio = async (clean = false) => {
    if (!project || extracting.current) return;
    extracting.current = true;
    setPlaying(false);
    try {
      const readProject = () => {
        if (!editing.current || !latestProject.current) throw new Error('The project was closed.');
        return latestProject.current;
      };
      const next = clean ? await reduceClipNoise(project, selected, readProject) : await extractClipAudio(project, selected, readProject);
      update(next);
      if (item?.kind !== 'audio') setSelected(next.items.at(-1)?.id);
    } catch (error) {
      if (editing.current) Alert.alert(clean ? 'Could not reduce noise' : 'Could not extract audio', error instanceof Error ? error.message : String(error));
    } finally { extracting.current = false; }
  };
  const findBeats = async () => {
    if (!project || detectingBeats.current) return;
    const target = item ?? project.items.find(clip => clip.kind === 'audio' && clip.start <= time && time < clip.start + clip.duration) ?? current;
    const source = project.media.find(media => media.id === target?.mediaId);
    if (!target || !source || source.type === 'image') { Alert.alert('Select a clip with audio'); return; }
    detectingBeats.current = true;
    setPlaying(false);
    try {
      const { default: native } = await import('../../../modules/my-module/src/MotionPulpExportModule');
      const rate = target.speed ?? 1;
      const sourceSpan = Math.min(source.duration - target.sourceStart, target.duration * rate);
      const frameLength = .064;
      const peaks: number[] = [];
      for (let first = 0; first + frameLength <= sourceSpan; first += frameLength * 150) {
        if (!editing.current) return;
        const count = Math.min(150, Math.floor((sourceSpan - first) / frameLength));
        if (count < 1) break;
        const values = await native.audioPeaksAsync(source.uri, target.sourceStart + first, count * frameLength, count);
        if (!values.length) break;
        peaks.push(...values);
      }
      const beats = detectAudioOnsets(peaks, frameLength);
      const latest = latestProject.current;
      const same = latest?.items.find(clip => clip.id === target.id);
      if (!editing.current || latest?.id !== project.id || same?.mediaId !== target.mediaId || same?.sourceStart !== target.sourceStart || same?.speed !== target.speed || same?.duration !== target.duration) return;
      if (!beats.length) { Alert.alert('No clear beats found', 'Hold Beats to mark the playhead by hand.'); return; }
      const merged = [...(latest.beatMarkers ?? [])];
      for (const beat of beats) {
        const position = Math.round((same.start + beat / rate) * 1000) / 1000;
        if (!merged.some(mark => Math.abs(mark - position) < .04)) merged.push(position);
      }
      if (merged.length !== latest.beatMarkers?.length) update({ ...latest, beatMarkers: merged.sort((a, b) => a - b) });
    } catch (error) {
      if (editing.current) Alert.alert('Could not read the clip’s beats', error instanceof Error ? error.message : String(error));
    } finally { detectingBeats.current = false; }
  };
  const freezeFrame = async () => {
    if (!project || freezing.current) return;
    freezing.current = true;
    setPlaying(false);
    try {
      const result = await renderFreezeFrame(project, selected, time, () => {
        if (!editing.current || !latestProject.current) throw new Error('The project was closed.');
        return latestProject.current;
      });
      update(result.project);
      setSelected(result.item.id);
      seek(result.item.start);
    } catch (error) {
      if (editing.current) Alert.alert('Could not freeze the frame', error instanceof Error ? error.message : String(error));
    } finally { freezing.current = false; }
  };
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
    setActiveTool(name); setPanel(''); setField('');
    if (name === 'Sounds') { setPlaying(false); setLibrary('audio'); return; }
    if (['Font family', 'Edit Text', 'Text color', 'Font size'].includes(name) && item?.kind !== 'text') {
      Alert.alert('Select text', 'Choose a text layer first.'); return;
    }
    if (name === 'Font family') { setPlaying(false); setFontOpen(true); return; }
    if (name === 'Image') { setLibrary('background'); return; }
    if (name === 'Record') return void recordAudio();
    if (name === 'Insert overlay' || name === 'Replace') { setPlaying(false); setLibrary(name === 'Insert overlay' ? 'overlay' : 'replace'); return; }
    if (name === 'Layer order') { setTracksOpen(true); return; }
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
      if (name === 'Opacity' && item.kind === 'audio') { Alert.alert('Select a visual layer', 'Use Volume to change an audio layer.'); return; }
      if ((name === 'Volume' || name === 'Speed') && !['video', 'audio', 'overlay'].includes(item.kind)) { Alert.alert('Select a video or audio clip'); return; }
      setPanel(name);
      setField(String(name === 'Speed' ? item.speed ?? 1 : name === 'Volume' ? item.volume ?? 1 : item.opacity ?? 1));
      return;
    }
    if (name === 'Extract' || name === 'Extract Audio') return void extractAudio();
    if (name === 'Reduce Noise') return void extractAudio(true);
    if (name === 'Freeze') return void freezeFrame();
    if (name === 'Split') return run({ tool: 'split', targetId: selected, at: time });
    if (name === 'Delete') return run({ tool: 'delete', targetId: selected });
    if (name === 'Duplicate') return run({ tool: 'duplicate', targetId: selected });
    if (name === 'Overlay') return run({ tool: 'toOverlay', targetId: selected });
    if (name === 'Mirror') return run({ tool: 'mirror', targetId: selected, axis: 'x' });
    if (name === 'Beats') return void findBeats();
    if (name === 'Add Text' || name === 'Edit Text') setPlaying(false);
    setPanel(name);
    setField(name === 'Font size' ? String(item?.textStyle?.fontSize ?? 27)
      : name === 'Rotate' ? String(item?.transform?.rotation ?? 0)
      : name === 'Edit Text' ? item?.text ?? ''
      : name === 'Add Text' ? ''
      : name === 'Text color' ? item?.textStyle?.color ?? '#FFFFFF'
      : name === 'Color' ? project.background?.color ?? '#000000'
      : '0');
  };
  const applyPanel = () => {
    const value = Number(field), targetId = selected;
    if (panel === 'Add Text') return run({ tool: 'addText', text: field, at: time });
    if (panel === 'Edit Text') return run({ tool: 'textStyle', targetId, text: field });
    if (panel === 'Text color') return run({ tool: 'textStyle', targetId, textStyle: { color: field } });
    if (panel === 'Font size') return run({ tool: 'textStyle', targetId, textStyle: { fontSize: value } });
    if (panel === 'Volume' || panel === 'Speed' || panel === 'Opacity' || panel === 'Rotate' || panel === 'Layer order') return run({ tool: panel === 'Layer order' ? 'layerOrder' : panel.toLowerCase() as 'volume' | 'speed' | 'opacity' | 'rotate', targetId, value });
    if (panel === 'Crop') return run({ tool: 'crop', targetId, crop });
    if (panel === 'Color') return run({ tool: 'background', mode: 'color', color: field.slice(0, 7) });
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
  const previewHeight = Math.min(windowWidth * .6, keyboardHeight ? Math.max(92, (windowHeight - keyboardHeight) * .32) : windowHeight * .34);
  const previewWidth = Math.min(windowWidth, previewHeight * canvas.width / canvas.height);
  const canvasHeight = Math.min(previewHeight, previewWidth * canvas.height / canvas.width);
  const cropSource = panel === 'Crop' ? project.media.find(m => m.id === item?.mediaId) : undefined;
  const cropRatio = (cropSource?.width ?? 16) / (cropSource?.height ?? 9);
  const cropWidth = Math.min(windowWidth, previewHeight * cropRatio);
  const cropHeight = cropWidth / cropRatio;
  const displayPose = (clip: Item, position: { x: number; y: number }): CanvasPose => canvasDraft?.id === clip.id ? canvasDraft.pose : {
    position: {
      x: keyframeValue(clip, 'x', time, position.x),
      y: keyframeValue(clip, 'y', time, position.y),
    },
    rotation: panel === 'Rotate' && clip.id === selected ? Number(field) : keyframeValue(clip, 'rotation', time, clip.transform?.rotation ?? 0),
    scale: keyframeValue(clip, 'scale', time, clip.transform?.scale ?? 1),
  };
  const opacityOf = (clip: Item) => Math.max(0, Math.min(1, panel === 'Opacity' && clip.id === selected
    ? Number(field) : keyframeValue(clip, 'opacity', time, clip.opacity ?? 1)));
  const paint = (clip: Item) => {
    const { rotation, scale } = displayPose(clip, { x: .5, y: .5 });
    return { opacity: opacityOf(clip), transform: [{ rotate: `${rotation}deg` as const }, { scaleX: scale * (clip.transform?.mirrorX ? -1 : 1) }, { scaleY: scale * (clip.transform?.mirrorY ? -1 : 1) }] };
  };
  const fit = (width: number, height: number, ratio: number) => ({ width: Math.min(width, height * ratio), height: Math.min(height, width / ratio) });
  const canvasElements: CanvasElement[] = activeLayers.map(clip => {
    const source = project.media.find(media => media.id === clip.mediaId);
    const size = clip.kind === 'text' ? textSizes[clip.id] ?? { width: previewWidth * .55, height: canvasHeight * .25 }
      : fit(previewWidth * .18, canvasHeight * .18, (source?.width ?? 16) / (source?.height ?? 9));
    return { id: clip.id, pose: displayPose(clip, layerPosition(clip, layers.indexOf(clip))), ...size, opacity: opacityOf(clip), mask: clip.mask?.shape };
  });
  const focusedCanvasElement = linkedAudioSelected ? undefined : canvasElements.find(layer => layer.id === selected);
  if (current && media) canvasElements.unshift({ id: current.id, pose: displayPose(current, { x: .5, y: .5 }),
    ...fit(previewWidth, canvasHeight, (media.width ?? 16) * (current.transform?.crop?.width ?? 1) / ((media.height ?? 9) * (current.transform?.crop?.height ?? 1))), opacity: opacityOf(current) });
  const advanceVideo = (clip: Item, sourceTime?: number) => {
    const endTime = clip.start + clip.duration;
    const next = sourceTime === undefined ? endTime : Math.min(endTime, clip.start + Math.max(0, sourceTime - clip.sourceStart) / (clip.speed ?? 1));
    if (next >= duration - .0001) { setTime(duration); setPlaying(false); }
    else if (next >= clock.current - .025) setTime(next);
  };
  const renderPreview = (fullScreen = false) => <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }}><View style={{ width: fullScreen ? '100%' : previewWidth, height: fullScreen ? undefined : canvasHeight, aspectRatio: canvas.width / canvas.height, overflow: 'hidden', backgroundColor: panel === 'Color' ? field : project.background?.type === 'color' ? project.background.color : '#000000', justifyContent: 'center' }}>
    {panel !== 'Color' && project.background?.type === 'image' && <Image source={{ uri: project.media.find(m => m.id === project.background?.mediaId)?.uri }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />}
    {media && current && <View style={{ flex: 1, ...paint(current) }}>
      {media.type === 'video' ? <ClipPreview key={current.id + ':' + media.id} uri={media.uri} time={(displayTime - current.start) * (current.speed ?? 1) + current.sourceStart}
        seekRevision={seekRevision} speed={panel === 'Speed' && current.id === selected ? Number(field) || 1 : current.speed ?? 1}
        volume={panel === 'Volume' && current.id === selected ? Number(field) : current.volume ?? 1} crop={current.transform?.crop}
        sourceRatio={(media.width ?? 16) / (media.height ?? 9)} containerRatio={canvas.width / canvas.height}
        playing={playing && (fullScreen === full)} onVideoTime={value => advanceVideo(current, value)} onVideoEnd={() => advanceVideo(current)} /> :
        <Image source={{ uri: media.uri }} resizeMode="contain" style={{ flex: 1 }} />}
    </View>}
    {activeLayers.map(layer => {
      const source = project.media.find(m => m.id === layer.mediaId);
      const isText = layer.kind === 'text';
      const { x, y } = displayPose(layer, layerPosition(layer, layers.indexOf(layer))).position;
      const frame = { position: 'absolute' as const, width: isText ? '55%' as const : '18%' as const, height: isText ? '25%' as const : '18%' as const, left: `${x * 100 - (isText ? 27.5 : 9)}%` as const, top: `${y * 100 - (isText ? 12.5 : 9)}%` as const, ...paint(layer) };
      if (isText) return <View key={layer.id} pointerEvents="none" style={{ ...frame, alignItems: 'center', justifyContent: 'center' }}><Text
        onLayout={event => {
          if (fullScreen) return;
          const { width, height } = event.nativeEvent.layout;
          setTextSizes(values => values[layer.id]?.width === width && values[layer.id]?.height === height ? values : { ...values, [layer.id]: { width, height } });
        }} style={{ color: panel === 'Text color' && layer.id === selected ? field : layer.textStyle?.color ?? '#fff', fontFamily: layer.textStyle?.fontFamily, fontSize: panel === 'Font size' && layer.id === selected ? Number(field) : layer.textStyle?.fontSize ?? 27, fontWeight: layer.textStyle?.fontFamily ? undefined : '700', textAlign: 'center', letterSpacing: layer.textStyle?.letterSpacing, lineHeight: layer.textStyle?.lineHeight, textShadowColor: layer.textStyle?.shadowColor ?? '#000', textShadowRadius: layer.textStyle?.shadowRadius ?? 5 }}>{panel === 'Edit Text' && layer.id === selected ? field : layer.text}</Text></View>;
      if (source?.type === 'image') return <Image key={layer.id} pointerEvents="none" source={{ uri: source.uri }} resizeMode="contain" style={frame} />;
      if (source?.type === 'video') return <View key={layer.id} pointerEvents="none" style={frame}><ClipPreview uri={source.uri} time={(time - layer.start) * (layer.speed ?? 1) + layer.sourceStart} seekRevision={seekRevision} speed={layer.speed ?? 1} volume={panel === 'Volume' && layer.id === selected ? Number(field) : layer.volume ?? 1} playing={playing && (fullScreen === full)} /></View>;
      return null;
    })}
    {panel === 'Add Text' && field.trim() && <Text pointerEvents="none" style={{ position: 'absolute', top: '62%', left: '22.5%', width: '55%', color: '#FFFFFF', fontSize: 27, fontWeight: '700', textAlign: 'center', textShadowColor: '#000000', textShadowRadius: 5 }}>{field}</Text>}
    {!fullScreen && <CanvasControls width={previewWidth} height={canvasHeight} elements={canvasElements} selected={playing ? undefined : focusedCanvasElement}
      onSelect={key => {
        if (!key) { deselect(); return; }
        const clip = project.items.find(item => item.id === key);
        if (!clip) return;
        setPlaying(false);
        setSelected(key);
        if (key !== selected || linkedAudioSelected) editorHaptic();
        setPanel('');
        setMenu(clip.kind === 'text' ? 'Text' : 'Edit');
        setActiveTool(clip.kind === 'text' ? 'Edit Text' : 'Split');
      }} onDrag={(id, pose) => setCanvasDraft({ id, pose })} onFinish={(id, pose) => {
        setCanvasDraft(undefined);
        if (!pose) return;
        const current = latestProject.current;
        if (!current?.items.some(item => item.id === id)) return;
        update({ ...current, items: current.items.map(item => item.id === id ? { ...item, transform: { ...item.transform, ...pose } } : item) });
      }} />}
    {!fullScreen && activeAudio.map(({ item: audioItem, uri }) => <AudioLayer key={audioItem.id} uri={uri} item={panel === 'Volume' && audioItem.id === selected ? { ...audioItem, volume: Number(field) } : audioItem} time={time} playing={playing} seekRevision={seekRevision} />)}
  </View></View>;
  return <KeyboardAvoidingView behavior={android ? undefined : 'padding'} style={{ flex: 1, backgroundColor: c.bg }}>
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
      <Glyph label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} active={playing} disabled={!project.items.length || recording} onPress={() => { if (time >= duration) seek(0); setPlaying(value => !value); }} />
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
      <Pressable accessibilityRole="button" accessibilityLabel={snap ? 'Disable snapping' : 'Enable snapping'} accessibilityState={{ selected: snap }} onPress={() => { setSnap(!snap); editorHaptic(); }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name="magnet" size={22} color={snap ? c.blue : c.muted} />
      </Pressable>
      <Glyph label="Zoom out" icon="remove" onPress={() => setScale(v => Math.max(12, v / 1.25))} />
      <Glyph label="Zoom in" icon="add" onPress={() => setScale(v => Math.min(145, v * 1.25))} />
      <Glyph label={expanded ? 'Collapse timeline' : 'Expand timeline'} icon={expanded ? 'arrow-down' : 'arrow-up'} onPress={() => setExpanded(!expanded)} />
    </View>
    <EditorTimeline project={project} selected={selected} linkedAudioSelected={linkedAudioSelected} time={time} playing={playing} scale={scale} setScale={setScale} onSeek={seek} onScrub={() => setPlaying(false)}
      onSelect={selectTimeline} onDeselect={deselect} onMove={(key, delta) => update(moveItem(project, key, snap ? snappedMoveDelta(project, key, delta, 6 / scale) : delta))}
      onTrim={(key, edge, delta) => update(trim(project, key, edge, delta))} onTracks={() => setTracksOpen(true)} />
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
    {!!panel && <ControlPanel title={panel} onCancel={() => { Keyboard.dismiss(); setPanel(''); }}
      onReset={() => {
        if (panel === 'Crop') setCrop(FULL_CROP);
        else if (panel === 'Color') setField('#000000');
        else if (panel === 'Text color') setField('#FFFFFF');
        else if (panel === 'Edit Text') setField(item?.text ?? '');
        else if (panel === 'Add Text') setField('');
        else setField(panel === 'Speed' || panel === 'Volume' || panel === 'Opacity' ? '1' : panel === 'Font size' ? '27' : '0');
      }}
      onApply={() => { if (applyPanel()) { Keyboard.dismiss(); setPanel(''); } }}>
      {panel === 'Crop' ? <CropRatios ratio={cropRatio} onChange={setCrop} /> :
        panel === 'Text color' || panel === 'Color' ? <ColorControl color={field} onChange={setField} allowAlpha={panel === 'Text color'} /> :
        panel === 'Add Text' || panel === 'Edit Text' ?
          <TextInput autoFocus accessibilityLabel={panel} value={field} onChangeText={setField} maxLength={500} style={{ backgroundColor: android ? c.bg : c.track, color: c.text, paddingHorizontal: 12, minHeight: 46, borderWidth: android ? 1 : 0, borderColor: c.muted, borderRadius: android ? 4 : 13 }} /> :
          <ValueSlider name={panel} value={Number(field) || 0}
            min={panel === 'Speed' ? .25 : panel === 'Rotate' ? -180 : panel === 'Font size' ? 10 : 0}
            max={panel === 'Speed' ? 4 : panel === 'Rotate' ? 180 : panel === 'Font size' ? 86 : 1}
            step={panel === 'Speed' ? .25 : panel === 'Rotate' || panel === 'Font size' ? 1 : .01}
            output={panel === 'Speed' ? field + '×' : panel === 'Volume' || panel === 'Opacity' ? Math.round(Number(field) * 100) + '%' : field}
            onChange={value => setField(String(Math.round(value * 100) / 100))} />}
    </ControlPanel>}
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, alignItems: 'center', backgroundColor: c.dock, paddingBottom: insets.bottom }}>
      {menu && <Glyph label="Back to tools" icon={android ? 'arrow-back' : 'chevron-back'} onPress={() => { Keyboard.dismiss(); setMenu(''); setPanel(''); setActiveTool(menu); }} />}
      <ToolDock names={menu === 'Audio' && item?.kind === 'audio' ? subtools.Audio.filter(tool => tool !== 'Extract') : menu ? subtools[menu] : tools} compact={menu === 'Audio'} selected={activeTool} recording={recording} onMarkBeat={() => run({ tool: 'beatMarker', at: time })} onSelect={name => {
        if (!menu && name === 'Aspect Ratio') { setPlaying(false); setAspectOpen(true); }
        else if (!menu) { setMenu(name); setActiveTool(subtools[name][0]); }
        else choose(name);
      }} />
    </View>
    <Modal visible={full} onRequestClose={() => setFull(false)} animationType="fade"><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>{renderPreview(true)}<View style={{ position: 'absolute', top: insets.top, right: 12 }}><Glyph label="Close full screen" icon="close" onPress={() => setFull(false)} /></View></View></Modal>
    <Modal visible={aiOpen} transparent animationType="fade" onRequestClose={() => setAiOpen(false)}><View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end' }}><View style={{ backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12, borderTopWidth: 2, borderColor: '#1BAAFF' }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '700', flex: 1 }}>Talk to AI</Text><Glyph label="Close AI prompt" icon="close" onPress={() => setAiOpen(false)} /></View><Text style={{ color: c.muted }}>One editing action per request. Runs on this device with your selected model.</Text><TextInput multiline value={aiPrompt} onChangeText={setAiPrompt} placeholder="Describe one edit" placeholderTextColor={c.muted} style={{ color: c.text, backgroundColor: c.bg, minHeight: 92, borderRadius: 14, padding: 14, textAlignVertical: 'top' }} accessibilityLabel="Describe one edit" />{aiBusy ? <ActivityIndicator color="#1BAAFF" accessibilityLabel="Analyzing visual samples" /> : <Action label="Apply edit" primary onPress={askLocalAI} />}</View></View></Modal>
    <FontPanel visible={fontOpen} onClose={() => setFontOpen(false)}
      onSelect={font => run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: font.family, fontUri: font.uri } })} />
    <AspectPanel visible={aspectOpen} width={canvas.width} height={canvas.height} onClose={() => setAspectOpen(false)}
      onApply={(width, height) => run({ tool: 'aspect', width, height })} />
  </KeyboardAvoidingView>;
}
