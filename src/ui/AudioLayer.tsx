import React, { useEffect } from 'react';
import { useAudioPlayer } from 'expo-audio';
import { Item } from '@/core/model';

export function AudioLayer({ uri, item, time, playing }: { uri: string; item: Item; time: number; playing: boolean }) {
  const player = useAudioPlayer({ uri });
  const active = time >= item.start && time < item.start + item.duration;
  const sourceTime = item.sourceStart + Math.max(0, time - item.start) * (item.speed ?? 1);
  useEffect(() => { player.volume = item.volume ?? 1; player.playbackRate = Math.min(2, item.speed ?? 1); }, [player, item.volume, item.speed]);
  useEffect(() => { if (active && Math.abs(player.currentTime - sourceTime) > .3) player.seekTo(sourceTime).catch(() => {}); }, [player, sourceTime, active]);
  useEffect(() => { if (active && playing) player.play(); else player.pause(); }, [player, active, playing]);
  return null;
}
