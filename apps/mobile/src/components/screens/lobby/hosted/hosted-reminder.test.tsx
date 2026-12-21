import { fireEvent, render } from "@testing-library/react-native";
import { Linking } from "react-native";

import { usePushDevice } from "@/lib/friends/use-push-registration";
import { HostedReminder } from "./hosted-reminder";

jest.mock("@/lib/friends/use-push-registration", () => ({ usePushDevice: jest.fn() }));
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: jest.fn() }));

afterEach(() => jest.restoreAllMocks());

test("a player can switch the check-in reminder without paying or double tapping while it saves", async () => {
  jest.mocked(usePushDevice).mockReturnValue("ready");
  const onChange = jest.fn();
  const view = await render(<HostedReminder table={{ reminder: false, pushStatus: "enabled" }} busy={false} onChange={onChange} />);
  const control = () => view.getByRole("switch", { name: "Remind me 10 minutes before play" });
  expect(control().props.accessibilityState.checked).toBe(false);
  await fireEvent.press(control());
  expect(onChange).toHaveBeenCalledTimes(1);
  await view.rerender(<HostedReminder table={{ reminder: true, pushStatus: "enabled" }} busy onChange={onChange} />);
  expect(view.getByText("Reminder set")).toBeTruthy();
  expect(control().props.accessibilityState.checked).toBe(true);
  await fireEvent.press(control());
  expect(onChange).toHaveBeenCalledTimes(1);
});

test("a blocked phone gets a system link, and a muted account gets the account setting instead", async () => {
  jest.mocked(usePushDevice).mockReturnValue("denied");
  const open = jest.spyOn(Linking, "openSettings").mockResolvedValue();
  const view = await render(<HostedReminder table={{ reminder: true, pushStatus: "enabled" }} busy={false} onChange={jest.fn()} />);
  expect(view.queryByText("Reminder set")).toBeNull();
  await fireEvent.press(view.getByTestId("hosted-reminder-settings"));
  expect(open).toHaveBeenCalledTimes(1);
  await view.rerender(<HostedReminder table={{ reminder: true, pushStatus: "muted" }} busy={false} onChange={jest.fn()} />);
  expect(view.getByText(/Turn on Hosted tables/)).toBeTruthy();
  expect(view.queryByTestId("hosted-reminder-settings")).toBeNull();
});

test("saving from web explains how to connect a phone when the account has no device", async () => {
  jest.mocked(usePushDevice).mockReturnValue("web");
  const view = await render(<HostedReminder table={{ reminder: true, pushStatus: "no-device" }} busy={false} onChange={jest.fn()} />);
  expect(view.getByText("Reminder saved")).toBeTruthy();
  expect(view.getByText(/Open Word Poker on your phone/)).toBeTruthy();
  expect(view.queryByTestId("hosted-reminder-settings")).toBeNull();
});
