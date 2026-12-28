# Balances, Buy-Ins & Joining

Part of the [Word Poker rules](../FINAL_RULES.md).

---

# 1. Player Balance System

Word Poker uses two separate balances:

## Wallet Balance

The player's permanent account balance.

Wallet Coins are used to:

- Join tables
- Re-buy or top up, within the table's Buy-In Cap (§2, §27)
- Receive remaining chips when leaving a table

Wallet Coins cannot be used directly for bets during a game.

Wallet Coins are also earned by inviting: when a friend signs up through your invite link and verifies their email, they receive 500 Coins and you receive 1,000 (up to 20 friends). Amounts live in `packages/contracts/src/coins.ts`.

## Table Stack

The chips currently available to the player at a specific table.

All bets, calls, raises, blinds, and all-ins must come from the player's Table Stack.

The Table Stack is created when the player pays their buy-in.

### Example

Wallet before joining: 185,000 Coins
Buy-in chosen: 50,000 Coins

After joining:

- Wallet Balance: 135,000 Coins
- Table Stack: 50,000 Coins

Wallet Balance and Table Stack must always be stored separately.

---

# 2. Table Buy-Ins

Every table belongs to a **stake tier**. A tier sets:

- A **buy-in range**: the smallest and largest amount a player may bring when joining
- The **Buy-In Cap**: the top of that range
- The table's **blinds** (§5), derived from the Buy-In Cap

## The Buy-In Cap

The Buy-In Cap is the most Wallet Coins a player may move onto one table in a table session:
the first buy-in, every re-buy, and every top-up (§27) count toward it together.

- A player cannot bring more than the cap, even across re-buys or top-ups.
- To play with more, the player moves up to a higher stake tier.
- Leaving and rejoining the same table does not reset the cap. It resets when the table
  session ends (§29, Table Closing).
- The cap limits Coins brought in, not chips won. A Table Stack may grow beyond the cap from
  pots won (§24).

The cap keeps a player with a large Wallet from buying more betting power than the tier
allows.

## Stake Tiers

The default tiers. Every number is a table setting, so balance testing changes the
configuration and not the code.

| Tier | Buy-in range | Buy-In Cap | Blinds (SB / BB) |
| ---- | -----------: | ---------: | ---------------: |
| Beginner | 200 – 500 | 500 | 5 / 10 |
| Intermediate | 2,000 – 5,000 | 5,000 | 50 / 100 |
| High Stakes | 20,000 – 50,000 | 50,000 | 500 / 1,000 |

The range's floor is 20 big blinds, so no one sits down too short to play a hand. The
tournament and cash-game tiers of the product spec are [Formats](formats.md) §41–§42.

Maximum players at every tier: 4.

---

# 3. Table Browser

Each table card displays:

- Table Name
- Stake tier
- Buy-in range
- Blinds
- Current Player Count
- Maximum Player Count
- Join button

## Example

**High Stakes**

Buy-In: 20,000 – 50,000 Coins
Blinds: 500 / 1,000
Players: 4/4

[ JOIN ]

## Join Button Rules

The Join button is disabled when:

- The table is full
- The player's Wallet Balance is below the bottom of the buy-in range
- The player's remaining Buy-In Cap for that table is below the bottom of the range
- The player is already seated at the table
- The table is temporarily unavailable

---

# 4. Joining a Table

Pressing Join opens a confirmation modal.

The modal displays:

- Table Name
- Wallet Balance
- A buy-in amount control (slider with an exact-value field) over the buy-in range
- Wallet Balance after joining
- Confirm and Join button
- Cancel button

The amount control starts at the most the player may bring: the lowest of the Buy-In Cap
still available to them and their Wallet Balance.

## Example

**Join High Stakes?**

Wallet Balance: 185,000 Coins
Buy-In: [ 50,000 ] (20,000 – 50,000)
Remaining Wallet Balance: 135,000 Coins

[ CONFIRM & JOIN ]
[ CANCEL ]

## Joining Rules

- The chosen buy-in must lie inside the table's buy-in range.
- The chosen buy-in cannot exceed the player's Wallet Balance or their remaining Buy-In Cap.
- The exact chosen amount is deducted from the Wallet.
- The same amount becomes the player's Table Stack.
- The player cannot move more Wallet Coins onto the table except by §27's re-buy and top-up.
- A seat becomes occupied only after the transaction succeeds.

The Wallet deduction and Table Stack creation must happen as one transaction. The system must not deduct Coins unless the player successfully joins the table.

---

# 5. Players and Table Setup

Each table supports:

- Minimum recommended players: 4
- Maximum players: 4
- One house-controlled dealer
- Buy-ins inside the tier's range, up to the Buy-In Cap
- A small blind and a big blind (below)
- No ante

The house dealer manages:

- Tile distribution
- Community tile reveals
- Blinds
- Player turn order
- Pots
- Showdowns
- Tie-breaker draws
- Round transitions

The dealer does not participate as a player.

## Starting the Game (Ready Check)

A seated player sees the table itself straight away, not a holding screen: the seats that
have sat down, around an empty felt. Where the betting controls will be, the player has one
control: **I'M READY** (tapping again takes it back, **NOT READY**).

- Each seat's nameplate shows **READY** once that player has said so.
- The first hand is dealt when **every** seated player who will be dealt in is ready and at
  least **2** are. The table does not wait to fill its seat cap.
- One seat that is not ready holds the first deal. So does a seat that has disconnected.
- A seat sitting out, or with no chips, is not asked.

The ready check is asked once, before the first hand. After that the table deals on its own
(Continuous Play, below). If the table goes back to waiting because fewer than two seats can be
dealt in, the players still seated stay ready, and the next deal waits only on the newcomer.

## Continuous Play

There is no stopping point between hands. Players stay seated and the next hand deals on its own.
Leaving takes a tap; staying does not.

- **Auto-deal:** when a hand pays out, its results show for **4 seconds**, then a **3-second**
  countdown (**NEXT HAND IN 3 … 2 … 1**) runs, then the next hand is dealt to every seat still
  seated. Online, the hand deals sooner if every seat has put its results away (the results'
  primary, which reads the countdown). Offline, the clock starts when the results screen is
  shown, so a win celebration that waits for its Continue is not cut short.
- **Sit out next hand:** a player may toggle **SIT OUT NEXT HAND** at any time. The seat keeps
  its place and its Table Stack, but is not dealt into the next hand: no blind, no tiles, no
  turn, no word. **I'M BACK** deals it in again from the next hand.
- **Idle players:** a seat whose betting clock runs out on **2** turns in a row (§15) is sat out
  of the next hand automatically, connected or not. A betting action of its own resets the count.
- **Removal:** a seat that has sat out **3** hands in a row is removed from the table before the
  next deal instead of sitting out a fourth (§28: its Table Stack goes back to its Wallet). It is
  told why.
- **Out of chips:** a seat whose Table Stack is empty once its hand is over cannot cover the next
  one. An all-in seat's stack is empty too, but it is live in the pot and is not out of chips. The
  seat is not removed; it sits out, and is offered coins (the Coin Store) if its Wallet cannot
  cover the table's buy-in. It counts as sitting out, so the removal above still applies.
- **Joining between hands:** a player may sit down while a paid-out hand's results show; they are
  dealt into the next hand.
- **Fewer than two:** if fewer than two seats can be dealt in, the table goes back to waiting.
- A changed lineup (a seat joined or left) starts a fresh run of hands for the hand history; the
  dealer button moves on from where it was.

The four numbers are named constants in `packages/game-rules` (`RESULTS_HOLD_MS`,
`NEXT_HAND_COUNTDOWN_MS`, `IDLE_TIMEOUTS_TO_SIT_OUT`, `SAT_OUT_HANDS_TO_REMOVE`). Continuous play
is the offline and online tables'; the tutorial and story hands keep their own pacing.

## Blinds

Every hand opens with two forced bets, posted before any tile is dealt:

- **Small Blind**: 1% of the table's Buy-In Cap
- **Big Blind**: 2% of the table's Buy-In Cap

The offline table, which has no tiers, plays 10 / 20 whatever its starting stack. Every seat
starts on the stack the player picks in the offline tray — 500, 1,000, 2,500 or 5,000 practice
chips, 1,000 by default — and New game deals the same stack again (ADR 0002's session; the
blinds are ADR 0004's). By default every hand deals every seat that stack again, so no seat ever
busts; the tray's KEEP CHIPS carries each seat's stack from hand to hand instead, and a seat that
runs out sits the rest of the session out.

- The small blind is posted by the first seat clockwise from the dealer button, the big blind
  by the next.
- **Heads-up** (two seats dealt in): the dealer button posts the small blind and the other
  seat the big blind.
- A seat whose Table Stack is smaller than its blind posts all of it and is all in (§22).
- Blinds are live bets: they count as the seat's Committed This Round on the first betting
  round, and the big blind is that round's opening Current Bet (§23).
- The big blind is also the table's **minimum bet** (§22).
- A seat that sits down mid-session is dealt in on the next hand wherever the blinds fall;
  there are no missed-blind or dead-blind rules.

## Dealer Button and Turn Order

A dealer-position marker rotates clockwise after each completed hand. The blinds move with it.

- First betting round: the first active seat clockwise from the big blind acts first, and the
  big blind acts last (§15). Heads-up, the dealer button (the small blind) acts first.
- Later betting rounds: the first remaining active seat clockwise from the dealer button acts
  first.

---

# 45. Account XP, Levels & Level-Up Coins

Progress for simply playing. A player's account holds two quest-adjacent numbers — total **XP**
and the **level** that XP is filling — alongside the Wallet (§1), which pays every level-up.

## Earning XP

Every settled hand the player reports pays XP, once per hand:

| Source | XP |
| ------ | -- |
| Playing the hand | 10 |
| Winning it | +15 |
| Word points | +1 per point of the hero's confirmed word score |

A fold-out win (no reveal) earns the 10 and the 15 but no word points. Hands earn in every
mode — offline, online, tutorial — and there is no daily cap: a claim's word score is the
number the client reports, capped by the wire validator so it cannot move XP dishonestly.

## Levels

Levels are read off the cumulative curve `100 × (level − 1)^1.5`, so every threshold is a
whole number: level 2 costs 100 XP, level 3 costs 283 in total, level 4 costs 520, level 5
800. A hand whose XP crosses several thresholds lands the player on the highest one, and each
level in between counts as reached. The player's current level shows how far into it they are
(`intoLevel` / `toNext`) on the XP bar.

## Level-Up Rewards

Each level the player *reaches* pays coins into the Wallet:

- Level 2 pays 100; every level pays `50 × level`.
- Every 5th level (5, 10, 15 …) pays double: `100 × level`.

Each level pays exactly once, ever, through the Wallet's reward-once index (`level-<n>`) — a
retried report, a replayed hand, or a server crash and heal can open that row only once. If a
crash lands between the XP commit and the wallet call, the next read of the quest state pays
any missed level before showing it.

The starting numbers in this section are the launch tuning; rebalancing is a change to the
table above and `packages/game-rules/src/xp.ts` together.
