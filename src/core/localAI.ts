import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import type { RNLlamaMessagePart } from 'llama.rn';
import { applyTool, parseSingleToolOutput, ToolCommand } from './commands';
import { Item, Media, Project } from './model';
import { selectedModel, verifyModel } from './modelFiles';
import { extractClipAudio } from './audioImport';
import { getPreference } from '@/state/theme';

let inference = Promise.resolve<unknown>(undefined);
function runSerial<T>(work: () => Promise<T>) {
  const result = inference.then(work);
  inference = result.catch(() => {});
  return result;
}

type Sample = { label: string; uri: string; temporary: boolean };
function visualTargets(project: Project, selectedId?: string): Item[] {
  const chosen = project.items.find(i => i.id === selectedId && i.mediaId);
  return chosen ? [chosen] : project.items.filter(i => i.mediaId && ['video', 'image', 'overlay'].includes(i.kind)).sort((a, b) => a.start - b.start).slice(0, 2);
}
export function sampleTimes(item: Item, sourceDuration: number): number[] {
  const span = Math.min(item.duration * (item.speed ?? 1), Math.max(0, sourceDuration - item.sourceStart));
  if (!Number.isFinite(span) || span <= .05) return [];
  return [0.08, .48, .88].map(f => Math.min(sourceDuration - .05, item.sourceStart + span * f)).filter(t => t >= 0);
}
export async function sampleVisualInputs(project: Project, selectedId?: string): Promise<Sample[]> {
  const output: Sample[] = [];
  try { for (const item of visualTargets(project, selectedId)) {
    const media = project.media.find(m => m.id === item.mediaId);
    if (!media?.uri.startsWith('file://')) continue;
    if (media.type === 'image') {
      const { default: nativeMedia } = await import('../../modules/my-module/src/MotionPulpExportModule');
      const uri = await nativeMedia.sampleImageAsync(media.uri);
      output.push({ label: `${media.name}, timeline ${item.start.toFixed(1)}s`, uri, temporary: true });
    }
    else if (media.type === 'video') {
      const times = sampleTimes(item, media.duration).slice(0, Math.max(0, 6 - output.length));
      if (times.length) {
        const { default: nativeMedia } = await import('../../modules/my-module/src/MotionPulpExportModule');
        const frames = await nativeMedia.sampleVideoFramesAsync(media.uri, times);
        output.push(...frames.map((uri, index) => ({ label: `${media.name}, source ${times[index].toFixed(1)}s, timeline ${(item.start + (times[index] - item.sourceStart) / (item.speed ?? 1)).toFixed(1)}s`, uri, temporary: true })));
      }
    }
    if (output.length >= 6) break;
  }
  return output.slice(0, 6);
  } catch (error) {
    for (const sample of output) if (sample.temporary) { const file = new File(sample.uri); if (file.exists) file.delete(); }
    throw error;
  }
}

const LOCAL_TOOLS = ['split', 'trim', 'delete', 'duplicate', 'move', 'volume', 'speed', 'replace', 'toOverlay', 'extractAudio', 'aspect', 'addText', 'beatMarker', 'layerOrder'] as const;
const supported = new Set<string>(LOCAL_TOOLS);
const TOOL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['tool'],
  properties: {
    tool: { type: 'string', enum: ['reject', ...LOCAL_TOOLS] },
    targetId: { type: 'string' }, at: { type: 'number' }, delta: { type: 'number' }, edge: { type: 'string', enum: ['start', 'end'] }, value: { type: 'number' }, mediaId: { type: 'string' }, text: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' },
  },
};

export function runOneLocalEdit(project: Project, prompt: string, selectedId?: string): Promise<{ project: Project; command: ToolCommand }> {
  return runSerial(() => editWithModel(project, prompt, selectedId));
}

async function editWithModel(project: Project, prompt: string, selectedId?: string): Promise<{ project: Project; command: ToolCommand }> {
  if (!prompt.trim()) throw new Error('Describe one edit first.');
  const model = selectedModel();
  if (!model) throw new Error('Install and select an on-device model in Settings.');
  const files = await verifyModel(model);
  const samples = await sampleVisualInputs(project, selectedId);
  let context: import('llama.rn').LlamaContext | undefined;
  try {
    const { initLlama } = await import('llama.rn');
    context = await initLlama({ model: files.model, n_ctx: 4096, n_batch: 512, n_gpu_layers: Platform.OS === 'ios' ? 99 : 0, ctx_shift: false });
    if (!(await context.initMultimodal({ path: files.projector, use_gpu: Platform.OS === 'ios', image_max_tokens: 512 }))) throw new Error('This model could not load its vision projector on this device.');
    if (!(await context.getMultimodalSupport()).vision) throw new Error('This model does not provide visual input on this device.');
    const inventory = project.items.map(i => ({ id: i.id, kind: i.kind, start: Number(i.start.toFixed(2)), duration: Number(i.duration.toFixed(2)), text: i.text }));
    const media = project.media.map(m => ({ id: m.id, type: m.type, name: m.name, duration: m.duration, localDescription: m.localDescription }));
    const parts: RNLlamaMessagePart[] = [{ type: 'text', text: `Request: ${prompt.trim()}\nSelected item: ${selectedId ?? 'none'}\nTimeline items: ${JSON.stringify(inventory)}\nMedia library: ${JSON.stringify(media)}\nVisual samples: ${samples.map(s => s.label).join('; ') || 'none'}. Return one JSON tool object. Do not combine actions or return an array.` }];
    for (const sample of samples) parts.push({ type: 'text', text: sample.label }, { type: 'image_url', image_url: { url: sample.uri } });
    const result = await context.completion({ messages: [
      { role: 'system', content: 'You are MotionPulp local editing control. Return one JSON object matching the schema. If the user requests two or more actions, return {"tool":"reject"}; do not perform part of a chained request. Otherwise choose exactly one editing tool. No chain, list, plan, commentary, or fabricated observations. Use only IDs and times supplied by the app.' },
      { role: 'user', content: parts },
    ], response_format: { type: 'json_schema', json_schema: { strict: true, schema: TOOL_SCHEMA } }, temperature: 0, n_predict: 256 });
    const command = parseSingleToolOutput(result.text || result.content);
    if (!supported.has(command.tool)) throw new Error('This edit is unavailable for on-device AI.');
    const resultProject = command.tool === 'extractAudio' ? await extractClipAudio(project, command.targetId) : applyTool(project, command);
    return { project: resultProject, command };
  } finally {
    if (context) await context.release();
    for (const sample of samples) if (sample.temporary) { const file = new File(sample.uri); if (file.exists) file.delete(); }
  }
}

export function analyzeImportedMedia(media: Media) {
  return runSerial(async () => {
    if (getPreference('autoAnalyzeClips', 'false') !== 'true' || media.type === 'audio') return;
    const model = selectedModel();
    if (!model) return;
    const files = await verifyModel(model);
    const { default: native } = await import('../../modules/my-module/src/MotionPulpExportModule');
    const frames = media.type === 'image' ? [await native.sampleImageAsync(media.uri)]
      : await native.sampleVideoFramesAsync(media.uri, [.14, .52, .88].map(fraction => Math.max(0, Math.min(media.duration - .02, media.duration * fraction))));
    let context: import('llama.rn').LlamaContext | undefined;
    try {
      const { initLlama } = await import('llama.rn');
      context = await initLlama({ model: files.model, n_ctx: 4096, n_batch: 512, n_gpu_layers: Platform.OS === 'ios' ? 99 : 0, ctx_shift: false });
      if (!(await context.initMultimodal({ path: files.projector, use_gpu: Platform.OS === 'ios', image_max_tokens: 512 }))) return;
      const content: RNLlamaMessagePart[] = [{ type: 'text', text: 'Describe only what is visible in these ordered frames in one short sentence.' }];
      frames.forEach(uri => content.push({ type: 'image_url', image_url: { url: uri } }));
      const response = await context.completion({ messages: [{ role: 'user', content }], temperature: 0, n_predict: 64 });
      return (response.text || response.content).trim().slice(0, 240) || undefined;
    } finally {
      if (context) await context.release();
      for (const uri of frames) { const file = new File(uri); if (file.exists) file.delete(); }
    }
  });
}
