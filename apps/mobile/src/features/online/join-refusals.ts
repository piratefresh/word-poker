import { SAT_OUT_HANDS_TO_REMOVE } from "@wordpoker/game-rules";

/** The join refusals the seated screen gives a headline of their own; the rest it shows as they are. */
export const SIGN_IN_REQUIRED = "Sign in to join an online table.";
export const SEATED_ELSEWHERE =
  "Your account already has a seat. Leave your other table or browser tab before joining. If it disconnected, wait for that seat to expire.";
export const TABLE_GONE = "That table is full or has just closed.";
export const TABLE_UNREACHABLE = "Couldn't reach that table.";
export const SEAT_LOST = "You're no longer at that table.";
/** STO-1110: the table gave the seat up after it sat out too many hands in a row; its chips went back to the Wallet. */
export const SAT_OUT_REMOVED = `You sat out ${SAT_OUT_HANDS_TO_REMOVE} hands in a row, so your seat was given up. Your chips are back in your wallet.`;
/** §41: the Knockout ended and its final standing was up for a minute; any prize went to the Wallet. */
export const KNOCKOUT_OVER = "That Knockout is over. Any prize you won is in your Wallet.";
