/**
 * Plays whole Long Game runs (§48) through the real engine (`src/long-game/run.ts`): every hand is
 * dealt by `handSetup`, played at the ordinary offline table, read by `handOutcome` and banked by
 * `recordHand`, so the probe and the game cannot disagree on the rules or the numbers in
 * `LONG_GAME_RULES`.
 *
 * Each build is a loadout of up to three run-only picks held from table 1 (Glass may shatter out
 * of it, as in a real run); drafts are passed. Every build plays the same run seeds, so builds
 * meet the same deals. The hero bets like the stock CPU and always finds the word that banks the
 * most under its loadout (Stone, Glass, Pocket Bonus, the boss rule), so real players score lower.
 * Powers are not modelled. Prints, per build: the clear rate at each table (of the runs that got
 * there), where runs end, and the share reaching tables 6 and 9; then how many builds reach them.
 *
 * Run: pnpm --filter @wordpoker/game-rules exec tsx scripts/probe-long-game.ts [runs] [builds] [firstSeed] [maxTable]
 *   runs      runs per build (default 100)
 *   builds    `all` (every loadout of 0–3 picks, 93 builds, the default), `singles` (none and each
 *             pick alone), or a `;`-separated list of `+`-joined picks, e.g. `stone;devils_bet+glass`
 *   firstSeed the first run seed (default 50000)
 *   maxTable  a run that clears this table stops there (default 12)
 * The default takes a few minutes; `singles` with 200 runs is the sharper check on one pick.
 */
import assert from "node:assert/strict";

import { RUN_PICK_IDS, type OfflineAction, type RunPickId } from "@wordpoker/contracts";
import { decideBotWord, decideOfflineMove } from "../src/bot/bot";
import { topWords } from "../src/bot/bot-word";
import {
  LONG_GAME_HERO,
  LONG_GAME_RULES,
  handOutcome,
  handSetup,
  nextTable,
  passDraft,
  recordHand,
  startRun,
  tableTarget,
  type LongGameEndReason,
  type LongGameRun,
} from "../src/long-game/run";
import { availableTiles, glassTileId, reduce, startHand, type OfflineState } from "../src/table/offline";
import { resolveSubmission } from "../src/words/building";
import { loadDictionary } from "../src/words/dictionary";
import { scoreWord } from "../src/words/scoring";

const runs = Number(process.argv[2] ?? 100);
const buildsArg = process.argv[3] ?? "all";
const firstSeed = Number(process.argv[4] ?? 50_000);
const maxTable = Number(process.argv[5] ?? 12);
assert.ok(Number.isSafeInteger(runs) && runs > 0 && Number.isSafeInteger(firstSeed) && Number.isSafeInteger(maxTable));
const dictionary = await loadDictionary();
const { picks: PICKS } = LONG_GAME_RULES;

type Build = readonly RunPickId[];

function allBuilds(): Build[] {
  const builds: Build[] = [[]];
  const ids = RUN_PICK_IDS;
  ids.forEach((a, i) => {
    builds.push([a]);
    ids.slice(i + 1).forEach((b, j) => {
      builds.push([a, b]);
      ids.slice(i + j + 2).forEach((c) => builds.push([a, b, c]));
    });
  });
  return builds;
}

const builds: Build[] =
  buildsArg === "all" ? allBuilds()
  : buildsArg === "singles" ? [[], ...RUN_PICK_IDS.map((id) => [id])]
  : buildsArg.split(";").map((build) => (build === "none" ? [] : (build.split("+") as RunPickId[])));
for (const build of builds) for (const id of build) assert.ok(RUN_PICK_IDS.includes(id), `no pick ${id}`);

/**
 * The hero's word: of every word it can build (with each private tile turned to stone, too, when
 * it holds Stone), the one that banks the most under the loadout if it wins. A word that cannot
 * bank (a boss rule broken) is only played when nothing banks, and then the best-scoring one.
 */
function heroPlay(state: OfflineState, run: LongGameRun): { stone: string | null; plays: OfflineAction[] } {
  const seatIndex = state.seats.findIndex((seat) => seat.id === LONG_GAME_HERO);
  const seat = state.seats[seatIndex];
  assert.ok(seat);
  const privateIds = new Set(seat.privateTiles.map((tile) => tile.id));
  const glass = glassTileId(state, LONG_GAME_HERO);
  const canStone = state.stones?.[LONG_GAME_HERO]?.tileId === null;
  const factor =
    (run.loadout.includes("devils_bet") ? PICKS.devilsBetMultiplier : 1) *
    (run.loadout.includes("blind_river") ? PICKS.blindRiverMultiplier : 1);
  let best: { value: number; stone: string | null; submission: OfflineAction | null } = {
    value: -Infinity, stone: null, submission: null,
  };
  for (const stone of [null, ...(canStone ? seat.privateTiles.map((tile) => tile.id) : [])]) {
    const available = availableTiles(state, seatIndex).filter((tile) => tile.id !== stone);
    for (const word of topWords({ available, dictionary }, Number.MAX_SAFE_INTEGER)) {
      const resolved = resolveSubmission({ available, submission: word.submission });
      if (!resolved.ok) continue;
      const glazed = scoreWord(resolved.tiles.map((tile) =>
        tile.tileId === glass ? { ...tile, multiplier: "triple-letter" as const } : tile)).total;
      const stonePoints = stone === null ? 0 : (LONG_GAME_RULES.picks.stonePoints);
      const priv = word.submission.plays.filter((play) => privateIds.has(play.tileId)).length;
      const banks = run.boss === null || priv >= 2;
      const pocket = run.loadout.includes("pocket_bonus") && priv >= 2 ? PICKS.pocketBonus : 0;
      const value = banks ? glazed * factor + stonePoints + pocket : (glazed + stonePoints) / 1000;
      if (value > best.value) {
        best = { value, stone, submission: { type: "confirmWord", playerId: LONG_GAME_HERO, submission: word.submission } };
      }
    }
  }
  const plays: OfflineAction[] = [];
  if (best.stone !== null) plays.push({ type: "stoneTile", playerId: LONG_GAME_HERO, tileId: best.stone });
  if (best.submission !== null) plays.push(best.submission);
  return { stone: best.stone, plays };
}

function playHand(run: LongGameRun): OfflineState {
  let state = startHand({ ...handSetup(run), nowMs: 0, dictionary });
  for (let step = 0; state.phase !== "payout"; step += 1) {
    assert.ok(step < 300, `run ${run.seed} table ${run.table} did not terminate`);
    if (state.wordWindow?.status === "open") {
      for (const slot of state.wordWindow.slots) {
        if (state.wordWindow?.status !== "open") break;
        if (slot.playerId === LONG_GAME_HERO) {
          for (const action of heroPlay(state, run).plays) state = reduce(state, action, 0);
        } else {
          const submission = decideBotWord(state, slot.seat);
          if (submission) state = reduce(state, { type: "confirmWord", playerId: slot.playerId, submission }, 0);
        }
      }
      if (state.wordWindow?.status === "open") state = reduce(state, { type: "timeoutWords" }, state.endsAtMs);
      continue;
    }
    const actor = state.toActIndex === null ? undefined : state.seats[state.toActIndex];
    assert.ok(actor && state.betting);
    state = reduce(state, decideOfflineMove(state, actor.id), 0);
  }
  return state;
}

interface RunEnd {
  /** The last table played: where the run ended, or `maxTable` when it cleared it. */
  table: number;
  reason: LongGameEndReason | "cap";
}

function playRun(seed: number, build: Build): RunEnd {
  let run: LongGameRun = { ...passDraft(startRun(seed)), loadout: build };
  for (;;) {
    const recorded = recordHand(run, handOutcome(playHand(run)));
    run = recorded.run;
    if (run.status === "ended") return { table: run.table, reason: run.end?.reason ?? "out-of-hands" };
    if (run.status === "drafting") {
      if (run.table >= maxTable) return { table: run.table, reason: "cap" };
      run = nextTable(passDraft(run));
    }
  }
}

const SHOWN_TABLES = Math.min(maxTable, 10);
const pct = (n: number, d: number) => (d === 0 ? "   -" : `${Math.round((100 * n) / d)}`.padStart(4));
const name = (build: Build) => (build.length === 0 ? "(none)" : build.join("+"));

console.log(`Long Game probe: ${runs} runs per build, seeds ${firstSeed}…, cap table ${maxTable}`);
console.log(`targets: ${Array.from({ length: SHOWN_TABLES }, (_, i) => `T${i + 1}=${tableTarget(i + 1)}`).join(" ")} (boss every ${LONG_GAME_RULES.bossEvery})`);
console.log(`picks: ${JSON.stringify(PICKS)}`);

interface Row { build: Build; ends: RunEnd[]; mean: number }
const rows: Row[] = [];
const started = performance.now();
for (const build of builds) {
  const ends = Array.from({ length: runs }, (_, i) => playRun(firstSeed + i, build));
  // Tables cleared: the cap counts the capped table as cleared.
  const mean = ends.reduce((sum, end) => sum + end.table - (end.reason === "cap" ? 0 : 1), 0) / runs;
  rows.push({ build, ends, mean });
}
const seconds = ((performance.now() - started) / 1000).toFixed(0);

const header =
  `${"build".padEnd(36)} ${Array.from({ length: SHOWN_TABLES }, (_, i) => `T${i + 1}`.padStart(4)).join("")}` +
  `  clr  ≥T6  ≥T9  bust  end@1 end@2 end@3 end@4+`;
console.log(`\nclear % at each table (of the runs that reached it); clr = mean tables cleared; ≥T6/≥T9 = % of runs reaching it`);
console.log(header);
for (const { build, ends, mean } of [...rows].sort((a, b) => b.mean - a.mean)) {
  const reached = (t: number) => ends.filter((end) => end.table >= t).length;
  const cleared = (t: number) => ends.filter((end) => end.table > t || (end.table === t && end.reason === "cap")).length;
  const endedAt = (t: number) => ends.filter((end) => end.table === t && end.reason !== "cap").length;
  const later = ends.filter((end) => end.table >= 4 || end.reason === "cap").length;
  console.log(
    `${name(build).padEnd(36)} ${Array.from({ length: SHOWN_TABLES }, (_, i) => pct(cleared(i + 1), reached(i + 1))).join("")}` +
      `  ${mean.toFixed(1).padStart(4)} ${pct(reached(6), runs)} ${pct(reached(9), runs)}  ${pct(ends.filter((end) => end.reason === "busted").length, runs)} ` +
      `  ${pct(endedAt(1), runs)}  ${pct(endedAt(2), runs)}  ${pct(endedAt(3), runs)}   ${pct(later, runs)}`,
  );
}
const reaching = (t: number, share: number) => rows.filter((row) => row.ends.filter((end) => end.table >= t).length >= share * runs).length;
console.log(`\nbuilds: ${rows.length} | reach T6 in any run: ${reaching(6, 1 / runs)}, in ≥10% of runs: ${reaching(6, 0.1)} | reach T9 in any run: ${reaching(9, 1 / runs)}, in ≥10%: ${reaching(9, 0.1)} | ${seconds}s`);
