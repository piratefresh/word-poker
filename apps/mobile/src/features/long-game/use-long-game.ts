/**
 * use-long-game.ts — drives one Long Game run (STO-1151, `docs/rules/long-game.md` §48) on the
 * offline table. Every rule is game-rules' `long-game/run.ts`: this hook deals each hand from
 * `handSetup`, reads the settled hand with `handOutcome`, hands it to `recordHand`, and closes
 * the draft with `takePick` or `passDraft`. The run lives in memory only; saving it is its own
 * story.
 *
 * Each hand is its own offline session, dealt through `OfflineSession.open` from the run as it
 * stands, so the stacks, the button and the seed are always the run's and never the table's.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { LongGamePickId } from "@wordpoker/contracts";
import {
  LONG_GAME_RIVAL,
  LONG_GAME_RULES,
  handOutcome,
  handSetup,
  nextTable,
  passDraft as passRunDraft,
  recordLongGameHand,
  reduce,
  startHand,
  startRun,
  takePick as takeRunPick,
  type Dictionary,
  type LongGameHand,
  type LongGameRun,
  type OfflineState,
} from "@wordpoker/game-rules";

import { randomSeed } from "@/features/offline/offline-seed";
import { nextCpuMove, useOfflineGame, type OfflineGame, type OfflineSession } from "@/features/offline/use-offline-game";
import { NO_CLOCK_MS } from "@/features/story/challenges";

/** The rival's printed name at every table. */
export const RIVAL_NAME = "The Rival";

/** A settled hand as the run read it: how it ended, and what it did to the target. */
export interface LongGameVerdict {
  readonly hand: LongGameHand;
  /** Points this hand banked (0 unless it was a showdown win). */
  readonly banked: number;
  /** The hand reached the target: the table is cleared. */
  readonly cleared: boolean;
  /** This clear was the first boss table's: the run is won. */
  readonly wonNow: boolean;
}

export interface LongGame {
  /** The hand in play: everything the felt renders and every move the seat makes. */
  readonly offline: OfflineGame;
  readonly run: LongGameRun;
  /** Hands left at this table. */
  readonly handsLeft: number;
  /** The hand just settled, once the run has recorded it; `null` while a hand is in play. */
  readonly verdict: LongGameVerdict | null;
  /** Deals the table's next hand after a verdict that left the run playing. */
  readonly nextHand: () => void;
  /** Puts a cleared table's verdict away, leaving its open draft in front. */
  readonly toDraft: () => void;
  /**
   * Closes the open draft (`run.draft`) by taking one of its offers, then plays on: table 1 after
   * the opening draft, the next table after a clear.
   */
  readonly takePick: (pick: LongGamePickId, replacing?: LongGamePickId) => void;
  /** Closes the open draft keeping the loadout as it is, then plays on as `takePick` does. */
  readonly passDraft: () => void;
  /** A fresh run from table 1, its opening draft open. */
  readonly newRun: () => void;
}

export function useLongGame({ dictionary, seed }: { dictionary: Dictionary; seed?: number }): LongGame {
  const [run, setRun] = useState(() => startRun(seed ?? randomSeed()));
  // The session deals from the run as it stands when it deals, which can be before a render.
  const runRef = useRef(run);
  const [verdict, setVerdict] = useState<LongGameVerdict | null>(null);

  // While a draft is open the table is held: the felt under it is dealt but nothing moves, and it
  // is dealt again from the run once the draft closes.
  const drafting = run.draft !== null;
  const session = useMemo<OfflineSession>(
    () => ({
      now: Date.now,
      held: drafting,
      // No clock at a run's table: the run's pressure is its hand budget, not a countdown.
      open: (nowMs) => {
        const current = runRef.current;
        // A draft open as the table mounts (the opening one) leaves it a placeholder deal to
        // hold under the draft: the hand as if the draft were passed, dealt again once it closes.
        const setup = handSetup(current.draft === null ? current : passRunDraft(current));
        return startHand({ ...setup, nowMs, dictionary, turnDurationMs: NO_CLOCK_MS, wordWindowMs: NO_CLOCK_MS });
      },
      reduce,
      nextMove: nextCpuMove,
      names: { [LONG_GAME_RIVAL]: RIVAL_NAME },
    }),
    [dictionary, drafting],
  );
  const offline = useOfflineGame({ seed: 0, dictionary, session });
  const { settled, newGame } = offline;

  // The run hears about each settled hand once.
  const recorded = useRef<OfflineState | null>(null);
  useEffect(() => {
    if (settled === null || recorded.current === settled) return;
    recorded.current = settled;
    const hand = handOutcome(settled);
    const next = recordLongGameHand(runRef.current, hand);
    runRef.current = next.run;
    setRun(next.run);
    setVerdict({ hand, banked: next.banked, cleared: next.cleared, wonNow: next.wonNow });
  }, [settled]);

  const show = useCallback((next: LongGameRun) => {
    runRef.current = next;
    setRun(next);
    setVerdict(null);
  }, []);
  const deal = useCallback(
    (next: LongGameRun) => {
      show(next);
      newGame();
    },
    [newGame, show],
  );
  /** A closed draft plays on: a cleared table leaves for the next one; the opening draft deals table 1. */
  const closeDraft = useCallback(
    (close: (open: LongGameRun) => LongGameRun) => {
      const open = runRef.current;
      if (open.draft === null) return;
      const closed = close(open);
      deal(closed.status === "drafting" ? nextTable(closed) : closed);
    },
    [deal],
  );

  const nextHand = useCallback(() => {
    if (runRef.current.status === "playing" && runRef.current.draft === null) deal(runRef.current);
  }, [deal]);
  const toDraft = useCallback(() => {
    if (runRef.current.draft !== null) setVerdict(null);
  }, []);
  const takePick = useCallback(
    (pick: LongGamePickId, replacing?: LongGamePickId) => closeDraft((open) => takeRunPick(open, pick, replacing)),
    [closeDraft],
  );
  const passDraft = useCallback(() => closeDraft(passRunDraft), [closeDraft]);
  // The new run's opening draft holds the table; the deal waits for it to close.
  const newRun = useCallback(() => show(startRun(randomSeed())), [show]);

  return {
    offline,
    run,
    handsLeft: Math.max(0, LONG_GAME_RULES.handsPerTable - run.handsUsed),
    verdict,
    nextHand,
    toDraft,
    takePick,
    passDraft,
    newRun,
  };
}
