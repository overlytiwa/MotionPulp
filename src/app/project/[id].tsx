import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons, MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import { requestPermissionsAsync } from 'expo-media-library';
import { saveToLibraryAsync } from 'expo-media-library/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chooseAudio, discardAudio, extractClipAudio, keepRecordedAudio, reduceClipNoise } from '@/core/audioImport';
import { Project, Item, Crop, type Mask, type Point, type TextStyle, addToLibrary, effectiveCanvas, end, id, insertVideo, keyframeValue, layerPosition, moveItem, reconcile, reorderTrack, snappedMoveDelta, trim, visualLayers } from '@/core/model';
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
import { TracksPanel } from '@/ui/TracksPanel';
import { AssistantPanel } from '@/ui/AssistantPanel';
import { EditorNotice } from '@/ui/EditorNotice';
import type { AssistantScope } from '@/core/assistantCommand';
import { reverseClip } from '@/core/reverseClip';
import { applyVisualEffects, effectSettings, type Grade } from '@/core/visualEffects';
import { GradeControls, MaskControls, gradeTabs } from '@/ui/VisualEffectControls';
import { textArtwork } from '@/core/textArtwork';
import { TextArtworkView } from '@/ui/TextArtworkView';
import { ExportPanel } from '@/ui/ExportPanel';
import { canvasRatioLabel, exportQuality } from '@/core/exportQuality';

const tools = ['Edit', 'Audio', 'Text', 'Overlay', 'Adjust', 'Aspect Ratio', 'Background'] as const;
const maskTabs: Record<string, Mask['shape'] | undefined> = { None: undefined, Circle: 'circle', Ellipse: 'ellipse', Rectangle: 'rectangle', Split: 'split', Diamond: 'diamond', Triangle: 'triangle', Heart: 'heart' };
const singlePanels = ['Blur', 'Advanced Warp', 'Scale', 'Position'];
const subtools: Record<string, string[]> = {
  Edit: ['Split', 'Volume', 'Delete', 'Speed', 'Beats', 'Crop', 'Duplicate', 'Replace', 'Overlay', 'Adjust clip', 'Opacity', 'Transform', 'Extract Audio', 'Reduce Noise', 'Freeze', 'Reverse', 'Mask'],
  Audio: ['Extract', 'Sounds', 'Record', 'Volume', 'Beats'],
  Text: ['Add Text', 'Edit Text', 'Font family', 'Text color', 'Stroke', 'Spacing', 'Shadow', 'Duplicate', 'Delete'],
  Overlay: ['Insert overlay', 'Layer order'],
  Background: ['Blur', 'Color', 'Image'],
  Adjust: Object.keys(gradeTabs),
  'Clip Adjust': Object.keys(gradeTabs),
  Mask: Object.keys(maskTabs),
  Transform: ['Mirror', 'Rotate', 'Advanced Warp', 'Scale', 'Position'],
};
const toolIcons: Record<string, keyof typeof Ionicons.glyphMap> = { Edit: 'cut-outline', Audio: 'musical-notes-outline', Text: 'text-outline', Overlay: 'layers-outline', Adjust: 'options-outline', 'Aspect Ratio': 'resize-outline', Background: 'image-outline', Split: 'cut-outline', Delete: 'trash-outline', Duplicate: 'copy-outline', Volume: 'volume-medium-outline', Speed: 'speedometer-outline', Beats: 'analytics-outline', Crop: 'crop-outline', Replace: 'swap-horizontal-outline', 'Adjust clip': 'options-outline', Opacity: 'contrast-outline', Mirror: 'swap-horizontal-outline', Rotate: 'refresh-outline', 'Extract Audio': 'musical-note-outline', 'Reduce Noise': 'pulse-outline', Freeze: 'snow-outline', Reverse: 'play-back-outline', Mask: 'ellipse-outline', 'Import audio': 'folder-open-outline', 'Extract from clip': 'musical-note-outline', Record: 'mic-outline', 'Insert audio': 'add-outline', 'Add Text': 'add-outline', 'Edit Text': 'create-outline', 'Font family': 'book-outline', 'Text color': 'color-palette-outline', 'Font size': 'resize-outline', 'Insert overlay': 'add-outline', 'Layer order': 'layers-outline' };
function ToolChoice({ label, active, recording, width, onPress, onLongPress }: { label: string; active: boolean; recording: boolean; width: number; onPress: () => void; onLongPress?: () => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const shownLabel = label === 'Record' && recording ? 'Stop recording' : label === 'Adjust clip' ? 'Adjust' : label === 'Font family' ? 'Font' : label === 'Text color' ? 'Color' : label;
  const effectIcons: Record<string, keyof typeof Ionicons.glyphMap> = { Brightness: 'sunny-outline', Contrast: 'contrast-outline', Saturation: 'color-filter-outline', Brilliance: 'sparkles-outline', Sharpen: 'triangle-outline', Clarity: 'eye-outline', HSL: 'analytics-outline', 'Color Wheel': 'color-palette-outline', Highlights: 'sunny-outline', Shadows: 'moon-outline', Whites: 'ellipse-outline', Blacks: 'contrast-outline', Temperature: 'thermometer-outline', Hue: 'color-filter-outline', Fade: 'layers-outline', Vignette: 'square-outline', Grain: 'grid-outline', None: 'close-outline', Circle: 'ellipse-outline', Ellipse: 'radio-button-off-outline', Rectangle: 'square-outline', Diamond: 'diamond-outline', Triangle: 'triangle-outline', Heart: 'heart-outline' };
  const extraGlyphs: Record<string, keyof typeof Ionicons.glyphMap> = { Stroke: 'pencil-outline', Spacing: 'resize-outline', Shadow: 'partly-sunny-outline',
    Transform: 'scan-outline', 'Advanced Warp': 'shapes-outline', Scale: 'resize-outline', Position: 'move-outline' };
  const glyph = label === 'Record' && recording ? 'stop-circle-outline' : label === 'Sounds' ? 'musical-note-outline' : label === 'Blur' ? 'water-outline' : effectIcons[label] ?? extraGlyphs[label] ?? toolIcons[label];
  if (!ios) {
    const material: Partial<Record<string, keyof typeof MaterialIcons.glyphMap>> = {
      Edit: 'content-cut', Split: 'content-cut', Text: 'title', Overlay: 'layers', Adjust: 'tune',
      'Aspect Ratio': 'aspect-ratio', Background: 'color-lens', Blur: 'blur-on', Delete: 'delete-outline',
      Volume: 'volume-up', Speed: 'speed', Crop: 'crop', Replace: 'swap-horiz', Duplicate: 'content-copy', Extract: 'library-music', Sounds: 'music-note',
      'Add Text': 'add-box', 'Edit Text': 'edit', 'Font family': 'font-download', 'Text color': 'palette', Stroke: 'border-color', Spacing: 'space-bar', Shadow: 'format-color-fill',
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
  const [grade, setGrade] = useState<Grade>({}), [mask, setMask] = useState<Mask>();
  const [textDraft, setTextDraft] = useState<TextStyle>({});
  const [positionDraft, setPositionDraft] = useState<Point>({ x: .5, y: .5 });
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2000);
    return () => clearTimeout(timer);
  }, [notice]);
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
  const reversing = useRef(false);
  const analyzed = useRef(new Set<string>());
  const [aiOpen, setAiOpen] = useState(false), [aiPrompt, setAiPrompt] = useState(''), [aiBusy, setAiBusy] = useState(false);
  const [aiScope, setAiScope] = useState<AssistantScope>('project'), [aiError, setAiError] = useState('');
  const [aiRange, setAiRange] = useState<[string, string]>(['0', '0']);
  const aiRunning = useRef<AbortController | null>(null);
  const [scale, setScale] = useState(42), [exporting, setExporting] = useState(false), [snap, setSnap] = useState(true);
  const [exportMode, setExportMode] = useState<'export' | 'quality' | null>(null);
  const [quality, setQuality] = useState(() => exportQuality(getPreference('quality')));
  const clock = useRef(time);
  clock.current = time;
  const [library, setLibrary] = useState<LibraryMode | null>(null);
  const [tracksOpen, setTracksOpen] = useState(false);
  const item = project?.items.find(i => i.id === selected);
  const previewEffects = useMemo(() => new Map(project?.items.filter(layer => layer.kind !== 'text' && layer.kind !== 'audio').map(layer => [layer.id,
    effectSettings(panel === 'Adjust' && menu === 'Adjust' ? grade : project.adjustments,
      panel === 'Adjust' && menu === 'Clip Adjust' && layer.id === selected ? grade : layer.adjustments,
      panel === 'Mask' && layer.id === selected ? mask : layer.mask,
      panel === 'Advanced Warp' && layer.id === selected ? Number(field) || 0 : layer.transform?.warp),
  ])), [project, panel, menu, grade, selected, mask, field]);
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
      aiRunning.current?.abort();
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
  const reverse = async () => {
    if (!project || reversing.current) return;
    reversing.current = true;
    setPlaying(false);
    try {
      const next = await reverseClip(project, selected, () => {
        if (!editing.current || !latestProject.current) throw new Error('The project was closed.');
        return latestProject.current;
      });
      update(next);
      setSeekRevision(revision => revision + 1);
      setNotice('Direction reversed');
    } catch (error) {
      if (editing.current) setNotice(error instanceof Error ? error.message : String(error));
    } finally { reversing.current = false; }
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
    if (menu === 'Adjust' || menu === 'Clip Adjust') { setActiveTool(name); return; }
    if (menu === 'Mask') {
      const shape = maskTabs[name];
      setMask(shape ? { shape, size: mask?.size ?? 1, feather: mask?.feather ?? 0 } : undefined);
      setActiveTool(name);
      return;
    }
    setActiveTool(name); setPanel(''); setField('');
    if (name === 'Transform') {
      if (!item || item.kind === 'audio' || item.kind === 'text') { setNotice('Select a video or image layer.'); return; }
      setMenu('Transform');
      setActiveTool('Mirror');
      return;
    }
    if (menu === 'Transform') {
      if (!item) return;
      setPlaying(false); setExpanded(false);
      seek(Math.max(item.start, Math.min(time, item.start + item.duration - .001)));
      if (name === 'Mirror') { if (run({ tool: 'mirror', targetId: item.id, axis: 'x' })) setNotice('Mirrored'); return; }
      if (name === 'Rotate') { if (run({ tool: 'rotate', targetId: item.id, value: ((item.transform?.rotation ?? 0) + 90) % 360 })) setNotice('Rotated 90°'); return; }
      if (name === 'Position') setPositionDraft(item.kind === 'video' ? item.transform?.position ?? { x: .5, y: .5 } : layerPosition(item, layers.indexOf(item)));
      setField(String(name === 'Advanced Warp' ? item.transform?.warp ?? 0 : item.transform?.scale ?? 1));
      setPanel(name);
      return;
    }
    if (name === 'Adjust clip' || name === 'Mask') {
      const source = project.media.find(media => media.id === item?.mediaId);
      if (!item || !source || source.type === 'audio') return;
      seek(Math.max(item.start, Math.min(time, item.start + item.duration - .001)));
      setPlaying(false); setExpanded(false); setNotice('');
      if (name === 'Mask') {
        setMask(item.mask);
        setActiveTool(Object.keys(maskTabs).find(key => maskTabs[key] === item.mask?.shape) ?? 'None');
        setMenu('Mask'); setPanel('Mask');
      } else {
        setGrade(item.adjustments ?? {}); setMenu('Clip Adjust'); setActiveTool('Brightness'); setPanel('Adjust');
      }
      return;
    }
    if (name === 'Sounds') { setPlaying(false); setLibrary('audio'); return; }
    if (['Font family', 'Edit Text', 'Text color', 'Stroke', 'Spacing', 'Shadow'].includes(name) && item?.kind !== 'text') {
      Alert.alert('Select text', 'Choose a text layer first.'); return;
    }
    if (name === 'Font family') { setPlaying(false); setFontOpen(true); return; }
    if (name === 'Image') { setLibrary('background'); return; }
    if (name === 'Record') return void recordAudio();
    if (name === 'Insert overlay' || name === 'Replace') { setPlaying(false); setLibrary(name === 'Insert overlay' ? 'overlay' : 'replace'); return; }
    if (name === 'Layer order') { setTracksOpen(true); return; }
    if (name === 'Crop') {
      if (!item || !['video', 'image', 'overlay'].includes(item.kind)) { setNotice('Select a video or image layer to crop.'); return; }
      setPlaying(false);
      setExpanded(false);
      seek(Math.max(item.start, Math.min(time, item.start + item.duration - .001)));
      setCrop(item.transform?.crop ?? FULL_CROP);
      setPanel('Crop');
      return;
    }
    if (name === 'Speed' || name === 'Volume' || name === 'Opacity') {
      if (!item) { Alert.alert('Select a clip', 'Choose a timeline item first.'); return; }
      if (name === 'Opacity' && item.kind === 'audio') { Alert.alert('Select a visual layer', 'Use Volume to change an audio layer.'); return; }
      if ((name === 'Volume' || name === 'Speed') && !['video', 'audio', 'overlay'].includes(item.kind)) { Alert.alert('Select a video or audio clip'); return; }
      setPanel(name);
      setField(String(name === 'Speed' ? item.speed ?? 1 : name === 'Volume' ? item.volume ?? 1 : keyframeValue(item, 'opacity', time, item.opacity ?? 1)));
      return;
    }
    if (name === 'Extract' || name === 'Extract Audio') return void extractAudio();
    if (name === 'Reduce Noise') return void extractAudio(true);
    if (name === 'Freeze') return void freezeFrame();
    if (name === 'Reverse') return void reverse();
    if (name === 'Split') return run({ tool: 'split', targetId: selected, at: time });
    if (name === 'Delete') return run({ tool: 'delete', targetId: selected });
    if (name === 'Duplicate') return run({ tool: 'duplicate', targetId: selected });
    if (name === 'Overlay') return run({ tool: 'toOverlay', targetId: selected });
    if (name === 'Beats') return void findBeats();
    if (['Add Text', 'Edit Text', 'Stroke', 'Spacing', 'Shadow'].includes(name)) {
      setPlaying(false);
      setTextDraft(name === 'Add Text' ? {} : { ...item?.textStyle });
      if (item?.kind === 'text' && name !== 'Add Text') seek(Math.min(item.start + item.duration - .001, Math.max(item.start, time)));
    }
    if (name === 'Blur') setPlaying(false);
    setPanel(name);
    setField(name === 'Edit Text' ? item?.text ?? ''
      : name === 'Add Text' ? ''
      : name === 'Text color' ? item?.textStyle?.color ?? '#FFFFFF'
      : name === 'Color' ? project.background?.color ?? '#000000'
      : name === 'Blur' ? String(project.background?.type === 'blur' ? (project.background.blur ?? .375) * 40 : 15)
      : '0');
  };
  const applyPanel = () => {
    const value = Number(field), targetId = selected;
    if (panel === 'Adjust' || panel === 'Mask') {
      try {
        update(applyVisualEffects(project!, panel === 'Adjust' && menu === 'Adjust' ? undefined : targetId,
          panel === 'Mask' ? { mask, clearMask: !mask } : { adjustments: grade }));
        setMenu(panel === 'Mask' || menu === 'Clip Adjust' ? 'Edit' : '');
        setActiveTool(panel === 'Mask' ? 'Mask' : menu === 'Clip Adjust' ? 'Adjust clip' : 'Adjust');
        return true;
      } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); return false; }
    }
    if (panel === 'Add Text') return run({ tool: 'addText', text: field, at: time, textStyle: { fontSize: textDraft.fontSize ?? 27 } });
    if (panel === 'Edit Text') return run({ tool: 'textStyle', targetId, text: field, textStyle: { fontSize: textDraft.fontSize ?? 27 } });
    if (panel === 'Text color') return run({ tool: 'textStyle', targetId, textStyle: { color: field } });
    if (panel === 'Stroke') return run({ tool: 'textStyle', targetId, textStyle: { strokeWidth: textDraft.strokeWidth ?? 0, strokeColor: textDraft.strokeColor ?? '#000000' } });
    if (panel === 'Spacing') return run({ tool: 'textStyle', targetId, textStyle: { letterSpacing: textDraft.letterSpacing ?? 0, lineHeightRatio: textDraft.lineHeightRatio ?? 1.1 } });
    if (panel === 'Shadow') return run({ tool: 'textStyle', targetId, textStyle: { shadowRadius: textDraft.shadowRadius ?? 4 } });
    if (item && (panel === 'Advanced Warp' || panel === 'Scale' || panel === 'Position')) {
      const change = panel === 'Advanced Warp' ? { warp: value } : panel === 'Scale' ? { scale: value } : { position: positionDraft };
      update({ ...project!, items: project!.items.map(layer => layer.id === item.id ? { ...layer, transform: { ...layer.transform, ...change } } : layer) });
      return true;
    }
    if (panel === 'Opacity' && item?.keyframes?.some(point => point.property === 'opacity')) {
      const at = Math.min(item.start + item.duration, Math.max(item.start, time));
      return run({ tool: 'keyframe', targetId, property: 'opacity', at, value });
    }
    if (panel === 'Volume' || panel === 'Speed' || panel === 'Opacity' || panel === 'Layer order') return run({ tool: panel === 'Layer order' ? 'layerOrder' : panel.toLowerCase() as 'volume' | 'speed' | 'opacity', targetId, value });
    if (panel === 'Crop') return run({ tool: 'crop', targetId, crop });
    if (panel === 'Color') return run({ tool: 'background', mode: 'color', color: field.slice(0, 7) });
    if (panel === 'Blur') return run({ tool: 'background', mode: 'blur', value: value / 40 });
  };
  const openExport = () => {
    setPlaying(false);
    setQuality(exportQuality(getPreference('quality')));
    setExportMode('export');
  };
  const doExport = async () => {
    if (!project || exporting) return;
    setExportMode(null);
    setPlaying(false); setExporting(true);
    try {
      const output = await exportProject(project, quality);
      let saved = false;
      if (getPreference('saveExports', 'true') === 'true') {
        try {
          const systemRequiresPermission = !android || Number(Platform.Version) < 29;
          const permission = systemRequiresPermission ? await requestPermissionsAsync(true) : undefined;
          if (permission?.granted === false) setNotice(android ? 'Gallery access is off. You can still share the video.' : 'Photos access is off. You can still share the video.');
          else { await saveToLibraryAsync(output); saved = true; }
        } catch { setNotice('Could not save to your library. You can still share the exported video.'); }
      }
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(output, { mimeType: 'video/mp4', dialogTitle: 'Share edited video' });
      else setNotice(saved ? 'Export saved' : 'Video exported');
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setExporting(false); }
  };
  const askLocalAI = async () => {
    if (!project || aiRunning.current || !aiPrompt.trim()) return;
    const request = new AbortController();
    aiRunning.current = request;
    setAiBusy(true);
    setAiError('');
    Keyboard.dismiss();
    try {
      const seconds = (value: string) => value.trim() ? Number(value.replace(',', '.')) : NaN;
      const result = await runOneLocalEdit(project, aiPrompt, {
        scope: aiScope, selectedId: selected, playhead: time, from: seconds(aiRange[0]), to: seconds(aiRange[1]),
      }, request.signal, () => {
        if (!editing.current || request.signal.aborted || !latestProject.current) throw new Error('The edit was cancelled.');
        return latestProject.current;
      });
      if (request.signal.aborted || !editing.current) return;
      update(result.project); setAiOpen(false); setAiPrompt(''); setNotice('Edit applied');
    } catch (error) { if (!request.signal.aborted && editing.current) setAiError(error instanceof Error ? error.message : String(error)); }
    finally { aiRunning.current = null; setAiBusy(false); }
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
  const blur = panel === 'Blur' ? Number(field) / 40 : project.background?.type === 'blur' && panel !== 'Color' ? project.background.blur ?? .375 : undefined;
  const displayPose = (clip: Item, position: { x: number; y: number }): CanvasPose => canvasDraft?.id === clip.id ? canvasDraft.pose : {
    position: panel === 'Position' && clip.id === selected ? positionDraft : {
      x: keyframeValue(clip, 'x', time, position.x),
      y: keyframeValue(clip, 'y', time, position.y),
    },
    rotation: keyframeValue(clip, 'rotation', time, clip.transform?.rotation ?? 0),
    scale: panel === 'Scale' && clip.id === selected ? Number(field) || 1 : keyframeValue(clip, 'scale', time, clip.transform?.scale ?? 1),
  };
  const opacityOf = (clip: Item) => Math.max(0, Math.min(1, panel === 'Opacity' && clip.id === selected
    ? Number(field) : keyframeValue(clip, 'opacity', time, clip.opacity ?? 1)));
  const paint = (clip: Item) => {
    const { rotation, scale } = displayPose(clip, { x: .5, y: .5 });
    return { opacity: opacityOf(clip), transform: [{ rotate: `${rotation}deg` as const }, { scaleX: scale * (clip.transform?.mirrorX ? -1 : 1) }, { scaleY: scale * (clip.transform?.mirrorY ? -1 : 1) }] };
  };
  const fit = (width: number, height: number, ratio: number) => ({ width: Math.min(width, height * ratio), height: Math.min(height, width / ratio) });
  const sourceRatio = (source?: Project['media'][number], crop?: Crop) =>
    (source?.width ?? 16) * (crop?.width ?? 1) / ((source?.height ?? 9) * (crop?.height ?? 1));
  const mainPose = current ? displayPose(current, current.transform?.position ?? { x: .5, y: .5 }) : undefined;
  const paintMain = (fullScreen: boolean) => {
    if (!current || !mainPose) return {};
    const appearance = paint(current), width = fullScreen ? windowWidth : previewWidth, height = fullScreen ? windowWidth * canvas.height / canvas.width : canvasHeight;
    return { opacity: appearance.opacity, transform: [{ translateX: (mainPose.position.x - .5) * width }, { translateY: (mainPose.position.y - .5) * height }, ...appearance.transform] };
  };
  const visibleMask = (clip: Item) => panel === 'Mask' && clip.id === selected ? mask : clip.mask;
  const fontScale = (fullScreen: boolean) => (fullScreen ? windowWidth : previewWidth) / 390;
  const visual = (clip: Item) => previewEffects.get(clip.id);
  const visualError = (message: string) => { setPlaying(false); setNotice(message); };
  const canvasElements: CanvasElement[] = activeLayers.map(clip => {
    const source = project.media.find(media => media.id === clip.mediaId);
    const size = clip.kind === 'text' ? textSizes[clip.id] ?? { width: previewWidth * .55, height: canvasHeight * .25 }
      : fit(previewWidth * .18, canvasHeight * .18, sourceRatio(source, clip.transform?.crop));
    return { id: clip.id, pose: displayPose(clip, layerPosition(clip, layers.indexOf(clip))), ...size, opacity: opacityOf(clip), mask: visibleMask(clip),
      mirrorX: clip.transform?.mirrorX, mirrorY: clip.transform?.mirrorY, warp: visual(clip)?.warp };
  });
  if (current && media && mainPose) canvasElements.unshift({ id: current.id, pose: mainPose,
    ...fit(previewWidth, canvasHeight, sourceRatio(media, current.transform?.crop)), opacity: opacityOf(current), mask: visibleMask(current),
    mirrorX: current.transform?.mirrorX, mirrorY: current.transform?.mirrorY, warp: visual(current)?.warp });
  const focusedCanvasElement = linkedAudioSelected ? undefined : canvasElements.find(layer => layer.id === selected);
  const advanceVideo = (clip: Item, sourceTime?: number) => {
    const endTime = clip.start + clip.duration;
    const next = sourceTime === undefined ? endTime : Math.min(endTime, clip.start + Math.max(0, sourceTime - clip.sourceStart) / (clip.speed ?? 1));
    if (next >= duration - .0001) { setTime(duration); setPlaying(false); }
    else if (next >= clock.current - .025) setTime(next);
  };
  const renderPreview = (fullScreen = false) => <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' }}><View style={{ width: fullScreen ? '100%' : previewWidth, height: fullScreen ? undefined : canvasHeight, aspectRatio: canvas.width / canvas.height, overflow: 'hidden', backgroundColor: panel === 'Color' ? field : project.background?.type === 'color' ? project.background.color : '#000000', justifyContent: 'center' }}>
    {panel !== 'Color' && panel !== 'Blur' && project.background?.type === 'image' && <Image source={{ uri: project.media.find(m => m.id === project.background?.mediaId)?.uri }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />}
    {blur !== undefined && media && current && <ClipPreview key={'backdrop:' + current.id + ':' + media.id} uri={media.uri} still={media.type === 'image'}
      visual={{ grade: [], blur }} cover sourceRatio={(media.width ?? 16) / (media.height ?? 9)} containerRatio={canvas.width / canvas.height}
      time={(displayTime - current.start) * (current.speed ?? 1) + current.sourceStart} seekRevision={seekRevision}
      speed={panel === 'Speed' && current.id === selected ? Number(field) || 1 : current.speed ?? 1} playing={playing && fullScreen === full}
      volume={0} onVideoError={visualError} />}
    {media && current && <View style={{ flex: 1, ...paintMain(fullScreen) }}>
      <ClipPreview key={current.id + ':' + media.id} uri={media.uri} still={media.type === 'image'} visual={visual(current)} onVideoError={visualError} time={(displayTime - current.start) * (current.speed ?? 1) + current.sourceStart}
        seekRevision={seekRevision} speed={panel === 'Speed' && current.id === selected ? Number(field) || 1 : current.speed ?? 1}
        volume={panel === 'Volume' && current.id === selected ? Number(field) : current.volume ?? 1} crop={current.transform?.crop}
        sourceRatio={(media.width ?? 16) / (media.height ?? 9)} containerRatio={canvas.width / canvas.height}
        playing={playing && (fullScreen === full)} onVideoTime={value => advanceVideo(current, value)} onVideoEnd={() => advanceVideo(current)} />
    </View>}
    {activeLayers.map(layer => {
      const source = project.media.find(m => m.id === layer.mediaId);
      const isText = layer.kind === 'text';
      const { x, y } = displayPose(layer, layerPosition(layer, layers.indexOf(layer))).position;
      const frame = { position: 'absolute' as const, width: isText ? '55%' as const : '18%' as const, height: isText ? '25%' as const : '18%' as const, left: `${x * 100 - (isText ? 27.5 : 9)}%` as const, top: `${y * 100 - (isText ? 12.5 : 9)}%` as const, ...paint(layer) };
      if (isText) {
        const style = layer.id !== selected ? layer.textStyle :
          panel === 'Text color' ? { ...layer.textStyle, color: field } :
          ['Edit Text', 'Stroke', 'Spacing', 'Shadow'].includes(panel) ? textDraft : layer.textStyle;
        return <View key={layer.id} pointerEvents="none" style={frame}><TextArtworkView
          canvasScale={fontScale(fullScreen)} artwork={textArtwork(panel === 'Edit Text' && layer.id === selected ? field : layer.text ?? '', style)}
          onBounds={({ width, height }) => {
          if (fullScreen) return;
          setTextSizes(values => values[layer.id]?.width === width && values[layer.id]?.height === height ? values : { ...values, [layer.id]: { width, height } });
        }} /></View>;
      }
      if (source?.type === 'image' || source?.type === 'video') return <View key={layer.id} pointerEvents="none" style={frame}><ClipPreview uri={source.uri} still={source.type === 'image'} visual={visual(layer)} onVideoError={visualError} time={(time - layer.start) * (layer.speed ?? 1) + layer.sourceStart} seekRevision={seekRevision} speed={layer.speed ?? 1}
        crop={layer.transform?.crop} sourceRatio={sourceRatio(source)} containerRatio={canvas.width / canvas.height}
        volume={panel === 'Volume' && layer.id === selected ? Number(field) : layer.volume ?? 1} playing={playing && (fullScreen === full)} /></View>;
      return null;
    })}
    {panel === 'Add Text' && field.trim() && <View pointerEvents="none" style={{ position: 'absolute', top: '56.5%', left: '22.5%', width: '55%', height: '25%' }}>
      <TextArtworkView artwork={textArtwork(field, textDraft)} canvasScale={fontScale(fullScreen)} />
    </View>}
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
      {android ? <Pressable accessibilityRole="button" accessibilityLabel="Export" disabled={exporting} onPress={openExport} style={{ height: 48, borderRadius: 24, backgroundColor: c.blue, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {exporting ? <ActivityIndicator size="small" color={c.onPrimary} /> : <MaterialIcons name="share" size={19} color={c.onPrimary} />}
        <Text style={{ color: c.onPrimary, fontSize: 16, fontWeight: '600' }}>{exporting ? 'Exporting' : 'Export'}</Text>
      </Pressable> : <Action label={exporting ? 'Exporting' : 'Export'} disabled={exporting} primary onPress={openExport} />}
    </View>
    <View accessibilityElementsHidden={expanded} importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'} style={{ height: expanded ? 0 : previewHeight, overflow: 'hidden', backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }}>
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
      <Pressable accessibilityRole="button" accessibilityLabel="Talk to AI" onPress={() => {
        setPlaying(false);
        setAiScope(item ? 'clip' : duration > 0 ? 'range' : 'project');
        setAiRange([Math.max(0, time - 1).toFixed(2), Math.min(duration, time + 3).toFixed(2)]);
        setAiError('');
        setAiOpen(true);
      }} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        {android ? <MaterialIcons name="forum" size={23} color={c.text} /> : <Ionicons name="chatbubble-ellipses-outline" size={23} color={c.text} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Toggle opacity keyframe" disabled={!item || item.kind === 'audio' || linkedAudioSelected || time < item.start || time > item.start + item.duration}
        onPress={() => {
          if (!item) return;
          const point = item.keyframes?.find(point => point.property === 'opacity' && Math.abs(point.time - time) < .03);
          if (point) {
            update({ ...project, items: project.items.map(clip => clip.id === item.id ? { ...clip, keyframes: clip.keyframes?.filter(candidate => candidate !== point) } : clip) });
            editorHaptic();
          } else if (run({ tool: 'keyframe', targetId: item.id, at: time, property: 'opacity', value: keyframeValue(item, 'opacity', time, item.opacity ?? 1) })) editorHaptic();
        }} style={{ width: 48, height: 48, opacity: item && item.kind !== 'audio' && !linkedAudioSelected ? 1 : .42, alignItems: 'center', justifyContent: 'center' }}>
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
        if (project.items.some(item => item.mediaId === source.id) || project.background?.mediaId === source.id || project.media.some(media => media.reversedFrom?.id === source.id)) {
          Alert.alert('Media is in use', 'Remove it from the timeline before removing it from the library.');
          return;
        }
        update({ ...project, media: project.media.filter(media => media.id !== source.id) });
      }} />
    <TracksPanel project={project} visible={tracksOpen} onClose={() => setTracksOpen(false)}
      onToggle={trackId => update({ ...project, tracks: project.tracks.map(track => track.id === trackId ? { ...track, hidden: !track.hidden } : track) })}
      onOrder={(trackId, direction) => update(reorderTrack(project, trackId, direction))} />
    {!!panel && <ControlPanel approvedEffectLayout={['Adjust', 'Mask', 'Add Text', 'Edit Text', 'Text color', 'Stroke', 'Spacing', 'Shadow', ...singlePanels].includes(panel)} bottomInset={singlePanels.includes(panel) ? insets.bottom : 0}
      title={panel === 'Adjust' ? `${menu === 'Clip Adjust' ? 'Clip' : 'Project'} · ${activeTool}` : panel === 'Mask' ? `Mask · ${activeTool}` : panel === 'Text color' ? 'Color' : panel} onCancel={() => {
      Keyboard.dismiss(); setPanel('');
      if (panel === 'Mask' || menu === 'Clip Adjust') { setMenu('Edit'); setActiveTool(panel === 'Mask' ? 'Mask' : 'Adjust clip'); }
      else if (panel === 'Adjust') { setMenu(''); setActiveTool('Adjust'); }
    }}
      onReset={() => {
        if (panel === 'Adjust') setGrade({});
        else if (panel === 'Mask') { setMask(undefined); setActiveTool('None'); }
        else if (panel === 'Crop') setCrop(FULL_CROP);
        else if (panel === 'Color') setField('#000000');
        else if (panel === 'Text color') setField('#FFFFFF');
        else if (panel === 'Edit Text' || panel === 'Add Text') { setField(panel === 'Edit Text' ? item?.text ?? '' : ''); setTextDraft({ ...textDraft, fontSize: 27 }); }
        else if (panel === 'Stroke') setTextDraft({ ...textDraft, strokeWidth: 0, strokeColor: '#000000' });
        else if (panel === 'Spacing') setTextDraft({ ...textDraft, letterSpacing: 0, lineHeightRatio: 1.1, lineHeight: undefined });
        else if (panel === 'Shadow') setTextDraft({ ...textDraft, shadowRadius: 4 });
        else if (panel === 'Position') setPositionDraft({ x: .5, y: .5 });
        else if (panel === 'Scale') setField('1');
        else setField(panel === 'Speed' || panel === 'Volume' || panel === 'Opacity' ? '1' : '0');
      }}
      onApply={() => { if (applyPanel()) { Keyboard.dismiss(); setPanel(''); } }}>
      {panel === 'Adjust' ? <GradeControls tab={activeTool as keyof typeof gradeTabs} grade={grade} onChange={setGrade} /> :
        panel === 'Mask' ? <MaskControls mask={mask} onChange={setMask} /> :
        panel === 'Crop' ? <CropRatios ratio={cropRatio} onChange={setCrop} /> :
        panel === 'Text color' || panel === 'Color' ? <ColorControl color={field} onChange={setField} allowAlpha={panel === 'Text color'} /> :
        panel === 'Add Text' || panel === 'Edit Text' ? <>
          <TextInput autoFocus accessibilityLabel={panel} value={field} onChangeText={setField} maxLength={500} style={{ backgroundColor: android ? c.bg : c.track, color: c.text, paddingHorizontal: 12, minHeight: 46, borderWidth: android ? 1 : 0, borderColor: c.muted, borderRadius: android ? 4 : 13 }} />
          <ValueSlider name="Size" value={textDraft.fontSize ?? 27} min={10} max={86} step={1} output={String(textDraft.fontSize ?? 27)} onChange={fontSize => setTextDraft({ ...textDraft, fontSize })} />
        </> :
        panel === 'Stroke' ? <>
          <ColorControl color={textDraft.strokeColor ?? '#000000'} onChange={strokeColor => setTextDraft({ ...textDraft, strokeColor })} allowAlpha />
          <ValueSlider name="Stroke" value={textDraft.strokeWidth ?? 0} min={0} max={4} step={.1} output={String(Number((textDraft.strokeWidth ?? 0).toFixed(1)))} onChange={strokeWidth => setTextDraft({ ...textDraft, strokeWidth })} />
        </> :
        panel === 'Spacing' ? <>
          <ValueSlider name="Spacing" value={textDraft.letterSpacing ?? 0} min={-3} max={18} step={.1} output={String(Number((textDraft.letterSpacing ?? 0).toFixed(1)))} onChange={letterSpacing => setTextDraft({ ...textDraft, letterSpacing })} />
          <ValueSlider name="Line height" value={(textDraft.lineHeightRatio ?? 1.1) * 100} min={70} max={190} step={1} output={String(Math.round((textDraft.lineHeightRatio ?? 1.1) * 100))} onChange={line => setTextDraft({ ...textDraft, lineHeightRatio: line / 100 })} />
        </> :
        panel === 'Shadow' ?
          <ValueSlider name="Shadow" value={textDraft.shadowRadius ?? 4} min={0} max={22} step={1} output={String(textDraft.shadowRadius ?? 4)} onChange={shadowRadius => setTextDraft({ ...textDraft, shadowRadius })} /> :
        panel === 'Position' ? <>
          {(['x', 'y'] as const).map((axis, index) => <ValueSlider key={axis} name={index ? 'Vertical' : 'Horizontal'} value={(positionDraft[axis] - .5) * 100} min={-80} max={80} step={1}
            output={String(Math.round((positionDraft[axis] - .5) * 100))} onChange={position => setPositionDraft({ ...positionDraft, [axis]: .5 + position / 100 })} />)}
        </> :
          <ValueSlider name={panel} value={Number(field) || 0}
            min={panel === 'Speed' ? .25 : panel === 'Advanced Warp' ? -45 : panel === 'Scale' ? .1 : 0}
            max={panel === 'Speed' ? 4 : panel === 'Advanced Warp' ? 45 : panel === 'Blur' ? 40 : panel === 'Scale' ? 3 : 1}
            step={panel === 'Speed' ? .25 : panel === 'Advanced Warp' || panel === 'Blur' ? 1 : panel === 'Scale' ? .05 : .01}
            output={panel === 'Speed' ? field + '×' : panel === 'Volume' || panel === 'Opacity' ? Math.round(Number(field) * 100) + '%' : field}
            onChange={value => setField(String(Math.round(value * 100) / 100))} />}
    </ControlPanel>}
    {!singlePanels.includes(panel) && <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, alignItems: 'center', backgroundColor: c.dock, paddingBottom: insets.bottom }}>
      {menu && <Glyph label="Back to tools" icon={android ? 'arrow-back' : 'chevron-back'} onPress={() => { Keyboard.dismiss(); setMenu(['Mask', 'Clip Adjust', 'Transform'].includes(menu) ? 'Edit' : ''); setPanel(''); setActiveTool(menu === 'Clip Adjust' ? 'Adjust clip' : menu); }} />}
      <ToolDock names={menu === 'Audio' && item?.kind === 'audio' ? subtools.Audio.filter(tool => tool !== 'Extract') : menu ? subtools[menu] : tools} compact={menu === 'Audio'} selected={activeTool} recording={recording} onMarkBeat={() => run({ tool: 'beatMarker', at: time })} onSelect={name => {
        if (!menu && name === 'Aspect Ratio') { setPlaying(false); setAspectOpen(true); }
        else if (!menu && name === 'Adjust') { setPlaying(false); setExpanded(false); setNotice(''); setGrade(project.adjustments ?? {}); setMenu('Adjust'); setActiveTool('Brightness'); setPanel('Adjust'); }
        else if (!menu) { setMenu(name); setActiveTool(subtools[name][0]); }
        else choose(name);
      }} />
    </View>}
    <Modal visible={full} onRequestClose={() => setFull(false)} animationType="fade"><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>{renderPreview(true)}<View style={{ position: 'absolute', top: insets.top, right: 12 }}><Glyph label="Close full screen" icon="close" onPress={() => setFull(false)} /></View></View></Modal>
    <EditorNotice message={notice} />
    <ExportPanel mode={exportMode} quality={quality} duration={formatTime(duration)} canvas={canvasRatioLabel(canvas.width, canvas.height)}
      onChange={setQuality} onMode={setExportMode} onExport={() => { void doExport(); }} />
    <AssistantPanel visible={aiOpen} scope={aiScope} selected={!!item} canSplit={!!item && time > item.start + .1 && time < item.start + item.duration - .1}
      hasAudio={!!item && ['video', 'audio'].includes(project.media.find(source => source.id === item.mediaId)?.type ?? '')}
      visual={!!item && ['video', 'image', 'overlay'].includes(item.kind)}
      detail={aiScope === 'project' ? `Whole project · ${formatTime(duration)}` : !item ? 'Select a clip' : `${item.text ?? project.media.find(media => media.id === item.mediaId)?.name ?? 'Selected clip'} · ${item.duration.toFixed(1)} s`}
      value={aiPrompt} busy={aiBusy} notice={aiError} range={aiRange} hasTimeline={duration > 0}
      onRange={setAiRange} onScope={setAiScope} onChange={setAiPrompt} onSend={() => { void askLocalAI(); }}
      onClose={() => { Keyboard.dismiss(); aiRunning.current?.abort(); setAiOpen(false); }} />
    <FontPanel visible={fontOpen} onClose={() => setFontOpen(false)}
      onSelect={font => run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: font.family, fontUri: font.uri } })} />
    <AspectPanel visible={aspectOpen} width={canvas.width} height={canvas.height} onClose={() => setAspectOpen(false)}
      onApply={(width, height) => run({ tool: 'aspect', width, height })} />
  </KeyboardAvoidingView>;
}
