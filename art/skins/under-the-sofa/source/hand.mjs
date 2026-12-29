// Pauses between the two blinks and the ear twitch leave time to read the board.
// The art viewer advances through captures. The app would seek directly by street.
export const cues = [
  { screen: "preflop", at: 0, from: 1, to: 1 },
  { screen: "flop", at: 1.05, from: 1, to: 39 },
  { screen: "turn", at: 2.8, from: 39, to: 78 },
  { screen: "river", at: 4.55, from: 78, to: 117 },
  { screen: "final", at: 6.05, from: 117, to: 219, delay: 0.8 },
];
export const duration = 9.3;
export const begin = (cue) => cue.at + (cue.delay || 0);
export const finish = (cue) => begin(cue) + (cue.to - cue.from) / 60;
export const step = (time) => cues.findLast((cue) => cue.at <= time);
export function pose(time) {
  const cue = step(time);
  // The 8.55 s endpoint rounds just short of frame 219 when converted back to frames.
  if (time >= finish(cue)) return cue.to;
  return cue.from + Math.max(0, time - begin(cue)) * 60;
}

export function atRest(screen) {
  if (screen === "payout" || screen === "xp" || screen === "final") return duration;
  if (screen.startsWith("next") || screen.startsWith("sit")) return 0;
  return finish(cues.find((cue) => cue.screen === screen) || cues[3]);
}
