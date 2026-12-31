import { shuffle } from "@wordpoker/game-rules";

export type Gesture = "visor" | "lamp" | "flip";
export type SoloPhase = "menu" | "sitting" | "seated" | "returning" | "dealing" | "landed";

export const SLOT = 5;
export const UP = 1.2;
export const DOWN = 2.08;
export const CAUGHT = 2.34;
export const BRING = 0.84;
export const RELEASE = 0.5;
export const CONTACT = 0.725;
export const LAND = 2.3;
const SIT = 1.65;
const NOD = 1.32;
const GESTURES: readonly Gesture[] = ["visor", "lamp", "flip"];

/** One clock for both hands and the chair. The renderer supplies *visible* seconds only. */
export class SoloClock {
  private bag: Gesture[] = [];
  private velocity = 0;
  private sitting = false;
  private cancel = 0;
  private interrupted = false;

  kind: Gesture = "flip";
  length = 0;
  idle = 0;
  time = 0;
  approach = SIT;
  seat = 0;
  bring = 0;
  deal = -1;

  constructor(private readonly random = Math.random) {
    this.next();
  }

  get phase(): SoloPhase {
    if (this.deal >= 0) return this.deal >= LAND ? "landed" : "dealing";
    if (!this.sitting) return this.seat || this.bring ? "returning" : "menu";
    return this.seat === this.approach && this.bring === NOD ? "seated" : "sitting";
  }

  get catching() {
    return this.kind === "flip" && this.idle >= UP && this.idle < CAUGHT;
  }

  /** Fade the current pose out along its own arc, including the contact with the brim. */
  get unwind() {
    const t = this.cancel / (this.kind === "visor" ? BRING : 0.565);
    return t * t * t * (10 + t * (t * 6 - 15));
  }

  private next() {
    if (this.bag.length === 0) {
      // Treat the flip as the previous gesture on the first visit.
      this.bag = shuffle(GESTURES, this.random);
      if (this.bag[0] === this.kind) {
        const j = 1 + Math.floor(this.random() * (this.bag.length - 1));
        [this.bag[0], this.bag[j]] = [this.bag[j], this.bag[0]];
      }
    }
    this.kind = this.bag[0];
    this.bag.shift();
    this.length = SLOT + 1 + this.random() * 2.7;
  }

  sit(on: boolean) {
    if (this.deal >= 0 || this.sitting === on) return;
    if (on && this.seat === 0) {
      this.approach = this.catching ? Math.max(SIT, CAUGHT - this.idle + NOD) : SIT;
      this.velocity = 1;
    } else if (!on && this.seat === this.approach) {
      this.velocity = -1.45;
    }
    this.sitting = on;
    if (on) this.interrupted = true;
  }

  startDeal() {
    if (this.phase !== "seated") return false;
    this.deal = 0;
    return true;
  }

  /** Reduced motion, History and an unavailable renderer have the same destinations. */
  settle() {
    this.cancel = this.idle = this.time = this.velocity = 0;
    this.interrupted = false;
    this.approach = SIT;
    this.seat = this.sitting ? SIT : 0;
    this.bring = this.sitting ? NOD : 0;
    if (this.deal >= 0) this.deal = LAND;
  }

  advance(dt: number) {
    if (this.deal >= 0) {
      this.deal = Math.min(LAND, this.deal + dt);
      return;
    }
    this.time += dt;
    const catching = this.catching;
    if (catching && this.interrupted) {
      // A released tile and the wrist's give finish even if Back reverses the chair.
      this.idle = Math.min(CAUGHT, this.idle + dt);
    } else if (this.interrupted && this.idle > 0) {
      const duration = this.kind === "visor" ? BRING : 0.565;
      const t = this.cancel / duration;
      const step = dt * (1 - t * t * (3 - 2 * t));
      if (this.kind === "flip" && this.idle < UP) {
        // Preserve incoming speed without crossing release on a cancelled wind-up.
        const left = UP - this.idle;
        this.idle = Math.min(UP - Number.EPSILON, UP - left * Math.exp(-step / left));
      } else {
        this.idle += step;
      }
      this.cancel += dt;
      if (this.cancel >= duration) {
        this.idle = this.cancel = 0;
      }
    } else if (!this.sitting && this.seat === 0) {
      if (this.interrupted) {
        this.next();
        this.idle = -0.34;
        this.interrupted = false;
      }
      this.idle += dt;
      if (this.idle >= this.length) {
        this.idle -= this.length;
        this.next();
      }
    }
    if (this.phase === "menu") return;
    const target = this.sitting ? 1 : -1.45;
    this.velocity += (target - this.velocity) * (1 - Math.exp(-24 * dt));
    if (!catching && (this.seat >= 0.2 || !this.sitting)) {
      this.bring = Math.max(0, Math.min(NOD, this.bring + dt * this.velocity));
    }
    this.seat = Math.max(0, Math.min(this.approach, this.seat + dt * this.velocity));
  }
}
