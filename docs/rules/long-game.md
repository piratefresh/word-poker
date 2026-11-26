# The Long Game

Part of the [Word Poker rules](../FINAL_RULES.md).

---

# 48. The Long Game Run

The Long Game is a solo, endless run of heads-up tables against one rival, played at the offline
table under the ordinary rules of §1–§44. Every number below is config
(`LONG_GAME_RULES` in `packages/game-rules/src/long-game/run.ts`), a starting point to tune after
playtesting. Nothing in a run touches the Wallet: chips are local to the run, with no buy-in, no
coin payout and no XP.

**A table.** The hero sits heads-up against the rival on the normal betting streets. The table
shows a **point target** and gives **3 hands** to reach it.

**Banking.** Only a **showdown win** banks points: the hero's word score is added to the table's
total. A split pot at showdown counts as a win. At a boss table the win must also keep the boss
rule (below). Held run-only picks can bank more, bank on other endings, or cost points (see
*Banking picks* and *Risk picks*).

| The hand ends | Chips | Banks |
| ------------- | ----- | ----- |
| Showdown, hero wins | Hero takes the pot | The hero's word score |
| Showdown, hero loses | Rival takes the pot | Nothing |
| The rival folds | Hero takes the pot | Nothing |
| The hero folds | Hero keeps what it had not bet | Nothing |

Every finished hand uses one of the table's hands.

**Clearing a table.** The table is cleared the moment its total reaches the target, even with
hands left. The run then moves to the draft before the next table.

**Chips.** Chips carry between the hands of one table. Both stacks refill to the starting stack
(1,000) at the start of every table. A rival that busts is refilled for the table's next hand.

**The run ends** when the hero's stack reaches 0, or when the table's last hand is used with the
total still below the target. The run records which, and at which table.

**Targets.** Tables 1, 2 and 3 have targets of **15**, **20** and **24**. Past table 3 each table
rises by 3 on the one before it, and the step grows by 3 every three tables, so the curve starts
gently and turns harsh: 27, 30, 33, then 39, 45, 51, then 60, 69, 78, then 90 and so on. The
numbers come from the probe (below).

**Boss tables.** Every third table (3, 6, 9 and so on) is a boss table. Regular tables seat the
stock rival.

- The rival at a boss table is one of the Story bosses (§46): it plays in that boss's style and
  the felt shows its tell.
- Which boss sits down is drawn evenly from a seed mixed from the run seed and the table, apart
  from every deal and draft, so the same run seed always meets the same bosses. The first boss
  table (table 3) never draws The Dealer; later boss tables may.
- A boss table carries a **boss rule**, stored in the run with the boss when the table starts, so
  it can be shown before the first hand. There is one rule:
  - **Both private tiles**: only showdown wins whose word uses **both** of the hero's private
    tiles bank points.
- A showdown win that breaks the boss rule still takes the pot and uses a hand; it banks nothing.
- The bosses differ mainly through chips, which is the difficulty range; every boss table uses
  the ordinary target.

**The run win.** Clearing table 3, the first boss table, wins the run. The player may continue
with the same state: **endless play**, table 4 and on, with targets on the endless curve and a
boss every third table, until the hero busts or runs out of hands.

**The button** alternates hand by hand within a table, the hero first.

**Seeds.** A run is created from a seed. Each hand is dealt from a seed mixed from the run seed,
the table and the hand, so the same run seed always deals the same hands.

**The draft.** A draft opens when a run starts, before table 1, and again every time a table is
cleared, before the next one. No hand is dealt and the run does not move to the next table while
a draft is open.

- A draft offers **3 different picks** from the pick pool, never one the loadout already holds. A
  pick offered and passed on may be offered again later.
- The player **takes one** of the three or **passes**. Either closes the draft.
- The offers are drawn evenly from a seed mixed from the run seed and the draft's number (0 for
  the opening draft, then the number of the table just cleared), apart from every hand's deal, so
  the same run seed and the same choices give the same offers, and drafting never changes a deal.
- The offers are stored in the run when the draft opens, so reopening a saved run shows the same
  three.

**The loadout.** The run holds up to **3 picks**, kept from table to table in the order taken.
With 3 held, taking a pick names the held one it replaces, which leaves the loadout.

**The pick pool.** Two kinds of pick:

- **Powers**: every power in the catalog (§44, §46). Held powers are what the hero's Power Draw
  offers each hand, and one may be used per hand, as in Story.
- **Run-only picks**: passive rules, always on while held. Their names and lines live in
  `RUN_PICKS` in `packages/contracts/src/powers.ts`: the banking picks and the risk picks below.

| Pick | Effect |
| ---- | ------ |
| Hooked | Once the flop is out, the rival can't fold. |
| Cash In | Chips the hero wins also bank as points, fold-outs too. |
| Insurance | A lost showdown still banks half the hero's word. |
| Stone | Once a hand, one private tile turns to stone: no letter, +10 to the hero's word. |
| Pocket Bonus | A showdown win using both private tiles banks +10. |
| Devil's Bet | Showdown wins bank triple; showdown losses cost 10 points. |
| Glass | One private tile counts triple; playing it may shatter the pick. |
| Blind River | The hero's river tile stays hidden and unplayable; showdown wins bank four times over. |

**Banking picks.** Values are config (`LONG_GAME_RULES.picks`).

| Pick | Effect | Value |
| ---- | ------ | ----- |
| Hooked | Once the flop is out, the rival cannot fold: its fold plays as a check, or as a call when there is a bet to meet (a short stack calls all in). Pre-flop it may fold. It changes the rival's play only, and banks nothing itself. | n/a |
| Cash In | The chips the hero's stack grew by on a hand also bank, one point per 10 chips, rounded down. Fold-out wins count; a hand that loses chips banks nothing from it. | 1 point per 10 chips |
| Insurance | A lost showdown banks part of the hero's word score. | half, rounded down |
| Stone | Once a hand, before confirming its word, the hero may turn one private tile to stone. A stone has no letter and cannot be played or targeted by a power; a valid word scores +10 on top. Stone changes the word score itself, so it also counts in the showdown and the pot. The next hand deals a fresh tile. | +10 |
| Pocket Bonus | A showdown win that banks and whose word uses both private tiles banks extra. | +10 |

A stone tile cannot be played, so a hero who uses Stone cannot use both private tiles that hand:
no Pocket Bonus, and no banking at a boss table.

**Risk picks.** Each trades a cost for a bigger bank. Values are config
(`LONG_GAME_RULES.picks`), set from the probe (below).

| Pick | Upside | Cost | Value |
| ---- | ------ | ---- | ----- |
| Devil's Bet | A showdown win that banks banks its word times 3. | A lost showdown takes 10 points off the table's total, never below 0. Fold-outs either way cost nothing. | ×3, −10 |
| Glass | Each hand one of the hero's private tiles is glass: its letter counts triple in the hero's word (a Double or Triple Letter on it becomes Triple Letter). Glass changes the word score itself, so it also counts in the showdown and the pot. | After a hand whose scored showdown word played the glass tile, the pick may shatter and leave the loadout. | ×3, 1 in 4 |
| Blind River | A showdown win that banks banks its word times 4. | The hero's river tile stays face down for the hero until the showdown and cannot be used in the hero's word. The rival sees and uses it as normal. | ×4 |

- Which private tile is glass is drawn evenly per hand, and the shatter is rolled per hand, each
  from its own seed mixed from the run seed and the hand, apart from the deal, so the same run
  seed gives the same glass tile and the same shatter. Glass belongs to the slot: a power that
  replaces the tile there (a swap, Pickpocket) makes the new tile the glass one, and a tile that
  leaves the hero is no longer glass.
- A shattered Glass leaves the loadout as the hand is recorded, before any draft, freeing its
  slot; a later draft may offer it again.
- Devil's Bet and Blind River stack: holding both, a banking win banks its word times 12.
- Devil's Bet and Blind River only change what banks; a rule-breaking win at a boss table is not
  multiplied, and is not a loss.

**The banking order.** When a hand is recorded, what banks is worked out in steps, and the steps
are kept so the app can show them:

1. **The word**: the word score of a showdown win that keeps the boss rule, without any stone or
   glass points; 0 for every other ending. At a boss table the boss rule is checked here first.
2. **Glass**: what the tripled glass letter added, when the word banked in step 1.
3. **The multipliers**: Devil's Bet and Blind River, in loadout order, each multiplying the word
   so far (Glass included) and showing what it added, when the word banked in step 1.
4. **Each other held pick that triggered**, in loadout order, with what it added. Stone adds its
   stone points and Pocket Bonus its bonus only when the word banked in step 1, so a
   rule-breaking win at a boss table banks neither; neither is multiplied. Cash In and Insurance
   apply whatever the boss rule. Devil's Bet adds its loss (−10) on a lost showdown. A pick that
   adds nothing is left out.
5. **The total**: the sum of the steps, added to the table's total, which never goes below 0.

Insurance halves the whole word score, stone and glass points included.

**Tuning.** `packages/game-rules/scripts/probe-long-game.ts` plays whole runs through this engine
for every loadout of up to 3 run-only picks (powers are not modelled), with a hero that bets like
the stock CPU and always finds its best-banking word, and reports each build's clear rate per
table, where its runs end and how many builds reach tables 6 and 9. The targets and pick values
above are set from it: with no pick the bot clears table 1 about 60% of the time (real players
less), most single picks lift it to 60–95% (Blind River, which costs the river, lowers it), and the endless curve ends even the strongest builds
around table 12. Rerun it after changing any number here.

**Discovered picks.** The run records every pick a draft has offered, once each, in the order
first offered.

**The save.** The run is plain data: the seed, the table, its target, the points banked, the hands
used, both stacks, the table's boss and boss rule (none at a regular table), the loadout, the open draft's offers, the picks offered so far, the status
(playing, drafting or ended), whether the run is won, and how it ended.

**On the device.** The app keeps the save on the device after every hand and every draft choice,
inside an envelope with a version number: a save written under another version is discarded,
never read. Reopening the mode offers to continue the saved run or start a new one (confirmed
while a run is in progress). A hand that was in progress when the app closed is dealt again from
the save, with the same tiles, and an open draft shows the same offers. A run that ends, or a won
run the player ends (from the verdict that wins it, or from the pause menu at any point after),
leaves no save and shows its results: the table reached, why it ended, the
run's best showdown word and its score, the final loadout, the seed, and any new best. The mode
also keeps, on the device: the furthest table reached, the best word and its score, the number of
run wins, and every pick any run has offered (the rest are shown as undiscovered). The same seed,
typed in on the entry, plays the same run.

**In the app.** The draft opens over the held table: the three offers with their names and lines,
the loadout, and the next table's number, target and hands, with the boss and its rule before a
boss table. Taking a pick at the cap first asks which held pick it replaces. At the table the
loadout sits under the rack (a tap shows a pick's line), and a boss table's rule stays shown for
the whole table. Held powers are the hero's Power Draw each hand, as in Story: one kept, one use.
The picks that act at the table are marked on the felt: the glass tile prints as Triple Letter,
Stone offers a choice of tile and then leaves it off the rack, Blind River keeps the river face
down until the payout, and Hooked is marked the moment it turns the rival's fold into a check or a
call. Each verdict shows the hand's banking steps as the engine recorded them (the word, then each
pick that triggered and what it added or took), the points banked and the new table total, and,
when the word banked nothing, why.
