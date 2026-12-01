import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { createAudioPlayer } from "expo-audio";

import { CoachCard } from "./coach-card";
import { setCoachVoiceOn, useCoachVoice } from "./coach-voice";

const mockKv = new Map<string, string>();
jest.mock("@/lib/storage/claim-store", () => ({
  readItem: (key: string) => mockKv.get(key) ?? null,
  writeItem: (key: string, value: string) => mockKv.set(key, value),
}));

const CLIP = 7;

beforeEach(() => {
  jest.mocked(createAudioPlayer).mockClear();
  setCoachVoiceOn(true);
});

describe("useCoachVoice", () => {
  it("speaks a step's line as it opens", async () => {
    await renderHook(() => useCoachVoice(CLIP));
    expect(createAudioPlayer).toHaveBeenCalledWith(CLIP);
  });

  it("stays quiet once muted, and remembers it", async () => {
    await act(async () => setCoachVoiceOn(false));
    const { result } = await renderHook(() => useCoachVoice(CLIP));
    expect(result.current.on).toBe(false);
    expect(createAudioPlayer).not.toHaveBeenCalled();
    expect(mockKv.get("coach-voice")).toBe("off");
  });
});

describe("CoachCard voice", () => {
  it("draws a speaker switch only on a narrated step", async () => {
    const toggle = jest.fn();
    const view = await render(
      <CoachCard advance="next" body="x" index={0} kind="coach" title="t" total={2} voice={{ on: true, toggle }} />,
    );
    await fireEvent.press(screen.getByTestId("coach-voice"));
    expect(toggle).toHaveBeenCalledTimes(1);

    await view.rerender(<CoachCard advance="next" body="x" index={0} kind="coach" title="t" total={2} />);
    expect(screen.queryByTestId("coach-voice")).toBeNull();
  });
});
