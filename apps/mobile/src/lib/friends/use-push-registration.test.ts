import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";

import { registerPushToken, unregisterPushToken } from "@/lib/friends/friends-client";
import { FOREGROUND_BEHAVIOR, unregisterPush, usePushDevice, usePushRegistration } from "./use-push-registration";

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(), requestPermissionsAsync: jest.fn(), getPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(), setNotificationChannelAsync: jest.fn(), AndroidImportance: { DEFAULT: 3 },
}));
jest.mock("expo-secure-store", () => ({ setItemAsync: jest.fn(), getItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@/lib/friends/friends-client", () => ({ registerPushToken: jest.fn(), unregisterPushToken: jest.fn() }));
jest.mock("@/lib/quests/streak-reminder", () => ({ cancelStreakReminder: jest.fn() }));

test("pushes that arrive while the app is open are shown, not dropped", async () => {
  const [[handler]] = jest.mocked(Notifications.setNotificationHandler).mock.calls;
  await expect(handler?.handleNotification({} as Notifications.Notification)).resolves.toBe(FOREGROUND_BEHAVIOR);
  expect(FOREGROUND_BEHAVIOR).toMatchObject({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true });
});

describe("device push registration", () => {
  const granted = { status: "granted" } as Notifications.NotificationPermissionsStatus;
  const denied = { status: "denied" } as Notifications.NotificationPermissionsStatus;
  let resume: () => void;
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
      resume = () => listener("active");
      return { remove: jest.fn() };
    });
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(granted);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue(granted);
    jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({ type: "expo", data: "this-device" });
  });
  afterEach(() => jest.restoreAllMocks());

  test("registers after system settings change without re-prompting or re-posting on every resume", async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValueOnce(denied);
    const { result } = await renderHook(() => {
      usePushRegistration("player");
      return usePushDevice();
    });
    await waitFor(() => expect(result.current).toBe("denied"));
    expect(registerPushToken).not.toHaveBeenCalled();
    await act(async () => { resume(); resume(); });
    await waitFor(() => expect(result.current).toBe("ready"));
    await act(async () => resume());
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(registerPushToken).toHaveBeenCalledTimes(1);
    expect(registerPushToken).toHaveBeenCalledWith("this-device");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("push-token", "this-device");
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce(denied);
    await act(async () => resume());
    expect(result.current).toBe("denied");
  });

  test("a temporary registration failure recovers on resume, and signing out stops retries", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.mocked(registerPushToken).mockRejectedValueOnce(new Error("offline"));
    const { result } = await renderHook(() => {
      usePushRegistration("player");
      return usePushDevice();
    });
    await waitFor(() => expect(result.current).toBe("unavailable"));
    await act(async () => resume());
    expect(result.current).toBe("ready");
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce("this-device");
    await act(async () => unregisterPush());
    expect(unregisterPushToken).toHaveBeenCalledWith("this-device");
    await act(async () => resume());
    expect(registerPushToken).toHaveBeenCalledTimes(2);
  });

  test("guests never request permission", async () => {
    await renderHook(() => usePushRegistration(undefined));
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(registerPushToken).not.toHaveBeenCalled();
  });
});
