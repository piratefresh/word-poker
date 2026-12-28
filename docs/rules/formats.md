# Formats: Rooms, Tournaments & Cash Games

Part of the [Word Poker rules](../FINAL_RULES.md).

---

# 40. Room Variations

Rooms may vary the rules along the lines below. Each is a table setting, so the platform can
A/B test formats to find the most popular way to play.

| Setting | Options | Default |
| ------- | ------- | ------- |
| Word window | 30 seconds or 60 seconds | 60 seconds |
| Betting structure | No Limit, Pot Limit, Fixed Limit | No Limit |
| Choice-tile frequency | 0–1 or 2–3 per hand | 2–3 (§10) |
| Bonus structure | Variations on the Full Rack Bonus and multiplier chances (§7, §9) | The rules as written |
| Word submission on timeout | Confirm before the clock runs out, or auto-submit the draft | Confirm (§19) |
| Power-ups | Classic (no powers) or Wild (pick 1 of 3 every hand) | Classic ([Power-Ups](power-ups.md) §44) |

## Power-Up Deal Modes

The Power-ups setting is the room's deal mode ([Power-Ups](power-ups.md) §44). Classic and Wild
are the two a room can run today; the rest are planned:

| Deal mode | Behaviour | Status |
| --------- | --------- | ------ |
| Classic | No powers | Default |
| Wild | Every hand opens with a Power Draw: pick 1 of 3 | Available |
| Blind Draw | Every seat is given 1 random power every hand, with no choice | Planned |
| Sparse | A Power Draw on roughly 30% of hands, chosen by the hand's seed | Planned |
| Chaos | Pick 1 of 3 from a stronger, stranger pool that allows powers aimed at other seats | Planned |
| Custom | The host chooses the pool and how often a Power Draw runs | Planned |

Power-ups are opt-in: a new room is Classic unless its host picks otherwise.

## Betting Structures

- **No Limit**: a bet or raise may be any amount from the minimum (§22) up to the player's
  whole Table Stack.
- **Pot Limit**: a bet or raise may be at most the size of the pot after the player's call.
- **Fixed Limit**: bets and raises come in fixed amounts — one big blind pre-flop and on the
  flop, two big blinds on the turn and river — with at most four bets per betting round.

The room's settings are shown in the table browser and before joining.

---

# 41. Tournaments

## Types

| Type | Players | Length |
| ---- | ------: | ------ |
| Sit & Go (SNG) | 4–6 | 15–30 minutes |
| Multi-Table Tournament (MTT) | 50–500 | 1–3 hours |

## Buy-In Tiers

| Tier | Buy-in |
| ---- | -----: |
| Freeroll | $0 |
| Micro | $1–$5 |
| Low | $10–$50 |
| Mid | $100–$500 |
| High Roller | $1K+ |

The top of a tier is its Buy-In Cap (§2): the most a player can put into that tournament,
across re-entries and top-ups. To play for more, the player enters a higher tier.

## Knockout Sit & Go

A Knockout is a hosted table played as a tournament: one table of 4 seats, played until one
seat is left. It is scheduled, registered for and checked into like any hosted table. CPUs fill
every seat left empty at the start.

### Entry and chips

- Every player pays the same buy-in, in Coins. The buy-ins of the checked-in human players are
  the **prize pool**. Nothing else is added to it and nothing is taken from it.
- Every seat, human or CPU, starts on **1,000 tournament chips**, whatever the buy-in.
- Tournament chips are not Coins. They never return to a Wallet; only prizes do.
- One entry. There is no re-buy, top-up or re-entry (§27 does not apply), so the buy-in is the
  whole of the player's Buy-In Cap.

### Blinds

Blinds rise every **4 hands**, counted in hands dealt and not in minutes.

| Level | Hands | Blinds (SB / BB) |
| ----: | ----- | ---------------: |
| 1 | 1–4 | 10 / 20 |
| 2 | 5–8 | 25 / 50 |
| 3 | 9–12 | 50 / 100 |
| 4 | 13–16 | 100 / 200 |
| 5 | 17–20 | 200 / 400 |
| 6 and on | every 4 hands | double the level before |

Posting, the minimum bet and turn order are §5's. There is no ante. The starting stack, the
hands per level and the level table are table settings.

### Knockouts and places

- A seat whose stack is zero when a hand has paid out is knocked out. Its finishing place is
  the lowest place still open: the first seat out of four finishes 4th.
- Two or more seats knocked out on the same hand: the seat that started that hand with more
  chips places higher. Seats that started it level share those places.
- The game ends when one seat is left, or when the last human is knocked out. CPUs do not play
  on among themselves; the CPUs still in take the places above that human, by stack.
- When the game ends the table closes. There is no next hand.

### Prizes

- The host sets the split: 50 / 30 / 20 by default, with 70 / 30 and Winner takes all as
  presets, or custom percentages that add up to 100.
- CPUs never take a prize. Paid places are counted among the human players only, in finishing
  order.
- Fewer humans than paid places: the unclaimed shares are divided among the paid humans in
  proportion to their own shares. Two humans on 50 / 30 / 20 are paid 62.5% and 37.5%.
- Prizes are whole Coins. Each share is rounded down, and any Coin left over goes to the
  highest place.
- Seats that share places (above) add those places' prizes together and split them evenly,
  rounded down, with any Coin left over going to the seat earlier in seat order.
- A free-entry Knockout has no prize pool and no guaranteed prize.

#### Example

Buy-in: 500 Coins. Two humans and two CPUs check in. Split: 50 / 30 / 20.

- Prize pool: 2 × 500 = 1,000 Coins.
- Finishing order: CPU, human A, CPU, human B.
- Human A is the first human: 1,000 × 50 / 80 = 625 Coins.
- Human B is the second human: 1,000 × 30 / 80 = 375 Coins.

### Sitting out, disconnecting and leaving

Continuous Play's sit-out and idle rules (§5) and §29's removal do not apply to a Knockout.

- There is no Sit out next hand. Every seat still in is dealt into every hand and posts its
  blinds.
- A disconnected seat keeps its seat and its stack. Until the player returns it is dealt in,
  posts its blinds, folds as soon as action reaches it, and scores 0 in the word window. It is
  never removed for being away; the blinds knock it out.
- A player who reconnects plays on with the stack they have left.
- A player who leaves is knocked out at once, in the lowest place still open. Their chips
  leave play.
- If no human still in is connected when the next hand would be dealt, the game ends there.
  The seats still in, human and CPU, are placed by stack, largest first; seats with equal
  stacks share those places.

### XP, quests, VIP Points and rankings

- A Knockout with only one human earns no XP, no quest progress and no VIP Points. Their own
  buy-in comes back as the prize, so the game is free to play (STO-1325).
- A Knockout with two or more humans earns XP, quest progress and VIP Points as normal, once per
  hand, except betting points (§47.1): tournament chips are not Coins.
- No Knockout hand counts for rankings: every Knockout seats CPUs, and a hand with a CPU is
  unranked.
- A Knockout's hands are marked as Knockout hands in history. Once it ends, each player's
  finishing place and prize show on that session in their history, a player who left included.
- The rule is shown on the table's details before registering.

<!-- In code: game-rules table/knockout.ts (places, blinds, prizes, knockoutEarns); apps/server rooms/knockout-table.ts runs a hosted Knockout, and GameRoom pays prizes as cash-outs under each buy-in ref. -->

## Open Questions

- Whether tournament buy-ins are real money or Coins. The product spec prices them in dollars;
  a hosted Knockout is paid in Coins.
- Whether the blind schedule lands a Knockout in the 15–30 minutes above. It was sized on an
  untimed guess of 2 minutes a hand (STO-1326).
- How MTT tables are balanced and merged as players are knocked out.

---

# 42. Cash Games

## Stakes

Cash-game stakes are named by their blinds:

| Stakes | Blinds (SB / BB) |
| ------ | ---------------: |
| Micro | $0.25 / $0.50 |
| Low | $1 / $2 |
| Mid | $5 / $10 |
| High | $25 / $50 and up |

A cash-game table is a stake tier (§2): it has a buy-in range, its top is the Buy-In Cap,
and a player cannot bring more than the cap, even across re-buys and top-ups (§27).

## Open Questions

- Whether cash games are real money or Coins. The Coin tables of §2 are today's cash games.
- The buy-in range for each dollar stake. §2 derives blinds from the cap (1% / 2%), which
  puts the cap at 50 big blinds; the product spec does not give the ranges.

---

# 49. Hosted tables

A hosted table is an online cash game scheduled for one day and time (STO-1311).
Word Poker can host a public table. A signed-in player can host a public table or
share a private one by link, short code or friend invitation. The host sets the
name, local day and time, buy-in and Classic or Wild mode. The schedule stores the
instant in UTC. Each player sees it in their own time zone.

Every table has four seats. The blinds follow the usual 1% and 2% rule, dropping
fractions of a chip.

| Buy-in in Coins | Small blind | Big blind |
| ---: | ---: | ---: |
| 100 | 1 | 2 |
| 250 | 2 | 5 |
| 500 | 5 | 10 |
| 1,000 | 10 | 20 |
| 2,500 | 25 | 50 |

## Finding and reserving a seat

- **Upcoming** shows scheduled tables. **Live** shows open tables. **Mine** shows
  tables you host or hold a seat at. Private tables are visible to the host and
  registered players. Other players need the invitation code.
- **Host** and **Interested** are free. Neither reserves a seat. A host who wants
  to play registers on the same terms as everyone else.
- **Register** pays one buy-in from the Wallet and reserves a seat. The table holds
  that seat while payment is pending. A failed payment frees it.
- **Unregister** returns the full buy-in until ten minutes before the start. At
  exactly ten minutes, unregister closes and **Check in** opens. A late registration
  still needs check-in before the scheduled time.
- **Remind me** sends a mobile push when check-in opens, ten minutes before play.
  It is free, reserves no seat and leaves the interest count unchanged. It follows
  **Interested** or a paid seat until a player explicitly turns it on or off for
  that table. The choice lasts for that table, even if the player later registers
  or unregisters. The switch closes when check-in opens.
- When a table opens, registered players get a separate seat invitation or, if they
  missed check-in, a refund notice. The **Hosted tables** account setting controls
  both types of push. Direct friend invitations use **Table invites**. The web app
  can save a reminder for a phone signed in to the same account.

## Opening and play

At the scheduled time, each player who missed check-in loses their seat and gets a
full refund. With no check-ins the table is cancelled. Otherwise the server opens
one room. A checked-in player's payment becomes their Table Stack. Joining that
seat costs nothing more. Open seats go to CPU players, including when just one
person plays. The table uses the regular betting, word, payout and reconnect rules.

The current build allows 60 seconds for checked-in players to connect. It deals as
soon as they have all arrived. After that minute unused reservations are refunded
and the room deals with those present, or cancels if nobody arrived. This window
is provisional.

## CPU stakes under review (STO-1322)

The feature-flagged build gives each initial CPU one virtual buy-in. A CPU keeps
winnings, gets no refill and leaves when it busts. A new human buys in between
hands, taking an empty seat first or replacing a CPU. The room never adds another
CPU after the first deal and never deals a new hand to CPUs alone.

Players can win or lose Coins against CPUs. Mixed hands are unranked. Only humans
have Wallets and earn player rewards. When a human leaves, their remaining stack
returns to the Wallet against their original buy-in. CPU chips leave play when the
CPU leaves. Over a closed table, human cash-outs less human contributions should
equal the virtual starting chips less the chips removed with CPUs. Refunded entries
have zero net effect.

If the room fails to start, unused payments are returned. If the process disappears
after opening, recovery closes the room using the last recorded stacks. An unfinished
hand is void, so its committed chips are included in those stacks.

When only one player remains seated after a hand, the room waits one minute
for an opponent, then closes and pays out the remaining stack (§29).
As with ordinary online rooms, in-seat re-buys and top-ups are still pending
under [§27](table-lifecycle.md).
