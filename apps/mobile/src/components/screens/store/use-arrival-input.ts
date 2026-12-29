export interface ArrivalInput {
  arriving: boolean;
  /** Keeps the controls away while a press is down. */
  hold: () => void;
  release: () => void;
  onClose: () => void;
}

/** Touch handlers for the scene while the machine flies in. The skip button takes the tap itself. */
export function useArrivalInput({ arriving, hold, release }: ArrivalInput) {
  return arriving ? { onTouchStart: hold, onTouchEnd: release, onTouchCancel: release } : undefined;
}
