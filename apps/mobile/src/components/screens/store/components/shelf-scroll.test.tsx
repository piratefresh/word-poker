import { fireEvent, render } from "@testing-library/react-native";
import { createRef } from "react";
import { ScrollView, Text } from "react-native";

import { ShelfScroll } from "./shelf-scroll";

const kept = (y = 0) => ({ get: () => y, set: (next: number) => { y = next; } });

test("the arrow follows the last frame of a fling and the shelf's new bounds", async () => {
  const view = await render(<ShelfScroll offset={kept()} ref={createRef()}><Text>Coins</Text></ShelfScroll>);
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

test("a remounted shelf returns to where it was, once both heights are known", async () => {
  const offset = kept(180);
  const ref = createRef<ScrollView>();
  const view = await render(<ShelfScroll offset={offset} ref={ref}><Text>Coins</Text></ShelfScroll>);
  // The mocked ScrollView shares one `scrollTo` between tests.
  const scrollTo = jest.spyOn(ref.current!, "scrollTo").mockClear();
  const shelf = view.getByTestId("store-shelf");
  await fireEvent(shelf, "layout", { nativeEvent: { layout: { height: 220, width: 300 } } });
  expect(offset.get()).toBe(180);
  await fireEvent(shelf, "contentSizeChange", 300, 360);
  // The wider shelf is shorter, so the end of the list is as far as it goes.
  expect(scrollTo).toHaveBeenCalledWith({ y: 140, animated: false });
  await fireEvent(shelf, "contentSizeChange", 300, 500);
  expect(scrollTo.mock.calls).toEqual([[{ y: 140, animated: false }]]);
});
