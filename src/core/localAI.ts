import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import type { RNLlamaMessagePart } from 'llama.rn';
import { applyTool, type ToolCommand } from './commands';
import { Item, Media, Project } from './model';
import { selectedModel, verifyModel } from './modelFiles';
import { extractClipAudio, reduceClipNoise } from './audioImport';
import { reverseClip } from './reverseClip';
import { renderFreezeFrame } from './freezeFrame';
import { maskShapes } from './visualEffects';
import { getPreference } from '@/state/theme';
import { assistantCandidates, assistantCommand, assistantTargets, type AssistantRequest } from './assistantCommand';

let inference = Promise.resolve<unknown>(undefined);
function runSerial<T>(work: () => Promise<T>) {
  const result = inference.then(work);
  inference = result.catch(() => {});
  return result;
}

async function initVision(files: { model: string; projector: string }, check = () => {}) {
  const { initLlama } = await import('llama.rn');
  const load = async (gpu: boolean) => {
    check();
    const context = await initLlama({ model: files.model, n_ctx: 4096, n_batch: 512, n_gpu_layers: gpu ? 99 : 0, ctx_shift: false });
    try {
      check();
      const ready = await context.initMultimodal({ path: files.projector, use_gpu: gpu, image_max_tokens: 512 });
      check();
      if (!ready || !(await context.getMultimodalSupport()).vision) throw new Error('This model could not load its vision projector on this device.');
      return context;
    } catch (error) {
      await context.release().catch(() => {});
      throw error;
    }
  };
  if (Platform.OS === 'ios') {
    try { return await load(true); } catch { check(); }
  }
  return load(false);
}

type Sample = { label: string; uri: string; temporary: boolean };
export function sampleTimes(item: Item, sourceDuration: number): number[] {
  const span = Math.min(item.duration * (item.speed ?? 1), Math.max(0, sourceDuration - item.sourceStart));
  if (!Number.isFinite(span) || span <= .05) return [];
  return [0.08, .48, .88].map(f => Math.min(sourceDuration - .05, item.sourceStart + span * f)).filter(t => t >= 0);
}
async function sampleVisualInputs(project: Project, targets: Item[]): Promise<Sample[]> {
  const output: Sample[] = [];
  try { for (const item of targets.filter(item => item.mediaId && item.kind !== 'audio').slice(0, 2)) {
    const media = project.media.find(m => m.id === item.mediaId);
    if (!media?.uri.startsWith('file://')) continue;
    if (media.type === 'image') {
      const { default: nativeMedia } = await import('../../modules/my-module/src/MotionPulpExportModule');
      const uri = await nativeMedia.sampleImageAsync(media.uri);
      output.push({ label: `${item.id}, ${media.name}, timeline ${item.start.toFixed(1)}s`, uri, temporary: true });
    }
    else if (media.type === 'video') {
      const times = sampleTimes(item, media.duration).slice(0, Math.max(0, 4 - output.length));
      if (times.length) {
        const { default: nativeMedia } = await import('../../modules/my-module/src/MotionPulpExportModule');
        const frames = await nativeMedia.sampleVideoFramesAsync(media.uri, times);
        output.push(...frames.map((uri, index) => ({ label: `${item.id}, ${media.name}, timeline ${(item.start + (times[index] - item.sourceStart) / (item.speed ?? 1)).toFixed(1)}s`, uri, temporary: true })));
      }
    }
    if (output.length >= 4) break;
  }
  return output;
  } catch (error) {
    for (const sample of output) if (sample.temporary) { const file = new File(sample.uri); if (file.exists) file.delete(); }
    throw error;
  }
}

const toolSchema = (choices: string[]) => ({
  type: 'object', additionalProperties: false, required: ['tool'],
  properties: {
    tool: { type: 'string', enum: [...choices, 'reject'] },
    targetId: { type: 'string' }, at: { type: 'number' }, delta: { type: 'number' }, edge: { type: 'string', enum: ['start', 'end'] }, value: { type: 'number' }, mediaId: { type: 'string' }, text: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' },
    ...(choices.includes('adjust') ? { scope: { type: 'string', enum: ['clip', 'project'] },
      parameter: { type: 'string', enum: ['brightness', 'contrast', 'saturation', 'temperature', 'highlights', 'shadows'] } } : {}),
    ...(choices.includes('mask') ? { shape: { type: 'string', enum: [...maskShapes, 'none'] } } : {}),
    ...(choices.includes('mirror') ? { axis: { type: 'string', enum: ['x', 'y'] } } : {}),
  },
});

export function runOneLocalEdit(project: Project, prompt: string, request: AssistantRequest, signal: AbortSignal, latest: () => Project): Promise<{ project: Project; command: ToolCommand }> {
  return runSerial(() => editWithModel(project, prompt, request, signal, latest));
}

async function editWithModel(project: Project, prompt: string, request: AssistantRequest, signal: AbortSignal, latest: () => Project): Promise<{ project: Project; command: ToolCommand }> {
  if (!prompt.trim()) throw new Error('Describe one edit first.');
  const active = () => { if (signal.aborted) throw new Error('The edit was cancelled.'); };
  active();
  const choices = assistantCandidates(prompt);
  const targets = assistantTargets(project, request).sort((a, b) => Math.abs(a.start + a.duration / 2 - request.playhead) - Math.abs(b.start + b.duration / 2 - request.playhead));
  const model = selectedModel();
  if (!model) throw new Error('Install and select an on-device model in Settings.');
  const files = await verifyModel(model);
  active();
  const samples = await sampleVisualInputs(project, targets);
  let context: import('llama.rn').LlamaContext | undefined;
  const cancel = () => { void context?.stopCompletion().catch(() => {}); };
  try {
    active();
    context = await initVision(files, active);
    const inventory = targets.slice(0, 10).map(i => ({ id: i.id, kind: i.kind, start: Number(i.start.toFixed(2)), duration: Number(i.duration.toFixed(2)), text: i.text?.slice(0, 42) }));
    const media = /replace/i.test(prompt) ? project.media.slice(0, 12).map(m => ({ id: m.id, type: m.type, name: m.name })) : [];
    const parts: RNLlamaMessagePart[] = [];
    for (const sample of samples) parts.push({ type: 'text', text: sample.label }, { type: 'image_url', image_url: { url: sample.uri } });
    const gradeExample = choices.includes('adjust') ? ' {"tool":"adjust","parameter":"brightness","value":0.25} sets the clip brightness. Tonal adjustments range from -1 to 1.' : '';
    parts.push({ type: 'text', text: `Return exactly one JSON editing command. Reject multiple edits or unknown requests with {"tool":"reject"}. Never guess an ID.\nExamples: {"tool":"split"} for split at the playhead, {"tool":"volume","value":0} to mute, {"tool":"speed","value":2} for double speed.${gradeExample} Volume is 0 to 1. Use targetId for a specific clip. Times are timeline seconds.\nAllowed tools: ${choices.join(', ')}. Scope: ${request.scope}; selected clip: ${request.selectedId ?? 'none'}; playhead: ${request.playhead.toFixed(2)}.\nClips: ${JSON.stringify(inventory)}${media.length ? `\nLibrary: ${JSON.stringify(media)}` : ''}.\nRequest: ${prompt.trim().slice(0, 600)}\nJSON command:` });
    active();
    signal.addEventListener('abort', cancel, { once: true });
    const result = await context.completion({ messages: [{ role: 'user', content: parts }], enable_thinking: false,
      response_format: { type: 'json_schema', json_schema: { strict: true, schema: toolSchema(choices) } }, temperature: 0, n_predict: 180 });
    active();
    const command = assistantCommand(result.text || result.content, project, request);
    if (!choices.includes(command.tool)) throw new Error('The model returned a tool outside the requested edit.');
    const now = latest();
    if (now.items !== project.items || now.id !== project.id) throw new Error('The timeline changed during analysis. Try the edit again.');
    const latestActive = () => { active(); return latest(); };
    const resultProject = command.tool === 'extractAudio' ? await extractClipAudio(now, command.targetId, latestActive)
      : command.tool === 'reverse' ? await reverseClip(now, command.targetId, latestActive)
      : command.tool === 'reduceNoise' ? await reduceClipNoise(now, command.targetId, latestActive)
      : command.tool === 'freeze' ? (await renderFreezeFrame(now, command.targetId, command.at ?? request.playhead, latestActive)).project
      : applyTool(now, command);
    return { project: resultProject, command };
  } finally {
    signal.removeEventListener('abort', cancel);
    try { if (context) await context.release(); }
    finally { for (const sample of samples) if (sample.temporary) { const file = new File(sample.uri); if (file.exists) file.delete(); } }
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
      context = await initVision(files);
      const content: RNLlamaMessagePart[] = [{ type: 'text', text: 'Describe only what is visible in these ordered frames in one short sentence.' }];
      frames.forEach(uri => content.push({ type: 'image_url', image_url: { url: uri } }));
      const response = await context.completion({ messages: [{ role: 'user', content }], temperature: 0, n_predict: 64 });
      return (response.text || response.content).trim().slice(0, 240) || undefined;
    } finally {
      try { if (context) await context.release(); }
      finally { for (const uri of frames) { const file = new File(uri); if (file.exists) file.delete(); } }
    }
  });
}
