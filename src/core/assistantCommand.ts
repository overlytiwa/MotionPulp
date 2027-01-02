import { parseSingleToolOutput, type ToolCommand } from './commands.ts';
import type { Item, Project } from './model';

export type AssistantScope = 'clip' | 'range' | 'project';
export type AssistantRequest = { scope: AssistantScope; selectedId?: string; playhead: number; from?: number; to?: number };
const scopedTools = ['split', 'trim', 'delete', 'duplicate', 'move', 'volume', 'speed', 'replace', 'toOverlay', 'extractAudio', 'layerOrder',
  'reverse', 'adjust', 'mirror', 'rotate', 'opacity', 'mask', 'freeze', 'reduceNoise'];
const timedTools = ['split', 'addText', 'beatMarker', 'freeze'];
export const assistantTools = [...scopedTools, 'aspect', 'addText', 'beatMarker'];
const quickIntents: [RegExp, string][] = [
  [/\bsplit\b|\bcut (?:here|at the playhead)\b/i, 'split'],
  [/\bmut(?:e|ing)\b|\bsilence\b|\bvolume\b/i, 'volume'],
  [/\bspeed\b|\bslow (?:it |this )?down\b/i, 'speed'],
  [/\bduplicat(?:e|ing)\b/i, 'duplicate'],
  [/\bextract (?:the )?audio\b/i, 'extractAudio'],
  [/\brevers(?:e|ing)\b/i, 'reverse'],
  [/\b(?:bright(?:en|ness|er)|contrast|saturat\w*|exposure)\b/i, 'adjust'],
  [/\bdelete\b|\bremove (?:this|the) clip\b/i, 'delete'],
  [/\b(?:mirror|flip)\b/i, 'mirror'],
  [/\brotat(?:e|ing|ion)\b/i, 'rotate'],
  [/\b(?:opacity|transparent)\b/i, 'opacity'],
  [/\bmask\b/i, 'mask'],
  [/\b(?:freeze|hold) (?:the |this |a )?frame\b/i, 'freeze'],
  [/\b(?:reduce|remove|filter) (?:the |background )?noise\b/i, 'reduceNoise'],
  [/\b(?:add|insert) (?:a |the )?(?:text|title|caption)\b/i, 'addText'],
  [/\b(?:trim|shorten)\b/i, 'trim'],
];

export function assistantCandidates(prompt: string) {
  const intent = prompt.replace(/"[^"]*"|“[^”]*”/g, '');
  const recognizable = quickIntents.filter(([pattern]) => pattern.test(intent)).map(([, name]) => name);
  if (recognizable.length > 1 || recognizable.length && /\b(?:then|followed by)\b/i.test(prompt)) {
    throw new Error('Please request one editing action at a time. No edit was applied.');
  }
  return recognizable.length ? recognizable : assistantTools;
}

function assistantRange(project: Project, request: AssistantRequest) {
  const from = request.from ?? NaN, to = request.to ?? NaN;
  const end = project.items.reduce((max, item) => Math.max(max, item.start + item.duration), 0);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to <= from || to > end + .011) throw new Error('Choose a range inside the timeline.');
  return { from, to };
}

export function assistantTargets(project: Project, request: AssistantRequest): Item[] {
  const visible = project.items.filter(item => !project.tracks.find(track => track.id === item.trackId)?.hidden);
  if (request.scope === 'project') return visible;
  const selected = visible.find(item => item.id === request.selectedId);
  if (request.scope === 'clip') {
    if (!selected) throw new Error('Select a timeline clip before using this scope.');
    return [selected];
  }
  const range = assistantRange(project, request);
  return visible.filter(item => item.start < range.to && item.start + item.duration > range.from);
}

export function assistantCommand(raw: string, project: Project, request: AssistantRequest): ToolCommand {
  const command = parseSingleToolOutput(raw);
  if (!assistantTools.includes(command.tool)) throw new Error('This tool is unavailable for on-device editing.');
  const targets = assistantTargets(project, request);
  const projectGrade = command.tool === 'adjust' && command.scope === 'project';
  if (projectGrade && (request.scope !== 'project' || command.targetId !== undefined)) throw new Error('Choose Project to adjust the whole timeline.');
  const needsTarget = scopedTools.includes(command.tool) && !projectGrade;
  const targetId = command.targetId ?? (targets.length === 1 && needsTarget ? targets[0].id : undefined);
  const at = command.at ?? (timedTools.includes(command.tool) ? request.playhead : undefined);
  if (needsTarget && !targets.some(item => item.id === targetId)) throw new Error('The requested edit falls outside the selected scope.');
  if (request.scope === 'clip' && !scopedTools.includes(command.tool)) throw new Error('Choose Project to edit outside this clip.');
  if (request.scope === 'range') {
    const { from, to: finish } = assistantRange(project, request);
    if (command.tool === 'aspect' || at !== undefined && (at < from || at > finish) || command.tool === 'addText' && (at ?? 0) + 3 > finish) {
      throw new Error('The requested edit exceeds the selected time range.');
    }
    const target = targets.find(item => item.id === targetId);
    if (target && command.tool !== 'split' && (target.start < from || target.start + target.duration > finish)) throw new Error('Choose a range that contains the entire clip for this edit.');
    if (target && ((command.tool === 'move' && (target.start + (command.delta ?? 0) < from || target.start + target.duration + (command.delta ?? 0) > finish)) ||
      (command.tool === 'duplicate' && target.start + 2 * target.duration > finish) ||
      (command.tool === 'speed' && target.start + target.duration * (target.speed ?? 1) / (command.value ?? 1) > finish) ||
      (command.tool === 'trim' && ((command.edge === 'start' && target.start + (command.delta ?? 0) < from) || (command.edge === 'end' && target.start + target.duration + (command.delta ?? 0) > finish))))) {
      throw new Error('The requested edit moves the clip outside the selected time range.');
    }
  }
  return { ...command, ...(command.tool === 'adjust' && command.scope === undefined ? { scope: 'clip' } : {}),
    ...(targetId === undefined ? {} : { targetId }), ...(at === undefined ? {} : { at }) };
}
