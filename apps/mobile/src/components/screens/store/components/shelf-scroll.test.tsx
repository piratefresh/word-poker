import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";

import { ShelfScroll } from "./shelf-scroll";

test("the arrow follows the last frame of a fling and the shelf's new bounds", async () => {
  const view = await render(<ShelfScroll><Text>Coins</Text></ShelfScroll>);
  const shelf = view.getByTestId("store-shelf");
  const more = () => view.queryByTestId("store-more");
  const scroll = (y: number) => fireEvent.scroll(shelf, {
    nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 300, height: 500 }, layoutMeasurement: { width: 300, height: 220 } },
  });

  await scroll(250);
  expect(more()).toBeOnTheScreen();
  // Android can discard the final event when the throttle exceeds a frame.
  expect(shelf.props.scrollEventThrottle).toBeLessThanOrEqual(16);
  await scroll(280);
  expect(more()).toBeNull();

  // When a shorter list fits, the platform clamps its offset back to zero.
  await fireEvent(shelf, "contentSizeChange", 300, 200);
  await fireEvent(shelf, "contentSizeChange", 300, 360);
  expect(more()).toBeOnTheScreen();
  await fireEvent(shelf, "layout", { nativeEvent: { layout: { height: 360, width: 300 } } });
  expect(more()).toBeNull();
});
