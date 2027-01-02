import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { ResetPasswordScreen } from "./password-reset-screen";

const mockReset = jest.fn();
let mockParams: Record<string, string> = {};

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => true }));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: { resetPassword: (...args: unknown[]) => mockReset(...args) },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { token: "t1" };
});

async function submit(password: string, confirm: string) {
  await render(<ResetPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText("New password"), password);
  await fireEvent.changeText(screen.getByLabelText("Confirm password"), confirm);
  await fireEvent.press(screen.getByText("SAVE PASSWORD"));
}

it.each([
  ["no token", {}],
  ["a refused token", { error: "INVALID_TOKEN" }],
  ["a token with an error", { token: "t1", error: "INVALID_TOKEN" }],
])("offers another link for %s", async (_, params) => {
  mockParams = params as Record<string, string>;
  await render(<ResetPasswordScreen />);
  expect(screen.getByText("That link is spent.")).toBeTruthy();

  await fireEvent.press(screen.getByText("REQUEST ANOTHER"));
  expect(router.replace).toHaveBeenCalledWith("/forgot-password");
});

it.each([
  ["nothing", "", "", "Create a password."],
  ["two different passwords", "wordpoker1", "wordpoker2", "Those two passwords do not match."],
])("refuses %s before asking the server", async (_, password, confirm, message) => {
  await submit(password, confirm);
  expect(screen.getByText(message)).toBeTruthy();
  expect(mockReset).not.toHaveBeenCalled();
});

it("saves the new password with the link's token, then leads to sign-in", async () => {
  mockReset.mockResolvedValue({ error: null });
  await submit("wordpoker1", "wordpoker1");

  expect(mockReset).toHaveBeenCalledWith({ newPassword: "wordpoker1", token: "t1" });
  expect(await screen.findByText("Password updated.")).toBeTruthy();
  await fireEvent.press(screen.getByText("SIGN IN"));
  expect(router.replace).toHaveBeenCalledWith("/sign-in");
});

it("shows the listening bouncer and keeps each password hidden until revealed", async () => {
  await render(<ResetPasswordScreen />);
  expect(screen.getByRole("header", { name: "Pick a new password." })).toBeTruthy();
  expect(screen.getByText("Whisper it. I won't tell anyone.")).toBeTruthy();
  expect(screen.getByLabelText("New password").props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getAllByLabelText("Show password")[0]);
  expect(screen.getByLabelText("New password").props.secureTextEntry).toBe(false);
  expect(screen.getByLabelText("Confirm password").props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByRole("link", { name: "CANCEL" }));
  expect(router.replace).toHaveBeenCalledWith("/sign-in");
});

it("offers a fresh link when a token expires between opening and saving", async () => {
  mockReset.mockResolvedValue({ error: { code: "INVALID_TOKEN" } });
  await submit("wordpoker1", "wordpoker1");
  expect(await screen.findByText("That link is spent.")).toBeTruthy();
  expect(screen.queryByLabelText("New password")).toBeNull();
});

it("shows the server's reason, or that it could not be reached", async () => {
  mockReset.mockResolvedValueOnce({ error: { message: "Invalid token" } }).mockRejectedValueOnce(new Error("offline"));
  await submit("wordpoker1", "wordpoker1");
  expect(await screen.findByText("Invalid token")).toBeTruthy();

  await fireEvent.press(screen.getByText("SAVE PASSWORD"));
  expect(await screen.findByText("Could not reach the server — check your connection and try again.")).toBeTruthy();
});
