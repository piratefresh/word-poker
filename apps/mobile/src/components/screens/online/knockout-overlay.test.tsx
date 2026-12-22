import type { KnockoutStanding } from "@wordpoker/contracts";
import { fireEvent, render } from "@testing-library/react-native";

import { KnockoutOverlay } from "./knockout-overlay";

const BASE: KnockoutStanding = {
  hand: 12, smallBlind: 50, bigBlind: 100, nextLevelAtHand: 17, pool: 750, earns: true, split: [50, 30, 20], over: false,
  places: [{ seat: 0, name: "Magnus", place: 3, prize: null }],
};

const OVER: KnockoutStanding = {
  ...BASE,
  over: true,
  places: [
    { seat: 2, name: "Bot Ada", place: 2, prize: null },
    { seat: 0, name: "Magnus", place: 3, prize: 150 },
    { seat: 1, name: "Bea", place: 1, prize: 375 },
    { seat: 3, name: "Cal", place: 4, prize: 0 },
  ],
};

test("a knocked-out viewer sees their place and can keep watching or leave", async () => {
  const onLeave = jest.fn();
  const view = await render(<KnockoutOverlay standing={BASE} heroSeat={0} covered={false} onLeave={onLeave} />);
  expect(view.getByText("You finished 3rd. Prizes are paid when the game ends.")).toBeTruthy();

  await fireEvent.press(view.getByTestId("knockout-leave"));
  expect(onLeave).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByTestId("knockout-watch"));
  expect(view.queryByTestId("knockout-out")).toBeNull();
});

test("the final results list every seat by place, with Coins for humans and none for CPUs", async () => {
  const onLeave = jest.fn();
  const view = await render(<KnockoutOverlay standing={OVER} heroSeat={0} covered={false} onLeave={onLeave} />);
  expect(view.getByText("You finished 3rd. You won 150 Coins.")).toBeTruthy();

  const rows = view.getAllByLabelText(/^\d+(st|nd|rd|th), /);
  expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
    "1st, Bea, 375 Coins", "2nd, Bot Ada", "3rd, You, 150 Coins", "4th, Cal, no prize",
  ]);
  expect(view.getByText("375 Coins")).toBeTruthy();
  expect(view.getByText("—")).toBeTruthy();

  await fireEvent.press(view.getByTestId("knockout-leave"));
  expect(onLeave).toHaveBeenCalledTimes(1);
});

test("while the hand's results cover the felt, the outcome card waits", async () => {
  const view = await render(<KnockoutOverlay standing={BASE} heroSeat={0} covered onLeave={() => {}} />);
  expect(view.queryByTestId("knockout-out")).toBeNull();
});

test("a seat still in confirms before leaving, and can stay", async () => {
  const onLeave = jest.fn();
  const onStay = jest.fn();
  const view = await render(
    <KnockoutOverlay standing={BASE} heroSeat={0} covered={false} confirmingLeave onLeave={onLeave} onStay={onStay} />,
  );
  expect(view.getByText("LEAVE THE KNOCKOUT?")).toBeTruthy();
  await fireEvent.press(view.getByTestId("knockout-stay"));
  expect(onStay).toHaveBeenCalledTimes(1);
  await fireEvent.press(view.getByTestId("knockout-leave"));
  expect(onLeave).toHaveBeenCalledTimes(1);
});
