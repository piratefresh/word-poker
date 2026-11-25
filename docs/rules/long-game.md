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
total. A split pot at showdown counts as a win.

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

**Targets.** Tables 1, 2 and 3 have targets of **20**, **25** and **30**. Past table 3 each table
rises by 4 on the one before it, and the step grows by 1 every three tables: 34, 38, 42, 47, 52,
57, 63 and so on.

**The run win.** Every third table is a boss table; its rival and boss rule are not built yet. Clearing
table 3, the first boss, wins the run. The player may continue with the same state: table 4 and
on, for as long as the build holds.

**The button** alternates hand by hand within a table, the hero first.

**Seeds.** A run is created from a seed. Each hand is dealt from a seed mixed from the run seed,
the table and the hand, so the same run seed always deals the same hands.

**The save.** The run is plain data: the seed, the table, its target, the points banked, the hands
used, both stacks, the loadout, the status (playing, drafting or ended), whether the run is won,
and how it ended.
