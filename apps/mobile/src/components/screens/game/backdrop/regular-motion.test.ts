import { JugMotion, TOAST_SECONDS, type JugSound } from "./regular-motion";

test("the first drop waits for the flop, each sip lands at its own fill and the toast plays once", () => {
  const motion = new JugMotion();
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
  const motion = new JugMotion();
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

test("submitting early finishes the last sip before the winning toast", () => {
  const motion = new JugMotion();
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
