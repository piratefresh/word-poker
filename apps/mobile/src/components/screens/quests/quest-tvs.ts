/** quest-tvs.ts — the catalog as the TVs show it: the player's progress, the order, each quest's look. */

import type { QuestId, QuestStateResponse } from "@wordpoker/contracts";
import type { QuestDefinition } from "@wordpoker/game-rules";

export interface QuestTvData {
  readonly id: QuestId;
  readonly title: string;
  readonly description: string;
  readonly goal: number;
  readonly reward: number;
  readonly progress: number;
  readonly done: boolean;
}

/** A catalog title in sentence case: "SHORT AND SWEET" → "Short and sweet". */
function sentenceCase(title: string): string {
  return title.charAt(0) + title.slice(1).toLowerCase();
}

/** In-progress quests first, then untouched, then paid, each in catalog order. */
export function dealQuests(catalog: readonly QuestDefinition[], rows: QuestStateResponse["quests"]): QuestTvData[] {
  const cards = catalog.map((def): QuestTvData => {
    const row = rows.find((candidate) => candidate.id === def.id);
    return { ...def, title: sentenceCase(def.title), progress: row?.progress ?? 0, done: row?.done ?? false };
  });
  const open = cards.filter((card) => !card.done);
  return [
    ...open.filter((card) => card.progress > 0),
    ...open.filter((card) => card.progress <= 0),
    ...cards.filter((card) => card.done),
  ];
}

export interface QuestLook {
  /** What the quest's TV shows: a word in letter tiles, or a big number. Decoration only. */
  readonly tiles?: string;
  readonly figure?: string;
  /** The screen's light, like the casino's slot machines. */
  readonly hue: string;
}

export const QUEST_LOOKS: Readonly<Record<QuestId, QuestLook>> = {
  "win-word-2": { tiles: "HI", hue: "#c0303f" },
  "win-word-3": { tiles: "ACE", hue: "#c95a10" },
  "win-word-4": { tiles: "DEAL", hue: "#a87a08" },
  "win-word-5": { tiles: "RIVER", hue: "#2f8a2a" },
  "win-word-6": { tiles: "JOKERS", hue: "#07805a" },
  "win-word-7": { tiles: "SHUFFLE", hue: "#0b78ab" },
  "word-25": { figure: "25+", hue: "#2f62d6" },
  "heavy-letter": { tiles: "JXQZ", hue: "#6a45c8" },
  "pot-500": { figure: "500+", hue: "#9a6c00" },
  "fold-out": { figure: "1", hue: "#b83a78" },
  "tile-draw": { tiles: "A", hue: "#0c7f78" },
  "wild-power-win": { figure: "WILD", hue: "#9440d6" },
  "hands-25": { figure: "25", hue: "#4d5fe0" },
  "wins-10": { figure: "10", hue: "#c95a10" },
  "win-streak-3": { figure: "x3", hue: "#d61f55" },
};
