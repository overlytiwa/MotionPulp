import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Image, type ImageProps } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { Media } from '@/core/model';

type Frame = string | VideoThumbnail;
const cache = new Map<string, Promise<Frame | undefined>>();
let queue: Promise<unknown> = Promise.resolve();
const frameKey = (uri: string, time: number, size: number) => JSON.stringify([uri, time, size]);

async function decode(uri: string, times: number[], size: number): Promise<(Frame | undefined)[]> {
  if (Platform.OS !== 'ios' || !uri.startsWith('file://')) {
    const player = createVideoPlayer(null);
    try {
      await player.replaceAsync({ uri });
      const thumbnails = await player.generateThumbnailsAsync(times, { maxWidth: size, maxHeight: size });
      if (thumbnails.length === times.length) return thumbnails;
    } catch {
      if (!uri.startsWith('file://')) return times.map(() => undefined);
    } finally { player.release(); }
  }
  const { default: native } = await import('../../modules/my-module/src/MotionPulpExportModule');
  try { return await native.sampleVideoFramesAsync(uri, times); }
  catch {
    return Promise.all(times.map(async time => {
      try { return (await native.sampleVideoFramesAsync(uri, [time]))[0]; }
      catch { return undefined; }
    }));
  }
}

function requestFrames(uri: string, times: readonly number[], size: number) {
  const missing = [...new Set(times.filter(time => !cache.has(frameKey(uri, time, size))))];
  for (let index = 0; index < missing.length; index += 6) {
    const batch = missing.slice(index, index + 6);
    const request = queue.then(() => decode(uri, batch, size));
    queue = request.catch(() => {});
    batch.forEach((time, index) => {
      const key = frameKey(uri, time, size);
      const frame = request.then(frames => frames[index]).catch(() => undefined);
      cache.set(key, frame);
      void frame.then(image => { if (!image && cache.get(key) === frame) cache.delete(key); });
    });
  }
  const requested = times.map(time => cache.get(frameKey(uri, time, size))!);
  while (cache.size > 224) cache.delete(cache.keys().next().value!);
  return requested;
}

export function useMediaFrames(media: Media | undefined, times: readonly number[], size: number) {
  const uri = media?.type === 'video' ? media.uri : undefined;
  const timeKey = JSON.stringify(times);
  const [result, setResult] = useState<{ uri: string; frames: Map<number, Frame> }>();
  useEffect(() => {
    if (!uri || !times.length) return;
    let active = true;
    void Promise.all(requestFrames(uri, times, size)).then(frames => {
      if (!active) return;
      setResult(previous => {
        const retained = previous?.uri === uri ? new Map(previous.frames) : new Map<number, Frame>();
        frames.forEach((source, index) => { if (source) retained.set(times[index], source); });
        while (retained.size > 64) retained.delete(retained.keys().next().value!);
        return { uri, frames: retained };
      });
    });
    return () => { active = false; };
  }, [uri, timeKey, size]);
  return times.map(time => result?.uri === uri ? result?.frames.get(time) : undefined);
}

export function MediaThumb({ media, time = .1, style }: { media?: Media; time?: number; style?: ImageProps['style'] }) {
  const sample = Math.max(0, Math.min(Math.max(0, (media?.duration ?? 1) - .04), Math.round(time * 10) / 10));
  const [frame] = useMediaFrames(media, [sample], 360);
  const source = media?.type === 'image' ? media.uri : frame;
  return source ? <Image source={source} contentFit="cover" style={style} accessible={false} /> : null;
}
