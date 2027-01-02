import { QUEST_CATALOG } from "@wordpoker/game-rules";

import { quadTransform, questsWall, WALL_LARGE, WALL_TVS } from "./quests-wall";

/** Where a `matrix3d` puts a point of its box. */
function project(transform: string, x: number, y: number): [number, number] {
  const m = transform.slice("matrix3d(".length, -1).split(",").map(Number);
  const w = m[3] * x + m[7] * y + m[15];
  return [(m[0] * x + m[4] * y + m[12]) / w, (m[1] * x + m[5] * y + m[13]) / w];
}

test("lays a box onto four corners, in perspective", () => {
  const corners = [[10, 20], [210, 50], [205, 160], [12, 190]] as const;
  const transform = quadTransform(180, 120, corners);
  const box = [[0, 0], [180, 0], [180, 120], [0, 120]] as const;
  box.forEach(([x, y], index) => {
    const [px, py] = project(transform, x, y);
    expect(px).toBeCloseTo(corners[index][0], 2);
    expect(py).toBeCloseTo(corners[index][1], 2);
  });
});

test("the painted wall has a screen for every quest", () => {
  expect(WALL_TVS).toBe(QUEST_CATALOG.length);
});

test.each([[1440, 900], [1440, 789], [1920, 1080], [3440, 1440]])("%i × %i keeps every TV and the streak in the window, in reading order", (width, height) => {
  const wall = questsWall({ width, height });
  if (!wall) throw new Error("Expected a wall");
  expect(16 * wall.scale).toBeGreaterThanOrEqual(14);
  const middles = wall.tvs.map((tv) => {
    for (const [x, y] of [[0, 0], [tv.width, tv.height]]) {
      const [px, py] = project(tv.transform, x, y);
      expect(px).toBeGreaterThan(0);
      expect(px).toBeLessThan(width);
      expect(py).toBeGreaterThan(0);
      expect(py).toBeLessThan(wall.streak.top);
    }
    return project(tv.transform, tv.width / 2, tv.height / 2);
  });
  for (const row of [middles.slice(0, WALL_LARGE), middles.slice(WALL_LARGE, 9), middles.slice(9)]) {
    expect(row.map(([x]) => x)).toEqual(row.map(([x]) => x).sort((a, b) => a - b));
  }
  expect(wall.streak.top + wall.streak.height).toBeLessThan(height);
  // The room reaches past both edges, so no window shows bare colour.
  expect(wall.art.left).toBeLessThanOrEqual(0);
  expect(wall.art.top).toBeLessThanOrEqual(0);
});

test.each([[390, 844], [844, 390], [1024, 768], [1280, 720], [1100, 1400]])("%i × %i is too small for the wall", (width, height) => {
  expect(questsWall({ width, height })).toBeUndefined();
});
