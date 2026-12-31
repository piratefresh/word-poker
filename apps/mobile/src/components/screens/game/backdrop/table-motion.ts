import type { RoundPhase } from "@wordpoker/contracts";

import type { TableSkin } from "@/features/table/table-preferences";

export type TableStage = RoundPhase | "final";

// Seconds on the GLB's Hand clip. The last three intervals each include a pickup, a sip
// off camera and the return. Only the initial drop contains the foam splash.
const REST = { preflop: 0, flop: 1.2, turn: 3, river: 4.8, final: 6.6 };
// The four other Hand tracks use authored frames 1, 39, 78, 117 and 219 at 60 fps.
const PAGES = { preflop: 0, flop: 38 / 60, turn: 77 / 60, river: 116 / 60, final: 116 / 60 };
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
export class TableMotion {
  hand = 0;
  idle = 0;
  win = 0;
  waitingForFlop = false;
  private handId?: string;
  private target = 0;
  private cheering = false;
  private readonly stops: number[];
  readonly winSeconds: number;

  constructor(readonly skin: TableSkin = "regular") {
    this.stops = Object.values(skin === "regular" ? REST : PAGES);
    this.winSeconds = skin === "regular" ? TOAST_SECONDS : skin === "pirate-ship" ? 34 / 24 : 102 / 60;
  }

  get continuousIdle(): boolean {
    return this.skin === "pirate-ship" || this.skin === "lily-pad-lounge";
  }

  private rest(stage: TableStage, fresh: boolean): number {
    if (this.continuousIdle) return 0; // No street poses between the idle motion and the win.
    if (this.skin === "soup-of-the-day") return PAGES.river;
    if (this.skin !== "regular") return stage === "payout" ? PAGES.final : PAGES[stage];
    return stage === "payout" ? (fresh ? REST.final : this.target) : REST[stage];
  }

  /** Only a live change of street animates. Joining, restoring and skipping streets are seeks. */
  sync(handId: string, stage: TableStage, animate: boolean, toast: boolean): void {
    const fresh = handId !== this.handId;
    this.handId = handId;
    if (fresh) {
      // The fish keep swimming through a new deal.
      if (this.skin !== "lily-pad-lounge") this.idle = 0;
      this.win = 0;
    }
    const previous = this.target;
    const payout = stage === "payout";
    this.target = this.rest(stage, fresh);
    this.cheering = animate && payout && toast;
    const skipped = this.stops.indexOf(this.target) > this.stops.indexOf(previous) + 1;
    this.waitingForFlop = !fresh && animate && previous === 0 && this.target > 0 && stage === "flop";
    if (fresh || !animate || skipped || this.target < previous || (payout && (!toast || this.skin !== "regular"))) {
      this.hand = this.target;
      // The vacuum parks at payout for either outcome. A completed win holds behind the overlay.
      if (!payout) this.win = 0;
      else if (!animate && toast) this.win = this.skin === "regular" ? 0.99 : this.winSeconds;
      else if (!toast && this.skin === "under-the-sofa") this.win = this.winSeconds;
    }
  }

  get animating(): boolean {
    return !this.waitingForFlop && (this.hand < this.target || (this.cheering && this.win < this.winSeconds));
  }

  /** Called by the renderer, never by a sound timer. A dropped frame still crosses a cue once. */
  advance(seconds: number, play: (sound: JugSound) => void): void {
    if (this.waitingForFlop) return;
    if (this.hand < this.target) {
      const before = this.hand;
      this.hand = Math.min(this.target, before + seconds);
      if (this.skin === "regular") {
        for (const [time, sound] of CUES) {
          if (before < time && this.hand >= time) play(sound);
        }
      }
    } else if (this.cheering) {
      const before = this.win;
      this.win = Math.min(this.winSeconds, before + seconds);
      if (this.skin === "regular" && before < 0.7 && this.win >= 0.7) play("toast");
    }
    if (this.continuousIdle || this.skin === "regular") this.idle += seconds;
  }
}
