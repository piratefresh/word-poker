import { render } from "@testing-library/react-native";

import { Pot } from "./pot";

test("a Knockout's blinds line names the hand its next level starts (§41)", async () => {
  const view = await render(<Pot amount={150} blinds={{ smallBlind: 25, bigBlind: 50, nextLevelAtHand: 9 }} />);
  expect(view.getByTestId("felt-blinds")).toHaveTextContent("BLINDS 25 / 50 · UP AT HAND 9");
});
