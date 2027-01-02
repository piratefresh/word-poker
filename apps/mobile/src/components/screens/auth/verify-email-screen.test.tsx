import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import { takeDestination } from "@/lib/navigation/pending-destination";

import { VerifyEmailScreen } from "./verify-email-screen";

const mockSend = jest.fn();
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
    useSession: () => ({ data: mockUser ? { user: mockUser } : null, refetch: mockRefetch }),
    sendVerificationEmail: (...args: unknown[]) => mockSend(...args),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  takeDestination();
  mockParams = {};
  mockUser = { email: "ada@example.com", emailVerified: false };
  mockSend.mockResolvedValue({ error: null });
});

describe("after sign-up", () => {
  it("names the address, and PLAY NOW goes on to the warm-up once", async () => {
    mockParams = { next: "warm-up" };
    await render(<VerifyEmailScreen />);

    expect(screen.getByText("We sent a link to ada@example.com. Open it within an hour to claim 5,000 coins.")).toBeTruthy();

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

  it("sends the mail again, once", async () => {
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("RESEND"));

    await fireEvent.press(await screen.findByText("SENT"));
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it("says so when the mail could not be sent, and lets the player try again", async () => {
    mockSend.mockRejectedValue(new Error("offline"));
    await render(<VerifyEmailScreen />);
    await fireEvent.press(screen.getByText("RESEND"));

    expect(await screen.findByText("The email could not be sent. Try again.")).toBeTruthy();
    expect(screen.getByText("TRY AGAIN")).toBeTruthy();
  });

  it("turns over by itself once the session says verified", async () => {
    const view = await render(<VerifyEmailScreen />);
    mockUser = { email: "ada@example.com", emailVerified: true };
    await view.rerender(<VerifyEmailScreen />);

    expect(screen.getByText("You're verified.")).toBeTruthy();
  });
});

describe("the mailed link", () => {
  it("refreshes a session that still says unverified", async () => {
    mockParams = { result: "verified" };
    await render(<VerifyEmailScreen />);

    expect(screen.getByText("You're verified.")).toBeTruthy();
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

    expect(screen.getByText("You're verified.")).toBeTruthy();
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
