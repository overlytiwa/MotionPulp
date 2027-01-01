import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Item, Media } from '@/core/model';
import { useTheme } from '@/state/theme';

const chunkSeconds = 4;
const bins = 100;
const requests = new Map<string, Promise<number[]>>();
let pending = Promise.resolve();
function peaks(uri: string, chunk: number): Promise<number[]> {
  const key = `${uri}:${chunk}`;
  const cached = requests.get(key);
  if (cached) return cached;
  const request = pending.then(async () => {
    const { default: native } = await import('../../modules/my-module/src/MotionPulpExportModule');
    return native.audioPeaksAsync(uri, chunk * chunkSeconds, chunkSeconds, bins);
  }).catch(() => []);
  pending = request.then(() => {});
  requests.set(key, request);
  if (requests.size > 96) requests.delete(requests.keys().next().value!);
  return request;
}

export function TimelineWaveform({ clip, media, scale, startWithin, endWithin, linked = false }: {
  clip: Item; media: Media; scale: number; startWithin: number; endWithin: number; linked?: boolean;
}) {
  const { dark } = useTheme();
  const speed = clip.speed ?? 1;
  const start = clip.sourceStart + Math.max(0, startWithin) * speed;
  const end = Math.min(media.duration, clip.sourceStart + Math.max(0, endWithin) * speed);
  const first = Math.floor(start / chunkSeconds);
  const last = Math.max(first, Math.min(first + 12, Math.ceil(end / chunkSeconds) - 1));
  const [decoded, setDecoded] = useState<{ uri: string; first: number; chunks: number[][] }>();
  useEffect(() => {
    let active = true;
    Promise.all(Array.from({ length: last - first + 1 }, (_, offset) => peaks(media.uri, first + offset)))
      .then(chunks => { if (active) setDecoded({ uri: media.uri, first, chunks }); });
    return () => { active = false; };
  }, [media.uri, first, last]);
  const source = decoded?.uri === media.uri ? decoded : undefined;
  const color = linked ? dark ? '#77DCD2' : '#257F80' : dark ? '#A7C8FF' : '#3763A9';
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
    {source?.chunks.flatMap((chunk, chunkIndex) => {
      const time = (source.first + chunkIndex) * chunkSeconds;
      const spacing = chunkSeconds / bins / speed * scale;
      const stride = Math.max(1, Math.ceil(2 / spacing));
      const bars = [];
      for (let i = 0; i < chunk.length; i += stride) {
        const offset = (time + i * chunkSeconds / bins - clip.sourceStart) / speed;
        if (offset < 0 || offset > clip.duration || offset < startWithin || offset > endWithin) continue;
        const peak = Math.max(...chunk.slice(i, i + stride));
        const height = Math.max(4, Math.min(90, Math.sqrt(peak) * 90));
        bars.push(<View key={`${chunkIndex}:${i}`} style={{ position: 'absolute', left: offset * scale, top: `${(100 - height) / 2}%`, width: Math.max(1, Math.min(3, spacing * stride - .6)), height: `${height}%`, borderRadius: 1, backgroundColor: color }} />);
      }
      return bars;
    })}
  </View>;
}
