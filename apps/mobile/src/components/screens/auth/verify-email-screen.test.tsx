import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import { takeDestination } from "@/lib/navigation/pending-destination";

import { VerifyEmailScreen } from "./verify-email-screen";

const mockSend = jest.fn();
const mockVerify = jest.fn();
const mockRefetch = jest.fn();
let mockParams: Record<string, string> = {};
let mockUser: { email: string; emailVerified: boolean } | null = null;

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => true }));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: mockUser ? { user: { ...mockUser, name: "Ada" } } : null, refetch: mockRefetch }),
    sendVerificationEmail: (...args: unknown[]) => mockSend(...args),
    emailOtp: { verifyEmail: (...args: unknown[]) => mockVerify(...args) },
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockVerify.mockReset();
  takeDestination();
  mockParams = {};
  mockUser = { email: "ada@example.com", emailVerified: false };
  mockSend.mockResolvedValue({ error: null });
});

describe("after sign-up", () => {
  it("names the address, and PLAY NOW goes on to the warm-up once", async () => {
    mockParams = { next: "warm-up" };
    await render(<VerifyEmailScreen />);

    expect(screen.getByRole("header", { name: "Check your email." })).toBeTruthy();
    expect(screen.getByText("Read me the six numbers.")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(screen.getByText("ada@example.com")).toBeTruthy();

    await fireEvent.press(screen.getByText("PLAY NOW"));
    expect(router.replace).toHaveBeenLastCalledWith("/warm-up");
    await fireEvent.press(screen.getByText("PLAY NOW"));
    expect(router.replace).toHaveBeenLastCalledWith("/");
  });

  it("keeps the warm-up for a player whose link reopened the screen", async () => {
    mockParams = { next: "warm-up" };
    const first = await render(<VerifyEmailScreen />);
    await first.unmount();

    mockParams = { result: "verified" };
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("PLAY NOW"));

    expect(router.replace).toHaveBeenLastCalledWith("/warm-up");
  });

  it("clears the old digits, blocks a double tap, and allows a later resend", async () => {
    jest.useFakeTimers();
    try {
      await render(<VerifyEmailScreen />);
      const input = screen.getByLabelText("Six-digit verification code");
      await fireEvent.changeText(input, "407");
      await fireEvent.press(screen.getByText("SEND IT AGAIN"));
      expect(input).toHaveProp("value", "");
      await fireEvent.press(screen.getByText("SENT"));
      expect(mockSend).toHaveBeenCalledTimes(1);
      await act(async () => { jest.advanceTimersByTime(20_000); });
      await fireEvent.press(screen.getByText("SEND IT AGAIN"));
      expect(mockSend).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each(["012 345", "407012-345"])("submits the full pasted code %s including a leading zero", async (paste) => {
    mockVerify.mockResolvedValue({ data: { status: true }, error: null });
    await render(<VerifyEmailScreen />);
    const input = screen.getByLabelText("Six-digit verification code");
    expect(input.props).toMatchObject({ autoComplete: "one-time-code", textContentType: "oneTimeCode", keyboardType: "number-pad" });
    await fireEvent.changeText(input, "407");
    expect(mockVerify).not.toHaveBeenCalled();
    await fireEvent.changeText(input, paste);
    expect(mockVerify).toHaveBeenCalledTimes(1);
    expect(mockVerify).toHaveBeenCalledWith({ email: "ada@example.com", otp: "012345" });
    expect(await screen.findByText("You're in.")).toBeTruthy();
    expect(screen.getByText("VERIFIED")).toBeTruthy();
  });

  it("only sends one request while checking and never stamps an unconfirmed ID", async () => {
    const result = Promise.withResolvers<{ data: null; error: { status: number } }>();
    mockVerify.mockReturnValue(result.promise);
    await render(<VerifyEmailScreen />);
    const input = screen.getByLabelText("Six-digit verification code");
    await fireEvent.changeText(input, "123456");
    expect(input).toHaveProp("accessibilityState", expect.objectContaining({ busy: true }));
    await fireEvent.changeText(input, "654321");
    await fireEvent.press(screen.getByText("CHECKING…"));
    expect(mockVerify).toHaveBeenCalledTimes(1);
    expect(mockSend).not.toHaveBeenCalled();
    await act(async () => { result.resolve({ data: null, error: { status: 500 } }); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't check that code. Try again.");
    expect(screen.queryByText("VERIFIED")).toBeNull();
  });

  it("keeps the scene mounted and stamps once when the session catches up with the accepted code", async () => {
    mockVerify.mockResolvedValue({ data: { status: true }, error: null });
    const view = await render(<VerifyEmailScreen />);
    const card = screen.getByTestId("player-id");
    await fireEvent.changeText(screen.getByLabelText("Six-digit verification code"), "407129");
    const stamp = await screen.findByText("VERIFIED");
    expect(screen.getByTestId("player-id")).toBe(card);

    mockUser = { email: "ada@example.com", emailVerified: true };
    await view.rerender(<VerifyEmailScreen />);
    expect(screen.getByText("VERIFIED")).toBe(stamp);
    expect(screen.getByTestId("player-id")).toBe(card);
  });

  it("offers a fresh code for an expired one without blocking play", async () => {
    mockVerify.mockResolvedValue({ error: { code: "OTP_EXPIRED" } });
    await render(<VerifyEmailScreen />);
    const card = screen.getByTestId("player-id");
    await fireEvent.changeText(screen.getByLabelText("Six-digit verification code"), "123456");
    expect(await screen.findByText("That code's expired.")).toBeTruthy();
    expect(screen.getByText("Not a problem. I'll send a fresh one.")).toBeTruthy();
    expect(screen.getByText("EXPIRED")).toBeTruthy();
    expect(screen.getByTestId("player-id")).toBe(card);
    expect(screen.getByText("5,000 coins waiting")).toBeTruthy();
    expect(screen.getByText("PLAY NOW, VERIFY LATER")).toBeTruthy();
    await fireEvent.press(screen.getByText("SEND A NEW CODE"));
    expect(await screen.findByLabelText("Six-digit verification code")).toHaveProp("value", "");
    expect(screen.getByTestId("player-id")).toBe(card);
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@example.com" }));
  });

  it("checks on digit six, keeps the card for a wrong code and clears the error on the next digit", async () => {
    mockVerify.mockResolvedValue({ error: { code: "INVALID_OTP", status: 400 } });
    await render(<VerifyEmailScreen />);
    const input = screen.getByLabelText("Six-digit verification code");
    for (const partial of ["0", "04", "04x", "045", "0456", "04567"]) {
      await fireEvent.changeText(input, partial);
    }
    expect(mockVerify).not.toHaveBeenCalled();
    await fireEvent.changeText(input, "045678");
    expect(mockVerify).toHaveBeenCalledTimes(1);
    expect(mockVerify).toHaveBeenCalledWith({ email: "ada@example.com", otp: "045678" });
    expect(await screen.findByRole("alert")).toHaveTextContent("That code doesn't match. Try again.");
    expect(screen.getByLabelText("Six-digit verification code")).toBe(input);
    expect(input).toHaveProp("value", "");
    expect(screen.queryByText("EXPIRED")).toBeNull();
    await fireEvent.changeText(input, "1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows too many tries separately and can still play the warm-up", async () => {
    mockParams = { next: "warm-up" };
    mockVerify.mockResolvedValue({ error: { code: "TOO_MANY_ATTEMPTS", status: 403 } });
    await render(<VerifyEmailScreen />);
    await fireEvent.changeText(screen.getByLabelText("Six-digit verification code"), "123456");
    expect(await screen.findByRole("header", { name: "Too many tries." })).toBeTruthy();
    expect(screen.getByText("SEND A NEW CODE")).toBeTruthy();
    expect(screen.queryByLabelText("Six-digit verification code")).toBeNull();
    await fireEvent.press(screen.getByText("PLAY NOW, VERIFY LATER"));
    expect(router.replace).toHaveBeenCalledWith("/warm-up");
  });

  it.each([
    ["limited", "Too many requests. Wait a minute and try again."],
    ["offline", "You're offline. Check your connection and try again."],
  ])("keeps the code screen when verification or resend is %s", async (failure, message) => {
    for (const call of [mockVerify, mockSend]) {
      if (failure === "limited") call.mockResolvedValueOnce({ error: { status: 429 } });
      else call.mockRejectedValueOnce(new TypeError("fetch failed"));
    }
    await render(<VerifyEmailScreen />);
    const input = screen.getByLabelText("Six-digit verification code");
    await fireEvent.changeText(input, "123456");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    await fireEvent.changeText(input, "4");
    expect(screen.queryByRole("alert")).toBeNull();
    await fireEvent.press(screen.getByText("SEND IT AGAIN"));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(input).toHaveProp("value", "4");
    expect(screen.getByText("PLAY NOW")).toBeTruthy();
  });

  it("says so when the mail could not be sent, and lets the player try again", async () => {
    mockSend.mockResolvedValueOnce({ error: { status: 500 } });
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("SEND IT AGAIN"));

    expect(await screen.findByText("The email could not be sent. Try again.")).toBeTruthy();
    await fireEvent.press(screen.getByText("SEND IT AGAIN"));
    expect(await screen.findByText("SENT")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("turns over by itself once the session says verified", async () => {
    const view = await render(<VerifyEmailScreen />);
    mockUser = { email: "ada@example.com", emailVerified: true };
    await view.rerender(<VerifyEmailScreen />);

    expect(screen.getByText("You're in.")).toBeTruthy();
    expect(screen.getByText("Go on through, Ada.")).toBeTruthy();
    expect(screen.getByText("+5,000 coins")).toBeTruthy();
    expect(screen.getByText("VERIFIED")).toBeTruthy();
    expect(screen.getByTestId("id-photo", { includeHiddenElements: true })).toBeTruthy();
  });
});

describe("the mailed link", () => {
  it("only stamps the current account once the session confirms the link belonged to it", async () => {
    mockParams = { result: "verified" };
    const view = await render(<VerifyEmailScreen />);
    const card = screen.getByTestId("player-id");

    expect(screen.getByText("You're in.")).toBeTruthy();
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("VERIFIED")).toBeNull();
    mockUser = { email: "ada@example.com", emailVerified: true };
    await view.rerender(<VerifyEmailScreen />);
    expect(screen.getByText("VERIFIED")).toBeTruthy();
    expect(screen.getByTestId("player-id")).toBe(card);
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it("offers sign-in where nobody is signed in", async () => {
    mockUser = null;
    mockParams = { result: "verified" };
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("SIGN IN"));

    expect(router.replace).toHaveBeenCalledWith("/sign-in");
    expect(takeDestination()).toBeNull();
  });

  // Better Auth adds its error to the web callback, which already says `result=verified`.
  it("believes the error over the result, and mails a new link", async () => {
    mockParams = { result: "verified", error: "TOKEN_EXPIRED" };
    await render(<VerifyEmailScreen />);
    expect(screen.getByText("That link is spent.")).toBeTruthy();

    await fireEvent.press(screen.getByText("SEND A NEW LINK"));

    await waitFor(() => expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@example.com" })));
    expect(await screen.findByText("Check your email.")).toBeTruthy();
  });

  it("has nothing to resend to an account that is already verified", async () => {
    mockUser = { email: "ada@example.com", emailVerified: true };
    mockParams = { error: "expired" };
    await render(<VerifyEmailScreen />);

    expect(screen.getByText("You're in.")).toBeTruthy();
  });

  it("brings a signed-out player with a spent link back here after signing in", async () => {
    mockUser = null;
    mockParams = { error: "expired" };
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("SIGN IN"));

    expect(router.replace).toHaveBeenCalledWith("/sign-in");
    expect(takeDestination()).toEqual({ pathname: "/verify-email", params: { error: "expired" } });
  });
});
