import { render } from "@testing-library/react-native";

import { PinballResult } from "./pinball-result";
import { foldOutSnapshot, longWordSnapshot, splitSnapshot } from "./results-fixtures";
import type { ResultsSnapshot } from "./results-types";

function asHero(hand: ResultsSnapshot, seat: number) {
  return { ...hand, seats: hand.seats.map((player, i) => ({ ...player, isYou: i === seat })) };
}

test("the seven-letter score includes all tiles and the settled pot", async () => {
  const hand = asHero(longWordSnapshot, 0);
  const view = await render(<PinballResult size={206} snapshot={hand} reducedMotion />);
  expect(view.getByTestId("pinball-result")).toHaveAccessibleName(
    `WINNER, MARKETS, 27 POINTS, POT, $${hand.pot.toLocaleString()}`,
  );
  for (const letter of "MARKETS") {
    expect(view.getByText(letter, { includeHiddenElements: true })).toBeOnTheScreen();
  }
});

test("the title and score stay within the plate's fixed rows at large text sizes", async () => {
  const hand = asHero(longWordSnapshot, 0);
  const view = await render(<PinballResult size={230} snapshot={hand} reducedMotion />);
  for (const text of ["WINNER", "27 POINTS", "POT", `$${hand.pot.toLocaleString()}`]) {
    expect(view.getByText(text, { includeHiddenElements: true })).toHaveProp("maxFontSizeMultiplier", 1);
  }
});

test("a split shows the local winner's own word even when listed second", async () => {
  const hand = asHero(splitSnapshot, 1);
  const view = await render(<PinballResult size={230} snapshot={hand} reducedMotion />);
  expect(view.getByLabelText(/SPLIT POT, THICK, 17 POINTS EACH/)).toBeOnTheScreen();
});

test("a fold-out explains why the pot was won without showing a zero-point word", async () => {
  const hand = asHero(foldOutSnapshot, 0);
  const view = await render(<PinballResult size={230} snapshot={hand} reducedMotion />);
  expect(view.getByLabelText(/WINNER, EVERYONE ELSE FOLDED, POT/)).toBeOnTheScreen();
  expect(view.getByText("EVERYONE ELSE FOLDED")).toHaveProp("maxFontSizeMultiplier", 1);
  expect(view.queryByText(/POINTS/)).toBeNull();
});

test("a side-pot winner sees their own score and share, even in second place", async () => {
  const hand = asHero(longWordSnapshot, 1);
  const result = {
    ...hand,
    pots: [
      { label: "MAIN POT", amount: 30, to: "TO AURELIO" },
      { label: "SIDE POT", amount: 50, to: "TO YOU" },
    ],
    seats: hand.seats.map((p) => (p.isYou ? { ...p, takesPot: true, committed: 35, net: 15 } : p)),
  };
  const view = await render(<PinballResult size={230} snapshot={result} reducedMotion />);
  expect(view.getByTestId("pinball-result")).toHaveAccessibleName(
    "SIDE POT, ORGONE, 10 POINTS, YOUR SHARE, $50",
  );
});

test("winning every pot still shows one win with the entire pot", async () => {
  const hand = asHero(longWordSnapshot, 0);
  const result = {
    ...hand,
    pots: [
      { label: "MAIN POT", amount: 30, to: "TO YOU" },
      { label: "SIDE POT", amount: 50, to: "TO YOU" },
    ],
  };
  const view = await render(<PinballResult size={230} snapshot={result} reducedMotion />);
  expect(view.getByTestId("pinball-result")).toHaveAccessibleName(
    "WINNER, MARKETS, 27 POINTS, POT, $80",
  );
});
