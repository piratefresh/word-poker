import type { RoundPhase } from "@wordpoker/contracts";

export type TableStage = RoundPhase | "final";

// Seconds on the GLB's Hand clip. The last three intervals each include a pickup, a sip
// off camera and the return. Only the initial drop contains the foam splash.
const REST = { preflop: 0, flop: 1.2, turn: 3, river: 4.8, final: 6.6 };
const STOPS = Object.values(REST);
const LANDING = 1.35;
const SIP = 0.54;
const CUES = [
  [0.45, "serve"],
  [REST.flop + SIP, "sip1"],
  [REST.flop + LANDING, "twoThirds"],
  [REST.turn + SIP, "sip2"],
  [REST.turn + LANDING, "oneThird"],
  [REST.river + SIP, "sip3"],
  [REST.river + LANDING, "empty"],
] as const;
export type JugSound = (typeof CUES)[number][1] | "toast";
export const TOAST_SECONDS = 1.65;

/** One playback position per table. Both cameras sample it, even midway through a sip. */
export class JugMotion {
  hand = 0;
  idle = 0;
  win = 0;
  waitingForFlop = false;
  private handId?: string;
  private target = 0;
  private cheering = false;

  /** Only a live change of street animates. Joining, restoring and skipping streets are seeks. */
  sync(handId: string, stage: TableStage, animate: boolean, toast: boolean): void {
    const fresh = handId !== this.handId;
    this.handId = handId;
    if (fresh) {
      this.idle = 0;
      this.win = 0;
    }
    const previous = this.target;
    const payout = stage === "payout";
    this.target = payout ? (fresh ? REST.final : previous) : REST[stage];
    this.cheering = animate && payout && toast;
    const skipped = STOPS.indexOf(this.target) > STOPS.indexOf(previous) + 1;
    this.waitingForFlop = !fresh && animate && previous === 0 && stage === "flop";
    if (fresh || !animate || skipped || this.target < previous || (payout && !toast)) {
      this.hand = this.target;
      this.win = payout && toast && !animate ? 0.99 : 0;
    }
  }

  get animating(): boolean {
    return !this.waitingForFlop && (this.hand < this.target || (this.cheering && this.win < TOAST_SECONDS));
  }

  /** Called by the renderer, never by a sound timer. A dropped frame still crosses a cue once. */
  advance(seconds: number, play: (sound: JugSound) => void): void {
    if (this.waitingForFlop) return;
    if (this.hand < this.target) {
      const before = this.hand;
      this.hand = Math.min(this.target, before + seconds);
      for (const [time, sound] of CUES) {
        if (before < time && this.hand >= time) play(sound);
      }
    } else if (this.cheering) {
      const before = this.win;
      this.win = Math.min(TOAST_SECONDS, before + seconds);
      if (before < 0.7 && this.win >= 0.7) play("toast");
    }
    if (this.hand > 0 && this.hand < REST.final) this.idle += seconds;
  }
}
