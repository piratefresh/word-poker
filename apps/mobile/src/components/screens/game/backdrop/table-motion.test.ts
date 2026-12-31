import { TableMotion, TOAST_SECONDS, type JugSound } from "./table-motion";

test("Regular can run just the fire through every street without a shake or jug cue", () => {
  const motion = new TableMotion();
  const play = jest.fn();
  for (const stage of ["preflop", "flop", "turn", "river", "final"] as const) {
    motion.sync("one", stage, false, false);
    const { hand, idle } = motion;
    motion.advance(1 / 15, play);
    expect(motion.idle).toBeGreaterThan(idle);
    expect(motion).toMatchObject({ hand, waitingForFlop: false, animating: false, win: 0 });
  }
  expect(play).not.toHaveBeenCalled();
});

test("the first drop waits for the flop, each sip lands at its own fill and the toast plays once", () => {
  const motion = new TableMotion();
  const sounds: JugSound[] = [];
  const step = (seconds: number) => motion.advance(seconds, (cue) => sounds.push(cue));
  motion.sync("one", "preflop", true, false);
  motion.sync("one", "flop", true, false);
  step(2);
  expect(motion.hand).toBe(0);
  expect(motion.animating).toBe(false);
  motion.waitingForFlop = false;
  step(0.44);
  expect(sounds).toEqual([]);
  step(0.02);
  expect(sounds).toEqual(["serve"]);
  step(1);
  expect(motion.hand).toBe(1.2);
  const idle = motion.idle;
  step(1);
  expect(motion.idle).toBeGreaterThan(idle);

  for (const [stage, rest] of [["turn", 3], ["river", 4.8], ["final", 6.6]] as const) {
    motion.sync("one", stage, true, false);
    step(0.6);
    // A new camera samples the current pose and the same hand keeps playing.
    const pose = motion.hand;
    motion.sync("one", stage, true, false);
    expect(motion.hand).toBe(pose);
    step(1.3);
    expect(motion.hand).toBe(rest);
    expect(motion.animating).toBe(false);
  }
  motion.sync("one", "payout", true, true);
  step(0.71);
  motion.sync("one", "payout", true, true);
  step(3);
  expect(motion.win).toBe(TOAST_SECONDS);
  expect(motion.animating).toBe(false);
  expect(sounds).toEqual(["serve", "sip1", "twoThirds", "sip2", "oneThird", "sip3", "empty", "toast"]);
  motion.sync("two", "preflop", true, false);
  expect(motion).toMatchObject({ hand: 0, win: 0, idle: 0, animating: false });
});

test("joining mid-hand, skipped streets, reconnection, reduced motion and losing seek silently", () => {
  const motion = new TableMotion();
  const play = jest.fn();
  motion.sync("one", "flop", true, false);
  expect(motion.hand).toBe(1.2);
  motion.sync("one", "river", true, false);
  expect(motion.hand).toBe(4.8);
  motion.sync("one", "final", true, false);
  motion.advance(0.2, play);
  motion.sync("one", "final", false, false);
  motion.sync("one", "final", true, false);
  motion.advance(3, play);
  expect(motion.hand).toBe(6.6);
  motion.sync("one", "payout", true, false);
  motion.advance(3, play);
  expect(motion.win).toBe(0);
  motion.sync("two", "preflop", false, false);
  motion.sync("two", "flop", false, false);
  expect(motion.hand).toBe(1.2);
  motion.sync("two", "payout", false, true);
  expect(motion.win).toBe(0.99);
  expect(play).not.toHaveBeenCalled();
});

test.each(["hologram-table", "winter-pop-up-book", "under-the-sofa"] as const)(
  "%s follows the authored hand beats without playing jug sounds",
  (skin) => {
    const motion = new TableMotion(skin);
    const play = jest.fn();
    motion.sync("one", "preflop", true, false);
    for (const [stage, frame] of [["flop", 39], ["turn", 78], ["river", 117], ["final", 117]] as const) {
      motion.sync("one", stage, true, false);
      motion.waitingForFlop = false;
      motion.advance(1, play);
      expect(motion.hand).toBeCloseTo((frame - 1) / 60);
      expect(motion.animating).toBe(false);
    }
    motion.sync("one", "payout", true, true);
    motion.advance(2, play);
    expect(motion.hand + motion.win).toBeCloseTo(218 / 60);
    expect(motion.animating).toBe(false);
    motion.sync("two", "preflop", false, false);
    expect(motion).toMatchObject({ hand: 0, win: 0, idle: 0 });
    expect(play).not.toHaveBeenCalled();
  },
);

test("Pirate Ship runs the tide before the flop and holds the open chest on a win", () => {
  const motion = new TableMotion("pirate-ship");
  const play = jest.fn();
  motion.sync("one", "preflop", true, false);
  motion.advance(0.5, play);
  expect(motion.idle).toBe(0.5);
  motion.sync("one", "payout", true, true);
  motion.advance(3, play);
  expect(motion.win).toBeCloseTo(34 / 24);
  expect(motion.animating).toBe(false);
  expect(play).not.toHaveBeenCalled();
});

test("Lily Pad Lounge swims through the flop, lotus win and next deal without restarting", () => {
  const motion = new TableMotion("lily-pad-lounge");
  const play = jest.fn();
  motion.sync("one", "preflop", true, false);
  motion.advance(1, play);
  motion.sync("one", "flop", true, false);
  motion.advance(1, play);
  expect(motion.idle).toBe(2);
  motion.sync("one", "payout", true, true);
  motion.advance(2, play);
  expect(motion.win).toBeCloseTo(1.7);
  motion.sync("two", "preflop", true, false);
  expect(motion).toMatchObject({ idle: 4, win: 0, animating: false });
  expect(play).not.toHaveBeenCalled();
});

test("Soup stays at its reading pose and skips straight to the rescue with reduced motion", () => {
  const motion = new TableMotion("soup-of-the-day");
  motion.sync("one", "preflop", false, false);
  expect(motion.hand).toBeCloseTo(116 / 60);
  motion.sync("one", "payout", false, true);
  expect(motion.hand + motion.win).toBeCloseTo(218 / 60);
  expect(motion.animating).toBe(false);
});

test("submitting early finishes the last sip before the winning toast", () => {
  const motion = new TableMotion();
  const play = jest.fn();
  motion.sync("one", "river", true, false);
  motion.sync("one", "final", true, false);
  motion.advance(0.2, play);
  motion.sync("one", "payout", true, true);
  motion.advance(1.7, play);
  expect(motion.win).toBe(0);
  motion.advance(TOAST_SECONDS, play);
  expect(play.mock.calls).toEqual([["sip3"], ["empty"], ["toast"]]);
});
