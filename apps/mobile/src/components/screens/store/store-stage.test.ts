import { createStoreStage, type ClubView } from "./store-stage";

const cabinet = { x: 720, y: 403, across: 136, up: 136, wide: true, clearTop: 0, clearBottom: 900 };

test("only the first actual visit in a run can fall, even if interrupted or reopened from another control", () => {
  for (const start of [150, 9400]) {
    const stage = createStoreStage();
    const views: (ClubView | null)[] = [];
    const phases: string[] = [];
    stage.connect((view) => views.push(view));
    expect(views).toHaveLength(0);
    const leave = stage.open(cabinet, (phase) => phases.push(phase), start);
    expect(views.at(-1)?.startedAt).toBe(start);
    expect(phases.at(-1)).toBe("arriving");
    stage.skip();
    expect(views.at(-1)?.startedAt).toBeUndefined();
    expect(phases.at(-1)).toBe("still");
    views.at(-1)?.drawn();
    expect(phases.at(-1)).toBe("live");
    leave();
    expect(views.at(-1)).toBeNull();
    stage.open(cabinet, (phase) => phases.push(phase), start + 300);
    expect(views.at(-1)?.startedAt).toBeUndefined();
    expect(phases.filter((p) => p === "arriving")).toHaveLength(1);
  }
});

test("a replay holds the street for the entry fade, but a skip settles immediately", () => {
  const stage = createStoreStage();
  const frames: (ClubView | null)[] = [];
  stage.connect((view) => frames.push(view));
  const leave = stage.open(cabinet, jest.fn(), 20, 200);
  expect(frames[0]?.fadeUntil).toBe(0);
  stage.skip();
  expect(frames[1]?.fadeUntil).toBe(0);
  leave();
  stage.open(cabinet, jest.fn(), 800, 980);
  expect(frames.at(-1)?.fadeUntil).toBe(980);
});

test("a completed landing cannot be skipped a second time or acknowledged by a stale frame", () => {
  const stage = createStoreStage();
  const frames: (ClubView | null)[] = [];
  const show = jest.fn();
  stage.connect((view) => frames.push(view));
  const close = stage.open(cabinet, show, 42);
  const first = frames[0];
  first?.drawn();
  stage.skip();
  first?.drawn();
  expect(frames).toHaveLength(1);
  expect(show.mock.calls).toEqual([["arriving"], ["landed"]]);
  close();
  stage.open(cabinet, show, 2345);
  first?.drawn();
  expect(show).toHaveBeenLastCalledWith("still");
  expect(frames.at(-1)?.startedAt).toBeUndefined();
});

test("a reduced motion or unready first visit counts, even after a resize or reload of the model", () => {
  const stage = createStoreStage();
  const views: (ClubView | null)[] = [];
  const show = jest.fn();
  stage.open(undefined, show, 0)();
  stage.connect((view) => views.push(view));
  stage.open(cabinet, show, 300);
  expect(views.at(-1)?.startedAt).toBeUndefined();
  expect(show).not.toHaveBeenCalledWith("arriving");
});

test("a late club can replace the still on an open shop, but can never play the arrival", () => {
  const stage = createStoreStage();
  const phases: string[] = [];
  const close = stage.open(cabinet, (phase) => phases.push(phase), 20);
  const views: (ClubView | null)[] = [];
  const disconnect = stage.connect((view) => views.push(view));
  const first = views.at(-1);
  expect(first?.cabinet).toEqual(cabinet);
  expect(first?.startedAt).toBeUndefined();
  first?.drawn();
  expect(phases.at(-1)).toBe("live");
  disconnect();
  expect(phases.at(-1)).toBe("still");
  first?.drawn();
  expect(phases.at(-1)).toBe("still");
  expect(phases).not.toContain("arriving");
  close();
});
