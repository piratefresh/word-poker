import { createRng } from "@wordpoker/game-rules";

import { CAUGHT, CONTACT, DOWN, LAND, RELEASE, SLOT, SoloClock, UP, type Gesture } from "./solo-clock";

function sample(kind: Gesture, at: number) {
  const clock = new SoloClock(createRng(1425));
  clock.kind = kind;
  clock.time = clock.idle = at;
  return clock;
}

function advance(clock: SoloClock, seconds: number, hz = 60) {
  for (let i = 0; i < Math.round(seconds * hz); i++) clock.advance(1 / hz);
}

test("120 picks have complete groups, bounded rests and no immediate repeats", () => {
  const random = createRng(1421);
  const openings = new Set(Array.from({ length: 40 }, () => new SoloClock(random).kind));
  expect([...openings].sort()).toEqual(["lamp", "visor"]);
  const clock = new SoloClock(random);
  let previous: Gesture | undefined;
  const lengths = new Set<number>();
  for (let i = 0; i < 40; i++) {
    const group: Gesture[] = [];
    for (let j = 0; j < 3; j++) {
      group.push(clock.kind);
      expect(clock.kind).not.toBe(previous);
      previous = clock.kind;
      expect(clock.length - SLOT).toBeGreaterThanOrEqual(1);
      expect(clock.length - SLOT).toBeLessThanOrEqual(3.7);
      lengths.add(clock.length);
      // Advance actual frames through the catch and include a partial frame at the boundary.
      const remaining = clock.length - clock.idle;
      for (let n = 0; n < Math.floor(remaining * 30); n++) clock.advance(1 / 30);
      expect(clock.kind).toBe(previous);
      clock.advance(clock.length - clock.idle + 0.002);
      expect(clock.idle).toBeCloseTo(0.002, 8);
    }
    expect(group.sort()).toEqual(["flip", "lamp", "visor"]);
  }
  expect(lengths.size).toBeGreaterThan(100);
});

test.each([
  ["visor", 1.9],
  ["visor", 2.47],
  ["lamp", 2.39],
  ["flip", 1.64],
  ["lamp", 5.43],
] as const)("Offline and Back keep the %s at %s seconds continuous", (kind, at) => {
  const c = sample(kind, at);
  const length = c.length;
  c.sit(true);
  c.sit(true);
  expect(c.idle).toBe(at);
  expect(c.startDeal()).toBe(false);
  c.advance(1 / 60);
  expect(c.seat).toBeGreaterThan(0);
  expect(c.idle).toBeGreaterThan(at);
  expect(c.unwind).toBeLessThan(0.005);
  advance(c, 0.5);
  const { seat, bring, idle } = c;
  c.sit(false);
  c.sit(false);
  expect(c).toMatchObject({ seat, bring, idle, kind, length });
  expect(c.phase).toBe("returning");
  advance(c, 1.85);
  expect(c.phase).toBe("menu");
  expect(c.deal).toBe(-1);
  expect(c.startDeal()).toBe(false);
  expect(c.idle).toBeLessThan(2);
});

test("the uninterrupted flip carries fractional frames through the catch", () => {
  const clock = sample("flip", CAUGHT - 0.003);
  clock.advance(1 / 30);
  expect(clock.idle).toBeCloseTo(CAUGHT - 0.003 + 1 / 30, 10);
});

test.each([0.9, 1.17, UP - 0.00001])("cancelling at %s never releases the tile", (at) => {
  const c = sample("flip", at);
  c.sit(true);
  for (let i = 0; i < 120; i++) {
    c.advance(1 / 60);
    expect(c.idle).toBeLessThan(UP);
  }
  expect(c.phase).toBe("seated");
});

test.each([30, 60, 120])("the chair moves through the catch at %i Hz before the chest moves", (hz) => {
  for (const at of [UP, 1.64, DOWN, CAUGHT - 0.001]) {
    const c = sample("flip", at);
    c.sit(true);
    do {
      c.advance(1 / hz);
      expect(c.bring).toBe(0);
      expect(c.seat).toBeGreaterThan(0);
    } while (c.catching);
    expect(c.idle).toBe(CAUGHT);
    advance(c, 2, hz);
    expect(c.phase).toBe("seated");
    c.sit(false);
    advance(c, 2, hz);
    expect(c.phase).toBe("menu");
  }
});

test("Back during flight leaves the catch running, including immediately after release", () => {
  const c = sample("flip", UP);
  c.sit(true);
  advance(c, 0.1);
  c.sit(false);
  advance(c, 0.4);
  expect(c.phase).toBe("menu");
  expect(c.catching).toBe(true);
  expect(c.bring).toBe(0);
  expect(c.idle).toBeCloseTo(UP + 0.5);
  c.sit(true);
  advance(c, 0.4);
  expect(c.bring).toBe(0);
  advance(c, 1.9);
  expect(c.phase).toBe("seated");
});

test("one flick, contact and landing per deal, even with repeated taps", () => {
  const c = sample("visor", 2.35);
  c.sit(true);
  advance(c, 2);
  expect(c.startDeal()).toBe(true);
  const beats: number[] = [];
  for (let i = 0; i < 155; i++) {
    const before = c.deal;
    c.sit(false);
    c.advance(1 / 60);
    expect(c.startDeal()).toBe(false);
    for (const marker of [RELEASE, CONTACT, LAND])
      if (before < marker && c.deal >= marker) beats.push(marker);
  }
  expect(beats).toEqual([0.5, 0.725, 2.3]);
  expect(c.phase).toBe("landed");
});

test("reduced motion or renderer loss resolves the current direction and cancels the idle", () => {
  const c = sample("flip", 1.5);
  c.sit(true);
  advance(c, 0.1);
  c.settle();
  expect(c.phase).toBe("seated");
  expect(c.catching).toBe(false);
  c.sit(false);
  advance(c, 0.2);
  c.settle();
  expect(c.phase).toBe("menu");
  expect(c.idle).toBe(0);
  c.sit(true);
  c.settle();
  c.startDeal();
  c.settle();
  expect(c.phase).toBe("landed");
});
