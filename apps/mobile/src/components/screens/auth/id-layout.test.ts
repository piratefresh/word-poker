import { idLayout, type DoorPose } from "./id-layout";

const edges = { top: 0, bottom: 0, left: 0, right: 0 };
const poses: DoorPose[] = ["forgot", "listen", "check", "in", "stop"];

it.each([
  [320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800], [1920, 1080],
])("fits the ID on a %i × %i screen at normal text size", (width, height) => {
  for (const pose of poses) {
    const card = idLayout(width, height, edges, 0, pose);
    expect(card.left).toBeGreaterThan(0);
    expect(card.left + card.column).toBeLessThan(width);
    if (card.sideways) {
      expect(card.left).toBeGreaterThanOrEqual(width / 2);
      expect(card.cardHeight).toBeLessThan(height);
    } else {
      expect(card.cardTop).toBeGreaterThan(card.top + card.titleSize + card.lineSize);
      expect(card.cardTop + card.cardHeight).toBeLessThan(height);
    }
  }
});

it("keeps the code card next to the number pad, even with a short keyboard or a safe inset", () => {
  const safe = { ...edges, top: 54, bottom: 34 };
  for (const keypad of [216, 290, 337]) {
    const card = idLayout(390, 844, safe, keypad, "check");
    expect(card.top).toBeGreaterThanOrEqual(safe.top);
    expect(card.cardTop + card.cardHeight).toBe(844 - keypad - 16);
  }
});

it("keeps a phone in portrait when the on-screen keyboard shortens its browser viewport", () => {
  const card = idLayout(390, 348, edges, 0, "check");
  expect(card.wide).toBe(false);
  expect(card.cardTop + card.cardHeight).toBeLessThan(348);
});

it("leaves space for the notch and the home indicator on a sideways phone", () => {
  const card = idLayout(844, 390, { ...edges, left: 44, right: 44, bottom: 21 }, 0, "listen");
  expect(card.sideways).toBe(true);
  expect(card.left).toBeGreaterThanOrEqual(422);
  expect(card.left + card.column).toBeLessThan(800);
  expect(card.bottom).toBeGreaterThanOrEqual(21);
});
