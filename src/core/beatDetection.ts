export function detectAudioOnsets(peaks: readonly number[], secondsPerBucket: number) {
  if (peaks.length < 5 || !Number.isFinite(secondsPerBucket) || secondsPerBucket <= 0) return [];
  const floor = .012;
  const novelty = peaks.map((value, index) => Math.max(0, Math.log((value + floor) / ((peaks[index - 1] ?? 0) + floor))));
  const neighborhood = Math.max(3, Math.round(.45 / secondsPerBucket));
  const candidates: { time: number; strength: number }[] = [];
  for (let index = 0; index < novelty.length; index++) {
    const value = novelty[index];
    const nearby = novelty.slice(Math.max(0, index - neighborhood), index + neighborhood + 1);
    const mean = nearby.reduce((sum, sample) => sum + sample, 0) / nearby.length;
    if (peaks[index] < .045 || value < Math.max(.42, mean * 2.1) || value < (novelty[index - 1] ?? 0) || value <= (novelty[index + 1] ?? 0)) continue;
    const time = (index + .5) * secondsPerBucket;
    const last = candidates.at(-1);
    if (!last || time - last.time >= .19) candidates.push({ time, strength: value });
    else if (value > last.strength) candidates[candidates.length - 1] = { time, strength: value };
  }
  return candidates.map(candidate => candidate.time);
}
