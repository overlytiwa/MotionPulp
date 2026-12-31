import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Image, LayoutAnimation, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { VideoView, useVideoPlayer } from 'expo-video';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioRecorder } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { chooseMedia } from '@/core/import';
import { audioDuration, chooseAudio, keepRecordedAudio } from '@/core/audioImport';
import { Project, Item, Adjustment, end, id, insertVideo, keyframeValue, moveItem, reconcile, reorderTrack, snappedMoveDelta, trim } from '@/core/model';
import { exportProject } from '@/core/export';
import { applyTool } from '@/core/commands';
import { runOneLocalEdit } from '@/core/localAI';
import { useProjects } from '@/state/projects';
import { Action, Glyph, Heading, usePalette } from '@/ui/primitives';
import { TimelineClip } from '@/ui/TimelineClip';
import { AudioLayer } from '@/ui/AudioLayer';
import { FREE_FONTS } from '@/core/fontCatalog';
import { importCustomFont, installFreeFont, loadProjectFont } from '@/core/fonts';

const WIDTH = Dimensions.get('window').width;
const tools = ['Edit', 'Audio', 'Text', 'Overlay', 'Adjust', 'Aspect Ratio', 'Background'] as const;
const subtools: Record<string, string[]> = {
  Edit: ['Split', 'Trim start', 'Trim end', 'Volume', 'Delete', 'Speed', 'Beats', 'Crop', 'Duplicate', 'Replace', 'Overlay', 'Adjust clip', 'Opacity', 'Mirror', 'Rotate', 'Extract Audio', 'Reduce Noise', 'Freeze', 'Reverse', 'Mask'],
  Audio: ['Import audio', 'Extract from clip', 'Record', 'Insert audio'],
  Text: ['Add Text', 'Edit Text', 'Font family', 'Text color', 'Font size'],
  Overlay: ['Insert overlay', 'Layer order'],
  Adjust: ['Brightness', 'Contrast', 'Saturation', 'Brilliance', 'Sharpen', 'Clarity', 'Highlights', 'Shadows', 'Whites', 'Blacks', 'Temperature', 'Hue', 'Fade', 'Vignette', 'Grain'],
  'Aspect Ratio': ['9:16', '16:9', '1:1', '4:5', '4:3', '3:4', '21:9', 'Custom'],
  Background: ['Black', 'White', 'Custom color', 'Image'],
};
const toolIcons: Record<string, keyof typeof Ionicons.glyphMap> = { Edit: 'cut-outline', Audio: 'musical-notes-outline', Text: 'text-outline', Overlay: 'layers-outline', Adjust: 'options-outline', 'Aspect Ratio': 'resize-outline', Background: 'color-palette-outline', Split: 'cut-outline', 'Trim start': 'return-up-back-outline', 'Trim end': 'return-up-forward-outline', Delete: 'trash-outline', Duplicate: 'copy-outline', Volume: 'volume-medium-outline', Speed: 'speedometer-outline', Beats: 'radio-button-on-outline', Crop: 'crop-outline', Replace: 'swap-horizontal-outline', 'Adjust clip': 'options-outline', Opacity: 'contrast-outline', Mirror: 'swap-horizontal-outline', Rotate: 'refresh-outline', 'Extract Audio': 'musical-note-outline', 'Reduce Noise': 'pulse-outline', Freeze: 'snow-outline', Reverse: 'play-back-outline', Mask: 'ellipse-outline', 'Import audio': 'folder-open-outline', 'Extract from clip': 'musical-note-outline', Record: 'mic-outline', 'Insert audio': 'add-outline', 'Add Text': 'add-outline', 'Edit Text': 'create-outline', 'Font family': 'text-outline', 'Text color': 'color-palette-outline', 'Font size': 'text-outline', 'Insert overlay': 'add-outline', 'Layer order': 'layers-outline' };
function ToolChoice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const c = usePalette(), ios = Platform.OS === 'ios';
  const face = <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={{ minWidth: ios ? 55 : 72, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: active && !ios ? c.blue + '25' : 'transparent' }}><Ionicons name={toolIcons[label] ?? 'ellipse-outline'} size={ios ? 24 : 22} color={active ? c.text : c.muted} />{!ios && <Text style={{ color: c.muted, fontSize: 10, marginTop: 2 }}>{label}</Text>}</Pressable>;
  return active && ios && isLiquidGlassAvailable() ? <GlassView isInteractive colorScheme={c.bg === '#FFFFFF' ? 'light' : 'dark'} style={{ borderRadius: 18 }}>{face}</GlassView> : <View style={active && ios ? { borderRadius: 18, backgroundColor: c.surface } : undefined}>{face}</View>;
}
function Preview({ uri, time, playing, speed = 1, volume = 1, onTick }: { uri: string; time: number; playing: boolean; speed?: number; volume?: number; onTick: (v: number) => void }) {
  const player = useVideoPlayer({ uri }, p => { p.loop = false; });
  useEffect(() => { if (Math.abs(player.currentTime - time) > .25) player.currentTime = time; }, [player, time]);
  useEffect(() => { if (playing) player.play(); else player.pause(); }, [player, playing]);
  useEffect(() => { player.playbackRate = speed; player.volume = volume; }, [player, speed, volume]);
  useEffect(() => { if (!playing) return; const timer = setInterval(() => onTick(player.currentTime), 150); return () => clearInterval(timer); }, [player, playing, onTick]);
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls={false} />;
}
export default function Editor() {
  const { id: projectId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter(), store = useProjects(), c = usePalette();
  const [project, setProject] = useState<Project | undefined>(() => store.find(projectId));
  const [history, setHistory] = useState<Project[]>([]), [future, setFuture] = useState<Project[]>([]);
  const [selected, setSelected] = useState<string>(), [time, setTime] = useState(0), [playing, setPlaying] = useState(false), [menu, setMenu] = useState(''), [text, setText] = useState(''), [expanded, setExpanded] = useState(false), [full, setFull] = useState(false);
  const [activeTool, setActiveTool] = useState('Edit');
  const [panel, setPanel] = useState(''), [field, setField] = useState(''), [adjustScope, setAdjustScope] = useState<'clip' | 'project'>('project');
  const [maskShape, setMaskShape] = useState<'circle' | 'rectangle' | 'ellipse'>('ellipse');
  const [fontOpen, setFontOpen] = useState(false), [fontSearch, setFontSearch] = useState(''), [fontBusy, setFontBusy] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [aiOpen, setAiOpen] = useState(false), [aiPrompt, setAiPrompt] = useState(''), [aiBusy, setAiBusy] = useState(false);
  const [scale, setScale] = useState(44), [exporting, setExporting] = useState(false), [snap, setSnap] = useState(true);
  const scroller = useRef<React.ElementRef<typeof ScrollView>>(null);
  const pinchBase = useRef(44);
  const item = project?.items.find(i => i.id === selected);
  useEffect(() => { for (const layer of project?.items ?? []) if (layer.textStyle?.fontFamily && layer.textStyle.fontUri) loadProjectFont(layer.textStyle.fontFamily, layer.textStyle.fontUri).catch(() => {}); }, [project?.id]);
  const current = project?.items.find(i => (i.kind === 'video' || i.kind === 'image') && i.start <= time && time < i.start + i.duration);
  const media = project?.media.find(m => m.id === current?.mediaId);
  const activeAudio = project?.items.filter(i => i.kind === 'audio' && i.start <= time && time < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden).map(i => ({ item: i, uri: project.media.find(m => m.id === i.mediaId)?.uri })).filter((x): x is { item: Item; uri: string } => !!x.uri) ?? [];
  const activeLayers = project?.items.filter(i => i.kind !== 'video' && i.kind !== 'audio' && i.id !== current?.id && i.start <= time && time < i.start + i.duration && !project.tracks.find(t => t.id === i.trackId)?.hidden) ?? [];
  const pinch = Gesture.Pinch().runOnJS(true).onBegin(() => { pinchBase.current = scale; }).onUpdate(e => setScale(Math.max(24, Math.min(140, pinchBase.current * e.scale))));
  useEffect(() => { scroller.current?.scrollTo({ x: time * scale, animated: false }); }, [scale]);
  useEffect(() => { if (playing) scroller.current?.scrollTo({ x: time * scale, animated: false }); }, [playing, time, scale]);
  const update = (next: Project) => { if (!project) return; setHistory(xs => [...xs.slice(-49), project]); setFuture([]); const value = reconcile(next); setProject(value); store.save(value); Haptics.selectionAsync(); };
  const undo = () => { if (!history.length || !project) return; const prior = history.at(-1)!; setHistory(xs => xs.slice(0, -1)); setFuture(xs => [...xs, project]); setProject(prior); store.save(prior); };
  const redo = () => { if (!future.length || !project) return; const next = future.at(-1)!; setFuture(xs => xs.slice(0, -1)); setHistory(xs => [...xs, project]); setProject(next); store.save(next); };
  const add = async (type: 'video' | 'image') => { if (!project) return; try { const found = await chooseMedia(type); if (!found.length) return; update({ ...project, media: [...project.media, ...found] }); Alert.alert('Added to library', 'Choose an item from the library to insert it on the timeline.'); } catch (e) { Alert.alert('Import failed', String(e)); } };
  const addAudio = async () => { if (!project) return; try { const found = await chooseAudio(); if (found.length) { update({ ...project, media: [...project.media, ...found] }); setLibrary(true); } } catch (e) { Alert.alert('Import failed', String(e)); } };
  const recordAudio = async () => { if (!project) return; try { if (recording) { await recorder.stop(); setRecording(false); if (!recorder.uri) throw new Error('No recording was saved.'); const imported = keepRecordedAudio(recorder.uri); imported.duration = await audioDuration(imported.uri); update({ ...project, media: [...project.media, imported] }); setLibrary(true); } else { const permission = await requestRecordingPermissionsAsync(); if (!permission.granted) throw new Error('Microphone permission is required to record audio.'); await recorder.prepareToRecordAsync(); recorder.record(); setRecording(true); } } catch (e) { setRecording(false); Alert.alert('Recording unavailable', String(e)); } };
  const insert = (mediaId: string, overlay = false) => { if (!project) return; const m = project.media.find(x => x.id === mediaId)!; if (overlay && m.type === 'audio') { Alert.alert('Choose visual media', 'An overlay must be a video or image.'); return; } if (m.type === 'video' && !overlay) { const next = insertVideo(project, mediaId, time); update(next); setSelected(next.items.at(-1)?.id); return; } const i: Item = { id: id(), kind: overlay ? 'overlay' : m.type, mediaId, start: time, duration: m.duration || 4, sourceStart: 0 }; update({ ...project, items: [...project.items, i] }); setSelected(i.id); };
  const [library, setLibrary] = useState(false);
  const run = (command: Parameters<typeof applyTool>[1]) => { if (!project) return; try { update(applyTool(project, command)); if (command.tool === 'delete') setSelected(undefined); } catch (e) { Alert.alert('Edit unavailable', e instanceof Error ? e.message : String(e)); } };
  const choose = (name: string) => {
    if (!project) return;
    setActiveTool(name); setPanel(''); setField('');
    if (name === 'Import audio') return void addAudio();
    if (name === 'Font family') { if (!item || item.kind !== 'text') { Alert.alert('Select text', 'Choose a text layer first.'); return; } setFontOpen(true); return; }
    if (name === 'Adjust clip') { if (!item) { Alert.alert('Select a clip', 'Choose a timeline item first.'); return; } setMenu('Adjust'); setAdjustScope('clip'); return; }
    if (name === 'Image') { setLibrary(true); setPanel('Image'); return; }
    if (name === 'Record') return void recordAudio();
    if (['Insert audio', 'Insert overlay', 'Replace'].includes(name)) { setLibrary(true); return; }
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
    setField(name === 'Volume' || name === 'Opacity' ? '1' : name === 'Speed' ? String(item?.speed ?? 1) : name === 'Font size' ? String(item?.textStyle?.fontSize ?? 27) : name === 'Add Text' || name === 'Edit Text' ? item?.text ?? '' : name === 'Text color' ? item?.textStyle?.color ?? '#FFFFFF' : name === 'Custom color' ? project.background?.color ?? '#000000' : name === 'Custom' ? '1080:1920' : name === 'Crop' ? '0,0,1,1' : '0');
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
    if (panel === 'Crop') { const [x, y, width, height] = field.split(',').map(Number); return run({ tool: 'crop', targetId, crop: { x, y, width, height } }); }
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
    if (!project || aiBusy) return;
    setAiBusy(true);
    try {
      const result = await runOneLocalEdit(project, aiPrompt, selected);
      update(result.project); setAiOpen(false); setAiPrompt('');
      Alert.alert('Edit applied', `One ${result.command.tool} action was added to your undo history.`);
    } catch (error) { Alert.alert('Local edit unavailable', error instanceof Error ? error.message : String(error)); }
    finally { setAiBusy(false); }
  };
  if (!project) return <View style={{ flex: 1, backgroundColor: c.bg }}><Heading title="Project unavailable" back={() => router.back()} /></View>;
  const rowWidth = WIDTH + end(project) * scale + 42;
  const renderPreview = () => <View style={{ flex: 1, backgroundColor: project.background?.type === 'color' ? project.background.color : '#07080B', justifyContent: 'center' }}>
    {project.background?.type === 'image' && <Image source={{ uri: project.media.find(m => m.id === project.background?.mediaId)?.uri }} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />}
    {media?.type === 'video' ? <Preview key={media.uri} uri={media.uri} time={(time - (current?.start ?? 0)) * (current?.speed ?? 1) + (current?.sourceStart ?? 0)} speed={current?.speed ?? 1} volume={current?.volume ?? 1} playing={playing} onTick={v => { const next = (current?.start ?? 0) + (v - (current?.sourceStart ?? 0)) / (current?.speed ?? 1); if (next >= end(project)) { setTime(end(project)); setPlaying(false); } else setTime(next); }} /> : media ? <Image source={{ uri: media.uri }} resizeMode="contain" style={{ flex: 1 }} /> : <Text style={{ color: '#fff', textAlign: 'center' }}>Add media to the timeline</Text>}
    {activeLayers.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)).map(layer => {
      const source = project.media.find(m => m.id === layer.mediaId);
      const ordinal = project.items.filter(i => i.kind !== 'video' && !project.tracks.find(t => t.id === i.trackId)?.hidden).findIndex(i => i.id === layer.id);
      const isText = layer.kind === 'text';
      const x = layer.transform?.position?.x ?? (isText ? .5 : .72);
      const y = layer.transform?.position?.y ?? (isText ? .35 + ordinal * .1 : .28 + ordinal * .08);
      const opacity = keyframeValue(layer, 'opacity', time, layer.opacity ?? 1);
      const rotation = keyframeValue(layer, 'rotation', time, layer.transform?.rotation ?? 0);
      const scale = keyframeValue(layer, 'scale', time, layer.transform?.scale ?? 1);
      const transform = [{ rotate: `${rotation}deg` }, { scale: scale * (layer.transform?.mirrorX ? -1 : 1) }];
      const frame = { position: 'absolute' as const, width: isText ? '55%' as const : '42%' as const, height: isText ? '25%' as const : '42%' as const, left: `${x * 100 - (isText ? 27.5 : 21)}%` as const, top: `${y * 100 - (isText ? 12.5 : 21)}%` as const, opacity, transform };
      if (isText) return <View key={layer.id} pointerEvents="none" style={frame}><Text style={{ color: layer.textStyle?.color ?? '#fff', fontFamily: layer.textStyle?.fontFamily, fontSize: layer.textStyle?.fontSize ?? 27, fontWeight: layer.textStyle?.fontFamily ? undefined : '700', textAlign: 'center', letterSpacing: layer.textStyle?.letterSpacing, lineHeight: layer.textStyle?.lineHeight, textShadowColor: layer.textStyle?.shadowColor ?? '#000', textShadowRadius: layer.textStyle?.shadowRadius ?? 5 }}>{layer.text}</Text></View>;
      if (source?.type === 'image') return <Image key={layer.id} pointerEvents="none" source={{ uri: source.uri }} resizeMode="contain" style={frame} />;
      if (source?.type === 'video') return <View key={layer.id} pointerEvents="none" style={frame}><Preview uri={source.uri} time={(time - layer.start) * (layer.speed ?? 1) + layer.sourceStart} speed={layer.speed ?? 1} volume={layer.volume ?? 1} playing={playing} onTick={() => {}} /></View>;
      return null;
    })}
    {activeAudio.map(({ item: audioItem, uri }) => <AudioLayer key={audioItem.id} uri={uri} item={audioItem} time={time} playing={playing} />)}
  </View>;
  return <View style={{ flex: 1, backgroundColor: c.bg }}>
    <View style={{ paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center' }}><Glyph label="Close editor" icon="close" onPress={() => router.back()} /><Glyph label="Undo" icon="arrow-undo-outline" disabled={!history.length} onPress={undo} /><Glyph label="Redo" icon="arrow-redo-outline" disabled={!future.length} onPress={redo} /><View style={{ flex: 1 }} />{exporting && <ActivityIndicator color="#1BAAFF" accessibilityLabel="Exporting video" />}<Glyph label={exporting ? 'Exporting' : 'Export'} icon="share-outline" disabled={exporting} onPress={doExport} /></View>
    {!expanded && <View style={{ height: WIDTH * .58 }}>{renderPreview()}</View>}
    <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}><Glyph label="Full screen preview" icon="expand-outline" onPress={() => { setPlaying(false); setFull(true); }} /><Glyph label="Clips library" icon="albums-outline" onPress={() => setLibrary(!library)} /><Glyph label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} active={playing} onPress={() => setPlaying(!playing)} /><Glyph label="Talk to AI" icon="chatbubble-ellipses-outline" onPress={() => setAiOpen(true)} /><Glyph label="Add opacity keyframe" icon="diamond-outline" onPress={() => { if (!item) Alert.alert('Select an item', 'Choose a timeline item for the keyframe.'); else try { update(applyTool(project, { tool: 'keyframe', targetId: item.id, at: time, property: 'opacity', value: item.opacity ?? 1 })); } catch (e) { Alert.alert('Keyframe unavailable', String(e)); } }} /></View>
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}><Text style={{ color: c.text, flex: 1, fontVariant: ['tabular-nums'] }}>{time.toFixed(1)} / {end(project).toFixed(1)}s</Text><Glyph label={snap ? 'Disable snapping' : 'Enable snapping'} icon="magnet-outline" active={snap} onPress={() => setSnap(!snap)} /><Glyph label="Zoom out" icon="remove" onPress={() => setScale(v => Math.max(24, v / 1.25))} /><Glyph label="Zoom in" icon="add" onPress={() => setScale(v => Math.min(140, v * 1.25))} /><Glyph label="Expand timeline" icon={expanded ? 'chevron-down' : 'chevron-up'} onPress={() => setExpanded(!expanded)} /></View>
    {library && <ScrollView horizontal style={{ flexGrow: 0, maxHeight: 105, backgroundColor: c.surface }} contentContainerStyle={{ alignItems: 'center', gap: 8, paddingHorizontal: 10 }}><Action label="Add videos" icon="add" onPress={() => add('video')} /><Action label="Add images" icon="add" onPress={() => add('image')} /><Action label="Add audio" icon="add" onPress={addAudio} />{project.media.filter(m => panel !== 'Image' || m.type === 'image').map(m => <Action key={m.id} label={`${panel === 'Replace' ? 'Replace with' : panel === 'Image' ? 'Use as background' : 'Insert'} ${m.name}`} onPress={() => { if (panel === 'Replace') run({ tool: 'replace', targetId: selected, mediaId: m.id }); else if (panel === 'Image') run({ tool: 'background', mode: 'image', mediaId: m.id }); else insert(m.id, menu === 'Overlay' || panel === 'Insert overlay'); }} />)}</ScrollView>}
    <GestureDetector gesture={pinch}><ScrollView style={{ flex: 1, backgroundColor: c.surface }}><ScrollView ref={scroller} horizontal contentContainerStyle={{ width: rowWidth }} scrollEventThrottle={16} onScroll={e => setTime(Math.min(end(project), Math.max(0, e.nativeEvent.contentOffset.x / scale)))}>
      <View style={{ width: rowWidth, minHeight: project.tracks.length * 52 + 44 }}><View style={{ height: 36, borderBottomWidth: 1, borderColor: c.line, flexDirection: 'row' }}>{Array.from({ length: Math.ceil(rowWidth / (scale * 2)) }, (_, i) => <Text key={i} style={{ color: c.muted, width: scale * 2, fontSize: 11 }}>{i * 2}s</Text>)}</View>
        {project.tracks.map(t => <View key={t.id} style={{ height: 52, borderBottomWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center' }}><Pressable accessibilityRole="button" accessibilityLabel={`${t.kind} track options`} onPress={() => Alert.alert(`${t.kind} track`, undefined, [{ text: 'Move up', onPress: () => update(reorderTrack(project, t.id, -1)) }, { text: 'Move down', onPress: () => update(reorderTrack(project, t.id, 1)) }, { text: t.hidden ? 'Show track' : 'Hide track', onPress: () => update({ ...project, tracks: project.tracks.map(x => x.id === t.id ? { ...x, hidden: !x.hidden } : x) }) }, { text: 'Cancel', style: 'cancel' }])} style={{ width: 42, height: 48, justifyContent: 'center' }}><Text style={{ color: t.hidden ? c.muted : c.text, fontSize: 11 }}>{t.kind.slice(0, 4)}</Text></Pressable>{t.items.map(key => { const clip = project.items.find(i => i.id === key)!; return <TimelineClip key={key} clip={clip} title={clip.text || project.media.find(m => m.id === clip.mediaId)?.name || clip.kind} scale={scale} selected={selected === key} onSelect={() => setSelected(key)} onMove={seconds => update(moveItem(project, key, snap ? snappedMoveDelta(project, key, seconds) : seconds))} onTrim={(edge, seconds) => update(trim(project, key, edge, seconds))} />; })}</View>)}
        <View pointerEvents="none" style={{ position: 'absolute', left: 42 + time * scale, top: 0, bottom: 0, width: 2, backgroundColor: '#1BAAFF' }} />
      </View></ScrollView></ScrollView></GestureDetector>
    {!!panel && !['Replace', 'Insert overlay', 'Insert audio', 'Image'].includes(panel) && <View style={{ flexDirection: 'row', padding: 8, gap: 7, alignItems: 'center', backgroundColor: c.surface }}><Text style={{ color: c.text, fontSize: 13 }}>{panel}</Text>{subtools.Adjust.includes(panel) && <Glyph label={`Adjust ${adjustScope === 'clip' ? 'project' : 'clip'}`} icon={adjustScope === 'clip' ? 'square-outline' : 'albums-outline'} onPress={() => setAdjustScope(v => v === 'clip' ? 'project' : 'clip')} />}{panel === 'Mask' && <Glyph label={`Mask shape ${maskShape}`} icon="ellipse-outline" onPress={() => setMaskShape(v => v === 'circle' ? 'rectangle' : v === 'rectangle' ? 'ellipse' : 'circle')} />}<TextInput accessibilityLabel={`${panel} value`} placeholder={panel === 'Crop' ? 'x,y,width,height' : 'Value'} placeholderTextColor={c.muted} value={field} onChangeText={setField} style={{ backgroundColor: c.bg, color: c.text, flex: 1, padding: 10, borderRadius: 10 }} /><Action label="Apply" onPress={applyPanel} /></View>}
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, alignItems: 'center' }}>{menu && <Glyph label="Back to tools" icon="arrow-back" onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); setMenu(''); setPanel(''); setActiveTool(menu); }} />}<ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 8 }}>{(menu ? subtools[menu] : tools).map(name => <ToolChoice key={name} label={name} active={activeTool === name} onPress={() => { LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); if (!menu) { setMenu(name); setActiveTool(''); } else choose(name); }} />)}</ScrollView></View>
    <Modal visible={full} onRequestClose={() => setFull(false)} animationType="fade"><View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>{renderPreview()}<View style={{ position: 'absolute', top: 25, right: 12 }}><Glyph label="Close full screen" icon="close" onPress={() => setFull(false)} /></View></View></Modal>
    <Modal visible={aiOpen} transparent animationType="fade" onRequestClose={() => setAiOpen(false)}><View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end' }}><View style={{ backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12, borderTopWidth: 2, borderColor: '#1BAAFF' }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: c.text, fontSize: 22, fontWeight: '700', flex: 1 }}>Talk to AI</Text><Glyph label="Close AI prompt" icon="close" onPress={() => setAiOpen(false)} /></View><Text style={{ color: c.muted }}>One editing action per request. Runs on this device with your selected model.</Text><TextInput multiline value={aiPrompt} onChangeText={setAiPrompt} placeholder="Describe one edit" placeholderTextColor={c.muted} style={{ color: c.text, backgroundColor: c.bg, minHeight: 92, borderRadius: 14, padding: 14, textAlignVertical: 'top' }} accessibilityLabel="Describe one edit" />{aiBusy ? <ActivityIndicator color="#1BAAFF" accessibilityLabel="Analyzing visual samples" /> : <Action label="Apply edit" primary onPress={askLocalAI} />}</View></View></Modal>
    <Modal visible={fontOpen} animationType="slide" onRequestClose={() => setFontOpen(false)}><View style={{ flex: 1, backgroundColor: c.bg, padding: 14 }}><Heading title="Fonts" back={() => setFontOpen(false)} /><TextInput accessibilityLabel="Search fonts" placeholder="Search 110 free fonts" placeholderTextColor={c.muted} value={fontSearch} onChangeText={setFontSearch} style={{ color: c.text, backgroundColor: c.surface, padding: 14, borderRadius: 12 }} /><Action label="Import .ttf or .otf" onPress={async () => { try { const font = await importCustomFont(); if (font) { run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: font.family, fontUri: font.uri } }); setFontOpen(false); } } catch (e) { Alert.alert('Font unavailable', String(e)); } }} />{fontBusy && <ActivityIndicator color="#1BAAFF" />}<ScrollView>{FREE_FONTS.filter(font => font.family.toLowerCase().includes(fontSearch.toLowerCase())).map(font => <View key={font.family} style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: c.line, minHeight: 58 }}><Pressable accessibilityRole="button" accessibilityLabel={`Use ${font.family}`} style={{ flex: 1, paddingVertical: 12 }} onPress={async () => { setFontBusy(true); try { const installed = await installFreeFont(font); run({ tool: 'textStyle', targetId: selected, textStyle: { fontFamily: installed.family, fontUri: installed.uri } }); setFontOpen(false); } catch (e) { Alert.alert('Font unavailable', String(e)); } finally { setFontBusy(false); } }}><Text style={{ color: c.text, fontSize: 18 }}>{font.family}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{font.category} · Open Font License</Text></Pressable><Glyph label={`View ${font.family} license`} icon="information-circle-outline" onPress={() => Linking.openURL(font.license)} /></View>)}</ScrollView></View></Modal>
  </View>;
}
