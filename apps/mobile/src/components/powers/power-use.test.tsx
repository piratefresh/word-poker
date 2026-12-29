import {
  act,
  fireEvent,
  render,
  renderHook,
} from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import type { Tile } from "@wordpoker/contracts";

import type { PowerView } from "@/features/table/power-view";

import { PowerHeldChip, PowerUsePrompt } from "./power-use";
import { swapFlipOf, usePowerTargeting } from "./use-power-targeting";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

// The suite's reanimated mock has no `useReducedMotion`, and the card art reads through it.
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual<Record<string, unknown>>(
    "react-native-reanimated/mock",
  ),
  useReducedMotion: () => false,
}));

const TILE_A: Tile = { id: "A-1", letter: "A", points: 1 };
const TILE_QK: Tile = {
  id: "QK-1",
  letter: "Q",
  points: 10,
  alternativeLetter: "K",
  alternativePoints: 5,
};

function held(
  overrides: Partial<NonNullable<PowerView["held"]>> = {},
): NonNullable<PowerView["held"]> {
  return { id: "random_wild", used: false, usable: true, ...overrides };
}

describe("<PowerHeldChip />", () => {
  test("is a button named by the catalog, live while the table would take the power", async () => {
    const onPress = jest.fn();
    const screen = await render(
      <PowerHeldChip active={false} held={held()} onPress={onPress} />,
    );

    const chip = screen.getByTestId("power-held");
    expect(chip.props.accessibilityLabel).toBe(
      "Wild Tile: Swap one of your tiles for a random letter.",
    );
    expect(chip.props.accessibilityState).toMatchObject({
      disabled: false,
      expanded: false,
    });

    await fireEvent.press(chip);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["random_wild", "Use Wild Tile on your betting turn, or in the final stage before you submit your word."],
    ["vowel_magnet", "Use Vowel Magnet on your betting turn, or in the final stage before you submit your word."],
    ["blank_tile", "Use Blank Tile on your betting turn, or in the final stage before you submit your word."],
    ["spotlight", "Use Spotlight on your betting turn during the flop or turn."],
    ["river_review", "River Review works by itself. After the hand, it shows the 3 best words you could have played."],
    ["tile_lock", "Use Tile Lock after the flop: on your betting turn, or in the final stage before you submit your word."],
  ] as const)("a tap on an unavailable %s says when it works, aloud too, and starts nothing", async (id, hint) => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    announce.mockClear();
    const onPress = jest.fn();
    const screen = await render(
      <PowerHeldChip active={false} held={held({ id, usable: false })} onPress={onPress} />,
    );

    await fireEvent.press(screen.getByTestId("power-held"));
    expect(screen.getByText(hint)).toBeTruthy();
    expect(announce.mock.calls).toEqual([[hint]]);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("wears USED once spent", async () => {
    const screen = await render(
      <PowerHeldChip
        active={false}
        held={held({ used: true, usable: false })}
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByText("USED")).toBeTruthy();
    expect(screen.getByTestId("power-held").props.accessibilityLabel).toMatch(
      /Used\.$/,
    );
  });

  test("explains unavailable Spotlight without starting targeting, and clears the hint when usable", async () => {
    const onPress = jest.fn();
    const screen = await render(
      <PowerHeldChip active={false} held={held({ id: "spotlight", usable: false })} onPress={onPress} />,
    );

    await fireEvent.press(screen.getByTestId("power-held"));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByText("Use Spotlight on your betting turn during the flop or turn.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("power-unavailable-hint"));
    expect(screen.queryByTestId("power-unavailable-hint")).toBeNull();

    await fireEvent.press(screen.getByTestId("power-held"));
    await screen.rerender(
      <PowerHeldChip active={false} held={held({ id: "spotlight" })} onPress={onPress} />,
    );
    expect(screen.queryByTestId("power-unavailable-hint")).toBeNull();
    await fireEvent.press(screen.getByTestId("power-held"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("draws nothing while the hero holds no power", async () => {
    const screen = await render(
      <PowerHeldChip active={false} held={null} onPress={jest.fn()} />,
    );

    expect(screen.queryByTestId("power-held")).toBeNull();
  });
});

describe("<PowerUsePrompt />", () => {
  test("draws nothing while idle", async () => {
    const screen = await render(
      <PowerUsePrompt
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        power="random_wild"
        targeting={{ stage: "idle" }}
      />,
    );

    expect(screen.queryByTestId("power-scrim")).toBeNull();
  });

  test("while choosing, says what to do, and the CANCEL backs out", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const onCancel = jest.fn();
    const screen = await render(
      <PowerUsePrompt
        onCancel={onCancel}
        onConfirm={jest.fn()}
        power="random_wild"
        targeting={{ stage: "picking" }}
      />,
    );

    expect(screen.getByText("TAP A TILE TO SWAP")).toBeTruthy();
    expect(screen.getByText("WILD TILE")).toBeTruthy();
    expect(announce).toHaveBeenCalledWith("Choose one of your tiles to swap");
    // The felt takes the tap that names a tile, so the scrim lets it through; CANCEL backs out.
    expect(screen.getByTestId("power-scrim")).toHaveProp("pointerEvents", "none");
    await fireEvent.press(screen.getByTestId("power-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  test("asks Pickpocket's opponent among several, and passes the choice back", async () => {
    const onAim = jest.fn();
    const opponents = [{ id: "ellis", name: "Ellis" }, { id: "jay", name: "Jay" }];
    const screen = await render(
      <PowerUsePrompt
        onAim={onAim}
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        opponents={opponents}
        power="pickpocket"
        targeting={{ stage: "confirming", tile: TILE_A, targetId: "jay" }}
      />,
    );

    expect(screen.getByText("Give Jay your A for one of their tiles?")).toBeTruthy();
    expect(screen.getByText("STEAL")).toBeTruthy();
    expect(screen.getByTestId("power-target-jay").props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(screen.getByTestId("power-target-ellis"));
    expect(onAim).toHaveBeenCalledWith("ellis");
  });

  test("names Tile Lock's only opponent without a choice, and doubles with Multiplier", async () => {
    const lock = await render(
      <PowerUsePrompt
        onAim={jest.fn()}
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        opponents={[{ id: "ellis", name: "Ellis" }]}
        power="tile_lock"
        targeting={{ stage: "confirming", tile: TILE_A, targetId: "ellis" }}
      />,
    );
    expect(lock.getByText("Lock the A? Ellis can't use it this hand.")).toBeTruthy();
    expect(lock.queryByTestId("power-target-ellis")).toBeNull();
    await lock.unmount();

    const double = await render(
      <PowerUsePrompt onCancel={jest.fn()} onConfirm={jest.fn()} power="multiplier" targeting={{ stage: "confirming", tile: TILE_A }} />,
    );
    expect(double.getByText("Double your A? It scores 2x this hand.")).toBeTruthy();
    expect(double.getByText("DOUBLE")).toBeTruthy();
  });

  test("asks to confirm in the catalog's words, naming the tile", async () => {
    const onConfirm = jest.fn();
    const screen = await render(
      <PowerUsePrompt
        onCancel={jest.fn()}
        onConfirm={onConfirm}
        power="vowel_magnet"
        targeting={{ stage: "confirming", tile: TILE_A }}
      />,
    );

    expect(screen.getByText("Discard A for a random vowel?")).toBeTruthy();
    expect(screen.getByText("YOUR A (1) GOES · A RANDOM VOWEL COMES IN")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("power-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  test("Spotlight asks in its own words, choosing and confirming", async () => {
    const picking = await render(
      <PowerUsePrompt onCancel={jest.fn()} onConfirm={jest.fn()} power="spotlight" targeting={{ stage: "picking" }} />,
    );
    expect(picking.getByText("TAP A TABLE TILE")).toBeTruthy();
    expect(picking.getByText("SPOTLIGHT")).toBeTruthy();

    const confirming = await render(
      <PowerUsePrompt
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        power="spotlight"
        targeting={{ stage: "confirming", tile: TILE_QK }}
      />,
    );
    expect(confirming.getByText("Spotlight the Q/K? It scores double for everyone.")).toBeTruthy();
    expect(confirming.getByText("THE Q/K (10/5) SCORES DOUBLE · FOR EVERYONE")).toBeTruthy();
  });

  test("names both faces of a choice tile", async () => {
    const screen = await render(
      <PowerUsePrompt
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        power="vowel_magnet"
        targeting={{ stage: "confirming", tile: TILE_QK }}
      />,
    );

    expect(
      screen.getByText("Discard Q/K for a random vowel?"),
    ).toBeTruthy();
  });

  test("warns that a bonus tile's bonus will be lost, and only then", async () => {
    const prompt = (tile: Tile) => (
      <PowerUsePrompt
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
        power="vowel_magnet"
        targeting={{ stage: "confirming", tile }}
      />
    );
    const bonus = await render(prompt({ ...TILE_A, multiplier: "double-letter" }));
    expect(bonus.getByText("This tile's bonus will be lost")).toBeTruthy();

    const plain = await render(prompt(TILE_A));
    expect(plain.queryByText("This tile's bonus will be lost")).toBeNull();
  });
});

describe("usePowerTargeting", () => {
  async function setup(initial: PowerView["held"]) {
    const onUse = jest.fn();
    const hook = await renderHook(
      ({ current }: { current: PowerView["held"] }) =>
        usePowerTargeting({ held: current, onUse }),
      {
        initialProps: { current: initial },
      },
    );
    return { hook, onUse };
  }

  test("chip, tile, confirm: spends the power on the chosen tile and keeps the tile it discarded", async () => {
    const { hook, onUse } = await setup(held());

    await act(() => hook.result.current.toggle());
    expect(hook.result.current.targeting).toEqual({ stage: "picking" });
    await act(() => hook.result.current.pick(TILE_A));
    expect(hook.result.current.targeting).toEqual({
      stage: "confirming",
      tile: TILE_A,
    });
    await act(() => hook.result.current.confirm());

    expect(onUse).toHaveBeenCalledWith("random_wild", "A-1");
    expect(hook.result.current.targeting).toEqual({ stage: "idle" });
    expect(hook.result.current.discarded).toBe(TILE_A);
  });

  test("Spotlight aims at the table, every other power at the rack", async () => {
    const own = await setup(held());
    await act(() => own.hook.result.current.toggle());
    expect(own.hook.result.current.ownPick).toBeDefined();
    expect(own.hook.result.current.tablePick).toBeUndefined();

    const table = await setup(held({ id: "spotlight" }));
    expect(table.hook.result.current.tablePick).toBeUndefined();
    await act(() => table.hook.result.current.toggle());
    expect(table.hook.result.current.ownPick).toBeUndefined();
    await act(() => table.hook.result.current.tablePick?.(TILE_A));
    await act(() => table.hook.result.current.confirm());
    expect(table.onUse).toHaveBeenCalledWith("spotlight", "A-1");
  });

  test("Tile Lock aims at the table and names the first opponent, which the confirm can change", async () => {
    const onUse = jest.fn();
    const opponents = [{ id: "ellis", name: "Ellis" }, { id: "jay", name: "Jay" }];
    const hook = await renderHook(() => usePowerTargeting({ held: held({ id: "tile_lock" }), onUse, opponents }));

    await act(() => hook.result.current.toggle());
    expect(hook.result.current.ownPick).toBeUndefined();
    await act(() => hook.result.current.tablePick?.(TILE_A));
    expect(hook.result.current.targeting).toEqual({ stage: "confirming", tile: TILE_A, targetId: "ellis" });
    await act(() => hook.result.current.aim("jay"));
    await act(() => hook.result.current.confirm());
    expect(onUse).toHaveBeenCalledWith("tile_lock", "A-1", "jay");
  });

  test("the chip's second tap cancels", async () => {
    const { hook } = await setup(held());

    await act(() => hook.result.current.toggle());
    await act(() => hook.result.current.toggle());
    expect(hook.result.current.targeting).toEqual({ stage: "idle" });
  });

  test("drops back to idle the moment the table stops taking the power, and stays there", async () => {
    const { hook, onUse } = await setup(held());

    await act(() => hook.result.current.toggle());
    await act(() => hook.result.current.pick(TILE_A));
    await hook.rerender({ current: held({ usable: false }) });
    expect(hook.result.current.targeting).toEqual({ stage: "idle" });

    await hook.rerender({ current: held() });
    expect(hook.result.current.targeting).toEqual({ stage: "idle" });
    await act(() => hook.result.current.confirm());
    expect(onUse).not.toHaveBeenCalled();
  });

  test("the chip does nothing while the power is not usable", async () => {
    const { hook } = await setup(held({ usable: false }));

    await act(() => hook.result.current.toggle());
    expect(hook.result.current.targeting).toEqual({ stage: "idle" });
  });
});

describe("swapFlipOf", () => {
  const swap = {
    handId: 1,
    powerUpId: "random_wild" as const,
    discardedTileId: "A-1",
    tile: { id: "power-0", letter: "Z", points: 10 },
  };

  test("turns the new tile over from the one the hero discarded", () => {
    expect(swapFlipOf(swap, TILE_A)).toEqual({
      tileId: "power-0",
      from: TILE_A,
    });
  });

  test("has nothing to turn without a swap, or without the tile it replaced", () => {
    expect(swapFlipOf(null, TILE_A)).toBeNull();
    expect(swapFlipOf(swap, null)).toBeNull();
    expect(swapFlipOf(swap, TILE_QK)).toBeNull();
  });
});
