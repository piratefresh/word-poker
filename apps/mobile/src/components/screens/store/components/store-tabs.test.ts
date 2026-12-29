import { fireEvent, render } from "@testing-library/react-native";
import { createElement } from "react";
import { Platform } from "react-native";

import { StoreTabs, tabForKey } from "./store-tabs";

test("arrows wrap between the tabs, Home and End go to the ends, and other keys are left alone", () => {
  expect(tabForKey("coins", "ArrowRight")).toBe("tiles");
  expect(tabForKey("tiles", "ArrowRight")).toBe("coins");
  expect(tabForKey("coins", "ArrowLeft")).toBe("tiles");
  expect(tabForKey("tiles", "Home")).toBe("coins");
  expect(tabForKey("coins", "End")).toBe("tiles");
  expect(tabForKey("coins", "Enter")).toBeNull();
});

test("Home shows keyboard focus even when a click already focused Coins", async () => {
  const os = jest.replaceProperty(Platform, "OS", "web");
  try {
    const onChange = jest.fn();
    const view = await render(createElement(StoreTabs, { tab: "coins", showIcons: true, onChange }));
    const coins = view.getByTestId("store-tab-coins");
    expect(coins.props["aria-controls"]).toBe("store-panel");
    expect(coins.props.tabIndex).toBe(0);
    expect(view.getByTestId("store-tab-tiles").props.tabIndex).toBe(-1);
    const face = view.getByText("COINS").parent;
    await fireEvent(coins, "focus", { target: { matches: () => false } });
    expect(face).not.toHaveStyle({ borderColor: "#ffffff" });
    await fireEvent(coins, "keyDown", { key: "Home", preventDefault: jest.fn() });
    expect(face).toHaveStyle({ borderColor: "#ffffff" });

    await fireEvent(coins, "keyDown", { key: "ArrowRight", preventDefault: jest.fn() });
    expect(onChange).toHaveBeenLastCalledWith("tiles");
    await fireEvent(coins, "blur");
    expect(face).not.toHaveStyle({ borderColor: "#ffffff" });
  } finally {
    os.restore();
  }
});
