import { FOUR_PLAYER_FLOP_FIXTURE as flop } from "../game-fixtures";

import { pinballMotion, SHOT, wagerPose } from "./pinball-motion";

const hero = flop.players[0]!;
const payout = {
  ...flop,
  phase: "payout" as const,
  id: "settled",
  players: [{ ...hero, status: "winner" as const }],
};

test("the cabinet settles between streets and never replays a street after waking", () => {
  const clock = pinballMotion();
  clock.sync(flop, { moving: true });
  expect(clock.step(80)).toBe(false);
  expect(clock.pose.hand).toBe(0.4);
  const turn = { ...flop, id: "turn", phase: "turn" as const };
  clock.sync(turn, { moving: true });
  expect(clock.step(80)).toBe(true);
  expect(clock.pose.hand).toBeLessThan(0.5);
  for (let i = 0; i < 30; i++) clock.step(1 / 60);
  expect(clock.pose.hand).toBe(0.8);
  clock.sync(turn, { moving: false });
  expect(clock.step(1 / 60)).toBe(false);
  clock.sync(turn, { moving: true });
  expect(clock.step(1 / 60)).toBe(false);
  expect(clock.pose.hand).toBe(0.8);
});

test("check or bet once per confirmed action, never on a pending action or a bot turn", () => {
  const clock = pinballMotion();
  clock.sync(flop, { moving: true });
  const bet = { ...flop, players: [{ ...hero, status: "bet" as const, stack: 900 }] };
  clock.sync(bet, { moving: true });
  expect(clock.step(0.02)).toBe(false);
  clock.sync({ ...bet, id: "confirmed" }, { moving: true });
  expect(clock.step(0.02)).toBe(true);
  expect(clock.pose.bet).toBe(0.02);
  expect(clock.pose.flick).toBe(0);
  for (let i = 0; i < 40; i++) clock.step(0.02);
  clock.sync({ ...bet, id: "bot" }, { moving: true });
  expect(clock.step(0.02)).toBe(false);
  clock.sync(flop, { moving: true });
  clock.sync({ ...flop, id: "check", players: [{ ...hero, status: "check" }] }, { moving: true });
  clock.step(0.02);
  expect(clock.pose.kick).toBe(0.02);
});

test("a tap can't stack, interrupt a wager or compete with a win", () => {
  const clock = pinballMotion();
  clock.sync(flop, { moving: true });
  expect(clock.tap("flick")).toBe(true);
  expect(clock.tap("flick")).toBe(false);
  clock.step(0.01);
  expect(clock.tap("flick")).toBe(false);
  clock.sync(flop, { moving: true, wager: "raise" });
  expect(clock.pose.layout).toBe(1);
  clock.sync(flop, { moving: true, wager: "clear" });
  expect(clock.pose.hideRight).toBe(true);
  expect(clock.tap("bump")).toBe(false);
  clock.sync(flop, { moving: true, wager: "rest" });
  expect(clock.pose.hideRight).toBe(false);
  expect(clock.tap("kick")).toBe(false);
  expect(clock.step(0.02)).toBe(false);
  clock.sync(flop, { moving: true });
  clock.tap("orbit");
  clock.tap("bump");
  clock.step(0.01);
  clock.sync(payout, { moving: true, celebratingWin: true });
  expect(clock.tap("kick")).toBe(false);
  expect(clock.step(0.01)).toBe(true);
  expect(clock.pose).toMatchObject({ win: 0, orbit: 0, bump: 0, flick: 0, layout: 0 });
});

test.each([
  ["call", 960, "flick", []],
  ["bet", 900, "bet", ["bumper"]],
  ["raise", 900, "raise", ["bumper"]],
  ["all-in", 0, "allIn", ["flipper", "bumper", "bumper", "bumper"]],
] as const)(
  "a confirmed %s plays its own stroke and only its own contacts",
  (status, stack, key, cues) => {
    const sound = jest.fn();
    const clock = pinballMotion(sound);
    const confirmed = { ...flop, id: "next", players: [{ ...hero, status, stack }] };
    clock.sync(flop, { moving: true });
    clock.tap("flick");
    clock.step(0.01);
    sound.mockClear();
    clock.sync(confirmed, { moving: true });
    expect(clock.tap("flick")).toBe(false);
    clock.step(0.01);
    expect(clock.pose[key]).toBeCloseTo(0.01);
    expect(sound).not.toHaveBeenCalled();
    const lanes = ["flick", "bet", "raise", "allIn", "win"] as const;
    for (let f = 0; f < 58; f++) {
      expect(lanes.every((k) => k === key || clock.pose[k] === 0)).toBe(true);
      clock.sync(confirmed, { moving: true });
      clock.step(0.044);
    }
    expect(clock.step(0.05)).toBe(false);
    expect(clock.pose[key]).toBe(0);
    expect(sound.mock.calls.map(([name]) => name)).toEqual(cues);
    expect(clock.tap("flick")).toBe(true);
  },
);

test("each pop bumper can flash independently, then stops drawing", () => {
  const sound = jest.fn();
  const clock = pinballMotion(sound);
  clock.sync(flop, { moving: true });
  for (const key of ["solar", "ice"] as const) {
    expect(clock.tap(key)).toBe(true);
    expect(clock.tap(key)).toBe(false);
    expect(clock.step(0.02)).toBe(true);
    expect(clock.pose[key]).toBe(0.02);
  }
  for (let i = 0; i < 9; i++) clock.step(0.045);
  expect(clock.step(0.02)).toBe(false);
  expect(clock.pose).toMatchObject({ solar: 0, ice: 0, allIn: 0, win: 0 });
  expect(sound.mock.calls).toEqual([
    ["bumper", 0.34],
    ["bumper", 0.34],
  ]);
});

test("tapping the ball runs one orbit and the wager panel can cut it short", () => {
  const sound = jest.fn();
  const clock = pinballMotion(sound);
  clock.sync(flop, { moving: true });
  expect(clock.tap("allIn")).toBe(true);
  expect(clock.tap("ice")).toBe(false);
  for (let f = 0; f < 12; f++) clock.step(0.05);
  expect(clock.pose.allIn).toBeCloseTo(0.6);
  expect(clock.tap("allIn")).toBe(false);
  clock.sync(flop, { moving: true, wager: "raise" });
  expect(clock.tap("solar")).toBe(false);
  expect(clock.pose).toMatchObject({ allIn: 0, win: 0 });
  clock.sync(flop, { moving: true });
  expect(clock.step(2)).toBe(false);
  expect(sound.mock.calls).toEqual([
    ["flipper", 0.26],
    ["bumper", 0.26],
  ]);
});

test("a street-closing call keeps the short flick while the new street advances", () => {
  const clock = pinballMotion();
  clock.sync(flop, { moving: true });
  clock.sync(
    { ...flop, id: "turn", phase: "turn", players: [{ ...hero, status: "waiting", stack: 960 }] },
    { moving: true },
  );
  clock.step(0.03);
  expect(clock.pose.flick).toBe(0.03);
  expect(clock.pose.hand).toBeCloseTo(0.43);
});

test("canceling a wager and folding both leave the ball at rest", () => {
  const sound = jest.fn();
  const clock = pinballMotion(sound);
  clock.sync(flop, { moving: true });
  clock.sync(flop, { moving: true, wager: "raise" });
  clock.sync(flop, { moving: true });
  expect(clock.step(0.04)).toBe(false);
  clock.sync({ ...flop, id: "fold", players: [{ ...hero, status: "fold" }] }, { moving: true });
  expect(clock.step(0.04)).toBe(false);
  expect(sound).not.toHaveBeenCalled();
});

test("interruption clears an all-in before contact and does not light the jackpot", () => {
  const sound = jest.fn();
  for (const reason of ["reduced", "next", "word", "slider", "loss"]) {
    const clock = pinballMotion(sound);
    clock.sync(flop, { moving: true });
    const shove = {
      ...flop,
      id: "in",
      players: [{ ...hero, status: "all-in" as const, stack: 0 }],
    };
    clock.sync(shove, { moving: true });
    clock.step(0.04);
    expect(clock.pose.allIn).toBeGreaterThan(0);
    expect(clock.tap("bump")).toBe(false);
    if (reason === "reduced") clock.sync(shove, { moving: false });
    if (reason === "next") clock.sync({ ...flop, handId: "other" }, { moving: true });
    if (reason === "word")
      clock.sync({ ...shove, wordSubmission: { status: "drafting" } }, { moving: true });
    if (reason === "loss") clock.sync(payout, { moving: true, celebratingWin: false });
    if (reason === "slider") clock.sync(shove, { moving: true, wager: "raise" });
    expect(clock.step(1)).toBe(false);
    expect(clock.pose).toMatchObject({ allIn: 0, win: 0, flick: 0, kick: 0 });
  }
  expect(sound).not.toHaveBeenCalled();
});

test("the right side yields to the measured slider, including the amount label", () => {
  expect(wagerPose(390, 844, 0, 0, 267, 405)).toBe("raise");
  expect(wagerPose(844, 390, 0, 0, 721, 49)).toBe("raise");
  expect(wagerPose(1024, 768, 0, 0, 901, 394)).toBe("rest");
  expect(wagerPose(667, 375, 0, 0, 544, 49)).toBe("clear");
  expect(wagerPose(390, 844, 47, 34, 267, 390)).toBe("clear");
});

test("one shot for a local win, one pass of the lights, then reset on the next hand", () => {
  const shot = jest.fn();
  const clock = pinballMotion(shot);
  clock.sync(flop, { moving: true });
  clock.sync(payout, { moving: true, celebratingWin: true });
  expect(clock.step(1)).toBe(true);
  expect(shot).not.toHaveBeenCalled();
  expect(clock.step(0.2)).toBe(true);
  expect(clock.pose.win).toBe(1 / 60);
  for (let i = 0; i < 90; i++) {
    clock.sync(payout, { moving: true, celebratingWin: true });
    clock.step(1 / 60);
  }
  expect(clock.pose.win).toBe(SHOT);
  expect(shot).toHaveBeenCalledTimes(1);
  expect(clock.step(0.02)).toBe(false);
  clock.sync({ ...flop, handId: "next", phase: "preflop" }, { moving: true });
  expect(clock.pose).toMatchObject({ hand: 0, win: 0 });
  clock.sync(
    { ...payout, handId: "next", players: [{ ...hero, status: "fold" }] },
    { moving: true },
  );
  expect(clock.pose.win).toBe(0);
  expect(clock.step(0.02)).toBe(false);
});

test("the settled celebration can launch for a side pot without a first-place badge", () => {
  const clock = pinballMotion();
  clock.sync(flop, { moving: true });
  const sidePot = { ...payout, players: flop.players };
  clock.sync(sidePot, { moving: true, celebratingWin: true });
  clock.step(0.02);
  expect(clock.step(0.02)).toBe(true);
  expect(clock.pose.win).toBeGreaterThan(0);
});

test("a reduced, interrupted or already finished win goes directly to the lit still", () => {
  const shot = jest.fn();
  const clock = pinballMotion(shot);
  clock.sync(flop, { moving: false });
  expect(clock.tap("orbit")).toBe(false);
  clock.sync(payout, { moving: false, celebratingWin: true });
  expect(clock.pose).toMatchObject({ win: SHOT, hand: 0 });
  clock.sync(payout, { moving: true, celebratingWin: true });
  expect(clock.step(0.02)).toBe(false);
  const remounted = pinballMotion(shot);
  remounted.sync(payout, { moving: true, celebratingWin: true });
  expect(remounted.step(0.02)).toBe(false);
  expect(remounted.pose.win).toBe(SHOT);
  expect(shot).not.toHaveBeenCalled();
});

test("Continue or reduced motion during the opening frame cancels the queued shot", () => {
  for (const continuing of [true, false]) {
    const shot = jest.fn();
    const clock = pinballMotion(shot);
    clock.sync(flop, { moving: true });
    clock.sync(payout, { moving: true, celebratingWin: true });
    clock.step(0.016);
    clock.sync(payout, { moving: continuing, celebratingWin: !continuing });
    expect(clock.step(0.016)).toBe(false);
    expect(clock.pose.win).toBe(continuing ? 0 : SHOT);
    expect(shot).not.toHaveBeenCalled();
  }
});
