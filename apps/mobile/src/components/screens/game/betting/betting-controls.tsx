import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import type { TurnTimerView } from "@/components/hud/turn-clock";
import type { LessonControl } from "@/components/onboarding/tours";
import { CoachTarget } from "@/components/ui/coach";
import { rackFor } from "@/components/word-builder/strip";
import { GameButton } from "@/components/ui/game-button";

import type { BettingState, GameScreenState } from "../game-types";
import { PORTRAIT_BETTING, useCompactControls, useScreenScale, useShortControls } from "../screen-scale";
import { AllInSheet } from "./all-in-sheet";
import { formatCompactAmount } from "./format-amount";
import { WagerButton } from "./wager-button";
import { WordSubmissionControls } from "./word-submission-controls";

export function BettingControls({
  state,
  amount,
  live,
  quiet = false,
  waitingOn,
  submission,
  timer,
  raiseOpen,
  allInOpenRef,
  onRaiseAnchor,
  onRaiseOpenChange,
  onFold,
  onCheckOrCall,
  onWager,
  onAllIn,
}: {
  state: BettingState;
  amount: number;
  /**
   * A lesson's one live control (`liveControl`): every other action in the row is held disabled,
   * and with `null` all of them are. Omitted, the row is the table's own.
   */
  live?: LessonControl | null;
  /** A lesson: FOLD and the wager are drawn quiet beside the big CHECK/CALL. */
  quiet?: boolean;
  submission?: GameScreenState["wordSubmission"];
  timer?: TurnTimerView;
  /**
   * Off-turn: the table waits on another seat, so the wager button waits too — WAITING, that
   * seat's name, its clock draining a ring. Omitted on the hero's turn.
   */
  waitingOn?: {
    name?: string;
    view?: TurnTimerView;
  };
  /** The wager slider's panel is drawn by the screen over the table; this row only toggles it. */
  raiseOpen: boolean;
  /** The screen's touch handlers also need to know about ALL IN opened without the slider. */
  allInOpenRef?: Ref<boolean>;
  /** Where the raise button sits in the window, so the slider can stand right above it. */
  onRaiseAnchor?: (anchor: { x: number; y: number; width: number }) => void;
  onRaiseOpenChange: (open: boolean) => void;
  onFold?: () => void;
  onCheckOrCall?: () => void;
  /** Commits `amount` as the action the button is labelled with — a bet, or a raise. */
  onWager?: () => void;
  onAllIn?: () => void;
}) {
  const scale = useScreenScale();
  const tight = useCompactControls();
  const short = useShortControls();
  // Landscape's right thumb is plain buttons in a row of their own (`landscapeButton`).
  const window = useWindowDimensions();
  const landscape = window.width > window.height;
  const [allInOpen, setAllInOpen] = useState(false);
  useImperativeHandle(allInOpenRef, () => allInOpen, [allInOpen]);
  const raiseRef = useRef<View>(null);
  // The turn can move on under the sheet — the hero's own clock, most often — and a seat that
  // no longer has a stack to commit is not asked to confirm one.
  if (allInOpen && !state.canAllIn) setAllInOpen(false);

  // The middle button is always the check/call (§19's word confirm included); the RAISE button
  // opens the slider and, once an amount is picked, commits it. Positive amounts are round totals.
  const wagerLabel =
    state.primary === "confirm" ? "SUBMIT WORD" : state.primary === "call" ? "CALL" : "CHECK";
  const free = live === undefined;
  const canFold = free && state.canFold;
  const canCheckOrCall =
    (free || live === "check") && (state.canCheck || state.callAmount != null);
  const legalWager = state.canRaise || state.canBet;
  const canWager = (free || live === "raise-button") && legalWager;
  const canAllIn = (free || live === "raise-button") && state.canAllIn;
  const dirty = amount > 0;
  // All in only when the amount takes the whole stack: a slider capped short of it (the
  // tutorial's 60) still commits a raise at its top.
  const committed = state.currentBet - (state.callAmount ?? 0);
  const atMax = dirty && amount - committed >= state.allInAmount;

  // Measured again as the slider opens: on the web a layout fires on a resize, not a move, so the
  // row settling after its first layout (a phone on its side) would leave the tube off the button.
  const measureRaise = () =>
    raiseRef.current?.measureInWindow((x, y, width) => onRaiseAnchor?.({ x, y, width }));

  // A turn that ends under the slider — the clock, a fold elsewhere — takes the slider with it.
  // A lesson's lock leaves it open: the slider can be the very control it coaches.
  const overUnderSlider = raiseOpen && (!legalWager || waitingOn !== undefined);
  useEffect(() => {
    if (overUnderSlider) onRaiseOpenChange(false);
  }, [overUnderSlider, onRaiseOpenChange]);

  /** Any action closes the slider. */
  const closing = (act?: () => void) => () => {
    onRaiseOpenChange(false);
    act?.();
  };

  // One button, four faces: RAISE ▲ opens, CLOSE ▼ backs out untouched, CONFIRM commits the
  // picked amount, and ALL IN stands in at the stack — or when the stack is too short to raise.
  const raise = (!canWager && canAllIn) || atMax
    ? { id: "all-in-button", label: "ALL IN", amount: atMax ? formatCompactAmount(amount) : undefined, variant: "gold" as const, disabled: !canAllIn, onPress: () => setAllInOpen(true) }
    : dirty
      ? { id: "action-wager", label: "CONFIRM", amount: formatCompactAmount(amount), variant: "gold" as const, disabled: !canWager, onPress: closing(onWager) }
      : raiseOpen
        ? { id: "action-raise", label: "CLOSE ▼", amount: undefined, variant: "dark" as const, disabled: !canWager, onPress: closing() }
        : { id: "action-raise", label: `${state.wager === "bet" ? "BET" : "RAISE"} ▲`, amount: undefined, variant: (quiet ? "dark" : "gold") as "dark" | "gold", disabled: !canWager, onPress: () => { measureRaise(); onRaiseOpenChange(true); } };

  // Landscape's right thumb (mocks 3a, 4a–4c): Fold and Raise one width, the round wager button
  // between them the largest control, so the row stands one tile tall.
  const tile = Math.round(rackFor(window).itemWidth);
  // A phone on its side shares one row with the rack, so its buttons run small: 0.8 of a tile.
  const buttonScale = landscape ? 0.8 : scale;
  const landscapeButton = landscape && {
    height: Math.round(tile * 0.8),
    width: LANDSCAPE_BUTTON_WIDTH[tile] ?? Math.round(tile * 1.5),
  };
  // An amount adds a second line. Keep it clear of the bevel and measure the taller target too.
  const landscapeRaise = landscapeButton && {
    height: dirty ? Math.max(40, landscapeButton.height) : landscapeButton.height,
    minWidth: landscapeButton.width,
  };
  const wagerButton = (
    // Landscape's disc takes a tile of the row and lets its artwork's clear room overhang it.
    <CoachTarget
      id="wager"
      style={[{ flexShrink: 0 }, landscape && { alignItems: "center", width: Math.round(tile * 1.05) }]}
    >
      <CoachTarget id="check">
        {/* The tutorial's hold keeps the disabled look: a lesson that wants the rack
            alone must not dress its controls up as a live wait. */}
        <WagerButton
          waitingOn={live != null && live !== "check" ? undefined : waitingOn}
          disabled={!canCheckOrCall}
          amount={state.primary === "call" ? formatCompactAmount(state.callAmount ?? 0) : undefined}
          label={wagerLabel}
          onPress={closing(onCheckOrCall)}
          // The artwork has clear room round its disc: 2.1 tiles draws the disc about 1.5 tiles
          // across — the biggest control on the row.
          size={landscape ? tile * 2.1 : (short ? PORTRAIT_BETTING.shortWager : PORTRAIT_BETTING.wager) * scale}
          testID="action-check-call"
        />
      </CoachTarget>
    </CoachTarget>
  );

  const actions = (
    <CoachTarget
      id="actions"
      style={[styles.actionRow, landscape && styles.actionRowLandscape]}
    >
      {/* The row's controls carry ids as well as labels: the felt's nameplates print
      CHECK, CALL and FOLD as seat status too, so a device flow that matched the
      row by text alone could land on a seat instead of a control (see
      .maestro/native/offline-hand.yaml). */}
      <GameButton
        disabled={!canFold}
        label="FOLD"
        horizontalPadding={8}
        onPress={closing(onFold)}
        compact
        scale={buttonScale}
        style={landscapeButton || [styles.action, short && styles.actionShort]}
        testID="action-fold"
        variant={quiet ? "dark" : "danger"}
      />
      {wagerButton}
      {/* The raise steps point here until the slider opens, which marks itself `raise` on top. */}
      <CoachTarget
        id="raise"
        // Landscape's width is a floor: CONFIRM $1.2K or ALL IN run longer than RAISE, and the
        // button grows to its label rather than eliding it.
        style={landscapeRaise || styles.action}
      >
        <CoachTarget id="raise-button">
          {/* Android can measure a flattened view at 0,0. */}
          <View ref={raiseRef} collapsable={false} onLayout={measureRaise}>
            <GameButton
              amount={raise.amount}
              disabled={raise.disabled}
              label={raise.label}
              horizontalPadding={8}
              onPress={raise.onPress}
              compact
              scale={buttonScale}
              style={landscapeRaise || (short && !dirty && styles.actionShort)}
              testID={raise.id}
              variant={raise.variant}
            />
          </View>
        </CoachTarget>
      </CoachTarget>
    </CoachTarget>
  );

  if (submission) {
    return (
      <WordSubmissionControls
        status={submission.status}
        timer={timer}
        disabled={!canCheckOrCall}
        canFold={canFold}
        onSubmit={onCheckOrCall}
        onFold={onFold}
      />
    );
  }

  const allInSheet = (
    <AllInSheet
      amount={state.allInAmount}
      onCancel={() => setAllInOpen(false)}
      onConfirm={() => {
        setAllInOpen(false);
        closing(onAllIn)();
      }}
      visible={allInOpen}
    />
  );

  if (landscape) {
    return (
      <View testID="betting-controls-panel">
        {actions}
        {allInSheet}
      </View>
    );
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.betting, tight && styles.bettingTight]}
      testID="betting-controls-panel"
    >
      <View pointerEvents="box-none" style={[styles.controls, tight && styles.controlsTight]}>
        <View
          pointerEvents="box-none"
          style={[styles.raiseActionRow, tight && styles.raiseActionRowTight]}
        >
          {actions}
        </View>
      </View>
      {allInSheet}
    </View>
  );
}

/** The row's padding, shared with the waiting table's controls that stand in its place. */
export const bettingRowStyle = {
  paddingBottom: PORTRAIT_BETTING.paddingBottom,
  paddingHorizontal: 18,
} as const;

/** Landscape's Fold and Raise width for each tile size; 1.7 tiles otherwise. Floor is CONFIRM fitting. */
const LANDSCAPE_BUTTON_WIDTH: Record<number, number> = { 40: 58, 44: 62, 48: 68 };

const styles = StyleSheet.create({
  betting: bettingRowStyle,
  controls: { paddingHorizontal: 6, paddingVertical: PORTRAIT_BETTING.paddingVertical },
  bettingTight: { paddingHorizontal: 12 },
  controlsTight: { paddingVertical: 0 },
  raiseActionRow: { alignItems: "center", flexDirection: "row", gap: 4, marginTop: PORTRAIT_BETTING.marginTop },
  raiseActionRowTight: { gap: 4 },
  actionRow: { alignItems: "center", flex: 1, flexDirection: "row", gap: 6 },
  /** Landscape's right thumb: its buttons keep their own width, 8 apart. */
  actionRowLandscape: { flexBasis: "auto", flexGrow: 0, gap: 8 },
  /** A control that shares the row's width with its neighbours. */
  action: { flex: 0.5 },
  /** A short portrait window: still a 40-point touch target, under the compact 46. */
  actionShort: { height: 40 },
});
