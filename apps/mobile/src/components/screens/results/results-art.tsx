import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import type { TableSkin } from "@/features/table/table-preferences";

// Regular, Soup and Lily Pad keep the actual table. The other artists supplied overhead Results views.
// The Hologram and Sofa exports omit the sample winners' rings (art/skins/render-results.py).
const SOFA_PORTRAIT = require("../../../../../../art/skins/under-the-sofa/results/portrait-live.webp");
const SOFA_LANDSCAPE = require("../../../../../../art/skins/under-the-sofa/results/landscape-live.webp");
const DECKS = {
  regular: null,
  "pinball-orbit": null,
  "soup-of-the-day": null,
  "lily-pad-lounge": null,
  "pirate-ship": {
    room: "#1c0606",
    portrait: {
      win: require("../../../../../../art/skins/pirate-ship/results/portrait-win.webp"),
      loss: require("../../../../../../art/skins/pirate-ship/results/portrait-loss.webp"),
    },
    landscape: {
      win: require("../../../../../../art/skins/pirate-ship/results/landscape-win.webp"),
      loss: require("../../../../../../art/skins/pirate-ship/results/landscape-loss.webp"),
    },
  },
  "winter-pop-up-book": {
    room: "#050c24",
    portrait: {
      win: require("../../../../../../art/skins/winter-pop-up-book/results/portrait-win.webp"),
      loss: require("../../../../../../art/skins/winter-pop-up-book/results/portrait-loss.webp"),
    },
    landscape: {
      win: require("../../../../../../art/skins/winter-pop-up-book/results/landscape-win.webp"),
      loss: require("../../../../../../art/skins/winter-pop-up-book/results/landscape-loss.webp"),
    },
  },
  "hologram-table": {
    room: "#120411",
    portrait: {
      win: require("../../../../../../art/skins/hologram-table/results/portrait-live-win.webp"),
      loss: require("../../../../../../art/skins/hologram-table/results/portrait-live-loss.webp"),
    },
    landscape: {
      win: require("../../../../../../art/skins/hologram-table/results/landscape-live-win.webp"),
      loss: require("../../../../../../art/skins/hologram-table/results/landscape-live-loss.webp"),
    },
  },
  "under-the-sofa": {
    room: "#310c1c",
    portrait: { win: SOFA_PORTRAIT, loss: SOFA_PORTRAIT },
    landscape: { win: SOFA_LANDSCAPE, loss: SOFA_LANDSCAPE },
  },
} satisfies Record<TableSkin, { room: string } & Record<"portrait" | "landscape", Record<"win" | "loss", number>> | null>;

interface ResultsDeck {
  id: string;
  source: number;
  room: string;
  height: number;
  boardEnd: number;
}

export function resultsDeck(skin: TableSkin | undefined, landscape: boolean, won: boolean): ResultsDeck | null {
  const deck = skin && DECKS[skin];
  if (!deck) return null;
  const view = landscape ? "landscape" : "portrait";
  const outcome = won ? "win" : "loss";
  return {
    id: `${skin}-${view}-${outcome}`,
    source: deck[view][outcome],
    room: deck.room,
    height: landscape ? 853 : 1161,
    boardEnd: landscape ? 414 : 704,
  };
}

// The renders use the same 46 pt header and include the entire scroll area at 2x. Fit each
// section independently so extra pots, larger type and an expanded rating never move the frame.
const HEADER = 46;

export function ResultsArt({ deck, section, inset = 0, onError }: {
  deck: ResultsDeck;
  section: "header" | "board" | "footer";
  inset?: number;
  onError: () => void;
}) {
  const top = section === "header" ? 0 : section === "board" ? HEADER : deck.boardEnd;
  const bottom = section === "header" ? HEADER : section === "board" ? deck.boardEnd : deck.height;
  const scale = 100 / (bottom - top);
  return (
    <View
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.clip, { top: inset }]}
    >
      <Image
        accessible={false}
        contentFit="fill"
        onError={onError}
        recyclingKey={deck.id}
        source={deck.source}
        style={{ width: "100%", height: `${deck.height * scale}%`, top: `${-top * scale}%` }}
        testID={section === "board" ? `results-art-${deck.id}` : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFill, overflow: "hidden" },
});
