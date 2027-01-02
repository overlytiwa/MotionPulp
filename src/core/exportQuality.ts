export const exportQualities = [
  { label: '720p · 30 fps', longEdge: 1280, frameRate: 30 },
  { label: '1080p · 30 fps', longEdge: 1920, frameRate: 30 },
  { label: '1080p · 60 fps', longEdge: 1920, frameRate: 60 },
  { label: '4K · 30 fps', longEdge: 3840, frameRate: 30 },
  { label: '4K · 60 fps', longEdge: 3840, frameRate: 60 },
] as const;
export type ExportQuality = typeof exportQualities[number];
export const defaultExportQuality = exportQualities[1];
export const exportQuality = (label: string) => exportQualities.find(quality => quality.label === label) ?? defaultExportQuality;

export function canvasRatioLabel(width: number, height: number) {
  let a = Math.round(width), b = Math.round(height);
  while (b > 0) [a, b] = [b, a % b];
  const divisor = Math.max(1, a);
  return `${Math.round(width) / divisor}:${Math.round(height) / divisor}`;
}
