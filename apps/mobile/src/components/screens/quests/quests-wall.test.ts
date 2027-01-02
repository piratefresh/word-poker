import { QUEST_CATALOG } from "@wordpoker/game-rules";

import { quadTransform, questsWall, WALL_LARGE, WALL_TVS } from "./quests-wall";
import frames from "./wall-frames.json";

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

test.each([[1138, 770], [1440, 900], [1440, 789], [1920, 1080], [3440, 1440]])("%i × %i keeps every TV and the streak in the window, in reading order", (width, height) => {
  const wall = questsWall({ width, height });
  if (!wall) throw new Error("Expected a wall");
  expect(16 * wall.scale).toBeGreaterThanOrEqual(14);
  const middles = wall.tvs.map(({ frame, screen }, index) => {
    const center = [frame.left + frame.width / 2, frame.top + frame.height / 2];
    const { width: w, height: h, transform } = screen;
    const corners = [[0, 0], [w, 0], [w, h], [0, h]];
    corners.forEach(([x, y], corner) => {
      const [dx, dy] = project(transform, x, y);
      const px = center[0] + dx;
      const py = center[1] + dy;
      const [artX, artY] = frames.tvs[index][corner];
      expect(px).toBeCloseTo(wall.art.left + artX * wall.art.width / frames.width, 2);
      expect(py).toBeCloseTo(wall.art.top + artY * wall.art.height / frames.height, 2);
      expect(px).toBeGreaterThan(0);
      expect(px).toBeLessThan(width);
      expect(py).toBeGreaterThan(0);
      expect(py).toBeLessThan(wall.streak.top);
    });
    return center;
  });
  for (const row of [middles.slice(0, WALL_LARGE), middles.slice(WALL_LARGE, 9), middles.slice(9)]) {
    expect(row.map(([x]) => x)).toEqual(row.map(([x]) => x).sort((a, b) => a - b));
  }
  expect(wall.streak.top + wall.streak.height).toBeLessThan(height);
  const right = wall.tvs[2].frame;
  const span = right.left + right.width - wall.tvs[0].frame.left;
  expect(span).toBeGreaterThan(Math.min(width * 0.9, height * 1.7));
});

test("a compositor that drops perspective still paints to every edge of the glass", () => {
  const wall = questsWall({ width: 1140, height: 770 });
  if (!wall) throw new Error("Expected the wall at the minimum height");
  for (const { screen } of wall.tvs) {
    const m = screen.transform.slice("matrix3d(".length, -1).split(",").map(Number);
    for (const x of [0, screen.width]) {
      for (const y of [0, screen.height]) {
        expect(m[3] * x + m[7] * y + m[15]).toBeGreaterThanOrEqual(1 - 0.00001);
      }
    }
  }
});

test.each([[390, 844], [844, 390], [1024, 768], [1280, 720], [1100, 1400], [1137, 770], [1138, 769]])("%i × %i is too small for the wall", (width, height) => {
  expect(questsWall({ width, height })).toBeUndefined();
});
