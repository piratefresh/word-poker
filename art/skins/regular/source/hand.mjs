// Seconds of review time, with holds so the HUD can be read. "hand" is the
// independent GLB clip clock, which the game can seek at each change of street.
export const cues = [
  { phase: "preflop", at: 0, hand: 0 },
  { phase: "flop", at: 1.55, hand: 1.2 },
  { phase: "turn", at: 4.25, hand: 3 },
  { phase: "river", at: 6.95, hand: 4.8 },
  { phase: "final", at: 9.65, hand: 6.6 },
  { phase: "win", at: 12.15, hand: 6.6 },
  { phase: "payout", at: 14.6, hand: 6.6 },
];

export const length = 16;
export const hammer = 27 / 60;
export const toast = cues.at(-2).at;
export const winStill = 0.99;
export const hold = cues.at(-1).at;
export const label = {
  preflop: "Preflop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
  final: "Final word",
  win: "Win",
  payout: "Payout",
  raise: "Raise",
  sit: "Sitting out",
  wild: "Wild hand",
};

function atRest(phase) {
  if (phase === "sit") return "preflop";
  if (phase === "raise") return "river";
  if (phase === "wild") return "final";
  return phase;
}

export function station(phase) {
  const id = atRest(phase);
  const i = cues.findIndex((c) => c.phase === id);
  if (!i) return 0;
  if (id === "win") return toast + winStill;
  return cues[i].at + cues[i].hand - cues[i - 1].hand;
}

export function sample(time, override, reduced = false) {
  const i = cues.findLastIndex((cue) => cue.at <= time + 0.00001);
  const cue = cues[i];
  const phase = override || cue.phase;
  const t = Math.max(0, time - cue.at);
  const hand = reduced || i === 0 ? cue.hand : Math.min(cue.hand, cues[i - 1].hand + t);
  const win = reduced && phase === "win" ? winStill : Math.min(1.65, Math.max(0, time - toast));
  const layout = phase === "sit" ? 2 : 0;
  return { phase, hand, win, layout };
}

// One hand clock for all three carries, including the period beyond
// the edge. No fill change is advertised before the jug comes back.
export const sipLength = 1.8;
export const landing = 1.35;
export const sipStarts = cues.slice(1, 4).map((c) => c.hand);
export function drinking(hand) {
  return sipStarts.some((start) => hand > start + 0.35 && hand < start + 1.0);
}
export function onTable(hand) {
  return hand >= hammer && !sipStarts.some((start) => hand > start + 0.05 && hand < start + landing);
}
export function level(hand) {
  if (hand <= 0) return null;
  return [100, 67, 33, 0][sipStarts.filter((start) => hand >= start + 0.8).length];
}
