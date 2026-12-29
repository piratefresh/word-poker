import { renderHook } from "@testing-library/react-native";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";

import { useJugSound } from "./regular-sound";

jest.mock("expo-audio", () => ({
  setAudioModeAsync: jest.fn(async () => {}),
  createAudioPlayer: jest.fn(() => ({
    isLoaded: true, currentTime: 0, seekTo: jest.fn(async () => {}), play: jest.fn(), release: jest.fn(),
  })),
}));
jest.mock("@/assets/sounds/regular/serve.mp3", () => 1);
jest.mock("@/assets/sounds/regular/two-thirds.mp3", () => 2);
jest.mock("@/assets/sounds/regular/one-third.mp3", () => 3);
jest.mock("@/assets/sounds/regular/empty.mp3", () => 4);
jest.mock("@/assets/sounds/regular/toast.mp3", () => 5);
jest.mock("@/assets/sounds/regular/sip-1.mp3", () => 6);
jest.mock("@/assets/sounds/regular/sip-2.mp3", () => 7);
jest.mock("@/assets/sounds/regular/sip-3.mp3", () => 8);

test("mute and unmount release the players, and a finished Android take plays again next hand", async () => {
  const create = jest.mocked(createAudioPlayer);
  create.mockClear();
  const hook = await renderHook((enabled: boolean) => useJugSound(enabled), { initialProps: false });
  expect(create).not.toHaveBeenCalled();
  await hook.rerender(true);
  expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ playsInSilentMode: false }));
  const players = create.mock.results.map(({ value }) => value);
  expect(players).toHaveLength(8);
  const serve = players[create.mock.calls.findIndex(([source]) => source === 1)];
  serve.isLoaded = false;
  hook.result.current("serve");
  expect(serve.play).not.toHaveBeenCalled();
  serve.isLoaded = true;
  hook.result.current("serve");
  serve.isLoaded = false;
  serve.currentTime = 0.78;
  hook.result.current("serve");
  expect(serve.seekTo).toHaveBeenCalledWith(0);
  expect(serve.play).toHaveBeenCalledTimes(2);
  await hook.rerender(false);
  hook.result.current("serve");
  expect(serve.play).toHaveBeenCalledTimes(2);
  for (const player of players) expect(player.release).toHaveBeenCalledTimes(1);
  await hook.rerender(true);
  await hook.unmount();
  for (const { value } of create.mock.results) expect(value.release).toHaveBeenCalledTimes(1);
});
