import { useEffect, useState } from 'react';
import { Image, ImageProps } from 'expo-image';
import { createVideoPlayer, VideoThumbnail } from 'expo-video';
import { Media } from '@/core/model';

const cache = new Map<string, Promise<VideoThumbnail[]>>();
let queue = Promise.resolve();
function frames(uri: string, times: readonly number[], size: number) {
  const key = JSON.stringify([uri, times, size]);
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const request = queue.then(async () => {
    const player = createVideoPlayer(null);
    try {
      await player.replaceAsync({ uri });
      return await player.generateThumbnailsAsync([...times], { maxWidth: size, maxHeight: size });
    } finally { player.release(); }
  });
  queue = request.then(() => {}, () => { cache.delete(key); });
  cache.set(key, request);
  if (cache.size > 72) cache.delete(cache.keys().next().value!);
  return request;
}

export function useMediaFrames(media: Media | undefined, times: readonly number[], size: number) {
  const requestKey = JSON.stringify([media?.uri, times, size]);
  const [result, setResult] = useState<{ key: string; images: VideoThumbnail[] }>();
  useEffect(() => {
    if (media?.type !== 'video' || !times.length) return;
    let active = true;
    frames(media.uri, times, size).then(images => {
      if (active) setResult({ key: requestKey, images });
    }).catch(() => {});
    return () => { active = false; };
  }, [requestKey]);
  return result?.key === requestKey ? result.images : [];
}

export function MediaThumb({ media, time = .1, style }: { media?: Media; time?: number; style?: ImageProps['style'] }) {
  const [frame] = useMediaFrames(media, [Math.max(0, Math.round(time * 10) / 10)], 360);
  const source = media?.type === 'image' ? media.uri : frame;
  return source ? <Image source={source} contentFit="cover" style={style} accessible={false} /> : null;
}
