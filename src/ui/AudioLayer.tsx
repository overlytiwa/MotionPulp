import React, { useEffect, useRef } from 'react';
import { useAudioPlayer } from 'expo-audio';
import { Item } from '@/core/model';

export function AudioLayer({ uri, item, time, playing, seekRevision }: { uri: string; item: Item; time: number; playing: boolean; seekRevision: number }) {
  const player = useAudioPlayer({ uri });
  const active = time >= item.start && time < item.start + item.duration;
  const latest = useRef({ time, item });
  latest.current = { time, item };
  useEffect(() => { player.volume = item.volume ?? 1; player.setPlaybackRate(item.speed ?? 1); }, [player, item.volume, item.speed]);
  useEffect(() => {
    let cancelled = false;
    const synchronize = async () => {
      if (!active || !playing) player.pause();
      if (!active) return;
      const { time, item } = latest.current;
      await player.seekTo(item.sourceStart + Math.max(0, time - item.start) * (item.speed ?? 1));
      if (!cancelled && playing) player.play();
    };
    void synchronize().catch(() => {});
    return () => { cancelled = true; };
  }, [player, active, playing, seekRevision]);
  return null;
}
