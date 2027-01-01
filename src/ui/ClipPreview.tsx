import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import type { Crop } from '@/core/model';

type Props = {
  uri: string; time: number; playing: boolean; seekRevision: number;
  speed?: number; volume?: number; crop?: Crop; sourceRatio?: number; containerRatio?: number;
  onVideoTime?: (sourceTime: number) => void; onVideoEnd?: () => void;
};

export function ClipPreview({ uri, time, playing, seekRevision, speed = 1, volume = 1, crop,
  sourceRatio = 16 / 9, containerRatio = 16 / 9, onVideoTime, onVideoEnd }: Props) {
  const player = useVideoPlayer({ uri }, p => {
    p.loop = false;
    p.preservesPitch = true;
    p.timeUpdateEventInterval = .08;
    p.pause();
  });
  const latest = useRef({ time, playing, onVideoTime, onVideoEnd });
  latest.current = { time, playing, onVideoTime, onVideoEnd };

  useEffect(() => {
    const seek = () => { player.currentTime = Math.max(0, latest.current.time); };
    seek();
    if (player.status === 'readyToPlay') return;
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') seek();
    });
    return () => subscription.remove();
  }, [player, seekRevision]);

  useEffect(() => {
    const synchronize = () => {
      if (!latest.current.playing) {
        player.pause();
        return;
      }
      if (player.status !== 'readyToPlay') return;
      // expo-video sets AVPlayer.rate immediately on iOS. Write it only after deliberate Play.
      if (player.playbackRate !== speed) player.playbackRate = speed;
      if (!player.playing) player.play();
    };
    synchronize();
    const status = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') synchronize();
    });
    return () => status.remove();
  }, [player, playing, speed]);

  useEffect(() => { player.volume = Math.max(0, Math.min(1, volume)); }, [player, volume]);
  useEffect(() => {
    const ticks = player.addListener('timeUpdate', ({ currentTime }) => {
      if (latest.current.playing) latest.current.onVideoTime?.(currentTime);
    });
    const finish = player.addListener('playToEnd', () => {
      if (latest.current.playing) latest.current.onVideoEnd?.();
    });
    return () => { ticks.remove(); finish.remove(); };
  }, [player]);

  const croppedRatio = crop ? sourceRatio * crop.width / crop.height : containerRatio;
  const width = Math.min(1, croppedRatio / containerRatio);
  const height = Math.min(1, containerRatio / croppedRatio);
  return <View style={styles.layout}>
    <View style={{ width: `${width * 100}%`, height: `${height * 100}%`, overflow: 'hidden' }}>
      <VideoView player={player} nativeControls={false} surfaceType="textureView" contentFit={crop ? 'fill' : 'contain'}
        style={crop ? { position: 'absolute', width: `${100 / crop.width}%`, height: `${100 / crop.height}%`, left: `${-100 * crop.x / crop.width}%`, top: `${-100 * crop.y / crop.height}%` } : StyleSheet.absoluteFill} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  layout: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
