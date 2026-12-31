import type { GameScreenState } from "../game-types";
import type { PinballHit, PinballPose } from "./pinball-machine";

/** Clip times in seconds. Each new street advances the three enamel arrows by one. */
const STREET = { preflop: 0, flop: 0.4, turn: 0.8, river: 1.2 };
export const SHOT = 84 / 60;
const DURATION = {
  kick: 20 / 60,
  flick: 35 / 60,
  bet: 40 / 60,
  raise: 52 / 60,
  allIn: 136 / 60,
  orbit: 45 / 60,
  bump: 26 / 60,
  solar: 22 / 60,
  ice: 22 / 60,
};
type Hit = keyof typeof DURATION;
const HITS = Object.keys(DURATION) as Hit[];
const WAGERS = ["bet", "raise", "allIn"] as const;
const ACTIONS = {
  check: "kick",
  call: "flick",
  bet: "bet",
  raise: "raise",
  "all-in": "allIn",
} as const;
type Contact = "flipper" | "bumper" | "shot";
// Only the strongest impact in a rapid pair gets a click. Frame numbers
// follow the cabinet's 60 fps timeline, independent of the device frame rate.
const CONTACTS: Partial<Record<Hit, readonly [number, Contact][]>> = {
  bet: [[13, "bumper"]],
  raise: [[18, "bumper"]],
  allIn: [
    [13, "flipper"],
    [28, "bumper"],
    [79, "bumper"],
    [102, "bumper"],
  ],
};

type Turn = Pick<GameScreenState, "id" | "handId" | "phase" | "players" | "wordSubmission">;
type Controls = { moving: boolean; wager?: WagerPose; celebratingWin?: boolean };
export type WagerPose = "rest" | "raise" | "clear";

/** Rightmost and lowest solid edges of the two poses in the authored cameras.
 * Stay put above the slider on a tablet. Tuck in on a phone, or stow the
 * assembly entirely when even the small pose would poke through the panel. */
export function wagerPose(
  width: number,
  height: number,
  top: number,
  bottom: number,
  panelLeft: number,
  panelTop: number,
): WagerPose {
  const wide = width > height;
  const above = (panelTop - top - 4) / (height - top - bottom);
  const beside = (panelLeft - 4) / width;
  if (wide) {
    if (above >= 191 / 390 || beside >= 788 / 844) return "rest";
    if (above >= 159 / 390 || beside >= 715 / 844) return "raise";
  } else {
    if (above >= 461 / 844) return "rest";
    if (above >= 396 / 844) return "raise";
  }
  return "clear";
}

/** A single demand-driven clock. All times come from the renderer, never the betting timer. */
export function pinballMotion(onContact?: (sound: Contact, volume: number) => void) {
  const pose: PinballPose = {
    hand: 0,
    win: 0,
    kick: 0,
    flick: 0,
    bet: 0,
    raise: 0,
    allIn: 0,
    bump: 0,
    solar: 0,
    ice: 0,
    orbit: 0,
    layout: 0,
  };
  let previous: Turn | undefined;
  let street = 0;
  let won = false;
  let armed = false;
  let resting = true;
  let allowHits = false;
  const pending = new Set<Hit>();

  function clearHits() {
    pending.clear();
    for (const key of HITS) pose[key] = 0;
  }

  // A confirmed wager can take over from a toy tap. No tap may steal its ball.
  function act(action: keyof typeof ACTIONS) {
    if (!allowHits) return;
    clearHits();
    pending.add(ACTIONS[action]);
  }

  function tap(hit?: PinballHit) {
    if (!allowHits || !hit || pose[hit] || pending.has(hit)) return false;
    if (WAGERS.some((key) => pose[key] || pending.has(key))) return false;
    // Touching the chrome runs the orbit for fun. It never sends a wager.
    if (hit === "allIn") {
      if (pose.flick || pending.has("flick")) return false;
      clearHits();
    } else if (hit !== "orbit") {
      onContact?.(hit === "kick" || hit === "flick" ? "flipper" : "bumper", 0.34);
    }
    pending.add(hit);
    return true;
  }

  function sync(game: Turn, { moving, wager, celebratingWin = false }: Controls) {
    const fresh = previous?.handId !== game.handId;
    const payout = game.phase === "payout";
    const hero = game.players.find((p) => p?.isHero);
    pose.layout = Number(wager === "raise");
    pose.hideRight = wager === "clear";
    allowHits = moving && !wager && !payout && !game.wordSubmission;
    if (game.phase !== "payout") street = STREET[game.phase];
    if (!moving) street = 0;
    if (fresh || !moving || resting) pose.hand = street;
    resting = !moving;
    // The settled result also knows about side pots, unlike first-place seat labels.
    const paid = payout && celebratingWin;
    const launch = paid && !won && !fresh && moving;
    won = paid;
    if (launch) armed = true;
    if (!won || fresh || !moving) {
      armed = false;
      pose.win = won ? SHOT : 0;
    }

    if (!allowHits || fresh) clearHits();
    // Each confirmed hero action gets one small response. Ignore optimistic pills, bots,
    // the submission window and duplicate renders of the same turn.
    if (previous && !fresh && game.id !== previous.id && !previous.wordSubmission) {
      const old = previous.players.find((p) => p?.isHero);
      if (old?.status === "your-turn" && hero && hero.status !== "fold") {
        // The adapter already names the confirmed move. A call or check can
        // also close a street, which clears the label on that same update.
        if (hero.status === "all-in" || (hero.stack === 0 && old.stack > 0)) act("all-in");
        else if (hero.status === "bet" || hero.status === "raise") act(hero.status);
        else act(hero.stack < old.stack ? "call" : "check");
      }
    }
    if (fresh || game.id !== previous?.id) previous = game;
  }

  /** The first frame after a long idle may include minutes of elapsed time. */
  function step(delta: number) {
    const dt = Math.min(1 / 20, delta);
    pose.hand = Math.min(street, pose.hand + dt);
    // Let the result window mount over a resting ball. The first moving frame
    // starts its own clock and sound, even if layout took most of a second.
    if (armed) {
      armed = false;
      return true;
    }
    if (won && pose.win === 0) {
      onContact?.("shot", 0.4);
      pose.win = 1 / 60;
    } else if (won) pose.win = Math.min(SHOT, pose.win + dt);
    for (const key of HITS) {
      if (pending.delete(key) || pose[key]) {
        const before = pose[key];
        pose[key] += dt;
        // Use contact crossings, so a slow frame still produces exactly one click.
        const contacts = CONTACTS[key];
        if (contacts) {
          for (const [frame, sound] of contacts) {
            if (before < frame / 60 && pose[key] >= frame / 60) onContact?.(sound, 0.26);
          }
        }
        if (pose[key] >= DURATION[key]) pose[key] = 0;
      }
    }
    return pose.hand < street || (won && pose.win < SHOT) || HITS.some((key) => pose[key] > 0);
  }

  return { pose, tap, act, sync, step };
}
