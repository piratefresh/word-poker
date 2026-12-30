import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CommunityStrip } from "./community-strip";

let mockReduced = false;
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual<Record<string, unknown>>("react-native-reanimated/mock"),
  useReducedMotion: () => mockReduced,
}));

const tile = { id: "E-1", letter: "E", points: 1, multiplier: "double-letter" } as const;

test("the enlarged reveal draws the letter at double resolution", async () => {
  mockReduced = false;
  const moving = await render(<CommunityStrip inTable tiles={[tile]} />);
  const letterSize = StyleSheet.flatten(moving.getByText("E", { includeHiddenElements: true }).props.style).fontSize;
  await moving.unmount();
  mockReduced = true;
  const still = await render(<CommunityStrip inTable tiles={[tile]} />);
  const normalSize = StyleSheet.flatten(still.getByText("E", { includeHiddenElements: true }).props.style).fontSize;
  expect(letterSize).toBe(normalSize * 2);
});

test("a landed community letter and its bonus have no residual perspective", async () => {
  mockReduced = true;
  const view = await render(<CommunityStrip inTable tiles={[tile]} />);
  for (const text of ["E", "2×"]) {
    const label = view.getByText(text, { includeHiddenElements: true });
    for (let node = label.parent; node; node = node.parent) {
      const style = StyleSheet.flatten(node.props.style);
      expect(style?.transform ?? []).not.toContainEqual({ perspective: expect.any(Number) });
    }
  }
});

test("aiming Spotlight highlights only eligible tiles without adding to their size", async () => {
  mockReduced = true;
  const plain = { id: "N-1", letter: "N", points: 2 };
  const pick = jest.fn();
  const view = await render(<CommunityStrip inTable tiles={[tile, plain]} onPick={pick} />);
  expect(view.queryByLabelText("Spotlight E")).toBeNull();
  const target = view.getByLabelText("Spotlight N");
  const style = StyleSheet.flatten(target.props.style);
  expect(style.borderWidth ?? 0).toBe(0);
  expect(style.outlineWidth).toBeGreaterThan(0);
  await fireEvent.press(target);
  expect(pick).toHaveBeenCalledWith(plain);
});
