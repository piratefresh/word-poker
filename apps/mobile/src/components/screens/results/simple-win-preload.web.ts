import { RuntimeLoader } from "@rive-app/canvas";
import { Asset } from "expo-asset";

const RIVE_FILE = require("../../../../assets/rive/simplewinscreen.riv");

/** Warm the Rive WASM runtime and the splash's `.riv` in the browser cache before payout. */
export function preloadSimpleWin(): void {
  RuntimeLoader.getInstance(() => {});
  // Read to the end: an unread body holds its connection open, and six of those stop every later image.
  void fetch(Asset.fromModule(RIVE_FILE).uri).then((response) => response.arrayBuffer()).catch(() => {});
}
