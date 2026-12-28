import { fireEvent, render, waitFor } from "@testing-library/react-native";

import { scheduleTable } from "@/features/online/hosted/hosted-client";
import { HostForm } from "./host-form";

jest.mock("@/features/online/hosted/hosted-client", () => ({ scheduleTable: jest.fn(async () => "table-1") }));
// The day/time pickers are native @expo/ui views; the default start (tomorrow 20:00) is all a submit needs.
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: () => ({ coins: 1000 }) }));
jest.mock("./schedule-field", () => ({ ScheduleField: () => null }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const selected = (view: Awaited<ReturnType<typeof render>>, testID: string) =>
  view.getByTestId(testID).props.accessibilityState?.selected;
const scheduleDisabled = (view: Awaited<ReturnType<typeof render>>) =>
  view.getByTestId("hosted-schedule").props.accessibilityState?.disabled;

test("Format defaults to Cash table with no prize split", async () => {
  const view = await render(<HostForm back={() => {}} scheduled={() => {}} />);
  expect(selected(view, "hosted-cash")).toBe(true);
  expect(selected(view, "hosted-knockout")).toBe(false);
  expect(view.queryByTestId("hosted-split-50-30-20")).toBeNull();
});

test("a Knockout offers the split presets with 50/30/20 picked and states its rules", async () => {
  const view = await render(<HostForm back={() => {}} scheduled={() => {}} />);
  await fireEvent.press(view.getByTestId("hosted-knockout"));
  for (const preset of ["winner-takes-all", "70-30", "50-30-20", "custom"]) view.getByTestId(`hosted-split-${preset}`);
  expect(selected(view, "hosted-split-50-30-20")).toBe(true);
  expect(view.getByText(/No re-buys\. The buy-ins make the prize pool\. CPUs never take a prize\./)).toBeTruthy();
});

test("a custom split that misses 100% blocks scheduling until it adds up, then sends the Knockout", async () => {
  const scheduled = jest.fn();
  const view = await render(<HostForm back={() => {}} scheduled={scheduled} />);
  await fireEvent.changeText(view.getByTestId("hosted-name"), "Friday Word Night");
  await fireEvent.press(view.getByTestId("hosted-knockout"));
  await fireEvent.press(view.getByTestId("hosted-split-custom"));

  await fireEvent.changeText(view.getByTestId("hosted-share-1"), "30");
  expect(view.getByTestId("hosted-split-error").props.children).toMatch(/adds up to 80%/);
  expect(scheduleDisabled(view)).toBe(true);
  await fireEvent.press(view.getByTestId("hosted-schedule"));
  expect(scheduleTable).not.toHaveBeenCalled();

  await fireEvent.changeText(view.getByTestId("hosted-share-1"), "50");
  expect(view.queryByTestId("hosted-split-error")).toBeNull();
  expect(scheduleDisabled(view)).toBe(false);
  await fireEvent.press(view.getByTestId("hosted-schedule"));

  await waitFor(() => expect(scheduled).toHaveBeenCalledWith("table-1"));
  expect(scheduleTable).toHaveBeenCalledWith(expect.objectContaining({
    name: "Friday Word Night", format: "knockout", split: [50, 30, 20],
  }));
});
